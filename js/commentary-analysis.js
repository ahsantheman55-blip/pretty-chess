// Grounded chess knowledge and analysis engine for Chess Commentary Bot.
// Pure ES module built on vendor/chess.js with no DOM dependencies.
// Covers all five knowledge areas from the framework:
//   1. Core chess principles (material, piece activity, king safety, pawn structure, space, tempo)
//   2. Tactical pattern recognition (forks, pins, skewers, discovered attacks, back-rank threats, sacrifices)
//   3. Strategic concepts (weak squares, outposts, open files, minority attacks, prophylaxis)
//   4. Endgame fundamentals (opposition, triangulation, key squares, rook and pawn endings)
//   5. Opening principles (development, castling, centre control, avoiding early queen sorties)

import { Chess } from '../vendor/chess.js';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];

export const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const PIECE_NAMES = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const CENTRE_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);
const EXTENDED_CENTRE = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'd4', 'e4', 'f4', 'c5', 'd5', 'e5', 'f5', 'c6', 'd6', 'e6', 'f6']);

export function colourWord(color) {
  return color === 'w' ? 'White' : 'Black';
}

export function opponentOf(color) {
  return color === 'w' ? 'b' : 'w';
}

export function pieceWord(type) {
  return PIECE_NAMES[type] || 'piece';
}

export function isLightSquare(square) {
  const f = FILES.indexOf(square[0]);
  const r = Number(square[1]);
  return (f + r) % 2 === 0;
}

export function squareCoords(square) {
  return { file: FILES.indexOf(square[0]), rank: Number(square[1]) - 1 };
}

export function coordsToSquare(file, rank) {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return FILES[file] + String(rank + 1);
}

export function cleanSpoken(text) {
  return String(text || '')
    .replace(/[\u2014\u2013]/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .trim();
}

export function speakMove(move) {
  if (!move) return 'an unknown move';
  const san = typeof move === 'string' ? move : (move.san || '');
  if (san === 'O-O' || san === 'O-O+' || san === 'O-O#') {
    const suffix = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : '';
    return 'castles kingside' + suffix;
  }
  if (san === 'O-O-O' || san === 'O-O-O+' || san === 'O-O-O#') {
    const suffix = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : '';
    return 'castles queenside' + suffix;
  }

  if (typeof move === 'object' && move.piece && move.to) {
    const name = pieceWord(move.piece);
    const capture = move.captured ? ' takes ' : ' to ';
    const promo = move.promotion ? ', promoting to ' + pieceWord(move.promotion) : '';
    const check = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : '';
    if (move.piece === 'p' && move.captured) {
      return move.from[0] + ' pawn takes ' + move.to + promo + check;
    }
    return name + capture + move.to + promo + check;
  }

  const clean = san.replace(/[+#!?]+$/g, '');
  const suffix = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : '';
  const match = clean.match(/^([NBRQK])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([NBRQ]))?$/);
  if (!match) return san;
  const [, p, df, dr, cap, dest, promo] = match;
  const name = p ? pieceWord(p.toLowerCase()) : 'pawn';
  const disambig = (df || '') + (dr || '');
  const lead = p ? (disambig ? name + ' from ' + disambig : name) : (cap && df ? df + ' pawn' : 'pawn');
  const verb = cap ? ' takes ' : ' to ';
  const promoText = promo ? ', promoting to ' + pieceWord(promo.toLowerCase()) : '';
  return lead + verb + dest + promoText + suffix;
}

export function listPieces(chess, color = null) {
  const out = [];
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (!cell) continue;
      if (color && cell.color !== color) continue;
      out.push({ square: cell.square, type: cell.type, color: cell.color });
    }
  }
  return out;
}

export function findKing(chess, color) {
  const pieces = listPieces(chess, color);
  return pieces.find((p) => p.type === 'k')?.square || null;
}

const SLIDE_DIRS = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]],
};

