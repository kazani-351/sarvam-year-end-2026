import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import site, { handle } from '../src/worker.js';
import { plan } from '../src/plan.js';
import { summarize, verdict, range, leanFromReaders } from '../src/stats.js';
import { openDb, loadSet, loadSample, loadReading } from '../scripts/local-db.mjs';

function game(extra = {}, sample = { players: 0 }) {
  const DB = openDb();
  loadSample(DB, sample);
  for (const [code, kind] of [['listener', 'listener'], ['second22', 'listener'], ['third333', 'listener'], ['mytest22', 'test']]) DB.raw.prepare('INSERT INTO people VALUES (?, ?)').run(code, kind);
  return { DB, GAME_SET: 'sample', ...(sample.players || sample.unfinished ? { SAMPLE: '1' } : {}), ...extra };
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
  const s = await call(env, 'session', { code: 'listener' });
  assert.equal(s.clips.length, 24);
  assert.doesNotMatch(s.text, /flash|latest|bulbul|meaning|lean|voice|"id"|sample|slot/i);
  assert.deepEqual(Object.keys(s.clips[0]).sort(), ['a', 'b', 'file', 'words']);
  const quiet = game();
  const q = await call(quiet, 'session', {});
  assert.equal((await call(quiet, 'answer', { session: q.session, pos: 0, choice: 'a' })).text, '{"saved":true}');
});

