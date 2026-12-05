import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Chess } from '../vendor/chess.js';
import {
  TRAVEL_PACE,
  geometricDistance,
  knockStartTimes,
  marchSchedule,
  moveLegs,
  pathSquares,
  secondsPerSquare,
  travelPaceSpeech,
  travelTimeSeconds,
} from '../js/travel-timing.js';

function closeTo(actual, expected, digits = 2) {
  const factor = 10 ** digits;
  const got = Math.round(actual * factor) / factor;
  const want = Math.round(expected * factor) / factor;
  assert.equal(got, want, `${actual} should be ${expected} to ${digits} d.p.`);
}

test('the travel pace slider is on the page with a spoken value', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="travel-pace" type="range" min="1.5" max="12" step="0.5" value="6"/);
  assert.match(html, /aria-valuetext="Travel pace, 6 seconds for a seven-square crossing"/);
  assert.match(html, /for="travel-pace">Travel pace</);
  assert.match(html, /id="travel-pace-readout"[^>]*>6 seconds for a seven-square crossing</);
  assert.equal(travelPaceSpeech(6), 'Travel pace, 6 seconds for a seven-square crossing');
  assert.equal(travelPaceSpeech(1.5), 'Travel pace, 1.5 seconds for a seven-square crossing');
  assert.equal(TRAVEL_PACE.default, 6);
  assert.equal(TRAVEL_PACE.min, 1.5);
  assert.equal(TRAVEL_PACE.max, 12);
  assert.equal(TRAVEL_PACE.step, 0.5);
});

test('travel time matches geometric distance at the slow default of 6 seconds', () => {
  assert.equal(secondsPerSquare(6), 6 / 7);
  closeTo(travelTimeSeconds({ from: 'a1', to: 'a2', piece: 'r', pace: 6 }), 0.86);
  closeTo(travelTimeSeconds({ from: 'a1', to: 'a4', piece: 'r', pace: 6 }), 2.57);
  closeTo(travelTimeSeconds({ from: 'a1', to: 'a8', piece: 'r', pace: 6 }), 6);
  closeTo(travelTimeSeconds({ from: 'a1', to: 'b2', piece: 'b', pace: 6 }), 1.21);
  closeTo(travelTimeSeconds({ from: 'a1', to: 'd4', piece: 'b', pace: 6 }), 3.64);
  closeTo(travelTimeSeconds({ from: 'a1', to: 'f6', piece: 'b', pace: 6 }), 6.06);
  closeTo(travelTimeSeconds({ from: 'a1', to: 'h8', piece: 'q', pace: 6 }), 8.49);
  closeTo(travelTimeSeconds({ from: 'g1', to: 'f3', piece: 'n', pace: 6 }), 1.92);
  assert.equal(geometricDistance('a1', 'h8'), Math.sqrt(2) * 7);
  assert.equal(geometricDistance('g1', 'f3'), Math.sqrt(5));
});

test('the travel pace slider scales every journey, and a one-square step is never shorter than 0.3 seconds', () => {
  closeTo(travelTimeSeconds({ from: 'a1', to: 'a8', piece: 'r', pace: 1.5 }), 1.5);
  closeTo(travelTimeSeconds({ from: 'a1', to: 'h8', piece: 'q', pace: 1.5 }), 2.12);
  closeTo(travelTimeSeconds({ from: 'g1', to: 'f3', piece: 'n', pace: 1.5 }), 0.48);
  closeTo(travelTimeSeconds({ from: 'a1', to: 'a8', piece: 'r', pace: 12 }), 12);
  assert.equal(travelTimeSeconds({ from: 'e2', to: 'e3', piece: 'p', pace: 1.5 }), 0.3);
  assert.ok(travelTimeSeconds({ from: 'e2', to: 'e3', piece: 'p', pace: 6 }) > 0.3);
});