const KNIGHT_OFFSETS = [
  [1, 2], [2, 1], [2, -1], [1, -2],
  [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];

const KING_OFFSETS = [
  [1, 1], [1, 0], [1, -1], [0, 1],
  [0, -1], [-1, 1], [-1, 0], [-1, -1],
];

// Return direct attackers of a square by a given color (ignores pins for raw attack geometry).
export function directAttackers(chess, targetSquare, byColor) {
  const { file: tf, rank: tr } = squareCoords(targetSquare);
  const attackers = [];

  // Pawn attacks
  const pawnRank = byColor === 'w' ? tr - 1 : tr + 1;
  for (const df of [-1, 1]) {
    const sq = coordsToSquare(tf + df, pawnRank);
    if (!sq) continue;
    const p = chess.get(sq);
    if (p && p.color === byColor && p.type === 'p') {
      attackers.push({ square: sq, type: 'p', color: byColor });
    }
  }

  // Knight attacks
  for (const [df, dr] of KNIGHT_OFFSETS) {
    const sq = coordsToSquare(tf + df, tr + dr);
    if (!sq) continue;
    const p = chess.get(sq);
    if (p && p.color === byColor && p.type === 'n') {
      attackers.push({ square: sq, type: 'n', color: byColor });
    }
  }

  // King attacks
  for (const [df, dr] of KING_OFFSETS) {
    const sq = coordsToSquare(tf + df, tr + dr);
    if (!sq) continue;
    const p = chess.get(sq);
    if (p && p.color === byColor && p.type === 'k') {
      attackers.push({ square: sq, type: 'k', color: byColor });
    }
  }

  // Sliding attacks (bishop, rook, queen)
  const orthoDirs = SLIDE_DIRS.r;
  const diagDirs = SLIDE_DIRS.b;

  for (const [df, dr] of orthoDirs) {
    let f = tf + df;
    let r = tr + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const sq = coordsToSquare(f, r);
      const p = chess.get(sq);
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) {
          attackers.push({ square: sq, type: p.type, color: byColor });
        }
        break;
      }
      f += df;
      r += dr;
    }
  }

  for (const [df, dr] of diagDirs) {
    let f = tf + df;
    let r = tr + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const sq = coordsToSquare(f, r);
      const p = chess.get(sq);
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) {
          attackers.push({ square: sq, type: p.type, color: byColor });
        }
        break;
      }
      f += df;
      r += dr;
    }
  }

  return attackers;
}

// Detect x-ray attackers behind a first blocker along sliding lines.
export function xrayAttackers(chess, targetSquare, byColor) {
  const { file: tf, rank: tr } = squareCoords(targetSquare);
  const xrays = [];
  const checkLine = (dirs, types) => {
    for (const [df, dr] of dirs) {
      let f = tf + df;
      let r = tr + dr;
      let firstBlocker = null;
      while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
        const sq = coordsToSquare(f, r);
        const p = chess.get(sq);
        if (p) {
          if (!firstBlocker) {
            firstBlocker = { square: sq, type: p.type, color: p.color };
          } else {
            if (p.color === byColor && types.includes(p.type)) {
              xrays.push({ attacker: { square: sq, type: p.type, color: byColor }, through: firstBlocker });
            }
            break;
          }
        }
        f += df;
        r += dr;
      }
    }
  };
  checkLine(SLIDE_DIRS.r, ['r', 'q']);
  checkLine(SLIDE_DIRS.b, ['b', 'q']);
  return xrays;
}

// Detect absolute and relative pins on a given color's pieces.
export function findPinsAndSkewers(chess, victimColor) {
  const attackerColor = opponentOf(victimColor);
  const pins = [];
  const skewers = [];
  const sliders = listPieces(chess, attackerColor).filter((p) => p.type === 'b' || p.type === 'r' || p.type === 'q');

  for (const slider of sliders) {
    const dirs = SLIDE_DIRS[slider.type];
    const { file: sf, rank: sr } = squareCoords(slider.square);
    for (const [df, dr] of dirs) {
      let f = sf + df;
      let r = sr + dr;
      let first = null;
      let second = null;
      while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
        const sq = coordsToSquare(f, r);
        const p = chess.get(sq);
        if (p) {
          if (!first) {
            first = { square: sq, type: p.type, color: p.color };
          } else {
            second = { square: sq, type: p.type, color: p.color };
            break;
          }
        }
        f += df;
        r += dr;
      }
      if (first && second && first.color === victimColor && second.color === victimColor) {
        const v1 = first.type === 'k' ? 100 : PIECE_VALUES[first.type];
        const v2 = second.type === 'k' ? 100 : PIECE_VALUES[second.type];
        if (v2 > v1 && v2 >= 5) {
          pins.push({
            by: slider,
            pinned: first,
            behind: second,
            absolute: second.type === 'k',
          });
        } else if (v1 > v2 && v1 >= 5 && v2 >= 3) {
          skewers.push({
            by: slider,
            front: first,
            behind: second,
          });
        }
      }
    }
  }
  return { pins, skewers };
}

// Return all squares a specific piece currently attacks (raw geometry).
export function pieceAttacks(chess, square) {
  const piece = chess.get(square);
  if (!piece) return [];
  const { file: sf, rank: sr } = squareCoords(square);
  const targets = [];

  if (piece.type === 'p') {
    const nr = piece.color === 'w' ? sr + 1 : sr - 1;
    for (const df of [-1, 1]) {
      const sq = coordsToSquare(sf + df, nr);
      if (sq) targets.push(sq);
    }
  } else if (piece.type === 'n') {
    for (const [df, dr] of KNIGHT_OFFSETS) {
      const sq = coordsToSquare(sf + df, sr + dr);
      if (sq) targets.push(sq);
    }
  } else if (piece.type === 'k') {
    for (const [df, dr] of KING_OFFSETS) {
      const sq = coordsToSquare(sf + df, sr + dr);
      if (sq) targets.push(sq);
    }
  } else {
    for (const [df, dr] of SLIDE_DIRS[piece.type]) {
      let f = sf + df;
      let r = sr + dr;
      while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
        const sq = coordsToSquare(f, r);
        targets.push(sq);
        if (chess.get(sq)) break;
        f += df;
        r += dr;
      }
    }
  }
  return targets;
}

