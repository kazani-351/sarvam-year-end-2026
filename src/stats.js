// Turns saved answers into the results page. The limits below were set before anyone played.
export const MIN_FOR_VOICES = 6, MIN_FOR_EMOTIONS = 20, MIN_PER_CLIP = 3, MIN_READERS = 8;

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
  return { mid: m, low: m - e, high: m + e, clear: m - e > 0 || m + e < 0 };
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

// answers: [{ session, clip, choice }]. finished: Set of session ids that answered everything.
export function summarize(clips, answers, finished) {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const voices = [...new Set(clips.map((c) => c.voice))].sort();
  const rows = answers.map((a) => {
    const c = byId.get(a.clip);
    const wording = c.lean == null || (c.lean > 0.25 && c.lean < 0.75) ? 'even' : (c.lean >= 0.75) === (c.meaning === 'a') ? 'with' : 'against';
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
  };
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
    const side = (m) => {
      const clip = pair.find((c) => c.meaning === m);
      const got = rows.filter((r) => r.clip === clip.id);
      return { file: clip.file, a: got.filter((r) => r.choice === 'a').length, b: got.filter((r) => r.choice === 'b').length, x: got.filter((r) => r.choice === 'x').length, total: got.length };
    };
    const a = side('a'), b = side('b'), c = pair[0];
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
