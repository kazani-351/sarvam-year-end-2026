// "Test your own line": old wording against new wording, in one blind link. The rules are in RETEST.md.
// These pages are open to everybody. They never touch the tables of the 24-line study.
import { shuffled } from './plan.js';
import { halves, verdict } from './retest.js';
import { sarvam, bytes, FEELINGS } from './sarvam.js';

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
export const LIMITS = { lines: 6, chars: 120, people: [8, 12, 16, 20], takes: 2, perDay: 60, each: 12, listenersPerDay: 1500, listenersEach: 60 };
const TABLES = [
  `CREATE TABLE IF NOT EXISTS tool_tests (id TEXT PRIMARY KEY, owner TEXT NOT NULL, root TEXT NOT NULL, tries INTEGER NOT NULL, lang TEXT NOT NULL, voice TEXT NOT NULL,
    people INTEGER NOT NULL, state TEXT NOT NULL CHECK (state IN ('making','open','done','stopped','removed')), created_at INTEGER NOT NULL)`,
  'CREATE TABLE IF NOT EXISTS tool_lines (test TEXT NOT NULL, n INTEGER NOT NULL, old TEXT NOT NULL, new TEXT NOT NULL, want TEXT NOT NULL, risk TEXT NOT NULL, PRIMARY KEY (test, n))',
  `CREATE TABLE IF NOT EXISTS tool_clips (id TEXT PRIMARY KEY, test TEXT NOT NULL, n INTEGER NOT NULL, version TEXT NOT NULL CHECK (version IN ('old','new')),
    heard TEXT NOT NULL, exact INTEGER NOT NULL, audio TEXT NOT NULL, UNIQUE (test, n, version))`,
  // Seats 0 and 1 are a pair with opposite halves, then 2 and 3, and so on. session: the first person on that seat to finish.
  'CREATE TABLE IF NOT EXISTS tool_seats (test TEXT NOT NULL, seat INTEGER NOT NULL, mask INTEGER NOT NULL, session TEXT, PRIMARY KEY (test, seat))',
  // seat is empty for people who can listen but never count.
  'CREATE TABLE IF NOT EXISTS tool_sessions (id TEXT PRIMARY KEY, test TEXT NOT NULL, seat INTEGER, mask INTEGER NOT NULL, created_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS tool_sessions_by_test ON tool_sessions (test, seat)',
  `CREATE TABLE IF NOT EXISTS tool_answers (session TEXT NOT NULL, pos INTEGER NOT NULL, n INTEGER NOT NULL, choice TEXT NOT NULL CHECK (choice IN ('want','risk','x')), at INTEGER NOT NULL, PRIMARY KEY (session, pos))`,
  // day is a date for everybody together, or a date plus a scrambled code for one connection. The code changes daily and no address is stored.
  'CREATE TABLE IF NOT EXISTS tool_spend (day TEXT PRIMARY KEY, paise INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS tool_salt (day TEXT PRIMARY KEY, salt TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS tool_tests_by_root ON tool_tests (root)',
];
const made = new WeakSet();
async function tables(DB) {
  if (made.has(DB)) return;
  for (const sql of TABLES) await DB.prepare(sql).run();
  made.add(DB);
}

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const BLOCK = 0.6; // how sure Prism must be that a line is hateful, a threat or a scam
class Stop extends Error { constructor(status, message) { super(message); this.status = status; } }
const need = (ok, message, status = 400) => { if (!ok) throw new Stop(status, message); };
const random = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const isId = (x, n) => typeof x === 'string' && x.length === n && /^[0-9a-f]+$/.test(x);
const dice = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;

