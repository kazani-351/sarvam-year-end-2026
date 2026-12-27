// Tries every language of "test your own line" with real calls: two sentences, two voices each. Mayura translates the sentences.
// Usage: SARVAM_API_KEY=... node scripts/languages.mjs
import { sarvam } from '../src/sarvam.js';
import { LANGUAGES, bare } from '../src/tool.js';

const key = process.env.SARVAM_API_KEY, ai = sarvam(key);
if (!key) throw Error('Set SARVAM_API_KEY');
async function translate(text, lang) {
  if (lang === 'en-IN') return text;
  const r = await fetch('https://api.sarvam.ai/translate', { method: 'POST', headers: { 'api-subscription-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ input: text, source_language_code: 'en-IN', target_language_code: lang, model: 'mayura:v1' }) });
  if (!r.ok) throw Error(`translate ${r.status}`);
  return (await r.json()).translated_text;
}
let same = 0, all = 0;
await Promise.all(Object.entries(LANGUAGES).map(async ([lang, { name, voices }], i) => {
  await new Promise((r) => setTimeout(r, i * 700));
  try {
    const lines = await Promise.all(['You are late again.', 'When will you pay the money?'].map((t) => translate(t, lang)));
    const clips = await Promise.all(lines.flatMap((text) => voices.map(async (voice) => { const heard = await ai.hear(await ai.speak(text, voice, lang), lang); return { text, voice, heard, ok: bare(heard) === bare(text) }; })));
    same += clips.filter((c) => c.ok).length;
    all += clips.length;
    console.log(`${name}: ${clips.filter((c) => c.ok).length} of ${clips.length} word for word${clips.filter((c) => !c.ok).map((c) => `\n  ${c.voice}: "${c.text}" was heard as "${c.heard}"`).join('')}`);
  } catch (e) { console.log(`${name}: failed, ${e.message}`); }
}));
console.log(`${same} of ${all} clips word for word`);
