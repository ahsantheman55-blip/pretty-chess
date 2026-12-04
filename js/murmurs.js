// Quiet engine murmurs: soft, loose hints about what Stockfish seems to be
// considering, spoken only in gaps between Daniel's lines. Everything here is
// pure logic, so it can be tested without a browser. The app wires it to the
// engine and to speech.

import { Chess, SQUARES } from '../vendor/chess.js';

export const PIECE_WORDS = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export const MURMUR_DEFAULTS = { volume: 0.25, frequency: 4 };
export const MURMUR_VOLUME_RANGE = { min: 0, max: 1, step: 0.05 };
export const MURMUR_FREQUENCY_RANGE = { min: 1, max: 10, step: 1 };
// Murmurs never sit louder than this share of Daniel's own volume.
export const MURMUR_SHARE_OF_DANIEL = 0.6;
// A murmur waits this long after Daniel stops talking before it may start.
export const QUIET_AFTER_SPEECH_MS = 1200;
// After the engine finishes a search, its thoughts still count as fresh for this long.
export const FRESH_THOUGHT_MS = 20000;

const FREQUENCY_WORDS = {
  1: 'very rarely', 2: 'rarely', 3: 'now and then', 4: 'now and then', 5: 'sometimes',
  6: 'sometimes', 7: 'fairly often', 8: 'fairly often', 9: 'often', 10: 'often',
};

export function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

// Frequency 1 is about one murmur every 30 seconds, 10 is about one every 6 seconds.
export function murmurIntervalMs(frequency) {
  const value = Math.round(clampNumber(frequency, 1, 10, MURMUR_DEFAULTS.frequency));
  return Math.round(30000 - (value - 1) * (24000 / 9));
}

export function murmurFrequencySpeech(frequency) {
  const value = Math.round(clampNumber(frequency, 1, 10, MURMUR_DEFAULTS.frequency));
  const seconds = Math.round(murmurIntervalMs(value) / 1000);
  return `Engine murmur frequency, ${value} of 10, ${FREQUENCY_WORDS[value]}, about one every ${seconds} seconds`;
}

export function murmurVolumeSpeech(volume) {
  const value = clampNumber(volume, 0, 1, MURMUR_DEFAULTS.volume);
  const percent = Math.round(value * 100);
  if (percent === 0) return 'Engine murmur volume, 0 percent, silent';
  return `Engine murmur volume, ${percent} percent`;
}

// The loudness actually used: the murmur slider, kept below Daniel's own volume.
export function effectiveMurmurVolume(murmurVolume, danielVolume) {
  const murmur = clampNumber(murmurVolume, 0, 1, MURMUR_DEFAULTS.volume);
  const daniel = clampNumber(danielVolume, 0, 1, 1);
  return Math.round(Math.min(murmur, daniel * MURMUR_SHARE_OF_DANIEL) * 1000) / 1000;
}

const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

// Reads the parts of a Stockfish "info" line that say what it is looking at.
export function parseThinkingLine(line) {
  const text = String(line || '').trim();
  if (!text.startsWith('info ')) return null;
  if (/\bstring\b/.test(text)) return null;
  const depth = text.match(/\sdepth\s+(\d+)/);
  const curr = text.match(/\scurrmove\s+(\S+)/);
  const pvMatch = text.match(/\spv\s+(.+)$/);
  const pv = pvMatch ? pvMatch[1].trim().split(/\s+/).filter((move) => UCI_MOVE.test(move)) : [];
  const currMove = curr && UCI_MOVE.test(curr[1]) ? curr[1] : null;
  if (!pv.length && !currMove) return null;
  return { depth: depth ? Number(depth[1]) : null, pv, currMove };
}

