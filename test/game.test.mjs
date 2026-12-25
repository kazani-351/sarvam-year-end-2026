import test from 'node:test';
import assert from 'node:assert/strict';
import site, { handle } from '../src/worker.js';
import { plan } from '../src/plan.js';
import { summarize, verdict, range } from '../src/stats.js';
import { openDb, loadSample } from '../scripts/local-db.mjs';

function game(extra = {}, sample = { players: 0 }) {
  const DB = openDb();
  loadSample(DB, sample);
  return { DB, GAME_SET: 'sample', INVITE: 'secret', ...extra };
}
async function call(env, path, body, now, ua = 'Mozilla/5.0 (Linux; Android 14; wv) WhatsApp') {
  const r = await handle(new Request(`http://x/api/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'user-agent': ua }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env, now);
  const text = await r.text();
  return { status: r.status, text, ...JSON.parse(text) };
}

test('each player hears 24 different lines, 12 per voice, and 4 players cover all 96 clips', () => {
  const clips = game().DB.raw.prepare('SELECT * FROM clips').all();
  for (let n = 0; n < 400; n += 4) {
    const seen = new Set();
    for (let k = 0; k < 4; k++) {
      const p = plan(clips, { id: `player-${n + k}`, slot: k });
      assert.equal(new Set(p.map((c) => c.line)).size, 24);
      assert.equal(p.filter((c) => c.voice === 'flash').length, 12);
      for (const v of ['flash', 'latest']) for (const e of ['angry', 'scared']) assert.equal(p.filter((c) => c.voice === v && c.meaning === 'b' && c.emotion_b === e).length, 3);
      p.forEach((c) => seen.add(c.id));
    }
    assert.equal(seen.size, 96);
  }
});

test('nothing sent before an answer gives away the voice, the emotion or the lean', async () => {
  const env = game({ REVEAL: '1' });
  const s = await call(env, 'session', { link: 'secret' });
  assert.equal(s.clips.length, 24);
  assert.doesNotMatch(s.text, /flash|latest|bulbul|meaning|lean|voice|"id"|sample|slot/i);
  assert.deepEqual(Object.keys(s.clips[0]).sort(), ['a', 'b', 'file', 'words']);
  const quiet = game();
  const q = await call(quiet, 'session', {});
  assert.equal((await call(quiet, 'answer', { session: q.session, pos: 0, choice: 'a' })).text, '{"saved":true}');
});

test('answers save once, in order, and survive coming back', async () => {
  const env = game({ REVEAL: '1' });
  const { session } = await call(env, 'session', { link: 'secret' });
  assert.equal((await call(env, 'answer', { session, pos: 1, choice: 'a' })).status, 409);
  assert.equal((await call(env, 'answer', { session, pos: 0, choice: 'a' })).status, 200);
  assert.equal((await call(env, 'answer', { session, pos: 0, choice: 'b' })).status, 200);
  assert.equal(env.DB.raw.prepare('SELECT choice FROM answers').all().map((r) => r.choice).join(), 'a');
  const back = await call(env, 'session', { session });
  assert.equal(back.session, session);
  assert.equal(back.next, 1);
});

test('bad requests are refused', async () => {
  const env = game();
  const { session } = await call(env, 'session', {});
  for (const body of [{ session, pos: 0, choice: 'c' }, { session, pos: -1, choice: 'a' }, { session, pos: 24, choice: 'a' }, { session, pos: '0', choice: 'a' }]) assert.equal((await call(env, 'answer', body)).status, 400);
  assert.equal((await call(env, 'answer', { session: "' OR 1=1 --", pos: 0, choice: 'a' })).status, 404);
  for (const body of ['nope', 'null', '3']) assert.equal((await call(env, 'answer', body)).status, 400);
  assert.equal((await call(env, 'answer', 'x'.repeat(3000))).status, 413);
  assert.equal((await call(env, 'step', { session, step: 'hack', pos: 0 })).status, 400);
  assert.equal((await call(env, 'nothing', {})).status, 404);
});

test('only a rough device type is stored', async () => {
  const env = game();
  await call(env, 'session', {});
  assert.deepEqual({ ...env.DB.raw.prepare('SELECT device, link FROM sessions').get() }, { device: 'android in-app', link: 'public' });
});

test('scores stay hidden until closing time, and late answers are refused', async () => {
  const end = Date.parse('2026-12-29T18:00:00+05:30');
  const env = game({ CLOSES_AT: '2026-12-29T18:00:00+05:30' }, { players: 10 });
  const before = await call(env, 'results', undefined, end - 60000);
  assert.equal(before.closed, false);
  assert.equal(before.finished, 10);
  assert.equal(before.voices, undefined);
  const { session } = await call(env, 'session', {}, end - 60000);
  assert.equal((await call(env, 'answer', { session, pos: 0, choice: 'a' }, end)).status, 403);
  const after = await call(env, 'results', undefined, end);
  assert.equal(after.closed, true);
  assert.equal(after.voices.reduce((n, v) => n + v.total, 0), 240);
});

test('public sessions never count', async () => {
  const env = game({ CLOSES_AT: '2026-01-01T00:00:00Z' }, { players: 6 });
  env.DB.raw.prepare("INSERT INTO sessions VALUES ('p','sample','public',0,'computer',0)").run();
  env.DB.raw.prepare("INSERT INTO answers VALUES ('p',0,'s00','a',0)").run();
  assert.equal((await call(env, 'results')).voices.reduce((n, v) => n + v.total, 0), 144);
});

test('5, 6, 10, 19 and 20 finishers get the right level of claim', async () => {
  for (const [players, level, gap, emotions] of [[0, 'counts', false, 0], [5, 'counts', false, 0], [6, 'voices', true, 0], [10, 'voices', true, 0], [19, 'voices', true, 0], [20, 'emotions', true, 3]]) {
    const r = await call(game({ CLOSES_AT: '2026-01-01T00:00:00Z' }, { players, unfinished: 2 }), 'results');
    assert.equal(r.finished, players);
    assert.equal(r.players, players + 2);
    assert.deepEqual([r.level, Boolean(r.gap), r.emotionGaps.length], [level, gap, emotions]);
  }
});

test('voice, words, reversed, unclear and few are told apart', () => {
  const c = (a, b, x = 0) => ({ a, b, x, total: a + b + x });
  assert.equal(verdict(c(5, 0), c(1, 4)), 'voice');
  assert.equal(verdict(c(5, 0), c(4, 1)), 'words');
  assert.equal(verdict(c(0, 5), c(5, 0)), 'reversed');
  assert.equal(verdict(c(1, 1, 3), c(1, 1, 3)), 'unclear');
  assert.equal(verdict(c(2, 0), c(0, 5)), 'few');
});

test('a clip is called missed only with 3 answers and none right', () => {
  const clip = (id, meaning) => ({ id, line: 'L', words: 'w', voice: 'latest', meaning, emotion_a: 'happy', emotion_b: 'angry', file: id, lean: 0.9 });
  const say = (n, clipId, choice) => Array.from({ length: n }, (_, i) => ({ session: `s${i}`, clip: clipId, choice }));
  const missed = (n, choice) => summarize([clip('1', 'a'), clip('2', 'b')], say(n, '2', choice), new Set()).missed.length;
  assert.deepEqual([missed(2, 'a'), missed(3, 'a'), missed(3, 'x'), missed(3, 'b')], [0, 1, 1, 0]);
  const w = summarize([clip('1', 'a'), clip('2', 'b')], say(3, '2', 'a'), new Set()).voices[0].wording;
  assert.deepEqual([w.against, w.with], [{ right: 0, total: 3 }, { right: 0, total: 0 }]);
});

test('ranges use the t limit', () => {
  const r = range([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]); // t for 5 = 2.571, so 0.35 +- 0.1964
  assert.ok(Math.abs(r.low - 0.1536) < 0.002 && Math.abs(r.high - 0.5464) < 0.002);
});

test('with a gate, every page, clip and API call needs the key', async () => {
  const env = game({ GATE: 'tok', ASSETS: { fetch: async () => new Response('page') } });
  const get = (path, cookie = '') => site.fetch(new Request(`https://x${path}`, { headers: { cookie } }), env);
  for (const path of ['/', '/?k=wrong', '/clips/control/01.m4a', '/api/results', '/results.html']) assert.equal((await get(path)).status, 404);
  const first = await get('/?k=tok');
  assert.equal(first.status, 200);
  assert.match(first.headers.get('set-cookie'), /k=tok.*Secure; HttpOnly/);
  assert.equal((await get('/clips/control/01.m4a', 'k=tok')).status, 200);
  assert.equal((await get('/', 'k=wrong')).status, 404);
  delete env.GATE;
  for (const path of ['/', '/?k=', '/?k=undefined']) assert.equal((await get(path, 'k=undefined')).status, 404);
  env.OPEN = '1';
  assert.equal((await get('/')).status, 200);
});

test('a flood of public sessions does not lock out invited players', async () => {
  const env = game();
  env.DB.raw.exec("WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 5000) INSERT INTO sessions SELECT 'flood-' || i, 'sample', 'public', 0, 'computer', 0 FROM c");
  assert.equal((await call(env, 'session', {})).status, 503);
  assert.equal((await call(env, 'session', { link: 'secret' })).status, 200);
});
