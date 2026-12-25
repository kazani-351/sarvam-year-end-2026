// Scores one listener. Usage: node scripts/score.mjs control "01a 02b 03x ..."   (x = can't tell)
import { readFileSync } from 'node:fs';
const [set, answers = ''] = process.argv.slice(2);
const key = JSON.parse(readFileSync(`private/${set}/KEY.json`, 'utf8')).filter((c) => c.ok);
const given = new Map([...answers.matchAll(/(\d\d)([abx])/g)].map((m) => [m[1], m[2]]));
const missing = key.filter((c) => !given.has(c.id)).map((c) => c.id);
if (missing.length) throw Error(`No answer for ${missing.join(', ')}`);
const lines = {};
for (const c of key) (lines[c.line] ??= []).push({ ...c, got: given.get(c.id) });
let both = 0, right = 0;
for (const [id, cs] of Object.entries(lines)) {
  const hits = cs.filter((c) => c.got === c.answer).length;
  right += hits;
  if (hits === 2) both++;
  console.log(id, cs[0].words, cs.map((c) => `${c.options[c.answer]}: ${c.got === c.answer ? 'right' : c.got === 'x' ? "can't tell" : 'wrong'}`).join(' | '));
}
console.log(`Lines with both clips right: ${both} of ${Object.keys(lines).length}. Clips right: ${right} of ${key.length}.`);
