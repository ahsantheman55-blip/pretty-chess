import assert from 'node:assert/strict';
import test from 'node:test';
import {
  finishAction,
  loopSeed,
  nextCollectionIndex,
  readLoopEnabled,
  sessionEnd,
  transitionLine,
  writeLoopEnabled,
} from '../js/loop.js';
import { scenicPhrases } from '../js/scenic-phrases.js';

const ids = ['opera-1858', 'immortal-1851', 'evergreen-1852'];

test('endless loop loads the next game only when it is on', () => {
  assert.equal(finishAction({ loopOn: true, paused: false }), 'advance');
  assert.equal(finishAction({ loopOn: false, paused: false }), 'stop');
  assert.equal(nextCollectionIndex(ids, 'opera-1858'), 1);
});

test('the collection wraps from the last game to the first', () => {
  assert.equal(nextCollectionIndex(ids, 'evergreen-1852'), 0);
});

test('pause halts the cycle, and switching off before the end stops after the game', () => {
  assert.equal(finishAction({ loopOn: true, paused: true }), 'stop');
  assert.equal(finishAction({ loopOn: false, paused: false }), 'stop');
});

test('a game ends on mate, draw, resignation or the end of the score', () => {
  assert.equal(sessionEnd({ isCheckmate: true, isDraw: false, scriptOver: true, lineKind: 'pgn' }), 'checkmate');
  assert.equal(sessionEnd({ isCheckmate: false, isDraw: true, scriptOver: true, lineKind: 'pgn' }), 'draw');
  assert.equal(sessionEnd({ isCheckmate: false, isDraw: false, scriptOver: true, lineKind: 'pgn' }), 'pgn-end');
  assert.equal(sessionEnd({ isCheckmate: false, isDraw: false, scriptOver: true, lineKind: 'weave' }), 'leave-engine');
});

test('the goodbye is plain unless scenic transitions are on', () => {
  const next = { white: 'Paul Morphy', black: 'the Duke', title: 'The Opera Game', where: 'Paris, 1858' };
  assert.equal(
    transitionLine({ scenic: false, next, seed: 0 }),
    'Game over. Next game: Paul Morphy against the Duke, The Opera Game 1858.',
  );
  const scenic = transitionLine({ scenic: true, next, seed: loopSeed('opera-1858') });
  assert.equal(scenicPhrases.transitions.some((phrase) => scenic === phrase.text
    .replaceAll('{white}', next.white)
    .replaceAll('{black}', next.black)
    .replaceAll('{event}', next.title)
    .replaceAll('{year}', '1858')), true);
  assert.doesNotMatch(scenic, /\{[a-z]+\}/);
});

test('the endless loop switch defaults to off and persists', () => {
  const memory = new Map();
  const storage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
  };
  assert.equal(readLoopEnabled(storage), false);
  writeLoopEnabled(storage, true);
  assert.equal(readLoopEnabled(storage), true);
});
