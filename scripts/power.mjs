// How big must the gap between the two voices be before the results page can call it real?
// Made-up listeners, but the real clip assignment (src/plan.js) and the real statistics (src/stats.js).
// Usage: node scripts/power.mjs [players=12] [runs=500]
//
// Each listener has their own skill, each line its own difficulty per voice, and each line's words pull toward
// one emotion. So answers from one listener, and answers to one line, are related, as they would be in real life.
import { readFileSync } from 'node:fs';
import { plan } from '../src/plan.js';
import { summarize, range } from '../src/stats.js';

const PLAYERS = Number(process.argv[2] ?? 12), RUNS = Number(process.argv[3] ?? 500);
const { lines } = JSON.parse(readFileSync(new URL('../lines/final.json', import.meta.url), 'utf8'));
const EMOTION = { happy: 'happy', angry: 'angry', fear: 'scared' };
const clips = lines.flatMap((l) => ['flash', 'latest'].flatMap((voice) => ['a', 'b'].map((meaning) => ({
  id: `${l.id}-${voice}-${meaning}`, file: '', line: l.id, words: l.text, voice, meaning, lean: l.lean, emotion_a: EMOTION[l.a.tag], emotion_b: EMOTION[l.b.tag],
}))));
let s = 20261226;
const random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
const logit = (p) => Math.log(p / (1 - p)), chance = (x) => 1 / (1 + Math.exp(-x));

// How related the answers are, in log-odds. Not measured: no listener has played yet. So three guesses are shown.
const SPREADS = { low: { person: 0.3, taste: 0.2, line: 0.3 }, middle: { person: 0.6, taste: 0.4, line: 0.6 }, high: { person: 1, taste: 0.7, line: 1 } };
const PULL = 0.8, CANT_TELL = 0.3; // how hard the words pull, and how many misses are "can't tell"

// flash and latest: how often a typical listener understands that voice, before the pull of the words.
// same: both voices are exactly alike on every line and for every listener, to count false alarms.
function study(flash, latest, spread, same = false) {
  const base = { flash: logit(flash), latest: logit(latest) }, hard = new Map(clips.map((c) => [`${c.line}${c.voice}`, 0]));
  for (const k of hard.keys()) hard.set(k, normal() * spread.line);
  if (same) for (const l of lines) hard.set(`${l.id}flash`, hard.get(`${l.id}latest`));
  const answers = [], finished = new Set(), offset = Math.floor(random() * 4);
  for (let n = 0; n < PLAYERS; n++) {
    const id = `p${s}-${n}`, skill = normal() * spread.person, likes = same ? 0 : normal() * spread.taste / 2;
    finished.add(id);
    for (const c of plan(clips, { id, slot: (n + offset) % 4 })) {
      const pull = PULL * (2 * c.lean - 1) * (c.meaning === 'a' ? 1 : -1);
      const p = chance(base[c.voice] + skill + (c.voice === 'latest' ? likes : -likes) + hard.get(`${c.line}${c.voice}`) + pull);
      answers.push({ session: id, clip: c.id, choice: random() < p ? c.meaning : random() < CANT_TELL ? 'x' : c.meaning === 'a' ? 'b' : 'a' });
    }
  }
  const out = summarize(clips, answers, finished), h = out.headline, of = (list, v) => list.find((x) => x.voice === v);
  const byId = new Map(clips.map((c) => [c.id, c])), leans = (c) => c.lean < 0.25 || c.lean > 0.75;
  // One voice by itself, only where the words lean the other way: followed the voice minus followed the words.
  const alone = (v) => {
    const each = [...finished].map((id) => answers.filter((a) => a.session === id).map((a) => ({ a, c: byId.get(a.clip) }))
      .filter(({ c }) => c.voice === v && leans(c) && (c.lean > 0.5) !== (c.meaning === 'a')).map(({ a, c }) => (a.choice === c.meaning ? 1 : a.choice === 'x' ? 0 : -1))).filter((l) => l.length).map(mean);
    return range(each);
  };
  const w = Object.fromEntries(h.against.voices.map((x) => [x.voice, x.voice_won / x.total])), a = Object.fromEntries(out.voices.map((x) => [x.voice, x.right / x.total]));
  const size = (g) => (g.high - g.low) / 2, L = alone('latest');
  return {
    against: w.latest - w.flash, againstClear: h.against.gap.clear, againstHalf: size(h.against.gap),
    shift: of(h.shift.voices, 'latest').moved - of(h.shift.voices, 'flash').moved, shiftClear: h.shift.gap.clear, shiftHalf: size(h.shift.gap),
    all: a.latest - a.flash, allClear: out.gap.clear, either: h.against.gap.clear || h.shift.gap.clear,
    followed: w.latest, beat: L.low > 0, lost: L.high < 0, carries: of(h.shift.voices, 'latest').carries, answers: h.against.voices[0].total,
  };
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, pc = (x) => `${Math.round(x * 100)}`.padStart(4);
const many = (...args) => { const r = Array.from({ length: RUNS }, () => study(...args)); return (k) => mean(r.map((x) => Number(x[k]))); };
// The true gap that is found in 80% of studies, read off between two rows.
const need = (rows, gap, found) => { for (let i = 1; i < rows.length; i++) { const [x, y] = [rows[i - 1], rows[i]]; if (y[found] >= 0.8) return pc(x[gap] + (y[gap] - x[gap]) * Math.max(0, (0.8 - x[found]) / (y[found] - x[found]))); } return '  not reached'; };

console.log(`${PLAYERS} finished listeners, ${lines.length} lines, ${RUNS} made-up studies per row. Gaps in points, "found" and "says" in % of studies.`);
for (const [name, spread] of Object.entries(SPREADS)) {
  const none = many(0.6, 0.6, spread, true);
  console.log(`\nANSWERS RELATED: ${name}. If the voices are exactly alike, a gap is still called real: against ${pc(none('againstClear'))}, all-lines shift ${pc(none('shiftClear'))}, either ${pc(none('either'))}`);
  for (const flash of [0.45, 0.6]) {
    const rows = [0, 0.08, 0.15, 0.22, 0.28, 0.35].map((up) => {
      const m = many(flash, flash + up, spread), r = Object.fromEntries(['against', 'againstClear', 'againstHalf', 'shift', 'shiftClear', 'shiftHalf', 'all', 'allClear'].map((k) => [k, m(k)]));
      console.log(`  ${pc(flash)} v ${pc(flash + up)} | against-the-words gap ${pc(r.against)} (+-${pc(r.againstHalf)}) found ${pc(r.againstClear)} | shift gap ${pc(r.shift)} (+-${pc(r.shiftHalf)}) found ${pc(r.shiftClear)} | score gap ${pc(r.all)} found ${pc(r.allClear)}`);
      return r;
    });
    console.log(`  true gap needed for 80%: against ${need(rows, 'against', 'againstClear')}, shift ${need(rows, 'shift', 'shiftClear')}, score ${need(rows, 'all', 'allClear')}`);
  }
  for (const p of [0.5, 0.6, 0.7, 0.8, 0.9]) {
    const m = many(0.6, p, spread);
    console.log(`  one voice alone, understood ${pc(p)}: followed against its words ${pc(m('followed'))} | says "beat its words" ${pc(m('beat'))}, "words won" ${pc(m('lost'))}, passes the first check ${pc(m('carries'))}`);
  }
}
