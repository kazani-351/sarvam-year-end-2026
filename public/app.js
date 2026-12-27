const $ = (id) => document.getElementById(id);
const code = new URLSearchParams(location.search).get('c') ?? undefined;
// ?r=1 is the reading test: the same lines and buttons with no sound.
const reading = new URLSearchParams(location.search).get('r') === '1';
const STORE = reading ? 'matlab-read' : 'matlab-game';
const OTHER = reading ? 'matlab-game' : 'matlab-read';
const AHEAD = 3;
const audio = new Audio();
const loaded = new Map();
let state = { session: null, pending: [] };
try { state = { ...state, ...JSON.parse(localStorage.getItem(STORE)) }; } catch { /* start fresh */ }
const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private mode: keep playing */ } };

let other;
try { other = JSON.parse(localStorage.getItem(OTHER))?.session; } catch { /* nothing saved */ }
if (reading) {
  $('hook').textContent = 'Sirf padho. Koi awaaz nahi.';
  $('how').textContent = 'Har line padho aur batao: bolne wala kaise bola hoga?';
  $('ask').textContent = 'Kaise bola hoga?';
  $('listen').hidden = true;
  $('again').hidden = true;
  $('why').hidden = true;
  document.querySelector('[data-pick=x]').textContent = 'Kuch bhi ho sakta hai';
}

let check = null;
let clips = [], pos = 0, sending = false, retry = 0, closed = false;

async function api(path, body) {
  const r = await fetch(`api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session: state.session, ...body }) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(data.error ?? 'server'), { status: r.status });
  return data;
}
// Says how far a player got. It never blocks the game.
const step = (name, ms) => { if (state.session) navigator.sendBeacon('api/step', JSON.stringify({ session: state.session, step: name, pos, ms })); };

// Answers wait on the phone until the server has them, then go in order.
async function flush() {
  if (sending || !state.pending.length) return null;
  sending = true;
  clearTimeout(retry);
  let last = null;
  try {
    while (state.pending.length) {
      last = await api('answer', state.pending[0]);
      state.pending.shift();
      keep();
    }
    $('msg').textContent = '';
  } catch (e) {
    last = null;
    if (e.message === 'closed') { closed = true; state.pending = []; keep(); show(); } else if (e.status === 400 || e.status === 404 || e.status === 409) { state.pending = []; keep(); location.reload(); } else {
      $('msg').textContent = 'Signal nahi hai. Jawab phone mein safe hai, khelte raho.';
      retry = setTimeout(flush, 3000);
    }
  } finally { sending = false; }
  return last;
}
addEventListener('online', flush);
document.addEventListener('visibilitychange', () => { step(document.hidden ? 'leave' : 'back'); if (document.hidden) audio.pause(); else flush(); });

// Whole clips are fetched early, so a weak signal in the middle of the game does not stop it.
function load(clip) {
  if (!loaded.has(clip.file)) {
    const job = fetch(clip.file).then((r) => {
      if (!r.ok) throw Error(r.status);
      return r.blob();
    }).then((b) => URL.createObjectURL(new Blob([b], { type: 'audio/mp4' }))); // Safari rejects the type some servers send
    job.catch(() => loaded.delete(clip.file));
    loaded.set(clip.file, job);
  }
  return loaded.get(clip.file);
}
const picks = () => document.querySelectorAll('[data-pick]');

function show() {
  const done = pos >= clips.length;
  $('start').hidden = true;
  $('check').hidden = true;
  $('play').hidden = done || closed;
  $('end').hidden = !done || closed;
  $('closed').hidden = !closed;
  $('bar').value = pos;
  $('count').textContent = done || closed ? '' : `${pos + 1} / ${clips.length}`;
  if (done && !closed) finish();
  if (done || closed) return;
  const clip = clips[pos];
  $('words').textContent = clip.words;
  $('listen').textContent = 'Suno';
  $('told').hidden = true;
  $('choices').hidden = false;
  for (const b of picks()) {
    if (clip[b.dataset.pick]) b.textContent = clip[b.dataset.pick];
    b.disabled = !reading;
  }
  if (!reading) clips.slice(pos, pos + 1 + AHEAD).forEach((c) => load(c).catch(() => {}));
}

// The score comes from the server once every answer has arrived. Without it the page just says thank you.
let finishing = false;
async function finish() {
  if (reading || finishing) return;
  finishing = true;
  while (state.pending.length) {
    await flush();
    if (state.pending.length) await new Promise((r) => setTimeout(r, 3000));
  }
  for (let tries = 0; tries < 5; tries++) {
    try {
      const { right, total, share } = await api('score', {});
      if (total === undefined) return;
      $('score').textContent = `${total} mein se ${right} sahi!`;
      // The shared link has no key and no code, so whoever opens it plays the public game and is never counted.
      const text = `"Matlab Kya Tha?" mein ${total} mein se ${right} sahi aaye. Tum awaaz se kitne pehchanoge? ${location.origin}/`;
      $('share').href = `https://wa.me/?text=${encodeURIComponent(text)}`;
      $('share').hidden = !share;
      return;
    } catch { await new Promise((r) => setTimeout(r, 3000)); }
  }
}

