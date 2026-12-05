// Distance-matched move timing. Travel time follows the straight-line length
// on the board, measured the way a television screen is measured: along the
// diagonal. A knight uses that same straight line, which is the square root
// of 5 for a standard leap. Existing square knocks are only scheduled, not
// redesigned.

export const TRAVEL_PACE = {
  min: 1.5,
  max: 12,
  step: 0.5,
  default: 6,
  sevenSquares: 7,
  minSeconds: 0.3,
};

export function clampTravelPace(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return TRAVEL_PACE.default;
  return Math.min(TRAVEL_PACE.max, Math.max(TRAVEL_PACE.min, number));
}

export function secondsPerSquare(pace = TRAVEL_PACE.default) {
  return clampTravelPace(pace) / TRAVEL_PACE.sevenSquares;
}

export function fileIndex(square) {
  return String(square || '').charCodeAt(0) - 96;
}

export function rankIndex(square) {
  return Number(String(square || '')[1]);
}

export function geometricDistance(from, to) {
  const df = fileIndex(to) - fileIndex(from);
  const dr = rankIndex(to) - rankIndex(from);
  if (!Number.isFinite(df) || !Number.isFinite(dr)) return 0;
  return Math.hypot(df, dr);
}

export function isKnightPiece(piece) {
  const name = String(piece || '').toLowerCase();
  return name === 'n' || name === 'knight';
}

export function travelTimeSeconds({ from, to, piece, pace = TRAVEL_PACE.default } = {}) {
  const distance = geometricDistance(from, to);
  return Math.max(TRAVEL_PACE.minSeconds, distance * secondsPerSquare(pace));
}

function squareName(file, rank) {
  return `${String.fromCharCode(96 + file)}${rank}`;
}

export function pathSquares(from, to, piece) {
  if (!from || !to) return [];
  if (from === to) return [to];
  if (isKnightPiece(piece)) return [to];
  const fromFile = fileIndex(from);
  const fromRank = rankIndex(from);
  const df = fileIndex(to) - fromFile;
  const dr = rankIndex(to) - fromRank;
  const steps = Math.max(Math.abs(df), Math.abs(dr));
  if (!steps) return [to];
  const stepFile = df === 0 ? 0 : df / Math.abs(df);
  const stepRank = dr === 0 ? 0 : dr / Math.abs(dr);
  // Only follow a straight or diagonal ray. Anything else lands on the destination.
  if (df !== 0 && dr !== 0 && Math.abs(df) !== Math.abs(dr)) return [to];
  const squares = [];
  for (let step = 1; step <= steps; step += 1) {
    squares.push(squareName(fromFile + stepFile * step, fromRank + stepRank * step));
  }
  return squares;
}

export function knockStartTimes(squareCount, travelSeconds) {
  const count = Math.max(0, Number(squareCount) || 0);
  const duration = Math.max(0, Number(travelSeconds) || 0);
  if (!count) return [];
  const spacing = duration / count;
  return Array.from({ length: count }, (_, index) => spacing * (index + 1));
}

export function isCastleMove(move) {
  if (!move) return false;
  if (move.isKingsideCastle?.() || move.isQueensideCastle?.() || move.isCastle?.()) return true;
  const san = move.san || '';
  return san === 'O-O' || san === 'O-O-O';
}

export function isKingsideCastleMove(move) {
  if (!move) return false;
  if (move.isKingsideCastle?.()) return true;
  if (move.isQueensideCastle?.()) return false;
  return (move.san || '') === 'O-O' || move.castle === 'k';
}

export function moveLegs(move) {
  if (!move?.from || !move?.to) return [];
  if (isCastleMove(move)) {
    const rank = move.from[1];
    const kingside = isKingsideCastleMove(move);
    return [
      { from: `e${rank}`, to: kingside ? `g${rank}` : `c${rank}`, piece: 'k' },
      { from: kingside ? `h${rank}` : `a${rank}`, to: kingside ? `f${rank}` : `d${rank}`, piece: 'r' },
    ];
  }
  return [{ from: move.from, to: move.to, piece: move.piece || '' }];
}

export function marchSchedule(move, pace = TRAVEL_PACE.default) {
  const legs = [];
  let offset = 0;
  for (const leg of moveLegs(move)) {
    const travelSeconds = travelTimeSeconds({ ...leg, pace });
    const squares = pathSquares(leg.from, leg.to, leg.piece);
    const knockAt = knockStartTimes(squares.length, travelSeconds).map((time) => time + offset);
    legs.push({ ...leg, travelSeconds, squares, knockAt });
    offset += travelSeconds;
  }
  return { legs, totalSeconds: offset };
}

export function travelPaceSpeech(value) {
  const pace = clampTravelPace(value);
  const rounded = Math.round(pace * 10) / 10;
  const amount = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `Travel pace, ${amount} seconds for a seven-square crossing`;
}
