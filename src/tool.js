// "Test your own line": old wording against new wording, in one blind link. The rules are in RETEST.md.
// These pages are open to everybody. They never touch the tables of the 24-line study.
import { shuffled } from './plan.js';
import { halves, verdict } from './retest.js';
import { sarvam, FEELINGS } from './sarvam.js';

// Two voices for each language, all checked with a real line on 2026-12-27.
export const LANGUAGES = {
  'hi-IN': { name: 'Hindi', voices: ['ritu_hi_conversation', 'kabir_hi_conversational'] },
  'en-IN': { name: 'English', voices: ['ishita_en_customer', 'dev_en_conversational'] },
  'bn-IN': { name: 'Bengali', voices: ['roopa_bn_conversational', 'arnab_bn_conversation'] },
  'gu-IN': { name: 'Gujarati', voices: ['pooja_gu_conversational', 'bhavik_gu_conversation'] },
  'kn-IN': { name: 'Kannada', voices: ['chaitra_kn_conversation', 'chetan_kn_conversation'] },
  'ml-IN': { name: 'Malayalam', voices: ['anagha_ml_companion', 'midhun_ml_companion'] },
  'mr-IN': { name: 'Marathi', voices: ['ishita_mr_conversational', 'nilesh_mr_conversation'] },
  'pa-IN': { name: 'Punjabi', voices: ['harpreet_pa_narration', 'anand_pa_conversation'] },
  'ta-IN': { name: 'Tamil', voices: ['nila_ta_customer', 'arun_ta_customer'] },
  'te-IN': { name: 'Telugu', voices: ['kavitha_te_conversation', 'srinath_te_customer'] },
};
export const LIMITS = { lines: 6, chars: 120, people: [8, 12, 16, 20], takes: 2, perDay: 60 };
const TABLES = [
  `CREATE TABLE IF NOT EXISTS tool_tests (id TEXT PRIMARY KEY, owner TEXT NOT NULL, root TEXT NOT NULL, tries INTEGER NOT NULL, lang TEXT NOT NULL, voice TEXT NOT NULL,
    people INTEGER NOT NULL, state TEXT NOT NULL CHECK (state IN ('making','open','done','stopped')), created_at INTEGER NOT NULL)`,
  'CREATE TABLE IF NOT EXISTS tool_lines (test TEXT NOT NULL, n INTEGER NOT NULL, old TEXT NOT NULL, new TEXT NOT NULL, want TEXT NOT NULL, risk TEXT NOT NULL, PRIMARY KEY (test, n))',
  `CREATE TABLE IF NOT EXISTS tool_clips (id TEXT PRIMARY KEY, test TEXT NOT NULL, n INTEGER NOT NULL, version TEXT NOT NULL CHECK (version IN ('old','new')),
    heard TEXT NOT NULL, exact INTEGER NOT NULL, audio TEXT NOT NULL, UNIQUE (test, n, version))`,
  // Seats 0 and 1 are a pair with opposite halves, then 2 and 3, and so on. session: the first person on that seat to finish.
  'CREATE TABLE IF NOT EXISTS tool_seats (test TEXT NOT NULL, seat INTEGER NOT NULL, mask INTEGER NOT NULL, session TEXT, PRIMARY KEY (test, seat))',
  // seat is empty for people who can listen but never count.
  'CREATE TABLE IF NOT EXISTS tool_sessions (id TEXT PRIMARY KEY, test TEXT NOT NULL, seat INTEGER, mask INTEGER NOT NULL, created_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS tool_sessions_by_test ON tool_sessions (test, seat)',
  `CREATE TABLE IF NOT EXISTS tool_answers (session TEXT NOT NULL, pos INTEGER NOT NULL, n INTEGER NOT NULL, choice TEXT NOT NULL CHECK (choice IN ('want','risk','x')), at INTEGER NOT NULL, PRIMARY KEY (session, pos))`,
  'CREATE TABLE IF NOT EXISTS tool_spend (day TEXT PRIMARY KEY, paise INTEGER NOT NULL)',
];
const made = new WeakSet();
async function tables(DB) {
  if (made.has(DB)) return;
  for (const sql of TABLES) await DB.prepare(sql).run();
  made.add(DB);
}

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
class Stop extends Error { constructor(status, message) { super(message); this.status = status; } }
const need = (ok, message, status = 400) => { if (!ok) throw new Stop(status, message); };
const random = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const isId = (x, n) => typeof x === 'string' && x.length === n && /^[0-9a-f]+$/.test(x);
const dice = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;

