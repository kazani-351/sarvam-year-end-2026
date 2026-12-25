// Makes personal links. Usage: node scripts/people.mjs 20     (20 listeners in all, plus one test link)
// Run it again with a bigger number to add more. Old codes stay the same.
// private/people/links.txt is for you: write each name next to its link. It is never committed.
// private/people/codes.sql goes into the database. It has codes and no names.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';

const SITE = process.env.SITE ?? 'https://matlab-kya-tha.kazani.workers.dev';
const want = Number(process.argv[2]), dir = 'private/people', file = `${dir}/links.txt`;
if (!Number.isInteger(want) || want < 1 || want > 200) throw Error('Give the number of listeners, for example 20');
const gate = readFileSync('private/phone/gate', 'utf8').trim();
mkdirSync(dir, { recursive: true });
const letters = 'abcdefghjkmnpqrstuvwxyz23456789'; // no i, l, o, 0 or 1, which look alike
const fresh = () => Array.from({ length: 8 }, () => letters[randomInt(letters.length)]).join('');
let text = existsSync(file) ? readFileSync(file, 'utf8') : `TEST LINK, never counted (you):\n${SITE}/?k=${gate}&c=${fresh()}\n\nLISTENERS: one link per person. Write the name after "to:" before you send it.\n`;
let have = [...text.matchAll(/^\d+\. to:/gm)].length;
while (have < want) text += `\n${++have}. to: \n${SITE}/?k=${gate}&c=${fresh()}\n`;
writeFileSync(file, text);
const codes = [...text.matchAll(/&c=([a-z0-9]{8})/g)].map((m) => m[1]);
if (new Set(codes).size !== codes.length) throw Error('Two links share a code. Fix links.txt first.');
const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
writeFileSync(`${dir}/codes.sql`, `${schema}\n${codes.map((c, i) => `INSERT OR IGNORE INTO people VALUES ('${c}', '${i ? 'listener' : 'test'}');`).join('\n')}\n`);
console.log(`${have} listener links and 1 test link in ${file}`);
