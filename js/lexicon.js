// Daniel's word hoard: themed serious and funny lines, plus simple detectors.
// Built-in lines live in data/lexicon.json. Ahsan's own lines go in data/lexicon-custom.json.
// Nothing here is spoken unless the wittyMode flag is on. In Pretty Chess it is on by default,
// with a Word hoard switch on the page.

import { Chess, SQUARES } from '../vendor/chess.js';

export const LEXICON_URL = new URL('../data/lexicon.json', import.meta.url);
export const CUSTOM_LEXICON_URL = new URL('../data/lexicon-custom.json', import.meta.url);

export const WITTY_MODE_STORAGE_KEY = 'mgr-witty-mode';
export const WITTY_MODE_DEFAULT = true;

export const PLACEHOLDERS = ['piece', 'square', 'side', 'opponent', 'target', 'attacker'];

const PIECE_WORDS = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

// ---------------------------------------------------------------------------
// Data loading and merging
// ---------------------------------------------------------------------------

function asLines(value) {
  if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
  if (!Array.isArray(value)) return [];
  return value.map((line) => String(line || '').trim()).filter(Boolean);
}

function normaliseTheme(theme) {
  if (!theme || typeof theme.id !== 'string' || !theme.id.trim()) return null;
  return {
    id: theme.id.trim(),
    description: String(theme.description || '').trim(),
    detector: String(theme.detector || '').trim(),
    serious: asLines(theme.serious),
    funny: asLines(theme.funny),
  };
}

export function themesOf(data) {
  if (!data) return [];
  const list = Array.isArray(data) ? data : data.themes;
  if (!Array.isArray(list)) return [];
  return list.map(normaliseTheme).filter(Boolean);
}

// Built-in themes first. Custom themes with the same id add their lines to the
// end of that theme's lists. Custom themes with a new id become new themes.
export function mergeLexicons(base, custom) {
  const merged = themesOf(base).map((theme) => ({
    ...theme,
    serious: [...theme.serious],
    funny: [...theme.funny],
  }));
  const byId = new Map(merged.map((theme) => [theme.id, theme]));
  for (const extra of themesOf(custom)) {
    const existing = byId.get(extra.id);
    if (existing) {
      for (const line of extra.serious) if (!existing.serious.includes(line)) existing.serious.push(line);
      for (const line of extra.funny) if (!existing.funny.includes(line)) existing.funny.push(line);
      if (!existing.description && extra.description) existing.description = extra.description;
      if (!existing.detector && extra.detector) existing.detector = extra.detector;
    } else {
      const copy = { ...extra, serious: [...extra.serious], funny: [...extra.funny] };
      merged.push(copy);
      byId.set(copy.id, copy);
    }
  }
  return merged;
}

async function readJson(url, fetchImpl) {
  if (!fetchImpl && url.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(url, 'utf8'));
  }
  const response = await (fetchImpl || globalThis.fetch)(url);
  if (!response || !response.ok) throw new Error(`Could not load ${url}`);
  return response.json();
}

export function createLexicon({ themes = [], random = Math.random, recentWindow = null } = {}) {
  let current = themes.map((theme) => ({ ...theme }));
  const recent = new Map();

  function themeById(themeId) {
    return current.find((theme) => theme.id === themeId) || null;
  }

  function linesFor(themeId, mode) {
    const theme = themeById(themeId);
    if (!theme) return [];
    return mode === 'funny' ? theme.funny : theme.serious;
  }

  // How many recent lines to avoid: all but one of the pool, so every line is
  // used before any line comes round again, and the same line never follows itself.
  function windowFor(poolSize) {
    if (recentWindow != null) return Math.max(0, Math.min(recentWindow, poolSize - 1));
    return Math.max(0, poolSize - 1);
  }

  function pickLine(themeId, mode = 'serious', vars = {}) {
    const pool = linesFor(themeId, mode);
    if (!pool.length) return '';
    const key = `${themeId}:${mode === 'funny' ? 'funny' : 'serious'}`;
    const used = recent.get(key) || [];
    const avoid = new Set(used.slice(-windowFor(pool.length)));
    let choices = pool.filter((line) => !avoid.has(line));
    if (!choices.length) choices = pool;
    const index = Math.min(choices.length - 1, Math.floor(random() * choices.length));
    const chosen = choices[index];
    const keep = windowFor(pool.length);
    recent.set(key, keep ? [...used, chosen].slice(-keep) : []);
    return fillPlaceholders(chosen, vars);
  }

  return {
    pickLine,
    themes: () => current.map((theme) => ({ ...theme })),
    themeIds: () => current.map((theme) => theme.id),
    linesFor,
    mergeCustom(custom) {
      current = mergeLexicons(current, custom);
      return current.length;
    },
    resetRecent() {
      recent.clear();
    },
    lineCount() {
      return current.reduce((sum, theme) => sum + theme.serious.length + theme.funny.length, 0);
    },
  };
}

