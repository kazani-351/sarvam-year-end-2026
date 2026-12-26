// Turns saved answers into the results page. The limits below were set before anyone played.
export const MIN_FOR_VOICES = 6, MIN_FOR_EMOTIONS = 20, MIN_PER_CLIP = 3, MIN_READERS = 8, MIN_LEANING = 8;

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// Two-sided t limit (Cornish-Fisher). z = 1.96 for 95%, 2.394 for 98.3%.
function tLimit(z, df) {
  return z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2)
    + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3);
}
export function range(values, z = 1.96) {
  const m = mean(values), n = values.length;
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1));
  const e = tLimit(z, n - 1) * sd / Math.sqrt(n);
  return { mid: m, low: m - e, high: m + e, clear: m - e > 0 || m + e < 0, n };
}

// Which way the words lean, from people who read the lines with no sound. 1 = happy, 0 = the other, 0.5 = even.
export function leanFromReaders(answers) {
  const lines = new Map();
  for (const { line, choice } of answers) {
    const n = lines.get(line) ?? { a: 0, b: 0, x: 0 };
    n[choice]++;
    lines.set(line, n);
  }
  return new Map([...lines].map(([line, n]) => {
    const need = 0.8 * (n.a + n.b + n.x) - 1e-9;
    return [line, n.a >= need ? 1 : n.b >= need ? 0 : 0.5];
  }));
}

// 1 = the words suggest happy, 0 = the other emotion, 0.5 = neither. The model's share must be under 25% or over 75%.
const side = (lean) => (lean == null ? 0.5 : lean > 0.75 ? 1 : lean < 0.25 ? 0 : 0.5);
const many = (list, z) => (list.length >= MIN_FOR_VOICES ? range(list, z) : null);

// The headline, by the rule in lines/RULE.md. Dropped lines are already gone from clips.
function headline(clips, rows, players, voices) {
  const leaning = new Set(clips.filter((c) => side(c.lean) !== 0.5).map((c) => c.line));
  const against = (r) => r.wording === 'against', of = (v) => (r) => r.voice === v;
  const shift = (list) => {
    const happy = list.filter((r) => r.c.meaning === 'a'), other = list.filter((r) => r.c.meaning === 'b');
    const said = (l) => l.filter((r) => r.choice === 'a').length / l.length;
    return happy.length && other.length ? said(happy) - said(other) : null;
  };
  const rate = (list) => (list.length ? list.filter((r) => r.right).length / list.length : null);
  // Each voice on its own: followed the voice (+1), followed the words (-1), can't tell (0), averaged for each finished listener.
  const net = (list) => (list.length ? mean(list.map((r) => (r.right ? 1 : r.choice === 'x' ? 0 : -1))) : null);
  const carries = (voice) => { const each = many(players.map((p) => shift(p.filter(of(voice)))).filter((x) => x !== null)); return { range: each, carries: each ? each.low > 0 : null }; };
  const gap = (score) => many(players.map((p) => [score(p.filter(of(voices[0]))), score(p.filter(of(voices[1])))]).filter(([x, y]) => x !== null && y !== null).map(([x, y]) => x - y));
  return {
    leaning: leaning.size, lines: new Set(clips.map((c) => c.line)).size,
    kind: leaning.size >= MIN_LEANING ? 'against' : 'shift',
    against: {
      voices: voices.map((voice) => {
        const list = rows.filter((r) => r.voice === voice && against(r));
        return { voice, voice_won: list.filter((r) => r.right).length, words_won: list.filter((r) => !r.right && r.choice !== 'x').length, cant_tell: list.filter((r) => r.choice === 'x').length, total: list.length };
      }),
      // A voice that fails the first check gets no verdict. Otherwise "voice" needs the whole likely range above 0, and "words" below 0.
      net: voices.map((voice) => {
        const each = many(players.map((p) => net(p.filter((r) => r.voice === voice && against(r)))).filter((x) => x !== null));
        return { voice, range: each, won: carries(voice).carries === false ? 'failed' : !each ? null : each.low > 0 ? 'voice' : each.high < 0 ? 'words' : 'unclear' };
      }),
      gap: voices.length === 2 ? gap((l) => rate(l.filter(against))) : null,
    },
    shift: {
      voices: voices.map((voice) => {
        // First check: is the whole likely range above 0? If not, we can't show that this voice carries any emotion.
        return { voice, moved: shift(rows.filter(of(voice))), total: rows.filter(of(voice)).length, ...carries(voice) };
      }),
      gap: voices.length === 2 ? gap(shift) : null,
    },
  };
}