// Legal moves for either side (creates a temporary FEN turn flip if needed).
export function legalMovesForColor(chess, color) {
  if (chess.turn() === color) {
    return chess.moves({ verbose: true });
  }
  const parts = chess.fen().split(' ');
  parts[1] = color;
  parts[3] = '-';
  try {
    const clone = new Chess(parts.join(' '));
    return clone.moves({ verbose: true });
  } catch {
    return [];
  }
}

export function legalMovesFromSquare(chess, square) {
  const piece = chess.get(square);
  if (!piece) return [];
  if (chess.turn() === piece.color) {
    return chess.moves({ square, verbose: true });
  }
  const parts = chess.fen().split(' ');
  parts[1] = piece.color;
  parts[3] = '-';
  try {
    const clone = new Chess(parts.join(' '));
    return clone.moves({ square, verbose: true });
  } catch {
    return [];
  }
}

// ---- 1. Core Chess Principles ----
export function analyseCorePrinciples(chess) {
  const whitePieces = listPieces(chess, 'w');
  const blackPieces = listPieces(chess, 'b');

  const mat = (list) => list.reduce((sum, p) => sum + PIECE_VALUES[p.type], 0);
  const whiteMaterial = mat(whitePieces);
  const blackMaterial = mat(blackPieces);
  const materialDiff = whiteMaterial - blackMaterial;

  const whiteMoves = legalMovesForColor(chess, 'w');
  const blackMoves = legalMovesForColor(chess, 'b');
  const activityDiff = whiteMoves.length - blackMoves.length;

  // Space: count pawns and pieces in enemy half or extended centre
  const spaceScore = (list, color) => {
    let score = 0;
    for (const p of list) {
      const rank = Number(p.square[1]);
      if (color === 'w' && rank >= 4) score += p.type === 'p' ? 2 : 1;
      if (color === 'b' && rank <= 5) score += p.type === 'p' ? 2 : 1;
      if (CENTRE_SQUARES.has(p.square)) score += 2;
    }
    return score;
  };
  const whiteSpace = spaceScore(whitePieces, 'w');
  const blackSpace = spaceScore(blackPieces, 'b');

  // King safety for each side
  const kingSafety = {
    w: assessKingSafety(chess, 'w'),
    b: assessKingSafety(chess, 'b'),
  };

  // Pawn structure
  const pawnStructure = analysePawnStructure(chess);

  // Tempo / initiative
  const turn = chess.turn();
  const inCheck = chess.inCheck();

  return {
    material: { white: whiteMaterial, black: blackMaterial, diff: materialDiff },
    activity: { white: whiteMoves.length, black: blackMoves.length, diff: activityDiff },
    space: { white: whiteSpace, black: blackSpace, diff: whiteSpace - blackSpace },
    kingSafety,
    pawnStructure,
    tempo: { turn, inCheck },
  };
}

export function assessKingSafety(chess, color) {
  const kingSq = findKing(chess, color);
  if (!kingSq) return { square: null, status: 'unknown', shieldPawns: 0, attackersNearKing: 0, openFilesNearKing: 0, backRankWeak: false };

  const enemy = opponentOf(color);
  const { file: kf, rank: kr } = squareCoords(kingSq);
  const forward = color === 'w' ? 1 : -1;

  // Pawn shield
  let shieldPawns = 0;
  for (const df of [-1, 0, 1]) {
    for (const step of [1, 2]) {
      const sq = coordsToSquare(kf + df, kr + forward * step);
      if (!sq) continue;
      const p = chess.get(sq);
      if (p && p.color === color && p.type === 'p') {
        shieldPawns++;
        break;
      }
    }
  }

  // Open files near king
  let openFilesNearKing = 0;
  const ownPawns = listPieces(chess, color).filter((p) => p.type === 'p');
  for (const df of [-1, 0, 1]) {
    const f = kf + df;
    if (f < 0 || f > 7) continue;
    const fileChar = FILES[f];
    if (!ownPawns.some((p) => p.square[0] === fileChar)) {
      openFilesNearKing++;
    }
  }

  // Enemy attackers on king zone
  let attackersNearKing = 0;
  const zone = [kingSq];
  for (const [df, dr] of KING_OFFSETS) {
    const sq = coordsToSquare(kf + df, kr + dr);
    if (sq) zone.push(sq);
  }
  const uniqueAttackers = new Set();
  for (const zsq of zone) {
    for (const a of directAttackers(chess, zsq, enemy)) {
      uniqueAttackers.add(a.square);
    }
  }
  attackersNearKing = uniqueAttackers.size;

  // Back-rank vulnerability
  const backRankIndex = color === 'w' ? 0 : 7;
  let backRankWeak = false;
  if (kr === backRankIndex) {
    let escapeSquares = 0;
    for (const df of [-1, 0, 1]) {
      const sq = coordsToSquare(kf + df, kr + forward);
      if (!sq) continue;
      const p = chess.get(sq);
      if (!p || p.color !== color) escapeSquares++;
    }
    const enemyHeavy = listPieces(chess, enemy).some((p) => p.type === 'r' || p.type === 'q');
    backRankWeak = escapeSquares === 0 && enemyHeavy;
  }

  const inCentre = (color === 'w' && kr === 0 && kf >= 3 && kf <= 4) || (color === 'b' && kr === 7 && kf >= 3 && kf <= 4);
  const queensOnBoard = listPieces(chess).some((p) => p.type === 'q');

  let status = 'well sheltered';
  if (chess.turn() === color && chess.inCheck()) {
    status = 'under check';
  } else if (attackersNearKing >= 3 || (openFilesNearKing >= 2 && attackersNearKing >= 2) || (inCentre && queensOnBoard && openFilesNearKing >= 1)) {
    status = 'exposed and under real pressure';
  } else if (backRankWeak || openFilesNearKing >= 2 || attackersNearKing >= 2 || (shieldPawns <= 1 && queensOnBoard)) {
    status = 'slightly draughty';
  }

  return {
    square: kingSq,
    status,
    shieldPawns,
    attackersNearKing,
    openFilesNearKing,
    backRankWeak,
    inCentre,
  };
}

