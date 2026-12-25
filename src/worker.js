import { plan } from './plan.js';
import { summarize, leanFromReaders, MIN_READERS } from './stats.js';

const STEPS = new Set(['open', 'start', 'play', 'leave', 'back', 'error', 'end']);
// Two easy questions, so that only people who read Hindi are counted. The right choice is listed first here.
const CHECK = [
  { q: 'इनमें से क्या पीते हैं?', choices: ['चाय', 'कुर्सी', 'जूता'] },
  { q: 'रात के बाद क्या आता है?', choices: ['सुबह', 'पानी', 'किताब'] },
];
const MAX_SESSIONS = 5000, MAX_STEPS = 500;
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const fail = (status, error) => json({ error }, status);

// Only a rough type is kept, never the full browser string.
function device(ua) {
  if (/Android/.test(ua)) return /; wv\)|WhatsApp/.test(ua) ? 'android in-app' : 'android browser';
  if (/iPhone|iPad/.test(ua)) return /Safari\//.test(ua) && !/WhatsApp/.test(ua) ? 'iphone browser' : 'iphone in-app';
  return 'computer';
}
const clipsOf = async (env, set) => (await env.DB.prepare('SELECT * FROM clips WHERE set_name = ? ORDER BY pos').bind(set).all()).results;
const isReader = (session) => session.link.startsWith('read');
const planFor = async (env, session) => plan(await clipsOf(env, session.set_name), session, isReader(session) ? 1 : Number(env.ROUNDS ?? 1));
const needsCheck = (env, session) => isReader(session) || env.CHECK === '1';
const checked = (env, id) => env.DB.prepare("SELECT pos FROM steps WHERE session = ? AND step = 'check'").bind(id).first();
const sessionOf = (env, id) => (typeof id === 'string' && id.length === 36
  ? env.DB.prepare('SELECT * FROM sessions WHERE id = ? AND set_name IN (?, ?)').bind(id, env.GAME_SET, env.READ_SET ?? '').first() : null);
const answered = async (env, id) => (await env.DB.prepare('SELECT COUNT(*) AS n FROM answers WHERE session = ?').bind(id).first()).n;
const closed = (env, now) => Boolean(env.CLOSES_AT) && now >= Date.parse(env.CLOSES_AT);

