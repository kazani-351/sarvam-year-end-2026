// Cuts the lead sentence off a clip. A cut only counts if the part after it says exactly the line,
// and the part before it ends with the lead, so no lead word stays and no line word is lost.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const DIGITS = { 1: 'एक', 2: 'दो', 3: 'तीन', 4: 'चार', 5: 'पाँच' };
export const plain = (s) => s.replace(/[1-5]/g, (d) => DIGITS[d]).normalize('NFD').replace(/\u093c/g, '').replace(/\u0901/g, '\u0902')
  .replace(/यह/g, 'ये').replace(/वह/g, 'वो').replace(/[^\u0900-\u0963]/g, '');

export async function cutLead(file, lead, words, out, transcribe) {
  const length = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));
  const log = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'silencedetect=noise=-38dB:d=0.08', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const expected = length * lead.length / (lead.length + words.length);
  const gaps = [...log.matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g)]
    .map((m) => ({ start: m[1] - m[2], end: Number(m[1]), size: Number(m[2]) }))
    .filter((g) => g.start > 0.2 && length - g.end > 0.3)
    .sort((x, y) => Math.abs(x.end - expected) - Math.abs(y.end - expected)).slice(0, 3);
  const tried = [];
  let why = 'no pause';
  for (const g of gaps) {
    // Stay inside the silence, up to 0.1 s before the line starts.
    const at = g.end - Math.min(0.1, g.size / 2);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', file, '-c:a', 'pcm_s16le', out]);
    const after = await transcribe(readFileSync(out));
    if (plain(after) !== plain(words)) { tried.push(after); if (why !== 'lead') why = 'words'; continue; }
    const headFile = out.replace('.wav', '-lead.wav');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-t', String(g.start + Math.min(0.1, g.size / 2)), '-c:a', 'pcm_s16le', headFile]);
    const before = await transcribe(readFileSync(headFile));
    const last = plain(lead.trim().split(/\s+/).at(-1));
    if (!plain(before).endsWith(last)) { tried.push(`lead: ${before}`); why = 'lead'; continue; }
    return { ok: true, after, before, gap: g.size, at };
  }
  return { ok: false, why, tried };
}