// ---- 2. Tactical Pattern Recognition ----
export function analyseTactics(chess) {
  const hanging = [];
  const overloaded = [];
  const forks = [];
  const discovered = [];
  const backRankThreats = [];

  for (const color of ['w', 'b']) {
    const enemy = opponentOf(color);
    const own = listPieces(chess, color);

    // Hanging or under-defended pieces
    for (const p of own) {
      if (p.type === 'k') continue;
      const atks = directAttackers(chess, p.square, enemy);
      if (!atks.length) continue;
      const defs = directAttackers(chess, p.square, color);
      const cheapestAtk = Math.min(...atks.map((a) => (a.type === 'k' ? 10 : PIECE_VALUES[a.type])));
      const pieceVal = PIECE_VALUES[p.type];
      if (defs.length === 0) {
        hanging.push({ piece: p, attackers: atks, defenders: defs, severity: 'undefended' });
      } else if (cheapestAtk < pieceVal) {
        hanging.push({ piece: p, attackers: atks, defenders: defs, severity: 'attacked by a lesser piece' });
      } else if (atks.length > defs.length) {
        hanging.push({ piece: p, attackers: atks, defenders: defs, severity: 'outnumbered' });
      }
    }

    // Overloaded defenders (defending 2+ attacked pieces)
    const dutyMap = new Map();
    for (const p of own) {
      if (p.type === 'k') continue;
      const atks = directAttackers(chess, p.square, enemy);
      if (!atks.length) continue;
      const defs = directAttackers(chess, p.square, color);
      for (const d of defs) {
        if (!dutyMap.has(d.square)) dutyMap.set(d.square, { defender: d, targets: [] });
        dutyMap.get(d.square).targets.push(p);
      }
    }
    for (const entry of dutyMap.values()) {
      if (entry.targets.length >= 2) overloaded.push(entry);
    }

    // Back-rank check threats
    const ks = assessKingSafety(chess, color);
    if (ks.backRankWeak) {
      backRankThreats.push({ color, kingSquare: ks.square });
    }
  }

  // Pins & skewers for both sides
  const whiteVictim = findPinsAndSkewers(chess, 'w');
  const blackVictim = findPinsAndSkewers(chess, 'b');

  // Immediate fork moves for the side to move
  const side = chess.turn();
  const enemy = opponentOf(side);
  const legal = chess.moves({ verbose: true });
  for (const m of legal) {
    const clone = new Chess(chess.fen());
    clone.move(m);
    const attackedSquares = pieceAttacks(clone, m.to);
    const highTargets = [];
    for (const sq of attackedSquares) {
      const t = clone.get(sq);
      if (t && t.color === enemy && (t.type === 'k' || PIECE_VALUES[t.type] >= 3)) {
        // Count if valuable or undefended
        const tDefs = directAttackers(clone, sq, enemy);
        if (t.type === 'k' || PIECE_VALUES[t.type] > PIECE_VALUES[m.piece] || tDefs.length === 0) {
          highTargets.push({ square: sq, type: t.type, color: t.color });
        }
      }
    }
    if (highTargets.length >= 2) {
      forks.push({ move: m, targets: highTargets });
    }
  }

  // Discovered attack potential (x-rays through own piece onto enemy king or queen/rook)
  for (const color of ['w', 'b']) {
    const foe = opponentOf(color);
    const targets = listPieces(chess, foe).filter((p) => p.type === 'k' || p.type === 'q' || p.type === 'r');
    for (const t of targets) {
      const xrays = xrayAttackers(chess, t.square, color);
      for (const xr of xrays) {
        if (xr.through.color === color) {
          discovered.push({ slider: xr.attacker, blocker: xr.through, target: t });
        }
      }
    }
  }

  return {
    hanging,
    overloaded,
    pins: [...whiteVictim.pins, ...blackVictim.pins],
    skewers: [...whiteVictim.skewers, ...blackVictim.skewers],
    forks: forks.slice(0, 4),
    discovered: discovered.slice(0, 4),
    backRankThreats,
  };
}