const today = (now) => new Date(now + 19_800_000).toISOString().slice(0, 10); // in India
// Adds to a counter, or refuses if that would pass the limit.
async function take(env, name, amount, most, why) {
  await env.DB.prepare('INSERT OR IGNORE INTO tool_spend VALUES (?, 0)').bind(name).run();
  need(await env.DB.prepare('UPDATE tool_spend SET paise = paise + ? WHERE day = ? AND paise + ? <= ? RETURNING paise').bind(amount, name, amount, most).first(), why, 429);
}
// Money is counted before the call, in paise, at list prices rounded up. When the day's limit is reached, nothing more is sent.
async function pay(env, now, paise, who) {
  const day = today(now), cap = Number(env.TOOL_RUPEES_A_DAY ?? LIMITS.perDay) * 100;
  // One connection first, so somebody who is over their own limit can't use up everybody's.
  await take(env, `${day} ${await code(env, day, who)}`, paise, Math.min(cap, Number(env.TOOL_RUPEES_EACH ?? LIMITS.each) * 100), 'your limit');
  await take(env, day, paise, cap, 'limit');
}
// New listeners are counted for the day as well. Tool and study share one database with a daily limit, and every other row depends on a new listener.
async function admit(env, now, who) {
  const day = today(now);
  await take(env, `${day} heard ${await code(env, day, who)}`, 1, LIMITS.listenersEach, 'your limit');
  await take(env, `${day} listeners`, 1, LIMITS.listenersPerDay, 'full');
}
// One home often has many IPv6 addresses, so only the first half is used.
export function network(address) {
  if (!address.includes(':')) return address;
  const [front, back = ''] = address.split('::'), a = front.split(':').filter(Boolean), b = back.split(':').filter(Boolean);
  return [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b].slice(0, 4).join(':');
}
// A scrambled code for one connection. Only older days are deleted, so a request that started before midnight can't reset today's limits. Yesterday's codes and the salt behind them are deleted, so they can't be traced back.
async function code(env, day, who) {
  if (await env.DB.prepare('INSERT OR IGNORE INTO tool_salt VALUES (?, ?) RETURNING day').bind(day, random(16)).first()) {
    await env.DB.prepare('DELETE FROM tool_salt WHERE day < ?').bind(day).run();
    await env.DB.prepare("DELETE FROM tool_spend WHERE day LIKE '% %' AND substr(day, 1, 10) < ?").bind(day).run();
  }
  const { salt } = await env.DB.prepare('SELECT salt FROM tool_salt WHERE day = ?').bind(day).first();
  return (await hash(`${who} ${salt}`)).slice(0, 24);
}
// create costs Sarvam nothing by itself. Its price keeps anybody from filling the database with empty tests.
const PRICE = { create: 20, judge: 1, write: 15, speak: (text) => Math.ceil(text.length * 0.2), hear: (text) => Math.ceil(text.length * 0.12) + 1 };