test('answers save once, in order, and survive coming back', async () => {
  const env = game({ REVEAL: '1' });
  const { session } = await call(env, 'session', { code: 'listener' });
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

test('after closing anyone can play a whole game, and nothing in the results changes', async () => {
  const end = Date.parse('2030-01-01T00:00:00Z');
  const env = game({ CHECK: '1', REVEAL: '1', CLOSES_AT: '2030-01-01T00:00:00Z', READ_SET: 'read', READ_FOR: 'sample' });
  env.DB.raw.prepare("INSERT INTO people (code, kind) VALUES ('counted1', 'listener')").run();
  const early = await call(env, 'session', { code: 'counted1' }, end - 1000);
  await call(env, 'check', { session: early.session, picks: ['चाय', 'सुबह'] }, end - 1000);
  await call(env, 'answer', { session: early.session, pos: 0, choice: 'a' }, end - 1000);
  const before = await call(env, 'results', undefined, end);
  assert.equal(before.players, 1);
  assert.equal((await call(env, 'answer', { session: early.session, pos: 1, choice: 'a' }, end)).status, 403);
  // The same phone and personal link, a new visitor with that link, and a new visitor without one.
  for (const body of [{ session: early.session, code: 'counted1' }, { code: 'counted1' }, {}]) {
    const late = await call(env, 'session', body, end);
    assert.ok(late.late && late.session !== early.session && late.clips.length === 24);
    assert.equal((await call(env, 'check', { session: late.session, picks: ['चाय', 'सुबह'] }, end)).saved, true);
    for (let pos = 0; pos < 24; pos++) assert.equal((await call(env, 'answer', { session: late.session, pos, choice: 'a' }, end)).saved, true);
    assert.equal((await call(env, 'score', { session: late.session }, end)).total, 24);
    // Coming back with the personal link in the address continues the same run.
    assert.deepEqual([(await call(env, 'session', { ...body, session: late.session }, end)).session, (await call(env, 'session', { ...body, session: late.session }, end)).next], [late.session, 24]);
  }
  assert.deepEqual(await call(env, 'results', undefined, end), before);
  assert.equal((await call(env, 'session', { mode: 'read' }, end)).status, 403);
  assert.equal(early.late, undefined);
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

test('LATE_PLAY=0 refuses new runs after closing, and nothing before', async () => {
  const end = Date.parse('2030-01-02'), env = game({ CLOSES_AT: '2030-01-01T00:00:00Z', LATE_PLAY: '0' });
  assert.equal((await call(env, 'session', {}, Date.parse('2029-12-31'))).late, undefined);
  assert.equal((await call(env, 'session', {}, end)).error, 'closed');
});

test('HOLD_RESULTS=1 shows how many finished after closing, and no score', async () => {
  const end = Date.parse('2030-01-01'), env = game({ CLOSES_AT: '2030-01-01T00:00:00Z', HOLD_RESULTS: '1' }, { players: 5 });
  const r = await call(env, 'results', undefined, end);
  assert.deepEqual([r.held, r.finished], [true, 5]);
  assert.doesNotMatch(r.text, /voices|headline|lines|missed|facts|right|latest|flash/);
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
  assert.equal((await call(env, 'session', { code: 'listener' })).status, 200);
});

function readGame(extra = {}) {
  const env = game({ READ_SET: 'read', READ_FOR: 'sample', ...extra });
  loadReading(env.DB);
  return env;
}
async function readAll(env, choose, picks = ['चाय', 'सुबह'], lines = 24) {
  const s = await call(env, 'session', { mode: 'read' });
  await call(env, 'check', { session: s.session, picks });
  for (let pos = 0; pos < lines; pos++) await call(env, 'answer', { session: s.session, pos, choice: choose(s.clips[pos].words) });
  return s;
}

test('the reading test shows 24 lines in different orders, with no clip and no answer', async () => {
  const env = readGame({ REVEAL: '1' });
  const a = await call(env, 'session', { mode: 'read' }), b = await call(env, 'session', { mode: 'read' });
  assert.equal(new Set(a.clips.map((c) => c.words)).size, 24);
  assert.notDeepEqual(a.clips, b.clips);
  assert.ok(a.clips.every((c) => c.file === ''));
  assert.equal(a.check.length, 2);
  assert.equal((await call(env, 'answer', { session: a.session, pos: 0, choice: 'a' })).text, '{"saved":true}');
  assert.deepEqual((await call(env, 'session', { mode: 'read', session: a.session })).clips, a.clips);
});

test('readers and listeners stay separate', async () => {
  const env = readGame();
  const link = (id) => env.DB.raw.prepare('SELECT link FROM sessions WHERE id = ?').get(id).link;
  const reader = await call(env, 'session', { mode: 'read' });
  const listener = await call(env, 'session', { code: 'listener' });
  assert.deepEqual([link(reader.session), link(listener.session)], ['read', 'invite']);
  assert.equal(link((await call(env, 'session', { code: 'listener', other: reader.session })).session), 'public');
  assert.equal(link((await call(env, 'session', { mode: 'read', other: listener.session })).session), 'read-seen');
  const now = { ...env, READ_FOR: 'final' }; // the live setting while an older set is playing
  assert.equal(link((await call(now, 'session', { code: 'listener', other: reader.session })).session), 'invite');
  assert.equal(link((await call(now, 'session', { mode: 'read', other: listener.session })).session), 'read');
});

test('the Hindi questions count once, are checked on the server, and leave people out of the results', async () => {
  const env = game({ CHECK: '1', CLOSES_AT: '2030-01-01T00:00:00Z' });
  const ids = [];
  for (const [code, picks] of [['listener', ['चाय', 'सुबह']], ['second22', ['चाय', 'पानी']], ['third333', null]]) {
    const s = await call(env, 'session', { code });
    ids.push(s.session);
    if (picks) await call(env, 'check', { session: s.session, picks });
    await call(env, 'answer', { session: s.session, pos: 0, choice: 'a' });
  }
  await call(env, 'check', { session: ids[1], picks: ['चाय', 'सुबह'] });
  assert.equal((await call(env, 'step', { session: ids[2], step: 'check', pos: 1 })).status, 400);
  assert.equal((await call(env, 'session', { session: ids[0] })).check, undefined);
  const r = await call(env, 'results', undefined, Date.parse('2030-01-02'));
  assert.deepEqual([r.players, r.left_out, r.voices.reduce((n, v) => n + v.total, 0)], [1, 2, 1]);
});

test('a line leans at 80% of readers, and "either" counts against it', () => {
  const say = (line, a, b, x) => [...'a'.repeat(a), ...'b'.repeat(b), ...'x'.repeat(x)].map((choice) => ({ line, choice }));
  const lean = leanFromReaders([...say('1', 8, 2, 0), ...say('2', 7, 3, 0), ...say('3', 0, 8, 2), ...say('4', 7, 0, 3), ...say('5', 1, 7, 0), ...say('6', 2, 6, 0)]);
  assert.deepEqual([...lean.values()], [1, 0.5, 0, 0.5, 0, 0.5]);
});

test('people decide the lean only from 8 readers who finished and passed', async () => {
  const env = readGame({ CLOSES_AT: '2030-01-01T00:00:00Z' });
  const late = Date.parse('2030-01-02');
  const source = async () => { const r = await call(env, 'results', undefined, late); return [r.readers, r.lean_from]; };
  for (let i = 0; i < 7; i++) await readAll(env, () => 'a');
  await readAll(env, () => 'a', ['जूता', 'सुबह']);
  await readAll(env, () => 'a', undefined, 23);
  assert.deepEqual(await source(), [7, 'model']);
  await readAll(env, () => 'a');
  assert.deepEqual(await source(), [8, 'people']);
});

test('nobody can pass the Hindi questions after closing time', async () => {
  const end = Date.parse('2030-01-01T00:00:00Z');
  const env = game({ CHECK: '1', CLOSES_AT: '2030-01-01T00:00:00Z' });
  const { session } = await call(env, 'session', { code: 'listener' }, end - 1000);
  await call(env, 'answer', { session, pos: 0, choice: 'a' }, end - 1000);
  assert.equal((await call(env, 'check', { session, picks: ['चाय', 'सुबह'] }, end)).status, 403);
  assert.equal((await call(env, 'results', undefined, end)).players, 0);
});

test('after the site opens, only people with the private key are counted', async () => {
  const env = readGame({ GATE: 'tok', OPEN: '1', ASSETS: { fetch: async () => new Response('page') } });
  const open = async (body, cookie = '') => {
    const r = await site.fetch(new Request('https://x/api/session', { method: 'POST', headers: { cookie }, body: JSON.stringify(body) }), env);
    return env.DB.raw.prepare('SELECT link FROM sessions WHERE id = ?').get((await r.json()).session).link;
  };
  assert.deepEqual([await open({ mode: 'read' }), await open({ code: 'listener' }), await open({ mode: 'read' }, 'k=wrong')], ['read-public', 'public', 'read-public']);
  assert.deepEqual([await open({ mode: 'read' }, 'k=tok'), await open({ code: 'listener' }, 'k=tok')], ['read', 'invite']);
  const page = await site.fetch(new Request('https://x/?k=tok'), env);
  assert.match(page.headers.get('set-cookie'), /k=tok/);
});

test('a failed clip drops its whole line, and the game stays balanced with 23, 22 and 20 lines', async () => {
  const { lines } = JSON.parse(readFileSync(new URL('../lines/final.json', import.meta.url)));
  for (const failing of [['F03'], ['F03', 'F15'], ['F01', 'F02', 'F03', 'F04'], ['F01', 'F09', 'F14', 'F22']]) {
    const dir = mkdtempSync(join(tmpdir(), 'drop-'));
    mkdirSync(join(dir, 'private/final'), { recursive: true });
    mkdirSync(join(dir, 'lines'));
    writeFileSync(join(dir, 'lines/final.json'), JSON.stringify({ lines }));
    const key = lines.flatMap((l) => ['latest', 'flash'].flatMap((voice) => ['a', 'b'].map((answer) => ({ id: `${l.id}${voice}${answer}`, line: l.id, words: l.text, voice, answer, ok: !(failing.includes(l.id) && voice === 'flash' && answer === 'b') }))));
    writeFileSync(join(dir, 'private/final/KEY.json'), JSON.stringify(key));
    const DB = openDb();
    const left = 24 - failing.length;
    assert.deepEqual(loadSet(DB, 'final', pathToFileURL(`${dir}/`)), { clips: left * 4, dropped: failing });
    const clips = DB.raw.prepare('SELECT * FROM clips').all(), heard = new Map();
    for (let n = 0; n < 12; n++) {
      const p = plan(clips, { id: `p${n}`, slot: n % 4 });
      assert.equal(new Set(p.map((c) => c.line)).size, left);
      const latest = p.filter((c) => c.voice === 'latest').length;
      assert.ok(Math.abs(latest - (left - latest)) <= 2);
      p.forEach((c) => heard.set(c.id, (heard.get(c.id) ?? 0) + 1));
    }
    assert.equal(heard.size, left * 4);
    assert.ok([...heard.values()].every((n) => n === 3));
  }
});

const pair = (line, lean, voice = 'latest') => ['a', 'b'].map((meaning) => ({ id: `${line}${voice}${meaning}`, line, words: line, voice, meaning, emotion_a: 'happy', emotion_b: 'angry', file: '', lean }));

test('the headline counts voice, words and "can\'t tell" only where the voice goes against the words', () => {
  const clips = Array.from({ length: 8 }, (_, i) => pair(`L${i}`, i < 4 ? 1 : 0)).flat().concat(pair('E', 0.5));
  const answers = clips.map((c, i) => ({ session: 's', clip: c.id, choice: c.line === 'L0' ? 'x' : c.line === 'L1' ? 'a' : c.meaning }));
  const { headline } = summarize(clips, answers, new Set());
  assert.deepEqual([headline.leaning, headline.lines, headline.kind], [8, 9, 'against']);
  assert.deepEqual(headline.against.voices, [{ voice: 'latest', voice_won: 6, words_won: 1, cant_tell: 1, total: 8 }]);
  assert.ok(Math.abs(headline.shift.voices[0].moved - (8 / 9 - 1 / 9)) < 1e-9);
});

test('7 leaning lines give the fallback, and exactly 25% or 75% is not a lean', () => {
  const at = (n, lean) => summarize(Array.from({ length: n }, (_, i) => pair(`L${i}`, lean)).flat(), [], new Set()).headline;
  assert.deepEqual([at(8, 0.8).kind, at(7, 0.8).kind], ['against', 'shift']);
  assert.deepEqual([at(9, 0.75).leaning, at(9, 0.25).leaning, at(9, 0.76).leaning, at(9, 0.24).leaning], [0, 0, 9, 9]);
});

test('following only the words moves the answers by 0, and following only the voice by 100', () => {
  const clips = Array.from({ length: 8 }, (_, i) => pair(`L${i}`, i % 2)).flat();
  const moved = (choose) => summarize(clips, clips.map((c) => ({ session: 's', clip: c.id, choice: choose(c) })), new Set()).headline;
  const words = moved((c) => (c.lean ? 'a' : 'b')), voice = moved((c) => c.meaning);
  assert.deepEqual([words.shift.voices[0].moved, words.against.voices[0].voice_won], [0, 0]);
  assert.deepEqual([voice.shift.voices[0].moved, voice.against.voices[0].voice_won], [1, 8]);
});

test('the first-take headline uses only lines where every clip was a first take', async () => {
  const env = game({ CLOSES_AT: '2026-01-01T00:00:00Z' }, { players: 8 });
  const r = await call(env, 'results');
  assert.deepEqual([r.headline.lines, r.first_takes.lines], [24, 21]);
  assert.ok(r.first_takes.against.voices[0].total < r.headline.against.voices[0].total);
  assert.equal(r.facts.near[0].voice, 'flash');
  assert.ok(r.headline.against.gap && r.headline.shift.gap);
});

// 12 made-up listeners on the final 24 lines, answering by a rule.
function sunday(choose) {
  const DB = openDb();
  loadSample(DB, { players: 0 });
  const clips = DB.raw.prepare('SELECT * FROM clips').all(), answers = [], finished = new Set();
  for (let n = 0; n < 12; n++) {
    finished.add(`p${n}`);
    plan(clips, { id: `p${n}`, slot: n % 4 }).forEach((c, i) => answers.push({ session: `p${n}`, clip: c.id, choice: choose(c, i, n) }));
  }
  return summarize(clips, answers, finished).headline;
}
const passes = (choose) => sunday(choose).shift.voices.map((v) => v.carries), won = (choose) => sunday(choose).against.net.map((v) => v.won);

test('voices that carry no emotion do not pass the first check, and one good voice passes alone', () => {
  assert.deepEqual(passes((c) => (c.lean > 0.5 ? 'a' : 'b')), [false, false]);
  assert.deepEqual(passes(() => 'x'), [false, false]);
  assert.deepEqual(passes((c, i, n) => 'ab'[(i * 7 + n * 5 + (i >> 2)) % 2]), [false, false]);
  assert.deepEqual(passes((c) => (c.voice === 'latest' ? c.meaning : c.lean > 0.5 ? 'a' : 'b')), [false, true]);
  const few = summarize([...pair('L', 1)], [], new Set(['a', 'b', 'c', 'd', 'e'])).headline.shift.voices[0];
  assert.equal(few.carries, null);
});

test('each voice gets its own answer: it beat its words, the words won, or we can\'t tell', () => {
  const byWords = (c) => (c.lean > 0.5 ? 'a' : 'b');
  // Follows the voice only where the words lean neither way, so some emotion got across and the words still win.
  const weak = (c) => (c.lean === 0.5 ? c.meaning : byWords(c));
  assert.deepEqual(won((c) => c.meaning), ['voice', 'voice']);
  assert.deepEqual(won(weak), ['words', 'words']);
  assert.deepEqual(won(byWords), ['failed', 'failed']);
  assert.deepEqual(won((c) => (c.voice === 'latest' ? c.meaning : byWords(c))), ['failed', 'voice']);
  assert.deepEqual(won(() => 'x'), ['failed', 'failed']);
  assert.deepEqual(won((c, i, n) => (c.lean === 0.5 || (i + n) % 2 ? c.meaning : byWords(c))), ['unclear', 'unclear']);
  // Always picking the opposite of the words follows the voice on these lines, but no emotion got across.
  assert.deepEqual(won((c) => (c.lean > 0.5 ? 'b' : 'a')), ['failed', 'failed']);
  // A failed voice stays failed even if too few listeners heard it on the leaning lines.
  const even = Array.from({ length: 8 }, (_, i) => pair(`E${i}`, 0.5)).flat(), ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.equal(summarize(even, ids.flatMap((session) => even.map((c) => ({ session, clip: c.id, choice: 'x' }))), new Set(ids)).headline.against.net[0].won, 'failed');
  const clips = Array.from({ length: 8 }, (_, i) => pair(`L${i}`, 1)).flat();
  assert.equal(summarize(clips, [], new Set(['a', 'b', 'c', 'd', 'e'])).headline.against.net[0].won, null);
});

async function playAs(env, body, answers, startAt, right = true) {
  const s = await call(env, 'session', body, startAt);
  for (let pos = 0; pos < answers; pos++) {
    const clip = env.DB.raw.prepare('SELECT meaning FROM clips WHERE file = ? AND words = ?').get(s.clips[pos].file, s.clips[pos].words);
    await call(env, 'answer', { session: s.session, pos, choice: right ? clip.meaning : 'x' }, startAt + pos + 1);
  }
  return s.session;
}
const end = Date.parse('2030-01-01T00:00:00Z');
const counted = async (env) => { const r = await call(env, 'results', undefined, end); return { players: r.players, finished: r.finished, repeats: r.repeats, answers: r.voices.reduce((n, v) => n + v.total, 0), cant_tell: r.lines.reduce((n, l) => n + l.a.x + l.b.x, 0) }; };

test('two runs on one code, a forwarded link and the test code: only the first real run counts', async () => {
  const env = game({ CLOSES_AT: '2030-01-01T00:00:00Z' });
  await playAs(env, { code: 'mytest22' }, 24, 1000, false);           // the builder's own test link
  await playAs(env, { code: 'listener' }, 0, 2000, false);            // opened on one phone, nothing answered
  await playAs(env, { code: 'listener' }, 24, 3000, true);            // the real run
  await playAs(env, { code: 'listener' }, 24, 4000, false);           // the same person again in a private window
  await playAs(env, { code: 'listener' }, 24, 5000, false);           // a friend it was forwarded to
  await playAs(env, { code: 'zzzzzzzz' }, 24, 6000, false);           // a made-up code
  await playAs(env, {}, 24, 7000, false);                             // no code at all
  assert.deepEqual(await counted(env), { players: 1, finished: 1, repeats: 2, answers: 24, cant_tell: 0 });
  await playAs(env, { code: 'second22' }, 24, 8000, true);
  assert.deepEqual(await counted(env), { players: 2, finished: 2, repeats: 2, answers: 48, cant_tell: 0 });
});

test('the first answer decides which run counts, even if that run stops early', async () => {
  const env = game({ CLOSES_AT: '2030-01-01T00:00:00Z' });
  await playAs(env, { code: 'listener' }, 5, 1000, true);
  await playAs(env, { code: 'listener' }, 24, 2000, false);
  assert.deepEqual(await counted(env), { players: 1, finished: 0, repeats: 1, answers: 5, cant_tell: 0 });
});

test('coming back continues, a second person on the same phone gets their own run, and public players can\'t be counted later', async () => {
  const env = game();
  const link = (id) => env.DB.raw.prepare('SELECT link FROM sessions WHERE id = ?').get(id).link;
  const first = await playAs(env, { code: 'listener' }, 3, 1000);
  assert.equal((await call(env, 'session', { code: 'listener', session: first })).session, first);
  assert.equal((await call(env, 'session', { session: first })).session, first);
  const second = (await call(env, 'session', { code: 'second22', session: first })).session;
  assert.notEqual(second, first);
  assert.equal(link(second), 'invite');
  const visitor = await playAs(env, {}, 2, 2000);
  assert.equal(link((await call(env, 'session', { code: 'third333', session: visitor })).session), 'public');
});

test('a code needs the private key, and works at most 5 times', async () => {
  const env = game({ GATE: 'tok', OPEN: '1' });
  const open = async (cookie) => {
    const r = await site.fetch(new Request('https://x/api/session', { method: 'POST', headers: { cookie }, body: JSON.stringify({ code: 'listener' }) }), env);
    const { session } = await r.json();
    return session ? env.DB.raw.prepare('SELECT link FROM sessions WHERE id = ?').get(session).link : r.status;
  };
  assert.equal(await open(''), 'public');
  const got = [];
  for (let i = 0; i < 6; i++) got.push(await open('k=tok'));
  assert.deepEqual(got, ['invite', 'invite', 'invite', 'invite', 'invite', 429]);
});

test('strangers are slowed down, invited people are not', async () => {
  let left = 2;
  const seen = [];
  const env = game({ NEW_GAMES: { limit: async ({ key }) => { seen.push(key); return { success: left-- > 0 }; } } });
  const visit = async (body) => (await handle(new Request('http://x/api/session', { method: 'POST', headers: { 'cf-connecting-ip': '1.2.3.4' }, body: JSON.stringify(body) }), env)).status;
  assert.deepEqual([await visit({}), await visit({}), await visit({}), await visit({ code: 'listener' })], [200, 200, 429, 200]);
  assert.deepEqual(new Set(seen), new Set(['1.2.3.4']));
  const stored = JSON.stringify(['sessions', 'runs', 'steps', 'people'].map((t) => env.DB.raw.prepare(`SELECT * FROM ${t}`).all()));
  assert.doesNotMatch(stored, /1\.2\.3\.4/);
  const busy = game({ ALL_CALLS: { limit: async () => ({ success: false }) } });
  assert.equal((await call(busy, 'session', {})).status, 429);
});

test('the score appears only after the last answer, and only when answers are shown', async () => {
  const env = game({ REVEAL: '1' });
  const s = await playAs(env, { code: 'listener' }, 23, 1000);
  assert.equal((await call(env, 'score', { session: s })).status, 409);
  await call(env, 'answer', { session: s, pos: 23, choice: 'x' });
  assert.equal((await call(env, 'score', { session: s })).text, '{"right":23,"total":24,"share":false}');
  assert.equal((await call({ ...env, OPEN: '1' }, 'score', { session: s })).share, true);
  assert.equal((await call({ ...env, REVEAL: '0' }, 'score', { session: s })).text, '{}');
});

test('many people asking for the results cannot use up the database, and scores still stay hidden before closing', async () => {
  const count = async (env, times) => {
    const DB = env.DB;
    let reads = 0;
    env.DB = { prepare: (sql) => { reads++; return DB.prepare(sql); } };
    const texts = [];
    for (let i = 0; i < times; i++) texts.push(await (await site.fetch(new Request('https://x/api/results'), env)).text());
    return { reads, texts };
  };
  const one = await count(game({ OPEN: '1', GATE: 'g', CLOSES_AT: '2026-01-01T00:00:00Z' }, { players: 6 }), 1);
  const many = await count(game({ OPEN: '1', GATE: 'g', CLOSES_AT: '2026-01-01T00:00:00Z' }, { players: 6 }), 50);
  assert.equal(many.reads, one.reads);
  assert.equal(new Set(many.texts).size, 1);
  assert.equal(JSON.parse(many.texts[0]).closed, true);
  const early = await count(game({ OPEN: '1', GATE: 'g', CLOSES_AT: '2099-01-01T00:00:00Z' }, { players: 6 }), 2);
  assert.ok(early.texts.every((x) => JSON.parse(x).closed === false && !x.includes('headline')));
  const slowed = await site.fetch(new Request('https://x/api/results'), { ...game({ OPEN: '1', GATE: 'g', CLOSES_AT: '2099-01-01T00:00:00Z' }), ALL_CALLS: { limit: async () => ({ success: false }) } });
  assert.equal(slowed.status, 429);
});
