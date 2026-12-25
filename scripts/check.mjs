// Checks a finished set before anyone hears it. Usage: SARVAM_API_KEY=... node scripts/check.mjs final [--no-words]
// 1. Every finished file says exactly its line (Saaras) and starts in silence, so no first word is chopped.
// 2. The two emotions of a line really differ in pitch or length, as a listener hears them.
// 3. Length, loudness or silence alone does not give the emotion away.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { plain } from './cut.mjs';

const [set, flag] = process.argv.slice(2);
if (!set) throw Error('Give a set name, for example final');
const words = flag !== '--no-words';
if (words && !process.env.SARVAM_API_KEY) throw Error('Set SARVAM_API_KEY, or add --no-words');
const key = JSON.parse(readFileSync(`private/${set}/KEY.json`, 'utf8'));
const clips = key.filter((c) => c.ok), RATE = 8000, HOP = 80, SIZE = 320;
const middle = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)], mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

function measure(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', RATE, '-f', 's16le', '-'], { maxBuffer: 1e8 });
  const x = Float64Array.from({ length: raw.length >> 1 }, (_, i) => raw.readInt16LE(i * 2) / 32768);
  const frames = [];
  for (let s = 0; s + SIZE + 134 <= x.length; s += HOP) {
    let e = 0;
    for (let i = 0; i < SIZE; i++) e += x[s + i] ** 2;
    frames.push({ s, e, db: 10 * Math.log10(e / SIZE + 1e-12) });
  }
  const top = Math.max(...frames.map((f) => f.db)), loud = frames.filter((f) => f.db > top - 35), hz = [];
  for (const { s, e } of loud) {
    let best = 0, lag = 0;
    for (let l = 20; l <= 133; l++) {
      let c = 0, e2 = 0;
      for (let i = 0; i < SIZE; i++) { c += x[s + i] * x[s + i + l]; e2 += x[s + i + l] ** 2; }
      const r = c / Math.sqrt(e * e2 + 1e-12);
      if (r > best + 0.02) { best = r; lag = l; }
    }
    if (best > 0.6) hz.push(RATE / lag);
  }
  const first = frames.indexOf(loud[0]), last = frames.indexOf(loud.at(-1));
  return { hz: hz.length ? middle(hz) : null, length: (last - first + 1) * HOP / RATE, loudness: 10 * Math.log10(mean(loud.map((f) => f.e / SIZE))), before: first * HOP / RATE, after: (frames.length - 1 - last) * HOP / RATE, start: Math.max(...frames.slice(0, 2).map((f) => f.db)) - top };
}
async function transcribe(file) {
  const wav = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'wav', '-'], { maxBuffer: 1e8 });
  for (let tries = 0; ; tries++) {
    const form = new FormData();
    for (const [k, v] of [['model', 'saaras:v4'], ['mode', 'transcribe'], ['language_code', 'hi-IN']]) form.append(k, v);
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'clip.wav');
    const res = await fetch('https://api.sarvam.ai/speech-to-text', { method: 'POST', signal: AbortSignal.timeout(60_000), headers: { 'api-subscription-key': process.env.SARVAM_API_KEY }, body: form });
    if (res.ok) return (await res.json()).transcript ?? '';
    if (![429, 500, 502, 503, 504].includes(res.status) || tries > 7) throw Error(`speech-to-text ${res.status}`);
    await new Promise((r) => setTimeout(r, 5000));
  }
}

let bad = clips.length < key.length ? 1 : 0;
if (bad) console.log(`MISSING ${key.length - clips.length} clips are not made yet`);
for (const c of clips) {
  c.done = measure(`public/clips/${set}/${c.id}.m4a`);
  c.raw = measure(c.source ?? `private/${set}/${c.id}-take${c.take}.wav`);
  if (c.done.start > -25) { bad++; console.log(`CHOPPED? ${c.id} (${c.line}) starts loud`); }
}
if (words) {
  const queue = [...clips];
  await Promise.all([0, 1, 2].map(async () => {
    for (let c; (c = queue.shift());) {
      const heard = await transcribe(`public/clips/${set}/${c.id}.m4a`);
      if (plain(heard) !== plain(c.words)) { bad++; console.log(`WRONG WORDS ${c.id} (${c.line}): ${heard}`); }
    }
  }));
}
console.log(`${clips.length} finished files measured, ${words ? 'words checked' : 'WORDS NOT CHECKED'}`);

const twins = [];
const pairs = Map.groupBy(clips, (c) => `${c.line} ${c.voice ?? 'latest'}`);
for (const [name, two] of [...pairs].sort()) {
  if (two.length !== 2) continue;
  const [a, b] = two.sort((x, y) => x.answer.localeCompare(y.answer)).map((c) => c.raw);
  const pitch = a.hz && b.hz ? 12 * Math.log2(b.hz / a.hz) : NaN, length = 100 * (b.length / a.length - 1), loudness = b.loudness - a.loudness;
  // Loudness is shown but never counts: every finished clip has the same loudness, so a listener can't hear it.
  const twin = Math.abs(pitch) < 1 && Math.abs(length) < 5;
  if (twin) twins.push({ line: two[0].line, voice: two[0].voice ?? 'latest' });
  console.log(`${twin ? 'NEARLY IDENTICAL ' : ''}${name}: pitch ${pitch.toFixed(1)} semitones, length ${length.toFixed(0)}%, loudness before levelling ${loudness.toFixed(1)} dB`);
}
console.log(`${twins.length} nearly identical pairs`);
writeFileSync(`private/${set}/near.json`, JSON.stringify(twins)); // the results page lists them

// Guess each clip from one number, with a cut-off learned from the other lines only.
for (const voice of new Set(clips.map((c) => c.voice ?? 'latest'))) for (const [what, audible] of [['length', 0], ['loudness', 1], ['before', 0.1], ['after', 0.1]]) {
  const mine = clips.filter((c) => (c.voice ?? 'latest') === voice);
  // A difference nobody can hear can't give anything away: under 1 dB, or under 0.1 s of silence.
  const all = mine.map((c) => c.done[what]), spread = Math.max(...all) - Math.min(...all);
  let right = 0;
  for (const c of mine) {
    const rest = mine.filter((d) => d.line !== c.line && d.options.b === c.options.b);
    const a = mean(rest.filter((d) => d.answer === 'a').map((d) => d.done[what])), b = mean(rest.filter((d) => d.answer === 'b').map((d) => d.done[what]));
    if (((c.done[what] > (a + b) / 2) === (b > a) ? 'b' : 'a') === c.answer) right++;
  }
  // 5% of pure luck: about half plus 1.64 standard deviations.
  const limit = Math.ceil(mine.length / 2 + 1.64 * Math.sqrt(mine.length) / 2);
  const heard = spread >= audible;
  console.log(`${right >= limit && heard ? 'WARNING ' : ''}${voice}: ${what} alone guesses ${right} of ${mine.length} (warning from ${limit})${heard ? '' : ', but the difference is too small to hear'}`);
}
process.exitCode = bad ? 1 : 0;
