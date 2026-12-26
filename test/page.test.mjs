// Reads the results page the way a visitor would, as its Markdown copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadSample } from '../scripts/local-db.mjs';
import { plan } from '../src/plan.js';
import { handle } from '../src/worker.js';

let opened = 0;
async function page(players, choose, leans) {
  const DB = openDb();
  loadSample(DB, { players: 0, ...(leans && { leans }) });
  const clips = DB.raw.prepare('SELECT * FROM clips ORDER BY pos').all();
  for (let n = 0; n < players; n++) {
    const session = { id: `p${n}`, slot: n % 4 };
    DB.raw.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(session.id, 'sample', 'invite', session.slot, 'computer', 0);
    plan(clips, session).forEach((c, i) => DB.raw.prepare('INSERT INTO answers VALUES (?,?,?,?,?)').run(session.id, i, c.id, choose(c, i, n), i));
  }
  const env = { DB, GAME_SET: 'sample', SAMPLE: '1', CLOSES_AT: '2026-01-01T00:00:00Z' };
  const node = () => ({ style: {}, append() {}, replaceChildren() {} }), nodes = {};
  globalThis.document = { getElementById: (id) => (nodes[id] ??= node()), createElement: node };
  globalThis.Audio = class {};
  globalThis.fetch = (path) => handle(new Request(`http://x/${path}`), env);
  await import(`../public/results.js?${opened++}`);
  return nodes.text.textContent;
}
const byWords = (c) => (c.lean > 0.5 ? 'a' : 'b');
const heads = (text) => [...text.matchAll(/^## (.*)$/gm)].map((m) => m[1]);

test('each voice is judged by itself, and the one comparison comes last', async () => {
  const text = await page(12, (c) => (c.voice === 'latest' ? c.meaning : byWords(c)));
  assert.match(text, /latest TTS model:\*\* Listeners followed the voice .* So this voice beat its words\./);
  assert.match(text, /Flash:\*\* Listeners followed the voice 0 of .* So the words beat this voice\./);
  assert.deepEqual(heads(text).slice(-2), ['One voice next to the other', "What this can't show"]);
  assert.equal(text.match(/understood more often than/g).length, 1);
  assert.ok(text.indexOf('understood more often than') > text.indexOf('## One voice next to the other'));
  assert.ok(!/undefined|NaN|null/.test(text), text);
});

test('voices that carry nothing are never compared, and 5 listeners get counts only', async () => {
  const nothing = await page(12, byWords);
  assert.match(nothing, /could not show that either voice got any emotion across/);
  assert.ok(!nothing.includes('One voice next to the other') && !nothing.includes('beat its words.'));
  const few = await page(5, (c) => c.meaning);
  assert.match(few, /Too few people finished to say which won/);
  assert.ok(!few.includes('One voice next to the other') && !few.includes('So this voice beat its words'));
});

test('the fallback headline never says that a voice beat its words', async () => {
  const text = await page(12, (c) => c.meaning, [0.5]);
  assert.match(text, /Answers moved 100 points with the voice/);
  assert.ok(!text.includes('So this voice beat its words') && !/undefined|NaN/.test(text));
});
