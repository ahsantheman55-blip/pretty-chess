import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyEngineState,
  createQuotePicker,
  frequencyGapPlies,
  frequencySpeech,
  quoteSpeech,
  stateCodeOf,
} from '../js/serious-quotes.js';

const cp = (whiteCp) => ({ type: 'cp', whiteCp });

test('checkmate and forced mate map to 10', () => {
  assert.equal(classifyEngineState({ checkmate: true }).code, '10');
  assert.equal(classifyEngineState({ afterEval: { type: 'mate', winner: 'w', moves: 2 } }).code, '10');
});

test('a drawn game maps to 09', () => {
  assert.equal(classifyEngineState({ draw: true, afterEval: cp(0) }).code, '09');
});

test('a blunder: the mover loses a lot and missed the best move', () => {
  const white = classifyEngineState({ beforeEval: cp(20), afterEval: cp(-300), mover: 'w', playedUci: 'g1f3', bestUci: 'd2d4' });
  assert.equal(white.code, '03');
  const black = classifyEngineState({ beforeEval: cp(-20), afterEval: cp(300), mover: 'b', playedUci: 'g8f6', bestUci: 'd7d5' });
  assert.equal(black.code, '03');
});

test('a sound sacrifice: material given up, evaluation held', () => {
  const result = classifyEngineState({
    beforeEval: cp(10), afterEval: cp(40), mover: 'w',
    materialBefore: { w: 39, b: 39 }, materialAfter: { w: 36, b: 39 },
  });
  assert.equal(result.code, '05');
});

test('great clock significance marks a turning point', () => {
  assert.equal(classifyEngineState({ significance: 0.6, afterEval: cp(30) }).code, '08');
  assert.equal(classifyEngineState({ leadChanged: true, afterEval: cp(30) }).code, '08');
});

test('defending a lost position and elegant deadly play', () => {
  assert.equal(classifyEngineState({ beforeEval: cp(-350), afterEval: cp(-400), mover: 'w' }).code, '06');
  assert.equal(classifyEngineState({ beforeEval: cp(250), afterEval: cp(300), mover: 'w' }).code, '01');
});

test('quiet level moves map to 02, endgame to 07, threats to 11', () => {
  assert.equal(classifyEngineState({ beforeEval: cp(10), afterEval: cp(15), mover: 'w' }).code, '02');
  assert.equal(classifyEngineState({ phase: 'endgame', beforeEval: cp(120), afterEval: cp(130), mover: 'b', isCapture: true }).code, '07');
  assert.equal(classifyEngineState({ threat: true, beforeEval: cp(90), afterEval: cp(100), mover: 'b', isCapture: true }).code, '11');
});

test('shallow depth is reported', () => {
  assert.equal(classifyEngineState({ depthSetting: 3 }).shallow, true);
  assert.equal(classifyEngineState({ depthSetting: 21 }).shallow, false);
});

test('frequency slider maps to a gap in half-moves', () => {
  assert.ok(frequencyGapPlies(1) > frequencyGapPlies(5));
  assert.ok(frequencyGapPlies(5) > frequencyGapPlies(10));
  assert.match(frequencySpeech(6), /6 of 10/);
});

function makeQuotes() {
  const quotes = [];
  for (let i = 1; i <= 30; i += 1) quotes.push({ id: `12${'07'}${String(i).padStart(4, '0')}`, text: `General ${i}.`, engine_states: ['12'] });
  for (let i = 1; i <= 5; i += 1) quotes.push({ id: `03${'02'}${String(i).padStart(4, '0')}`, text: `Blunder ${i}.`, engine_states: ['03'] });
  return quotes;
}

test('engine-triggered picks come from the matching category and do not repeat', () => {
  const picker = createQuotePicker({ quotes: makeQuotes() });
  const seen = new Set();
  for (let i = 0; i < 5; i += 1) {
    const quote = picker.nextForState('03');
    assert.equal(stateCodeOf(quote.id), '03');
    assert.ok(!seen.has(quote.id));
    seen.add(quote.id);
  }
  // The category is used up: fall back to general wisdom.
  const fallback = picker.nextForState('03');
  assert.equal(stateCodeOf(fallback.id), '12');
});

test('random picks go through every general quote before repeating', () => {
  const picker = createQuotePicker({ quotes: makeQuotes() });
  const seen = new Set();
  for (let i = 0; i < 30; i += 1) seen.add(picker.nextRandom().id);
  assert.equal(seen.size, 30);
});

test('picker position is kept in storage across reloads', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const first = createQuotePicker({ quotes: makeQuotes(), storage });
  const a = first.nextRandom().id;
  const b = first.nextRandom().id;
  const second = createQuotePicker({ quotes: makeQuotes(), storage });
  const c = second.nextRandom().id;
  assert.notEqual(c, a);
  assert.notEqual(c, b);
});

test('quote speech adds the author and work when attribution is on', () => {
  const quote = { text: 'The impediment to action advances action.', author: 'Marcus Aurelius', work: 'Meditations' };
  assert.equal(quoteSpeech(quote), 'The impediment to action advances action. Marcus Aurelius, Meditations.');
  assert.equal(quoteSpeech(quote, { attribution: false }), 'The impediment to action advances action.');
});
