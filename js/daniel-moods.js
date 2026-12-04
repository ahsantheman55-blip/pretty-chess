import { Chess } from '../vendor/chess.js';

// Daniel's mood attributes: a small set of witty asides, spoken in his own voice,
// when the board turns dangerous, when heavy exchanges leave the pieces battered,
// when things calm down after a storm, or when one player is being thoroughly outplayed.
// This module only decides which mood (if any) fits a position and which quip to say.
// It never touches the engine, hints or the existing commentary.

export const ASIDE_DEFAULTS = { frequency: 4 };

export const MOODS = ['danger', 'carnage', 'calm', 'mismatch'];

export const MOOD_NAMES = {
  danger: 'Danger',
  carnage: 'Carnage',
  calm: 'Calm after the storm',
  mismatch: 'Mismatch',
};

export const ASIDES = {
  danger: [
    'Who would want to be commentator tonight?',
    'Steady on. Somebody\'s king is having a very uncomfortable evening.',
    'I wouldn\'t swap places with that king for all the tea in Yorkshire.',
    'Goodness me. Hold on to your hats.',
    'There\'s a draught around the royal quarters, and not the pleasant sort.',
    'I\'ve put my cocoa down. This needs my full attention.',
    'Well, well. The plot thickens, and so does my pulse.',
    'If this were a play, someone would be reaching for a sword about now.',
    'Breathe, everyone. Actually, on second thoughts, don\'t bother.',
    'I do hope somebody remembered to lock the castle gate.',
    'This is the sort of moment where commentators earn their biscuits.',
    'Crikey. I\'d rather be reading the weather.',
  ],
  carnage: [
    'Well, that was a proper dust-up. The board will need a dustpan.',
    'Pieces everywhere. It looks like a jumble sale after closing time.',
    'Somebody call the carpenter. There\'s woodwork to mend.',
    'Good grief, the exchanges are coming thick and fast.',
    'I think the board is due a period of convalescence.',
    'My word, they\'ve been swapping pieces like football stickers.',
    'There\'s more timber on the sidelines than on the board.',
    'A fine old scrap, that. I\'m glad I\'m safely behind the microphone.',
    'The pieces are looking a bit battered. So, frankly, am I.',
    'If there were a lost property office for chess pieces, it would be busy tonight.',
    'Blimey. That was less a battle and more a clearance sale.',
    'I shall need a fresh scoresheet and a strong cup of tea after that.',
  ],
  calm: [
    'And breathe. The storm seems to have passed, for now.',
    'Well, after all that, a bit of peace and quiet. Lovely.',
    'The dust is settling. I can hear myself think again.',
    'Calm after the storm. I\'ll put the kettle on.',
    'Things have gone quiet. Suspiciously quiet, perhaps, but quiet.',
    'A lull. I shall take the opportunity to straighten my tie.',
    'After that rumpus, this feels like a Sunday afternoon in the garden.',
    'The thunder has rolled away. Let\'s see who\'s left standing.',
    'Peace at last. I\'d almost forgotten what it sounded like.',
    'A gentle pause in proceedings. Don\'t get too comfortable, mind.',
  ],
  mismatch: [
    'Perhaps I should have winked.',
    'I could have coughed meaningfully, I suppose. But no, strict neutrality, that\'s me.',
    'I did think about slipping a note across the table. Professional ethics, sadly.',
    'Between you and me, I might have raised an eyebrow. I didn\'t. I\'m far too impartial.',
    'I stayed neutral throughout. Admirable, really. Or possibly just unhelpful.',
    'Perhaps a discreet nudge under the table was in order. I kept my feet to myself.',
    'I could have whispered a hint. I chose the moral high ground, which is terribly draughty.',
    'Some commentators would have tipped them off. Not me. I\'m above all that. Allegedly.',
    'I considered clearing my throat at a crucial moment. Then I remembered I\'m a professional.',
    'If only I\'d dropped my pencil at the right time. Alas, my pencil stayed put.',
  ],
};

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const THRESHOLDS = {
  swingCp: 150, // the app's own "Big swing" threshold
  hangingPieces: 2,
  carnageWindow: 6,
  carnageCaptures: 3,
  carnageRecentLost: 13,
  stormWindow: 4,
  stormChecks: 2,
  mismatchWindow: 6,
  mismatchEvalCp: 500,
  mismatchMaterial: 5,
};

