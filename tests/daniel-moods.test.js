import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import {
  ASIDES,
  MOODS,
  asideCooldownPlies,
  asideFrequencySpeech,
  clampAsideFrequency,
  createAsideDirector,
  createAsidePicker,
  detectMood,
  moodFacts,
} from '../js/daniel-moods.js';

function history(sans) {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess.history({ verbose: true });
}

function seeded(seed = 7) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

const games = (() => {
  const data = JSON.parse(readFileSync(new URL('../data/games.json', import.meta.url), 'utf8'));
  return Array.isArray(data) ? data : data.games;
})();

function gameMoves(id) {
  const record = games.find((item) => item.id === id);
  const chess = new Chess();
  chess.loadPgn(record.pgn);
  return chess.history({ verbose: true });
}

test('there are four moods and 44 distinct British asides, including the wink', () => {
  assert.deepEqual(MOODS, ['danger', 'carnage', 'calm', 'mismatch']);
  const all = MOODS.flatMap((mood) => ASIDES[mood]);
  assert.equal(all.length, 44);
  assert.equal(new Set(all).size, 44);
  assert.ok(ASIDES.mismatch.length >= 8 && ASIDES.mismatch.length <= 12);
  assert.ok(ASIDES.mismatch.includes('Perhaps I should have winked.'));
  assert.ok(ASIDES.danger.includes('Who would want to be commentator tonight?'));
  for (const line of all) assert.doesNotMatch(line, /—/);
});

test('danger: the side to move is in check', () => {
  const moves = history(['e4', 'e5', 'f4', 'exf4', 'Bc4', 'Qh4+']);
  const facts = moodFacts({ moves, ply: moves.length - 1 });
  assert.equal(facts.inCheck, true);
  assert.equal(facts.terminal, false);
  assert.equal(detectMood(facts), 'danger');
});

test('danger: a sharp swing in Stockfish evaluation', () => {
  const moves = history(['e4', 'e5', 'Nf3', 'Nc6']);
  const ply = moves.length - 1;
  const evals = new Map([
    [moves[ply].before, { type: 'cp', whiteCp: 20 }],
    [moves[ply].after, { type: 'cp', whiteCp: -220 }],
  ]);
  const facts = moodFacts({ moves, ply, evalAt: (fen) => evals.get(fen) || null });
  assert.equal(facts.swing, 240);
  assert.equal(detectMood(facts), 'danger');
  const quiet = moodFacts({ moves, ply });
  assert.equal(quiet.swing, null);
  assert.equal(detectMood(quiet), null);
});

test('danger: several pieces hanging', () => {
  const tactical = gameMoves('steinitz-bardeleben-1895');
  const found = tactical.map((_, ply) => moodFacts({ moves: tactical, ply })).some((f) => f.hanging >= 2 && detectMood(f) === 'danger' && !f.inCheck);
  assert.ok(found, 'a position with two or more hanging pieces is danger');
});

test('carnage: a run of captures, or lots of material leaving the board recently', () => {
  const opera = gameMoves('opera-1858');
  const facts = moodFacts({ moves: opera, ply: 9 });
  assert.ok(facts.recentCaptures >= 3);
  assert.equal(detectMood(facts), 'carnage');
});

test('calm after the storm: quiet again after a stormy stretch, once per storm', () => {
  const opera = gameMoves('opera-1858');
  const director = createAsideDirector({ random: seeded(1) });
  const moods = [];
  for (let ply = 0; ply < 18; ply += 1) {
    const aside = director.consider({ moves: opera, ply, frequency: 10 });
    if (aside) moods.push(`${ply}:${aside.mood}`);
  }
  assert.ok(moods.some((item) => item.endsWith(':carnage')), moods.join(' '));
  assert.ok(moods.some((item) => item.endsWith(':calm')), moods.join(' '));
});

test('mismatch: one side well ahead on material for several moves', () => {
  const century = gameMoves('century-1956');
  const facts = moodFacts({ moves: century, ply: 62 });
  assert.equal(facts.materialMismatch, true);
  assert.equal(detectMood(facts), 'mismatch');
});