const ODD = /[<>{}[\]\\]|(?![\u200c\u200d])\p{C}|https?:|[\p{L}\p{M}\p{N}-]\.\p{L}[\p{L}\p{M}]|\.\s*(com|in|org|net|shop|xyz|co|io|भारत)(?![\p{L}\p{M}])|(\p{N}[^\p{L}]*){6}/iu;
function plainText(x) {
  const text = typeof x === 'string' ? x.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  need(text.length >= 2 && text.length <= LIMITS.chars, 'line length');
  // No code, no hidden characters (Indian scripts need the two joiners), no web addresses and no phone or account numbers.
  need(/\p{L}/u.test(text) && !ODD.test(text.normalize('NFKC').replace(/[。｡]/g, '.')), 'line text');
  return text;
}
function line(x) {
  need(x && typeof x === 'object', 'bad line');
  const text = plainText(x.text);
  need(typeof x.want === 'string' && typeof x.risk === 'string' && Object.hasOwn(FEELINGS, x.want) && Object.hasOwn(FEELINGS, x.risk) && x.want !== x.risk, 'bad feeling');
  return { text, want: x.want, risk: x.risk };
}
const language = (code) => { need(typeof code === 'string' && Object.hasOwn(LANGUAGES, code), 'bad language'); return LANGUAGES[code]; };
async function judge(ctx, q) {
  await ctx.pay(PRICE.judge);
  const j = await ctx.ai.judge(q);
  need(typeof j.bad === 'number' && j.bad < BLOCK, 'not allowed', 422);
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

// For the box at the top of the page: one line, and no feeling to choose.
async function read(ctx, body) {
  const text = plainText(body.text);
  await ctx.pay(PRICE.judge);
  const { bad, ...reads } = await ctx.ai.read(text);
  need(bad < BLOCK, 'not allowed', 422);
  return reads;
}

async function reword(ctx, body) {
  const { name } = language(body.lang), l = line(body);
  await judge(ctx, { line: l.text, ...l });
  await ctx.pay(PRICE.write);
  let options;
  try { options = await ctx.ai.reword({ line: l.text, want: l.want, risk: l.risk, language: name }); } catch (e) { if (e.busy) throw e; options = []; }
  const seen = new Set([bare(l.text)]), usable = [];
  for (const o of options.slice(0, 3)) {
    let next;
    try { next = line({ ...l, text: o }).text; } catch { continue; }
    if (!seen.has(bare(next))) { seen.add(bare(next)); usable.push(next); }
  }
  // The new wording is paid for already, so one failed score doesn't throw the others away.
  const scored = await Promise.allSettled(usable.map(async (text) => { const j = await judge(ctx, { line: text, original: l.text, want: l.want, risk: l.risk }); return { text, lean: j.lean, same: j.same >= 0.5 }; }));
  const good = scored.filter((s) => s.status === 'fulfilled').map((s) => s.value), failed = scored.find((s) => s.status === 'rejected' && s.reason.message !== 'not allowed');
  if (!good.length && failed) throw failed.reason;
  return { options: good.sort((a, b) => b.lean - a.lean) };
}

async function owned(ctx, body) {
  need(isId(body.test, 16) && isId(body.key, 32), 'not found', 404);
  const test = await ctx.env.DB.prepare("SELECT * FROM tool_tests WHERE id = ? AND state <> 'removed'").bind(body.test).first();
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
  await ctx.pay(PRICE.create);
  await Promise.all(lines.flatMap((l) => [l.text, l.next].map((text) => judge(ctx, { line: text, want: l.want, risk: l.risk }))));
  // Harmless lines can still add up to one bad call, so they are read together too. Listeners hear a mix, so old and new are also read as one text.
  for (const all of [lines.map((l) => l.text), lines.map((l) => l.next), lines.flatMap((l) => [l.text, l.next])]) if (all.length > 1) await judge(ctx, { line: all.join(' '), want: lines[0].want, risk: lines[0].risk });
  const id = random(8), key = random(16), ways = halves(lines.length), all = (1 << lines.length) - 1;
  await env.DB.prepare("INSERT INTO tool_tests VALUES (?, ?, ?, 1, ?, ?, ?, 'making', ?)").bind(id, await hash(key), parent?.root ?? id, body.lang, body.voice, body.people, now).run();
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
  let kept = null;
  // Only the words decide if a take is kept, never how it sounds.
  for (let take = 0; take < LIMITS.takes && !kept?.exact; take++) {
    try {
      await ctx.pay(PRICE.speak(text) + PRICE.hear(text));
      const audio = await ai.speak(text, test.voice, test.lang), heard = (await ai.hear(audio, test.lang)).slice(0, 300);
      kept = { audio, heard, exact: bare(heard) === bare(text) };
    } catch (e) { if (!kept) throw e; break; } // a finished first take is better than nothing
  }
  const { audio, heard, exact } = kept;
  // Saved only if the test still exists, so a clip can't outlive a deleted test.
  await env.DB.prepare("INSERT OR IGNORE INTO tool_clips SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM tool_tests WHERE id = ? AND state = 'making')").bind(random(12), test.id, body.n, body.version, heard, exact ? 1 : 0, audio, test.id).run();
  const saved = await find();
  need(saved, 'not found', 404);
  return { ...saved, exact: saved.exact === 1 };
}

async function open(ctx, body) {
  const test = await owned(ctx, body), { env } = ctx;
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM tool_clips WHERE test = ?').bind(test.id).first();
  need(n === 2 * (await linesOf(env, test.id)).length, 'clips missing', 409);
  // Every opened test on these lines is a try, whichever result page it was started from.
  await env.DB.prepare("UPDATE tool_tests SET state = 'open', tries = 1 + (SELECT COUNT(*) FROM tool_tests o WHERE o.root = tool_tests.root AND o.state <> 'making') WHERE id = ? AND state = 'making'").bind(test.id).run();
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
    if (test.state !== 'open') return { over: true, lang: test.lang, language: LANGUAGES[test.lang].name };
    if (body.fresh === undefined) return { ask: true, lang: test.lang, language: LANGUAGES[test.lang].name, lines: (await linesOf(env, test.id)).length };
    need(await allowed(env.TOOL_LISTEN, ctx.who + test.id), 'slow down', 429);
    // The maker, people who heard an earlier version and people who don't know the language can listen, but never count.
    const counts = body.fresh === true && !(Array.isArray(body.roots) && body.roots.includes(test.root));
    // People who don't count have their own limit, so they can't shut out the ones who do.
    const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM tool_sessions WHERE test = ? AND seat IS ${counts ? 'NOT ' : ''}NULL`).bind(test.id).first();
    need(n < test.people * 10, 'full', 503);
    await admit(env, now, ctx.who);
    // Empty seats first, in order, so pairs fill up. Then the seat with the fewest people who haven't finished.
    // Chosen and saved in one step, so people who join at the same moment get different seats.
    const id = random(16), ways = halves((await linesOf(env, test.id)).length);
    const seat = counts ? await env.DB.prepare(`INSERT INTO tool_sessions SELECT ?, s.test, s.seat, s.mask, ? FROM tool_seats s LEFT JOIN tool_sessions p ON p.test = s.test AND p.seat = s.seat
      WHERE s.test = ? AND s.session IS NULL GROUP BY s.seat ORDER BY COUNT(p.id), MAX(p.created_at), s.seat LIMIT 1 RETURNING seat, mask`).bind(id, now, test.id).first() : null;
    session = { id, test: test.id, seat: seat?.seat ?? null, mask: seat?.mask ?? ways[dice(ways.length)] };
    if (!seat) await env.DB.prepare('INSERT INTO tool_sessions VALUES (?, ?, NULL, ?, ?)').bind(id, test.id, session.mask, now).run();
  }
  const cards = await deck(env, session), next = await answersOf(env, session.id);
  if (next === cards.length) await claim(env, session); // in case the last answer was saved but the seat wasn't
  return { session: session.id, root: test.root, lang: test.lang, language: LANGUAGES[test.lang].name, next, cards: cards.map((c) => ({ clip: c.clip, words: c[session.mask >> c.n & 1 ? 'new' : 'old'], pair: [c.want, c.risk].sort() })) };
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
  if (await answersOf(env, session.id) === cards.length) await claim(env, session);
  return { saved: true };
}

// The first person on a seat to finish takes it, and only while the test is open.
async function claim(env, session) {
  if (session.seat === null) return;
  await env.DB.prepare("UPDATE tool_seats SET session = ? WHERE test = ? AND seat = ? AND session IS NULL AND EXISTS (SELECT 1 FROM tool_tests t WHERE t.id = ? AND t.state = 'open')").bind(session.id, session.test, session.seat, session.test).run();
  await env.DB.prepare("UPDATE tool_tests SET state = 'done' WHERE id = ? AND state = 'open' AND NOT EXISTS (SELECT 1 FROM tool_seats s WHERE s.test = ? AND s.session IS NULL)").bind(session.test, session.test).run();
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

// Before a test is open, only its maker can hear the clips. A removed test has none.
async function clip(env, id, key) {
  need(isId(id, 24), 'not found', 404);
  const row = await env.DB.prepare('SELECT c.audio, t.state, t.owner FROM tool_clips c JOIN tool_tests t ON t.id = c.test WHERE c.id = ?').bind(id).first();
  need(row && row.state !== 'removed' && (row.state !== 'making' || (isId(key, 32) && await hash(key) === row.owner)), 'not found', 404);
  return new Response(bytes(row.audio), { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'private, max-age=600' } });
}

// Deletes the lines, clips and answers. Rows without any text stay, so an old link says the test is over.
async function remove(ctx, body) {
  const { id, state } = await owned(ctx, body), { DB } = ctx.env;
  // Closed first, so nothing new is saved. The test itself goes last: if something fails in between, the maker can press delete again.
  await DB.prepare("UPDATE tool_tests SET state = 'stopped' WHERE id = ?").bind(id).run();
  await DB.prepare('DELETE FROM tool_answers WHERE session IN (SELECT id FROM tool_sessions WHERE test = ?)').bind(id).run();
  for (const table of ['tool_clips', 'tool_lines', 'tool_sessions']) await DB.prepare(`DELETE FROM ${table} WHERE test = ?`).bind(id).run();
  // A test that was never opened isn't a try, so nothing of it stays.
  await DB.prepare(state === 'making' ? 'DELETE FROM tool_tests WHERE id = ?' : "UPDATE tool_tests SET state = 'removed' WHERE id = ?").bind(id).run();
  return { removed: true };
}

const ROUTES = { read, words, reword, create, make, open, join, answer, result, stop, remove };
const COSTLY = new Set(['read', 'words', 'reword', 'create', 'make']);
const allowed = async (limiter, key) => !limiter || (await limiter.limit({ key })).success;

export async function tool(request, env, now = Date.now()) {
  const name = new URL(request.url).pathname.slice('/tool/api/'.length), who = network(request.headers.get('cf-connecting-ip') ?? 'unknown');
  try {
    need(env.TOOL_OFF !== '1', 'closed', 503); // the off switch, in the Cloudflare dashboard
    need(await allowed(COSTLY.has(name) ? env.TOOL_COSTLY : env.TOOL_CALLS, who), 'slow down', 429);
    if (request.method === 'GET' && name === 'about') return json({ languages: LANGUAGES, limits: LIMITS });
    await tables(env.DB);
    if (request.method === 'GET' && name.startsWith('clip/')) return await clip(env, name.slice(5), request.headers.get('x-key'));
    need(request.method === 'POST' && Object.hasOwn(ROUTES, name), 'not found', 404);
    // Browsers let other sites send plain text here, but not JSON.
    need(request.headers.get('content-type')?.startsWith('application/json'), 'not json', 415);
    need(Number(request.headers.get('content-length') ?? 0) <= 32_000, 'too big', 413);
    const text = await request.text();
    need(text.length <= 8000, 'too big', 413);
    let body;
    try { body = JSON.parse(text); } catch { throw new Stop(400, 'not json'); }
    need(body !== null && typeof body === 'object' && !Array.isArray(body), 'not json');
    const ai = env.SARVAM ?? (env.SARVAM_API_KEY ? sarvam(env.SARVAM_API_KEY) : null);
    need(ai || !COSTLY.has(name), 'no key', 503);
    return json(await ROUTES[name]({ env, now, ai, who, pay: (paise) => pay(env, now, paise, who) }, body));
  } catch (e) {
    if (e instanceof Stop) return json({ error: e.message }, e.status);
    console.error('tool', name.split('/')[0], e.message);
    return json({ error: e.busy ? 'busy' : 'server' }, e.busy ? 503 : 500);
  }
}
