// Chess Commentary Bot controller, natural-language voice/text command router,
// and spoken answer generator implementing all ten board-query categories,
// Play-Along Mode gradations, piece briefings, and line-exploration rules.
// Pure ES module with no DOM dependencies.

import { Chess } from '../vendor/chess.js';
import {
  PIECE_VALUES,
  analysePosition,
  assessFlanks,
  cleanSpoken,
  colourWord,
  detectRiskMoment,
  detectSelectiveShift,
  directAttackers,
  isLightSquare,
  legalMovesFromSquare,
  listPieces,
  opponentOf,
  pieceAttacks,
  pieceWord,
  rankCandidateMoves,
  speakMove,
  xrayAttackers,
} from './commentary-analysis.js';
import { createVariationStack, parseMoveInput } from './commentary-variations.js';

export const HELP_MODES = ['no-help', 'consult', 'full-guidance'];
export const VERBOSITY_MODES = ['brief', 'full'];

const MODE_LABELS = {
  'no-help': 'No-help mode',
  consult: 'Consult mode',
  'full-guidance': 'Full-guidance mode',
};

const PIECE_WORDS = {
  pawn: 'p',
  knight: 'n',
  night: 'n',
  horse: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
  king: 'k',
};

export function opponentStrengthSpeech(level) {
  const n = Math.max(1, Math.min(20, Math.round(Number(level) || 10)));
  if (n >= 20) return 'Level 20, full Stockfish strength';
  const approxElo = 700 + n * 110;
  const tier = n <= 4 ? 'gentle training partner'
    : n <= 9 ? 'casual club player'
      : n <= 14 ? 'strong club player'
        : 'master strength';
  return 'Level ' + n + ', ' + tier + ', about ' + approxElo + ' Elo';
}

export function resolveSquareOrPiece(chess, phrase, preferredColor = null) {
  if (!phrase) return null;
  const text = String(phrase).toLowerCase().trim();

  // 1. Direct square mention (e.g. "f6 knight", "what about c4", "e4")
  const sqMatches = text.match(/\b([a-h][1-8])\b/g);
  if (sqMatches && sqMatches.length) {
    // If piece type also mentioned, prefer the square that holds that piece
    const pieceType = Object.entries(PIECE_WORDS).find(([w]) => new RegExp('\\b' + w + '\\b').test(text))?.[1] || null;
    if (pieceType) {
      const exact = sqMatches.find((sq) => chess.get(sq)?.type === pieceType);
      if (exact) return exact;
    }
    return sqMatches[0];
  }

  // 2. Named piece without square (e.g. "my dark-squared bishop", "white queen", "queenside rook")
  const pieceType = Object.entries(PIECE_WORDS).find(([w]) => new RegExp('\\b' + w + '\\b').test(text))?.[1] || null;
  if (!pieceType) return null;

  let color = null;
  if (/\bwhite\b/.test(text)) color = 'w';
  else if (/\bblack\b/.test(text)) color = 'b';
  else if (/\b(my|our)\b/.test(text)) color = preferredColor || chess.turn();
  else if (/\b(their|opponent|enemy|his|her)\b/.test(text)) color = opponentOf(preferredColor || chess.turn());
  else color = preferredColor || chess.turn();

  let candidates = listPieces(chess, color).filter((p) => p.type === pieceType);
  if (!candidates.length) {
    candidates = listPieces(chess).filter((p) => p.type === pieceType);
  }
  if (!candidates.length) return null;

  if (/\bdark[- ]?squared\b/.test(text)) {
    const dark = candidates.find((p) => !isLightSquare(p.square));
    if (dark) return dark.square;
  }
  if (/\blight[- ]?squared\b/.test(text)) {
    const light = candidates.find((p) => isLightSquare(p.square));
    if (light) return light.square;
  }
  if (/\bqueenside\b/.test(text)) {
    const qs = candidates.find((p) => 'abcd'.includes(p.square[0]));
    if (qs) return qs.square;
  }
  if (/\bkingside\b/.test(text)) {
    const ks = candidates.find((p) => 'efgh'.includes(p.square[0]));
    if (ks) return ks.square;
  }

  return candidates[0].square;
}

function formatList(items) {
  if (!items.length) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return items[0] + ' and ' + items[1];
  return items.slice(0, -1).join(', ') + ', and ' + items[items.length - 1];
}

function trimByVerbosity(sentences, verbosity) {
  const clean = sentences.map(cleanSpoken).filter(Boolean);
  if (verbosity === 'brief') return clean.slice(0, 2).join(' ');
  return clean.slice(0, 5).join(' ');
}

