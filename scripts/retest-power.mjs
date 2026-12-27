// How many people does an honest "old version against new version" retest need?
// Made-up listeners only. Usage: node scripts/retest-power.mjs [trials]
// Numbers from this script are quoted in RETEST.md.
const TRIALS = Number(process.argv[2] ?? 2000), SHUFFLES = 400;

let seed = 27;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const choose = (n, k) => { let c = 1; for (let i = 1; i <= k; i++) c = c * (n - k + i) / i; return c; };
const binom = (n, k, p) => choose(n, k) * p ** k * (1 - p) ** (n - k);

// Fisher's exact test: how often would luck alone split the right answers at least this unevenly?
export function luck(oldRight, oldN, newRight, newN) {
  const all = oldRight + newRight, p = (x) => choose(oldN, x) * choose(newN, all - x) / choose(oldN + newN, all);
  let sum = 0;
  for (let x = Math.max(0, all - newN); x <= Math.min(oldN, all); x++) if (p(x) <= p(oldRight) * (1 + 1e-9)) sum += p(x);
  return sum;
}

// One line. Each person hears one version. How often does a true improvement show?
export function oneLine(each, before, after) {
  let found = 0;
  for (let a = 0; a <= each; a++) for (let b = a + 1; b <= each; b++) if (luck(a, each, b, each) < 0.05) found += binom(each, a, before) * binom(each, b, after);
  return found;
}

// Several lines. Everyone hears every line once, half in the old version and half in the new one.
// Person 2 gets the opposite half to person 1, and so on. The halves are drawn at random.
function halves(lines) {
  const out = [];
  for (let m = 0; m < 1 << lines; m++) if (m.toString(2).replaceAll('0', '').length === lines / 2) out.push(m);
  return out;
}
function study(people, lines, before, gain, sets) {
  const logit = Math.log(before / (1 - before)), full = (1 << lines) - 1;
  const deal = () => { const d = []; while (d.length < people) { const m = sets[Math.floor(rnd() * sets.length)]; d.push(m, full ^ m); } return d; };
  const line = Array.from({ length: lines }, () => logit + 0.8 * gauss()), given = deal();
  // Row i holds the lines person i got right, as bits. Lines differ in difficulty, and so do people.
  const right = given.map((m) => { const own = 0.6 * gauss(); let r = 0; for (let k = 0; k < lines; k++) if (rnd() < 1 / (1 + Math.exp(-(line[k] + own + (m >> k & 1 ? gain : 0))))) r |= 1 << k; return r; });
  const count = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
  // Every line has the same number of old and new hearings, so the plain difference is fair.
  const gap = (d) => d.reduce((s, m, i) => s + count(right[i] & m) - count(right[i] & ~m & full), 0);
  const seen = gap(given);
  let asBig = 1;
  for (let i = 0; i < SHUFFLES; i++) if (Math.abs(gap(deal())) >= Math.abs(seen)) asBig++;
  return { sure: asBig / (SHUFFLES + 1) < 0.05, seen };
}
const pct = (x) => `${Math.round(x * 100)}%`;

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(`2 of 6 against 5 of 6, 12 separate people: luck does this ${pct(luck(2, 6, 5, 6))} of the time`);
  console.log(`0 of 3 against 3 of 3: ${pct(luck(0, 3, 3, 3))}. 0 of 4 against 4 of 4: ${pct(luck(0, 4, 4, 4))}`);
  for (const [b, a] of [[1 / 3, 5 / 6], [0.5, 0.8]]) console.log(`one line, true ${pct(b)} to ${pct(a)}:`, [8, 12, 16, 24, 36, 40, 60, 90].map((n) => `${n} people ${pct(oneLine(n / 2, b, a))}`).join(', '));
  for (const p of [0.5, 0.6]) {
    const low = [0, 1, 2].reduce((s, k) => s + binom(6, k, p), 0), up = [3, 4, 5, 6].reduce((s, k) => s + binom(6, k, p), 0);
    console.log(`unchanged line, true ${pct(p)}: 2 of 6 or worse ${pct(low)} of the time; a repeat with 6 people then beats 2 of 6 ${pct(up)} of the time`);
  }
  for (const lines of [4, 6, 8]) {
    const sets = halves(lines);
    for (const [name, before, gain] of [['no real change', 0.5, 0], ['about 33% to 83%', 1 / 3, 2.5], ['about 50% to 80%', 0.5, 1.6]]) {
      const row = [6, 8, 10, 12, 16, 20].map((n) => { let hit = 0; for (let i = 0; i < TRIALS; i++) { const s = study(n, lines, before, gain, sets); if (s.sure && (gain === 0 || s.seen > 0)) hit++; } return `${n} people ${pct(hit / TRIALS)}`; });
      console.log(`${lines} lines, ${name}:`, row.join(', '));
    }
  }
}
