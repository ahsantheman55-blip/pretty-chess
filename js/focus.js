// Piece focus: follow one chessman through a game.
// Stockfish's analysis stays general. This file maps it onto the chosen piece:
// its moves, its captures, threats it makes and faces, the squares it controls,
// its share of an evaluation swing, and its capture or promotion.
import { Chess } from '../vendor/chess.js';

export const PIECE_WORDS = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const SIDE = { w: 'White', b: 'Black' };

// Pieces on the starting board of a game, for the picker. Sorted king, queen,
// rooks, bishops, knights, pawns, White first, so the list reads naturally.
export function pieceChoices(fen) {
  const order = { k: 0, q: 1, r: 2, b: 3, n: 4, p: 5 };
  const board = new Chess(fen);
  return board.board().flat().filter(Boolean)
    .sort((a, b) => (a.color === b.color ? 0 : a.color === 'w' ? -1 : 1) || order[a.type] - order[b.type] || a.square.localeCompare(b.square))
    .map((cell) => ({
      square: cell.square,
      color: cell.color,
      type: cell.type,
      label: `${SIDE[cell.color]} ${PIECE_WORDS[cell.type]}, starts on ${cell.square}`,
    }));
}

// Where the piece stands after each ply. track[i] is the state after moves[i];
// track[-1] is the start. Captured pieces stay captured; promotions change type.
export function trackPiece(moves, startSquare, startFen) {
  const board = new Chess(startFen || moves[0]?.before);
  const first = board.get(startSquare);
  if (!first) return { start: null, steps: [] };
  let state = { square: startSquare, type: first.type, color: first.color, alive: true };
  const start = { ...state };
  const steps = [];
  for (const move of moves) {
    let event = null;
    if (state.alive) {
      if (move.from === state.square) {
        event = move.captured ? 'captures' : 'moves';
        state = { ...state, square: move.to };
        if (move.promotion) {
          state.type = move.promotion;
          event = 'promotes';
        }
      } else if (move.color !== state.color && capturedSquare(move) === state.square) {
        state = { ...state, alive: false };
        event = 'captured';
      } else if (move.color === state.color && state.type === 'r' && castleRook(move) && castleRook(move).from === state.square) {
        state = { ...state, square: castleRook(move).to };
        event = 'castles';
      }
    }
    steps.push({ ...state, event, by: event === 'captured' ? move : null });
  }
  return { start, steps };
}

function capturedSquare(move) {
  if (!move.captured) return null;
  if (move.flags?.includes('e')) return `${move.to[0]}${move.from[1]}`;
  return move.to;
}

function castleRook(move) {
  const rank = move.color === 'w' ? '1' : '8';
  if (move.san?.startsWith('O-O-O')) return { from: `a${rank}`, to: `d${rank}` };
  if (move.san?.startsWith('O-O')) return { from: `h${rank}`, to: `f${rank}` };
  return null;
}

export function stateAt(track, ply) {
  if (!track?.start) return null;
  return ply < 0 ? track.start : track.steps[ply] || null;
}

export function pieceName(state) {
  return `the ${SIDE[state.color].toLowerCase()} ${PIECE_WORDS[state.type]}`;
}

// Squares the piece attacks on this board.
export function controlledSquares(board, square) {
  const piece = board.get(square);
  if (!piece) return [];
  const out = [];
  for (const file of 'abcdefgh') {
    for (let rank = 1; rank <= 8; rank += 1) {
      const target = `${file}${rank}`;
      if (target !== square && board.attackers(target, piece.color).includes(square)) out.push(target);
    }
  }
  return out;
}

function cp(evaluation) {
  if (!evaluation) return null;
  if (evaluation.type === 'mate') return evaluation.winner === 'w' ? 2000 : -2000;
  return Number.isFinite(evaluation.whiteCp) ? evaluation.whiteCp : null;
}