export function createCommentaryBot(initial = {}) {
  const variations = createVariationStack();
  const state = {
    helpMode: HELP_MODES.includes(initial.helpMode) ? initial.helpMode : 'consult',
    verbosity: VERBOSITY_MODES.includes(initial.verbosity) ? initial.verbosity : 'brief',
    quietMode: Boolean(initial.quietMode),
    opponentStrength: Number(initial.opponentStrength) || 10,
    playAlongActive: Boolean(initial.playAlongActive),
    userColor: initial.userColor === 'b' ? 'b' : 'w',
    selectedSquare: null,
  };

  function getState() {
    return { ...state, variation: variations.state() };
  }

  function setHelpMode(mode) {
    if (!HELP_MODES.includes(mode)) return 'Unknown help mode.';
    state.helpMode = mode;
    return cleanSpoken(MODE_LABELS[mode] + ' active.');
  }

  function setVerbosity(mode) {
    if (!VERBOSITY_MODES.includes(mode)) return 'Unknown pacing mode.';
    state.verbosity = mode;
    return mode === 'brief' ? 'Brief mode active.' : 'Full mode active.';
  }

  function setQuietMode(on) {
    state.quietMode = Boolean(on);
    return state.quietMode ? 'Quiet mode on. Unprompted alerts are muted.' : 'Quiet mode off. I will flag sharp turning points.';
  }

  function setOpponentStrength(level) {
    const n = Math.max(1, Math.min(20, Math.round(Number(level) || 10)));
    state.opponentStrength = n;
    return opponentStrengthSpeech(n) + '.';
  }

  function setPlayAlong(active, color = null) {
    state.playAlongActive = Boolean(active);
    if (color === 'w' || color === 'b') state.userColor = color;
    if (!state.playAlongActive) return 'Play-Along opponent paused.';
    return cleanSpoken(
      'Play-Along Mode active as ' + colourWord(state.userColor) +
      ' in ' + MODE_LABELS[state.helpMode] + ', against ' + opponentStrengthSpeech(state.opponentStrength) + '.',
    );
  }

  // ---- Section 4.1: Position Description (5 spoken beats) ----
  function describePosition(fen) {
    const snap = analysePosition(fen);
    const { core, tactics, endgame, opening, phase } = snap;
    const flanks = assessFlanks(snap.chess);
    const turn = colourWord(snap.chess.turn());

    // 1. Atmosphere and initiative
    const mat = core.material.diff;
    const matLine = mat === 0
      ? 'Material is level'
      : mat > 0
        ? 'White leads by ' + mat + ' in material'
        : 'Black leads by ' + Math.abs(mat) + ' in material';
    const initiative = core.tempo.inCheck
      ? turn + ' is in check, with sharp forcing pressure on the board.'
      : core.activity.diff >= 6
        ? 'White holds the freer initiative in this ' + phase + ', and ' + matLine.toLowerCase() + '.'
        : core.activity.diff <= -6
          ? 'Black holds the freer initiative in this ' + phase + ', and ' + matLine.toLowerCase() + '.'
          : 'This ' + phase + ' is finely balanced, with ' + turn + ' to play and ' + matLine.toLowerCase() + '.';

    // 2. King safety for both sides
    const kings = 'White king on ' + core.kingSafety.w.square + ' is ' + core.kingSafety.w.status +
      ', while Black king on ' + core.kingSafety.b.square + ' is ' + core.kingSafety.b.status + '.';

    // 3. Main battleground
    const battleground = 'The main battleground right now is the ' + flanks.mainBattleground + '.';

    // 4. Most active, strained, or loose pieces
    let notable = '';
    if (tactics.hanging.length) {
      const h = tactics.hanging[0];
      notable = 'The sharpest strain sits on the ' + colourWord(h.piece.color) + ' ' + pieceWord(h.piece.type) +
        ' at ' + h.piece.square + ', which is ' + h.severity + '.';
    } else if (tactics.pins.length) {
      const pin = tactics.pins[0];
      notable = 'A pin binds the ' + colourWord(pin.pinned.color) + ' ' + pieceWord(pin.pinned.type) +
        ' on ' + pin.pinned.square + ' against the ' + pieceWord(pin.behind.type) + ' on ' + pin.behind.square + '.';
    } else if (endgame.opposition) {
      notable = endgame.opposition.description;
    } else if (opening.isOpening) {
      notable = 'Development stands at ' + opening.developed.w + ' minor pieces out for White and ' +
        opening.developed.b + ' for Black.';
    } else {
      notable = 'Both armies are manoeuvring for open corridors and stronger posts.';
    }

    // 5. Central question
    const question = endgame.isEndgame
      ? 'The central question is whose king and passed pawns can seize the key squares first.'
      : tactics.hanging.length || tactics.forks.length
        ? 'The central question is whether the immediate tactical tension can be resolved cleanly.'
        : 'The central question is which side can open the right line without loosening its own king.';

    return trimByVerbosity([initiative, kings, battleground, notable, question], state.verbosity);
  }

  // ---- Section 4.5: Piece-Selection Briefing ----
  function pieceBriefing(fen, square) {
    const snap = analysePosition(fen);
    const { chess, tactics } = snap;
    state.selectedSquare = square;
    const piece = chess.get(square);

    if (!piece) {
      const wAtks = directAttackers(chess, square, 'w');
      const bAtks = directAttackers(chess, square, 'b');
      const control = wAtks.length > bAtks.length
        ? 'White controls ' + square + ' more heavily'
        : bAtks.length > wAtks.length
          ? 'Black controls ' + square + ' more heavily'
          : 'control of ' + square + ' is contested';
      return cleanSpoken(
        square + ' is empty, and ' + control + ', with ' +
        wAtks.length + ' White and ' + bAtks.length + ' Black pieces eyeing it.',
      );
    }

    const colorName = colourWord(piece.color);
    const pName = pieceWord(piece.type);
    const enemy = opponentOf(piece.color);
    const legal = legalMovesFromSquare(chess, square);

    // 1. Current square and posture
    const pin = tactics.pins.find((p) => p.pinned.square === square);
    const hang = tactics.hanging.find((h) => h.piece.square === square);
    const overloaded = tactics.overloaded.find((o) => o.defender.square === square);

    let posture = legal.length >= 6 ? 'active and mobile' : legal.length >= 3 ? 'steadily posted' : 'rather cramped';
    if (pin) posture = 'pinned to the ' + pieceWord(pin.behind.type) + ' on ' + pin.behind.square;
    else if (hang) posture = 'loose and ' + hang.severity;
    else if (piece.type === 'k') posture = snap.core.kingSafety[piece.color].status;

    const line1 = 'The ' + colorName + ' ' + pName + ' stands on ' + square + ', looking ' + posture + '.';

    // 2. What it attacks and defends
    const rawTargets = pieceAttacks(chess, square);
    const attackedEnemies = [];
    const defendedFriends = [];
    for (const sq of rawTargets) {
      const occ = chess.get(sq);
      if (!occ) continue;
      if (occ.color === enemy) attackedEnemies.push(pieceWord(occ.type) + ' on ' + sq);
      else if (occ.color === piece.color) defendedFriends.push(pieceWord(occ.type) + ' on ' + sq);
    }

    const atkPart = attackedEnemies.length
      ? 'It attacks the ' + formatList(attackedEnemies.slice(0, 3))
      : 'It does not directly attack an enemy piece right now';
    const defPart = defendedFriends.length
      ? ', and defends the ' + formatList(defendedFriends.slice(0, 3)) + '.'
      : ', with no direct defensive duty to an ally.';
    const line2 = atkPart + defPart;

    // 3. Candidate destination squares (respecting Play-Along gradation!)
    let line3 = '';
    if (!legal.length) {
      line3 = 'It currently has no legal destination squares.';
    } else if (state.helpMode === 'no-help') {
      const reach = [...new Set(legal.map((m) => m.to))].slice(0, 4);
      line3 = 'Its legal reach includes ' + formatList(reach) + '.';
    } else {
      const ranked = legal
        .map((m) => ({
          m,
          score: (m.captured ? 30 + PIECE_VALUES[m.captured] * 10 : 0) +
            (m.san.includes('+') ? 20 : 0) +
            (['d4', 'e4', 'd5', 'e5'].includes(m.to) ? 12 : 0),
        }))
        .sort((a, b) => b.score - a.score);
      const topDest = [...new Set(ranked.map((r) => r.m.to))].slice(0, 3);
      line3 = 'Its most meaningful destination squares are ' + formatList(topDest) + '.';
    }

    // 4. Selective-speech turning point check
    const hasTension = Boolean(pin || hang || overloaded || attackedEnemies.some((a) => /queen|rook|king/.test(a)));
    const lines = [line1, line2];
    if (state.verbosity === 'full' || hasTension) lines.push(line3);
    if (hasTension && !state.quietMode) {
      lines.push('Would you like to think about analysing this?');
    }

    return cleanSpoken(lines.join(' '));
  }

  // ---- Section 6.1: Danger Queries ----
  function answerDanger(fen, targetSquare) {
    const snap = analysePosition(fen);
    const { chess, tactics } = snap;
    const sq = targetSquare || state.selectedSquare || findDefaultFocusSquare(chess, state.userColor);
    const piece = chess.get(sq);
    const side = piece ? piece.color : chess.turn();
    const enemy = opponentOf(side);

    const attackers = directAttackers(chess, sq, enemy);
    const defenders = directAttackers(chess, sq, side);
    const xrays = xrayAttackers(chess, sq, enemy);
    const pin = tactics.pins.find((p) => p.pinned.square === sq);
    const overloaded = tactics.overloaded.find((o) => o.targets.some((t) => t.square === sq));

    let verdict = 'Safe for now on ' + sq + '.';
    const pieceVal = piece ? PIECE_VALUES[piece.type] : 1;
    const cheapest = attackers.length ? Math.min(...attackers.map((a) => (a.type === 'k' ? 10 : PIECE_VALUES[a.type]))) : 99;
    if (attackers.length > 0 && (defenders.length === 0 || cheapest < pieceVal || attackers.length > defenders.length)) {
      verdict = 'In real danger on ' + sq + '.';
    } else if (attackers.length > 0 || xrays.length > 0 || pin) {
      verdict = 'Under pressure on ' + sq + '.';
    }

    const atkLine = attackers.length
      ? 'Attacked directly by ' + formatList(attackers.map((a) => colourWord(a.color) + ' ' + pieceWord(a.type) + ' on ' + a.square)) +
        (xrays.length ? ', with x-ray pressure behind from ' + pieceWord(xrays[0].attacker.type) + ' on ' + xrays[0].attacker.square : '') +
        (pin ? ', and pinned to the ' + pieceWord(pin.behind.type) + ' on ' + pin.behind.square : '') + '.'
      : 'No enemy piece attacks ' + sq + ' directly' +
        (xrays.length ? ', though a ' + pieceWord(xrays[0].attacker.type) + ' on ' + xrays[0].attacker.square + ' x-rays the line.' : '.');

    const defLine = defenders.length
      ? 'Defended by ' + formatList(defenders.map((d) => pieceWord(d.type) + ' on ' + d.square)) +
        (overloaded ? ', though ' + pieceWord(overloaded.defender.type) + ' on ' + overloaded.defender.square + ' is overloaded.' : '.')
      : 'It currently has no friendly defender.';

    let remedy = '';
    if (state.helpMode === 'no-help') {
      remedy = 'In No-help mode I am leaving the defensive choice entirely to you.';
    } else if (piece && attackers.length > 0) {
      const escapes = legalMovesFromSquare(chess, sq).filter((m) => {
        const clone = new Chess(fen);
        if (clone.turn() === piece.color) {
          clone.move(m);
          return directAttackers(clone, m.to, enemy).length === 0;
        }
        return true;
      });
      remedy = escapes.length
        ? 'Practical escape squares include ' + formatList([...new Set(escapes.map((e) => e.to))].slice(0, 3)) + ', or reinforce ' + sq + ' with another defender.'
        : 'It has no clean retreat square, so look to block the line, counter-attack, or add another defender.';
    }

    return trimByVerbosity([verdict, atkLine, defLine, remedy], state.verbosity);
  }

  // ---- Section 6.2: Strength Queries ----
  function answerStrength(fen, targetSquare) {
    const snap = analysePosition(fen);
    const { chess, strategy, tactics } = snap;
    const sq = targetSquare || state.selectedSquare || findDefaultFocusSquare(chess, state.userColor);
    const piece = chess.get(sq);

    if (!piece) {
      const wAtks = directAttackers(chess, sq, 'w').length;
      const bAtks = directAttackers(chess, sq, 'b').length;
      return cleanSpoken(
        sq + ' is an empty square controlled by ' + wAtks + ' White and ' + bAtks +
        ' Black pieces. Anchoring a minor piece there with pawn support would turn it into a lasting strongpoint.',
      );
    }

    const legal = legalMovesFromSquare(chess, sq);
    const outpost = strategy.outposts[piece.color].find((o) => o.square === sq);
    const hang = tactics.hanging.find((h) => h.piece.square === sq);
    const flanks = assessFlanks(chess);

    const rating = hang
      ? 'The ' + colourWord(piece.color) + ' ' + pieceWord(piece.type) + ' on ' + sq + ' is strained right now because it is ' + hang.severity + '.'
      : outpost
        ? 'The ' + colourWord(piece.color) + ' ' + pieceWord(piece.type) + ' on ' + sq + ' is thriving on a genuine outpost.'
        : legal.length >= 6
          ? 'The ' + colourWord(piece.color) + ' ' + pieceWord(piece.type) + ' on ' + sq + ' is doing very well, enjoying wide scope.'
          : legal.length >= 3
            ? 'The ' + colourWord(piece.color) + ' ' + pieceWord(piece.type) + ' on ' + sq + ' is doing solid, steady work.'
            : 'The ' + colourWord(piece.color) + ' ' + pieceWord(piece.type) + ' on ' + sq + ' is rather boxed in and needs a livelier post.';

    const relevance = 'With the main fight on the ' + flanks.mainBattleground + ', this piece matters most when it influences central corridors or supports that wing.';
    const challenge = 'The opponent can neutralise it by trading it off or pushing a neighbouring pawn to challenge ' + sq + '.';
    const preserve = state.helpMode === 'no-help'
      ? 'Keeping its pawn support firm and its lines open is the key structural theme.'
      : 'To keep or upgrade its influence, maintain pawn backing on ' + sq + ' or steer it toward an open file or central square.';

    return trimByVerbosity([rating, relevance, challenge, preserve], state.verbosity);
  }

  // ---- Section 6.3: Flank Comparison Queries ----
  function answerFlanks(fen) {
    const snap = analysePosition(fen);
    const flanks = assessFlanks(snap.chess);
    const { queenside, kingside, mainBattleground } = flanks;

    const qLead = queenside.whiteWeight > queenside.blackWeight + 2 ? 'White has the heavier presence on the queenside'
      : queenside.blackWeight > queenside.whiteWeight + 2 ? 'Black has the heavier presence on the queenside'
        : 'the queenside is fairly even in weight';
    const kLead = kingside.whiteWeight > kingside.blackWeight + 2 ? 'White holds the heavier presence on the kingside'
      : kingside.blackWeight > kingside.whiteWeight + 2 ? 'Black holds the heavier presence on the kingside'
        : 'the kingside is evenly contested';

    const qLine = 'From White perspective on the queenside, ' + qLead + ', with ' + queenside.whiteCount + ' White and ' + queenside.blackCount + ' Black units there.';
    const kLine = 'On the kingside, ' + kLead + ', with ' + kingside.whiteCount + ' White and ' + kingside.blackCount + ' Black units.';
    const mainLine = 'The main fight currently sits on the ' + mainBattleground + '.';
    const revive = mainBattleground === 'kingside'
      ? 'To wake up the quieter queenside, look for a pawn break on the c or b file or a rook swing to an open queenside corridor.'
      : 'To revive the quieter kingside, bring a rook or minor piece across via the third or fourth rank while keeping king shelter intact.';

    return trimByVerbosity([qLine, kLine, mainLine, revive], state.verbosity);
  }

  // ---- Section 6.4: Plan Queries ----
  function answerPlan(fen, targetSquare) {
    const snap = analysePosition(fen);
    const { chess, strategy } = snap;
    const sq = targetSquare || state.selectedSquare || findDefaultFocusSquare(chess, state.userColor);
    const piece = chess.get(sq);

    if (!piece) {
      return trimByVerbosity([
        'For the square ' + sq + ', the goal is to secure lasting control with pawns and minor pieces.',
        'Clear enemy defenders eyeing ' + sq + ' before landing a knight or rook there.',
      ], state.verbosity);
    }

    const color = piece.color;
    const pName = pieceWord(piece.type);
    const openFiles = strategy.structure.openFiles;
    const outposts = strategy.outposts[color];

    let goal = 'aim the ' + pName + ' on ' + sq + ' toward the centre and the most active open lines.';
    if (piece.type === 'r' && openFiles.length) {
      goal = 'steer the rook from ' + sq + ' onto the open ' + openFiles[0] + ' file to contest the corridor and reach the seventh rank.';
    } else if (piece.type === 'n' && outposts.length) {
      goal = 'route the knight from ' + sq + ' toward the outpost on ' + outposts[0].square + '.';
    } else if (piece.type === 'b') {
      goal = 'open the long ' + (isLightSquare(sq) ? 'light-squared' : 'dark-squared') + ' diagonal so the bishop on ' + sq + ' cuts across the board.';
    } else if (piece.type === 'p') {
      goal = 'prepare a timely advance from ' + sq + ' once friendly pieces stand behind it.';
    }

    const legal = legalMovesFromSquare(chess, sq);
    const route = legal.length
      ? 'An immediate step along the way is via ' + formatList([...new Set(legal.map((m) => m.to))].slice(0, 2)) + '.'
      : 'Right now friendly or enemy units block every square around ' + sq + '.';

    const enemy = opponentOf(color);
    const blockers = directAttackers(chess, sq, enemy);
    const obstacle = blockers.length
      ? 'The main obstacles in the way are ' + formatList(blockers.map((b) => pieceWord(b.type) + ' on ' + b.square)) + '.'
      : 'The main barrier is pawn congestion along the route, so trade or nudge obstructing pawns first.';

    return trimByVerbosity(['Your plan should ' + goal, route, obstacle], state.verbosity);
  }

  // ---- Section 6.5: Move-Candidate Queries ----
  function answerCandidates(fen, engineResult = null) {
    if (state.helpMode === 'no-help') {
      const snap = analysePosition(fen);
      return cleanSpoken(
        'No-help mode is active, so I will not suggest candidate moves. ' +
        'As a positional fact, ' + colourWord(snap.chess.turn()) + ' has ' +
        snap.chess.moves().length + ' legal moves, and the main battleground is the ' +
        assessFlanks(snap.chess).mainBattleground + '. Say Consult mode or Full-guidance mode if you want move ideas.',
      );
    }

    const chess = new Chess(fen);
    const ranked = rankCandidateMoves(chess, 3);
    if (!ranked.length) return 'There are no legal moves in this position.';

    const lines = [];
    // If Stockfish supplied a bestMove in full-guidance or consult, lead with it!
    let topSan = null;
    if (engineResult && engineResult.bestMove) {
      const engMove = parseMoveInput(chess, engineResult.bestMove);
      if (engMove) {
        topSan = engMove.san;
        const leadVerb = state.helpMode === 'full-guidance' ? 'My top recommendation is ' : 'The strongest candidate is ';
        lines.push(leadVerb + speakMove(engMove) + ', backed by concrete calculation to sharpen your position.');
      }
    }

    const filtered = ranked.filter((r) => r.move.san !== topSan);
    const list = topSan ? filtered.slice(0, 2) : filtered.slice(0, 3);

    list.forEach((item, idx) => {
      const prefix = !topSan && idx === 0
        ? (state.helpMode === 'full-guidance' ? 'My top recommendation is ' : 'Top candidate is ')
        : idx === 0 || (topSan && idx === 0)
          ? 'A second candidate is '
          : 'A third option is ';
      lines.push(prefix + speakMove(item.move) + ', a ' + item.character + ' choice that ' + item.reason + '.');
    });

    lines.push('You can always override and play any legal move you prefer.');
    return trimByVerbosity(lines, state.verbosity);
  }

  // ---- Section 6.6: Consequence Queries ----
  function answerConsequence(fen, moveInput, engineResult = null) {
    if (state.helpMode === 'no-help') {
      return cleanSpoken(
        'Evaluating intended moves is switched off in No-help mode. ' +
        'Say Consult mode if you would like a full breakdown of pros, cons, and the opponent reply.',
      );
    }

    const chess = new Chess(fen);
    const parsed = parseMoveInput(chess, moveInput);
    if (!parsed) {
      return cleanSpoken('I could not match ' + (moveInput || 'that move') + ' to a legal move in this position.');
    }

    const risk = detectRiskMoment(chess, parsed);
    const after = new Chess(fen);
    const played = after.move(parsed);

    const immediate = 'Playing ' + speakMove(played) +
      (played.captured ? ' captures the ' + pieceWord(played.captured) + ' on ' + played.to : ' moves the ' + pieceWord(played.piece) + ' to ' + played.to) +
      (after.isCheckmate() ? ' and delivers checkmate immediately.' : after.inCheck() ? ' with check.' : '.');

    if (after.isCheckmate()) return cleanSpoken(immediate);

    const oppRanked = rankCandidateMoves(after, 2);
    const oppBest = oppRanked[0];
    const oppReply = oppBest
      ? 'The most testing reply for ' + colourWord(after.turn()) + ' is ' + speakMove(oppBest.move) + ', which ' + oppBest.reason + '.'
      : colourWord(after.turn()) + ' has no strong forcing reply.';

    // Short 2-ply follow-up check
    let verdict = 'On balance, the trade-off looks playable if you follow through actively.';
    const enemy = opponentOf(played.color);
    const atks = directAttackers(after, played.to, enemy);
    const defs = directAttackers(after, played.to, played.color);

    if (risk && risk.kind === 'sacrifice') {
      verdict = 'Knife-edge risk: it ' + risk.upside + ', but ' + risk.danger + '.';
    } else if (atks.length > 0 && defs.length === 0 && PIECE_VALUES[played.piece] >= 3) {
      verdict = 'Caution: that leaves your ' + pieceWord(played.piece) + ' on ' + played.to + ' undefended, so the trade-off favours the opponent.';
    } else if (risk && risk.kind === 'king-shelter') {
      verdict = 'Trade-off: it ' + risk.upside + ', though it ' + risk.danger + '.';
    } else if (played.captured && atks.length <= defs.length) {
      verdict = 'The trade-off favours you cleanly without handing back free counterplay.';
    }

    const closing = state.helpMode === 'consult'
      ? 'The final decision is entirely yours.'
      : '';

    return trimByVerbosity([immediate, oppReply, verdict, closing], state.verbosity);
  }

  // ---- Section 6.7: Piece-Role Queries ----
  function answerPieceRole(fen, targetSquare) {
    const snap = analysePosition(fen);
    const { chess, tactics } = snap;
    const sq = targetSquare || state.selectedSquare || findDefaultFocusSquare(chess, state.userColor);
    const piece = chess.get(sq);
    if (!piece) return cleanSpoken(sq + ' is currently empty, so no piece holds a role there.');

    const enemy = opponentOf(piece.color);
    const rawTargets = pieceAttacks(chess, sq);
    const enemyTargets = rawTargets.filter((t) => chess.get(t)?.color === enemy);
    const friendlyTargets = rawTargets.filter((t) => chess.get(t)?.color === piece.color);
    const legal = legalMovesFromSquare(chess, sq);

    // Check if blockading an enemy pawn
    const aheadRank = piece.color === 'w' ? Number(sq[1]) + 1 : Number(sq[1]) - 1;
    const aheadSq = aheadRank >= 1 && aheadRank <= 8 ? sq[0] + String(aheadRank) : null;
    const aheadPiece = aheadSq ? chess.get(aheadSq) : null;
    const isBlockader = aheadPiece && aheadPiece.color === enemy && aheadPiece.type === 'p';

    let job = 'reserve';
    if (isBlockader) job = 'blockader';
    else if (enemyTargets.length >= 2 || (enemyTargets.length >= 1 && piece.type !== 'k')) job = 'attacker';
    else if (friendlyTargets.length >= 2) job = 'defender';
    else if (['c4', 'd4', 'e4', 'f4', 'c5', 'd5', 'e5', 'f5'].includes(sq)) job = 'space-claimer';

    const pinned = tactics.pins.some((p) => p.pinned.square === sq);
    const earningKeep = !pinned && (legal.length >= 3 || job === 'blockader' || job === 'defender');

    const line1 = 'The ' + colourWord(piece.color) + ' ' + pieceWord(piece.type) + ' on ' + sq + ' serves primarily as a ' + job + '.';
    const line2 = earningKeep
      ? 'It is earning its keep right now.'
      : 'Candidly, it is not fulfilling that job well at the moment.';
    const line3 = pinned
      ? 'A pin is tying it down, so break the pin before asking more of it.'
      : earningKeep
        ? 'Keep it coordinated with neighbouring pieces so its work lasts.'
        : 'Limited mobility is holding it back; reroute it toward a central post or an open file.';

    return trimByVerbosity([line1, line2, line3], state.verbosity);
  }

  // ---- Section 6.8: Time and Phase Queries ----
  function answerTimePhase(fen) {
    const snap = analysePosition(fen);
    const { core, tactics, endgame } = snap;
    const side = snap.chess.turn();
    const enemy = opponentOf(side);

    let mode = 'manoeuvring';
    let why = 'neither king is in immediate peril and the pawn skeleton is still closed enough for slow improvement';
    let urgency = 'The clock on the position is calm, giving you time to regroup.';
    let trap = 'The main trap is lunging into a premature attack that weakens your own structure.';

    const ownDanger = core.tempo.inCheck ||
      core.kingSafety[side].status === 'exposed and under real pressure' ||
      tactics.hanging.some((h) => h.piece.color === side);

    const enemyDanger = core.kingSafety[enemy].status === 'exposed and under real pressure' ||
      tactics.hanging.some((h) => h.piece.color === enemy) ||
      tactics.forks.length > 0;

    const lead = side === 'w' ? core.material.diff : -core.material.diff;

    if (ownDanger) {
      mode = 'defence';
      why = 'your own king shelter or loose material is under direct pressure';
      urgency = 'Urgency is high: answer the concrete threat before starting any side plan.';
      trap = 'The main trap is ignoring the opponent threat to chase a slow manoeuvre.';
    } else if (enemyDanger) {
      mode = 'attack';
      why = colourWord(enemy) + ' has exposed targets or tactical looseness you can strike right now';
      urgency = 'Urgency is sharp: move with tempo before the opponent consolidates.';
      trap = 'The main trap is playing too quietly and letting the opponent shore up their king.';
    } else if (lead >= 2 || (endgame.isEndgame && lead >= 1)) {
      mode = 'simplification';
      why = 'you hold a concrete material advantage that becomes decisive once enemy counterplay is traded off';
      urgency = 'Steady urgency: seek clean exchanges without creating fresh weaknesses.';
      trap = 'The main trap is inviting unnecessary complications that hand the opponent tactical chances.';
    }

    return trimByVerbosity([
      'Right now the position calls for ' + mode + '.',
      'The board demands it because ' + why + '.',
      urgency,
      trap,
    ], state.verbosity);
  }

  // ---- Section 6.9: King-Safety and Opponent-Threat Queries ----
  function answerKingSafety(fen) {
    const snap = analysePosition(fen);
    const { core, tactics } = snap;
    const side = snap.chess.turn();
    const enemy = opponentOf(side);

    const myKing = core.kingSafety[side];
    const oppKing = core.kingSafety[enemy];

    const verdict = colourWord(side) + ' king on ' + myKing.square + ' is ' + myKing.status +
      ' with ' + myKing.shieldPawns + ' shield pawns, while ' + colourWord(enemy) +
      ' king on ' + oppKing.square + ' is ' + oppKing.status + '.';

    const ownHanging = tactics.hanging.find((h) => h.piece.color === side);
    let threat = 'The opponent has no immediate one-move knockout threat, though you should watch open lines near your king.';
    let immediate = 'It can be met flexibly while improving your pieces.';

    if (core.tempo.inCheck) {
      threat = colourWord(enemy) + ' has put your king in direct check.';
      immediate = 'This demands an immediate answer.';
    } else if (ownHanging) {
      threat = 'The sharpest concrete threat is against your ' + pieceWord(ownHanging.piece.type) +
        ' on ' + ownHanging.piece.square + ', which is ' + ownHanging.severity + '.';
      immediate = 'That needs an immediate answer.';
    } else if (myKing.backRankWeak) {
      threat = 'Your back rank is tight with no luft, leaving a back-rank check motif in the air.';
      immediate = 'Creating breathing room soon is wise before heavy pieces invade.';
    }

    return trimByVerbosity([verdict, threat, immediate], state.verbosity);
  }

  // ---- Section 6.10: Pawn-Structure and Breakthrough Queries ----
  function answerPawnStructure(fen) {
    const snap = analysePosition(fen);
    const st = snap.strategy.structure;

    const wBreaks = st.breaks.w.slice(0, 2).map((b) => b.to);
    const bBreaks = st.breaks.b.slice(0, 2).map((b) => b.to);
    const breakLine = 'Key pawn breaks: ' +
      (wBreaks.length ? 'White can look at ' + formatList(wBreaks) : 'White has no immediate lever') +
      ', and ' +
      (bBreaks.length ? 'Black can look at ' + formatList(bBreaks) : 'Black has no immediate lever') + '.';

    const wWeak = st.weakPawns.w.slice(0, 2).map((w) => w.square + ' (' + w.reason + ')');
    const bWeak = st.weakPawns.b.slice(0, 2).map((w) => w.square + ' (' + w.reason + ')');
    const weakLine = (wWeak.length || bWeak.length)
      ? 'Structural targets sit on ' + formatList([...wWeak.map((x) => 'White ' + x), ...bWeak.map((x) => 'Black ' + x)]) + '.'
      : 'Both pawn skeletons are currently compact with no isolated or doubled pawns.';

    const opener = snap.core.activity.diff >= 3
      ? 'White pieces stand to gain most if the centre opens.'
      : snap.core.activity.diff <= -3
        ? 'Black pieces stand to gain most if the centre opens.'
        : 'Both sides have roughly comparable piece activity if the centre opens.';

    const passedAll = [...st.passedPawns.w.map((s) => 'White on ' + s), ...st.passedPawns.b.map((s) => 'Black on ' + s)];
    const passedLine = passedAll.length
      ? 'Passed pawns to watch: ' + formatList(passedAll.slice(0, 3)) + '.'
      : 'No passed-pawn race has broken out yet.';

    return trimByVerbosity([breakLine, weakLine, opener, passedLine], state.verbosity);
  }

  // ---- Move Narration (Forward, Backward, Selective Speech) ----
  function narrateMainMove(prevFen, nextFen, moveObj, direction = 'forward', evalDeltaCp = null) {
    if (direction === 'backward') {
      const movedText = moveObj ? speakMove(moveObj) : 'the last move';
      return {
        speak: !state.quietMode,
        text: cleanSpoken('Stepping back before ' + movedText + '; the tension is still coiled and both choices are open again.'),
      };
    }

    const shift = detectSelectiveShift(prevFen, nextFen, moveObj, evalDeltaCp);
    if (!shift.interesting) {
      return { speak: false, text: '' };
    }
    return {
      speak: !state.quietMode,
      text: cleanSpoken(shift.line + ' ' + shift.offer),
    };
  }

  // ---- Play-Along Opponent Move Selection ----
  function chooseOpponentMove(fen, engineResult = null) {
    const chess = new Chess(fen);
    const legal = chess.moves({ verbose: true });
    if (!legal.length) return null;

    let chosen = null;
    if (engineResult && engineResult.bestMove && state.opponentStrength >= 14) {
      chosen = parseMoveInput(chess, engineResult.bestMove);
    }

    if (!chosen) {
      const ranked = rankCandidateMoves(chess, Math.min(6, legal.length));
      if (state.opponentStrength >= 12) {
        chosen = ranked[0].move;
      } else if (state.opponentStrength >= 6) {
        const pool = ranked.slice(0, Math.min(3, ranked.length));
        chosen = pool[Math.floor(Math.random() * pool.length)].move;
      } else {
        const pool = ranked.slice(0, Math.min(5, ranked.length));
        chosen = pool[Math.floor(Math.random() * pool.length)].move;
      }
    }

    const prevFen = fen;
    const played = chess.move(chosen);
    const nextFen = chess.fen();
    const shift = detectSelectiveShift(prevFen, nextFen, played, null);

    const announcement = shift.interesting && !state.quietMode
      ? cleanSpoken('I play ' + speakMove(played) + '. ' + shift.line + ' ' + shift.offer)
      : cleanSpoken('I play ' + speakMove(played) + '.');

    return { move: played, fen: nextFen, announcement };
  }

  // ---- Natural-Language Voice / Text Command Router ----
  function handleCommand(rawCommand, context = {}) {
    const cmd = String(rawCommand || '').trim();
    if (!cmd) {
      return { text: 'Say or type a square, piece, move, or chess question.', queryType: 'empty' };
    }

    const lower = cmd.toLowerCase();
    const fen = variations.state().active ? variations.state().currentFen : (context.fen || new Chess().fen());
    const mainPly = typeof context.ply === 'number' ? context.ply : -1;
    const engineResult = context.engineResult || null;
    const chess = new Chess(fen);

    // 1. Mode switches
    if (/\bno[- ]?help(?:\s+mode)?\b/.test(lower)) {
      return { text: setHelpMode('no-help'), queryType: 'mode', modeChanged: true };
    }
    if (/\bconsult(?:\s+mode)?\b/.test(lower)) {
      return { text: setHelpMode('consult'), queryType: 'mode', modeChanged: true };
    }
    if (/\bfull[- ]?guidance(?:\s+mode)?\b/.test(lower)) {
      return { text: setHelpMode('full-guidance'), queryType: 'mode', modeChanged: true };
    }
    if (/\bbrief(?:\s+mode)?\b/.test(lower)) {
      return { text: setVerbosity('brief'), queryType: 'mode', modeChanged: true };
    }
    if (/\bfull(?:\s+mode)?\b/.test(lower) && !/guidance/.test(lower)) {
      return { text: setVerbosity('full'), queryType: 'mode', modeChanged: true };
    }
    if (/\bquiet(?:\s+mode)?\b/.test(lower)) {
      return { text: setQuietMode(true), queryType: 'mode', modeChanged: true };
    }
    if (/\b(unmute|loud|alerts?\s+on)\b/.test(lower)) {
      return { text: setQuietMode(false), queryType: 'mode', modeChanged: true };
    }

    // 2. Variation / Branching commands
    if (/\b(return|back)\s+to\s+(the\s+)?main\s*(line|game)\b|\bexit\s+variation\b/.test(lower)) {
      const res = variations.returnToMain();
      return { text: res.announcement, queryType: 'variation-return', action: 'variation-return', result: res };
    }
    if (/\bcompare\s+(the\s+)?lines?\b/.test(lower)) {
      return { text: variations.compareLines(), queryType: 'variation-compare' };
    }
    if (/\b(start|enter|new)\s+(a\s+)?(variation|side\s*line|branch)\b/.test(lower)) {
      const res = variations.enter({ ply: mainPly, fen: context.mainFen || fen });
      return { text: res.announcement, queryType: 'variation-enter', action: 'variation-enter', result: res };
    }
    const tryMatch = lower.match(/^(?:try|explore|branch)\s+(.+)$/);
    if (tryMatch) {
      const moveText = tryMatch[1].trim();
      const res = variations.state().active
        ? variations.playMove(moveText)
        : variations.enter({ ply: mainPly, fen: context.mainFen || fen, moveInput: moveText });
      return { text: res.announcement, queryType: 'variation-move', action: 'variation-move', result: res };
    }

    // 3. Position description
    if (/\b(describe\s+(the\s+)?position|where\s+are\s+we|board\s+overview|scene)\b/.test(lower)) {
      return { text: describePosition(fen), queryType: 'describe' };
    }

    // 4. Explicit Play-Along move ("play Nf3", "move e4")
    const playMatch = lower.match(/^(?:play|move)\s+(.+)$/);
    if (playMatch) {
      const moveText = playMatch[1].trim();
      const parsed = parseMoveInput(chess, moveText);
      if (!parsed) {
        return { text: cleanSpoken(moveText + ' is not a legal move here.'), queryType: 'play-move' };
      }
      if (variations.state().active) {
        const res = variations.playMove(moveText);
        return { text: res.announcement, queryType: 'variation-move', action: 'variation-move', result: res };
      }
      const res = variations.enter({ ply: mainPly, fen: context.mainFen || fen, moveInput: moveText });
      return { text: res.announcement, queryType: 'play-move', action: 'play-move', move: parsed, result: res };
    }

    // 5. Ten Board-Query Categories
    // 6.6 Consequence queries ("what if Nf6", "if I play e5", "should I play Nf3")
    const consMatch = lower.match(/(?:what\s+if|if\s+i\s+play|should\s+i\s+play|consequence(?:s)?\s+of|what\s+happens\s+if(?:\s+i\s+play)?)\s+(.+?)??$/);
    if (consMatch) {
      return { text: answerConsequence(fen, consMatch[1].trim(), engineResult), queryType: 'consequence' };
    }

    // 6.1 Danger queries
    if (/\b(danger|safe|hanging|attack(?:s|ed|ing)?|undefended|threaten(?:ed|ing)?)\b/.test(lower) && !/\bking\s+safety\b/.test(lower)) {
      const sq = resolveSquareOrPiece(chess, cmd, state.userColor);
      if (sq) state.selectedSquare = sq;
      return { text: answerDanger(fen, sq), queryType: 'danger', selectedSquare: sq };
    }

    // 6.9 King-safety and opponent-threat queries
    if (/\b(king\s*safety|kings?\s+safe|opponent\s*threat|main\s+threat|what\s+is\s+the\s+threat|back\s*rank)\b/.test(lower)) {
      return { text: answerKingSafety(fen), queryType: 'kingSafety' };
    }

    // 6.3 Flank comparison queries
    if (/\b(flank|wing|queenside\s+(?:vs|versus|or|and)\s+kingside|kingside\s+(?:vs|versus|or|and)\s+queenside)\b/.test(lower)) {
      return { text: answerFlanks(fen), queryType: 'flanks' };
    }

    // 6.10 Pawn-structure and breakthrough queries
    if (/\b(pawn\s*structure|pawn\s*break|passed\s*pawn|weak\s*pawn|centre\s+open|breakthrough)\b/.test(lower)) {
      return { text: answerPawnStructure(fen), queryType: 'pawnStructure' };
    }

    // 6.5 Move-candidate queries
    if (/\b(candidate|best\s+moves?|what\s+should\s+i\s+play|suggest|recommend|options?)\b/.test(lower)) {
      return { text: answerCandidates(fen, engineResult), queryType: 'candidates', needsEngine: state.helpMode !== 'no-help' };
    }

    // 6.4 Plan queries
    if (/\b(plan|route|strategy|obstacle|how\s+do\s+i\s+use)\b/.test(lower)) {
      const sq = resolveSquareOrPiece(chess, cmd, state.userColor);
      if (sq) state.selectedSquare = sq;
      return { text: answerPlan(fen, sq), queryType: 'plan', selectedSquare: sq };
    }

    // 6.7 Piece-role queries
    if (/\b(job|role|earning\s+its\s+keep|fulfilling)\b/.test(lower)) {
      const sq = resolveSquareOrPiece(chess, cmd, state.userColor);
      if (sq) state.selectedSquare = sq;
      return { text: answerPieceRole(fen, sq), queryType: 'pieceRole', selectedSquare: sq };
    }

    // 6.8 Time and phase queries
    if (/\b(phase|call\s+for|attack\s+or\s+defend|simplif|manoeuvr|tempo|urgency)\b/.test(lower)) {
      return { text: answerTimePhase(fen), queryType: 'timePhase' };
    }

    // 6.2 Strength queries
    if (/\b(doing\s+well|strength|strong|active|keep\s+doing\s+well)\b/.test(lower)) {
      const sq = resolveSquareOrPiece(chess, cmd, state.userColor);
      if (sq) state.selectedSquare = sq;
      return { text: answerStrength(fen, sq), queryType: 'strength', selectedSquare: sq };
    }

    // 6. Piece or square selection ("f6 knight", "e4", "my dark-squared bishop", "what about c4?")
    const sq = resolveSquareOrPiece(chess, cmd, state.userColor);
    if (sq) {
      return { text: pieceBriefing(fen, sq), queryType: 'piece-select', selectedSquare: sq };
    }

    // 7. Bare legal move fallback: in consult/full-guidance treat as consequence query, in variation play it
    const bareMove = parseMoveInput(chess, cmd);
    if (bareMove) {
      if (variations.state().active) {
        const res = variations.playMove(cmd);
        return { text: res.announcement, queryType: 'variation-move', action: 'variation-move', result: res };
      }
      return { text: answerConsequence(fen, cmd, engineResult), queryType: 'consequence' };
    }

    return {
      text: 'I did not catch a specific square, piece, or question there. Try naming a square like e4, a piece like my knight, or ask about danger, flanks, pawn structure, or best moves.',
      queryType: 'unknown',
    };
  }

  return {
    variations,
    getState,
    setHelpMode,
    setVerbosity,
    setQuietMode,
    setOpponentStrength,
    setPlayAlong,
    describePosition,
    pieceBriefing,
    answerDanger,
    answerStrength,
    answerFlanks,
    answerPlan,
    answerCandidates,
    answerConsequence,
    answerPieceRole,
    answerTimePhase,
    answerKingSafety,
    answerPawnStructure,
    narrateMainMove,
    chooseOpponentMove,
    handleCommand,
  };
}

function findDefaultFocusSquare(chess, preferredColor) {
  const pieces = listPieces(chess, preferredColor || chess.turn()).filter((p) => p.type !== 'k' && p.type !== 'p');
  if (pieces.length) return pieces[0].square;
  const any = listPieces(chess, preferredColor || chess.turn());
  return any[0]?.square || 'e4';
}
