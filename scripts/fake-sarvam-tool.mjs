// Stands in for Sarvam on /tool/ when FAKE=1. Every clip is the same short test sound.
import { readFileSync } from 'node:fs';
const sound = readFileSync(new URL('../public/clips/control/01.m4a', import.meta.url)).toString('base64');
let last = '';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default {
  async speak(text) { last = text; return sound; },
  async hear() { return last; },
  async judge({ line, original = line }) { return { lean: line === original ? 0.07 : 0.85, same: line.length > original.length * 1.6 ? 0.3 : 0.9, bad: 0 }; },
  async reword({ line }) { await wait(800); return [`${line} कोई बात नहीं।`, `अच्छा, ${line}`, `${line} सब ठीक है ना, आराम से बता दीजिए।`]; },
};
