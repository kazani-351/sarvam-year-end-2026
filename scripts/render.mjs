// Makes one set of clips with Sarvam text to speech and checks the words of every clip with Saaras.
// Usage: SARVAM_API_KEY=... TTS_MODEL=... node scripts/render.mjs lines/lead.json [--dry-run]
//
// If every line names a speaker, each line is made in both emotions by two voice models (96 clips for 24 lines).
// If the run stops, start it again: finished clips are kept and only the missing ones are made.
// ONLY_LINES=F01 (optional) makes only those lines now, for example to check the price first. A later run without it makes the rest.
// MAX_CHARS (optional) is the most characters to send over all runs of this set.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { randomInt, randomBytes, createHash } from 'node:crypto';
import { prepare } from './prepare.mjs';
import { cutLead, plain } from './cut.mjs';

const [file, flag] = process.argv.slice(2);
if (!file) throw Error('Give a lines file, for example lines/lead.json');
const dry = flag === '--dry-run';
const { SARVAM_API_KEY: KEY, TTS_MODEL, FLASH_MODEL = 'bulbul:v4-flash', FIRST_VOICE_TEXT = '{lead} {words}', CONFIRM, ONLY, ONLY_LINES } = process.env;
const { set, voice, lines } = JSON.parse(readFileSync(file, 'utf8'));
const MAX_TAKES = 3, WORKERS = 3, MAX_WAITS = 8;
const MAX_CHARS = Number(process.env.MAX_CHARS ?? Infinity);
const WAIT = Number(process.env.RETRY_MS ?? 5000);

// Both models get the same lead sentence. FIRST_VOICE_TEXT changes what is sent to the TTS_MODEL voice.
const MODELS = {
  latest: { model: TTS_MODEL, text: (side, words) => FIRST_VOICE_TEXT.replaceAll('{feeling}', side.feeling).replace('{lead}', side.lead ?? '').replace('{words}', words).trim(), settings: {} },
  // 0.6 is Flash's documented default.
  flash: { model: FLASH_MODEL, text: (side, words) => `${side.lead} ${words}`, settings: { temperature: 0.6 } },
};
const twoVoices = lines.every((l) => l.speaker);
// ONLY=flash or ONLY=latest makes one voice, for testing. The final set always gets both.
if (ONLY && (set === 'final' || !twoVoices || !MODELS[ONLY])) throw Error('ONLY works for test sets where every line names a speaker');
const onlyLines = ONLY_LINES?.split(',');
if (onlyLines?.some((id) => !lines.some((l) => l.id === id))) throw Error('ONLY_LINES names a line that is not in this file');
const wanted = lines.flatMap((l) => (ONLY ? [ONLY] : twoVoices ? ['latest', 'flash'] : ['latest']).flatMap((v) => ['a', 'b'].map((side) => ({
  line: l.id, voice: v, words: l.text, answer: side, lead: l[side].lead, speaker: l.speaker ?? voice,
  send: MODELS[v].text(l[side], l.text), options: { a: l.a.label, b: l.b.label },
}))));
for (const v of new Set(wanted.map((c) => c.voice))) {
  const mine = wanted.filter((c) => c.voice === v), n = mine.reduce((s, c) => s + c.send.length, 0);
  console.log(`${v}: ${mine.length} clips, ${n} characters for one take each, at most ${n * MAX_TAKES} with retakes`);
}
if (dry) process.exit(0);
if (!KEY || !TTS_MODEL) throw Error('Set SARVAM_API_KEY and TTS_MODEL');
if (twoVoices && CONFIRM !== set) throw Error(`These clips wait for the go or stop result. To make them on purpose, set CONFIRM=${set}`);

const out = `public/clips/${set}`, priv = `private/${set}`, keyFile = `${priv}/KEY.json`;
mkdirSync(out, { recursive: true });
mkdirSync(priv, { recursive: true });

let clips;
const same = (x, y) => x.line === y.line && x.voice === y.voice && x.answer === y.answer;
if (existsSync(keyFile)) {
  clips = JSON.parse(readFileSync(keyFile, 'utf8'));
  if (clips.length !== wanted.length || !wanted.every((w) => clips.some((c) => same(c, w) && c.send === w.send))) throw Error(`${keyFile} was made from different lines. Nothing was changed.`);
  if (clips.every((c) => c.ok)) { console.log('Every clip in this set is already made.'); process.exit(0); }
} else {
  clips = wanted;
  const shuffle = () => { for (let i = clips.length - 1; i > 0; i--) { const j = randomInt(i + 1); [clips[i], clips[j]] = [clips[j], clips[i]]; } };
  // One voice plays in this order, so never put two versions of a line next to each other.
  do shuffle(); while (!twoVoices && clips.some((c, i) => i && c.line === clips[i - 1].line));
  // With two voices the names are random, so a file name says nothing about its voice or emotion.
  clips.forEach((c, i) => { c.id = twoVoices ? randomBytes(6).toString('hex') : String(i + 1).padStart(2, '0'); c.takes = 0; c.sent = 0; });
}
const save = () => { writeFileSync(`${keyFile}.new`, JSON.stringify(clips, null, 1)); renameSync(`${keyFile}.new`, keyFile); };
save();

