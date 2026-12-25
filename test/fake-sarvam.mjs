// Stands in for Sarvam in tests. Load it with node --import. It makes tones, so no key, network or credit is used.
// Each clip gets its own pitch, so the fake transcriber can tell which words it is "hearing" after a cut.
// FAKE holds switches: busy (429 now and then), wrong=F03 (that line always gets a wrong word), late=F05 (first word before the pause), die=40 (stop after 40 clips)
import { readFileSync, appendFileSync } from 'node:fs';

const RATE = 24000, fake = Object.fromEntries((process.env.FAKE ?? '').split(',').filter(Boolean).map((x) => x.split('=')));
const { lines } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const made = [];
let calls = 0;
function tone(hz, seconds) { return Array.from({ length: RATE * seconds }, (_, i) => 6000 * Math.sin(2 * Math.PI * hz * i / RATE)); }
function wav(samples) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => b.writeInt16LE(Math.round(s), 44 + i * 2));
  return b;
}
function pitch(b) {
  const x = [];
  for (let i = b.indexOf('data') + 8; i + 1 < b.length; i += 2) x.push(b.readInt16LE(i));
  const start = x.findIndex((v) => Math.abs(v) > 1500) + 200, end = start + RATE * 0.5;
  let n = 0, first = 0, last = 0;
  for (let i = start + 1; i < end; i++) if (x[i - 1] < 0 && x[i] >= 0) { if (!n) first = i; last = i; n++; }
  return (n - 1) * RATE / (last - first);
}
globalThis.fetch = async (url, init) => {
  if ('busy' in fake && ++calls % 7 === 0) return new Response('busy', { status: 429 });
  if (String(url).endsWith('text-to-speech')) {
    const body = JSON.parse(init.body);
    if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, `${JSON.stringify(body)}\n`);
    if (fake.die && made.length >= Number(fake.die)) process.exit(9);
    const said = body.text.replace(/<\w+>/g, ''), line = lines.find((l) => said.endsWith(l.text));
    const k = made.push({ line, lead: said.slice(0, -line.text.length).trim() }) - 1;
    return Response.json({ audios: [wav([...tone(300 + 4 * k, 0.8), ...Array(RATE * 0.3).fill(0), ...tone(2500 + 4 * k, 0.8)]).toString('base64')] });
  }
  const hz = pitch(Buffer.from(await init.body.get('file').arrayBuffer())), isLead = hz < 2000;
  const { line, lead } = made[Math.round((hz - (isLead ? 300 : 2500)) / 4)], words = line.text.split(' ');
  if (fake.wrong === line.id && !isLead) return Response.json({ transcript: 'कुछ और' });
  if (fake.late === line.id) return Response.json({ transcript: isLead ? `${lead} ${words[0]}` : words.slice(1).join(' ') });
  return Response.json({ transcript: isLead ? lead : line.text });
};
