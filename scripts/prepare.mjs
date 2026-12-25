// Prepares one clip the same way for every voice: trims silence at both ends to 0.1 s and sets speech to one loudness.
// This stops a player from guessing the emotion from dead air or volume.
import { execFileSync } from 'node:child_process';

const RATE = 24000, FRAME = 240, PAD = 0.1 * RATE, TARGET_DB = -18, FLOOR_DB = -45;

export function prepare(wavFile, outFile) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', wavFile, '-f', 's16le', '-ac', '1', '-ar', RATE, '-'], { maxBuffer: 1e8 });
  const x = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const power = [];
  for (let i = 0; i + FRAME <= x.length; i += FRAME) {
    let sum = 0;
    for (let k = i; k < i + FRAME; k++) sum += (x[k] / 32768) ** 2;
    power.push(sum / FRAME);
  }
  const top = Math.max(...power);
  const heard = power.map((p) => p > top * 10 ** (FLOOR_DB / 10));
  const from = Math.max(0, heard.indexOf(true) * FRAME - PAD);
  const to = Math.min(x.length, (heard.lastIndexOf(true) + 1) * FRAME + PAD);
  const loud = power.filter((p) => p > top * 10 ** (-35 / 10));
  const gain = 10 ** (TARGET_DB / 20) / Math.sqrt(loud.reduce((a, b) => a + b, 0) / loud.length);
  const y = Int16Array.from(x.subarray(from, to), (v) => Math.max(-32768, Math.min(32767, Math.round(v * gain))));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 's16le', '-ac', '1', '-ar', RATE, '-i', '-', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', outFile], { input: Buffer.from(y.buffer) });
}
