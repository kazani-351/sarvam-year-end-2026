import test from 'node:test';
import assert from 'node:assert/strict';
import site from '../src/worker.js';
import { bare } from '../src/tool.js';
import { luck, verdict, halves, bits } from '../src/retest.js';
import { openDb } from '../scripts/local-db.mjs';

const WORDS = ['पैसे कब तक दोगे', 'तुम फिर देर से आए', 'खाना बन गया', 'दरवाज़ा खुला है', 'वो चला गया', 'फ़ोन बज रहा है'];
const LINES = WORDS.map((old, i) => ({ old: `${old}?`, new: `${old}, कोई बात नहीं`, want: i % 2 ? 'kind' : 'happy', risk: 'angry' }));
function fake(over = {}) {
  const log = [];
  return { log,
    async speak(text) { log.push(['speak', text]); return btoa(unescape(encodeURIComponent(text))); },
    async hear(audio) { log.push(['hear']); return decodeURIComponent(escape(atob(audio))).replace(/[,?]/g, '।'); },
    async judge(q) { log.push(['judge', q.line]); return { lean: q.line.length / 200, same: 0.9, bad: q.line.includes('गाली') ? 0.9 : 0 }; },
    async reword({ line }) { log.push(['reword']); return [`${line} जी`, line, `${line}!!`, 'x']; },
    ...over };
}
const world = (extra = {}) => ({ DB: openDb(), GATE: 'secret', GAME_SET: 'final', SARVAM: fake(), ASSETS: { fetch: async () => new Response('page') }, ...extra });
async function call(env, name, body) {
  const r = await site.fetch(new Request(`https://x/tool/api/${name}`, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
  const text = await r.text();
  return { status: r.status, text, ...(r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : {}) };
}
async function ready(env, { lines = LINES, people = 8, parent } = {}) {
  const own = await call(env, 'create', { lang: 'hi-IN', voice: 'ritu_hi_conversation', people, lines, parent });
  assert.equal(own.status, 200, own.text);
  const id = { test: own.test, key: own.key };
  for (let n = 0; n < lines.length; n++) for (const version of ['old', 'new']) assert.equal((await call(env, 'make', { ...id, n, version })).exact, true);
  assert.equal((await call(env, 'open', id)).status, 200);
  return id;
}
const isNew = (card) => card.words.includes('कोई');
async function listen(env, id, { stopAt = 99, understands = isNew, ...who } = {}) {
  const me = await call(env, 'join', { test: id.test, fresh: true, ...who });
  for (const [pos, card] of me.cards.entries()) {
    if (pos >= stopAt) break;
    const want = LINES.find((l) => card.words.startsWith(l.old.slice(0, -1))).want;
    assert.equal((await call(env, 'answer', { session: me.session, pos, choice: understands(card) ? want : 'x' })).status, 200);
  }
  return me;
}

test('eight new listeners: each hears every line once, half new, and every line is balanced', async () => {
  const env = world(), id = await ready(env), heard = [];
  for (let i = 0; i < 8; i++) {
    const before = await call(env, 'result', id);
    assert.equal(before.result, undefined);
    assert.equal(before.counted, i - (i % 2));
    const me = await listen(env, id);
    assert.equal(me.cards.length, 6);
    assert.equal(me.cards.filter(isNew).length, 3);
    heard.push(...me.cards.map((c) => c.words));
  }
  for (const l of LINES) { assert.equal(heard.filter((w) => w === l.old).length, 4); assert.equal(heard.filter((w) => w === l.new).length, 4); }
  const { state, result } = await call(env, 'result', id);
  assert.equal(state, 'done');
  assert.deepEqual([result.say, result.people, result.new, result.old, result.of], ['new', 8, 24, 0, 24]);
  assert.equal((await call(env, 'join', { test: id.test, fresh: true })).over, true);
});

test('someone who stops halfway is replaced on the same seat, and only complete pairs count', async () => {
  const env = world(), id = await ready(env);
  const quitter = await listen(env, id, { stopAt: 2 });
  for (let i = 0; i < 7; i++) await listen(env, id);
  let r = await call(env, 'result', id);
  assert.deepEqual([r.state, r.counted, r.waiting], ['open', 6, 1]);
  const spare = await listen(env, id);
  assert.deepEqual(spare.cards.map((c) => c.words).sort(), quitter.cards.map((c) => c.words).sort());
  r = await call(env, 'result', id);
  assert.deepEqual([r.state, r.counted], ['done', 8]);
  // The quitter comes back and finishes too late: nothing changes.
  for (let pos = 2; pos < 6; pos++) await call(env, 'answer', { session: quitter.session, pos, choice: 'x' });
  assert.deepEqual((await call(env, 'result', id)).result, r.result);
});

test('people who heard the lines, or an earlier version, can listen but never count', async () => {
  const env = world(), first = await ready(env);
  const second = await ready(env, { parent: first });
  const r = await call(env, 'result', second);
  assert.equal(r.tries, 2);
  const { root } = await listen(env, first);
  await listen(env, second, { fresh: false });
  await listen(env, second, { roots: [root] });
  assert.deepEqual([(await call(env, 'result', second)).counted, (await call(env, 'result', second)).started], [0, 0]);
});

test('nothing a listener receives names the version or the wanted feeling', async () => {
  const env = world(), id = await ready(env);
  const me = await call(env, 'join', { test: id.test, fresh: true });
  assert.doesNotMatch(me.text, /"(old|new|want|risk|mask|seat|version|n)"/);
  assert.deepEqual(Object.keys(me.cards[0]).sort(), ['clip', 'pair', 'words']);
  assert.ok(me.cards.every((c) => c.pair[0] < c.pair[1]));
  assert.equal((await call(env, 'answer', { session: me.session, pos: 0, choice: 'x' })).text, '{"saved":true}');
  assert.equal((await call(env, 'answer', { session: me.session, pos: 3, choice: 'x' })).status, 409);
  assert.equal((await call(env, 'answer', { session: me.session, pos: 1, choice: 'scared' })).status, 400);
});

test('stopping early gives counts and no verdict, and few lines never give one', async () => {
  const env = world(), id = await ready(env);
  for (let i = 0; i < 5; i++) await listen(env, id);
  const r = await call(env, 'stop', id);
  assert.deepEqual([r.state, r.result.say, r.result.people, r.result.of], ['stopped', 'few people', 4, 12]);
  const small = await ready(env, { lines: LINES.slice(0, 3) });
  for (let i = 0; i < 8; i++) await listen(env, small);
  assert.equal((await call(env, 'result', small)).result.say, 'few lines');
});

test('only the maker sees results, and the study stays locked', async () => {
  const env = world(), id = await ready(env);
  for (const name of ['result', 'stop', 'open', 'make']) assert.equal((await call(env, name, { ...id, key: '0'.repeat(32), n: 0, version: 'old' })).status, 404);
  const get = async (path) => (await site.fetch(new Request(`https://x${path}`), env)).status;
  for (const path of ['/', '/api/results', '/clips/final/a.m4a', '/results.html', '/toolbox', '/tool/%2e%2e/clips/final/a.m4a', '/tool/..%2fclips/final/a.m4a', '/tool/%2e%2e%2fclips/final/a.m4a', '/tool\\..\\index.html']) assert.equal(await get(path), 404, path);
  for (const path of ['/tool/', '/tool/listen.html', '/style.css']) assert.equal(await get(path), 200, path);
  assert.doesNotMatch(JSON.stringify(env.DB.raw.prepare('SELECT * FROM tool_tests').all()), new RegExp(id.key));
});

test('the daily money limit stops every paid call', async () => {
  const env = world({ TOOL_RUPEES_A_DAY: '0.05' });
  const q = { lang: 'hi-IN', text: 'खाना बन गया', want: 'kind', risk: 'angry' };
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await call(env, 'words', q)).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
  assert.equal(env.SARVAM.log.length, 5);
  assert.equal((await call(env, 'reword', q)).status, 429);
});

test('a clip is made twice at most, only the words decide, and asking again costs nothing', async () => {
  const env = world({ SARVAM: fake({ hear: async () => 'कुछ और' }) });
  const own = await call(env, 'create', { lang: 'hi-IN', voice: 'ritu_hi_conversation', people: 8, lines: LINES.slice(0, 1) });
  const ask = { test: own.test, key: own.key, n: 0, version: 'new' };
  const c = await call(env, 'make', ask);
  assert.deepEqual([c.exact, c.heard], [false, 'कुछ और']);
  await call(env, 'make', ask);
  assert.equal(env.SARVAM.log.filter(([k]) => k === 'speak').length, 2);
  assert.equal((await call(env, 'open', ask)).status, 409);
  assert.equal((await call(env, 'join', { test: own.test, fresh: true })).status, 404);
});

test('new wording: repeats and rubbish are dropped, and blocked lines are never spoken', async () => {
  const env = world();
  const r = await call(env, 'reword', { lang: 'hi-IN', text: 'खाना बन गया', want: 'kind', risk: 'angry' });
  assert.deepEqual(r.options.map((o) => o.text), ['खाना बन गया जी']);
  const bad = { ...LINES[0], new: 'यह गाली है' };
  assert.equal((await call(env, 'create', { lang: 'hi-IN', voice: 'ritu_hi_conversation', people: 8, lines: [bad] })).status, 422);
  assert.equal(env.SARVAM.log.filter(([k]) => k === 'speak').length, 0);
  assert.equal((await call(world({ SARVAM: undefined }), 'words', { lang: 'hi-IN', text: 'खाना', want: 'kind', risk: 'angry' })).status, 503);
});

test('bad input gets a clear no', async () => {
  const env = world(), ok = { lang: 'hi-IN', voice: 'ritu_hi_conversation', people: 8, lines: LINES };
  for (const [change, why] of [[{ lang: '__proto__' }, 'bad language'], [{ voice: 'someone' }, 'bad voice'], [{ people: 7 }, 'bad people'], [{ lines: [] }, 'bad lines'], [{ lines: [...LINES, LINES[0]] }, 'bad lines'], [{ lines: [LINES[0], LINES[0]] }, 'line twice'],
    [{ lines: [{ ...LINES[0], new: `${LINES[0].old}!` }] }, 'same words'], [{ lines: [{ ...LINES[0], new: 'क'.repeat(121) }] }, 'line length'], [{ lines: [{ ...LINES[0], risk: 'happy' }] }, 'bad feeling'], [{ lines: [null] }, 'line length'], [{ lines: [{ ...LINES[0], new: '<b>नया</b>' }] }, 'line text']]) {
    const r = await call(env, 'create', { ...ok, ...change });
    assert.deepEqual([r.status, r.error], [400, why]);
  }
  assert.equal((await call(env, 'create', 'not json')).status, 400);
  assert.equal((await call(env, 'create', 'null')).status, 400);
  assert.equal((await call(env, 'nothing', {})).status, 404);
  assert.equal(env.SARVAM.log.filter(([k]) => k === 'speak').length, 0);
});

test('the luck number is exact', () => {
  // One line, 4 pairs: 0 of 4 against 4 of 4. Each pair can fall two ways, so luck does this 2 times in 16.
  const pairs = Array.from({ length: 4 }, () => ({ mask: 1, right: [1, 0] }));
  assert.equal(luck(pairs, 1), 2 / 16);
  assert.equal(verdict(pairs, 1).say, 'few lines');
  const same = Array.from({ length: 4 }, (_, i) => ({ mask: halves(6)[i], right: [63, 63] }));
  assert.equal(luck(same, 6), 1);
  assert.equal(verdict(same, 6).say, 'unclear');
  assert.ok(halves(5).every((m) => [2, 3].includes(bits(m))));
  assert.equal(bare('वह आया, यहाँ!'), bare('वो आया यहां'));
});
