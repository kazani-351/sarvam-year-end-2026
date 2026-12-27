// Decides which clips one player hears, and in which order.
function seeded(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(list, seed) {
  const random = seeded(seed);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function plan(clips, session, rounds = 1) {
  const voices = [...new Set(clips.map((c) => c.voice))].sort();
  if (voices.length === 1) {
    const inOrder = [...clips].sort((x, y) => x.pos - y.pos);
    if (session.link?.startsWith('read')) return shuffled(inOrder, session.id);
    return Array.from({ length: rounds }, () => inOrder).flat();
  }
  // Two voices: each line once. Four players in a row cover all 4 versions of every line.
  const byLine = new Map();
  for (const c of clips) byLine.set(c.line, [...(byLine.get(c.line) ?? []), c]);
  const lines = [...byLine].sort(([x, cx], [y, cy]) => cx[0].emotion_b.localeCompare(cy[0].emotion_b) || x.localeCompare(y));
  const picked = lines.map(([, versions], i) => {
    const cell = (i + session.slot) % 4;
    return versions.find((c) => c.voice === voices[cell >> 1] && c.meaning === 'ab'[cell & 1]);
  });
  return shuffled(picked, session.id);
}
