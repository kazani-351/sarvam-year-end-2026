import { $, h, api, say, load, save, play, hush, fetchClip } from './common.js';

const TEXT = {
  en: { hook: 'Same voice. What did it mean?', how: (n) => `You'll hear ${n} short ${n === 1 ? 'line' : 'lines'} from an AI voice. After each one, tell us how it sounded. Go by what you hear, and please listen alone.`, know: (l) => `Do you understand ${l} well?`, heard: 'Have you heard these lines before?', yes: 'Yes', no: 'No', pick: 'Choose', start: 'Start', hear: 'Listen', again: 'Listen again', question: 'How did it sound?', x: "Can't tell",
    thanks: 'Done. Thank you!', why: 'Your answers are saved without your name. They show the maker if this AI voice sounds the way they meant.', own: 'Test your own line', over: 'This test is over. Thank you for coming.', first: 'Answer both questions first.',
    kind: 'Kind', happy: 'Happy', calm: 'Calm', sad: 'Sad', angry: 'Angry', scared: 'Scared' },
  hi: { hook: 'Awaaz suno. Matlab batao.', how: (n) => `Ek AI awaaz ki ${n} chhoti ${n === 1 ? 'line' : 'lines'} suno. Har line ke baad batao: kaise bola? Jo sunai de, wahi chuno. Akele suno.`, know: () => 'Kya tum Hindi achhe se samajhte ho?', heard: 'Kya tumne ye lines pehle suni hain?', yes: 'Haan', no: 'Nahi', pick: 'Chuno', start: 'Shuru karo', hear: 'Suno', again: 'Phir se suno', question: 'Kaise bola?', x: 'Pata nahi chala',
    thanks: 'Ho gaya. Shukriya!', why: 'Tumhare jawab bina naam ke save ho gaye. Inse pata chalega ki ye AI awaaz sahi matlab pahuncha rahi hai ya nahi.', own: 'Apni line test karo', over: 'Ye test khatam ho chuka hai. Aane ke liye shukriya.', first: 'Pehle dono sawaalon ka jawab do.',
    kind: 'Pyaar se', happy: 'Khushi se', calm: 'Aaram se', sad: 'Dukh se', angry: 'Gusse mein', scared: 'Darr ke' },
};
const test = new URLSearchParams(location.search).get('t') ?? '';
const STORE = `tool-listen-${test}`;
let t = TEXT.en, cards = [], pos = 0, session = load(STORE, null);

function speak(lang, name = '') {
  const code = lang.slice(0, 2);
  t = TEXT[code] ?? TEXT.en;
  document.documentElement.lang = code === 'hi' ? 'hi-Latn' : 'en';
  $('words').lang = code;
  $('knowq').textContent = t.know(name);
  for (const [id, key] of [['hook', 'hook'], ['heardq', 'heard'], ['start', 'start'], ['question', 'question'], ['x', 'x'], ['thanks', 'thanks'], ['why', 'why'], ['own', 'own']]) $(id).textContent = t[key];
  for (const id of ['know', 'heard']) $(id).replaceChildren(h('option', { value: '', textContent: t.pick }), h('option', { value: 'yes', textContent: t.yes }), h('option', { value: 'no', textContent: t.no }));
}
const only = (id) => { for (const s of ['ask', 'play', 'end']) $(s).hidden = s !== id; };

function show() {
  $('bar').max = cards.length;
  $('bar').value = pos;
  $('count').textContent = pos < cards.length ? `${pos + 1} / ${cards.length}` : '';
  if (pos >= cards.length) { hush(); only('end'); return; }
  only('play');
  hush();
  $('words').textContent = cards[pos].words;
  $('hear').textContent = t.hear;
  for (const [id, f] of [['a', cards[pos].pair[0]], ['b', cards[pos].pair[1]]]) { $(id).textContent = t[f]; $(id).onclick = () => pick(f); }
  $('x').onclick = () => pick('x');
  for (const id of ['a', 'b', 'x']) $(id).disabled = true;
  $('hear').disabled = false;
  if (pos) $('hear').focus();
  // Loaded early, so the first tap plays at once and a weak signal doesn't stop the test.
  for (const c of cards.slice(pos, pos + 3)) fetchClip(c.clip).catch(() => {});
}
$('hear').onclick = async () => {
  const at = pos;
  try {
    await play(cards[at].clip);
    if (at !== pos || $('hear').disabled) { hush(); return; }
    $('msg').textContent = '';
    $('hear').textContent = t.again;
    for (const id of ['a', 'b', 'x']) $(id).disabled = false;
  } catch (e) { if (e.name !== 'AbortError') $('msg').textContent = 'The clip didn\'t play. Tap again.'; }
};
async function pick(choice) {
  const at = pos;
  hush();
  for (const id of ['hear', 'a', 'b', 'x']) $(id).disabled = true;
  try {
    await api('answer', { session, pos: at, choice });
    $('msg').textContent = '';
    pos = at + 1;
    show();
  } catch (e) {
    if (e.status === 409) { join().catch((x) => { $('msg').textContent = say(x); }); return; } // out of step: ask the server where we are
    $('msg').textContent = say(e);
    for (const id of ['hear', 'a', 'b', 'x']) $(id).disabled = false;
  }
}

async function join(extra = {}) {
  const r = await api('join', { test, session: session ?? undefined, ...extra });
  speak(r.lang, r.language);
  if (r.over) { $('thanks').textContent = t.over; $('why').hidden = true; only('end'); return; }
  if (r.ask) { $('how').textContent = t.how(r.lines); only('ask'); return; }
  ({ session, cards, next: pos } = r);
  save(STORE, session);
  save('tool-roots', [...new Set([...load('tool-roots', []), r.root])].slice(-200));
  show();
}
$('start').onclick = async () => {
  if (!$('know').value || !$('heard').value) { $('msg').textContent = t.first; return; }
  $('start').disabled = true;
  $('msg').textContent = '';
  // The maker of a test can try it on this device without being counted.
  const mine = load('tool-tests', []).some((x) => x.test === test);
  try { await join({ fresh: !mine && $('know').value === 'yes' && $('heard').value === 'no', roots: load('tool-roots', []) }); } catch (e) { $('msg').textContent = say(e); }
  $('start').disabled = false;
};
document.addEventListener('visibilitychange', () => { if (document.hidden) hush(); });
speak('en');
// Tries again only when the connection or the server fails, and gives up after about 3 minutes.
(async function first(wait) {
  try { await join(); $('msg').textContent = ''; } catch (e) { $('msg').textContent = say(e); if ((e.message === 'offline' || e.message === 'server') && wait < 200_000) setTimeout(first, wait, wait * 2); }
}(3000));