// Facts about the focused piece after the move at ply.
// analysis: { before, after } with { evaluation, bestMove } from Stockfish, when it has them.
export function focusFacts({ moves, ply, track, analysis = {} }) {
  const state = stateAt(track, ply);
  const previous = stateAt(track, ply - 1);
  const move = moves[ply];
  if (!state || !move || !previous) return null;
  const facts = {
    name: pieceName(previous.alive ? previous : state),
    event: state.event,
    involved: Boolean(state.event),
    alive: state.alive,
    square: state.square,
    type: state.type,
    captured: state.event === 'captured',
    capturedBy: state.event === 'captured' ? `${SIDE[move.color]}'s ${PIECE_WORDS[move.piece]}` : null,
    promotedTo: state.event === 'promotes' ? PIECE_WORDS[state.type] : null,
    threatsMade: [],
    threatsFaced: [],
    defenders: 0,
    controls: 0,
    swingShareCp: 0,
    engineWantedIt: false,
    engineBestFor: null,
  };
  if (!state.alive) {
    const swing = cp(analysis.after?.evaluation) != null && cp(analysis.before?.evaluation) != null
      ? cp(analysis.after.evaluation) - cp(analysis.before.evaluation) : 0;
    facts.swingShareCp = Math.abs(swing);
    return facts;
  }
  const board = new Chess(move.after);
  const enemy = state.color === 'w' ? 'b' : 'w';
  const controlled = controlledSquares(board, state.square);
  facts.controls = controlled.length;
  for (const target of controlled) {
    const piece = board.get(target);
    if (!piece || piece.color !== enemy) continue;
    const defended = board.attackers(target, enemy).length > 0;
    if (piece.type === 'k' || VALUE[piece.type] > VALUE[state.type] || !defended) {
      facts.threatsMade.push({ square: target, piece: PIECE_WORDS[piece.type] });
    }
  }
  const attackers = board.attackers(state.square, enemy);
  facts.defenders = board.attackers(state.square, state.color).length;
  for (const square of attackers) {
    const piece = board.get(square);
    if (piece && (VALUE[piece.type] < VALUE[state.type] || facts.defenders === 0)) {
      facts.threatsFaced.push({ square, piece: PIECE_WORDS[piece.type] });
    }
  }
  // The share of the evaluation swing that belongs to this piece: all of it when the
  // piece moved, captured or promoted on this ply, none of it otherwise.
  const before = cp(analysis.before?.evaluation);
  const after = cp(analysis.after?.evaluation);
  if (facts.involved && before != null && after != null) facts.swingShareCp = Math.abs(after - before);
  // Stockfish's preferred move in the position before this one used our piece, but
  // something else was played. This is about the past, so it never spoils the game.
  const best = analysis.before?.bestMove || '';
  if (best.slice(0, 2) === previous.square && move.from !== previous.square && move.color === previous.color) {
    facts.engineWantedIt = true;
    facts.engineBestFor = best.slice(2, 4);
  }
  // Stockfish's best move for the position now: is our piece the key attacker or defender?
  const next = analysis.after?.bestMove || '';
  if (next.slice(0, 2) === state.square) facts.keyPiece = 'its side\'s best move uses it';
  else if (next.slice(2, 4) === state.square) facts.keyPiece = 'the best reply goes after it';
  return facts;
}

// At most two short lines, plain British English, about the piece.
export function focusLines(facts) {
  if (!facts || facts.gone) return [];
  const lines = [];
  if (facts.captured) {
    lines.push(`Oh no. ${capital(facts.name)} has fallen, taken by ${facts.capturedBy}. Our piece is gone. The rest of the game will be summed up briefly.`);
    return lines;
  }
  if (facts.promotedTo) lines.push(`Promotion. Our pawn becomes a ${facts.promotedTo} on ${facts.square}. We follow the ${facts.promotedTo} from now on.`);
  if (facts.swingShareCp >= 150) lines.push(`That swung the game by about ${(facts.swingShareCp / 100).toFixed(1)} pawns.`);
  if (facts.threatsFaced.length) {
    const first = facts.threatsFaced[0];
    lines.push(`Careful. Our piece on ${facts.square} is attacked by a ${first.piece} on ${first.square}${facts.defenders ? '' : ', and nothing defends it'}.`);
  } else if (facts.threatsMade.length) {
    const first = facts.threatsMade[0];
    lines.push(`From ${facts.square} it eyes the ${first.piece} on ${first.square}.`);
  }
  if (facts.engineWantedIt && lines.length < 2) lines.push(`Stockfish wanted our piece to go to ${facts.engineBestFor} instead.`);
  if (facts.involved && lines.length < 2) lines.push(`It now controls ${facts.controls} squares.`);
  return lines.slice(0, 2);
}

function capital(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Moves by other pieces are summed up briefly while a piece is followed.
export function briefMove(move) {
  const side = SIDE[move.color];
  const piece = PIECE_WORDS[move.piece];
  const verb = move.captured ? 'takes' : 'to';
  const check = move.san.includes('#') ? ', mate' : move.san.includes('+') ? ', check' : '';
  if (move.san.startsWith('O-O')) return `${side} castles${check}`;
  return `${side}: ${piece} ${verb} ${move.to}${check}`;
}
