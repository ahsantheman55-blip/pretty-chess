import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  clampJokeRatio,
  createJokePicker,
  createLibraryLoader,
  createQuotePicker,
  decodeLibraryChunk,
  jokeRatioSpeech,
  jokeSpeech,
  mixSlotKind,
  quoteTier,
} from '../js/serious-quotes.js';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const starter = readJson('../data/serious-quotes.json').quotes;
const index = readJson('../serious-library/index.json');
const jokesData = readJson('../data/jokes.json');

function libraryQuotes() {
  const out = [];
  for (const c of index.chunks) {
    out.push(...decodeLibraryChunk(readJson(`../serious-library/${c.file}`), index.author_works));
  }
  return out;
}

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) };
}

test('the joke ratio slider is clamped to 3 to 6 and reads out for VoiceOver', () => {
  assert.equal(clampJokeRatio(1), 3);
  assert.equal(clampJokeRatio(9), 6);
  assert.equal(clampJokeRatio('5'), 5);
  assert.equal(clampJokeRatio('x'), 4);
  assert.equal(jokeRatioSpeech(4), 'Serious quotes per joke, 4');
});

test('the mix is N serious quotes, then 1 joke, repeating', () => {
  for (const n of [3, 4, 5, 6]) {
    const kinds = Array.from({ length: 3 * (n + 1) }, (_, i) => mixSlotKind(i, n));
    const jokes = kinds.map((k, i) => (k === 'joke' ? i : -1)).filter((i) => i >= 0);
    assert.deepEqual(jokes, [n, 2 * n + 1, 3 * n + 2], `ratio ${n}`);
  }
});

test('the app joke source has the joke book without crowd-related jokes', () => {
  assert.equal(jokesData.jokes.length, 320);
  assert.deepEqual(jokesData.excluded_crowd_related, ['JB-116', 'JB-154', 'JB-283']);
  for (const j of jokesData.jokes) {
    assert.ok(j.text && j.id);
    assert.doesNotMatch(j.text, /\b(crowds?|audiences?|spectators?|stadium)\b/i, j.id);
    assert.ok(!j.text.includes('\u2014'), j.id);
  }
});

test('jokes are read once each before any joke repeats, across reloads', () => {
  const storage = memoryStorage();
  const first = createJokePicker({ jokes: jokesData.jokes, storage });
  const heard = [];
  for (let i = 0; i < 200; i += 1) heard.push(first.next().id);
  const second = createJokePicker({ jokes: jokesData.jokes, storage });
  for (let i = 0; i < 120; i += 1) heard.push(second.next().id);
  assert.equal(new Set(heard).size, 320);
});

test('joke speech is the joke text', () => {
  assert.equal(jokeSpeech({ text: 'Why?', source: 'original' }, { attribution: true }), 'Why?');
});

test('the full library chunks hold all 29,735 quotes with valid ids', () => {
  const all = libraryQuotes();
  assert.equal(all.length, 29735);
  assert.equal(new Set(all.map((q) => q.id)).size, 29735);
  for (const q of all) {
    assert.match(q.id, /^\d{8}$/);
    assert.ok(q.author, q.id);
    for (const code of q.engine_states) assert.match(code, /^(0[1-9]|1[0-2])$/, `${q.id} ${code}`);
  }
  assert.equal(all.filter((q) => q.hand_checked).length, 649);
  const files = readdirSync(new URL('../serious-library/', import.meta.url));
  assert.equal(files.length, 22);
});

test('every starter quote is in the full library', () => {
  const ids = new Set(libraryQuotes().map((q) => q.id));
  for (const q of starter) assert.ok(ids.has(q.id), q.id);
});

test('merging the full library keeps engine-state pools and the general pool whole', () => {
  const picker = createQuotePicker({ quotes: starter, tiered: true });
  picker.addQuotes(libraryQuotes());
  assert.equal(picker.size(), 29735);
  assert.equal(picker.poolSize('12'), 29735);
  for (const code of ['01', '03', '05', '08', '10']) assert.ok(picker.poolSize(code) >= 300, code);
});

test('no quote repeats until every quote has been heard, even when chunks arrive mid-round', () => {
  for (const before of [0, 100, 1250]) {
    const picker = createQuotePicker({ quotes: starter, tiered: true });
    const heardBefore = [];
    for (let i = 0; i < before; i += 1) heardBefore.push(picker.nextRandom().id);
    picker.addQuotes(libraryQuotes());
    // The current round began at the last wrap of the starter set (1,200 quotes).
    const roundStart = before > 0 && before % 1200 === 0 ? before - 1200 : before - (before % 1200);
    const current = new Set(heardBefore.slice(roundStart));
    let repeats = 0;
    const remaining = 29735 - current.size;
    for (let i = 0; i < remaining; i += 1) {
      const q = picker.nextRandom();
      if (current.has(q.id)) repeats += 1;
      current.add(q.id);
    }
    assert.equal(repeats, 0, `before ${before}`);
    assert.equal(current.size, 29735, `before ${before}`);
  }
});

test('tiered order prefers hand-checked good, then curated, then extended', () => {
  const picker = createQuotePicker({ quotes: starter, tiered: true });
  picker.addQuotes(libraryQuotes());
  const tiers = [];
  for (let i = 0; i < 7000; i += 1) tiers.push(quoteTier(picker.nextRandom()));
  assert.ok(tiers.slice(0, 649).every((t) => t === 0), 'first 649 are hand-checked');
  assert.ok(tiers.slice(649, 6066).every((t) => t === 1), 'next are curated');
  assert.equal(tiers[6066], 2);
});

test('the starter subset without tiered keeps its original order behaviour', () => {
  const a = createQuotePicker({ quotes: starter });
  const ids = [];
  for (let i = 0; i < 1200; i += 1) ids.push(a.nextRandom().id);
  assert.equal(new Set(ids).size, 1200);
});

test('the library loader fetches nothing until started, then one chunk at a time', async () => {
  const fetched = [];
  const files = new Map([['index.json', index]]);
  for (const c of index.chunks) files.set(c.file, readJson(`../serious-library/${c.file}`));
  const got = [];
  const loader = createLibraryLoader({
    fetchJson: async (url) => {
      const name = String(url).split('/').pop();
      fetched.push(name);
      if (!files.has(name)) throw new Error('missing');
      return files.get(name);
    },
    indexUrl: new URL('../serious-library/index.json', import.meta.url),
    onQuotes: (quotes) => got.push(...quotes),
  });
  assert.equal(fetched.length, 0);
  await loader.start();
  assert.equal(loader.loadedCount(), 21);
  assert.equal(got.length, 29735);
  assert.equal(fetched[0], 'index.json');
  assert.equal(fetched[1], '12-04.json', 'the general part richest in hand-checked quotes comes first');
});
