import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createShuffler, createWisdomLoop, filterByMood, isQuietPosition, MOODS, segmentSpeech } from '../js/wisdom.js';

const book = JSON.parse(readFileSync(new URL('../data/little-book.json', import.meta.url), 'utf8'));
const gates = JSON.parse(readFileSync(new URL('../data/pause-gates.json', import.meta.url), 'utf8')).gates;
const wisdomGate = gates.find((gate) => gate.id === 'wisdom-between-quotes');

function seeded(seed = 7) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

test('the little book is in the app: 315 segments, all four moods', () => {
  assert.equal(book.segments.length, 315);
  for (const mood of MOODS) assert.ok(filterByMood(book.segments, mood).length > 0, mood);
  assert.equal(filterByMood(book.segments, 'all').length, 315);
  assert.ok(filterByMood(book.segments, 'calm').every((segment) => segment.mood === 'calm'));
});

test('shuffled with no repeats until the list is used up, and no repeat across the boundary', () => {
  const items = book.segments.slice(0, 40);
  const shuffler = createShuffler(items, seeded(3));
  let last = null;
  for (let round = 0; round < 5; round += 1) {
    const seen = new Set();
    for (let index = 0; index < items.length; index += 1) {
      const item = shuffler.next();
      assert.ok(!seen.has(item.id), `repeat inside round ${round}`);
      assert.notEqual(item, last);
      seen.add(item.id);
      last = item;
    }
    assert.equal(seen.size, items.length);
  }
});

test('the wisdom loop pauses about two seconds between quotes and plays the signature gate each time', async () => {
  let now = 0;
  const events = [];
  const loop = createWisdomLoop({
    segments: book.segments.slice(0, 5),
    gate: wisdomGate,
    random: seeded(11),
    speak: async (text) => { events.push({ type: 'speak', at: now, text }); now += 5000; },
    wait: async (ms) => { now += ms; },
    playGate: (gate) => events.push({ type: 'gate', at: now, id: gate.id }),
  });
  await loop.start({ count: 5 });
  const spoken = events.filter((event) => event.type === 'speak');
  const chimes = events.filter((event) => event.type === 'gate');
  assert.equal(spoken.length, 5);
  assert.equal(chimes.length, 4);
  assert.ok(chimes.every((chime) => chime.id === 'wisdom-between-quotes'));
  for (let index = 1; index < spoken.length; index += 1) {
    const gap = spoken[index].at - (spoken[index - 1].at + 5000);
    assert.ok(gap >= 1800 && gap <= 2200, `gap ${gap} ms`);
    const chime = chimes[index - 1];
    assert.ok(chime.at > spoken[index - 1].at && chime.at < spoken[index].at, 'chime sits between the quotes');
  }
  assert.equal(new Set(spoken.map((event) => event.text)).size, 5);
});

test('stop ends the loop', async () => {
  let spoken = 0;
  let loop;
  loop = createWisdomLoop({
    segments: book.segments,
    gate: wisdomGate,
    speak: async () => { spoken += 1; if (spoken === 3) loop.stop(); },
    wait: async () => {},
    playGate: () => {},
  });
  await loop.start();
  assert.equal(spoken, 3);
  assert.equal(loop.running(), false);
});

test('the signature sound is between 0.6 and 1 second, inside a two-second pause', async () => {
  const { recipeSeconds } = await import('../js/synth.js');
  const seconds = recipeSeconds(wisdomGate.sound);
  assert.ok(seconds >= 0.6 && seconds <= 1.0, `${seconds}`);
  assert.equal(wisdomGate.durationMs, 2000);
  assert.ok(wisdomGate.leadInMs + seconds * 1000 < wisdomGate.durationMs);
});

test('speech text and quiet positions', () => {
  assert.match(segmentSpeech(book.segments[0]), /^The pleasure of learning\. Confucius/);
  const quiet = [{ san: 'Nf3' }, { san: 'Nf6' }];
  assert.equal(isQuietPosition({ moves: quiet, ply: 1, whiteCp: 20 }), true);
  assert.equal(isQuietPosition({ moves: quiet, ply: 1, whiteCp: 300 }), false);
  assert.equal(isQuietPosition({ moves: [{ san: 'Nf3' }, { san: 'Nxe4', captured: 'p' }], ply: 1 }), false);
});
