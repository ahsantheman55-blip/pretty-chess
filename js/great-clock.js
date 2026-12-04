// The great clock: a rare, solemn toll when the action itself shifts.
// It never sounds on every move. A quiet stretch of 5, 10 or 15 moves can
// pass in silence, then one deep chime when something meaningful changes.
import { Chess } from '../vendor/chess.js';
import { GREAT_CLOCK_DEFAULTS, clamp, greatClockThreshold } from './sound-settings.js';

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function toCp(evaluation) {
  if (!evaluation) return null;
  if (evaluation.type === 'mate') return evaluation.winner === 'w' ? 2000 : -2000;
  if (evaluation.type === 'cp' && Number.isFinite(evaluation.whiteCp)) return evaluation.whiteCp;
  return null;
}

export function leadSide(cp, margin = 40) {
  if (cp == null || Math.abs(cp) < margin) return 'level';
  return cp > 0 ? 'w' : 'b';
}

export function gamePhase(fen, ply) {
  let board;
  try { board = new Chess(fen); } catch { return 'opening'; }
  let pieces = 0;
  let queens = 0;
  for (const cell of board.board().flat()) {
    if (!cell) continue;
    pieces += 1;
    if (cell.type === 'q') queens += 1;
  }
  if (pieces <= 12 || (queens === 0 && pieces <= 16)) return 'endgame';
  if (ply < 12 || (ply < 20 && pieces >= 28)) return 'opening';
  return 'middlegame';
}

export function quietStretch(moves, ply) {
  let count = 0;
  for (let index = ply - 1; index >= 0; index -= 1) {
    const move = moves[index];
    if (!move) break;
    if (move.captured || /[+#]/.test(move.san || '')) break;
    count += 1;
  }
  return count;
}

export function centreOfGravity(moves, fromPly, toPly) {
  let file = 0;
  let rank = 0;
  let count = 0;
  const pieces = new Set();
  for (let index = fromPly; index <= toPly; index += 1) {
    const move = moves[index];
    if (!move?.to) continue;
    file += move.to.charCodeAt(0) - 96;
    rank += Number(move.to[1]);
    count += 1;
    pieces.add(`${move.color}${move.piece}${move.from}`);
  }
  if (!count) return null;
  return { file: file / count, rank: rank / count, pieces: pieces.size, count };
}

export function regroupingShift(moves, ply, windowSize = 6) {
  if (ply < windowSize * 2 - 1) return { shift: 0, pieces: 0 };
  const recent = centreOfGravity(moves, ply - windowSize + 1, ply);
  const earlier = centreOfGravity(moves, ply - windowSize * 2 + 1, ply - windowSize);
  if (!recent || !earlier) return { shift: 0, pieces: 0 };
  const shift = Math.hypot(recent.file - earlier.file, recent.rank - earlier.rank);
  return { shift, pieces: recent.pieces };
}

// A deep, long grandfather-clock toll. Not a tick: a single sonorous bell
// with a long resonant decay, around four seconds.
export function greatClockRecipe({ volume = 0.8 } = {}) {
  const level = 0.42 * clamp(volume, 0, 1.5);
  return {
    layers: [
      {
        kind: 'tone',
        wave: 'sine',
        freq: 98,
        at: 0,
        attack: 0.045,
        decay: 4.2,
        gain: level,
        partials: [[1, 1], [2, 0.55], [2.76, 0.32], [3.01, 0.16], [4.07, 0.22], [5.43, 0.1], [6.8, 0.05]],
        tilt: 0.32,
      },
      { kind: 'tone', wave: 'sine', freq: 196.0, at: 0.03, attack: 0.08, decay: 3.5, gain: level * 0.28 },
      { kind: 'tone', wave: 'sine', freq: 73.4, at: 0, attack: 0.06, decay: 4.0, gain: level * 0.35 },
      { kind: 'noise', at: 0, attack: 0.002, decay: 0.09, gain: level * 0.12, filter: 'lowpass', filterFreq: 700, q: 0.7 },
    ],
  };
}

// Combine the shift signals into one score from 0 to 1.
export function significance({
  moves = [],
  ply = 0,
  beforeEval = null,
  afterEval = null,
  previousTension = 0,
  tension = 0,
  previousPhase = null,
  fen = null,
} = {}) {
  const reasons = [];
  let score = 0;
  const before = toCp(beforeEval);
  const after = toCp(afterEval);
  const move = moves[ply];

  if (before != null && after != null) {
    const swing = Math.abs(after - before);
    if (swing >= 150) {
      score += Math.min(0.7, 0.5 + (swing - 150) / 500);
      reasons.push('swing');
    }
    const from = leadSide(before);
    const to = leadSide(after);
    if (from !== 'level' && to !== 'level' && from !== to) {
      score += 0.5;
      reasons.push('lead-change');
    } else if (from === 'level' && to !== 'level' && Math.abs(after) >= 150) {
      score += 0.45;
      reasons.push('lead-change');
    }
  }

  const strike = Boolean(move && (move.captured || /[+#]/.test(move.san || '')));
  if (strike && quietStretch(moves, ply) >= 4) {
    score += 0.5;
    reasons.push('first-strike');
  }

  const phase = fen ? gamePhase(fen, ply) : null;
  if (phase && previousPhase && phase !== previousPhase) {
    score += 0.5;
    reasons.push('phase');
  }

  const regroup = regroupingShift(moves, ply);
  if (regroup.shift >= 1.5 && regroup.pieces >= 3) {
    score += 0.45;
    reasons.push('regroup');
  }

  if (tension - previousTension >= 0.25) {
    score += 0.25;
    reasons.push('tension');
  }

  return { score: Math.min(1, score), reasons, phase: phase || previousPhase };
}

// oncePerShift: after a toll, stay quiet until the score falls back below the
// threshold, then a new rise may toll again. The cooldown still applies.
export function shouldToll({
  score,
  sensitivity = GREAT_CLOCK_DEFAULTS.sensitivity,
  lastTollPly = null,
  ply = 0,
  cooldown = GREAT_CLOCK_DEFAULTS.cooldownPlies,
  oncePerShift = GREAT_CLOCK_DEFAULTS.oncePerShift,
  inShift = false,
} = {}) {
  const threshold = greatClockThreshold(sensitivity);
  if (score < threshold) return { toll: false, inShift: false, threshold };
  if (lastTollPly != null && ply - lastTollPly < cooldown) return { toll: false, inShift: true, threshold };
  if (oncePerShift && inShift && lastTollPly != null) return { toll: false, inShift: true, threshold };
  return { toll: true, inShift: true, threshold };
}

export { VALUE };