async function listen() {
  const at = pos, tapped = performance.now();
  try {
    const url = await load(clips[at]);
    if (at !== pos) return;
    if (audio.src !== url) audio.src = url;
    audio.currentTime = 0;
    await audio.play();
    step('play', Math.round(performance.now() - tapped));
    $('msg').textContent = '';
    $('listen').textContent = 'Phir se suno';
    for (const b of picks()) b.disabled = false;
  } catch (e) {
    if (e.name === 'AbortError') return;
    step('error');
    // Some phones block sound when the clip was still loading at the tap. The second tap works.
    $('msg').textContent = e.name === 'NotAllowedError' ? 'Ek baar aur dabao.' : 'Clip nahi chali. Signal dekho aur phir se dabao.';
  }
}

async function pick(choice) {
  audio.pause();
  for (const b of picks()) b.disabled = true;
  const clip = clips[pos];
  state.pending.push({ pos, choice });
  keep();
  const wait = flush();
  const reply = await Promise.race([wait, new Promise((r) => setTimeout(r, 2500, null))]);
  if (closed) return;
  if (reply?.answer) {
    $('told').firstElementChild.textContent = `${reply.answer === choice ? 'Sahi!' : 'Asal mein:'} ${clip[reply.answer]}`;
    $('choices').hidden = true;
    $('told').hidden = false;
    $('next').focus();
  } else forward();
}
function forward() {
  pos++;
  if (pos >= clips.length) step('end');
  show();
}

// Two easy Hindi questions. The server checks them.
async function ask() {
  $('start').hidden = true;
  $('check').hidden = false;
  const chosen = [];
  for (const { q, choices } of check) {
    $('question').textContent = q;
    chosen.push(await new Promise((done) => {
      $('options').replaceChildren(...choices.map((c) => Object.assign(document.createElement('button'), { textContent: c, onclick: () => done(c) })));
    }));
  }
  $('options').replaceChildren();
  for (;;) {
    try { await api('check', { picks: chosen }); break; } catch (e) {
      if (e.message === 'closed') { closed = true; show(); return; }
      $('msg').textContent = 'Signal nahi hai. Dobara koshish ho rahi hai.';
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  check = null;
  show();
}
$('go').onclick = () => { step('start'); if (check) ask(); else show(); };
$('listen').onclick = listen;
$('next').onclick = forward;
$('again').onclick = () => location.reload(); // opens a run that never counts
for (const b of picks()) b.onclick = () => pick(b.dataset.pick);

async function open() {
  $('go').disabled = true;
  try {
    const game = await api('session', { code, other, ...(reading && { mode: 'read' }) });
    if (game.session !== state.session) state = { session: game.session, pending: [] };
    state.pending = state.pending.filter((p) => p.pos >= game.next);
    keep();
    clips = game.clips;
    check = game.check ?? null;
    if (game.late) {
      $('late').hidden = false;
      $('why').hidden = true;
    $('saved').textContent = 'Yeh naye jawab results mein nahi jude, kyunki ginti band ho chuki thi.';
    }
    pos = game.next + state.pending.length;
    $('bar').max = clips.length;
    $('go').disabled = false;
    $('msg').textContent = '';
    step('open');
    flush();
    if (pos) show();
  } catch (e) {
    if (e.message === 'closed') { closed = true; show(); return; }
    $('msg').textContent = 'Game load nahi hua. Dobara koshish ho rahi hai.';
    setTimeout(open, 3000);
  }
}
open();
