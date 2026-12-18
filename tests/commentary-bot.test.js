import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import {
  analysePosition,
  detectRiskMoment,
  detectSelectiveShift,
  speakMove,
} from '../js/commentary-analysis.js';
import { createVariationStack, parseMoveInput } from '../js/commentary-variations.js';
import { createCommentaryBot, opponentStrengthSpeech, resolveSquareOrPiece } from '../js/commentary-bot.js';

// Sample positions for testing every layer
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ITALIAN_FEN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
// Pin & hanging tension: White rook on e1 pins Black knight on e7 to king on e8, and Black bishop on c5 is undefended
const TACTICAL_FEN = 'r1bqk2r/ppppnppp/2n5/2b5/2B5/5N2/PPPP1PPP/RNBQR1K1 w kq - 6 6';
// Direct king opposition endgame: White king e4, Black king e6, White pawn d4, Black to move
const ENDGAME_OPP_FEN = '8/8/4k3/8/3PK3/8/8/8 b - - 0 40';
// Back-rank weak king: Black king g8 trapped behind f7, g7, h7 with White rook on a1
const BACK_RANK_FEN = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 30';

test('spoken move formatting uses natural British English with no em dashes', () => {
  assert.equal(speakMove('Nf3'), 'knight to f3');
  assert.equal(speakMove('Bxc6+'), 'bishop takes c6, check');
  assert.equal(speakMove('O-O'), 'castles kingside');
  assert.equal(speakMove('O-O-O#'), 'castles queenside, checkmate');
});

test('five-part chess knowledge engine analyses core, tactics, strategy, endgame, and opening', () => {
  const openingSnap = analysePosition(ITALIAN_FEN);
  assert.equal(openingSnap.phase, 'opening');
  assert.equal(openingSnap.opening.developed.w, 2);
  assert.equal(openingSnap.opening.developed.b, 2);

  const tacticalSnap = analysePosition(TACTICAL_FEN);
  assert.ok(tacticalSnap.tactics.pins.some((p) => p.pinned.square === 'e7' && p.absolute));

  const endgameSnap = analysePosition(ENDGAME_OPP_FEN);
  assert.equal(endgameSnap.phase, 'endgame');
  assert.equal(endgameSnap.endgame.opposition?.type, 'direct');
  assert.equal(endgameSnap.endgame.opposition?.holder, 'w');

  const backRankSnap = analysePosition(BACK_RANK_FEN);
  assert.ok(backRankSnap.tactics.backRankThreats.some((b) => b.color === 'b'));
});

