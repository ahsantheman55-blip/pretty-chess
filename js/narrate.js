import { Chess } from '../vendor/chess.js';
import { lexiconRemark } from './lexicon.js';

export const SWING_CENTIPAWNS = 150;
export const LEVEL_CENTIPAWNS = 40;
export const CLEAR_CENTIPAWNS = 150;
export const WINNING_CENTIPAWNS = 400;

const PIECE_WORDS = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export function describeAction(move, { omitSquare = false } = {}) {
  if (move.isKingsideCastle()) return 'castles kingside';
  if (move.isQueensideCastle()) return 'castles queenside';

  const piece = PIECE_WORDS[move.piece];
  const hint = originHint(move);
  const promotion = move.promotion ? `, promotes to ${PIECE_WORDS[move.promotion]}` : '';

  if (omitSquare) {
    if (move.isEnPassant()) return `pawn takes, en passant${promotion}`;
    if (move.isCapture()) return `${piece}${hint} takes${promotion}`;
    return `${piece}${hint} moves${promotion}`;
  }
  if (move.isEnPassant()) return `pawn takes ${move.to}, en passant`;
  if (move.isCapture()) return `${piece}${hint} takes ${move.to}${promotion}`;
  return `${piece}${hint} to ${move.to}${promotion}`;
}

export function describeMove(move, options = {}) {
  const moveNumber = Number(String(move.before).trim().split(/\s+/).pop());
  const side = move.color === 'w' ? 'White' : 'Black';
  let text = `Move ${moveNumber}, ${side}: ${describeAction(move, options)}`;
  if (move.san.includes('#')) text += ', checkmate';
  else if (move.san.includes('+')) text += ', check';
  return text;
}

export function describeUci(fen, uci) {
  if (!uci || uci === '(none)') return null;
  const chess = new Chess(fen);
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.length > 4 ? uci[4].toLowerCase() : undefined;
  try {
    const move = chess.move({ from, to, promotion });
    if (!move) return null;
    return describeAction(move);
  } catch {
    return null;
  }
}

export function positionWords(whiteCp, { now = false } = {}) {
  const abs = Math.abs(whiteCp);
  if (abs < LEVEL_CENTIPAWNS) {
    return now ? 'the position is now roughly level' : 'the position is roughly level';
  }
  const side = whiteCp > 0 ? 'White' : 'Black';
  const verb = now ? 'is now' : 'is';
  let degree = 'slightly better';
  if (abs >= WINNING_CENTIPAWNS) degree = 'winning';
  else if (abs >= CLEAR_CENTIPAWNS) degree = 'clearly better';
  return `${side} ${verb} ${degree}`;
}

export function assessmentSentence(evaluation) {
  if (!evaluation || evaluation.type === 'mate') {
    if (!evaluation || !evaluation.moves || !evaluation.winner) return '';
    const side = evaluation.winner === 'w' ? 'White' : 'Black';
    return `Stockfish sees mate in ${evaluation.moves} for ${side}.`;
  }
  const phrase = positionWords(evaluation.whiteCp);
  return `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}.`;
}

export function bigSwingSentence(whiteCp) {
  const phrase = positionWords(whiteCp, { now: true });
  const capped = `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}`;
  return `Big swing: ${capped}.`;
}

export function numberSentence(whiteCp) {
  const abs = Math.abs(Math.round(whiteCp));
  if (abs < LEVEL_CENTIPAWNS) {
    return `The evaluation is ${abs} centipawns, roughly level.`;
  }
  const side = whiteCp > 0 ? 'White' : 'Black';
  return `The evaluation is ${abs} centipawns for ${side}.`;
}

export function evaluationLines({
  before = null,
  after = null,
  mover,
  playedUci = '',
  bestUci = null,
  bestMoveText = null,
  sayNumber = false,
} = {}) {
  if (!after) return [];
  const lines = [];

  if (after.type === 'mate' && after.moves > 0 && after.winner) {
    const side = after.winner === 'w' ? 'White' : 'Black';
    lines.push(`Stockfish sees mate in ${after.moves} for ${side}.`);
  } else if (after.type === 'cp' && whiteScore(before) != null) {
    const delta = Math.abs(after.whiteCp - whiteScore(before));
    if (delta >= SWING_CENTIPAWNS) lines.push(bigSwingSentence(after.whiteCp));
  }

  if (before && bestUci && bestMoveText && playedUci && !sameUci(playedUci, bestUci)) {
    const from = whiteScore(before);
    const to = whiteScore(after);
    if (from != null && to != null) {
      const loss = mover === 'w' ? from - to : to - from;
      if (loss >= SWING_CENTIPAWNS) lines.push(`Stockfish preferred ${bestMoveText}.`);
    }
  }

  if (sayNumber && after.type === 'cp') lines.push(numberSentence(after.whiteCp));
  return lines;
}

export function joinSpeech(parts) {
  const clean = parts.map((part) => String(part || '').trim()).filter(Boolean);
  return clean
    .map((part, index) => {
      if (index === clean.length - 1) return part;
      return /[.!?]$/.test(part) ? part : `${part}.`;
    })
    .join(' ');
}

export function sameUci(left, right) {
  const normal = (uci) => String(uci || '').toLowerCase().replace(/[^a-h1-8nbrq]/g, '');
  const a = normal(left);
  const b = normal(right);
  return Boolean(a && b && a === b);
}

function whiteScore(evaluation) {
  if (!evaluation) return null;
  if (evaluation.type === 'cp') return evaluation.whiteCp;
  if (evaluation.type === 'mate' && evaluation.winner && evaluation.moves > 0) {
    const sign = evaluation.winner === 'w' ? 1 : -1;
    return sign * (100000 - evaluation.moves);
  }
  return null;
}

function originHint(move) {
  if (move.piece === 'p' || move.isKingsideCastle() || move.isQueensideCastle()) return '';
  const san = move.san.replace(/[+#]$/, '').replace(/=[QRBN]/, '').replace('x', '');
  const extra = san.slice(1, -2);
  if (!extra) return '';
  if (/^[a-h]$/.test(extra)) return ` from ${extra}`;
  if (/^[1-8]$/.test(extra)) return ` from rank ${extra}`;
  return ` from ${extra}`;
}

// Daniel's word hoard (see LEXICON.md). Returns '' unless wittyMode is on.
export function wordHoardRemark(moves, ply, { wittyMode = false, mode = 'serious', checkHit = null } = {}) {
  if (!wittyMode) return '';
  return lexiconRemark(moves, ply, { wittyMode, mode, checkHit });
}
