import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseHintTarget, createHintLadder, hintText, regionFor, RUNGS } from '../js/hints.js';
import { hintContourPlan } from '../js/audio.js';

test('the hint ladder climbs in order: sound, square, phrase, region, then stops', () => {
  assert.deepEqual(RUNGS, ['sound', 'square', 'phrase', 'region']);
  const ladder = createHintLadder();
  const names = [1, 2, 3, 4, 5, 6].map(() => ladder.next('fen-a').name);
  assert.deepEqual(names, ['sound', 'square', 'phrase', 'region', 'done', 'done']);
  assert.equal(ladder.next('fen-b').name, 'sound', 'a new position starts again at the sound');
});

test('the move is never one of the ladder rungs', () => {
  const ladder = createHintLadder();
  const target = { kind: 'invitation', square: 'f7' };
  for (let step = 0; step < 6; step += 1) {
    const text = hintText(ladder.next('x'), target);
    assert.doesNotMatch(text, /Stockfish's choice/);
  }
  assert.match(hintText({ name: 'done' }, target), /Tell me the move/);
});

test('hint texts follow the levels and name the square only from level 2', () => {
  const target = { kind: 'warning', square: 'c6' };
  assert.match(hintText({ name: 'sound' }, target), /^Hint 1 of 4\. .*warning/);
  assert.doesNotMatch(hintText({ name: 'sound' }, target), /c6/);
  assert.equal(hintText({ name: 'square' }, target), 'Hint 2 of 4. The square is c6.');
  assert.match(hintText({ name: 'phrase' }, target), /^Hint 3 of 4\. c6 says: I /);
  assert.equal(hintText({ name: 'region' }, target), 'Hint 4 of 4. Look towards the queenside, around the sixth rank.');
  assert.equal(regionFor('g7'), 'Look towards the kingside, around the seventh rank.');
});

test('a piece in trouble gets a warning; otherwise the best move destination is an invitation', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  assert.deepEqual(chooseHintTarget(start, 'e2e4'), { kind: 'invitation', square: 'e4' });
  assert.equal(chooseHintTarget(start, null), null);
  // After 1. e4 e5 2. Qh5, Black's e5 pawn is attacked by the queen and undefended.
  const black = 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2';
  assert.deepEqual(chooseHintTarget(black, 'b8c6'), { kind: 'warning', square: 'e5' });
});

test('invitation bounces and warning falls on the same square', () => {
  const invite = hintContourPlan('e4', 'invitation');
  const warn = hintContourPlan('e4', 'warning');
  assert.equal(invite.length, 3);
  assert.ok(invite[2].frequency > invite[1].frequency, 'bounce rises');
  assert.ok(warn[2].frequency < warn[1].frequency, 'warning falls');
  assert.equal(invite[0].frequency, warn[0].frequency, 'same rank drum');
});
