import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import {
  chooseGate,
  gateById,
  gateDurationMs,
  gateTension,
  moveGapEvent,
  tensionSeconds,
  triggerMatches,
  validateGates,
} from '../js/pause-gates.js';

const data = JSON.parse(readFileSync(new URL('../data/pause-gates.json', import.meta.url), 'utf8'));
const { gates, tension } = data;

function line(pgn, fen) {
  const chess = fen ? new Chess(fen) : new Chess();
  for (const san of pgn.split(/\s+/).filter((token) => token && !/\d+\./.test(token))) chess.move(san);
  return chess.history({ verbose: true });
}

function gateFor(pgn, { fen = null, ply = null, context = {} } = {}) {
  const moves = line(pgn, fen);
  const index = moves.length - 1;
  return chooseGate(gates, moveGapEvent(moves[index], ply ?? index, { thresholds: tension.thresholds, ...context }));
}

test('the gate registry is valid, with ids, names, triggers, recipes, durations and enabled flags', () => {
  assert.deepEqual(validateGates(data), []);
  assert.ok(gates.length >= 13);
  for (const gate of gates) {
    assert.equal(typeof gate.enabled, 'boolean', gate.id);
    assert.ok(gate.name && gate.description, gate.id);
    assert.doesNotMatch(`${gate.name} ${gate.description}`, /\u2014/, `${gate.id} has an em dash`);
  }
});

test("Ahsan's seeded case: White's opening pawn double step does not pause", () => {
  const gate = gateById(gates, 'opening-pawn-double-step');
  assert.equal(gate.description, "a white pawn's initial two-square move at the start of the game does NOT pause, while other moves do.");
  for (const opening of ['e4', 'd4', 'c4', 'a4', 'h4']) {
    const choice = gateFor(`1. ${opening}`);
    assert.equal(choice.gate.id, 'opening-pawn-double-step', opening);
    assert.equal(choice.pause, false);
    assert.equal(choice.sound, null);
  }
});

test('other moves do pause: a single step, a knight, Black, and a later White double step', () => {
  assert.equal(gateFor('1. e3').pause, true);
  assert.equal(gateFor('1. Nf3').pause, true);
  assert.equal(gateFor('1. Nf3 d5').pause, true, "Black's double step");
  assert.equal(gateFor('1. Nf3 Nf6 2. e4').pause, true, "White's later double step (literal reading)");
});

test('exceptions win over every sound gate, and a disabled exception lets the move pause', () => {
  const moves = line('1. e4');
  const event = moveGapEvent(moves[0], 0);
  assert.ok(triggerMatches(gateById(gates, 'shifting-rank').trigger, event));
  assert.equal(chooseGate(gates, event).gate.id, 'opening-pawn-double-step');
  const choice = chooseGate(gates, event, { disabled: new Set(['opening-pawn-double-step']) });
  assert.equal(choice.gate.id, 'shifting-rank');
});

test('event gates: wisdom between quotes and the commentary handover', () => {
  assert.equal(chooseGate(gates, { type: 'wisdom-gap' }).gate.id, 'wisdom-between-quotes');
  assert.equal(chooseGate(gates, { type: 'commentary-handover' }).gate.id, 'gameplay-to-commentary');
  assert.equal(gateDurationMs(gateById(gates, 'wisdom-between-quotes'), tension), 2000);
});

test('each move gate fires on its own case', () => {
  assert.equal(gateFor('1. Nf3').gate.id, 'shifting-rank');
  assert.equal(gateFor('1. h4 a5 2. Rh3 a4 3. Rg3').gate.id, 'single-square-lateral');
  assert.equal(gateFor('1. e4 d5 2. exd5').gate.id, 'piece-handover');
  assert.equal(gateFor('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O').gate.id, 'ordinary-move');
  assert.equal(gateFor('1. e4 e5').gate.id, 'pawns-bump');
  assert.equal(gateFor('1. e4 d5').gate.id, 'pawns-diagonal-touch');
  assert.equal(gateFor('1. e4 f6 2. Qh5+').gate.id, 'check');
  assert.equal(gateFor('1. e4 e5 2. Qh5 Nf6').gate.id, 'major-piece-threat');
});

test('overconfident against panic: from Stockfish, and from the heuristic without it', () => {
  const fen = '4k3/8/8/8/8/8/8/3QK3 w - - 0 1';
  assert.equal(gateFor('Qd7+', { fen, ply: 40 }).gate.id, 'overconfident-vs-panic');
  const engine = gateFor('1. e4 e5 2. Nf3', {
    context: { evaluation: { type: 'mate', moves: 3, winner: 'w' }, previousEvaluation: { type: 'cp', whiteCp: 40 } },
  });
  assert.equal(engine.gate.id, 'overconfident-vs-panic');
  assert.equal(engine.gate && moveGapEvent(line('1. e4 e5 2. Nf3')[2], 2, { evaluation: { type: 'mate', moves: 3, winner: 'w' } }).facts.usedEngine, true);
});

test('mutual deadly attacks: level game with both kings under pressure', () => {
  const fen = '6k1/5p2/8/7Q/8/7q/5P2/6K1 w - - 0 1';
  assert.equal(gateFor('Qh6', { fen, ply: 30 }).gate.id, 'mutual-deadly-attacks');
  const level = gateFor('Qh6', { fen, ply: 30, context: { evaluation: { type: 'cp', whiteCp: 10 } } });
  assert.equal(level.gate.id, 'mutual-deadly-attacks');
  const lopsided = gateFor('Qh6', { fen, ply: 30, context: { evaluation: { type: 'cp', whiteCp: 150 } } });
  assert.notEqual(lopsided.gate.id, 'mutual-deadly-attacks');
});

test("calibration anchors: Ahsan's timings come out of the tension scale", () => {
  const seconds = (id) => gateDurationMs(gateById(gates, id), tension) / 1000;
  assert.ok(seconds('pawns-bump') >= 0.3 && seconds('pawns-bump') <= 0.5, 'pawns bump 0.3 to 0.5 s');
  assert.equal(seconds('pawns-diagonal-touch'), 1, 'diagonal touch 1 s');
  assert.ok(seconds('overconfident-vs-panic') >= 4 && seconds('overconfident-vs-panic') <= 5, 'overconfident 4 to 5 s');
  assert.ok(seconds('mutual-deadly-attacks') >= 4 && seconds('mutual-deadly-attacks') <= 5, 'mutual attacks 4 to 5 s');
  for (const anchor of tension.anchors) {
    assert.equal(gateTension(gateById(gates, anchor.gate), tension), anchor.tension, `${anchor.gate} reads its tension from the anchor`);
    const value = tensionSeconds(anchor.tension, tension);
    assert.ok(value >= anchor.range[0] && value <= anchor.range[1], anchor.gate);
  }
  assert.equal(tensionSeconds(0, tension), 0.3);
  assert.equal(tensionSeconds(1, tension), 5);
});

test('graduated timings in between, rising with tension', () => {
  let previous = 0;
  for (let step = 0; step <= 20; step += 1) {
    const value = tensionSeconds(step / 20, tension);
    assert.ok(value >= previous, `monotonic at ${step / 20}`);
    previous = value;
  }
  const seconds = (id) => gateDurationMs(gateById(gates, id), tension) / 1000;
  assert.ok(seconds('piece-handover') > 1 && seconds('piece-handover') < seconds('major-piece-threat'));
  assert.ok(seconds('major-piece-threat') < seconds('check'));
  assert.ok(seconds('check') > 1 && seconds('check') < 4);
  assert.ok(seconds('ordinary-move') < seconds('pawns-diagonal-touch'));
});
