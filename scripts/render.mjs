// Renders one set of lines with Sarvam text to speech, then checks every clip says the exact words with Saaras.
// Usage: SARVAM_API_KEY=... TTS_MODEL=... node scripts/render.mjs lines/control.json [--dry-run]
// MAX_CHARS (optional) stops the run before it sends more characters than that.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { randomInt, createHash } from 'node:crypto';
import { prepare } from './prepare.mjs';
import { cutLead, plain } from './cut.mjs';

const [file, flag] = process.argv.slice(2);
const dry = flag === '--dry-run';
const { SARVAM_API_KEY: KEY, TTS_MODEL: MODEL } = process.env;
if (!file) throw Error('Give a lines file, for example lines/control.json');
if (!dry && (!KEY || !MODEL)) throw Error('Set SARVAM_API_KEY and TTS_MODEL');

const { set, voice, lines } = JSON.parse(readFileSync(file, 'utf8'));
const MAX_TAKES = 3;
const MAX_CHARS = Number(process.env.MAX_CHARS ?? Infinity);
const clips = lines.flatMap((l) => ['a', 'b'].map((side) => ({
  line: l.id, words: l.text, answer: side, lead: l[side].lead, speaker: l.speaker ?? voice,
  send: `<${l[side].tag}>${l[side].lead ? `${l[side].lead} <${l[side].tag}>` : ''}${l.text}`,
  options: { a: l.a.label, b: l.b.label },
})));
const chars = clips.reduce((n, c) => n + c.send.length, 0);
console.log(`${clips.length} clips, ${chars} characters for one take each, at most ${chars * MAX_TAKES} with retakes`);
if (dry) process.exit(0);

const out = `public/clips/${set}`, priv = `private/${set}`;
if (existsSync(`${priv}/KEY.json`)) throw Error(`${priv}/KEY.json exists. This set is already rendered.`);
mkdirSync(out, { recursive: true });
mkdirSync(priv, { recursive: true });

// Random order that never puts two versions of a line next to each other.
do {
  for (let i = clips.length - 1; i > 0; i--) { const j = randomInt(i + 1); [clips[i], clips[j]] = [clips[j], clips[i]]; }
} while (clips.some((c, i) => i && c.line === clips[i - 1].line));
clips.forEach((c, i) => { c.id = String(i + 1).padStart(2, '0'); });

const headers = { 'api-subscription-key': KEY };
async function call(path, init) {
  const res = await fetch(`https://api.sarvam.ai/${path}`, { method: 'POST', signal: AbortSignal.timeout(90_000), ...init });
  if (!res.ok) throw Error(`${path} ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}
async function speak(text, speaker) {
  const r = await call('text-to-speech', {
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language_code: 'hi-IN', model: MODEL, speaker, speech_sample_rate: 24000 }),
  });
  return { wav: Buffer.from(r.audios[0], 'base64'), warnings: r.warnings ?? [] };
}
async function transcribe(wav) {
  const form = new FormData();
  form.append('model', 'saaras:v4');
  form.append('mode', 'transcribe');
  form.append('language_code', 'hi-IN');
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'clip.wav');
  return (await call('speech-to-text', { headers, body: form })).transcript ?? '';
}

let sent = 0;
const failed = [], queue = [...clips];
async function worker() {
  for (let c; (c = queue.shift());) {
    try {
      for (c.take = 1; c.take <= MAX_TAKES; c.take++) {
        if (sent + c.send.length > MAX_CHARS) throw Error('character cap reached');
        sent += c.send.length;
        const { wav, warnings } = await speak(c.send, c.speaker);
        writeFileSync(`${priv}/${c.id}-take${c.take}.wav`, wav);
        c.warnings = warnings;
        c.source = `${priv}/${c.id}-take${c.take}.wav`;
        if (c.lead) {
          c.source = c.source.replace('.wav', '-cut.wav');
          c.cut = await cutLead(`${priv}/${c.id}-take${c.take}.wav`, c.lead, c.words, c.source, transcribe);
          if (c.cut.ok) { c.ok = true; break; }
        } else {
          c.heard = await transcribe(wav);
          if (plain(c.heard) === plain(c.words)) { c.ok = true; break; }
        }
      }
      if (!c.ok) { failed.push(`${c.id}: words never matched`); continue; }
      prepare(c.source, `${out}/${c.id}.m4a`);
    } catch (e) { failed.push(`${c.id}: ${e.message}`); }
  }
}
await Promise.all([worker(), worker(), worker()]);

const good = clips.filter((c) => c.ok);
writeFileSync(`${priv}/KEY.json`, JSON.stringify(clips, null, 1));
writeFileSync(`${out}/manifest.json`, JSON.stringify(good.map(({ id, words, options }) => ({ id, words, options })), null, 1));
const sha = createHash('sha256').update(readFileSync(`${priv}/KEY.json`)).digest('hex');
// Never print answers here: whoever runs this may also be the listener.
console.log(`${good.length} of ${clips.length} clips ready, ${sent} characters sent, key sha256 ${sha.slice(0, 16)}`);
if (failed.length) { console.log('FAILED', failed); process.exitCode = 1; }
