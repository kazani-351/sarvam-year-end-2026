import { $, h, api, say, load, save, FEELING } from './common.js';

const EXAMPLE = [
  ['पैसे कब तक दोगे?', 'kind', 'angry'], ['तुम फिर देर से आए।', 'kind', 'angry'], ['आपका पार्सल वापस चला गया।', 'calm', 'angry'],
  ['डॉक्टर को अभी फ़ोन करो।', 'calm', 'scared'], ['ये फ़ॉर्म दोबारा भरना पड़ेगा।', 'kind', 'angry'], ['आपकी बारी अभी नहीं आई।', 'kind', 'angry'],
];
const blank = () => ({ old: '', new: '', want: 'kind', risk: 'angry' });
let draft = load('tool-draft', null) ?? { lang: 'hi-IN', voice: '', people: 8, lines: [blank()] };
const keep = () => save('tool-draft', { ...draft, lines: draft.lines.map(({ old, new: next, want, risk, lean, options }) => ({ old, new: next, want, risk, lean, options })) });
const { languages, limits } = await api('about').catch(() => ({ languages: {}, limits: { lines: 6, chars: 120, people: [8] } }));

const percent = (x) => `${Math.round(x * 100)}%`;
const meter = (x, want, risk) => h('div', { className: 'meter' }, `The words read as ${FEELING[want].toLowerCase()} rather than ${FEELING[risk].toLowerCase()}: ${percent(x)}`, h('div', { className: 'track' }, h('i', { style: `width:${percent(x)}` })));
const feelings = (l, key, label, n) => {
  const s = h('select', { id: `${key}${n}`, onchange: () => { l[key] = s.value; l.lean = l.options = undefined; keep(); draw(); $(s.id).focus(); } }, Object.entries(FEELING).map(([v, t]) => h('option', { value: v, textContent: t, selected: v === l[key] })));
  return h('div', {}, h('label', { for: s.id }, label), s);
};

function card(l, n) {
  const lang = draft.lang.slice(0, 2);
  const old = h('textarea', { id: `old${n}`, rows: 1, maxLength: limits.chars, value: l.old, lang, oninput: () => { l.old = old.value; l.lean = l.options = undefined; keep(); } });
  const next = h('textarea', { id: `new${n}`, rows: 1, maxLength: limits.chars, value: l.new, lang, oninput: () => { l.new = next.value; keep(); for (const b of box.querySelectorAll('[aria-pressed]')) b.setAttribute('aria-pressed', b.dataset.text === next.value); } });
  const note = h('p', { className: 'told', role: 'status' });
  const ask = h('button', { textContent: l.options ? 'Suggest again' : 'Suggest new wording', async onclick() {
    ask.disabled = true;
    note.textContent = 'Reading your line. New wording takes about 15 seconds.';
    const q = { lang: draft.lang, text: l.old, want: l.want, risk: l.risk };
    try {
      const { lean } = await api('words', q), { options } = await api('reword', q);
      // If anything changed while we waited, these answers belong to the old question.
      if (draft.lang !== q.lang || l.old !== q.text || l.want !== q.want || l.risk !== q.risk || !box.isConnected) { note.textContent = 'You changed the line, so ask again.'; ask.disabled = false; return; }
      Object.assign(l, { lean, options });
      keep();
      const fresh = card(l, n);
      box.replaceWith(fresh);
      fresh.querySelector('.pickers button, textarea').focus();
    } catch (e) { note.textContent = say(e); ask.disabled = false; }
  } });
  const box = h('section', { className: 'item' },
    h('header', {}, h('h3', {}, `Line ${n + 1}`), draft.lines.length > 1 && h('button', { className: 'plain', textContent: 'Remove', 'aria-label': `Remove line ${n + 1}`, onclick: () => { draft.lines.splice(n, 1); keep(); draw(); } })),
    h('label', { for: old.id }, 'What the voice says now'), old,
    h('div', { className: 'two' }, feelings(l, 'want', 'It should sound', n), feelings(l, 'risk', 'But could sound', n)),
    l.lean !== undefined && meter(l.lean, l.want, l.risk),
    l.lean >= 0.8 && h('p', { className: 'told' }, 'These words already read that way. People may still hear them differently.'),
    l.options && h('div', { className: 'pickers' }, l.options.length ? l.options.map((o) => h('button', { 'aria-pressed': String(o.text === l.new), 'data-text': o.text, onclick: () => { next.value = o.text; next.oninput(); } }, h('span', { lang }, o.text),
      h('small', { className: o.same ? '' : 'warn' }, `Reads as ${FEELING[l.want].toLowerCase()} rather than ${FEELING[l.risk].toLowerCase()}: ${percent(o.lean)}${o.same ? '' : '. The meaning may have changed.'}`))) : h('p', { className: 'told' }, 'No usable suggestion this time. Try again, or write your own.')),
    l.options?.length > 0 && l.options.every((o) => o.lean < 0.5) && h('p', { className: 'told' }, `None of these clearly reads as ${FEELING[l.want].toLowerCase()} rather than ${FEELING[l.risk].toLowerCase()}. A few extra words often help. Write your own below.`),
    h('div', { className: 'row' }, ask), note,
    h('label', { for: next.id }, 'New wording to test'), next);
  return box;
}