// answers: [{ session, clip, choice }]. finished: Set of session ids that answered everything.
export function summarize(clips, answers, finished, firstTakeLines = null) {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const voices = [...new Set(clips.map((c) => c.voice))].sort();
  const rows = answers.map((a) => {
    const c = byId.get(a.clip);
    const wording = side(c.lean) === 0.5 ? 'even' : (side(c.lean) === 1) === (c.meaning === 'a') ? 'with' : 'against';
    return { ...a, c, voice: c.voice, right: a.choice === c.meaning, emotion: c.meaning === 'a' ? c.emotion_a : c.emotion_b, wording };
  });
  const emotions = [...new Set(clips.flatMap((c) => [c.emotion_a, c.emotion_b]))].sort((x, y) => ['happy', 'angry', 'scared'].indexOf(x) - ['happy', 'angry', 'scared'].indexOf(y));
  const count = (list) => ({ right: list.filter((r) => r.right).length, total: list.length });
  const players = [...finished].map((id) => rows.filter((r) => r.session === id));
  const rate = (list) => (list.length ? count(list).right / list.length : null);
  const perPlayer = (one, two) => players.map((p) => [rate(p.filter(one)), rate(p.filter(two))]).filter(([x, y]) => x !== null && y !== null).map(([x, y]) => x - y);

  const out = {
    finished: finished.size,
    level: finished.size < MIN_FOR_VOICES ? 'counts' : finished.size < MIN_FOR_EMOTIONS ? 'voices' : 'emotions',
    voices: voices.map((v) => {
      const mine = rows.filter((r) => r.voice === v);
      return {
        voice: v, ...count(mine),
        emotions: emotions.map((e) => {
          const list = mine.filter((r) => r.emotion === e);
          const each = players.map((p) => rate(p.filter((r) => r.voice === v && r.emotion === e))).filter((x) => x !== null);
          return { emotion: e, ...count(list), range: finished.size >= MIN_FOR_EMOTIONS ? range(each) : null };
        }),
        wording: Object.fromEntries(['with', 'even', 'against'].map((w) => [w, count(mine.filter((r) => r.wording === w))])),
      };
    }),
    gap: null,
    emotionGaps: [],
    headline: headline(clips, rows, players, voices),
  };
  if (firstTakeLines) {
    const keep = new Set(firstTakeLines), only = (list) => list.filter((r) => keep.has(r.c.line));
    out.first_takes = { ...headline(clips.filter((c) => keep.has(c.line)), only(rows), players.map(only), voices), kind: out.headline.kind };
  }
  if (voices.length === 2 && finished.size >= MIN_FOR_VOICES) {
    out.gap = { first: voices[0], second: voices[1], ...range(perPlayer((r) => r.voice === voices[0], (r) => r.voice === voices[1])) };
  }
  if (finished.size >= MIN_FOR_EMOTIONS) {
    for (let i = 0; i < emotions.length; i++) for (let j = i + 1; j < emotions.length; j++) {
      // Three comparisons at once, so each one has to clear a stricter limit.
      out.emotionGaps.push({ first: emotions[i], second: emotions[j], ...range(perPlayer((r) => r.emotion === emotions[i], (r) => r.emotion === emotions[j]), 2.394) });
    }
  }

  // Same words, two emotions. If the answer moves with the voice, the voice did it. If it does not move, the words did.
  out.lines = [...new Set(clips.map((c) => c.line))].sort().flatMap((line) => voices.map((voice) => {
    const pair = clips.filter((c) => c.line === line && c.voice === voice);
    const version = (m) => {
      const clip = pair.find((c) => c.meaning === m);
      const got = rows.filter((r) => r.clip === clip.id);
      return { file: clip.file, a: got.filter((r) => r.choice === 'a').length, b: got.filter((r) => r.choice === 'b').length, x: got.filter((r) => r.choice === 'x').length, total: got.length };
    };
    const a = version('a'), b = version('b'), c = pair[0];
    return { line, voice, words: c.words, emotions: [c.emotion_a, c.emotion_b], lean: c.lean, a, b, verdict: verdict(a, b) };
  }));
  out.missed = clips.map((c) => ({ words: c.words, voice: c.voice, file: c.file, emotion: c.meaning === 'a' ? c.emotion_a : c.emotion_b, ...count(rows.filter((r) => r.clip === c.id)) }))
    .filter((c) => c.total >= MIN_PER_CLIP && c.right === 0);
  return out;
}

export function verdict(a, b) {
  if (a.total < MIN_PER_CLIP || b.total < MIN_PER_CLIP) return 'few';
  const moved = a.a / a.total - b.a / b.total;
  const movedB = b.b / b.total - a.b / a.total;
  const signal = (moved + movedB) / 2;
  if (signal >= 0.5) return 'voice';
  if (signal <= -0.5) return 'reversed';
  for (const k of ['a', 'b']) if (a[k] / a.total >= 0.7 && b[k] / b.total >= 0.7) return 'words';
  return 'unclear';
}
