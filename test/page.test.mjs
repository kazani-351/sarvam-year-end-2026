// Reads the results page the way a visitor would, as its Markdown copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadSample } from '../scripts/local-db.mjs';
import { plan } from '../src/plan.js';
import { handle } from '../src/worker.js';

let opened = 0;
async function page(players, choose, leans, stopped = 0, more = {}) {
  const DB = openDb();
  loadSample(DB, { players: 0, ...(leans && { leans }) });
  const clips = DB.raw.prepare('SELECT * FROM clips ORDER BY pos').all();
  for (let n = 0; n < players + stopped; n++) {
    const session = { id: `p${n}`, slot: n % 4 };
    DB.raw.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(session.id, 'sample', 'invite', session.slot, 'computer', 0);
    plan(clips, session).slice(0, n < players ? 24 : 20).forEach((c, i) => DB.raw.prepare('INSERT INTO answers VALUES (?,?,?,?,?)').run(session.id, i, c.id, choose(c, i, n), i));
  }
  const env = { DB, GAME_SET: 'sample', SAMPLE: '1', CLOSES_AT: '2026-01-01T00:00:00Z', ...more };
  const node = () => ({ style: {}, append() {}, replaceChildren() {} }), nodes = {};
  globalThis.document = { getElementById: (id) => (nodes[id] ??= node()), createElement: node };
  globalThis.Audio = class {};
  globalThis.fetch = (path) => handle(new Request(`http://x/${path}`), env);
  await import(`../public/results.js?${opened++}`);
  return nodes.text.textContent;
}
const byWords = (c) => (c.lean > 0.5 ? 'a' : 'b');
const weak = (c) => (c.lean === 0.5 ? c.meaning : byWords(c));
const heads = (text) => [...text.matchAll(/^## (.*)$/gm)].map((m) => m[1]);

test('each voice is judged by itself, and the one comparison comes last', async () => {
  const text = await page(12, (c) => (c.voice === 'latest' ? c.meaning : weak(c)));
  assert.match(text, /latest TTS model:\*\* Listeners followed the voice .* On these 16 lines, this voice beat its words\./);
  assert.match(text, /Flash:\*\* Listeners followed the voice 0 of .* On these 16 lines, the words beat this voice\./);
  assert.match(text, /not between lines\. Other lines could give another result\./);
  assert.ok(!text.includes('What decided it')); // no verdict on a single line
  assert.deepEqual(heads(text).slice(-2), ['One voice next to the other', "What this can't show"]);
  assert.equal(text.match(/understood more often than/g).length, 1);
  assert.match(text, /The gap is likely between \d+ and \d+ points \(12 people\)/);
  assert.ok(text.indexOf('understood more often than') > text.indexOf('## One voice next to the other'));
  assert.match(text, /likely between \d+ and \d+ \(12 people\)/);
  assert.ok(!/undefined|NaN|null/.test(text), text);
});

test('a voice that fails the first check gets counts only, and is never named the better one', async () => {
  const one = await page(12, (c) => (c.voice === 'latest' ? c.meaning : byWords(c)));
  assert.match(one, /Flash:\*\* Listeners followed the voice 0 of .* We give no verdict/);
  assert.match(one, /latest TTS model:\*\* .* On these 16 lines, this voice beat its words\./);
  assert.ok(one.includes('So we do not compare the two voices.') && !one.includes('One voice next to the other'));
  // Flash: some emotion, but mostly "can't tell". Latest: pure guessing, which scores higher.
  const guess = await page(12, (c, i, n) => (c.voice === 'flash' ? (i % 3 ? 'x' : c.meaning) : 'ab'[(i * 7 + n * 5 + (i >> 2)) % 2]));
  assert.match(guess, /Bulbul v4 Flash got some emotion across\. We could not show that Sarvam's latest TTS model did/);
  assert.ok(!guess.includes('understood more often than'), guess);
});

test('voices that carry nothing are never compared, and 5 listeners get counts only', async () => {
  const nothing = await page(12, byWords);
  assert.match(nothing, /could not show that either voice got any emotion across/);
  assert.ok(!nothing.includes('One voice next to the other') && !/beat its words\.|beat this voice|which won/.test(nothing));
  const few = await page(5, (c) => c.meaning);
  assert.match(few, /Too few people who finished heard this voice on these lines to say which won/);
  assert.ok(!few.includes('One voice next to the other') && !few.includes('this voice beat its words'));
});

test('the fallback headline never says that a voice beat its words', async () => {
  // 0 leaning lines, then 6.
  for (const leans of [[0.5], [0.9, 0.5, 0.5, 0.5]]) {
    const text = await page(12, (c) => c.meaning, leans);
    assert.match(text, /Answers moved 100 points with the voice/);
    assert.ok(!/beat its words\.|beat this voice|which won/.test(text) && !/undefined|NaN/.test(text), text);
    if (leans.length > 1) assert.match(text, /This uses only the 6 lines[^]*Listeners followed the voice [1-9]/);
  }
});

test('people who stopped early are named, and no range goes past 100 points', async () => {
  const text = await page(8, (c, i, n) => (n < 7 || i % 6 ? c.meaning : 'x'), undefined, 3);
  assert.match(text, /The counts include 3 people who stopped early\. The likely ranges leave them out\./);
  for (const [, low, high] of text.matchAll(/likely between (-?\d+) and (-?\d+)/g)) assert.ok(low >= -100 && high <= 100, `${low} ${high}`);
  assert.ok(!(await page(8, (c) => c.meaning)).includes('stopped early'));
  const few = await page(4, (c) => c.meaning, undefined, 3);
  assert.ok(few.includes('3 people who stopped early.') && !few.includes('likely ranges'));
});

test('below 6 players every number for a voice says that it is not a finding', async () => {
  // Bars, the head of each table of answers, and the first-take sentence. The table that starts with "Voice" shows how clips were made, not answers.
  const numbers = (text) => text.split('\n').filter((l, i, all) => /^- \*\*/.test(l) || (all[i + 1]?.startsWith('| ---') && !l.startsWith('| Voice')) || l.startsWith('Using only the'));
  for (const n of [1, 4, 5]) {
    const list = numbers(await page(n, (c) => c.meaning, undefined, 1));
    assert.ok(list.length >= 8);
    for (const l of list) assert.match(l, /not a finding/i);
  }
  // Many people who stopped early are enough for a clip that everyone missed.
  const missed = (await page(5, (c) => (c.meaning === 'a' ? 'b' : 'a'), undefined, 8)).split('\n').filter((l) => /Understood 0 of \d+ times/.test(l));
  assert.ok(missed.length > 0 && missed.every((l) => /not a finding/i.test(l)));
  assert.doesNotMatch(await page(6, (c) => c.meaning), /not a finding: |\(not a finding\)/i);
});

test('the held page shows who took part and no score', async () => {
  const text = await page(5, weak, undefined, 1, { HOLD_RESULTS: '1' });
  assert.deepEqual(heads(text), ['Counting is closed']);
  assert.match(text, /6 people played and 5 finished every clip/);
  assert.doesNotMatch(text, /\d+ of \d+|Flash|latest TTS|points/);
});
