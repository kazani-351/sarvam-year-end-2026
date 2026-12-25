import { plan } from './plan.js';
import { summarize } from './stats.js';

const STEPS = new Set(['open', 'start', 'play', 'leave', 'back', 'error', 'end']);
const MAX_SESSIONS = 5000, MAX_STEPS = 500;
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const fail = (status, error) => json({ error }, status);

// Only a rough type is kept, never the full browser string.
function device(ua) {
  if (/Android/.test(ua)) return /; wv\)|WhatsApp/.test(ua) ? 'android in-app' : 'android browser';
  if (/iPhone|iPad/.test(ua)) return /Safari\//.test(ua) && !/WhatsApp/.test(ua) ? 'iphone browser' : 'iphone in-app';
  return 'computer';
}
const clipsOf = async (env) => (await env.DB.prepare('SELECT * FROM clips WHERE set_name = ? ORDER BY pos').bind(env.GAME_SET).all()).results;
const sessionOf = (env, id) => (typeof id === 'string' && id.length === 36
  ? env.DB.prepare('SELECT * FROM sessions WHERE id = ? AND set_name = ?').bind(id, env.GAME_SET).first() : null);
const answered = async (env, id) => (await env.DB.prepare('SELECT COUNT(*) AS n FROM answers WHERE session = ?').bind(id).first()).n;
const closed = (env, now) => Boolean(env.CLOSES_AT) && now >= Date.parse(env.CLOSES_AT);

async function openSession(body, request, env, now) {
  let session = await sessionOf(env, body.session);
  if (!session) {
    if (closed(env, now)) return fail(403, 'closed');
    const link = env.INVITE && body.link === env.INVITE ? 'invite' : 'public';
    // Each link type has its own limit, so a flood on the public link can't lock out invited players.
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE set_name = ? AND link = ?').bind(env.GAME_SET, link).first();
    if (n >= MAX_SESSIONS) return fail(503, 'full');
    session = { id: crypto.randomUUID(), link, slot: n % 4 };
    await env.DB.prepare('INSERT INTO sessions (id, set_name, link, slot, device, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(session.id, env.GAME_SET, link, session.slot, device(request.headers.get('user-agent') ?? ''), now).run();
  }
  const clips = plan(await clipsOf(env), session, Number(env.ROUNDS ?? 1));
  // Never add the voice, the meaning or the text lean here.
  return json({ session: session.id, next: await answered(env, session.id), clips: clips.map((c) => ({ file: c.file, words: c.words, a: c.label_a, b: c.label_b })) });
}

async function saveAnswer(body, env, now) {
  const session = await sessionOf(env, body.session);
  if (!session) return fail(404, 'no session');
  if (closed(env, now)) return fail(403, 'closed');
  const clips = plan(await clipsOf(env), session, Number(env.ROUNDS ?? 1));
  const { pos, choice } = body;
  if (!Number.isInteger(pos) || pos < 0 || pos >= clips.length || !['a', 'b', 'x'].includes(choice)) return fail(400, 'bad answer');
  if (pos > await answered(env, session.id)) return fail(409, 'out of order');
  await env.DB.prepare('INSERT OR IGNORE INTO answers (session, pos, clip, choice, at) VALUES (?, ?, ?, ?, ?)').bind(session.id, pos, clips[pos].id, choice, now).run();
  return json(env.REVEAL === '1' ? { saved: true, answer: clips[pos].meaning } : { saved: true });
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

async function results(env, now) {
  const link = env.COUNT_LINK ?? 'invite';
  const clips = await clipsOf(env);
  const sessions = (await env.DB.prepare('SELECT s.*, (SELECT COUNT(*) FROM answers a WHERE a.session = s.id) AS done FROM sessions s WHERE set_name = ? AND link = ?').bind(env.GAME_SET, link).all()).results;
  const started = sessions.filter((s) => s.done > 0);
  const full = new Set(started.filter((s) => s.done >= plan(clips, s, Number(env.ROUNDS ?? 1)).length).map((s) => s.id));
  const base = { closes_at: env.CLOSES_AT ?? null, sample: env.SAMPLE === '1', players: started.length, finished: full.size };
  if (!closed(env, now)) return json({ closed: false, ...base });
  const answers = (await env.DB.prepare('SELECT a.session, a.clip, a.choice FROM answers a JOIN sessions s ON s.id = a.session WHERE s.set_name = ? AND s.link = ?').bind(env.GAME_SET, link).all()).results;
  return json({ closed: true, ...base, ...summarize(clips, answers, full) });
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
    if (route === 'POST /api/step') return await saveStep(body, env, now);
    return fail(404, 'not found');
  } catch (e) {
    console.error(route, e.message);
    return fail(500, 'server');
  }
}

// The site answers "not found" unless the link carries the key once. OPEN=1 makes it public.
// With neither set it stays shut, so a forgotten setting can't open it.
function keyCookie(request, env) {
  if (env.OPEN === '1') return { open: true };
  if (!env.GATE) return { open: false };
  const url = new URL(request.url);
  // Safari drops Secure cookies on plain http, which only the local runner uses.
  if (url.searchParams.get('k') === env.GATE) return { open: true, cookie: `k=${env.GATE}; Path=/; ${url.protocol === 'https:' ? 'Secure; ' : ''}HttpOnly; SameSite=Lax; Max-Age=604800` };
  return { open: (request.headers.get('cookie') ?? '').split(/; */).includes(`k=${env.GATE}`) };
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
