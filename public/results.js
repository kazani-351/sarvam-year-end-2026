const VOICES = { latest: "Sarvam's latest TTS model", flash: 'Bulbul v4 Flash' };
const VERDICTS = {
  voice: 'The voice came through', words: 'The words decided it', reversed: 'The voice pointed the wrong way',
  unclear: 'No clear pattern', few: 'Too few answers',
};
const $ = (id) => document.getElementById(id);
const name = (v) => VOICES[v] ?? v;
const of = (c) => (c.total ? `${c.right} of ${c.total}` : 'no answers');
const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
const points = (x) => Math.round(Math.abs(x) * 100);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// The page is a list of blocks, so the screen and the Markdown copy always say the same thing.
function blocks(d) {
  const out = [];
  const h = (text) => out.push({ h: text }), p = (text) => out.push({ p: text });
  const table = (head, rows) => out.push({ head, rows });
  if (!d.closed) {
    h(`${people(d.players)} played so far`);
    p(`${d.finished} finished. Scores stay hidden until the test closes${d.closes_at ? `, on ${new Date(d.closes_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} India time` : ''}, so they can't change how anyone plays.`);
    return out;
  }
  const N = d.finished;
  h(`${people(d.players)} played`);
  p(`${N} finished every clip. Each player read a Hindi line, heard it, and said how the speaker felt. "Can't tell" counts as not understood.`);
  for (const v of d.voices) out.push({ bar: v.total ? v.right / v.total : 0, label: name(v.voice), text: `Understood ${of(v)} times` });
  if (d.level === 'counts') p(`Fewer than 6 people finished, so these are counts only. We don't compare anything.`);
  else if (d.gap) {
    const g = d.gap;
    if (g.clear) {
      const [win, lose] = g.mid > 0 ? [g.first, g.second] : [g.second, g.first];
      const [near, far] = [points(g.low), points(g.high)].sort((x, y) => x - y);
      p(`${name(win)} was understood more often than ${name(lose)} on these clips. The gap is likely between ${near} and ${far} points.`);
    } else {
      p(`With ${people(N)} we can't say which voice was clearer. The likely range runs from ${points(g.low)} points in favour of ${name(g.second)} to ${points(g.high)} points in favour of ${name(g.first)}.`);
    }
  }

  h('Was it the voice or the words?');
  p('Every line was recorded in both emotions with exactly the same words. If the answers change when the voice changes, the voice did it. If people give the same answer both times, the words did.');
  const kinds = ['voice', 'words', 'reversed', 'unclear', 'few'];
  table(['Lines', ...d.voices.map((v) => name(v.voice))], kinds.map((k) => [VERDICTS[k], ...d.voices.map((v) => String(d.lines.filter((l) => l.voice === v.voice && l.verdict === k).length))]));
  if (d.lines.filter((l) => l.verdict === 'few').length * 2 > d.lines.length) p('Most lines have too few answers to judge one by one, so the next table is the better guide.');
  p('Before the test, a language model read each line without sound and guessed the emotion. This shows how often people understood the voice when that guess was right, mixed or wrong.');
  table(['The words alone suggest', ...d.voices.map((v) => name(v.voice))], [['with', 'The right emotion'], ['even', 'Either one'], ['against', 'The wrong emotion']].map(([k, label]) => [label, ...d.voices.map((v) => of(v.wording[k]))]));

  h('Clips everyone missed');
  if (d.missed.length) {
    p('At least 3 people heard each of these, and nobody got it.');
    for (const m of d.missed) out.push({ clip: m.file, words: m.words, text: `Meant to sound ${m.emotion}. ${name(m.voice)}. Understood ${of(m)} times.` });
  } else p('None. A clip needs at least 3 answers to be listed here.');

  h('Happy, angry and scared');
  if (d.level !== 'emotions') {
    p('Too few people to compare emotions, so these are counts and not a ranking.');
    table(['Emotion', ...d.voices.map((v) => name(v.voice))], d.voices[0].emotions.map((e, i) => [e.emotion, ...d.voices.map((v) => of(v.emotions[i]))]));
  } else {
    table(['Emotion', ...d.voices.map((v) => name(v.voice))], d.voices[0].emotions.map((e, i) => [e.emotion, ...d.voices.map((v) => {
      const r = v.emotions[i].range;
      return `${of(v.emotions[i])} (likely ${Math.max(0, Math.round(r.low * 100))} to ${Math.min(100, Math.round(r.high * 100))}%)`;
    })]));
    for (const g of d.emotionGaps) {
      const [more, less] = g.mid > 0 ? [g.first, g.second] : [g.second, g.first];
      p(g.clear ? `Clips meant to sound ${more} were understood more often than ${less} ones.` : `We can't separate ${g.first} from ${g.second}.`);
    }
  }

  h('Every line');
  table(['Line', 'Voice', 'When the voice was happy', 'When the voice was angry or scared', 'What decided it'], d.lines.map((l) => {
    const said = (s) => (s.total ? `${s.a} ${l.emotions[0]}, ${s.b} ${l.emotions[1]}, ${s.x} can't tell` : 'no answers');
    return [l.words, name(l.voice), said(l.a), `${said(l.b)}`, VERDICTS[l.verdict]];
  }));

  h("What this can't show");
  p('The scores are about these clips and these players, not about every line a voice could speak.');
  p('No human recording was tested. We do not know how often people would understand a person saying the same lines.');
  p('Angry and scared were tested on different lines, so part of any gap between them can come from the lines.');
  return out;
}

const audio = new Audio();
async function play(button, file) {
  button.disabled = true;
  try {
    const r = await fetch(file);
    if (!r.ok) throw Error(r.status);
    audio.src = URL.createObjectURL(new Blob([await r.blob()], { type: 'audio/mp4' }));
    await audio.play();
    button.textContent = 'Play';
  } catch { button.textContent = 'Try again'; }
  button.disabled = false;
}

function draw(list) {
  $('page').replaceChildren(...list.map((b) => {
    if (b.h) return el('h2', { textContent: b.h });
    if (b.p) return el('p', { textContent: b.p });
    if (b.label) {
      const fill = el('i');
      fill.style.width = `${Math.round(b.bar * 100)}%`;
      return el('div', { className: 'voice' }, el('b', { textContent: b.label }), el('div', { className: 'track' }, fill), b.text);
    }
    if (b.clip) {
      const button = el('button', { textContent: 'Play' });
      button.onclick = () => play(button, b.clip);
      return el('div', { className: 'miss' }, el('p', {}, el('b', { textContent: b.words, lang: 'hi' }), el('br'), b.text), button);
    }
    return el('div', { className: 'wide' }, el('table', {}, el('thead', {}, el('tr', {}, ...b.head.map((t) => el('th', { textContent: t })))),
      el('tbody', {}, ...b.rows.map((r) => el('tr', {}, ...r.map((t) => el('td', { textContent: t })))))));
  }));
}
const markdown = (list, sample) => ['# Matlab Kya Tha? Results', ...(sample ? ['**Made-up answers, used to test this page.**'] : []), ...list.map((b) => {
  if (b.h) return `## ${b.h}`;
  if (b.p) return b.p;
  if (b.label) return `- **${b.label}:** ${b.text}`;
  if (b.clip) return `- ${b.words} ${b.text}`;
  return [b.head, b.head.map(() => '---'), ...b.rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
})].join('\n\n');

try {
  const r = await fetch('api/results');
  if (!r.ok) throw Error(r.status);
  const data = await r.json();
  const list = blocks(data), text = markdown(list, data.sample);
  $('sample').hidden = !data.sample;
  draw(list);
  $('text').textContent = text;
  $('ask').href = `https://claude.ai/new?q=${encodeURIComponent(`Explain these results in plain words:\n\n${text}`.slice(0, 6000))}`;
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied'; } catch { $('text').hidden = false; }
  };
  $('md').onclick = () => { $('text').hidden = !$('text').hidden; };
} catch {
  $('page').replaceChildren(el('p', { textContent: 'The results did not load. Refresh to try again.' }));
}
