import { $, h, api, say, load, save, play, fetchClip, FEELING } from './common.js';

const sample = new URLSearchParams(location.search).get('sample') === '1';
const [test, key] = location.hash.slice(1).split('.');
const id = { test, key };
let data;

// The wording rules are in RETEST.md, "What the result screen may say".
export function words({ say: verdict, people, old, new: next, of }, state, tries) {
  const counts = `New version: ${next} of ${of} answers right. Old version: ${old} of ${of}.`;
  const out = {
    'few people': ['Too few people to say', `${counts} ${people} people counted, which is too few to say if the change helped.`],
    'few lines': ['Too few lines to say', `${counts} With so few lines, this can't show if the change helped.`],
    new: ['People understood the new version more often', `${next} of ${of} answers right, against ${old} of ${of} for the old one. Luck alone makes a gap this big less than 1 time in 20.`],
    old: ['People understood the old version more often', `${old} of ${of} answers right, against ${next} of ${of} for the new one. Luck alone makes a gap this big less than 1 time in 20. Keep the old one.`],
    unclear: ['No clear difference', `${next} of ${of} answers right for the new version, ${old} of ${of} for the old one. The change may still help a little. A test this small often misses that.`],
  }[verdict];
  return [out[0], out[1], 'This is about these lines and these listeners. The tool can\'t tell if one person answered twice from two devices.', tries > 1 && `This is try number ${tries} on these lines. Try often enough and one version wins by luck.`].filter(Boolean);
}
const link = () => `${location.origin}/tool/listen?t=${test}`;

function version(l, n, which) {
  const c = l.clips[which];
  if (c) fetchClip(c.id, key).catch(() => {});
  const r = data.result?.by_line[n];
  const b = h('button', { textContent: 'Play', disabled: !c, 'aria-label': `Play the ${which} version of line ${n + 1}`, onclick: () => play(c.id, key).catch(() => { $('msg').textContent = 'The clip didn\'t play. Tap again.'; }) });
  return h('div', { className: 'version' }, b, h('p', { lang: data.lang.slice(0, 2) }, l[which]),
    h('small', { className: c && !c.exact ? 'warn' : '' }, `${which === 'old' ? 'Old' : 'New'}. `, !c ? 'Not made yet.' : c.exact ? 'Every word checked.' : `Saaras heard: "${c.heard}". Listen before you send it.`, r ? ` Understood ${r[which]} of ${r.of} times.` : ''));
}
function lines() {
  $('linesTitle').hidden = false;
  $('lines').replaceChildren(...data.lines.map((l, n) => h('section', { className: 'item' }, h('h3', {}, `Line ${n + 1}. Should sound ${FEELING[l.want].toLowerCase()}, not ${FEELING[l.risk].toLowerCase()}`), h('div', { className: 'versions' }, version(l, n, 'old'), version(l, n, 'new')))),
    data.result ? h('p', { className: 'told' }, 'The numbers for one line are too small to name a winner for that line.') : '');
}

