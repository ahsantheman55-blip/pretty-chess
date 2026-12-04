import { Chess } from '../vendor/chess.js';

export const DEFAULT_ENTRY_PLY = 8;
export const DEFAULT_MIN_CONTINUATION = 6;
export const LEAVING_LINE = 'Leaving the master game, Stockfish continues';

export function fenKey(fen) {
  return String(fen || '').trim().split(/\s+/).slice(0, 4).join(' ');
}

export function yearOf(game) {
  const match = String(game?.where || game?.date || '').match(/\d{4}/);
  return match ? match[0] : '';
}

export function steppingLine(game) {
  const year = game.year || yearOf(game);
  return `Stepping into a master game: ${game.white} against ${game.black}, ${year}`;
}

export function buildMasterIndex(games) {
  const map = new Map();
  for (const game of games) {
    if (!game?.pgn) continue;
    const chess = new Chess();
    try {
      chess.loadPgn(game.pgn);
    } catch {
      continue;
    }
    const verbose = chess.history({ verbose: true });
    const sans = chess.history();
    if (!sans.length) continue;
    for (let ply = 0; ply <= sans.length; ply += 1) {
      const fen = ply === 0 ? verbose[0].before : verbose[ply - 1].after;
      addEntry(map, fenKey(fen), {
        gameId: game.id,
        remaining: sans.length - ply,
        sans: sans.slice(ply),
        white: game.white,
        black: game.black,
        year: yearOf(game),
        title: game.title,
      });
    }
  }
  return map;
}

export function chooseWeave({ index, fen, plyPlayed, entryPly, minContinuation, activeGameId }) {
  if (plyPlayed < entryPly) return null;
  const list = index.get(fenKey(fen)) || [];
  const eligible = list.filter((entry) => entry.remaining >= minContinuation);
  eligible.sort((a, b) => b.remaining - a.remaining || a.gameId.localeCompare(b.gameId));
  const best = eligible[0];
  if (!best) return null;
  if (activeGameId && best.gameId === activeGameId) return null;
  return best;
}

export function graftMoves(fen, sans) {
  const chess = new Chess(fen);
  const moves = [];
  for (const san of sans) {
    let move = null;
    try {
      move = chess.move(san);
    } catch {
      break;
    }
    if (!move) break;
    moves.push(move);
  }
  return moves;
}

function addEntry(map, key, entry) {
  const list = map.get(key) || [];
  const existing = list.find((item) => item.gameId === entry.gameId);
  if (!existing) list.push(entry);
  else if (entry.remaining > existing.remaining) Object.assign(existing, entry);
  map.set(key, list);
}