// ---- 3. Strategic Concepts & Pawn Structure ----
export function analysePawnStructure(chess) {
  const pawns = {
    w: listPieces(chess, 'w').filter((p) => p.type === 'p'),
    b: listPieces(chess, 'b').filter((p) => p.type === 'p'),
  };

  const byFile = (color) => {
    const map = {};
    for (const f of FILES) map[f] = [];
    for (const p of pawns[color]) map[p.square[0]].push(Number(p.square[1]));
    return map;
  };

  const wf = byFile('w');
  const bf = byFile('b');

  const openFiles = [];
  const halfOpenWhite = [];
  const halfOpenBlack = [];

  for (const f of FILES) {
    if (wf[f].length === 0 && bf[f].length === 0) openFiles.push(f);
    else if (wf[f].length === 0 && bf[f].length > 0) halfOpenWhite.push(f);
    else if (bf[f].length === 0 && wf[f].length > 0) halfOpenBlack.push(f);
  }

  const weakPawns = { w: [], b: [] };
  const passedPawns = { w: [], b: [] };
  const breaks = { w: [], b: [] };

  for (const color of ['w', 'b']) {
    const ownMap = color === 'w' ? wf : bf;
    const foeMap = color === 'w' ? bf : wf;
    for (const p of pawns[color]) {
      const fi = FILES.indexOf(p.square[0]);
      const rank = Number(p.square[1]);
      const adjFiles = [FILES[fi - 1], FILES[fi + 1]].filter(Boolean);

      // Isolated
      const hasNeighbour = adjFiles.some((af) => ownMap[af].length > 0);
      if (!hasNeighbour) weakPawns[color].push({ square: p.square, reason: 'isolated' });

      // Doubled
      if (ownMap[p.square[0]].length > 1) {
        weakPawns[color].push({ square: p.square, reason: 'doubled' });
      }

      // Passed pawn
      const blockingFiles = [p.square[0], ...adjFiles];
      const hasBlocker = blockingFiles.some((bfName) =>
        foeMap[bfName].some((r) => (color === 'w' ? r > rank : r < rank)),
      );
      if (!hasBlocker) passedPawns[color].push(p.square);

      // Pawn breaks (one square ahead attacks an enemy pawn)
      const nextRank = color === 'w' ? rank + 1 : rank - 1;
      const pushSq = p.square[0] + String(nextRank);
      if (nextRank >= 2 && nextRank <= 7 && !chess.get(pushSq)) {
        const attacksEnemyPawn = adjFiles.some((af) => {
          const diagSq = af + String(color === 'w' ? nextRank + 1 : nextRank - 1);
          const target = chess.get(diagSq);
          return target && target.color !== color && target.type === 'p';
        });
        if (attacksEnemyPawn) {
          breaks[color].push({ from: p.square, to: pushSq });
        }
      }
    }
  }

  return { openFiles, halfOpenWhite, halfOpenBlack, weakPawns, passedPawns, breaks };
}

export function analyseStrategy(chess) {
  const structure = analysePawnStructure(chess);
  const outposts = { w: [], b: [] };
  const holes = { w: [], b: [] };

  // Outposts & holes in ranks 4-6 for White, ranks 3-5 for Black
  for (const color of ['w', 'b']) {
    const enemy = opponentOf(color);
    const enemyPawns = listPieces(chess, enemy).filter((p) => p.type === 'p');
    const targetRanks = color === 'w' ? [4, 5, 6] : [5, 4, 3];

    for (const r of targetRanks) {
      for (let fi = 1; fi <= 6; fi++) {
        const sq = FILES[fi] + String(r);
        const adjFiles = [FILES[fi - 1], FILES[fi + 1]];
        // Cannot be attacked by any enemy pawn on adjacent files
        const canBeChasedByPawn = enemyPawns.some((ep) => {
          if (!adjFiles.includes(ep.square[0])) return false;
          const er = Number(ep.square[1]);
          return color === 'w' ? er > r : er < r;
        });
        if (!canBeChasedByPawn) {
          const supportedByOwnPawn = directAttackers(chess, sq, color).some((a) => a.type === 'p');
          if (supportedByOwnPawn) {
            const occupant = chess.get(sq);
            if (occupant && occupant.color === color && (occupant.type === 'n' || occupant.type === 'b')) {
              outposts[color].push({ square: sq, piece: occupant.type, occupied: true });
            } else if (!occupant) {
              outposts[color].push({ square: sq, piece: null, occupied: false });
            }
          }
          holes[enemy].push(sq);
        }
      }
    }
  }

  // Minority attack cue on queenside (files a-c)
  const wQsidePawns = listPieces(chess, 'w').filter((p) => p.type === 'p' && 'abc'.includes(p.square[0])).length;
  const bQsidePawns = listPieces(chess, 'b').filter((p) => p.type === 'p' && 'abc'.includes(p.square[0])).length;
  let minorityAttack = null;
  if (wQsidePawns > 0 && bQsidePawns > wQsidePawns && wQsidePawns >= 2) {
    minorityAttack = { side: 'w', flank: 'queenside' };
  } else if (bQsidePawns > 0 && wQsidePawns > bQsidePawns && bQsidePawns >= 2) {
    minorityAttack = { side: 'b', flank: 'queenside' };
  }

  return {
    structure,
    outposts: { w: outposts.w.slice(0, 4), b: outposts.b.slice(0, 4) },
    holes: { w: holes.w.slice(0, 4), b: holes.b.slice(0, 4) },
    minorityAttack,
  };
}

