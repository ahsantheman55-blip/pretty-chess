// Branching side-line variation stack for Chess Commentary Bot.
// Sits cleanly on top of Web Pretty Chess's main-line moves, fens, and ply
// without mutating main-line history.

import { Chess } from '../vendor/chess.js';
import {
  analysePosition,
  cleanSpoken,
  colourWord,
  pieceWord,
  speakMove,
} from './commentary-analysis.js';

const SPOKEN_PIECE_MAP = {
  knight: 'n',
  night: 'n',
  horse: 'n',
  bishop: 'b',
  rook: 'r',
  castle: 'r',
  queen: 'q',
  king: 'k',
  pawn: 'p',
};

// Resolve SAN, UCI (e2e4 / e7e8q), or natural spoken move ("knight to f6", "bishop takes h7", "castles kingside")
// against the current legal moves of a Chess instance.
export function parseMoveInput(chess, rawInput) {
  if (!rawInput) return null;
  const text = String(rawInput).trim();
  if (!text) return null;

  const legal = chess.moves({ verbose: true });

  // 1. Direct SAN match (case-sensitive then relaxed)
  const stripped = text.replace(/[.,!?;:]+$/g, '').trim();
  const exactSan = legal.find((m) => m.san === stripped || m.san.replace(/[+#]/g, '') === stripped.replace(/[+#]/g, ''));
  if (exactSan) return exactSan;

  // 2. Direct UCI match (e2e4 or e7e8q)
  const uciMatch = stripped.toLowerCase().match(/^([a-h][1-8])\s*(?:to|-)?\s*([a-h][1-8])([nbrq])?$/);
  if (uciMatch) {
    const [, from, to, promo] = uciMatch;
    const found = legal.find((m) => m.from === from && m.to === to && (!promo || m.promotion === promo));
    if (found) return found;
  }

  // 3. Castling spoken forms
  const lower = stripped.toLowerCase();
  if (/\b(?:castle|castles|castling)\s+(?:kingside|king\s*side|short)\b|^0-0$|^o-o$/i.test(lower)) {
    return legal.find((m) => m.san.startsWith('O-O') && !m.san.startsWith('O-O-O')) || null;
  }
  if (/\b(?:castle|castles|castling)\s+(?:queenside|queen\s*side|long)\b|^0-0-0$|^o-o-o$/i.test(lower)) {
    return legal.find((m) => m.san.startsWith('O-O-O')) || null;
  }

  // 4. Spoken move: "[piece] [from sq/file] (to|takes|captures|x) [dest]" or bare square "e5"
  const spokenMatch = lower.match(
    /^(?:(pawn|knight|night|horse|bishop|rook|queen|king)\s+)?(?:(?:from\s+)?([a-h][1-8]|[a-h])\s+)?(?:(?:to|on|takes|captures|x)\s+)?([a-h][1-8])(?:\s*(?:promoting to|equals|=|to)\s*(queen|rook|bishop|knight))?$/,
  );
  if (spokenMatch) {
    const [, pWord, disambig, dest, promoWord] = spokenMatch;
    const pType = pWord ? SPOKEN_PIECE_MAP[pWord] : null;
    const promo = promoWord ? SPOKEN_PIECE_MAP[promoWord] : null;
    const wantsCapture = /\b(takes|captures)\b|\bx\b/.test(lower);

    let candidates = legal.filter((m) => m.to === dest);
    if (pType) candidates = candidates.filter((m) => m.piece === pType);
    if (disambig) {
      candidates = candidates.filter((m) => (disambig.length === 2 ? m.from === disambig : m.from[0] === disambig));
    }
    if (promo) candidates = candidates.filter((m) => m.promotion === promo);
    if (wantsCapture) {
      const caps = candidates.filter((m) => Boolean(m.captured));
      if (caps.length) candidates = caps;
    }
    if (!pType && candidates.length > 1) {
      const pawnMoves = candidates.filter((m) => m.piece === 'p');
      if (pawnMoves.length === 1) return pawnMoves[0];
    }
    if (candidates.length >= 1) return candidates[0];
  }

  // 5. Case-insensitive SAN fallback (e.g. "nf3" -> "Nf3")
  const ciSan = legal.find((m) => m.san.replace(/[+#]/g, '').toLowerCase() === stripped.replace(/[+#]/g, '').toLowerCase());
  return ciSan || null;
}

export function moveNumberFromFen(fen, ply = null) {
  const parts = String(fen || '').split(' ');
  const fullMove = Number(parts[5]);
  if (Number.isFinite(fullMove) && fullMove > 0) return fullMove;
  if (typeof ply === 'number' && ply >= 0) return Math.floor(ply / 2) + 1;
  return 1;
}

export function createVariationStack() {
  let active = false;
  let mainPly = -1;
  let mainFen = '';
  let mainMoveNumber = 1;
  let branchMoves = [];
  let branchFens = [];
  let branchPly = -1;
  let savedLines = [];

  function currentFen() {
    if (!active) return mainFen;
    if (branchPly < 0) return branchFens[0];
    return branchFens[branchPly + 1] || branchFens[0];
  }

  function enter({ ply, fen, moveInput = null }) {
    const startFen = fen || new Chess().fen();
    active = true;
    mainPly = ply;
    mainFen = startFen;
    mainMoveNumber = moveNumberFromFen(startFen, ply);
    branchMoves = [];
    branchFens = [startFen];
    branchPly = -1;

    if (moveInput) {
      const chess = new Chess(startFen);
      const parsed = parseMoveInput(chess, moveInput);
      if (!parsed) {
        return {
          ok: false,
          active: true,
          fen: startFen,
          announcement: cleanSpoken(
            'Stepping off the main game at move ' + mainMoveNumber +
            ' into a side line, though ' + moveInput + ' is not a legal move here. Try another move to explore.',
          ),
        };
      }
      const played = chess.move(parsed);
      branchMoves = [played];
      branchFens = [startFen, chess.fen()];
      branchPly = 0;
      const snap = analysePosition(chess.fen());
      const tone = snap.core.tempo.inCheck
        ? 'If this, then ' + colourWord(snap.chess.turn()) + ' is immediately in check.'
        : 'If this, then ' + colourWord(snap.chess.turn()) + ' is to reply on a hypothetical board.';
      return {
        ok: true,
        active: true,
        fen: chess.fen(),
        move: played,
        announcement: cleanSpoken(
          'Stepping off the main game at move ' + mainMoveNumber +
          ' into a side line: what if ' + speakMove(played) + '? ' + tone,
        ),
      };
    }

    return {
      ok: true,
      active: true,
      fen: startFen,
      move: null,
      announcement: cleanSpoken(
        'Stepping off the main game at move ' + mainMoveNumber +
        ' into a side line. Play or name any move to test a hypothetical without changing the main game.',
      ),
    };
  }

  function playMove(moveInput) {
    if (!active) {
      return { ok: false, announcement: 'No side line is open right now.' };
    }
    const fen = currentFen();
    const chess = new Chess(fen);
    const parsed = parseMoveInput(chess, moveInput);
    if (!parsed) {
      return {
        ok: false,
        fen,
        announcement: cleanSpoken(moveInput + ' is not a legal move in this side line.'),
      };
    }
    const played = chess.move(parsed);
    branchMoves = branchMoves.slice(0, branchPly + 1);
    branchFens = branchFens.slice(0, branchPly + 2);
    branchMoves.push(played);
    branchFens.push(chess.fen());
    branchPly = branchMoves.length - 1;

    const nextTurn = colourWord(chess.turn());
    const extra = chess.isCheckmate()
      ? 'That would be checkmate in this line.'
      : chess.inCheck()
        ? nextTurn + ' would be forced to answer check.'
        : 'If this, then ' + nextTurn + ' has the next reply.';

    return {
      ok: true,
      fen: chess.fen(),
      move: played,
      announcement: cleanSpoken(
        'In the side line: ' + speakMove(played) + '. ' + extra,
      ),
    };
  }

  function stepBack() {
    if (!active) return { ok: false, announcement: 'You are on the main line.' };
    if (branchPly < 0) {
      return {
        ok: false,
        fen: branchFens[0],
        announcement: cleanSpoken(
          'You are already at the start of the side line at move ' + mainMoveNumber + '. Choose Return to main line to rejoin the game.',
        ),
      };
    }
    const undone = branchMoves[branchPly];
    branchPly -= 1;
    const fen = currentFen();
    return {
      ok: true,
      fen,
      announcement: cleanSpoken(
        'Stepping back inside the side line before ' + speakMove(undone) + '; both choices are open again.',
      ),
    };
  }

  function stepForward() {
    if (!active) return { ok: false, announcement: 'You are on the main line.' };
    if (branchPly + 1 >= branchMoves.length) {
      return {
        ok: false,
        fen: currentFen(),
        announcement: 'You are at the end of this side line.',
      };
    }
    branchPly += 1;
    const redone = branchMoves[branchPly];
    return {
      ok: true,
      fen: currentFen(),
      announcement: cleanSpoken(
        'Stepping forward in the side line: ' + speakMove(redone) + '.',
      ),
    };
  }

  function saveCurrentLine() {
    if (!active || !branchMoves.length) return null;
    const endFen = currentFen();
    const snap = analysePosition(endFen);
    const firstMove = branchMoves[0];
    const summary = {
      id: savedLines.length + 1,
      mainPly,
      mainMoveNumber,
      firstMoveText: speakMove(firstMove),
      sequenceText: branchMoves.slice(0, branchPly + 1).map((m) => speakMove(m)).join(', then '),
      materialDiff: snap.core.material.diff,
      whiteKing: snap.core.kingSafety.w.status,
      blackKing: snap.core.kingSafety.b.status,
      hangingCount: snap.tactics.hanging.length,
    };
    const samePoint = savedLines.filter((l) => l.mainPly === mainPly && l.firstMoveText !== summary.firstMoveText);
    savedLines = [...samePoint.slice(-2), summary];
    return summary;
  }

  function compareLines() {
    if (active && branchMoves.length) saveCurrentLine();
    const relevant = savedLines.filter((l) => !active || l.mainPly === mainPly).slice(-3);
    if (relevant.length < 2) {
      return cleanSpoken(
        relevant.length === 1
          ? 'You have tested one side line so far, starting with ' + relevant[0].firstMoveText + '. Try a second candidate move from move ' + relevant[0].mainMoveNumber + ' to compare them.'
          : 'No side lines have been saved to compare yet. Start a variation and try two candidate moves.',
      );
    }
    const parts = relevant.map((line) => {
      const matNote = line.materialDiff === 0
        ? 'keeps material level'
        : line.materialDiff > 0
          ? 'leaves White ahead by ' + line.materialDiff + ' in material'
          : 'leaves Black ahead by ' + Math.abs(line.materialDiff) + ' in material';
      const tension = line.hangingCount > 0
        ? 'with sharp tactical tension still loose'
        : 'with calmer king shelter';
      return 'The line with ' + line.firstMoveText + ' ' + matNote + ', ' + tension;
    });
    return cleanSpoken(parts.join('; ') + '.');
  }

  function returnToMain() {
    if (!active) {
      return { ok: false, mainPly, mainFen, announcement: 'You are already on the main line.' };
    }
    if (branchMoves.length) saveCurrentLine();
    const returnPly = mainPly;
    const returnFen = mainFen;
    const returnMoveNum = mainMoveNumber;
    const chess = new Chess(returnFen);
    const turnText = colourWord(chess.turn()) + ' to play';
    active = false;
    branchMoves = [];
    branchFens = [];
    branchPly = -1;

    return {
      ok: true,
      mainPly: returnPly,
      mainFen: returnFen,
      announcement: cleanSpoken(
        'Back on the main line at move ' + returnMoveNum + ', ' + turnText + '.',
      ),
    };
  }

  function state() {
    return {
      active,
      mainPly,
      mainMoveNumber,
      mainFen,
      branchPly,
      branchLength: branchMoves.length,
      branchMoves: [...branchMoves],
      currentFen: currentFen(),
      savedLines: [...savedLines],
    };
  }

  return {
    enter,
    playMove,
    stepBack,
    stepForward,
    saveCurrentLine,
    compareLines,
    returnToMain,
    state,
  };
}
