// The limiter: the next move waits until speech and drums have finished,
// and never starts sooner than the speed limit.

export function analysisCount(holding, lookahead = 8) {
  return holding ? 2 : lookahead;
}

export function remainingGapMs({ startedAt, now, speechDone, drumsDone, speedLimitMs, pauseMs }) {
  if (!speechDone || !drumsDone) return null;
  const minimum = Math.max(Number(speedLimitMs) || 0, Number(pauseMs) || 0);
  return Math.max(0, startedAt + minimum - now);
}

export function canAdvance(state) {
  return remainingGapMs(state) === 0;
}