test('mismatch: a large, sustained evaluation gap', () => {
  const moves = history(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O']);
  const evalAt = () => ({ type: 'cp', whiteCp: 650 });
  const facts = moodFacts({ moves, ply: moves.length - 1, evalAt });
  assert.equal(facts.evalMismatch, true);
  assert.equal(detectMood(facts), 'mismatch');
  const shortGame = moves.slice(0, 3);
  assert.equal(moodFacts({ moves: shortGame, ply: 2, evalAt }).evalMismatch, false);
});

test('a finished game gets no aside', () => {
  const moves = history(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
  const facts = moodFacts({ moves, ply: moves.length - 1 });
  assert.equal(facts.terminal, true);
  assert.equal(detectMood(facts), null);
});

test('quips rotate: every quip in a mood is used before any repeats, never twice in a row', () => {
  const picker = createAsidePicker({ random: seeded(3) });
  for (const mood of MOODS) {
    const seen = [];
    for (let index = 0; index < ASIDES[mood].length * 3; index += 1) seen.push(picker.next(mood));
    for (let round = 0; round < 3; round += 1) {
      const slice = seen.slice(round * ASIDES[mood].length, (round + 1) * ASIDES[mood].length);
      assert.equal(new Set(slice).size, ASIDES[mood].length, `${mood} round ${round}`);
    }
    for (let index = 1; index < seen.length; index += 1) assert.notEqual(seen[index], seen[index - 1]);
  }
});

test('no quip is said twice in a row even when the mood changes', () => {
  const shared = { danger: ['Same line.', 'A', 'B'], carnage: ['Same line.', 'C'], calm: ['D'], mismatch: ['E'] };
  const picker = createAsidePicker({ random: () => 0, asides: shared });
  let last = null;
  for (let index = 0; index < 40; index += 1) {
    const mood = MOODS[index % MOODS.length];
    const text = picker.next(mood);
    if (last != null) assert.notEqual(text, last);
    last = text;
  }
});

test('the frequency slider: 0 is off, higher settings mean a shorter gap', () => {
  assert.equal(clampAsideFrequency(0), 0);
  assert.equal(clampAsideFrequency(-3), 0);
  assert.equal(clampAsideFrequency(14), 10);
  assert.equal(clampAsideFrequency('x'), 4);
  assert.equal(asideCooldownPlies(0), Infinity);
  for (let level = 2; level <= 10; level += 1) assert.ok(asideCooldownPlies(level) <= asideCooldownPlies(level - 1));
  assert.equal(asideFrequencySpeech(0), "Daniel's witty asides, off");
  assert.match(asideFrequencySpeech(4), /4 of 10, occasional/);
});

test('cooldown: asides are spaced out, and the slider at 0 gives none', () => {
  const century = gameMoves('century-1956');
  const run = (frequency) => {
    const director = createAsideDirector({ random: seeded(5) });
    const plies = [];
    for (let ply = 0; ply < century.length; ply += 1) {
      if (director.consider({ moves: century, ply, frequency })) plies.push(ply);
    }
    return plies;
  };
  assert.deepEqual(run(0), []);
  const often = run(10);
  const rare = run(1);
  assert.ok(often.length > rare.length, `${often.length} vs ${rare.length}`);
  for (let index = 1; index < often.length; index += 1) assert.ok(often[index] - often[index - 1] >= asideCooldownPlies(10));
});

test('the same move is never considered twice, and a new game resets the cooldown', () => {
  const opera = gameMoves('opera-1858');
  const director = createAsideDirector({ random: seeded(2) });
  const first = director.consider({ moves: opera, ply: 9, frequency: 10 });
  assert.ok(first);
  assert.equal(director.consider({ moves: opera, ply: 9, frequency: 10 }), null);
  director.resetGame();
  assert.ok(director.consider({ moves: opera, ply: 9, frequency: 10 }));
});
