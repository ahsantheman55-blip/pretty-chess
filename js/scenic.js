import { Chess, SQUARES } from '../vendor/chess.js';
import { joinSpeech } from './narrate.js';
import { scenicPhrases } from './scenic-phrases.js';

export const SCENIC_COOLDOWN = 10;

const PIECE_WORDS = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const RULES = {
  'direction-heads': (ctx) => ctx.forward && !ctx.castle && ctx.distance >= 1,
  'direction-intentions': (ctx) => ctx.intentWing,
  'direction-drifts': (ctx) => ctx.sameRank && !ctx.capture && !ctx.check && ctx.distance >= 2 && !ctx.castle,
  'direction-edges': (ctx) => ctx.pawn && ctx.forward && ctx.sameFile && !ctx.capture && ctx.distance === 1,
  'direction-retreats': (ctx) => ctx.retreat && !ctx.castle,
  'direction-long': (ctx) => ctx.distance >= 4,
  'activity-content': (ctx) => ctx.idle,
  'activity-stirring': (ctx) => ctx.firstMove && ctx.ply >= 8,
  'activity-wakes': (ctx) => ctx.wakingWing,
  'activity-busy': (ctx) => ctx.moveCount >= 3,
  'activity-work': (ctx) => ctx.moveCount >= 3 && ctx.busiest,
  'activity-joins': (ctx) => ctx.firstMove && ctx.ply >= 10,
  'pressure-threatening': (ctx) => ctx.hasAttack && ctx.moverTarget,
  'pressure-builds': (ctx) => ctx.hasAttack && ctx.buildingWing,
  'pressure-looking': (ctx) => ctx.hasAttack && ctx.moverTarget,
  'pressure-brewing': (ctx) => ctx.hasAttack && ctx.brewingSquare,
  'pressure-screw': (ctx) => ctx.hasAttack && (ctx.check || ctx.capture),
  'pressure-moved': (ctx) => ctx.hasAttack && ctx.shiftedWing,
  'quiet-hinting': (ctx) => ctx.quiet && ctx.intentWing && !ctx.hasAttack,
  'quiet-modest': (ctx) => ctx.quiet && ctx.distance <= 2,
  'quiet-placed': (ctx) => ctx.quiet && (ctx.forward || ctx.towardCentre),
  'quiet-small': (ctx) => ctx.quiet && ctx.distance === 1,
  'quiet-tidying': (ctx) => ctx.quiet && ctx.ply >= 8,
  'quiet-settling': (ctx) => ctx.quiet && ctx.ply >= 6,
  'humour-wing': (ctx) => ctx.hasAttack && ctx.vigilantWing,
  'humour-wondering': (ctx) => ctx.idle,
  'humour-guarding': (ctx) => ctx.guardCount >= 3,
  'humour-rook': (ctx) => ctx.cornerRook,
  'humour-king': (ctx) => ctx.kingSafe,
  'humour-shift': (ctx) => ctx.moveCount >= 3,
};

