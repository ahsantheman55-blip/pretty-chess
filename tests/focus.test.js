import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import { briefMove, focusFacts, focusLines, pieceChoices, stateAt, trackPiece } from '../js/focus.js';

function line(sans, fen) {
  const chess = fen ? new Chess(fen) : new Chess();
  for (const san of sans.split(' ')) chess.move(san);
  return chess.history({ verbose: true });
}

test('the picker lists all 32 pieces with plain names', () => {
  const choices = pieceChoices(new Chess().fen());
  assert.equal(choices.length, 32);
  assert.equal(choices[0].label, 'White king, starts on e1');
  assert.equal(choices[1].label, 'White queen, starts on d1');
  assert.ok(choices.some((choice) => choice.label === 'Black knight, starts on g8'));
});

test('the followed piece is tracked through moves, castling and capture', () => {
  const moves = line('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1');
  const queen = trackPiece(moves, 'd1');
  assert.equal(stateAt(queen, -1).square, 'd1');
  assert.equal(stateAt(queen, 8).alive, true);
  assert.equal(stateAt(queen, 9).alive, false);
  assert.equal(stateAt(queen, 9).event, 'captured');
  const knight = trackPiece(moves, 'g1');
  assert.equal(stateAt(knight, 2).square, 'f3');
  assert.equal(stateAt(knight, 8).square, 'e5');
  const rook = trackPiece(line('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O'), 'h1');
  assert.equal(stateAt(rook, 6).square, 'f1');
  assert.equal(stateAt(rook, 6).event, 'castles');
});

test('a capture of the followed piece gets a dramatic note', () => {
  const moves = line('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1');
  const facts = focusFacts({ moves, ply: 9, track: trackPiece(moves, 'd1') });
  assert.equal(facts.captured, true);
  assert.equal(facts.capturedBy, "Black's bishop");
  assert.match(focusLines(facts)[0], /^Oh no\. The white queen has fallen, taken by Black's bishop\./);
});

test('promotion changes the followed piece', () => {
  const moves = line('a8=Q+ Kb3', '8/P7/8/8/8/8/k7/4K3 w - - 0 1');
  const track = trackPiece(moves, 'a7', '8/P7/8/8/8/8/k7/4K3 w - - 0 1');
  assert.equal(stateAt(track, 0).type, 'q');
  const facts = focusFacts({ moves, ply: 0, track });
  assert.equal(facts.promotedTo, 'queen');
  assert.match(focusLines(facts)[0], /becomes a queen on a8/);
});

test('threats faced, threats made, squares controlled and the swing share', () => {
  const moves = line('e4 e5 Qh5 Nc6');
  const track = trackPiece(moves, 'd1');
  const made = focusFacts({
    moves, ply: 2, track,
    analysis: { before: { evaluation: { type: 'cp', whiteCp: 30 } }, after: { evaluation: { type: 'cp', whiteCp: -40 } } },
  });
  assert.equal(made.involved, true);
  assert.ok(made.controls > 10);
  assert.ok(made.threatsMade.some((threat) => threat.square === 'e5'), 'the undefended e5 pawn');
  assert.equal(made.swingShareCp, 70);
  const faced = focusFacts({ moves: line('e4 e5 Qh5 Nf6'), ply: 3, track: trackPiece(line('e4 e5 Qh5 Nf6'), 'd1') });
  assert.equal(faced.involved, false);
  assert.ok(faced.threatsFaced.some((threat) => threat.piece === 'knight'));
  assert.match(focusLines(faced)[0], /attacked by a knight on f6/);
});

test('when Stockfish wanted the followed piece to move, Daniel can say so afterwards', () => {
  const moves = line('e4 e5 Nf3');
  const facts = focusFacts({ moves, ply: 2, track: trackPiece(moves, 'd1'), analysis: { before: { bestMove: 'd1h5' } } });
  assert.equal(facts.engineWantedIt, true);
  assert.ok(focusLines(facts).some((text) => text.includes('Stockfish wanted our piece to go to h5')));
});

test('other moves are summed up briefly', () => {
  const moves = line('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6');
  assert.equal(briefMove(moves[2]), 'White: knight to f3');
  assert.equal(briefMove(moves[6]), 'White: bishop takes c6');
  assert.equal(briefMove(line('e4 f6 Qh5+')[2]), 'White: queen to h5, check');
});