// Money is counted before the call, in paise, at list prices rounded up. When the day's limit is reached, nothing more is sent.
async function pay(env, now, paise) {
  const day = new Date(now + 19_800_000).toISOString().slice(0, 10), cap = Number(env.TOOL_RUPEES_A_DAY ?? LIMITS.perDay) * 100;
  await env.DB.prepare('INSERT OR IGNORE INTO tool_spend VALUES (?, 0)').bind(day).run();
  const row = await env.DB.prepare('UPDATE tool_spend SET paise = paise + ? WHERE day = ? AND paise + ? <= ? RETURNING paise').bind(paise, day, paise, cap).first();
  need(row, 'limit', 429);
}
const PRICE = { judge: 1, write: 15, speak: (text) => Math.ceil(text.length * 0.2), hear: (text) => Math.ceil(text.length * 0.12) + 1 };

function line(x) {
  need(x && typeof x === 'object', 'bad line');
  const text = typeof x.text === 'string' ? x.text.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  need(text.length >= 2 && text.length <= LIMITS.chars, 'line length');
  need(/\p{L}/u.test(text) && !/[<>{}[\]\\]/.test(text), 'line text');
  need(Object.hasOwn(FEELINGS, x.want) && Object.hasOwn(FEELINGS, x.risk) && x.want !== x.risk, 'bad feeling');
  return { text, want: x.want, risk: x.risk };
}
const language = (code) => { need(typeof code === 'string' && Object.hasOwn(LANGUAGES, code), 'bad language'); return LANGUAGES[code]; };
async function judge(ctx, q) {
  await pay(ctx.env, ctx.now, PRICE.judge);
  const j = await ctx.ai.judge(q);
  need(j.bad < 0.6, 'not allowed', 422);
  return j;
}

// Saaras may write the same words with other marks, so only letters and vowel signs are compared.
const LOOSE = { यह: 'ये', वह: 'वो' };
export const bare = (s) => s.normalize('NFD').toLowerCase().replace(/\u093c/g, '').replace(/\u0901/g, '\u0902').replace(/यह|वह/g, (w) => LOOSE[w]).replace(/[^\p{L}\p{M}\p{N}]/gu, '');

async function words(ctx, body) {
  language(body.lang);
  const l = line(body);
  return { lean: (await judge(ctx, { line: l.text, ...l })).lean };
}

async function reword(ctx, body) {
  const { name } = language(body.lang), l = line(body);
  await judge(ctx, { line: l.text, ...l });
  await pay(ctx.env, ctx.now, PRICE.write);
  let options;
  try { options = await ctx.ai.reword({ line: l.text, want: l.want, risk: l.risk, language: name }); } catch (e) { if (e.busy) throw e; options = []; }
  const seen = new Set([bare(l.text)]), usable = [];
  for (const o of options.slice(0, 3)) {
    let next;
    try { next = line({ ...l, text: o }).text; } catch { continue; }
    if (!seen.has(bare(next))) { seen.add(bare(next)); usable.push(next); }
  }
  const scored = await Promise.all(usable.map(async (text) => {
    try { const j = await judge(ctx, { line: text, original: l.text, want: l.want, risk: l.risk }); return { text, lean: j.lean, same: j.same >= 0.5 }; } catch (e) { if (e.message === 'not allowed') return null; throw e; }
  }));
  return { options: scored.filter(Boolean).sort((a, b) => b.lean - a.lean) };
}

async function owned(ctx, body) {
  need(isId(body.test, 16) && isId(body.key, 32), 'not found', 404);
  const test = await ctx.env.DB.prepare('SELECT * FROM tool_tests WHERE id = ?').bind(body.test).first();
  need(test && test.owner === await hash(body.key), 'not found', 404);
  return test;
}
const linesOf = async (env, id) => (await env.DB.prepare('SELECT * FROM tool_lines WHERE test = ? ORDER BY n').bind(id).all()).results;