function other(color) {
  return color === 'w' ? 'b' : 'w';
}

function materialBySide(board) {
  const material = { w: 0, b: 0 };
  for (const cell of board.board().flat()) {
    if (!cell) continue;
    material[cell.color] += PIECE_VALUE[cell.type];
  }
  return material;
}

// A piece is hanging when it is attacked and nothing of its own defends it, or when
// a pawn attacks it. Pawns and kings are not counted.
function hangingPieces(board) {
  let count = 0;
  for (const cell of board.board().flat()) {
    if (!cell || cell.type === 'k' || cell.type === 'p') continue;
    const enemy = other(cell.color);
    const attackers = board.attackers(cell.square, enemy);
    if (!attackers.length) continue;
    const pawnAttack = attackers.some((square) => {
      const attacker = board.get(square);
      return attacker && attacker.type === 'p';
    });
    const undefended = board.attackers(cell.square, cell.color).length === 0;
    if (pawnAttack || undefended) count += 1;
  }
  return count;
}

export function whiteCpOf(evaluation) {
  if (!evaluation) return null;
  if (evaluation.type === 'mate') return evaluation.winner === 'w' ? 2000 : -2000;
  if (evaluation.type === 'cp' && Number.isFinite(evaluation.whiteCp)) return evaluation.whiteCp;
  return null;
}

function loadBoard(fen) {
  try { return fen ? new Chess(fen) : null; } catch { return null; }
}

function isCapture(move) {
  return Boolean(move && (move.captured || /x/.test(move.san || '')));
}

