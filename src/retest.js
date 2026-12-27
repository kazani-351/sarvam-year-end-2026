// The maths behind RETEST.md. Pure functions, so they can be tested without a server.
export const MIN_PEOPLE = 8, MIN_LINES = 4;
export const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };

// Every way to give one person half of the lines in the new version. With an odd number, one half is a line bigger.
export function halves(lines) {
  const out = [];
  for (let m = 0; m < 1 << lines; m++) if (Math.abs(2 * bits(m) - lines) <= 1) out.push(m);
  return out;
}

// pairs: [{ mask, right: [first, second] }]. Bit k of mask: the first person heard line k in the new version, the second in the old one.
// Bit k of right: that person understood line k.
function gap(mask, [one, two], lines) {
  const rest = ((1 << lines) - 1) ^ mask;
  return bits(one & mask) - bits(one & rest) + bits(two & rest) - bits(two & mask);
}

// How often would luck alone make a gap at least this big, if the version made no difference? Exact, over every way to deal the halves.
export function luck(pairs, lines) {
  const ways = halves(lines);
  let chance = new Map([[0, 1]]);
  for (const { right } of pairs) {
    const next = new Map();
    for (const [sum, p] of chance) for (const m of ways) { const s = sum + gap(m, right, lines); next.set(s, (next.get(s) ?? 0) + p / ways.length); }
    chance = next;
  }
  const seen = Math.abs(pairs.reduce((s, p) => s + gap(p.mask, p.right, lines), 0));
  let total = 0;
  for (const [s, p] of chance) if (Math.abs(s) >= seen) total += p;
  return Math.min(1, total);
}

// What the result screen may say. early: the maker stopped the test before the chosen number was reached.
export function verdict(pairs, lines, early = false) {
  const full = (1 << lines) - 1, sum = (f) => pairs.reduce((s, p) => s + f(p), 0);
  const fresh = sum(({ mask, right: [a, b] }) => bits(a & mask) + bits(b & full & ~mask));
  const old = sum(({ mask, right: [a, b] }) => bits(a & full & ~mask) + bits(b & mask));
  const people = pairs.length * 2, of = pairs.length * lines;
  const say = early || people < MIN_PEOPLE ? 'few people' : lines < MIN_LINES ? 'few lines' : luck(pairs, lines) >= 0.05 ? 'unclear' : fresh > old ? 'new' : 'old';
  const by_line = Array.from({ length: lines }, (_, k) => ({
    old: sum(({ mask, right: [a, b] }) => (mask >> k & 1 ? b : a) >> k & 1),
    new: sum(({ mask, right: [a, b] }) => (mask >> k & 1 ? a : b) >> k & 1),
    of: pairs.length,
  }));
  return { say, people, old, new: fresh, of, by_line };
}
