const VOICES = { latest: "Sarvam's latest TTS model", flash: 'Bulbul v4 Flash' };
const VERDICTS = {
  voice: 'The voice came through', words: 'The words decided it', reversed: 'The voice pointed the wrong way',
  unclear: 'No clear pattern', few: 'Too few answers',
};
const $ = (id) => document.getElementById(id);
const name = (v) => VOICES[v] ?? v;
const of = (c) => (c.total ? `${c.right} of ${c.total}` : 'no answers');
const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
const signed = (x) => Math.round(Math.max(-1, Math.min(1, x)) * 100); // a range can't go past 100 points
const points = (x) => Math.abs(signed(x));
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

const DISCLOSURE = "Both voices spoke the same lines after the same lead sentence. Apart from that, each was used with the controls it offers, and those are not the same. A gap between them shows what each voice does with its own controls, not which voice is better at emotion by itself.";
const FAULTS = { words: 'wrong words', 'no pause': 'no pause to cut at', lead: 'words on the wrong side of the cut' };
const lines = (n) => `${n} ${n === 1 ? 'line' : 'lines'}`;
const times = (n) => `${n} ${n === 1 ? 'time' : 'times'}`;
const moved = (x) => (x === null ? 'no answers' : `${Math.round(x * 100)} points`);

const took = (d) => `${people(d.players)} played and ${d.finished} finished every clip.${d.left_out ? ` ${people(d.left_out)} also played but got one of two easy Hindi questions wrong, so those answers are not counted.` : ''}${d.repeats ? ` ${d.repeats} ${d.repeats === 1 ? 'run was' : 'runs were'} left out because ${d.repeats === 1 ? 'its' : 'their'} personal link had already been used.` : ''} Each player read a Hindi line, heard it, and said how the speaker felt.`;

