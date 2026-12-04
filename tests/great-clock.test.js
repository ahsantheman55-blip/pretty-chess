import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import { gamePhase, greatClockRecipe, quietStretch, shouldToll, significance } from '../js/great-clock.js';
import { recipeSeconds } from '../js/synth.js';

function line(sans, fen) {
  const chess = fen ? new Chess(fen) : new Chess();
  for (const san of sans.split(/\s+/).filter(Boolean)) chess.move(san);
  return chess.history({ verbose: true });
}

test('a quiet stretch of ordinary moves does not toll', () => {
  const moves = line('e4 e5 Nf3 Nc6 Bc4 Bc5 d3 d6');
  for (let ply = 0; ply < moves.length; ply += 1) {
    const result = significance({
      moves,
      ply,
      beforeEval: { type: 'cp', whiteCp: 20 },
      afterEval: { type: 'cp', whiteCp: 30 },
      previousTension: 0.08,
      tension: 0.08,
      previousPhase: 'opening',
      fen: moves[ply].after,
    });
    const decision = shouldToll({ score: result.score, sensitivity: 0.5, ply, lastTollPly: null });
    assert.equal(decision.toll, false, `ply ${ply} score ${result.score} reasons ${result.reasons}`);
  }
});

test('a big evaluation swing does toll, and the cooldown is respected', () => {
  const moves = line('e4 e5 Qh5 Nc6 Qxf7');
  const swing = significance({
    moves,
    ply: 4,
    beforeEval: { type: 'cp', whiteCp: 40 },
    afterEval: { type: 'cp', whiteCp: 800 },
    fen: moves[4].after,
  });
  assert.ok(swing.reasons.includes('swing'));
  assert.ok(swing.score >= 0.4);
  const first = shouldToll({ score: swing.score, sensitivity: 0.5, ply: 4, lastTollPly: null });
  assert.equal(first.toll, true);
  const tooSoon = shouldToll({ score: swing.score, sensitivity: 0.5, ply: 6, lastTollPly: 4, cooldown: 4, inShift: true });
  assert.equal(tooSoon.toll, false, 'cooldown of 4 half-moves');
  const later = shouldToll({ score: swing.score, sensitivity: 0.5, ply: 9, lastTollPly: 4, cooldown: 4, oncePerShift: false, inShift: true });
  assert.equal(later.toll, true);
});

test('once per shift stays quiet until the score falls, then a new rise may toll', () => {
  const after = shouldToll({ score: 0.7, sensitivity: 0.5, ply: 10, lastTollPly: 4, cooldown: 4, oncePerShift: true, inShift: true });
  assert.equal(after.toll, false);
  const quiet = shouldToll({ score: 0.05, sensitivity: 0.5, ply: 12, lastTollPly: 4, cooldown: 4, oncePerShift: true, inShift: true });
  assert.equal(quiet.inShift, false);
  const next = shouldToll({ score: 0.7, sensitivity: 0.5, ply: 16, lastTollPly: 4, cooldown: 4, oncePerShift: true, inShift: false });
  assert.equal(next.toll, true);
});

test('the first capture after a quiet stretch is a shift', () => {
  const moves = line('e4 e5 Nf3 Nc6 Bc4 Bc5 d3 d6 Ng5');
  // No capture yet. Add a capture on f7 from a similar line.
  const capture = line('e4 e5 Nf3 Nc6 Bc4 d6 Ng5 Be7 Nxf7');
  const ply = capture.length - 1;
  assert.ok(quietStretch(capture, ply) >= 4);
  const result = significance({ moves: capture, ply, fen: capture[ply].after });
  assert.ok(result.reasons.includes('first-strike'));
  assert.ok(shouldToll({ score: result.score, sensitivity: 0.5, ply }).toll);
});

test('a change of which side is better is a shift', () => {
  const moves = line('e4 e5');
  const result = significance({
    moves,
    ply: 1,
    beforeEval: { type: 'cp', whiteCp: 80 },
    afterEval: { type: 'cp', whiteCp: -90 },
    fen: moves[1].after,
  });
  assert.ok(result.reasons.includes('lead-change'));
});

test('opening to endgame is a phase change', () => {
  assert.equal(gamePhase(new Chess().fen(), 0), 'opening');
  assert.equal(gamePhase('4k3/8/8/8/8/8/4P3/4K3 w - - 0 40', 80), 'endgame');
  const result = significance({
    moves: line('e4'),
    ply: 0,
    previousPhase: 'opening',
    fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 40',
  });
  // ply 0 with an endgame fen is a bit artificial, but the phase detector should fire.
  assert.ok(result.reasons.includes('phase') || result.phase === 'endgame');
  const ended = significance({
    moves: [{}],
    ply: 0,
    previousPhase: 'opening',
    fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 40',
  });
  assert.ok(ended.reasons.includes('phase'));
});

test('the great clock sound is a long solemn bell, not a tick', () => {
  const sound = greatClockRecipe({ volume: 0.8 });
  const seconds = recipeSeconds(sound);
  assert.ok(seconds >= 3.5 && seconds <= 5, String(seconds));
  assert.ok(sound.layers.some((layer) => layer.freq && layer.freq < 120));
  assert.ok(sound.layers.some((layer) => layer.decay >= 3.5));
});