async function openSession(body, request, env, now) {
  const reading = body.mode === 'read' && Boolean(env.READ_SET);
  const set = reading ? env.READ_SET : env.GAME_SET;
  let session = await sessionOf(env, body.session);
  if (session?.set_name !== set) {
    if (closed(env, now)) return fail(403, 'closed');
    // Someone who has read the lines can't be a counted listener, and the other way round.
    const other = await sessionOf(env, body.other);
    // Only people sent the private key are counted, even after the site opens to everyone.
    const link = reading ? (!hasKey(request, env) ? 'read-public' : other?.set_name === env.READ_FOR ? 'read-seen' : 'read')
      : hasKey(request, env) && env.INVITE && body.link === env.INVITE && !(other && isReader(other) && env.READ_FOR === set) ? 'invite' : 'public';
    // Each link type has its own limit, so a flood on the public link can't lock out invited players.
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE set_name = ? AND link = ?').bind(set, link).first();
    if (n >= MAX_SESSIONS) return fail(503, 'full');
    session = { id: crypto.randomUUID(), set_name: set, link, slot: n % 4 };
    await env.DB.prepare('INSERT INTO sessions (id, set_name, link, slot, device, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(session.id, set, link, session.slot, device(request.headers.get('user-agent') ?? ''), now).run();
  }
  const clips = await planFor(env, session);
  const check = needsCheck(env, session) && !(await checked(env, session.id))
    ? { check: CHECK.map(({ q, choices }) => ({ q, choices: [...choices].sort() })) } : {};
  // Never add the voice, the meaning or the text lean here.
  return json({ ...check, session: session.id, next: await answered(env, session.id), clips: clips.map((c) => ({ file: c.file, words: c.words, a: c.label_a, b: c.label_b })) });
}

async function saveAnswer(body, env, now) {
  const session = await sessionOf(env, body.session);
  if (!session) return fail(404, 'no session');
  if (closed(env, now)) return fail(403, 'closed');
  const clips = await planFor(env, session);
  const { pos, choice } = body;
  if (!Number.isInteger(pos) || pos < 0 || pos >= clips.length || !['a', 'b', 'x'].includes(choice)) return fail(400, 'bad answer');
  if (pos > await answered(env, session.id)) return fail(409, 'out of order');
  await env.DB.prepare('INSERT OR IGNORE INTO answers (session, pos, clip, choice, at) VALUES (?, ?, ?, ?, ?)').bind(session.id, pos, clips[pos].id, choice, now).run();
  return json(env.REVEAL === '1' && !isReader(session) ? { saved: true, answer: clips[pos].meaning } : { saved: true });
}

async function saveCheck(body, env, now) {
  const session = await sessionOf(env, body.session);
  if (!session) return fail(404, 'no session');
  if (closed(env, now)) return fail(403, 'closed');
  if (!Array.isArray(body.picks) || body.picks.length !== CHECK.length) return fail(400, 'bad check');
  const passed = CHECK.every(({ choices }, i) => body.picks[i] === choices[0]) ? 1 : 0;
  // The first try counts. A second one changes nothing.
  await env.DB.prepare("INSERT INTO steps (session, step, pos, ms, at) SELECT ?, 'check', ?, NULL, ? WHERE NOT EXISTS (SELECT 1 FROM steps WHERE session = ? AND step = 'check')")
    .bind(session.id, passed, now, session.id).run();
  return json({ saved: true });
}

async function saveStep(body, env, now) {
  const session = await sessionOf(env, body.session);
  if (!session) return fail(404, 'no session');
  if (!STEPS.has(body.step) || !Number.isInteger(body.pos) || body.pos < 0 || body.pos > 1000) return fail(400, 'bad step');
  const ms = Number.isInteger(body.ms) && body.ms >= 0 && body.ms < 600000 ? body.ms : null;
  await env.DB.prepare('INSERT INTO steps (session, step, pos, ms, at) SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM steps WHERE session = ?) < ?')
    .bind(session.id, body.step, body.pos, ms, now, session.id, MAX_STEPS).run();
  return json({ saved: true });
}

// People who read every line and passed the Hindi questions.
async function readings(env) {
  if (!env.READ_SET || env.READ_FOR !== env.GAME_SET) return { readers: 0, answers: [] };
  const rows = (await env.DB.prepare(`SELECT a.session, c.line, a.choice FROM answers a JOIN sessions s ON s.id = a.session JOIN clips c ON c.set_name = s.set_name AND c.id = a.clip
    WHERE s.set_name = ? AND s.link = 'read' AND EXISTS (SELECT 1 FROM steps k WHERE k.session = s.id AND k.step = 'check' AND k.pos = 1)`).bind(env.READ_SET).all()).results;
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM clips WHERE set_name = ?').bind(env.READ_SET).first();
  const count = new Map();
  for (const r of rows) count.set(r.session, (count.get(r.session) ?? 0) + 1);
  const answers = rows.filter((r) => count.get(r.session) === n);
  return { readers: new Set(answers.map((r) => r.session)).size, answers };
}

async function results(env, now) {
  const link = env.COUNT_LINK ?? 'invite';
  let clips = await clipsOf(env, env.GAME_SET);
  const sessions = (await env.DB.prepare(`SELECT s.*, (SELECT COUNT(*) FROM answers a WHERE a.session = s.id) AS done, (SELECT k.pos FROM steps k WHERE k.session = s.id AND k.step = 'check') AS passed FROM sessions s WHERE set_name = ? AND link = ?`).bind(env.GAME_SET, link).all()).results;
  const played = sessions.filter((s) => s.done > 0);
  const started = env.CHECK === '1' ? played.filter((s) => s.passed === 1) : played;
  const counted = new Set(started.map((s) => s.id));
  const full = new Set(started.filter((s) => s.done >= plan(clips, s, Number(env.ROUNDS ?? 1)).length).map((s) => s.id));
  const base = { closes_at: env.CLOSES_AT ?? null, sample: env.SAMPLE === '1', players: started.length, left_out: played.length - started.length, finished: full.size };
  if (!closed(env, now)) return json({ closed: false, ...base });
  const answers = (await env.DB.prepare('SELECT a.session, a.clip, a.choice FROM answers a JOIN sessions s ON s.id = a.session WHERE s.set_name = ? AND s.link = ?').bind(env.GAME_SET, link).all()).results.filter((a) => counted.has(a.session));
  const read = await readings(env);
  const byPeople = read.readers >= MIN_READERS;
  if (byPeople) {
    const lean = leanFromReaders(read.answers);
    clips = clips.map((c) => ({ ...c, lean: lean.get(c.line) ?? c.lean }));
  }
  const facts = JSON.parse((await env.DB.prepare('SELECT body FROM facts WHERE set_name = ?').bind(env.GAME_SET).first())?.body ?? 'null');
  const readings_by_line = {};
  for (const { line, choice } of read.answers) (readings_by_line[line] ??= { a: 0, b: 0, x: 0 })[choice]++;
  return json({ closed: true, ...base, readers: read.readers, lean_from: byPeople ? 'people' : 'model', readings: readings_by_line, facts, ...summarize(clips, answers, full, facts?.first_take_lines ?? null) });
}

export async function handle(request, env, now = Date.now()) {
  const route = `${request.method} ${new URL(request.url).pathname}`;
  try {
    if (route === 'GET /api/results') return await results(env, now);
    if (request.method !== 'POST') return fail(404, 'not found');
    const text = await request.text();
    if (text.length > 2000) return fail(413, 'too big');
    let body;
    try { body = JSON.parse(text); } catch { return fail(400, 'not json'); }
    if (body === null || typeof body !== 'object') return fail(400, 'not json');
    if (route === 'POST /api/session') return await openSession(body, request, env, now);
    if (route === 'POST /api/answer') return await saveAnswer(body, env, now);
    if (route === 'POST /api/check') return await saveCheck(body, env, now);
    if (route === 'POST /api/step') return await saveStep(body, env, now);
    return fail(404, 'not found');
  } catch (e) {
    console.error(route, e.message);
    return fail(500, 'server');
  }
}

// The site answers "not found" unless the link carries the key once. OPEN=1 makes it public.
// With neither set it stays shut, so a forgotten setting can't open it.
const hasKey = (request, env) => !env.GATE || (request.headers.get('cookie') ?? '').split(/; */).includes(`k=${env.GATE}`);

function keyCookie(request, env) {
  if (!env.GATE) return { open: env.OPEN === '1' };
  const url = new URL(request.url);
  // Safari drops Secure cookies on plain http, which only the local runner uses.
  if (url.searchParams.get('k') === env.GATE) return { open: true, cookie: `k=${env.GATE}; Path=/; ${url.protocol === 'https:' ? 'Secure; ' : ''}HttpOnly; SameSite=Lax; Max-Age=604800` };
  return { open: env.OPEN === '1' || hasKey(request, env) };
}

export default {
  async fetch(request, env) {
    const { open, cookie } = keyCookie(request, env);
    if (!open) return new Response('Not found', { status: 404 });
    const answer = new URL(request.url).pathname.startsWith('/api/') ? await handle(request, env) : await env.ASSETS.fetch(request);
    const r = new Response(answer.body, answer);
    r.headers.set('referrer-policy', 'no-referrer');
    r.headers.set('x-content-type-options', 'nosniff');
    if (env.OPEN !== '1') r.headers.set('x-robots-tag', 'noindex, nofollow');
    if (cookie) r.headers.set('set-cookie', cookie);
    return r;
  },
};