export function fillScenic(template, facts) {
  const text = template.replace(/\{(piece|side|square|wing)\}/g, (match, key) => {
    const value = facts[key];
    return value ? String(value) : match;
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function withScenicNarration(parts, phraseText) {
  if (!phraseText) return joinSpeech(parts);
  const next = [];
  let placed = false;
  for (const part of parts) {
    next.push(part);
    if (!placed && /Move \d+,/.test(part)) {
      next.push(phraseText);
      placed = true;
    }
  }
  if (!placed) next.push(phraseText);
  return joinSpeech(next);
}

export function narrateWithScenic(parts, { enabled, voiceOn, gameId, moves, ply }) {
  if (!enabled || !voiceOn) return joinSpeech(parts);
  const chosen = scenicChoice({ gameId, moves, ply });
  return withScenicNarration(parts, chosen ? chosen.text : '');
}

export function scenicCandidates(moves, ply) {
  const ctx = contextAt(moves, ply);
  if (!ctx) return [];
  return phrasesFor(ctx);
}

export function scenicChoice({ gameId, moves, ply }) {
  const spoken = new Map();
  let chosen = null;
  const last = Math.min(ply, moves.length - 1);
  for (let index = 0; index <= last; index += 1) {
    const ctx = contextAt(moves, index);
    const pool = ctx ? availablePhrases(phrasesFor(ctx), spoken, index) : [];
    const pick = pickPhrase(pool, gameId, index);
    if (index === last) chosen = pick;
    if (pick) spoken.set(pick.id, index);
  }
  return chosen;
}

export function sideAttacksEnemy(moves, ply) {
  const ctx = contextAt(moves, ply);
  return Boolean(ctx && ctx.hasAttack);
}

function phrasesFor(ctx) {
  const found = [];
  for (const [category, phrases] of Object.entries(scenicPhrases)) {
    for (const phrase of phrases) {
      const rule = RULES[phrase.id];
      if (!rule || !rule(ctx)) continue;
      const facts = { ...ctx.facts, ...factOverrides(phrase.id, ctx) };
      found.push({
        id: phrase.id,
        category,
        text: fillScenic(phrase.text, facts),
      });
    }
  }
  return found;
}

function factOverrides(id, ctx) {
  if (id === 'activity-content' || id === 'humour-wondering') {
    return { piece: ctx.idle.piece, square: ctx.idle.square };
  }
  if (id === 'activity-wakes') return { wing: ctx.wakingWing };
  if (id === 'direction-intentions' || id === 'quiet-hinting') return { wing: ctx.intentWing };
  if (id === 'pressure-threatening' || id === 'pressure-looking') return { square: ctx.moverTarget };
  if (id === 'pressure-builds') return { wing: ctx.buildingWing };
  if (id === 'pressure-brewing') return { square: ctx.brewingSquare };
  if (id === 'pressure-moved' || id === 'humour-wing') return { wing: ctx.shiftedWing || ctx.vigilantWing };
  return {};
}

function availablePhrases(phrases, spoken, ply) {
  return phrases.filter((phrase) => {
    if (!spoken.has(phrase.id)) return true;
    return ply - spoken.get(phrase.id) >= SCENIC_COOLDOWN;
  });
}

function pickPhrase(phrases, gameId, ply) {
  if (!phrases.length) return null;
  const seed = scenicSeed(`${gameId}:${ply}`);
  const strong = phrases.filter((phrase) => phrase.category !== 'direction' && phrase.category !== 'quiet');
  let pool = [];
  if (strong.length && seed % 2 === 0) pool = strong;
  else if (!strong.length && seed % 4 === 0) pool = phrases;
  if (!pool.length) return null;
  return pool[seed % pool.length];
}

function scenicSeed(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function contextAt(moves, ply) {
  const move = moves[ply];
  if (!move) return null;
  const chess = new Chess(move.before);
  const beforeAttacks = attackedSquares(chess, move.color);
  chess.move(move.san);
  const afterAttacks = attackedSquares(chess, move.color);
  const moverTargets = enemySquaresAttackedFrom(chess, move.to, move.color);
  const beforeCounts = wingCounts(beforeAttacks);
  const afterCounts = wingCounts(afterAttacks);
  const idle = idlePiece(moves, ply);
  const intentWing = intent(move);
  const buildingWing = increasedWing(beforeCounts, afterCounts);
  const shiftedWing = shifted(beforeCounts, afterCounts);
  const wakingWing = waking(moves, ply, move);
  return {
    ply,
    forward: isForward(move),
    retreat: isRetreat(move),
    castle: move.isKingsideCastle() || move.isQueensideCastle(),
    capture: move.isCapture(),
    check: move.san.includes('+') || move.san.includes('#'),
    distance: chebyshev(move.from, move.to),
    sameRank: move.from[1] === move.to[1],
    sameFile: move.from[0] === move.to[0],
    pawn: move.piece === 'p',
    quiet: !move.isCapture() && !move.san.includes('+') && !move.san.includes('#') && !move.isKingsideCastle() && !move.isQueensideCastle(),
    towardCentre: towardCentre(move),
    firstMove: pieceMoves(moves, ply, ply + 1) === 1,
    moveCount: pieceMoves(moves, ply, 8),
    busiest: isBusiest(moves, ply),
    hasAttack: afterAttacks.length > 0,
    moverTarget: moverTargets[0] || '',
    brewingSquare: brewing(chess, move.color),
    buildingWing,
    shiftedWing,
    intentWing,
    wakingWing,
    idle,
    vigilantWing: vigilant(chess, move.color, shiftedWing, idle),
    guardCount: piecesTouchedBy(chess, move.to, move.color),
    cornerRook: cornerRook(moves, ply),
    kingSafe: kingWatching(chess, move.color),
    facts: {
      piece: PIECE_WORDS[move.piece],
      side: move.color === 'w' ? 'White' : 'Black',
      square: move.to,
      wing: wingOf(move.to),
    },
  };
}

function attackedSquares(chess, color) {
  const squares = [];
  for (const square of SQUARES) {
    const piece = chess.get(square);
    if (!piece || piece.color === color) continue;
    if (chess.isAttacked(square, color)) squares.push(square);
  }
  return squares;
}

function enemySquaresAttackedFrom(chess, from, color) {
  const squares = [];
  for (const square of SQUARES) {
    const piece = chess.get(square);
    if (!piece || piece.color === color) continue;
    if (chess.attackers(square, color).includes(from)) squares.push(square);
  }
  return squares;
}

function brewing(chess, color) {
  for (const square of SQUARES) {
    const piece = chess.get(square);
    if (!piece || piece.color === color) continue;
    if (chess.attackers(square, color).length >= 2) return square;
  }
  return '';
}

function piecesTouchedBy(chess, from, color) {
  let count = 0;
  for (const square of SQUARES) {
    if (square === from) continue;
    const piece = chess.get(square);
    if (!piece) continue;
    if (chess.attackers(square, color).includes(from)) count += 1;
  }
  return count;
}

function wingCounts(squares) {
  return {
    queenside: squares.filter((square) => wingOf(square) === 'queenside').length,
    kingside: squares.filter((square) => wingOf(square) === 'kingside').length,
  };
}

function increasedWing(before, after) {
  const queenside = after.queenside - before.queenside;
  const kingside = after.kingside - before.kingside;
  if (queenside <= 0 && kingside <= 0) return '';
  if (queenside === kingside) return 'queenside';
  return queenside > kingside ? 'queenside' : 'kingside';
}

function shifted(before, after) {
  const wings = ['queenside', 'kingside'];
  for (const wing of wings) {
    const other = wing === 'queenside' ? 'kingside' : 'queenside';
    if (after[wing] > before[wing] && after[wing] > after[other] && before[other] >= before[wing]) {
      return wing;
    }
  }
  return '';
}

function waking(moves, ply, move) {
  if (ply < 6) return '';
  const wing = wingOf(move.to);
  let recent = 0;
  for (let index = Math.max(0, ply - 8); index < ply; index += 1) {
    if (wingOf(moves[index].to) === wing) recent += 1;
  }
  return recent <= 1 ? wing : '';
}

function idlePiece(moves, ply) {
  if (ply < 8) return null;
  const start = ply - 8;
  const chess = new Chess(moves[start].before);
  const then = new Map();
  for (const square of SQUARES) {
    const piece = chess.get(square);
    if (piece) then.set(square, `${piece.color}${piece.type}`);
  }
  for (let index = start; index <= ply; index += 1) chess.move(moves[index].san);
  const touched = new Set();
  for (let index = start; index <= ply; index += 1) {
    touched.add(moves[index].from);
    touched.add(moves[index].to);
  }
  for (const square of SQUARES) {
    if (touched.has(square)) continue;
    const piece = chess.get(square);
    if (!piece) continue;
    if (then.get(square) !== `${piece.color}${piece.type}`) continue;
    return { piece: PIECE_WORDS[piece.type], square };
  }
  return null;
}

function cornerRook(moves, ply) {
  if (ply < 8) return false;
  const chess = new Chess(moves[ply].after);
  for (const square of ['a1', 'h1', 'a8', 'h8']) {
    const piece = chess.get(square);
    if (!piece || piece.type !== 'r') continue;
    const touched = moves.slice(0, ply + 1).some((move) => move.from === square || move.to === square);
    if (!touched) return true;
  }
  return false;
}

function kingWatching(chess, color) {
  const home = color === 'w' ? 'e1' : 'e8';
  const king = chess.get(home);
  if (!king || king.type !== 'k' || king.color !== color) return false;
  return !chess.isCheck();
}

function vigilant(chess, color, wing, idle) {
  if (!wing || !idle) return '';
  for (const square of SQUARES) {
    if (wingOf(square) !== wing) continue;
    const piece = chess.get(square);
    if (!piece || piece.color !== color || piece.type !== 'n') continue;
    if (enemySquaresAttackedFrom(chess, square, color).length > 0) return wing;
  }
  return '';
}

function pieceMoves(moves, ply, lookback) {
  const move = moves[ply];
  let square = move.from;
  let count = 1;
  const floor = Math.max(0, ply - lookback);
  for (let index = ply - 1; index >= floor; index -= 1) {
    const earlier = moves[index];
    if (earlier.to === square && earlier.piece === move.piece && earlier.color === move.color) {
      count += 1;
      square = earlier.from;
    }
  }
  return count;
}

function isBusiest(moves, ply) {
  const counts = new Map();
  for (let index = 0; index <= ply; index += 1) {
    const move = moves[index];
    const key = `${move.color}${move.piece}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const mine = moves[ply];
  const mineCount = counts.get(`${mine.color}${mine.piece}`) || 0;
  let highest = 0;
  for (const count of counts.values()) highest = Math.max(highest, count);
  return mineCount === highest && mineCount >= 3;
}

function isForward(move) {
  const delta = rankOf(move.to) - rankOf(move.from);
  return move.color === 'w' ? delta > 0 : delta < 0;
}

function isRetreat(move) {
  const delta = rankOf(move.to) - rankOf(move.from);
  return move.color === 'w' ? delta < 0 : delta > 0;
}

function towardCentre(move) {
  const from = Math.abs(fileOf(move.from) - 3.5);
  const to = Math.abs(fileOf(move.to) - 3.5);
  return to < from;
}

function intent(move) {
  if (move.isKingsideCastle()) return 'kingside';
  if (move.isQueensideCastle()) return 'queenside';
  if (fileOf(move.to) > fileOf(move.from)) return 'kingside';
  if (fileOf(move.to) < fileOf(move.from)) return 'queenside';
  return '';
}

function wingOf(square) {
  return fileOf(square) < 4 ? 'queenside' : 'kingside';
}

function fileOf(square) {
  return square.charCodeAt(0) - 97;
}

function rankOf(square) {
  return Number(square[1]);
}

function chebyshev(from, to) {
  return Math.max(Math.abs(fileOf(from) - fileOf(to)), Math.abs(rankOf(from) - rankOf(to)));
}