async function create(ctx, body) {
  const { env, now } = ctx, lang = language(body.lang);
  need(lang.voices.includes(body.voice), 'bad voice');
  need(LIMITS.people.includes(body.people), 'bad people');
  need(Array.isArray(body.lines) && body.lines.length >= 1 && body.lines.length <= LIMITS.lines, 'bad lines');
  const lines = body.lines.map((x) => { const old = line({ ...x, text: x?.old }), next = line({ ...x, text: x?.new }); need(bare(old.text) !== bare(next.text), 'same words'); return { ...old, next: next.text }; });
  need(new Set(lines.map((l) => bare(l.text))).size === lines.length, 'line twice');
  let parent = null;
  if (body.parent) parent = await owned(ctx, body.parent);
  await Promise.all(lines.flatMap((l) => [l.text, l.next].map((text) => judge(ctx, { line: text, want: l.want, risk: l.risk }))));
  const id = random(8), key = random(16), ways = halves(lines.length), all = (1 << lines.length) - 1;
  await env.DB.prepare("INSERT INTO tool_tests VALUES (?, ?, ?, ?, ?, ?, ?, 'making', ?)").bind(id, await hash(key), parent?.root ?? id, (parent?.tries ?? 0) + 1, body.lang, body.voice, body.people, now).run();
  for (const [n, l] of lines.entries()) await env.DB.prepare('INSERT INTO tool_lines VALUES (?, ?, ?, ?, ?, ?)').bind(id, n, l.text, l.next, l.want, l.risk).run();
  for (let seat = 0; seat < body.people; seat += 2) {
    const mask = ways[dice(ways.length)];
    await env.DB.prepare('INSERT INTO tool_seats VALUES (?, ?, ?, NULL), (?, ?, ?, NULL)').bind(id, seat, mask, id, seat + 1, all ^ mask).run();
  }
  return { test: id, key };
}

// One clip per request, so the page can show progress and one slow clip can't stop the rest.
async function make(ctx, body) {
  const { env, now, ai } = ctx, test = await owned(ctx, body);
  need(['old', 'new'].includes(body.version) && Number.isInteger(body.n), 'bad clip');
  const l = await env.DB.prepare('SELECT * FROM tool_lines WHERE test = ? AND n = ?').bind(test.id, body.n).first();
  need(l, 'bad clip');
  const find = () => env.DB.prepare('SELECT id, heard, exact FROM tool_clips WHERE test = ? AND n = ? AND version = ?').bind(test.id, body.n, body.version).first();
  const ready = await find();
  if (ready) return { ...ready, exact: ready.exact === 1 };
  need(test.state === 'making', 'not found', 404);
  const text = l[body.version];
  let audio, heard, exact = false;
  // Only the words decide if a take is kept, never how it sounds.
  for (let take = 0; take < LIMITS.takes && !exact; take++) {
    await pay(env, now, PRICE.speak(text) + PRICE.hear(text));
    audio = await ai.speak(text, test.voice, test.lang);
    heard = (await ai.hear(audio, test.lang)).slice(0, 300);
    exact = bare(heard) === bare(text);
  }
  await env.DB.prepare('INSERT OR IGNORE INTO tool_clips VALUES (?, ?, ?, ?, ?, ?, ?)').bind(random(12), test.id, body.n, body.version, heard, exact ? 1 : 0, audio).run();
  const saved = await find();
  return { ...saved, exact: saved.exact === 1 };
}

async function open(ctx, body) {
  const test = await owned(ctx, body), { env } = ctx;
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM tool_clips WHERE test = ?').bind(test.id).first();
  need(n === 2 * (await linesOf(env, test.id)).length, 'clips missing', 409);
  await env.DB.prepare("UPDATE tool_tests SET state = 'open' WHERE id = ? AND state = 'making'").bind(test.id).run();
  return { open: true };
}

