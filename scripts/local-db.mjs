// A small stand-in for Cloudflare D1, on Node's built-in SQLite.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { plan } from '../src/plan.js';

export function openDb(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const prepare = (sql) => {
    const st = db.prepare(sql);
    let args = [];
    const api = {
      bind(...values) { args = values; return api; },
      async first() { return st.get(...args) ?? null; },
      async all() { return { results: st.all(...args) }; },
      async run() { st.run(...args); return { success: true }; },
    };
    return api;
  };
  return { prepare, raw: db };
}

const EMOTION = { happy: 'happy', angry: 'angry', fear: 'scared' };

// What the results page says about how the clips were made. No clip name appears here.
function facts(all, dropped, lines, near) {
  const words = (id) => lines.find((l) => l.id === id).text;
  const takes = {};
  for (const c of all) {
    const l = lines.find((x) => x.id === c.line), emotion = EMOTION[l[c.answer].tag];
    const t = (takes[`${c.voice ?? 'latest'} ${emotion}`] ??= { voice: c.voice ?? 'latest', emotion, clips: 0, takes: 0, faults: {} });
    t.clips++;
    t.takes += c.takes ?? c.take ?? 1;
    for (const f of c.failed ?? []) t.faults[f.why] = (t.faults[f.why] ?? 0) + 1;
  }
  const first = lines.map((l) => l.id).filter((id) => !dropped.includes(id) && all.filter((c) => c.line === id).every((c) => (c.takes ?? c.take ?? 1) === 1));
  const order = (t) => ['latest', 'flash'].indexOf(t.voice) * 3 + ['happy', 'angry', 'scared'].indexOf(t.emotion);
  return { dropped: dropped.map(words), takes: Object.values(takes).sort((x, y) => order(x) - order(y)), first_take_lines: first, near: near?.filter((n) => !dropped.includes(n.line)).map((n) => ({ words: words(n.line), voice: n.voice })) ?? null };
}

// Loads a rendered set and its private key into the clips table.
export function loadSet(db, set, root = new URL('..', import.meta.url)) {
  const { lines } = JSON.parse(readFileSync(new URL(`lines/${set}.json`, root)));
  const all = JSON.parse(readFileSync(new URL(`private/${set}/KEY.json`, root)));
  // If any version of a line failed, the whole line is dropped for both voices and both emotions.
  const dropped = [...new Set(all.filter((c) => !c.ok).map((c) => c.line))].sort();
  const key = all.filter((c) => !dropped.includes(c.line));
  const add = db.raw.prepare('INSERT OR REPLACE INTO clips (set_name,id,pos,file,line,words,voice,meaning,emotion_a,emotion_b,label_a,label_b,lean) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
  key.forEach((c, i) => {
    const l = lines.find((x) => x.id === c.line);
    add.run(set, c.id, i, `clips/${set}/${c.id}.m4a`, c.line, c.words, c.voice ?? 'latest', c.answer, EMOTION[l.a.tag], EMOTION[l.b.tag], l.a.label, l.b.label, l.lean ?? null);
  });
  const near = new URL(`private/${set}/near.json`, root);
  db.raw.prepare('INSERT OR REPLACE INTO facts VALUES (?, ?)').run(set, JSON.stringify(facts(all, dropped, lines, existsSync(near) ? JSON.parse(readFileSync(near)) : null)));
  return { clips: key.length, dropped };
}

// The final lines with no sound, for the reading test. The table needs a meaning, but nothing uses it here.
export function loadReading(db, root = new URL('..', import.meta.url)) {
  const { lines } = JSON.parse(readFileSync(new URL('lines/final.json', root)));
  const add = db.raw.prepare('INSERT OR REPLACE INTO clips (set_name,id,pos,file,line,words,voice,meaning,emotion_a,emotion_b,label_a,label_b,lean) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
  lines.forEach((l, i) => add.run('read', `r${i + 1}`, i, '', l.id, l.text, 'none', 'a', EMOTION[l.a.tag], EMOTION[l.b.tag], l.a.label, l.b.label, null));
  return lines.length;
}

// Made-up players on a made-up 96-clip set that borrows the control audio. Only for checking the results page.
export function loadSample(db, { set = 'sample', players = 10, unfinished = 0, rate = { flash: 0.55, latest: 0.75 }, pull = 0.15, seed = 7, leans = [0.2, 0.5, 0.8] } = {}) {
  let s = seed;
  const random = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  const words = ['तुम आ गए!', 'अब बस भी करो!', 'ये किसने किया!', 'दरवाज़ा खुला है!', 'फ़ोन की घंटी बज रही है!', 'वो लोग आ रहे हैं!'];
  const add = db.raw.prepare('INSERT INTO clips VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
  let pos = 0;
  for (let i = 0; i < 24; i++) for (const voice of ['flash', 'latest']) for (const m of ['a', 'b']) {
    const angry = i < 12;
    add.run(set, `s${String(pos).padStart(2, '0')}`, pos, `clips/control/${String((pos % 12) + 1).padStart(2, '0')}.m4a`, `S${String(i + 1).padStart(2, '0')}`, words[(i % 3) + (angry ? 0 : 3)], voice, m, 'happy', angry ? 'angry' : 'scared', 'Khushi se', angry ? 'Gusse mein' : 'Darr ke', leans[i % leans.length]);
    pos++;
  }
  const clips = db.raw.prepare('SELECT * FROM clips WHERE set_name = ? ORDER BY pos').all(set);
  const takes = ['latest', 'flash'].flatMap((voice) => ['happy', 'angry', 'scared'].map((emotion) => ({ voice, emotion, clips: emotion === 'happy' ? 24 : 12, takes: (emotion === 'happy' ? 24 : 12) + (voice === 'latest' ? 1 : 0), faults: voice === 'latest' ? { 'no pause': 1 } : {} })));
  db.raw.prepare('INSERT OR REPLACE INTO facts VALUES (?, ?)').run(set, JSON.stringify({ dropped: [], takes, first_take_lines: [...new Set(clips.map((c) => c.line))].slice(3), near: [{ words: words[3], voice: 'flash' }] }));
  for (let n = 0; n < players + unfinished; n++) {
    const session = { id: `sample-${n}`, slot: n % 4 };
    db.raw.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(session.id, set, 'invite', session.slot, 'computer', 0);
    plan(clips, session).slice(0, n < players ? 24 : 9).forEach((c, k) => {
      const helps = c.lean === 0.5 ? 0 : (c.lean > 0.5) === (c.meaning === 'a') ? pull : -pull;
      const choice = random() < rate[c.voice] + helps ? c.meaning : random() < 0.3 ? 'x' : c.meaning === 'a' ? 'b' : 'a';
      db.raw.prepare('INSERT INTO answers VALUES (?,?,?,?,?)').run(session.id, k, c.id, choice, k);
    });
  }
}
