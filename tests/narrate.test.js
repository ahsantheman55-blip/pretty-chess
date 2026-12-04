import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import {
  CLEAR_CENTIPAWNS,
  LEVEL_CENTIPAWNS,
  SWING_CENTIPAWNS,
  WINNING_CENTIPAWNS,
  describeMove,
  describeUci,
  evaluationLines,
  joinSpeech,
  positionWords,
} from '../js/narrate.js';
import { evaluationFromUci, parseBestMove, parseInfoLine } from '../js/uci.js';

function play(pgn) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  return chess.history({ verbose: true });
}

function last(pgn) {
  return play(pgn).at(-1);
}

test('narrates ordinary moves, checks, captures and mate', () => {
  const quiet = last('1. e4 *');
  assert.equal(describeMove(quiet), 'Move 1, White: pawn to e4');

  const fen = new Chess('4k3/8/5p2/8/6N1/8/8/4K3 w - - 0 12');
  const capture = fen.move('Nxf6');
  assert.equal(describeMove(capture), 'Move 12, White: knight takes f6, check');

  const mate = last('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
  assert.equal(describeMove(mate), 'Move 4, White: queen takes f7, checkmate');
});

test('narrates castling, promotion, en passant and disambiguation', () => {
  const castle = last('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O *');
  assert.equal(describeMove(castle), 'Move 4, White: castles kingside');

  const queenSide = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 12');
  const longCastle = queenSide.move('O-O-O');
  assert.equal(describeMove(longCastle), 'Move 12, White: castles queenside');

  const promote = new Chess('8/P1k5/8/8/8/8/8/4K3 w - - 0 20');
  assert.equal(describeMove(promote.move('a8=Q')), 'Move 20, White: pawn to a8, promotes to queen');

  const underpromote = new Chess('3qk3/2P5/8/8/8/8/8/4K3 w - - 0 12');
  const taken = underpromote.move('cxd8=Q+');
  assert.equal(describeMove(taken), 'Move 12, White: pawn takes d8, promotes to queen, check');

  const passant = new Chess('rnbqkbnr/ppp2ppp/4p3/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3');
  assert.equal(describeMove(passant.move('exd6')), 'Move 3, White: pawn takes d6, en passant');

  const knights = new Chess('4k3/8/8/8/8/N1N5/8/4K3 w - - 0 10');
  const fromA = knights.moves({ verbose: true }).find((move) => move.san === 'Nab5');
  assert.ok(fromA);
  assert.equal(describeMove(knights.move(fromA.san)), 'Move 10, White: knight from a to b5');

  const opera = play('1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O *');
  assert.equal(describeMove(opera.at(-2)), 'Move 11, Black: knight from b to d7');
  assert.equal(describeMove(opera.at(-1)), 'Move 12, White: castles queenside');

  const rank = play('1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Ng5 Ngf6 6. Bd3 e6 7. N1f3 *');
  assert.equal(describeMove(rank.at(-1)), 'Move 7, White: knight from rank 1 to f3');
});

test('describes an engine move in plain words', () => {
  const fen = new Chess().fen();
  assert.equal(describeUci(fen, 'g1f3'), 'knight to f3');
  assert.equal(describeUci('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4'), 'pawn to e4');
  assert.equal(describeUci(fen, 'nope'), null);
});

test('position words use plain bands, not numbers', () => {
  assert.equal(positionWords(0), 'the position is roughly level');
  assert.equal(positionWords(LEVEL_CENTIPAWNS - 1), 'the position is roughly level');
  assert.equal(positionWords(LEVEL_CENTIPAWNS), 'White is slightly better');
  assert.equal(positionWords(-(CLEAR_CENTIPAWNS - 1)), 'Black is slightly better');
  assert.equal(positionWords(CLEAR_CENTIPAWNS), 'White is clearly better');
  assert.equal(positionWords(-(WINNING_CENTIPAWNS - 1)), 'Black is clearly better');
  assert.equal(positionWords(WINNING_CENTIPAWNS), 'White is winning');
  assert.equal(positionWords(-WINNING_CENTIPAWNS, { now: true }), 'Black is now winning');
});

test('mentions a swing of 150 centipawns and stays quiet below it', () => {
  const quiet = evaluationLines({
    before: { type: 'cp', whiteCp: 20 },
    after: { type: 'cp', whiteCp: 20 + SWING_CENTIPAWNS - 1 },
    mover: 'w',
    playedUci: 'e2e4',
    bestUci: 'e2e4',
    bestMoveText: 'pawn to e4',
  });
  assert.deepEqual(quiet, []);

  const swing = evaluationLines({
    before: { type: 'cp', whiteCp: 30 },
    after: { type: 'cp', whiteCp: -200 },
    mover: 'w',
    playedUci: 'e2e4',
    bestUci: 'e2e4',
    bestMoveText: 'pawn to e4',
  });
  assert.deepEqual(swing, ['Big swing: Black is now clearly better.']);
});

test('names a mate, a much worse move, and the optional number', () => {
  const mate = evaluationLines({
    before: { type: 'cp', whiteCp: 40 },
    after: { type: 'mate', winner: 'b', moves: 3 },
    mover: 'w',
    playedUci: 'f2f3',
    bestUci: 'd2d4',
    bestMoveText: 'pawn to d4',
    sayNumber: true,
  });
  assert.deepEqual(mate, ['Stockfish sees mate in 3 for Black.', 'Stockfish preferred pawn to d4.']);

  const preferred = evaluationLines({
    before: { type: 'cp', whiteCp: 20 },
    after: { type: 'cp', whiteCp: -180 },
    mover: 'w',
    playedUci: 'a2a3',
    bestUci: 'c1g5',
    bestMoveText: 'bishop to g5',
  });
  assert.ok(preferred.includes('Big swing: Black is now clearly better.'));
  assert.ok(preferred.includes('Stockfish preferred bishop to g5.'));

  const sameMove = evaluationLines({
    before: { type: 'cp', whiteCp: 80 },
    after: { type: 'cp', whiteCp: -120 },
    mover: 'w',
    playedUci: 'E2E4',
    bestUci: 'e2e4',
    bestMoveText: 'pawn to e4',
  });
  assert.deepEqual(sameMove, ['Big swing: Black is now slightly better.']);

  const numbered = evaluationLines({
    before: { type: 'cp', whiteCp: 10 },
    after: { type: 'cp', whiteCp: 18 },
    mover: 'w',
    playedUci: 'e2e4',
    bestUci: 'e2e4',
    sayNumber: true,
  });
  assert.deepEqual(numbered, ['The evaluation is 18 centipawns, roughly level.']);

  const ahead = evaluationLines({
    before: { type: 'cp', whiteCp: 170 },
    after: { type: 'cp', whiteCp: 180 },
    mover: 'b',
    playedUci: 'e7e5',
    bestUci: 'e7e5',
    sayNumber: true,
  });
  assert.deepEqual(ahead, ['The evaluation is 180 centipawns for White.']);
});

test('a missed mate counts as much worse than the engine move', () => {
  const lines = evaluationLines({
    before: { type: 'mate', winner: 'w', moves: 1 },
    after: { type: 'cp', whiteCp: 40 },
    mover: 'w',
    playedUci: 'a2a3',
    bestUci: 'd1h5',
    bestMoveText: 'queen to h5',
  });
  assert.ok(lines.some((line) => line.startsWith('Big swing:')));
  assert.ok(lines.includes('Stockfish preferred queen to h5.'));
});

test('joins the spoken sentences', () => {
  assert.equal(
    joinSpeech(['The Opera Game', 'Paul Morphy against the Duke', 'Move 1, White: pawn to e4']),
    'The Opera Game. Paul Morphy against the Duke. Move 1, White: pawn to e4',
  );
});

test('UCI scores are stored from White’s point of view', () => {
  assert.deepEqual(evaluationFromUci('cp', 30, 'w'), { type: 'cp', whiteCp: 30 });
  assert.deepEqual(evaluationFromUci('cp', 30, 'b'), { type: 'cp', whiteCp: -30 });
  assert.deepEqual(evaluationFromUci('mate', 3, 'w'), { type: 'mate', winner: 'w', moves: 3 });
  assert.deepEqual(evaluationFromUci('mate', -2, 'b'), { type: 'mate', winner: 'w', moves: 2 });
  assert.equal(parseBestMove('bestmove e2e4 ponder e7e5'), 'e2e4');
  assert.equal(parseBestMove('bestmove (none)'), null);
  const info = parseInfoLine('info depth 12 seldepth 8 score cp 15 nodes 10 pv e2e4');
  assert.equal(info.kind, 'cp');
  assert.equal(info.value, 15);
  assert.equal(info.depth, 12);
  assert.equal(parseInfoLine('info depth 8 score cp 10 lowerbound'), null);
});