function top() {
  const box = $('top');
  if (data.state === 'making') {
    const total = data.lines.length * 2, done = data.lines.reduce((s, l) => s + Object.keys(l.clips).length, 0);
    const go = h('button', { className: 'main', textContent: 'The clips sound fine. Open the test', disabled: done < total, async onclick() { go.disabled = true; try { await api('open', id); save('tool-draft', null); await refresh(); } catch (e) { $('msg').textContent = say(e); go.disabled = false; } } });
    box.replaceChildren(h('p', { className: 'big' }, done < total ? 'Making your clips' : 'Listen to your clips'), h('p', { role: 'status' }, done < total ? `${done} of ${total} ready. Keep this page open.` : 'Check that every clip says the right words. After you open the test, nothing can be changed.'), h('div', { className: 'row' }, go));
    return;
  }
  if (data.state === 'open') {
    const text = `Ek chhota sa listening test hai, 2 minute lagenge. Earphones lagao aur akele suno: ${link()}`;
    const copy = h('button', { textContent: 'Copy the link', async onclick() { try { await navigator.clipboard.writeText(link()); copy.textContent = 'Copied'; } catch { copy.textContent = 'Press and hold the link to copy'; } } });
    const stop = h('button', { className: 'plain', textContent: 'Stop early', async onclick() { if (!confirm('If you stop now you get counts, but no answer. This can\'t be undone. Stop?')) return; try { data = await api('stop', id); draw(); } catch (e) { $('msg').textContent = say(e); } } });
    box.replaceChildren(h('p', { className: 'big' }, `${data.counted} of ${data.people} people counted so far`), h('p', { role: 'status' }, `Scores open at ${data.people}.${data.waiting ? ` ${data.waiting} more finished and ${data.waiting === 1 ? 'is' : 'are'} waiting for a partner who hears the opposite versions.` : ''} ${data.started} started.`),
      h('h2', {}, 'Send this link'), h('p', { className: 'link' }, link()),
      h('div', { className: 'row' }, h('a', { className: 'button main', href: `https://wa.me/?text=${encodeURIComponent(text)}`, target: '_blank', rel: 'noopener' }, 'Send on WhatsApp'), copy),
      h('p', { className: 'told' }, 'Send it to people who haven\'t heard these lines. Don\'t tell them that there are two versions, and don\'t help them choose. Your own answers on this device don\'t count.'),
      h('p', { className: 'told' }, 'Keep the address of this page private. It is the only way back to your results.'), stop);
    return;
  }
  const [title, ...rest] = words(data.result, data.state, data.tries);
  box.replaceChildren(h('p', { className: 'verdict' }, title), ...rest.map((x) => h('p', {}, x)),
    !sample && h('div', { className: 'row' }, h('button', { textContent: 'Change the words and test again', onclick() {
      save('tool-draft', { lang: data.lang, voice: data.voice, people: data.people, parent: id, lines: data.lines.map((l) => ({ old: data.result.say === 'new' ? l.new : l.old, new: '', want: l.want, risk: l.risk })) });
      location.href = '/tool/';
    } })) || '');
}
const drop = () => h('button', { className: 'plain', textContent: 'Delete this test', async onclick() {
  if (!confirm('This deletes the lines, clips and answers for good. Delete?')) return;
  try { await api('remove', id); save('tool-tests', load('tool-tests', []).filter((x) => x.test !== test)); location.href = '/tool/'; } catch (e) { $('msg').textContent = say(e); }
} });
const draw = () => { top(); lines(); if (!sample) $('lines').append(drop()); };
async function refresh() {
  const next = await api('result', id);
  // Redrawing would throw away the focus and the selected link, so it happens only when something changed.
  if (JSON.stringify(next) === JSON.stringify(data)) return;
  data = next;
  draw();
}

async function make() {
  const jobs = data.lines.flatMap((l, n) => ['old', 'new'].filter((v) => !l.clips[v]).map((version) => ({ n, version })));
  let failed = null;
  await Promise.all([0, 1, 2].map(async () => { for (let j; !failed && (j = jobs.shift());) try { data.lines[j.n].clips[j.version] = await api('make', { ...id, ...j }); draw(); } catch (e) { failed = e; } }));
  if (failed) $('msg').replaceChildren(`${say(failed)} `, h('button', { className: 'plain', textContent: 'Continue', onclick: () => { $('msg').textContent = ''; make(); } }));
}

if (sample) {
  $('sample').hidden = false;
  $('lines').className = 'flat';
  const L = [['पैसे कब तक दोगे?', 'पैसे कब तक दे पाओगे, बता देना।', 'kind', 'angry', 1, 3], ['तुम फिर देर से आए।', 'तुम फिर देर से आए, कोई बात नहीं।', 'kind', 'angry', 0, 4], ['आपका पार्सल वापस चला गया।', 'आपका पार्सल वापस गया है, फिर से भेज देंगे।', 'calm', 'angry', 2, 3], ['डॉक्टर को अभी फ़ोन करो।', 'आराम से, डॉक्टर को अभी फ़ोन कर लो।', 'calm', 'scared', 2, 3], ['ये फ़ॉर्म दोबारा भरना पड़ेगा।', 'ये फ़ॉर्म एक बार फिर भर दीजिए, मैं मदद करता हूँ।', 'kind', 'angry', 3, 4], ['आपकी बारी अभी नहीं आई।', 'थोड़ा रुकिए, आपकी बारी अभी नहीं आई।', 'kind', 'angry', 3, 3]];
  const sum = (i) => L.reduce((s, l) => s + l[i], 0);
  data = { state: 'done', tries: 1, lang: 'hi-IN', lines: L.map(([old, next, want, risk]) => ({ old, new: next, want, risk, clips: {} })), result: { say: 'new', people: 8, old: sum(4), new: sum(5), of: 24, by_line: L.map((l) => ({ old: l[4], new: l[5], of: 4 })) } };
  draw();
  for (const b of document.querySelectorAll('.version button')) b.remove();
  for (const s of document.querySelectorAll('.version small')) s.textContent = s.textContent.replace(' Not made yet.', '');
} else if (!test || !key) $('msg').textContent = say(Error('not found'));
else {
  try {
    await refresh();
    const known = load('tool-tests', []);
    if (!known.some((x) => x.test === test)) save('tool-tests', [{ test, key, name: data.lines[0].old, at: Date.now() }, ...known].slice(0, 50));
    if (data.state === 'making') await make();
    setInterval(() => { if (data.state === 'open' && !document.hidden) refresh().catch(() => {}); }, 20_000);
  } catch (e) { $('msg').textContent = say(e); }
}
addEventListener('hashchange', () => location.reload());