test('selective-speech detector stays quiet on routine opening move and flags sharp threats or swings', () => {
  const c = new Chess(START_FEN);
  const prev = c.fen();
  const quietMove = c.move('e4');
  const routine = detectSelectiveShift(prev, c.fen(), quietMove, 10);
  assert.equal(routine.interesting, false);

  const swing = detectSelectiveShift(prev, c.fen(), quietMove, 220);
  assert.equal(swing.interesting, true);
  assert.match(swing.offer, /Would you like to think about analysing this?/);

  // Early queen sortie in opening
  const c2 = new Chess('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
  const prev2 = c2.fen();
  const qOut = c2.move('Qg4');
  const qShift = detectSelectiveShift(prev2, c2.fen(), qOut, null);
  assert.equal(qShift.interesting, true);
  assert.equal(qShift.reason, 'early-queen');
});

test('risk-moment detector spots material sacrifices', () => {
  const c = new Chess(ITALIAN_FEN);
  const move = c.moves({ verbose: true }).find((m) => m.san === 'Bxf7+');
  assert.ok(move);
  const risk = detectRiskMoment(c, move);
  assert.equal(risk?.kind, 'sacrifice');
});

test('resolveSquareOrPiece resolves squares, named pieces, and bishop colours', () => {
  const chess = new Chess(ITALIAN_FEN);
  assert.equal(resolveSquareOrPiece(chess, 'f3 knight', 'w'), 'f3');
  assert.equal(resolveSquareOrPiece(chess, 'what about c4?', 'w'), 'c4');
  assert.equal(resolveSquareOrPiece(chess, 'my light-squared bishop', 'w'), 'c4');
  assert.equal(resolveSquareOrPiece(chess, 'my dark-squared bishop', 'w'), 'c1');
  assert.equal(resolveSquareOrPiece(chess, 'black queen', 'w'), 'd8');
});

test('all ten board-query categories produce grounded British English responses without em dashes', () => {
  const bot = createCommentaryBot({ helpMode: 'consult', verbosity: 'full' });
  const queries = [
    ['danger', 'is e7 in danger?'],
    ['strength', 'is my bishop on c4 doing well?'],
    ['flanks', 'queenside vs kingside'],
    ['plan', 'plan for my rook on e1'],
    ['candidates', 'what are the best moves?'],
    ['consequence', 'what if c3?'],
    ['pieceRole', 'what is the job of my knight on f3?'],
    ['timePhase', 'what does the position call for?'],
    ['kingSafety', 'how is king safety?'],
    ['pawnStructure', 'describe the pawn structure and breaks'],
  ];

  for (const [expectedType, prompt] of queries) {
    const res = bot.handleCommand(prompt, { fen: TACTICAL_FEN, ply: 10 });
    assert.equal(res.queryType, expectedType, prompt);
    assert.ok(res.text.length > 25, prompt);
    assert.doesNotMatch(res.text, /[\u2014\u2013]/, 'no em or en dashes in ' + expectedType);
  }
});

test('Play-Along Mode gradations strictly enforce No-help, Consult, and Full-guidance rules', () => {
  const bot = createCommentaryBot({ helpMode: 'no-help', verbosity: 'full' });

  // No-help mode must refuse move recommendations and move evaluations
  const candNoHelp = bot.handleCommand('what are the best moves?', { fen: ITALIAN_FEN });
  assert.match(candNoHelp.text, /No-help mode is active/i);
  assert.match(candNoHelp.text, /will not suggest candidate moves/i);

  const consNoHelp = bot.handleCommand('what if O-O', { fen: ITALIAN_FEN });
  assert.match(consNoHelp.text, /switched off in No-help mode/i);
  assert.match(consNoHelp.text, /Consult mode/i);

  // Switch mid-game by voice to Consult mode
  const swConsult = bot.handleCommand('Consult mode', { fen: ITALIAN_FEN });
  assert.equal(swConsult.modeChanged, true);
  assert.equal(bot.getState().helpMode, 'consult');
  const consConsult = bot.handleCommand('should I play O-O?', { fen: ITALIAN_FEN });
  assert.match(consConsult.text, /castles kingside/i);
  assert.match(consConsult.text, /decision is entirely yours/i);

  // Switch mid-game by voice to Full-guidance mode with Stockfish bestMove
  const swFull = bot.handleCommand('Full-guidance mode', { fen: ITALIAN_FEN });
  assert.equal(swFull.modeChanged, true);
  assert.equal(bot.getState().helpMode, 'full-guidance');
  const candFull = bot.handleCommand('best moves', {
    fen: ITALIAN_FEN,
    engineResult: { bestMove: 'e1g1' },
  });
  assert.match(candFull.text, /top recommendation is castles kingside/i);
  assert.match(candFull.text, /override/i);
});

test('piece-selection briefing follows four-beat order and offers analysis when tension exists', () => {
  const bot = createCommentaryBot({ helpMode: 'consult', verbosity: 'full' });
  const pinnedBrief = bot.pieceBriefing(TACTICAL_FEN, 'e7');
  assert.match(pinnedBrief, /Black knight stands on e7/i);
  assert.match(pinnedBrief, /pinned/i);
  assert.match(pinnedBrief, /Would you like to think about analysing this?/);

  // In No-help mode, piece briefing describes legal reach neutrally without ranking recommendations
  bot.setHelpMode('no-help');
  const noHelpBrief = bot.pieceBriefing(ITALIAN_FEN, 'f3');
  assert.match(noHelpBrief, /legal reach/i);
  assert.doesNotMatch(noHelpBrief, /most meaningful destination/i);
});

test('branching side-line variation stack enters, explores forward/back, compares lines, and returns cleanly', () => {
  const stack = createVariationStack();
  const entry = stack.enter({ ply: 7, fen: ITALIAN_FEN, moveInput: 'castles kingside' });
  assert.equal(entry.ok, true);
  assert.equal(stack.state().active, true);
  assert.match(entry.announcement, /Stepping off the main game at move 4 into a side line: what if castles kingside?/);

  const m2 = stack.playMove('knight to f6');
  assert.equal(m2.ok, true);
  assert.equal(stack.state().branchLength, 2);

  const back = stack.stepBack();
  assert.equal(back.ok, true);
  assert.match(back.announcement, /Stepping back inside the side line/);

  const fwd = stack.stepForward();
  assert.equal(fwd.ok, true);
  assert.equal(stack.state().branchPly, 1);

  const ret1 = stack.returnToMain();
  assert.equal(ret1.ok, true);
  assert.equal(ret1.mainPly, 7);
  assert.equal(ret1.mainFen, ITALIAN_FEN);
  assert.match(ret1.announcement, /Back on the main line at move 4, White to play/);

  // Explore a second candidate line at the same branch point and compare
  stack.enter({ ply: 7, fen: ITALIAN_FEN, moveInput: 'c3' });
  const comparison = stack.compareLines();
  assert.match(comparison, /castles kingside/i);
  assert.match(comparison, /pawn to c3/i);
});

test('Play-Along opponent move and strength slider speech work across the 1 to 20 range', () => {
  assert.match(opponentStrengthSpeech(1), /gentle training partner/);
  assert.match(opponentStrengthSpeech(10), /strong club player/);
  assert.match(opponentStrengthSpeech(20), /full Stockfish strength/);

  const bot = createCommentaryBot({ opponentStrength: 18 });
  const reply = bot.chooseOpponentMove(ITALIAN_FEN, { bestMove: 'e1g1' });
  assert.equal(reply.move.san, 'O-O');
  assert.match(reply.announcement, /I play castles kingside/i);

  // Spoken move parser handles SAN, UCI, and spoken English
  const c = new Chess(ITALIAN_FEN);
  assert.equal(parseMoveInput(c, 'e1g1')?.san, 'O-O');
  assert.equal(parseMoveInput(c, 'bishop takes f7')?.san, 'Bxf7+');
});