// The clips one listener hears, in their own order. Nothing here says which version it is.
async function deck(env, session) {
  const lines = await linesOf(env, session.test);
  const clips = (await env.DB.prepare('SELECT id, n, version FROM tool_clips WHERE test = ?').bind(session.test).all()).results;
  return shuffled(lines.map((l) => ({ ...l, clip: clips.find((c) => c.n === l.n && c.version === (session.mask >> l.n & 1 ? 'new' : 'old')).id })), session.id);
}
const answersOf = async (env, id) => (await env.DB.prepare('SELECT COUNT(*) AS n FROM tool_answers WHERE session = ?').bind(id).first()).n;

async function join(ctx, body) {
  const { env, now } = ctx;
  need(isId(body.test, 16), 'not found', 404);
  const test = await env.DB.prepare('SELECT * FROM tool_tests WHERE id = ?').bind(body.test).first();
  need(test && test.state !== 'making', 'not found', 404);
  let session = isId(body.session, 32) ? await env.DB.prepare('SELECT * FROM tool_sessions WHERE id = ? AND test = ?').bind(body.session, test.id).first() : null;
  if (!session) {
    if (test.state !== 'open') return { over: true, lang: test.lang };
    if (body.fresh === undefined) return { ask: true, lang: test.lang, lines: (await linesOf(env, test.id)).length };
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM tool_sessions WHERE test = ?').bind(test.id).first();
    need(n < test.people * 10, 'full', 503);
    // The maker, people who heard an earlier version and people who don't know the language can listen, but never count.
    const counts = body.fresh === true && !(Array.isArray(body.roots) && body.roots.includes(test.root));
    // Empty seats first, in order, so pairs fill up. Then the seat with the fewest people who haven't finished.
    const seat = counts ? await env.DB.prepare(`SELECT s.seat, s.mask FROM tool_seats s LEFT JOIN tool_sessions p ON p.test = s.test AND p.seat = s.seat
      WHERE s.test = ? AND s.session IS NULL GROUP BY s.seat ORDER BY COUNT(p.id), MAX(p.created_at), s.seat LIMIT 1`).bind(test.id).first() : null;
    const ways = halves((await linesOf(env, test.id)).length);
    session = { id: random(16), test: test.id, seat: seat?.seat ?? null, mask: seat?.mask ?? ways[dice(ways.length)] };
    await env.DB.prepare('INSERT INTO tool_sessions VALUES (?, ?, ?, ?, ?)').bind(session.id, session.test, session.seat, session.mask, now).run();
  }
  const cards = await deck(env, session);
  return { session: session.id, root: test.root, lang: test.lang, next: await answersOf(env, session.id), cards: cards.map((c) => ({ clip: c.clip, words: c[session.mask >> c.n & 1 ? 'new' : 'old'], pair: [c.want, c.risk].sort() })) };
}

async function answer(ctx, body) {
  const { env, now } = ctx;
  need(isId(body.session, 32), 'not found', 404);
  const session = await env.DB.prepare('SELECT * FROM tool_sessions WHERE id = ?').bind(body.session).first();
  need(session, 'not found', 404);
  const cards = await deck(env, session), card = cards[body.pos];
  need(Number.isInteger(body.pos) && card, 'bad answer');
  need(body.choice === 'x' || body.choice === card.want || body.choice === card.risk, 'bad answer');
  need(body.pos <= await answersOf(env, session.id), 'out of order', 409);
  const choice = body.choice === 'x' ? 'x' : body.choice === card.want ? 'want' : 'risk';
  await env.DB.prepare('INSERT OR IGNORE INTO tool_answers VALUES (?, ?, ?, ?, ?)').bind(session.id, body.pos, card.n, choice, now).run();
  if (await answersOf(env, session.id) === cards.length && session.seat !== null) {
    // The first person on a seat to finish takes it, and only while the test is open.
    await env.DB.prepare("UPDATE tool_seats SET session = ? WHERE test = ? AND seat = ? AND session IS NULL AND EXISTS (SELECT 1 FROM tool_tests t WHERE t.id = ? AND t.state = 'open')").bind(session.id, session.test, session.seat, session.test).run();
    await env.DB.prepare("UPDATE tool_tests SET state = 'done' WHERE id = ? AND state = 'open' AND NOT EXISTS (SELECT 1 FROM tool_seats s WHERE s.test = ? AND s.session IS NULL)").bind(session.test, session.test).run();
  }
  return { saved: true };
}