// Facts about the position after moves[ply], used to decide Daniel's mood.
// evalAt(fen) returns the cached Stockfish evaluation for a position, or null.
export function moodFacts({ moves, ply, evalAt = () => null }) {
  if (!moves || ply < 0 || !moves[ply]) return null;
  const move = moves[ply];
  const beforeFen = move.before;
  const afterFen = move.after;
  const after = loadBoard(afterFen);
  if (!after) return null;

  const beforeCp = whiteCpOf(evalAt(beforeFen));
  const afterCp = whiteCpOf(evalAt(afterFen));
  const swing = beforeCp != null && afterCp != null ? Math.abs(afterCp - beforeCp) : null;
  const inCheck = after.inCheck();
  const checkedColor = inCheck ? after.turn() : null;
  let recentChecks = 0;
  for (let index = Math.max(0, ply - THRESHOLDS.stormWindow + 1); index <= ply; index += 1) {
    if (/[+#]/.test(moves[index].san || '')) recentChecks += 1;
  }
  const hanging = hangingPieces(after);
  const material = materialBySide(after);

  // Recent exchanges: captures and material taken in the last few half-moves.
  let recentCaptures = 0;
  for (let index = Math.max(0, ply - THRESHOLDS.carnageWindow + 1); index <= ply; index += 1) {
    const item = moves[index];
    if (!isCapture(item)) continue;
    recentCaptures += 1;
  }
  // Material that has left the board in the last few half-moves.
  const earlierIndex = ply - THRESHOLDS.carnageWindow;
  const earlierBoard = loadBoard(earlierIndex >= 0 ? moves[earlierIndex].after : moves[0].before);
  const earlierTotal = earlierBoard ? Object.values(materialBySide(earlierBoard)).reduce((a, b) => a + b, 0) : material.w + material.b;
  const recentLost = earlierTotal - (material.w + material.b);

  // Sustained gap: the same side clearly ahead over the last few half-moves.
  const windowStart = Math.max(0, ply - THRESHOLDS.mismatchWindow + 1);
  const windowLength = ply - windowStart + 1;
  let evalCount = 0;
  let evalWhite = 0;
  let evalBlack = 0;
  let materialWhite = 0;
  let materialBlack = 0;
  for (let index = windowStart; index <= ply; index += 1) {
    const fen = moves[index].after;
    const cp = whiteCpOf(evalAt(fen));
    if (cp != null) {
      evalCount += 1;
      if (cp >= THRESHOLDS.mismatchEvalCp) evalWhite += 1;
      if (cp <= -THRESHOLDS.mismatchEvalCp) evalBlack += 1;
    }
    const b = loadBoard(fen);
    if (b) {
      const m = materialBySide(b);
      if (m.w - m.b >= THRESHOLDS.mismatchMaterial) materialWhite += 1;
      if (m.b - m.w >= THRESHOLDS.mismatchMaterial) materialBlack += 1;
    }
  }
  const fullWindow = windowLength >= THRESHOLDS.mismatchWindow;
  const evalMismatch = fullWindow && evalCount >= THRESHOLDS.mismatchWindow - 1 && (evalWhite === evalCount || evalBlack === evalCount);
  const materialMismatch = fullWindow && (materialWhite === windowLength || materialBlack === windowLength);

  return {
    ply,
    inCheck,
    recentChecks,
    swing,
    hanging,
    isCapture: isCapture(move),
    recentCaptures,
    recentLost,
    windowLength,
    evalMismatch,
    materialMismatch,
    terminal: after.isGameOver(),
  };
}

// Danger: the side to move is in check, Stockfish's evaluation has swung sharply,
// or several pieces are hanging.
export function isDanger(facts) {
  if (!facts) return false;
  if (facts.inCheck) return true;
  if (facts.swing != null && facts.swing >= THRESHOLDS.swingCp) return true;
  return facts.hanging >= THRESHOLDS.hangingPieces;
}

// Carnage: a run of captures, or a lot of material leaving the board recently.
export function isCarnage(facts) {
  if (!facts) return false;
  if (facts.recentCaptures >= THRESHOLDS.carnageCaptures) return true;
  return facts.recentLost >= THRESHOLDS.carnageRecentLost;
}

export function isMismatch(facts) {
  if (!facts) return false;
  return Boolean(facts.evalMismatch || facts.materialMismatch);
}

// A storm is a stretch of real turbulence: heavy exchanges, a sharp evaluation swing,
// several hanging pieces, or repeated checks. A single quiet check is not a storm.
export function isStorm(facts) {
  if (!facts) return false;
  if (isCarnage(facts)) return true;
  if (facts.swing != null && facts.swing >= THRESHOLDS.swingCp) return true;
  if (facts.hanging >= THRESHOLDS.hangingPieces) return true;
  return facts.recentChecks >= THRESHOLDS.stormChecks;
}

// Storm memory: set when a storm happens, cleared when a calm aside is given.
export function createStormMemory() {
  let stormPly = null;
  return {
    note(ply, stormy) {
      if (stormy) stormPly = ply;
    },
    calmReady(ply, facts) {
      if (stormPly == null) return false;
      const since = ply - stormPly;
      if (since < 2 || since > 10) return false;
      if (!facts || facts.inCheck || facts.isCapture) return false;
      if (facts.swing != null && facts.swing >= THRESHOLDS.swingCp) return false;
      return true;
    },
    clear() {
      stormPly = null;
    },
    stormPly: () => stormPly,
  };
}

// Priority: danger first (the sharpest moment), then carnage, then calm after the
// storm, then the mismatch. Returns null when nothing calls for an aside.
export function detectMood(facts, storm = null) {
  if (!facts || facts.terminal) return null;
  if (isDanger(facts)) return 'danger';
  if (isCarnage(facts)) return 'carnage';
  if (storm && storm.calmReady(facts.ply, facts)) return 'calm';
  if (isMismatch(facts)) return 'mismatch';
  return null;
}

export function clampAsideFrequency(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return ASIDE_DEFAULTS.frequency;
  return Math.max(0, Math.min(10, number));
}

// Minimum half-moves between asides. 0 means off.
export function asideCooldownPlies(frequency) {
  const value = clampAsideFrequency(frequency);
  if (value === 0) return Infinity;
  const gaps = { 1: 30, 2: 24, 3: 18, 4: 14, 5: 11, 6: 9, 7: 7, 8: 6, 9: 5, 10: 4 };
  return gaps[value];
}

export function asideFrequencySpeech(frequency) {
  const value = clampAsideFrequency(frequency);
  if (value === 0) return 'Daniel\'s witty asides, off';
  const words = { 1: 'very rare', 2: 'rare', 3: 'occasional', 4: 'occasional', 5: 'sometimes', 6: 'sometimes', 7: 'regular', 8: 'regular', 9: 'often', 10: 'often' };
  return `Daniel's witty asides, ${value} of 10, ${words[value]}`;
}

// Each mood has its own shuffled bag, so every quip in a mood is used before any
// repeats. No quip is ever said twice in a row.
export function createAsidePicker({ random = Math.random, asides = ASIDES } = {}) {
  const bags = {};
  let last = null;

  function refill(mood) {
    const bag = (asides[mood] || []).slice();
    for (let index = bag.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1));
      [bag[index], bag[swap]] = [bag[swap], bag[index]];
    }
    if (bag.length > 1 && bag[bag.length - 1] === last) {
      [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
    bags[mood] = bag;
  }

  return {
    next(mood) {
      if (!asides[mood] || !asides[mood].length) return null;
      if (!bags[mood] || !bags[mood].length) refill(mood);
      const bag = bags[mood];
      if (bag.length > 1 && bag[bag.length - 1] === last) {
        [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
      }
      last = bag.pop();
      return last;
    },
    last: () => last,
  };
}

// The director ties it together: mood detection, storm memory, cooldown and rotation.
export function createAsideDirector({ random = Math.random } = {}) {
  const picker = createAsidePicker({ random });
  const storm = createStormMemory();
  let lastAsidePly = -1000;
  let lastSeenPly = -1;
  const observed = new Map();

  return {
    resetGame() {
      storm.clear();
      lastAsidePly = -1000;
      lastSeenPly = -1;
      observed.clear();
    },
    // Records the mood of the move just spoken, for storm memory, without choosing an
    // aside. Used when Daniel is busy, or the aside would be dropped.
    observe({ moves, ply, evalAt }) {
      if (ply <= lastSeenPly) return null;
      const facts = moodFacts({ moves, ply, evalAt });
      if (!facts) return null;
      const mood = detectMood(facts, storm);
      storm.note(ply, isStorm(facts));
      observed.set(ply, mood);
      return mood;
    },
    // Returns { mood, text } when Daniel should give an aside after this move, else null.
    consider({ moves, ply, evalAt, frequency }) {
      if (ply <= lastSeenPly) return null;
      let mood;
      if (observed.has(ply)) {
        mood = observed.get(ply);
      } else {
        const facts = moodFacts({ moves, ply, evalAt });
        if (!facts) return null;
        mood = detectMood(facts, storm);
        storm.note(ply, isStorm(facts));
      }
      observed.delete(ply);
      // Off means off: nothing is used up while the slider is at 0.
      if (clampAsideFrequency(frequency) === 0) return null;
      lastSeenPly = ply;
      if (!mood) return null;
      if (ply - lastAsidePly < asideCooldownPlies(frequency)) return null;
      const text = picker.next(mood);
      if (!text) return null;
      lastAsidePly = ply;
      if (mood === 'calm') storm.clear();
      return { mood, text };
    },
    lastAsidePly: () => lastAsidePly,
  };
}