// ---- 4. Endgame Fundamentals ----
export function analyseEndgame(chess) {
  const pieces = listPieces(chess);
  const nonKingPawn = pieces.filter((p) => p.type !== 'k' && p.type !== 'p');
  const queens = pieces.filter((p) => p.type === 'q');
  const rooks = pieces.filter((p) => p.type === 'r');
  const minor = pieces.filter((p) => p.type === 'n' || p.type === 'b');

  const nonKingMaterial = nonKingPawn.reduce((s, p) => s + PIECE_VALUES[p.type], 0);
  const isEndgame = queens.length === 0 && nonKingMaterial <= 20 || nonKingMaterial <= 14;

  const wk = findKing(chess, 'w');
  const bk = findKing(chess, 'b');
  let opposition = null;
  if (wk && bk) {
    const wc = squareCoords(wk);
    const bc = squareCoords(bk);
    const df = Math.abs(wc.file - bc.file);
    const dr = Math.abs(wc.rank - bc.rank);
    if ((df === 0 && dr === 2) || (dr === 0 && df === 2)) {
      const holder = opponentOf(chess.turn());
      opposition = {
        type: 'direct',
        holder,
        description:
          colourWord(holder) +
          ' holds direct opposition, with the kings standing directly opposite one another on ' +
          wk + ' and ' + bk + ' with one square between, so ' +
          colourWord(chess.turn()) + ' must give ground.',
      };
    } else if (df === 2 && dr === 2) {
      const holder = opponentOf(chess.turn());
      opposition = {
        type: 'diagonal',
        holder,
        description: colourWord(holder) + ' holds diagonal opposition between ' + wk + ' and ' + bk + '.',
      };
    }
  }

  const isRookEnding = isEndgame && queens.length === 0 && minor.length === 0 && rooks.length > 0;
  const isPawnEnding = isEndgame && nonKingPawn.length === 0;
  const structure = analysePawnStructure(chess);

  return {
    isEndgame,
    isRookEnding,
    isPawnEnding,
    opposition,
    passedPawns: structure.passedPawns,
    kingSquares: { w: wk, b: bk },
  };
}

// ---- 5. Opening Principles ----
export function analyseOpening(chess) {
  const fullMove = Number(chess.fen().split(' ')[5] || 1);
  const isOpening = fullMove <= 12 && listPieces(chess).length >= 24;

  const developed = (color) => {
    const homeRank = color === 'w' ? '1' : '8';
    const minors = listPieces(chess, color).filter((p) => p.type === 'n' || p.type === 'b');
    return minors.filter((p) => p.square[1] !== homeRank).length;
  };

  const castled = (color) => {
    const ksq = findKing(chess, color);
    if (!ksq) return false;
    return color === 'w' ? (ksq === 'g1' || ksq === 'c1') : (ksq === 'g8' || ksq === 'c8');
  };

  const earlyQueenOut = (color) => {
    if (fullMove > 10) return null;
    const home = color === 'w' ? 'd1' : 'd8';
    const q = listPieces(chess, color).find((p) => p.type === 'q');
    if (!q || q.square === home) return null;
    if (developed(color) <= 1) return q.square;
    return null;
  };

  const centreControl = (color) => {
    let count = 0;
    for (const sq of CENTRE_SQUARES) {
      if (directAttackers(chess, sq, color).length > 0) count++;
      const occ = chess.get(sq);
      if (occ && occ.color === color) count++;
    }
    return count;
  };

  return {
    isOpening,
    fullMove,
    developed: { w: developed('w'), b: developed('b') },
    castled: { w: castled('w'), b: castled('b') },
    earlyQueenOut: { w: earlyQueenOut('w'), b: earlyQueenOut('b') },
    centreControl: { w: centreControl('w'), b: centreControl('b') },
  };
}

