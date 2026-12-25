const $ = (id) => document.getElementById(id);
const set = new URLSearchParams(location.search).get('set') ?? 'control';
const dir = `clips/${encodeURIComponent(set)}`;
const store = `matlab:${set}`;
const AHEAD = 3;

const audio = new Audio();
const loaded = new Map();
let clips = [];
let answers = {};
try { answers = JSON.parse(localStorage.getItem(store)) ?? {}; } catch { /* start fresh */ }

const next = () => clips.findIndex((c) => !answers[c.id]);

// Whole clips are fetched early, so a weak signal in the middle of the game does not stop it.
function load(clip) {
  if (!loaded.has(clip.id)) {
    const job = fetch(`${dir}/${clip.id}.m4a`).then((r) => {
      if (!r.ok) throw Error(r.status);
      return r.blob();
    }).then((b) => URL.createObjectURL(new Blob([b], { type: 'audio/mp4' }))); // Safari rejects the type some servers send
    job.catch(() => loaded.delete(clip.id));
    loaded.set(clip.id, job);
  }
  return loaded.get(clip.id);
}

function show() {
  const i = next();
  const done = i === -1;
  $('start').hidden = true;
  $('play').hidden = done;
  $('end').hidden = !done;
  $('msg').textContent = '';
  $('bar').value = done ? clips.length : i;
  $('count').textContent = done ? '' : `${i + 1} / ${clips.length}`;
  if (done) {
    $('code').value = clips.map((c) => c.id + answers[c.id]).join(' ');
    return;
  }
  const clip = clips[i];
  $('words').textContent = clip.words;
  $('listen').textContent = 'Suno';
  for (const b of document.querySelectorAll('[data-pick]')) {
    if (clip.options[b.dataset.pick]) b.textContent = clip.options[b.dataset.pick];
    b.disabled = true;
  }
  clips.slice(i, i + 1 + AHEAD).forEach((c) => load(c).catch(() => {}));
}

async function listen() {
  const clip = clips[next()];
  $('msg').textContent = '';
  try {
    const url = await load(clip);
    if (clip !== clips[next()]) return;
    if (audio.src !== url) audio.src = url;
    audio.currentTime = 0;
    await audio.play();
    $('listen').textContent = 'Phir se suno';
    for (const b of document.querySelectorAll('[data-pick]')) b.disabled = false;
  } catch {
    $('msg').textContent = 'Clip nahi chali. Signal dekho aur phir se dabao.';
  }
}

function pick(choice) {
  audio.pause();
  answers[clips[next()].id] = choice;
  try { localStorage.setItem(store, JSON.stringify(answers)); } catch { /* private mode: keep playing */ }
  show();
}

$('go').onclick = show;
$('listen').onclick = listen;
for (const b of document.querySelectorAll('[data-pick]')) b.onclick = () => pick(b.dataset.pick);
$('copy').onclick = async () => {
  $('code').select();
  try { await navigator.clipboard.writeText($('code').value); $('copy').textContent = 'Copy ho gaya'; } catch { document.execCommand('copy'); }
};

$('go').disabled = true;
try {
  const r = await fetch(`${dir}/manifest.json`);
  if (!r.ok) throw Error(r.status);
  clips = await r.json();
  $('bar').max = clips.length;
  $('go').disabled = false;
  if (Object.keys(answers).length) show();
} catch {
  $('msg').textContent = 'Game load nahi hua. Page dobara kholo.';
}