async function result(ctx, body) {
  const test = await owned(ctx, body), { env } = ctx, lines = await linesOf(env, test.id);
  const seats = (await env.DB.prepare('SELECT * FROM tool_seats WHERE test = ? ORDER BY seat').bind(test.id).all()).results;
  const complete = [];
  for (let i = 0; i < seats.length; i += 2) if (seats[i].session && seats[i + 1].session) complete.push([seats[i], seats[i + 1]]);
  const { started } = await env.DB.prepare('SELECT COUNT(*) AS started FROM tool_sessions WHERE test = ? AND seat IS NOT NULL').bind(test.id).first();
  const clips = (await env.DB.prepare('SELECT id, n, version, heard, exact FROM tool_clips WHERE test = ?').bind(test.id).all()).results;
  const base = {
    state: test.state, people: test.people, counted: complete.length * 2, waiting: seats.filter((s) => s.session).length - complete.length * 2, started, tries: test.tries, lang: test.lang, voice: test.voice,
    lines: lines.map((l) => ({ old: l.old, new: l.new, want: l.want, risk: l.risk, clips: Object.fromEntries(clips.filter((c) => c.n === l.n).map((c) => [c.version, { id: c.id, heard: c.heard, exact: c.exact === 1 }])) })),
  };
  // No score leaves the server before the test is over.
  if (test.state === 'open' || test.state === 'making') return base;
  const rows = (await env.DB.prepare(`SELECT a.session, a.n FROM tool_answers a JOIN tool_seats s ON s.session = a.session WHERE s.test = ? AND a.choice = 'want'`).bind(test.id).all()).results;
  const right = new Map();
  for (const { session, n } of rows) right.set(session, (right.get(session) ?? 0) | 1 << n);
  return { ...base, result: verdict(complete.map(([a, b]) => ({ mask: a.mask, right: [right.get(a.session) ?? 0, right.get(b.session) ?? 0] })), lines.length, test.state === 'stopped') };
}

async function stop(ctx, body) {
  const test = await owned(ctx, body);
  await ctx.env.DB.prepare("UPDATE tool_tests SET state = 'stopped' WHERE id = ? AND state = 'open'").bind(test.id).run();
  return result(ctx, body);
}

async function clip(env, id) {
  need(isId(id, 24), 'not found', 404);
  const row = await env.DB.prepare('SELECT audio FROM tool_clips WHERE id = ?').bind(id).first();
  need(row, 'not found', 404);
  return new Response(Uint8Array.from(atob(row.audio), (c) => c.charCodeAt(0)), { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'private, max-age=86400' } });
}

const ROUTES = { words, reword, create, make, open, join, answer, result, stop };
const COSTLY = new Set(['words', 'reword', 'create', 'make']);
const allowed = async (limiter, request) => !limiter || (await limiter.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })).success;

export async function tool(request, env, now = Date.now()) {
  const name = new URL(request.url).pathname.slice('/tool/api/'.length);
  try {
    if (request.method === 'GET' && name === 'about') return json({ languages: LANGUAGES, limits: LIMITS });
    await tables(env.DB);
    if (request.method === 'GET' && name.startsWith('clip/')) return await clip(env, name.slice(5));
    need(request.method === 'POST' && Object.hasOwn(ROUTES, name), 'not found', 404);
    need(await allowed(COSTLY.has(name) ? env.TOOL_COSTLY : env.ALL_CALLS, request), 'slow down', 429);
    const text = await request.text();
    need(text.length <= 8000, 'too big', 413);
    let body;
    try { body = JSON.parse(text); } catch { throw new Stop(400, 'not json'); }
    need(body !== null && typeof body === 'object' && !Array.isArray(body), 'not json');
    const ai = env.SARVAM ?? (env.SARVAM_API_KEY ? sarvam(env.SARVAM_API_KEY) : null);
    need(ai || !COSTLY.has(name), 'no key', 503);
    return json(await ROUTES[name]({ env, now, ai }, body));
  } catch (e) {
    if (e instanceof Stop) return json({ error: e.message }, e.status);
    console.error('tool', name.split('/')[0], e.message);
    return json({ error: e.busy ? 'busy' : 'server' }, e.busy ? 503 : 500);
  }
}
