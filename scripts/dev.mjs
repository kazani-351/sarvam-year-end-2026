// Runs the game on this computer: static files from public/ and the same API code as the real site.
// PORT=8791 GAME_SET=control ROUNDS=2 GATE=secret node scripts/dev.mjs
// SAMPLE_PLAYERS=10 node scripts/dev.mjs shows the results page with made-up players.
// Add SAMPLE_NONE=both or SAMPLE_NONE=flash to make voices that carry no emotion.
// Add SAMPLE_EVEN=1 to make 18 lines even, which shows the fallback headline.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import site from '../src/worker.js';
import { openDb, loadSet, loadSample, loadReading } from './local-db.mjs';

const { PORT = '8791', GAME_SET = 'control', DB_FILE } = process.env;
const root = fileURLToPath(new URL('../public', import.meta.url));
// FAKE=1 answers for Sarvam on /tool/, so no key or credit is used. With SARVAM_API_KEY set and no FAKE, the calls are real.
const fake = process.env.FAKE && (await import('./fake-sarvam-tool.mjs')).default;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.m4a': 'audio/mp4' };
mkdirSync(new URL('../private', import.meta.url), { recursive: true });
const { SAMPLE_PLAYERS } = process.env;
const db = openDb(SAMPLE_PLAYERS ? ':memory:' : DB_FILE ?? fileURLToPath(new URL('../private/game.sqlite', import.meta.url)));
let env = { ...process.env, OPEN: process.env.OPEN ?? (process.env.GATE ? '0' : '1'), GAME_SET, DB: db, ...(fake && { SARVAM: fake }) };
if (SAMPLE_PLAYERS) {
  loadSample(db, { players: Number(SAMPLE_PLAYERS), ...(process.env.SAMPLE_NONE && { rate: { flash: 0.41, latest: process.env.SAMPLE_NONE === 'both' ? 0.41 : 0.8 }, pull: 0, seed: 11 }), ...(process.env.SAMPLE_EVEN && { leans: [0.2, 0.5, 0.5, 0.5] }) });
  env = { ...env, GAME_SET: 'sample', SAMPLE: '1', CLOSES_AT: '2026-01-01T00:00:00Z' };
} else if (existsSync(new URL(`../private/${GAME_SET}/KEY.json`, import.meta.url))) loadSet(db, GAME_SET);
else if (fake) console.log('No clips for the game here, so only /tool/ works.');
else throw Error(`Make the ${GAME_SET} clips first, or start with FAKE=1 to try only /tool/`);
if (env.READ_SET) loadReading(db);
if (process.env.PEOPLE) db.raw.exec(readFileSync(process.env.PEOPLE, 'utf8')); // private/people/codes.sql

env.ASSETS = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const page = pathname.endsWith('/') ? `${pathname}index.html` : extname(pathname) ? pathname : `${pathname}.html`; // like Cloudflare does
    const path = resolve(root, `.${decodeURIComponent(page)}`);
    const type = types[extname(path)];
    if (!path.startsWith(root + sep) || !type || request.method !== 'GET') return new Response('Not found', { status: 404 });
    try { return new Response(await readFile(path), { headers: { 'content-type': type } }); } catch { return new Response('Not found', { status: 404 }); }
  },
};

createServer(async (req, res) => {
  try {
    const chunks = [];
    let size = 0;
    for await (const c of req) { size += c.length; if (size > 9000) { res.writeHead(413).end(); return; } chunks.push(c); }
    const r = await site.fetch(new Request(new URL(req.url, 'http://local'), { method: req.method, headers: Object.fromEntries(['user-agent', 'cookie', 'content-type', 'x-key'].map((k) => [k, req.headers[k] ?? ''])), body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    console.error(req.method, req.url.split('?')[0], e.message);
    res.writeHead(500).end();
  }
}).listen(Number(PORT), '127.0.0.1', () => console.log(`Ready on http://127.0.0.1:${PORT}`));
