// Small UCI helpers. Scores from the engine are from the side to move.
// Everything stored for the app is from White's point of view.

export function sideToMove(fen) {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

export function evaluationFromUci(kind, value, side) {
  if (kind === 'mate') {
    const moves = Math.abs(value);
    if (!moves) return null;
    const winner = value > 0 ? side : side === 'w' ? 'b' : 'w';
    return { type: 'mate', winner, moves };
  }
  const whiteCp = side === 'w' ? value : -value;
  return { type: 'cp', whiteCp };
}

export function parseInfoLine(line) {
  if (!line.startsWith('info ') || !line.includes(' score ')) return null;
  if (/\b(lowerbound|upperbound)\b/.test(line)) return null;
  const score = line.match(/\sscore\s+(cp|mate)\s+([-+]?\d+)/);
  if (!score) return null;
  const depth = line.match(/\sdepth\s+(\d+)/);
  return {
    kind: score[1],
    value: Number(score[2]),
    depth: depth ? Number(depth[1]) : null,
  };
}

export function parseBestMove(line) {
  const match = line.match(/^bestmove\s+(\S+)/);
  if (!match) return null;
  return match[1] === '(none)' ? null : match[1];
}
