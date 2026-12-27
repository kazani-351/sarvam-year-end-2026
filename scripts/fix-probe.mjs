// Makes the before and after clips for probe/RULE.md, and a page to judge them blind.
// Usage: SARVAM_API_KEY=... node scripts/fix-probe.mjs
// It never prints a suggestion or says which clip is which, because whoever runs it may also listen.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { randomInt, randomBytes, createHash } from 'node:crypto';
import { prepare } from './prepare.mjs';
import { cutLead, plain } from './cut.mjs';

const KEY = process.env.SARVAM_API_KEY, MAX_RUPEES = Number(process.env.MAX_RUPEES ?? 20), TAKES = 3;
if (!KEY) throw Error('Set SARVAM_API_KEY');
const { lines } = JSON.parse(readFileSync('probe/lines.json', 'utf8'));
const dir = 'private/fix-probe';
mkdirSync(dir, { recursive: true });

// List prices on 2026-12-27, before tax. Money is counted before a call, so the cap holds.
// The total is kept in a file, so a second run after a crash still counts the first one.
const purse = `${dir}/spent.txt`;
let spent = existsSync(purse) ? Number(readFileSync(purse, 'utf8')) : 0;
const pay = (r) => { if (spent + r > MAX_RUPEES) throw Error(`Stopped at the spending cap: Rs ${spent.toFixed(2)} used`); spent += r; writeFileSync(purse, String(spent)); };
async function call(path, body) {
  for (let i = 0; ; i++) {
    const form = body instanceof FormData;
    const res = await fetch(`https://api.sarvam.ai/${path}`, { method: 'POST', signal: AbortSignal.timeout(90_000),
      headers: { 'api-subscription-key': KEY, ...(form ? {} : { 'Content-Type': 'application/json' }) }, body: form ? body : JSON.stringify(body) });
    if (res.ok) return res.json();
    if (![429, 500, 502, 503, 504].includes(res.status) || i >= 5) throw Error(`${path} ${res.status} ${(await res.text()).slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 5000 * (i + 1)));
  }
}
const seconds = (wav) => wav.length / 48000; // 24 kHz, 16 bit, one channel
async function transcribe(wav) {
  pay(0.49 * Math.ceil(seconds(wav)) / 60);
  const form = new FormData();
  for (const [k, v] of [['model', 'saaras:v4'], ['mode', 'transcribe'], ['language_code', 'hi-IN']]) form.append(k, v);
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'clip.wav');
  return (await call('speech-to-text', form)).transcript ?? '';
}
async function speak(text, speaker, settings) {
  pay(text.length * 2 / 1000);
  const r = await call('text-to-speech', { text, language_code: 'hi-IN', model: 'bulbul:v4-flash', speaker, speech_sample_rate: 24000, ...settings });
  return Buffer.from(r.audios[0], 'base64');
}

// What do the words alone suggest? Prism gives a probability for each feeling.
async function lean(line) {
  pay(0.01);
  const r = await call('v2/systemone', { model: 'sarvam-prism', state: `Someone says this Hindi line at home: "${line.text}"`,
    questions: { feeling: { type: 'choice', instructions: 'You can only read the line, not hear it. How does the speaker most likely feel?', criteria: { [line.want]: `The speaker is ${line.want}`, [line.words]: `The speaker is ${line.words}` } } } });
  return r.answers.feeling;
}

const inside = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
async function suggest(line) {
  const ask = `A Hindi text to speech voice must say this line so that listeners hear the speaker is ${line.want}: "${line.text}"
The words alone sound ${line.words}, so the delivery has to carry the feeling. The voice has no emotion setting. It takes its mood from the sentence just before the line and from three numbers.
Reply with JSON only, with these keys:
"lead": one natural Hindi sentence in Devanagari, 3 to 9 words, that the same speaker says just before the line and that makes the ${line.want} mood clear. We remove this sentence from the recording afterwards, so listeners never hear it. Do not repeat the line.
"pace": a number from 0.8 to 1.25, where 1 is normal.
"pitch": a number from -0.3 to 0.3, where 0 is normal.
"temperature": a number from 0.3 to 1, where 0.6 is normal and higher is more expressive.
"reword": another way to say the same thing in Hindi whose words already sound ${line.want}.
"why": one short English sentence.`;
  for (let tries = 1; tries <= 3; tries++) {
    pay(0.12);
    const r = await call('v2/chat/completions', { model: 'sarvam-105b', reasoning_effort: 'low', max_tokens: 4000, messages: [{ role: 'user', content: ask }] });
    try {
      const s = JSON.parse(r.choices[0].message.content.match(/\{[\s\S]*\}/)[0]), words = s.lead.trim().split(/\s+/).length;
      if (words >= 3 && words <= 9 && /^[\u0900-\u097F\s,!?.'"-]+$/.test(s.lead) && !plain(s.lead).includes(plain(line.text)) && inside(s.pace, 0.8, 1.25) && inside(s.pitch, -0.3, 0.3) && inside(s.temperature, 0.3, 1)) return { ...s, tries };
    } catch { /* ask again */ }
  }
  throw Error(`${line.id}: 105B gave no usable suggestion in 3 tries`);
}

async function make(line, kind, tip) {
  const id = randomBytes(5).toString('hex');
  // Without a mark at the end of the lead, the voice runs on and leaves no pause to cut at.
  if (tip && !/[।!?.]$/.test(tip.lead.trim())) tip = { ...tip, lead: `${tip.lead.trim()}!` };
  for (let take = 1; take <= TAKES; take++) {
    const file = `${dir}/${id}-take${take}.wav`, cut = `${dir}/${id}-take${take}-cut.wav`;
    writeFileSync(file, await speak(tip ? `${tip.lead} ${line.text}` : line.text, line.speaker, tip ? { pace: tip.pace, pitch: tip.pitch, temperature: tip.temperature } : {}));
    const ok = tip ? (await cutLead(file, tip.lead, line.text, cut, transcribe)).ok : plain(await transcribe(readFileSync(file))) === plain(line.text);
    if (ok) { prepare(tip ? cut : file, `${dir}/${id}.m4a`); return { id, kind, take }; }
  }
  return { id, kind, failed: true };
}

// A second run keeps every suggestion, finished clip and position, and makes only the clips that failed.
const keyFile = `${dir}/KEY.json`;
let pairs;
if (existsSync(keyFile)) {
  pairs = JSON.parse(readFileSync(keyFile, 'utf8')).pairs;
  if (pairs.every((p) => p.clips.every((c) => !c.failed))) throw Error('Every clip is already made. Nothing was changed.');
  await Promise.all(pairs.flatMap((p) => p.clips.map(async (c, i) => { if (c.failed) p.clips[i] = await make(p, c.kind, c.kind === 'after' ? p.tip : undefined); })));
} else {
  pairs = await Promise.all(lines.map(async (line) => {
    const [words, tip] = await Promise.all([lean(line), suggest(line)]);
    const clips = await Promise.all([make(line, 'before'), make(line, 'after', tip)]);
    if (randomInt(2)) clips.reverse();
    return { ...line, prism: words, tip, clips };
  }));
  for (let i = pairs.length - 1; i > 0; i--) { const j = randomInt(i + 1); [pairs[i], pairs[j]] = [pairs[j], pairs[i]]; }
}
writeFileSync(keyFile, JSON.stringify({ spent, pairs }, null, 1));

const good = pairs.filter((p) => p.clips.every((c) => !c.failed));
const NAME = { happy: 'Happy', angry: 'Angry', scared: 'Scared' };
const audio = (c) => `data:audio/mp4;base64,${readFileSync(`${dir}/${c.id}.m4a`).toString('base64')}`;
const pick = (name, options) => options.map((o) => `<label><input type="radio" name="${name}" value="${o}"> ${o}</label>`).join('');
writeFileSync(`${dir}/listen.html`, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Which one sounds right?</title>
<style>body{font:18px/1.5 system-ui;max-width:640px;margin:2rem auto;padding:0 1rem;color:#1b1b1b;background:#fff}section{border-top:1px solid #ccc;padding:1.2rem 0}h2{font-size:1.6rem;margin:0 0 .3rem}audio{display:block;width:100%;margin:.4rem 0}label{display:inline-block;padding:.5rem 1rem .5rem 0}fieldset{border:0;padding:0;margin:0 0 1rem}legend{font-weight:600}output{display:block;white-space:pre-wrap;font:16px ui-monospace,monospace;background:#f3f3f3;padding:1rem}</style>
<h1>Which one sounds right?</h1><p>Use earphones. Play each clip as often as you like. Answer for each clip first, then compare the two.</p>
<form>${good.map((p, i) => `<section><h2 lang="hi">${i + 1}. ${p.text}</h2>${p.clips.map((c, k) => `<fieldset><legend>Clip ${'AB'[k]}: what do you hear?</legend><audio controls preload="auto" src="${audio(c)}"></audio>${pick(`${i + 1}${'AB'[k]}`, [...new Set(['Happy', NAME[p.want], NAME[p.words]])].sort().concat("Can't tell"))}</fieldset>`).join('')}<fieldset><legend>Which clip sounds more ${p.want}?</legend>${pick(`${i + 1}closer`, ['A', 'B', 'No difference'])}</fieldset></section>`).join('')}</form>
<h2>Paste this to Claude</h2><output></output>
<script>const f=document.forms[0],o=document.querySelector('output');const show=()=>{const d=new FormData(f);o.textContent=Array.from({length:${good.length}},(_,i)=>{const g=k=>d.get((i+1)+k)||'?';return (i+1)+': A '+g('A')+', B '+g('B')+', closer '+g('closer')}).join('\\n')};f.onchange=show;show()</script>`);
console.log(`${good.length} of ${pairs.length} pairs ready. About Rs ${spent.toFixed(2)} at list prices, before tax.`);
console.log(`key sha256 ${createHash('sha256').update(readFileSync(`${dir}/KEY.json`)).digest('hex')}`);
