// Shows where each session stopped and how long it took. Usage: node scripts/log.mjs [private/game.sqlite]
import { openDb } from './local-db.mjs';
import { plan } from '../src/plan.js';

const { raw } = openDb(process.argv[2] ?? 'private/game.sqlite');
const rounds = Number(process.env.ROUNDS ?? 2);
const mid = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
const secs = (ms) => (ms == null ? '-' : `${(ms / 1000).toFixed(1)}s`);
const sessions = raw.prepare('SELECT * FROM sessions ORDER BY created_at').all();
let started = 0, finished = 0;
for (const s of sessions) {
  const clips = plan(raw.prepare('SELECT * FROM clips WHERE set_name = ? ORDER BY pos').all(s.set_name), s, rounds);
  const steps = raw.prepare('SELECT * FROM steps WHERE session = ? ORDER BY at').all(s.id);
  const ans = raw.prepare('SELECT * FROM answers WHERE session = ? ORDER BY pos').all(s.id);
  const start = steps.find((x) => x.step === 'start')?.at;
  const done = ans.length >= clips.length;
  if (start) started++;
  if (done) finished++;
  const stop = done ? 'FINISHED' : ans.length ? `stopped at clip ${ans.length + 1} of ${clips.length}` : start ? 'stopped before the first answer' : 'opened, never started';
  const n = (k) => steps.filter((x) => x.step === k).length;
  console.log(`\n${new Date(s.created_at).toLocaleString('en-IN')}  ${s.device}  ${s.id.slice(0, 8)}  ${stop}`);
  console.log(`  start to last answer ${start && ans.length ? secs(ans.at(-1).at - start) : '-'}, middle clip ${secs(mid(ans.slice(1).map((a, i) => a.at - ans[i].at)))}, tap to sound ${secs(mid(steps.filter((x) => x.step === 'play' && x.ms != null).map((x) => x.ms)))} (slowest ${secs(Math.max(0, ...steps.filter((x) => x.step === 'play').map((x) => x.ms ?? 0)))})`);
  console.log(`  first round code for score.mjs: ${ans.slice(0, clips.length / rounds).map((a) => a.clip + a.choice).join(' ')}`);
  console.log(`  plays ${n('play')}, left the page ${n('leave')}, came back ${n('back')}, clip errors ${n('error')}`);
}
console.log(`\nOpened ${sessions.length}, started ${started}, finished ${finished}`);