// The page is a list of blocks, so the screen and the Markdown copy always say the same thing.
function blocks(d) {
  const out = [];
  const h = (text) => out.push({ h: text }), p = (text) => out.push({ p: text });
  const table = (head, rows) => out.push({ head, rows });
  const names = d.voices?.map((v) => name(v.voice));
  if (d.held) {
    h('Counting is closed');
    p(took(d));
    p('One of the two voices is not released yet, so the scores are held back until Sarvam says they may be public.');
    return out;
  }
  if (!d.closed) {
    h(`${people(d.players)} played so far`);
    p(`${d.finished} finished. Scores stay hidden until the test closes${d.closes_at ? `, on ${new Date(d.closes_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} India time` : ''}, so they can't change how anyone plays.`);
    return out;
  }
  // Below 6 players every number for a voice says so itself, because a screenshot can leave out the top of the page.
  const note = d.level === 'counts' ? ` Not a finding: ${people(d.finished)} finished, and we needed 6.` : '', mark = note && ' (not a finding)';
  const H = d.headline, agreed = d.lean_from === 'people' ? 'readers agreed on the emotion' : "a language model's readings agreed on the emotion";
  // Each voice gets its own answer, by the rule "Each voice is judged on its own" in lines/RULE.md.
  const answer = (v) => {
    const n = H.against.net.find((x) => x.voice === v);
    if (!n.won) return ' Too few people who finished heard this voice on these lines to say which won.';
    if (n.won === 'failed') return ' We give no verdict, because this voice did not pass the check above.';
    const between = `Following the voice minus following the words: ${signed(n.range.mid)} points, likely between ${signed(n.range.low)} and ${signed(n.range.high)} (${people(n.range.n)}).`;
    return ` ${{ voice: `On these ${lines(H.leaning)}, this voice beat its words.`, words: `On these ${lines(H.leaning)}, the words beat this voice.`, unclear: "We can't say which won." }[n.won]} ${between}`;
  };
  // The fallback headline must not say that a voice beat its words, so it shows the counts alone.
  const beat = () => {
    for (const v of H.against.voices) out.push({ bar: v.total ? v.voice_won / v.total : 0, label: name(v.voice), text: v.total ? `Listeners followed the voice ${v.voice_won} of ${v.total} times. They followed the words ${times(v.words_won)} and couldn't tell ${times(v.cant_tell)}.${H.kind === 'against' ? answer(v.voice) : ''}${note}` : 'No answers.' });
  };
  const shifted = () => {
    for (const v of H.shift.voices) out.push({ bar: Math.max(0, v.moved ?? 0), label: name(v.voice), text: `Answers moved ${moved(v.moved)} with the voice.${note}` });
  };

  h('Can an AI voice beat its own words?');
  // The first check in lines/RULE.md. It comes before any other number.
  const checks = H.shift.voices, passed = checks.filter((v) => v.carries), untested = checks.some((v) => v.carries === null);
  const spread = (v) => `${name(v.voice)}: ${signed(v.moved)} points, likely between ${signed(v.range.low)} and ${signed(v.range.high)} (${people(v.range.n)})`;
  const nothing = !untested && !passed.length;
  if (untested) p('Too few people finished to tell whether the voices got any emotion across at all. Fewer than 6 finished, so these are counts and not a finding.');
  else {
    if (nothing) p(`**We could not show that ${checks.length === 1 ? 'this voice' : 'either voice'} got any emotion across.**`);
    else if (passed.length < checks.length) p(`**${name(passed[0].voice)} got some emotion across. We could not show that ${name(checks.find((v) => !v.carries).voice)} did.**`);
    else p(`**${checks.length === 1 ? 'This voice' : 'Both voices'} got some emotion across.**`);
    p(`If listeners had ignored the voice, their answers would have moved by about 0 points when the emotion changed. ${checks.map(spread).join('. ')}.`);
    if (passed.length < checks.length) p('That does not prove there was no emotion to hear. A weak effect can be missed with this many listeners, and we do not know if a person would have done better on these lines.');
    if (passed.length === 1 && checks.length === 2) p('So we do not compare the two voices.');
    if (nothing) p('The numbers below are here so that nothing is hidden. They are not a finding about the voices, and we do not compare them.');
  }
  if (H.kind === 'against') {
    p(`On ${lines(H.leaning)}, ${agreed}. We asked the voice for the other one.`);
    beat();
  } else {
    p(`The words of only ${H.leaning} of ${lines(H.lines)} pointed clearly to one emotion, so this number uses all ${H.lines}. It is the share of answers that said happy when the voice was happy, minus the share that said happy when it was not. At 0 the answers ignored the voice. At 100 they followed it every time.`);
    shifted();
  }
  if (d.players > d.finished) p(`The counts include ${people(d.players - d.finished)} who stopped early.${untested ? '' : ' The likely ranges leave them out.'}`);
  if (!untested) p('The likely ranges cover differences between listeners, not between lines. Other lines could give another result.');
  p('Someone who guessed between the two emotions would follow the voice about half the time.');
  p("We don't know how often they would follow a person on these lines.");
  if (d.voices.length === 2) p(DISCLOSURE);

  h('Who took part');
  p(took(d));
  p(d.lean_from === 'people' ? `${people(d.readers)} who did not hear any clip read the lines with no sound. The words of a line point to an emotion if at least 80% of them picked it.`
    : `We needed 8 people to read the lines with no sound, and ${d.readers || 'nobody'} finished. So a language model's 10 readings of each line decide which emotion the words point to.`);

  if (H.kind === 'against') {
    h('The same question on every line');
    p(`This uses all ${lines(H.lines)}. It is the share of answers that said happy when the voice was happy, minus the share that said happy when it was not. Both versions have the same words, so their pull cancels out. At 0 the answers ignored the voice, and at 100 they followed it every time.`);
    shifted();
  } else {
    h('When the words pointed the other way');
    p(`This uses only the ${lines(H.leaning)} where ${agreed} and we asked the voice for the other one.`);
    beat();
  }

  h('How often each voice was understood');
  p('"Can\'t tell" counts as not understood. Guessing between the two emotions gets about half right.');
  table([`Answers${mark}`, ...names], [
    ['All lines', ...d.voices.map(of)],
    ...[['with', 'The words pointed the same way as the voice'], ['even', 'The words pointed neither way'], ['against', 'The words pointed the other way']].map(([k, label]) => [label, ...d.voices.map((v) => of(v.wording[k]))])]);
  if (d.level === 'counts') p("Fewer than 6 people finished, so these are counts only. We don't compare anything.");

  h('Line by line: the voice or the words?');
  p('If the answers change when the voice changes, the voice did it. If people give the same answer both times, the words did.');
  p('Guessing alone also makes a few lines look right, and about as many look wrong. So "The voice came through" only means something if it is well above "The voice pointed the wrong way".');
  if (d.lines.filter((l) => l.verdict === 'few').length * 2 > d.lines.length) p('Most lines have too few answers to judge one by one.');
  table([`Lines${mark}`, ...names], ['voice', 'words', 'reversed', 'unclear', 'few'].map((k) => [VERDICTS[k], ...d.voices.map((v) => String(d.lines.filter((l) => l.voice === v.voice && l.verdict === k).length))]));

  h('Clips everyone missed');
  if (d.missed.length) {
    p('At least 3 people heard each of these, and nobody got it. With 3 answers, guessing alone would miss about 1 clip in 8 completely.');
    for (const m of d.missed) out.push({ clip: m.file, words: m.words, noClip: m.voice === 'latest', text: `Meant to sound ${m.emotion}. ${name(m.voice)}. Understood ${of(m)} times.${note}` });
  } else p('None. A clip needs at least 3 answers to be listed here.');

  h('Happy, angry and scared');
  if (d.level !== 'emotions') {
    p('Too few people to compare emotions, so these are counts and not a ranking.');
    table([`Emotion${mark}`, ...names], d.voices[0].emotions.map((e, i) => [e.emotion, ...d.voices.map((v) => of(v.emotions[i]))]));
  } else {
    table(['Emotion', ...names], d.voices[0].emotions.map((e, i) => [e.emotion, ...d.voices.map((v) => {
      const r = v.emotions[i].range;
      return `${of(v.emotions[i])} (likely ${Math.max(0, Math.round(r.low * 100))} to ${Math.min(100, Math.round(r.high * 100))}%, ${people(r.n)})`;
    })]));
    for (const g of d.emotionGaps) {
      const [more, less] = g.mid > 0 ? [g.first, g.second] : [g.second, g.first];
      p(g.clear ? `Clips meant to sound ${more} were understood more often than ${less} ones.` : `We can't separate ${g.first} from ${g.second}.`);
    }
  }

  if (d.facts) {
    const f = d.facts, F = d.first_takes;
    h('How the clips were made');
    p('Each clip got up to 3 takes, and the first take with the exact words and a clean cut was kept. A take was never replaced because of how it sounded.');
    table(['Voice', 'Emotion', 'Clips', 'Takes', 'Why a take failed'], f.takes.map((t) => [name(t.voice), t.emotion, String(t.clips), String(t.takes), Object.entries(t.faults).map(([k, n]) => `${FAULTS[k] ?? k}: ${n}`).join(', ') || 'none failed']));
    p(f.dropped.length ? `Dropped for both voices, because a clip failed 3 times: ${f.dropped.join(' ')}` : 'No line was dropped.');
    if (F) {
      p(`Using only the ${lines(F.lines)} where every clip was a first take, the main number is: ${(F.kind === 'against' ? F.against.voices.map((v) => `${name(v.voice)} ${v.voice_won} of ${v.total}`) : F.shift.voices.map((v) => `${name(v.voice)} ${moved(v.moved)}`)).join(', ')}.${note}`);
    }
    if (f.near) p(f.near.length ? `In these pairs the two emotions are nearly identical in pitch and length: ${f.near.map((n) => `${n.words} (${name(n.voice)})`).join(', ')}. They stay in the count.` : 'No pair of clips was nearly identical in pitch and length.');
  }

  h('Every line');
  const people_read = d.lean_from === 'people';
  table([`Line${mark}`, ...(people_read ? ['Readers, no sound'] : []), 'Voice', 'When the voice was happy', 'When the voice was angry or scared'], d.lines.map((l) => {
    const said = (s) => (s.total ?? s.a + s.b + s.x ? `${s.a} ${l.emotions[0]}, ${s.b} ${l.emotions[1]}, ${s.x} ` : null);
    const heard = (s) => (said(s) ? `${said(s)}can't tell` : 'no answers'), read = d.readings?.[l.line];
    return [l.words, ...(people_read ? [read ? `${said(read)}either` : 'no answers'] : []), name(l.voice), heard(l.a), heard(l.b)];
  }));

  // The only comparison between the voices. It comes last on purpose.
  if (d.gap && checks.every((v) => v.carries)) {
    const g = d.gap;
    h('One voice next to the other');
    p(`This is the only place where we compare the voices. It uses all ${lines(H.lines)} and counts how often each voice was understood.`);
    if (g.clear) {
      const [win, lose] = g.mid > 0 ? [g.first, g.second] : [g.second, g.first], [near, far] = [points(g.low), points(g.high)].sort((x, y) => x - y);
      p(`${name(win)} was understood more often than ${name(lose)} on these clips. The gap is likely between ${near} and ${far} points (${people(g.n)}).`);
    } else p(`With ${people(d.finished)} we can't say which voice was understood more often. The likely range runs from ${points(g.low)} points in favour of ${name(g.second)} to ${points(g.high)} points in favour of ${name(g.first)} (${people(g.n)}).`);
    if (d.finished < 20) p('A test this small only shows big gaps. In a simulation with 12 listeners, a true gap of about 20 points was clear 8 times in 10, and smaller gaps were often missed. Real gaps are missed more often than that, because we compare the voices only if both pass the first check.');
  }

  h("What this can't show");
  p('The scores are about these clips and these players, not about every line a voice could speak.');
  p('No human recording was tested. We do not know how often people would understand a person saying the same lines.');
  p('In this game each voice was used in one way only. Other settings could give other scores.');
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
    if (b.p) return b.p.startsWith('**') ? el('p', { className: 'big', textContent: b.p.replaceAll('**', '') }) : el('p', { textContent: b.p });
    if (b.label) {
      const fill = el('i');
      fill.style.width = `${Math.round(b.bar * 100)}%`;
      return el('div', { className: 'voice' }, el('b', { textContent: b.label }), el('div', { className: 'track' }, fill), b.text);
    }
    if (b.clip) {
      const button = el('button', { textContent: 'Play' });
      button.onclick = () => play(button, b.clip);
      return el('div', { className: 'miss' }, el('p', {}, el('b', { textContent: b.words, lang: 'hi' }), el('br'), b.text), ...(b.noClip ? [] : [button])); // clips made with the unreleased model are no longer public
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
