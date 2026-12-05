// A tiny read-only board model for the explorer, built from a FEN string.
// It needs no chess library, so it is cheap to test and to refresh.

export const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const PIECE_SYMBOLS = {
  wp: '\u2659', wn: '\u2658', wb: '\u2657', wr: '\u2656', wq: '\u2655', wk: '\u2654',
  bp: '\u265F', bn: '\u265E', bb: '\u265D', br: '\u265C', bq: '\u265B', bk: '\u265A',
};
export const MATERIAL_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const FULL_MATERIAL = 78;

export const FILES = 'abcdefgh';

export function parseBoard(fen) {
  const board = {};
  const placement = String(fen || '').split(' ')[0];
  const rows = placement.split('/');
  if (rows.length !== 8) return board;
  rows.forEach((row, rowIndex) => {
    const rank = 8 - rowIndex;
    let file = 0;
    for (const char of row) {
      if (/[1-8]/.test(char)) {
        file += Number(char);
      } else if (/[pnbrqkPNBRQK]/.test(char)) {
        board[`${FILES[file]}${rank}`] = { type: char.toLowerCase(), color: char === char.toLowerCase() ? 'b' : 'w' };
        file += 1;
      }
    }
  });
  return board;
}

export function materialTotal(board) {
  return Object.values(board).reduce((sum, piece) => sum + (MATERIAL_VALUE[piece.type] || 0), 0);
}

// 0 at the start (78 points of material, both sides), up to 1 with bare kings.
export function endgameFactor(board) {
  const lost = FULL_MATERIAL - materialTotal(board);
  return Math.min(1, Math.max(0, lost / (FULL_MATERIAL - 10)));
}

const CENTRE = 3.5;
const D_MIN = Math.hypot(0.5, 0.5);
const D_MAX = Math.hypot(CENTRE, CENTRE);

// 1 on d4, e4, d5 and e5. 0 in the corners.
export function centrality(square) {
  const file = FILES.indexOf(square?.[0]);
  const rank = Number(square?.[1]) - 1;
  if (file < 0 || !(rank >= 0 && rank <= 7)) return 0;
  const distance = Math.hypot(file - CENTRE, rank - CENTRE);
  return Math.min(1, Math.max(0, (D_MAX - distance) / (D_MAX - D_MIN)));
}

export function squareLabel(square, piece) {
  if (!piece) return `${square}, empty`;
  return `${square}, ${piece.color === 'w' ? 'white' : 'black'} ${PIECE_NAMES[piece.type]}`;
}

export function allSquaresTopDown() {
  const rows = [];
  for (let rank = 8; rank >= 1; rank -= 1) rows.push([...FILES].map((file) => `${file}${rank}`));
  return rows;
}

export function neighbour(square, key) {
  let file = FILES.indexOf(square[0]);
  let rank = Number(square[1]);
  if (key === 'ArrowLeft') file -= 1;
  else if (key === 'ArrowRight') file += 1;
  else if (key === 'ArrowUp') rank += 1;
  else if (key === 'ArrowDown') rank -= 1;
  else if (key === 'Home') file = 0;
  else if (key === 'End') file = 7;
  else if (key === 'PageUp') rank = 8;
  else if (key === 'PageDown') rank = 1;
  if (file < 0 || file > 7 || rank < 1 || rank > 8) return square;
  return `${FILES[file]}${rank}`;
}