// Waits and tries again when Sarvam is busy. That does not use up a take.
async function call(path, init) {
  for (let waits = 0; ; waits++) {
    let res, problem;
    try { res = await fetch(`https://api.sarvam.ai/${path}`, { method: 'POST', signal: AbortSignal.timeout(90_000), ...init() }); } catch (e) { problem = e.message; }
    if (res?.ok) return res.json();
    const busy = !res || [429, 500, 502, 503, 504].includes(res.status);
    problem ??= `${res.status} ${(await res.text()).slice(0, 200)}`;
    if (!busy || waits >= MAX_WAITS) throw Error(`${path} ${problem}`);
    const asked = Number(res?.headers.get('retry-after')) * 1000;
    await new Promise((r) => setTimeout(r, asked || WAIT * Math.min(waits + 1, 4)));
  }
}
const headers = { 'api-subscription-key': KEY };
async function speak(c) {
  const { model, settings } = MODELS[c.voice];
  const r = await call('text-to-speech', () => ({
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: c.send, language_code: 'hi-IN', model, speaker: c.speaker, speech_sample_rate: 24000, ...settings }),
  }));
  return { wav: Buffer.from(r.audios[0], 'base64'), warnings: r.warnings ?? [] };
}
async function transcribe(wav) {
  return (await call('speech-to-text', () => {
    const form = new FormData();
    form.append('model', 'saaras:v4');
    form.append('mode', 'transcribe');
    form.append('language_code', 'hi-IN');
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'clip.wav');
    return { headers, body: form };
  })).transcript ?? '';
}

const total = () => clips.reduce((n, c) => n + c.sent, 0);
const problems = [], queue = clips.filter((c) => !c.ok && (!onlyLines || onlyLines.includes(c.line)));
async function worker() {
  for (let c; (c = queue.shift());) {
    try {
      while (!c.ok && c.takes < MAX_TAKES) {
        if (total() + c.send.length > MAX_CHARS) throw Error('character cap reached');
        c.sent += c.send.length;
        save(); // Count it before sending, so a crash can't hide what was spent.
        let made;
        try { made = await speak(c); } catch (e) { c.sent -= c.send.length; save(); throw e; }
        c.takes++;
        c.warnings = made.warnings;
        c.source = `${priv}/${c.id}-take${c.takes}.wav`;
        writeFileSync(c.source, made.wav);
        save();
        if (c.lead) {
          const whole = c.source;
          c.source = whole.replace('.wav', '-cut.wav');
          c.cut = await cutLead(whole, c.lead, c.words, c.source, transcribe);
        } else c.cut = { ok: plain(await transcribe(made.wav)) === plain(c.words) };
        if (!c.cut.ok) (c.failed ??= []).push({ take: c.takes, why: c.cut.why ?? 'words' });
        if (c.cut.ok) { prepare(c.source, `${out}/${c.id}.m4a`); c.ok = true; }
        save();
      }
      if (!c.ok) problems.push(`${c.line}: no take had the exact words and a clean cut`);
    } catch (e) { problems.push(`${c.line}: ${e.message}`); }
  }
}
await Promise.all(Array.from({ length: WORKERS }, worker));

const good = clips.filter((c) => c.ok);
if (!twoVoices) writeFileSync(`${out}/manifest.json`, JSON.stringify(good.map(({ id, words, options }) => ({ id, words, options })), null, 1));
// Never print a voice or an emotion here: whoever runs this may also listen.
console.log(`${good.length} of ${clips.length} clips ready, ${total()} characters sent in all`);
if (problems.length) { console.log(`Not finished. Run it again to continue.\n${[...new Set(problems)].join('\n')}`); process.exitCode = 1; } else if (good.length < clips.length) console.log('Only the lines you asked for were made. Run it again without ONLY_LINES for the rest.');
else console.log(`key sha256 ${createHash('sha256').update(readFileSync(keyFile)).digest('hex')}`);
