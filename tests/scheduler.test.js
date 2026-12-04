import assert from 'node:assert/strict';
import test from 'node:test';
import { analysisCount, canAdvance, remainingGapMs } from '../js/scheduler.js';

test('the next move waits for speech and drums', () => {
  const base = { startedAt: 1000, now: 5000, speedLimitMs: 2000, pauseMs: 0 };
  assert.equal(remainingGapMs({ ...base, speechDone: false, drumsDone: true }), null);
  assert.equal(remainingGapMs({ ...base, speechDone: true, drumsDone: false }), null);
  assert.equal(canAdvance({ ...base, speechDone: true, drumsDone: true }), true);
});

test('the speed limit is a floor under the gap', () => {
  const waiting = remainingGapMs({
    startedAt: 0,
    now: 500,
    speechDone: true,
    drumsDone: true,
    speedLimitMs: 2000,
    pauseMs: 1500,
  });
  assert.equal(waiting, 1500);
  assert.equal(canAdvance({
    startedAt: 0,
    now: 2000,
    speechDone: true,
    drumsDone: true,
    speedLimitMs: 2000,
    pauseMs: 500,
  }), true);
});

test('Stockfish is not asked to read ahead while a move is held', () => {
  assert.equal(analysisCount(true), 2);
  assert.equal(analysisCount(false), 8);
});