test('a sliding piece knocks once on each square it enters, spaced by the square time', () => {
  assert.deepEqual(pathSquares('a1', 'a8', 'r'), ['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']);
  assert.deepEqual(pathSquares('a1', 'h8', 'q'), ['b2', 'c3', 'd4', 'e5', 'f6', 'g7', 'h8']);
  assert.deepEqual(pathSquares('e2', 'e4', 'p'), ['e3', 'e4']);
  assert.deepEqual(pathSquares('e2', 'e3', 'p'), ['e3']);
  assert.deepEqual(pathSquares('g1', 'f3', 'n'), ['f3']);
  const straight = knockStartTimes(7, 6);
  for (let index = 0; index < 7; index += 1) closeTo(straight[index], ((index + 1) * 6) / 7);
  assert.equal(straight[6], 6);
  const diagonal = knockStartTimes(7, travelTimeSeconds({ from: 'a1', to: 'h8', piece: 'q', pace: 6 }));
  closeTo(diagonal[0], (6 / 7) * Math.sqrt(2));
  closeTo(diagonal[6], 8.49);
  const knight = marchSchedule({ from: 'g1', to: 'f3', piece: 'n', san: 'Nf3' }, 6);
  assert.deepEqual(knight.legs[0].squares, ['f3']);
  closeTo(knight.legs[0].knockAt[0], 1.92);
  closeTo(knight.totalSeconds, 1.92);
});

test('castling is two marches, king first then rook, never together', () => {
  const chess = new Chess();
  chess.move('e4'); chess.move('e5'); chess.move('Nf3'); chess.move('Nc6'); chess.move('Bc4'); chess.move('Bc5');
  const whiteKing = chess.move('O-O');
  const schedule = marchSchedule(whiteKing, 6);
  assert.deepEqual(moveLegs(whiteKing), [
    { from: 'e1', to: 'g1', piece: 'k' },
    { from: 'h1', to: 'f1', piece: 'r' },
  ]);
  assert.deepEqual(schedule.legs[0].squares, ['f1', 'g1']);
  assert.deepEqual(schedule.legs[1].squares, ['g1', 'f1']);
  closeTo(schedule.legs[0].travelSeconds, 2 * (6 / 7));
  closeTo(schedule.legs[1].travelSeconds, 2 * (6 / 7));
  closeTo(schedule.totalSeconds, 4 * (6 / 7));
  assert.ok(schedule.legs[0].knockAt[1] <= schedule.legs[1].knockAt[0]);
  assert.ok(schedule.legs[1].knockAt[0] >= schedule.legs[0].travelSeconds);

  const queenCastleSetup = new Chess('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R b KQkq - 0 1');
  const queenside = queenCastleSetup.move('O-O-O');
  const queenSchedule = marchSchedule(queenside, 6);
  assert.deepEqual(moveLegs(queenside), [
    { from: 'e8', to: 'c8', piece: 'k' },
    { from: 'a8', to: 'd8', piece: 'r' },
  ]);
  assert.deepEqual(queenSchedule.legs[0].squares, ['d8', 'c8']);
  assert.deepEqual(queenSchedule.legs[1].squares, ['b8', 'c8', 'd8']);
  closeTo(queenSchedule.legs[1].travelSeconds, 3 * (6 / 7));
});

test('captures and a pawn two-step use ordinary geometric distance', () => {
  const twoStep = travelTimeSeconds({ from: 'e2', to: 'e4', piece: 'p', pace: 6 });
  closeTo(twoStep, 2 * (6 / 7));
  const capture = travelTimeSeconds({ from: 'e4', to: 'd5', piece: 'p', pace: 6 });
  closeTo(capture, Math.sqrt(2) * (6 / 7));
  const schedule = marchSchedule({ from: 'e4', to: 'd5', piece: 'p', san: 'exd5', captured: 'p' }, 6);
  assert.deepEqual(schedule.legs[0].squares, ['d5']);
  closeTo(schedule.totalSeconds, capture);
});