// ---- Combined Grounded Position Snapshot ----
export function analysePosition(fen) {
  const chess = new Chess(fen);
  const core = analyseCorePrinciples(chess);
  const tactics = analyseTactics(chess);
  const strategy = analyseStrategy(chess);
  const endgame = analyseEndgame(chess);
  const opening = analyseOpening(chess);
  const phase = endgame.isEndgame ? 'endgame' : (opening.isOpening ? 'opening' : 'middlegame');

  return { fen, chess, phase, core, tactics, strategy, endgame, opening };
}

// ---- Flank Assessment (always from White's perspective per framework) ----
export function assessFlanks(chess) {
  const scoreWing = (files) => {
    const pieces = listPieces(chess).filter((p) => files.includes(p.square[0]));
    const wPieces = pieces.filter((p) => p.color === 'w');
    const bPieces = pieces.filter((p) => p.color === 'b');
    const wWeight = wPieces.reduce((s, p) => s + (p.type === 'k' ? 1 : PIECE_VALUES[p.type]), 0);
    const bWeight = bPieces.reduce((s, p) => s + (p.type === 'k' ? 1 : PIECE_VALUES[p.type]), 0);
    const wSpace = wPieces.filter((p) => Number(p.square[1]) >= 4).length;
    const bSpace = bPieces.filter((p) => Number(p.square[1]) <= 5).length;
    return {
      whiteCount: wPieces.length,
      blackCount: bPieces.length,
      whiteWeight: wWeight,
      blackWeight: bWeight,
      whiteSpace: wSpace,
      blackSpace: bSpace,
      totalWeight: wWeight + bWeight,
    };
  };

  const queenside = scoreWing(['a', 'b', 'c']);
  const centre = scoreWing(['d', 'e']);
  const kingside = scoreWing(['f', 'g', 'h']);
  const mainBattleground =
    kingside.totalWeight > queenside.totalWeight + 3 ? 'kingside'
      : queenside.totalWeight > kingside.totalWeight + 3 ? 'queenside'
        : 'centre';

  return { queenside, centre, kingside, mainBattleground };
}