// Loads both JSON files and returns a lexicon with the custom lines merged in.
// A missing or broken custom file is ignored, so the built-in lines still work.
export async function loadLexicon({ fetchImpl = null, random = Math.random } = {}) {
  const base = await readJson(LEXICON_URL, fetchImpl);
  let custom = null;
  try {
    custom = await readJson(CUSTOM_LEXICON_URL, fetchImpl);
  } catch {
    custom = null;
  }
  return createLexicon({ themes: mergeLexicons(base, custom), random });
}

// ---------------------------------------------------------------------------
// Placeholders
// ---------------------------------------------------------------------------

export function fillPlaceholders(template, vars = {}) {
  const text = String(template || '').replace(/\{([a-z]+)\}/g, (match, key) => {
    if (!PLACEHOLDERS.includes(key)) return match;
    const value = vars[key];
    if (value == null || value === '') return match;
    return String(value);
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------------------------------------------------------------------------
// The wittyMode flag. On by default in Pretty Chess. The Word hoard switch changes it.
// ---------------------------------------------------------------------------

export function readWittyMode(storage) {
  try {
    const stored = storage.getItem(WITTY_MODE_STORAGE_KEY);
    if (stored === 'on') return true;
    if (stored === 'off') return false;
    return WITTY_MODE_DEFAULT;
  } catch {
    return WITTY_MODE_DEFAULT;
  }
}

export function writeWittyMode(storage, enabled) {
  storage.setItem(WITTY_MODE_STORAGE_KEY, enabled ? 'on' : 'off');
}

// ---------------------------------------------------------------------------
// Detectors. Each takes the verbose move history and a ply index, and returns
// null or { themeId, vars } for the move at that ply.
// ---------------------------------------------------------------------------

function other(color) {
  return color === 'w' ? 'b' : 'w';
}

function sideName(color) {
  return color === 'w' ? 'White' : 'Black';
}

function coords(square) {
  return { file: square.charCodeAt(0) - 97, rank: Number(square[1]) - 1 };
}

function squareName(file, rank) {
  return `${String.fromCharCode(97 + file)}${rank + 1}`;
}

function allPieces(chess) {
  const found = [];
  for (const square of SQUARES) {
    const piece = chess.get(square);
    if (piece) found.push({ square, type: piece.type, color: piece.color });
  }
  return found;
}

function kingSquare(chess, color) {
  const king = allPieces(chess).find((piece) => piece.type === 'k' && piece.color === color);
  return king ? king.square : null;
}

const RAYS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

// Absolute pin: walking out from the king along a rank, file or diagonal, the
// first piece is friendly and the next piece is an enemy slider on that line.
export function isPinned(chess, square) {
  const piece = chess.get(square);
  if (!piece || piece.type === 'k') return false;
  const king = kingSquare(chess, piece.color);
  if (!king) return false;
  const from = coords(king);
  const target = coords(square);
  const df = Math.sign(target.file - from.file);
  const dr = Math.sign(target.rank - from.rank);
  const sameLine = target.file === from.file || target.rank === from.rank
    || Math.abs(target.file - from.file) === Math.abs(target.rank - from.rank);
  if (!sameLine) return false;
  const diagonal = df !== 0 && dr !== 0;

  // Between king and the piece there must be nothing.
  let file = from.file + df;
  let rank = from.rank + dr;
  while (squareName(file, rank) !== square) {
    if (chess.get(squareName(file, rank))) return false;
    file += df;
    rank += dr;
  }
  // Beyond the piece, the first piece must be an enemy slider on that line.
  file = target.file + df;
  rank = target.rank + dr;
  while (file >= 0 && file < 8 && rank >= 0 && rank < 8) {
    const next = chess.get(squareName(file, rank));
    if (next) {
      if (next.color === piece.color) return false;
      return diagonal ? next.type === 'b' || next.type === 'q' : next.type === 'r' || next.type === 'q';
    }
    file += df;
    rank += dr;
  }
  return false;
}

function moveAt(moves, ply) {
  if (!Array.isArray(moves) || ply < 0 || ply >= moves.length) return null;
  return moves[ply];
}

export function detectRepeatedMoves(moves, ply) {
  const move = moveAt(moves, ply);
  const earlier = moveAt(moves, ply - 2);
  if (!move || !earlier) return null;
  if (move.color !== earlier.color || move.piece !== earlier.piece) return null;
  if (move.piece === 'p' || move.captured) return null;
  if (move.from !== earlier.to || move.to !== earlier.from) return null;
  return {
    themeId: 'repeated-moves',
    vars: {
      piece: PIECE_WORDS[move.piece],
      square: move.to,
      side: sideName(move.color),
      opponent: sideName(other(move.color)),
    },
  };
}

export function detectCaptureIntoPin(moves, ply) {
  const move = moveAt(moves, ply);
  if (!move || !move.captured || move.isEnPassant?.() || move.flags?.includes('e')) return null;
  if (move.piece === 'k') return null;
  const after = new Chess(move.after);
  if (!isPinned(after, move.to)) return null;
  return {
    themeId: 'greedy-pin',
    vars: {
      piece: PIECE_WORDS[move.piece],
      square: move.to,
      target: PIECE_WORDS[move.captured],
      side: sideName(move.color),
      opponent: sideName(other(move.color)),
    },
  };
}

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

// A piece is "loose" for its owner when an enemy piece worth less attacks it,
// or when it is attacked and nothing of its own defends it.
function loosePieces(chess, color) {
  const enemy = other(color);
  return allPieces(chess).filter((piece) => {
    if (piece.color !== color || piece.type === 'k' || piece.type === 'p') return false;
    const attackers = chess.attackers(piece.square, enemy);
    if (!attackers.length) return false;
    const cheaperAttacker = attackers.some((square) => {
      const attacker = chess.get(square);
      return attacker && PIECE_VALUE[attacker.type] < PIECE_VALUE[piece.type];
    });
    const undefended = chess.attackers(piece.square, color).length === 0;
    return cheaperAttacker || undefended;
  });
}

// Squares that were empty before the move and are occupied by one of the
// mover's pieces afterwards. This follows the piece even when it captures,
// and handles castling, where the king and rook both change squares.
function arrivalSquares(move) {
  const before = new Chess(move.before);
  const after = new Chess(move.after);
  return allPieces(after)
    .filter((piece) => piece.color === move.color && !before.get(piece.square))
    .map((piece) => piece.square);
}

export function detectHangingPiece(moves, ply) {
  const move = moveAt(moves, ply);
  if (!move) return null;
  const before = new Chess(move.before);
  const after = new Chess(move.after);
  const arrived = new Set(arrivalSquares(move));
  // Only judge a piece that has just arrived on its square. Pieces standing
  // still are often deliberately left attacked in master games, as bait.
  const nowLoose = loosePieces(after, move.color).filter((piece) => arrived.has(piece.square));
  if (!nowLoose.length) return null;
  const chosen = nowLoose.find((piece) => arrived.has(piece.square)) || nowLoose[0];
  const attackers = after.attackers(chosen.square, other(move.color))
    .map((square) => after.get(square))
    .filter(Boolean)
    .sort((a, b) => PIECE_VALUE[a.type] - PIECE_VALUE[b.type]);
  const attacker = attackers[0];
  return {
    themeId: 'hanging-piece',
    vars: {
      piece: PIECE_WORDS[chosen.type],
      square: chosen.square,
      side: sideName(move.color),
      opponent: sideName(other(move.color)),
      attacker: attacker ? `${sideName(other(move.color))}'s ${PIECE_WORDS[attacker.type]}` : 'the opponent',
    },
  };
}

export function detectOverextendedKnight(moves, ply) {
  const move = moveAt(moves, ply);
  if (!move || move.piece !== 'n' || move.captured) return null;
  const rank = Number(move.to[1]);
  const onEnemyHalf = move.color === 'w' ? rank >= 6 : rank <= 3;
  if (!onEnemyHalf) return null;
  const after = new Chess(move.after);
  const here = coords(move.to);
  const nearFriend = allPieces(after).some((piece) => {
    if (piece.color !== move.color || piece.square === move.to) return false;
    const there = coords(piece.square);
    return Math.max(Math.abs(there.file - here.file), Math.abs(there.rank - here.rank)) <= 2;
  });
  if (nearFriend) return null;
  // A knight defended from a distance, for example by a queen on the same file, still has support.
  if (after.attackers(move.to, move.color).length > 0) return null;
  return {
    themeId: 'overextended-knight',
    vars: {
      piece: 'knight',
      square: move.to,
      side: sideName(move.color),
      opponent: sideName(other(move.color)),
    },
  };
}

function stub(themeId) {
  const detector = () => null;
  detector.themeId = themeId;
  detector.todo = true;
  return detector;
}

export const detectors = {
  'useless-sacrifice': stub('useless-sacrifice'),
  'abandoned-post': stub('abandoned-post'),
  'last-defender': stub('last-defender'),
  'overextended-knight': detectOverextendedKnight,
  'repeated-moves': detectRepeatedMoves,
  'greedy-pin': detectCaptureIntoPin,
  'blocked-own-rook': stub('blocked-own-rook'),
  'retreat-not-advance': stub('retreat-not-advance'),
  'hanging-piece': detectHangingPiece,
  'king-walk': stub('king-walk'),
  'early-queen': stub('early-queen'),
  'fork': stub('fork'),
  'back-rank-weakness': stub('back-rank-weakness'),
  'pawn-storm': stub('pawn-storm'),
  'lone-passed-pawn': stub('lone-passed-pawn'),
  'stalemate-trick': stub('stalemate-trick'),
  'desperado': stub('desperado'),
};

export function detectorStatus(themeId) {
  const detector = detectors[themeId];
  if (!detector) return 'none';
  return detector.todo ? 'stub' : 'real';
}

// Themes detected for the move at ply, in a fixed order of priority.
const DETECTOR_ORDER = [
  'greedy-pin',
  'hanging-piece',
  'repeated-moves',
  'overextended-knight',
];

export function detectThemes(moves, ply) {
  const found = [];
  for (const themeId of DETECTOR_ORDER) {
    const hit = detectors[themeId](moves, ply);
    if (hit) found.push(hit);
  }
  return found;
}

// ---------------------------------------------------------------------------
// Wiring for narrate.js. Everything is silent unless wittyMode is true.
// ---------------------------------------------------------------------------

let defaultLexicon = null;
let defaultLoading = null;

export function prepareLexicon(options = {}) {
  if (!defaultLoading) {
    defaultLoading = loadLexicon(options).then((lexicon) => {
      defaultLexicon = lexicon;
      return lexicon;
    }).catch(() => null);
  }
  return defaultLoading;
}

export function defaultLexiconReady() {
  return Boolean(defaultLexicon);
}

// Synchronous. Returns '' when wittyMode is off, or before the word hoard has
// loaded, or when the theme is unknown.
export function pickLine(themeId, mode = 'serious', vars = {}, { wittyMode = WITTY_MODE_DEFAULT } = {}) {
  if (!wittyMode || !defaultLexicon) return '';
  return defaultLexicon.pickLine(themeId, mode, vars);
}

// Stockfish check for a hanging-piece hit. A piece left en prise on purpose is
// often a sound sacrifice. Returns 'keep', or 'suppress' when the engine thinks the
// side that left the piece is not worse off (or has no evaluation to go on).
export const SOUND_SACRIFICE_CP = -80;

export function hangingVerdict({ evaluation, mover }) {
  if (!evaluation) return 'suppress';
  if (evaluation.type === 'mate') return evaluation.winner === mover ? 'suppress' : 'keep';
  if (evaluation.type !== 'cp' || !Number.isFinite(evaluation.whiteCp)) return 'suppress';
  const moverCp = mover === 'w' ? evaluation.whiteCp : -evaluation.whiteCp;
  return moverCp >= SOUND_SACRIFICE_CP ? 'suppress' : 'keep';
}

// One word-hoard remark for the move at ply, or '' when wittyMode is off.
// mode is 'serious' or 'funny'. checkHit(hit) may return 'suppress' to skip a hit.
export function lexiconRemark(moves, ply, { wittyMode = WITTY_MODE_DEFAULT, mode = 'serious', checkHit = null } = {}) {
  if (!wittyMode || !defaultLexicon) return '';
  const hits = detectThemes(moves, ply).filter((hit) => !checkHit || checkHit(hit) !== 'suppress');
  const [hit] = hits;
  if (!hit) return '';
  return defaultLexicon.pickLine(hit.themeId, mode, hit.vars);
}