function draw() {
  $('lang').replaceChildren(...Object.entries(languages).map(([v, l]) => h('option', { value: v, textContent: l.name, selected: v === draft.lang })));
  const voices = languages[draft.lang]?.voices ?? [];
  if (!voices.includes(draft.voice)) draft.voice = voices[0] ?? '';
  $('voice').replaceChildren(...voices.map((v) => h('option', { value: v, textContent: v[0].toUpperCase() + v.slice(1, v.indexOf('_')), selected: v === draft.voice })));
  $('people').replaceChildren(...limits.people.map((n) => h('option', { value: n, textContent: `${n} people${n === 8 ? ' (enough for a big difference)' : ''}`, selected: n === draft.people })));
  $('lines').replaceChildren(...draft.lines.map(card));
  $('add').hidden = draft.lines.length >= limits.lines;
}
$('lang').onchange = () => { draft.lang = $('lang').value; for (const l of draft.lines) l.lean = l.options = undefined; keep(); draw(); };
$('voice').onchange = () => { draft.voice = $('voice').value; keep(); };
$('people').onchange = () => { draft.people = Number($('people').value); keep(); };
$('add').onclick = () => { draft.lines.push(blank()); keep(); draw(); $(`old${draft.lines.length - 1}`).focus(); };
$('example').onclick = () => {
  if (draft.lines.some((l) => l.old.trim()) && !confirm('Replace the lines you typed?')) return;
  draft = { lang: 'hi-IN', voice: '', people: 8, lines: EXAMPLE.map(([old, want, risk]) => ({ old, new: '', want, risk })) };
  keep(); draw();
};
$('go').onclick = async () => {
  const missing = draft.lines.findIndex((l) => !l.old.trim() || !l.new.trim());
  if (missing >= 0) { $('msg').textContent = `Line ${missing + 1} needs both wordings.`; $(`${draft.lines[missing].old.trim() ? 'new' : 'old'}${missing}`).focus(); return; }
  $('go').disabled = true;
  $('msg').textContent = 'Checking the words…';
  try {
    const { test, key } = await api('create', { lang: draft.lang, voice: draft.voice, people: draft.people, parent: draft.parent, lines: draft.lines.map(({ old, new: next, want, risk }) => ({ old, new: next, want, risk })) });
    save('tool-tests', [{ test, key, name: draft.lines[0].old, at: Date.now() }, ...load('tool-tests', [])].slice(0, 50));
    location.href = `/tool/result#${test}.${key}`;
  } catch (e) { $('msg').textContent = say(e); $('go').disabled = false; }
};

// The box at the top. Its first answer is written in the page.
const SURE = 60, READS = { kind: 'kind', plain: 'a plain line', unfriendly: 'unfriendly' };
function typed() {
  const text = $('tryLine').value.trim(), ok = /\p{L}[\p{L}\p{M}]/u.test(text); // vowel signs count, so हाँ and जी are fine
  $('tryMsg').textContent = ok ? '' : 'Type a few words first.';
  if (!ok) $('tryLine').focus();
  return ok ? text : null;
}
function showReads(text, r) {
  // Rounded so that they always add up to 100, and the sentence uses the same numbers people see.
  const kind = Math.round(r.kind * 100), unfriendly = Math.min(100 - kind, Math.round(r.unfriendly * 100)), all = { kind, plain: 100 - kind - unfriendly, unfriendly };
  const [name, p] = Object.entries(all).sort((a, b) => b[1] - a[1])[0];
  $('tryOf').textContent = text;
  $('trySays').replaceChildren(...(p < SURE ? [h('b', {}, 'Not clear from the words.'), ' Ask people.'] : ['The words read as ', h('b', {}, READS[name]), '.']));
  for (const [k, v] of Object.entries(all)) { $(`${k}Is`).textContent = `${v}%`; $(`${k}Bar`).style.width = `${v}%`; }
}
$('tryForm').onsubmit = async (e) => {
  e.preventDefault();
  if ($('tryGo').disabled) return; // Enter still works while the button is off, so one check runs at a time
  const text = typed(), back = document.activeElement === $('tryGo');
  if (!text) return;
  $('tryGo').disabled = true;
  $('tryResult').setAttribute('aria-busy', 'true');
  // A failed check hides the old score, so it can't be taken for the new line's.
  try { showReads(text, await api('read', { text })); $('tryResult').hidden = false; } catch (x) { $('tryResult').hidden = true; $('tryMsg').textContent = x.message === 'not allowed' ? 'This looks like a threat, a scam or something hateful, so the tool won\'t score it.' : say(x); }
  $('tryResult').removeAttribute('aria-busy');
  $('tryGo').disabled = false;
  if (back) $('tryGo').focus();
};
// Safari sends code 229 for the Enter that only accepts a Hindi suggestion.
$('tryLine').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); $('tryForm').requestSubmit(); } };
$('tryUse').onclick = () => {
  const text = typed();
  if (!text) return;
  let n = draft.lines.findIndex((l) => l.old.trim() === text);
  if (n < 0) {
    n = draft.lines.findIndex((l) => !l.old.trim() && !l.new.trim());
    if (n < 0 && draft.lines.length >= limits.lines) { $('tryMsg').textContent = `You already have ${limits.lines} lines below. Remove one first.`; return; }
    if (n < 0) n = draft.lines.push(blank()) - 1;
    draft.lines[n].old = text;
    keep();
    draw();
  }
  $('added').textContent = `Your line is now line ${n + 1}. Check the language first.`;
  $('yours').scrollIntoView();
  $('lang').focus({ preventScroll: true });
};

addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
const tests = load('tool-tests', []);
$('mine').hidden = !tests.length;
$('tests').replaceChildren(...tests.map((t) => h('li', {}, h('a', { href: `/tool/result#${t.test}.${t.key}` }, t.name), ` (${new Date(t.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})`)));
draw();
if (!Object.keys(languages).length) $('msg').textContent = 'No connection. Reload the page.';