function loadPosition(fen) {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

function pieceAt(chess, square) {
  const piece = chess.get(square);
  return piece ? { type: piece.type, color: piece.color, square } : null;
}

function sideWord(color) {
  return color === 'w' ? 'White' : 'Black';
}

function other(color) {
  return color === 'w' ? 'b' : 'w';
}

function namePiece(piece, { withSide = false } = {}) {
  const word = PIECE_WORDS[piece.type] || 'piece';
  return withSide ? `${sideWord(piece.color)}'s ${word}` : `the ${word}`;
}

// What a UCI move does in a position: the moving piece and anything it captures.
export function moveFacts(fen, uci) {
  const chess = loadPosition(fen);
  if (!chess || !UCI_MOVE.test(String(uci || ''))) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const mover = pieceAt(chess, from);
  if (!mover) return null;
  let captured = pieceAt(chess, to);
  const flags = (() => {
    try {
      const copy = new Chess(fen);
      const move = copy.move({ from, to, promotion: uci[4] || undefined });
      return move || null;
    } catch {
      return null;
    }
  })();
  if (flags?.isEnPassant?.()) {
    captured = { type: 'p', color: other(mover.color), square: `${to[0]}${from[1]}` };
  }
  if (captured && captured.color === mover.color) captured = null;
  return {
    from,
    to,
    mover,
    captured,
    castle: Boolean(flags && (flags.isKingsideCastle?.() || flags.isQueensideCastle?.())),
  };
}

const GUESS_LABELS = ['just a guess', 'only a guess', 'a loose guess'];
const HEDGES = ['Perhaps', 'Maybe', 'Possibly'];

function pick(list, seed) {
  return list[Math.abs(Math.floor(seed)) % list.length];
}

function sentence(hedge, body, label) {
  return `${hedge} ${body}, ${label}.`;
}

// Murmurs from the engine's own output: the line it likes best (pv) and the
// move it is trying right now (currmove).
export function engineMurmurs(fen, thinking, seed = 0) {
  const out = [];
  if (!thinking) return out;
  const hedge = pick(HEDGES, seed);
  const label = pick(GUESS_LABELS, seed + 1);
  const first = thinking.pv?.[0] ? moveFacts(fen, thinking.pv[0]) : null;
  if (first) {
    if (first.captured) {
      out.push(sentence(hedge, `eyeing ${namePiece(first.captured)} on ${first.captured.square}`, label));
    } else if (first.castle) {
      out.push(sentence(hedge, 'thinking about castling', label));
    } else {
      out.push(sentence(hedge, `thinking about ${namePiece(first.mover)} from ${first.from} to ${first.to}`, label));
    }
    // The reply in the line: what the other side might do next.
    const reply = thinking.pv?.[1] ? replyFacts(fen, thinking.pv[0], thinking.pv[1]) : null;
    if (reply?.captured) {
      out.push(sentence(pick(HEDGES, seed + 2), `wondering about ${namePiece(reply.captured)} on ${reply.captured.square}`, pick(GUESS_LABELS, seed + 2)));
    }
  }
  if (thinking.currMove && thinking.currMove !== thinking.pv?.[0]) {
    const trying = moveFacts(fen, thinking.currMove);
    if (trying && !trying.castle) {
      out.push(sentence(pick(HEDGES, seed + 1), `trying ${namePiece(trying.mover)} from ${trying.from} to ${trying.to}`, pick(GUESS_LABELS, seed)));
    }
  }
  return out;
}

function replyFacts(fen, firstUci, replyUci) {
  const chess = loadPosition(fen);
  if (!chess) return null;
  try {
    chess.move({ from: firstUci.slice(0, 2), to: firstUci.slice(2, 4), promotion: firstUci[4] || undefined });
  } catch {
    return null;
  }
  return moveFacts(chess.fen(), replyUci);
}

// Loose guesses from the position alone, when the engine output names nothing.
export function positionMurmurs(fen, seed = 0) {
  const chess = loadPosition(fen);
  if (!chess) return [];
  const side = chess.turn();
  const hanging = [];
  const attacked = [];
  const targets = [];
  for (const square of SQUARES) {
    const piece = pieceAt(chess, square);
    if (!piece || piece.type === 'k') continue;
    const enemyAttackers = chess.attackers(square, other(piece.color)).length;
    const defenders = chess.attackers(square, piece.color).length;
    if (piece.color !== side) {
      // An enemy piece the side to move could win or press.
      if (enemyAttackers > 0 && (defenders === 0 || enemyAttackers > defenders)) {
        targets.push({ piece, loose: defenders === 0 });
      }
      continue;
    }
    if (enemyAttackers === 0) continue;
    if (defenders === 0) hanging.push(piece);
    else attacked.push(piece);
  }
  const byValue = (a, b) => PIECE_VALUE[b.piece.type] - PIECE_VALUE[a.piece.type];
  hanging.sort((a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type]);
  attacked.sort((a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type]);
  targets.sort(byValue);

  const out = [];
  const label = pick(GUESS_LABELS, seed);
  if (targets.length) {
    const { piece, loose } = targets[0];
    out.push(sentence(pick(HEDGES, seed), `eyeing ${namePiece(piece)} on ${piece.square}${loose ? ', which seems undefended' : ''}`, label));
  }
  if (hanging.length) {
    const piece = hanging[0];
    out.push(sentence(pick(HEDGES, seed + 1), `worrying about ${namePiece(piece)} on ${piece.square}, which looks loose`, pick(GUESS_LABELS, seed + 1)));
  } else if (attacked.length) {
    const piece = attacked[0];
    out.push(sentence(pick(HEDGES, seed + 1), `checking ${namePiece(piece)} on ${piece.square}, which is under attack`, pick(GUESS_LABELS, seed + 2)));
  }
  // Likely candidate moves: captures and checks available to the side to move.
  const candidates = candidateMoves(chess);
  if (candidates.length) {
    const move = candidates[Math.abs(Math.floor(seed)) % Math.min(2, candidates.length)];
    out.push(sentence(pick(HEDGES, seed + 2), `considering ${PIECE_WORDS[move.piece]} from ${move.from} to ${move.to}`, pick(GUESS_LABELS, seed)));
  }
  return out;
}

function candidateMoves(chess) {
  let moves = [];
  try {
    moves = chess.moves({ verbose: true });
  } catch {
    return [];
  }
  const score = (move) => (move.captured ? 2 + PIECE_VALUE[move.captured] : 0) + (move.san.includes('+') ? 2 : 0);
  return moves.filter((move) => score(move) > 0).sort((a, b) => score(b) - score(a));
}

// All murmurs worth saying for a position, engine thoughts first.
export function murmurChoices({ fen, thinking = null, seed = 0 }) {
  const fromEngine = engineMurmurs(fen, thinking, seed);
  if (fromEngine.length) return fromEngine;
  return positionMurmurs(fen, seed);
}

// Picks one murmur that is not the one just said.
export function chooseMurmur(choices, lastText = '') {
  if (!choices?.length) return '';
  return choices.find((text) => text !== lastText) || '';
}

// Decides whether a murmur may be spoken now. Every reason to stay quiet is listed.
export function murmurGate({
  enabled = true,
  volume = MURMUR_DEFAULTS.volume,
  danielOn = true,
  playing = false,
  engineThinking = false,
  thoughtAgeMs = Infinity,
  speaking = false,
  msSinceSpeech = Infinity,
  msSinceMurmur = Infinity,
  intervalMs = murmurIntervalMs(MURMUR_DEFAULTS.frequency),
} = {}) {
  if (!enabled || volume <= 0) return false;
  if (!danielOn) return false;
  if (!playing) return false;
  if (!engineThinking && !(thoughtAgeMs <= FRESH_THOUGHT_MS)) return false;
  if (speaking) return false;
  if (msSinceSpeech < QUIET_AFTER_SPEECH_MS) return false;
  if (msSinceMurmur < intervalMs) return false;
  return true;
}
