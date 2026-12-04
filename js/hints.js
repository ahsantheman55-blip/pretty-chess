// The Hint button ladder. Each tap climbs one rung for the same position:
// 1 a sound on the square, 2 the square's name, 3 a first-person phrase,
// 4 the region. The move itself is a separate button, only on request.
import { Chess } from '../vendor/chess.js';

export const RUNGS = ['sound', 'square', 'phrase', 'region'];

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export const PHRASES = {
  invitation: ['Something could land here.', 'I would not mind a visitor.', 'I might be useful.', 'I would make a decent stop.'],
  warning: ['I would keep an eye on me.', 'I feel a bit lonely.', 'I am not as safe as I look.', 'I should not be left alone.'],
};

export function createHintLadder() {
  let key = null;
  let rung = -1;
  return {
    next(positionKey) {
      if (positionKey !== key) {
        key = positionKey;
        rung = -1;
      }
      if (rung < RUNGS.length - 1) rung += 1;
      else return { rung: RUNGS.length, name: 'done' };
      return { rung: rung + 1, name: RUNGS[rung] };
    },
    reset() { key = null; rung = -1; },
  };
}

// Choose the one square that speaks: a piece of the side to move in trouble
// (warning) first, otherwise the destination of Stockfish's best move (invitation).
export function chooseHintTarget(fen, bestMove) {
  let chess;
  try { chess = new Chess(fen); } catch { return null; }
  const side = chess.turn();
  const enemy = side === 'w' ? 'b' : 'w';
  let worst = null;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== side || cell.type === 'k') continue;
      const attackers = chess.attackers(cell.square, enemy);
      if (!attackers.length) continue;
      const defenders = chess.attackers(cell.square, side).length;
      const cheapest = Math.min(...attackers.map((sq) => VALUE[chess.get(sq).type]));
      const inTrouble = defenders === 0 || cheapest < VALUE[cell.type];
      if (inTrouble && (!worst || VALUE[cell.type] > worst.value)) worst = { square: cell.square, value: VALUE[cell.type] };
    }
  }
  if (worst) return { kind: 'warning', square: worst.square };
  if (bestMove && /^[a-h][1-8][a-h][1-8]/.test(bestMove)) return { kind: 'invitation', square: bestMove.slice(2, 4) };
  return null;
}

const RANK_WORDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];

export function regionFor(square) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  const wing = file <= 2 ? 'the queenside' : file >= 5 ? 'the kingside' : 'the centre';
  return `Look towards ${wing}, around the ${RANK_WORDS[rank - 1]} rank.`;
}

export function phraseFor(kind, seed = 0) {
  const list = PHRASES[kind] || PHRASES.invitation;
  return list[Math.abs(seed) % list.length];
}

export function hintText(step, target, seed = 0) {
  if (!target) return 'No clear hint here. The position is quiet.';
  const kindWord = target.kind === 'warning' ? 'a falling, muted tap, which is a warning' : 'a bounce, which is an invitation';
  switch (step.name) {
    case 'sound': return `Hint 1 of 4. Listen to the square: ${kindWord}.`;
    case 'square': return `Hint 2 of 4. The square is ${target.square}.`;
    case 'phrase': return `Hint 3 of 4. ${target.square} says: ${phraseFor(target.kind, seed)}`;
    case 'region': return `Hint 4 of 4. ${regionFor(target.square)}`;
    default: return 'That is all the hints for this position. Tap Tell me the move if you want it.';
  }
}
