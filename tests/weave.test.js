import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import {
  LEAVING_LINE,
  buildMasterIndex,
  chooseWeave,
  fenKey,
  graftMoves,
  steppingLine,
} from '../js/weave.js';

function gameFromSans(id, sans, white, black) {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  chess.setHeader('White', white);
  chess.setHeader('Black', black);
  chess.setHeader('Result', '*');
  return { id, white, black, where: 'Test, 1900', title: id, pgn: chess.pgn() };
}

const opening = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6'];

test('a FEN key keeps placement, side, castling and en passant only', () => {
  const a = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const b = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 4 7';
  assert.equal(fenKey(a), fenKey(b));
  assert.notEqual(fenKey(a), fenKey(a.replace('w', 'b')));
});

test('weaving waits for the entry ply and the minimum continuation', () => {
  const short = gameFromSans('a-short', opening.slice(0, 10), 'Ann Short', 'Ben Short');
  const long = gameFromSans('b-long', opening, 'Cara Long', 'Dan Long');
  const index = buildMasterIndex([short, long]);
  const chess = new Chess();
  for (const san of opening.slice(0, 8)) chess.move(san);
  const fen = chess.fen();
  assert.equal(chooseWeave({
    index, fen, plyPlayed: 7, entryPly: 8, minContinuation: 6, activeGameId: null,
  }), null);
  const early = chooseWeave({
    index, fen, plyPlayed: 8, entryPly: 8, minContinuation: 6, activeGameId: null,
  });
  assert.equal(early.gameId, 'b-long');
  assert.ok(early.remaining >= 6);
  const tooShort = chooseWeave({
    index, fen, plyPlayed: 8, entryPly: 8, minContinuation: 20, activeGameId: null,
  });
  assert.equal(tooShort, null);
});

test('the longest continuation wins, then the lowest game id', () => {
  const first = gameFromSans('m-2', opening, 'M Two', 'M Black');
  const second = gameFromSans('m-1', opening, 'M One', 'M Black');
  const index = buildMasterIndex([first, second]);
  const chess = new Chess();
  for (const san of opening.slice(0, 8)) chess.move(san);
  const chosen = chooseWeave({
    index, fen: chess.fen(), plyPlayed: 8, entryPly: 8, minContinuation: 6, activeGameId: null,
  });
  assert.equal(chosen.gameId, 'm-1');
  const staying = chooseWeave({
    index, fen: chess.fen(), plyPlayed: 8, entryPly: 8, minContinuation: 6, activeGameId: 'm-1',
  });
  assert.equal(staying, null);
});

test('grafted master moves are legal and the spoken lines are fixed', () => {
  const chess = new Chess();
  chess.move('e4');
  const moves = graftMoves(chess.fen(), ['e5', 'Nf3']);
  assert.deepEqual(moves.map((move) => move.san), ['e5', 'Nf3']);
  assert.equal(steppingLine({ white: 'Paul Morphy', black: 'the Duke', year: '1858' }), 'Stepping into a master game: Paul Morphy against the Duke, 1858');
  assert.equal(LEAVING_LINE, 'Leaving the master game, Stockfish continues');
});

test('the page keeps a single Stockfish worker', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const engine = readFileSync(new URL('../js/engine.js', import.meta.url), 'utf8');
  assert.equal(app.split('createEngine(').length - 1, 1);
  assert.equal(engine.split('new Worker(').length - 1, 1);
});
