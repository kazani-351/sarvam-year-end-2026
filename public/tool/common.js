export const $ = (id) => document.getElementById(id);
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null) k.includes('-') || k === 'for' ? e.setAttribute(k, v) : (e[k] = v);
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
export const FEELING = { kind: 'Kind', happy: 'Happy', calm: 'Calm', sad: 'Sad', angry: 'Angry', scared: 'Scared' };
export async function api(name, body) {
  let r;
  try { r = await fetch(`/tool/api/${name}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw Error('offline'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(data.error ?? 'server'), { status: r.status });
  return data;
}
const SAY = {
  offline: 'No connection. Try again.', limit: "Today's free limit is used up. It starts again at midnight, India time.", closed: 'This tool is closed right now.', 'your limit': 'This connection has used today\'s free limit. It starts again at midnight, India time.', 'slow down': 'Too many tries in a minute. Wait a little.', busy: 'Sarvam is busy right now. Try again in a minute.',
  'not allowed': 'This tool doesn\'t speak lines that look hateful, sexual, threatening or like a scam.', 'line length': 'A line needs 2 to 120 characters.', 'line text': 'Use plain words, without brackets, web addresses or long numbers.', 'bad feeling': 'Pick two different feelings.',
  'same words': 'The new wording has the same words as the old one. Change the words, or remove the line.', 'line twice': 'The same line is there twice.', 'no key': 'The voice service isn\'t connected yet.', 'not found': 'This test doesn\'t exist, or the link is incomplete.', full: 'Too many people have opened this test.',
};
export const say = (e) => SAY[e.message] ?? 'Something went wrong. Try again.';
export const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
export const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

const audio = new Audio();
const clips = new Map();
// Safari only plays a plain audio link if the server can send parts of it, so whole clips are fetched first.
export function fetchClip(id, key) {
  if (!clips.has(id)) {
    const job = fetch(`/tool/api/clip/${id}`, key ? { headers: { 'x-key': key } } : {}).then((r) => { if (!r.ok) throw Error(r.status); return r.blob(); }).then((b) => URL.createObjectURL(b));
    job.catch(() => clips.delete(id));
    clips.set(id, job);
  }
  return clips.get(id);
}
export async function play(id, key) {
  const url = await fetchClip(id, key);
  if (audio.src !== url) audio.src = url;
  audio.currentTime = 0;
  await audio.play();
}
export const hush = () => audio.pause();