// ---- Heuristic Move Scoring (grounded fallback when Stockfish is not awaited) ----
export function rankCandidateMoves(chess, limit = 3) {
  const legal = chess.moves({ verbose: true });
  const side = chess.turn();
  const enemy = opponentOf(side);

  const scored = legal.map((m) => {
    let score = 0;
    const reasons = [];

    if (m.san.endsWith('#')) {
      score += 10000;
      reasons.push('delivers checkmate');
    } else if (m.san.endsWith('+')) {
      score += 25;
      reasons.push('gives check');
    }

    if (m.captured) {
      const gain = PIECE_VALUES[m.captured] - PIECE_VALUES[m.piece] * 0.6;
      score += 30 + gain * 15;
      reasons.push('wins material on ' + m.to);
    }

    if (m.san === 'O-O' || m.san === 'O-O-O') {
      score += 35;
      reasons.push('tucks the king into shelter and connects the rooks');
    }

    if (CENTRE_SQUARES.has(m.to)) {
      score += 18;
      reasons.push('claims central ground on ' + m.to);
    } else if (EXTENDED_CENTRE.has(m.to)) {
      score += 8;
    }

    // Check safety of destination square
    const clone = new Chess(chess.fen());
    clone.move(m);
    const enemyAtks = directAttackers(clone, m.to, enemy);
    const ownDefs = directAttackers(clone, m.to, side);
    if (enemyAtks.length > 0 && ownDefs.length === 0) {
      score -= PIECE_VALUES[m.piece] * 25;
      reasons.push('leaves the ' + pieceWord(m.piece) + ' undefended');
    } else if (enemyAtks.length > 0) {
      const cheapest = Math.min(...enemyAtks.map((a) => (a.type === 'k' ? 10 : PIECE_VALUES[a.type])));
      if (cheapest < PIECE_VALUES[m.piece]) {
        score -= (PIECE_VALUES[m.piece] - cheapest) * 18;
      }
    }

    // Developing minor pieces off back rank
    const homeRank = side === 'w' ? '1' : '8';
    if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === homeRank && m.to[1] !== homeRank) {
      score += 16;
      reasons.push('brings a fresh piece into the game');
    }

    // Rook to open file
    if (m.piece === 'r') {
      const st = analysePawnStructure(clone);
      if (st.openFiles.includes(m.to[0])) {
        score += 18;
        reasons.push('seizes the open ' + m.to[0] + ' file');
      }
    }

    // Promotion
    if (m.promotion) {
      score += 70;
      reasons.push('promotes the pawn');
    }

    const character = m.captured || m.san.includes('+') ? 'sharp' : (m.piece === 'p' ? 'structural' : 'positional');
    return {
      move: m,
      score,
      character,
      reason: reasons[0] || 'improves piece coordination around ' + m.to,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

// ---- Risk-Moment Detection (Section 4.4) ----
export function detectRiskMoment(chess, moveObj) {
  if (!moveObj) return null;
  const clone = new Chess(chess.fen());
  let played;
  try {
    played = clone.move(moveObj);
  } catch {
    return null;
  }
  if (!played) return null;

  const side = played.color;
  const enemy = opponentOf(side);
  const atks = directAttackers(clone, played.to, enemy);
  const defs = directAttackers(clone, played.to, side);

  // Material sacrifice check
  const pieceVal = PIECE_VALUES[played.piece];
  const capturedVal = played.captured ? PIECE_VALUES[played.captured] : 0;
  if (pieceVal >= 3 && atks.length > 0 && (defs.length === 0 || pieceVal - capturedVal >= 2)) {
    const cheapest = Math.min(...atks.map((a) => (a.type === 'k' ? 10 : PIECE_VALUES[a.type])));
    if (cheapest < pieceVal || defs.length === 0) {
      return {
        kind: 'sacrifice',
        upside: 'opens lines and seizes initiative around ' + played.to,
        danger: colourWord(enemy) + ' can capture on ' + played.to + ' and keep the extra material if the attack stalls',
      };
    }
  }

  // King-shelter weakening pawn push
  const ksq = findKing(clone, side);
  if (played.piece === 'p' && ksq) {
    const kc = squareCoords(ksq);
    const fc = squareCoords(played.from);
    if (Math.abs(kc.file - fc.file) <= 1 && Math.abs(kc.rank - fc.rank) <= 2) {
      return {
        kind: 'king-shelter',
        upside: 'gains space and nudges enemy pieces back',
        danger: 'loosens the pawn shelter around your king on ' + ksq + ' and creates dark or light square draughts',
      };
    }
  }

  return null;
}

// ---- Selective-Speech Detector (Section 1) ----
export function detectSelectiveShift(prevFen, nextFen, moveObj = null, evalDeltaCp = null) {
  const next = analysePosition(nextFen);
  const prev = prevFen ? analysePosition(prevFen) : null;

  // 1. Mate or check
  if (next.chess.isCheckmate()) {
    return {
      interesting: true,
      reason: 'checkmate',
      line: 'Checkmate has landed on the board.',
      offer: 'Would you like to think about analysing this?',
    };
  }

  // 2. Meaningful Stockfish evaluation swing
  if (typeof evalDeltaCp === 'number' && Math.abs(evalDeltaCp) >= 150) {
    const direction = evalDeltaCp > 0 ? 'White' : 'Black';
    return {
      interesting: true,
      reason: 'eval-swing',
      line: 'The balance has swung sharply toward ' + direction + ' after that move.',
      offer: 'Would you like to think about analysing this?',
    };
  }

  // 3. Risky gamble / sacrifice
  if (prev && moveObj) {
    const risk = detectRiskMoment(prev.chess, moveObj);
    if (risk && risk.kind === 'sacrifice') {
      return {
        interesting: true,
        reason: 'sacrifice',
        line: 'A bold gamble on ' + moveObj.to + ': it ' + risk.upside + ', though ' + risk.danger + '.',
        offer: 'Would you like to think about analysing this?',
      };
    }
  }

  // 4. New tactical threat (hanging piece, pin, or fork)
  const prevHangingCount = prev ? prev.tactics.hanging.length : 0;
  if (next.tactics.hanging.length > prevHangingCount) {
    const h = next.tactics.hanging[0];
    return {
      interesting: true,
      reason: 'tactical-threat',
      line: 'Tension just flared: the ' + colourWord(h.piece.color) + ' ' + pieceWord(h.piece.type) + ' on ' + h.piece.square + ' is ' + h.severity + '.',
      offer: 'Would you like to think about analysing this?',
    };
  }

  if (next.tactics.forks.length > 0 && (!prev || prev.tactics.forks.length === 0)) {
    return {
      interesting: true,
      reason: 'fork-motif',
      line: 'A sharp double-attack motif has just appeared on the board.',
      offer: 'Would you like to think about analysing this?',
    };
  }

  // 5. King-safety shift
  if (prev) {
    for (const c of ['w', 'b']) {
      if (prev.core.kingSafety[c].status === 'well sheltered' && next.core.kingSafety[c].status !== 'well sheltered') {
        return {
          interesting: true,
          reason: 'king-safety',
          line: colourWord(c) + "'s king shelter on " + next.core.kingSafety[c].square + ' has turned ' + next.core.kingSafety[c].status + '.',
          offer: 'Would you like to think about analysing this?',
        };
      }
    }
  }

  // 6. Early queen sortie in opening
  if (next.opening.isOpening && moveObj && moveObj.piece === 'q') {
    const c = moveObj.color;
    if (next.opening.earlyQueenOut[c]) {
      return {
        interesting: true,
        reason: 'early-queen',
        line: colourWord(c) + ' has sent the queen out early to ' + moveObj.to + ' while minor pieces still wait at home.',
        offer: 'Would you like to think about analysing this?',
      };
    }
  }

  return { interesting: false, reason: 'routine', line: '', offer: '' };
}
