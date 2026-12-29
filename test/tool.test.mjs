import test from 'node:test';
import assert from 'node:assert/strict';
import site from '../src/worker.js';
import { bare, network, tool } from '../src/tool.js';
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
    async read(line) { log.push(['read', line]); return { kind: 0.2, unfriendly: 0.7, plain: 0.1, bad: line.includes('गाली') ? 0.9 : 0 }; },
    async reword({ line }) { log.push(['reword']); return [`${line} जी`, line, `${line}!!`, 'x']; },
    ...over };
}
const world = (extra = {}) => ({ DB: openDb(), GATE: 'secret', GAME_SET: 'final', SARVAM: fake(), ASSETS: { fetch: async () => new Response('page') }, ...extra });
async function call(env, name, body, headers = {}) {
  const r = await site.fetch(new Request(`https://x/tool/api/${name}`, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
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
  // The study's key is in every listener's link, so it gives no extra money here.
  assert.equal((await call(env, 'words', q, { cookie: 'k=secret' })).status, 429);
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

test('people who join at the same moment get different seats', async () => {
  const env = world(), id = await ready(env);
  await Promise.all(Array.from({ length: 8 }, () => call(env, 'join', { test: id.test, fresh: true })));
  const seats = env.DB.raw.prepare('SELECT seat FROM tool_sessions ORDER BY seat').all().map((r) => r.seat);
  assert.deepEqual(seats, [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('one connection has its own daily share, and people who never count can\'t fill a test', async () => {
  const env = world({ TOOL_RUPEES_A_DAY: '1', TOOL_RUPEES_EACH: '0.02' }), q = { lang: 'hi-IN', text: 'खाना बन गया', want: 'kind', risk: 'angry' };
  const from = (ip) => call(env, 'words', q, { 'cf-connecting-ip': ip });
  assert.deepEqual([(await from('1.1.1.1')).status, (await from('1.1.1.1')).status, (await from('1.1.1.1')).error, (await from('2.2.2.2')).status], [200, 200, 'your limit', 200]);
  assert.doesNotMatch(JSON.stringify(env.DB.raw.prepare('SELECT * FROM tool_spend').all()), /1\.1\.1\.1/);
  assert.equal(network('2405:201:aa::1'), network('2405:201:aa:0:9:8:7:6'));
  assert.notEqual(network('2405:201:aa:1::1'), network('2405:201:aa:2::1'));
  const open = world(), id = await ready(open);
  for (let i = 0; i < 80; i++) await call(open, 'join', { test: id.test, fresh: false }, { 'cf-connecting-ip': `3.3.3.${i % 2}` });
  assert.equal((await call(open, 'join', { test: id.test, fresh: false })).error, 'full');
  assert.equal((await call(open, 'join', { test: id.test, fresh: true })).status, 200);
});

test('clips are private until the test opens, and deleting a test removes everything', async () => {
  const env = world(), own = await call(env, 'create', { lang: 'hi-IN', voice: 'ritu_hi_conversation', people: 8, lines: LINES.slice(0, 1) }), id = { test: own.test, key: own.key };
  const { id: clip } = await call(env, 'make', { ...id, n: 0, version: 'old' });
  assert.equal((await call(env, `clip/${clip}`)).status, 404);
  assert.equal((await call(env, `clip/${clip}`, undefined, { 'x-key': own.key })).status, 200);
  await call(env, 'make', { ...id, n: 0, version: 'new' });
  await call(env, 'open', id);
  assert.equal((await call(env, `clip/${clip}`)).status, 200);
  await call(env, 'join', { test: own.test, fresh: true });
  assert.equal((await call(env, 'remove', { ...id, key: '0'.repeat(32) })).status, 404);
  assert.equal((await call(env, 'remove', id)).status, 200);
  assert.equal((await call(env, `clip/${clip}`)).status, 404);
  assert.equal((await call(env, 'result', id)).status, 404);
  assert.equal((await call(env, 'join', { test: own.test, fresh: true })).over, true);
  for (const table of ['tool_lines', 'tool_clips', 'tool_sessions', 'tool_answers']) assert.equal(env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0);
});

test('the off switch, other websites, and lines with numbers, links or hidden characters', async () => {
  const q = { lang: 'hi-IN', text: 'खाना बन गया', want: 'kind', risk: 'angry' };
  assert.equal((await call(world({ TOOL_OFF: '1' }), 'words', q)).error, 'closed');
  const env = world();
  assert.equal((await call(env, 'words', q, { 'content-type': 'text/plain' })).status, 415);
  for (const text of ['कॉल करो 98765 43210', 'देखो www.example.com', 'देखो abc.shop', 'देखो abc .com', 'देखो बैंक.com', 'देखो बैंक.भारत', 'देखो ａｂｃ．ｃｏｍ', 'देखो abc。com', 'कोड 9,8,7,6,5,4', 'नमस्ते\u202eabc', 'नम\u200bस्ते जी']) assert.equal((await call(env, 'words', { ...q, text })).error, 'line text', text);
  assert.equal((await call(env, 'words', { ...q, text: 'क\u200dष आज 5 बजे' })).status, 200);
  for (const text of ['Please wait. Come in tomorrow.', 'डॉ. शर्मा आज नहीं आएँगे।', 'आपकी किस्त 2,500 रुपये है।', 'ठीक है... आराम से आओ।']) assert.equal((await call(env, 'words', { ...q, text })).status, 200, text);
  assert.equal((await call(env, 'words', { ...q, want: ['kind'], risk: 'kind' })).error, 'bad feeling');
  assert.equal((await call(world({ SARVAM: fake({ judge: async () => ({ lean: 0.5, same: 1, bad: null }) }) }), 'words', q)).status, 422);
});

test('every opened test on the same lines is a try, and a first take survives a failed second one', async () => {
  const env = world(), first = await ready(env);
  await ready(env, { parent: first });
  assert.equal((await call(env, 'result', await ready(env, { parent: first }))).tries, 3);
  let n = 0;
  const shaky = world({ SARVAM: fake({ hear: async () => 'कुछ और', speak: async () => { if (n++) throw Object.assign(Error('x'), { busy: true }); return btoa('a'); } }) });
  const own = await call(shaky, 'create', { lang: 'hi-IN', voice: 'ritu_hi_conversation', people: 8, lines: LINES.slice(0, 1) });
  const c = await call(shaky, 'make', { test: own.test, key: own.key, n: 0, version: 'old' });
  assert.deepEqual([c.status, c.exact, c.heard], [200, false, 'कुछ और']);
});

test('one connection can not use up the listeners of the day, and old codes disappear', async () => {
  const env = world(), id = await ready(env, { people: 20 }), join = (ip) => call(env, 'join', { test: id.test, fresh: false }, { 'cf-connecting-ip': ip });
  for (let i = 0; i < 60; i++) assert.equal((await join('4.4.4.4')).status, 200);
  assert.equal((await join('4.4.4.4')).error, 'your limit');
  assert.equal((await join('5.5.5.5')).status, 200);
  const rows = () => env.DB.raw.prepare("SELECT day FROM tool_spend WHERE day LIKE '% %'").all().map((r) => r.day.slice(0, 10));
  assert.ok(rows().length > 2);
  const tomorrow = Date.now() + 86_400_000;
  await tool(new Request('https://x/tool/api/words', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: 'hi-IN', text: 'खाना बन गया', want: 'kind', risk: 'angry' }) }), env, tomorrow);
  assert.equal(new Set(rows()).size, 1);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM tool_salt').get().n, 1);
  // A slow request from yesterday arrives now. Today's counters stay.
  const before = env.DB.raw.prepare('SELECT * FROM tool_spend WHERE day >= ? ORDER BY day').all(rows()[0]);
  await join('4.4.4.4');
  assert.deepEqual(env.DB.raw.prepare('SELECT * FROM tool_spend WHERE day >= ? ORDER BY day').all(before[0].day), before);
});

test('a clip that finishes after its test was deleted is not kept, and side by side tests are numbered in order', async () => {
  let finish;
  const env = world({ SARVAM: fake({ speak: () => new Promise((r) => { finish = () => r(btoa('a')); }) }) });
  const own = await call(env, 'create', { lang: 'hi-IN', voice: 'ritu_hi_conversation', people: 8, lines: LINES.slice(0, 1) }), id = { test: own.test, key: own.key };
  const late = call(env, 'make', { ...id, n: 0, version: 'old' });
  while (!finish) await new Promise((r) => setTimeout(r, 1));
  await call(env, 'remove', id);
  const pending = finish; finish = null; pending();
  while (!finish) await new Promise((r) => setTimeout(r, 1)); // the second take
  finish();
  assert.equal((await late).status, 404);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM tool_clips').get().n, 0);
  const two = world(), first = await ready(two), made = [];
  for (let i = 0; i < 2; i++) made.push(await call(two, 'create', { lang: 'hi-IN', voice: 'ritu_hi_conversation', people: 8, lines: LINES.slice(0, 1), parent: first }));
  const tries = [];
  for (const { test: t, key } of made) { for (const version of ['old', 'new']) await call(two, 'make', { test: t, key, n: 0, version }); await call(two, 'open', { test: t, key }); tries.push((await call(two, 'result', { test: t, key })).tries); }
  assert.deepEqual(tries, [2, 3]);
});

test('a delete that fails halfway can be repeated, and a mix of old and new lines is checked', async () => {
  const env = world(), id = await ready(env), prepare = env.DB.prepare;
  env.DB.prepare = (sql) => { if (sql.startsWith('DELETE FROM tool_clips')) throw Error('database'); return prepare(sql); };
  assert.equal((await call(env, 'remove', id)).status, 500);
  env.DB.prepare = prepare;
  assert.equal((await call(env, 'join', { test: id.test, fresh: true })).over, true);
  assert.equal((await call(env, 'remove', id)).status, 200);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM tool_clips').get().n, 0);
  assert.equal(env.DB.raw.prepare('SELECT state FROM tool_tests').get().state, 'removed');
  // Fine line by line and version by version, bad only when an old and a new line are heard together.
  const mixed = world({ SARVAM: fake({ judge: async ({ line }) => ({ lean: 0.5, same: 1, bad: line.includes(LINES[0].old) && line.includes(LINES[1].new) ? 0.9 : 0 }) }) });
  assert.equal((await call(mixed, 'create', { lang: 'hi-IN', voice: 'ritu_hi_conversation', people: 8, lines: LINES.slice(0, 2) })).status, 422);
});

test('the box at the top gives three answers, counts as a paid call and blocks bad lines', async () => {
  const env = world({ TOOL_RUPEES_A_DAY: '0.02' });
  assert.equal((await call(env, 'read', { text: 'खाना बन गया' })).text, '{"kind":0.2,"unfriendly":0.7,"plain":0.1}');
  assert.equal((await call(env, 'read', { text: 'यह गाली है' })).status, 422);
  assert.equal((await call(env, 'read', { text: 'खाना बन गया' })).status, 429);
  for (const text of ['', '???', 'क'.repeat(121), null, ['खाना']]) assert.equal((await call(world(), 'read', { text })).status, 400);
});

test('every route that costs money has the tighter limit', async () => {
  const shut = { limit: async () => ({ success: false }) }, open = { limit: async () => ({ success: true }) };
  for (const name of ['read', 'words', 'reword', 'create', 'make']) assert.equal((await call(world({ TOOL_COSTLY: shut, TOOL_CALLS: open }), name, {})).error, 'slow down', name);
  assert.notEqual((await call(world({ TOOL_COSTLY: shut, TOOL_CALLS: open }), 'join', {})).error, 'slow down');
});
