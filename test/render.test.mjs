import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const final = JSON.parse(readFileSync(join(root, 'lines/final.json'), 'utf8'));
function folder(count = 2) {
  const dir = mkdtempSync(join(tmpdir(), 'clips-'));
  mkdirSync(join(dir, 'lines'));
  writeFileSync(join(dir, 'lines/final.json'), JSON.stringify({ ...final, lines: final.lines.slice(0, count) }));
  return dir;
}
function make(dir, env = {}, args = []) {
  const r = spawnSync(process.execPath, ['--import', join(root, 'test/fake-sarvam.mjs'), join(root, 'scripts/render.mjs'), 'lines/final.json', ...args],
    { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, SARVAM_API_KEY: 'fake', TTS_MODEL: 'fake-latest', FIRST_VOICE_TEXT: '({feeling}) {lead} {words}', CONFIRM: 'final', RETRY_MS: '1', FAKE_LOG: join(dir, 'log'), ...env } });
  return { ...r, all: r.stdout + r.stderr };
}
const key = (dir) => JSON.parse(readFileSync(join(dir, 'private/final/KEY.json'), 'utf8'));
const files = (dir) => readdirSync(join(dir, 'public/clips/final'));

test('final clips are refused without CONFIRM, and nothing is sent', () => {
  const dir = folder();
  const r = make(dir, { CONFIRM: '' });
  assert.notEqual(r.status, 0);
  assert.match(r.all, /wait for the go or stop result/);
  assert.equal(existsSync(join(dir, 'log')) || existsSync(join(dir, 'private')), false);
});

test('each line is made in both emotions by both voices, with random names and nothing given away', () => {
  const dir = folder();
  const r = make(dir, { FAKE: 'busy' });
  assert.equal(r.status, 0, r.all);
  const k = key(dir);
  assert.equal(new Set(k.map((c) => c.line + c.voice + c.answer)).size, 8);
  assert.deepEqual(files(dir).sort(), k.map((c) => `${c.id}.m4a`).sort());
  assert.ok(k.every((c) => /^[0-9a-f]{12}$/.test(c.id)));
  assert.doesNotMatch(r.stdout.split('retakes').at(-1), /latest|flash|happy|angry|scared/);
  const sent = readFileSync(join(dir, 'log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  for (const l of final.lines.slice(0, 2)) for (const side of ['a', 'b']) {
    const mine = sent.filter((s) => s.text.includes(l.text) && s.text.includes(l[side].lead));
    assert.deepEqual(mine.map((s) => s.model).sort(), ['bulbul:v4-flash', 'fake-latest']);
    assert.ok(mine.every((s) => s.speaker === l.speaker));
    assert.equal(mine.find((s) => s.model === 'bulbul:v4-flash').text, `${l[side].lead} ${l.text}`);
    assert.equal(mine.find((s) => s.model === 'fake-latest').text, `(${l[side].feeling}) ${l[side].lead} ${l.text}`);
  }
});

test('a run that dies continues where it stopped and keeps the same names', () => {
  const dir = folder();
  assert.equal(make(dir, { FAKE: 'die=5' }).status, 9);
  const before = key(dir);
  assert.ok(before.some((c) => c.ok) && before.some((c) => !c.ok));
  const r = make(dir);
  assert.equal(r.status, 0, r.all);
  const after = key(dir);
  assert.deepEqual(after.map((c) => c.id), before.map((c) => c.id));
  assert.ok(before.filter((c) => c.ok).every((c) => after.find((d) => d.id === c.id).takes === c.takes));
  assert.match(make(dir).stdout, /already made/);
});

test('ONLY_LINES makes only those lines, and a later run makes the rest under the same names', () => {
  const dir = folder();
  assert.match(make(dir, { ONLY_LINES: 'F99' }).all, /not in this file/);
  const r = make(dir, { ONLY_LINES: 'F01' });
  assert.equal(r.status, 0, r.all);
  assert.match(r.stdout, /4 of 8 clips ready/);
  assert.doesNotMatch(r.stdout, /key sha256/);
  const before = key(dir);
  assert.ok(before.every((c) => Boolean(c.ok) === (c.line === 'F01')));
  assert.match(make(dir).stdout, /8 of 8 clips ready[^]*key sha256/);
  assert.deepEqual(key(dir).map((c) => c.id), before.map((c) => c.id));
});

test('wrong words and chopped first words never pass, and stop after 3 takes', () => {
  for (const fake of ['wrong=F01', 'late=F01']) {
    const dir = folder();
    const r = make(dir, { FAKE: fake });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /4 of 8 clips ready/);
    const bad = key(dir).filter((c) => c.line === 'F01');
    assert.ok(bad.every((c) => !c.ok && c.takes === 3 && c.failed.length === 3 && c.failed.every((f) => f.why === 'words')));
    assert.equal(files(dir).length, 4);
  }
});

test('the character cap holds over several runs, and changed lines are refused', () => {
  const dir = folder();
  for (let i = 0; i < 2; i++) assert.match(make(dir, { MAX_CHARS: '200' }).stdout, /character cap reached/);
  const sent = readFileSync(join(dir, 'log'), 'utf8').trim().split('\n').reduce((n, l) => n + JSON.parse(l).text.length, 0);
  assert.ok(sent <= 200, String(sent));
  const lines = JSON.parse(readFileSync(join(dir, 'lines/final.json'), 'utf8'));
  lines.lines[0].text = 'कुछ और!';
  writeFileSync(join(dir, 'lines/final.json'), JSON.stringify(lines));
  assert.match(make(dir).all, /made from different lines/);
});
