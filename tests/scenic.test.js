import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import { describeMove, joinSpeech } from '../js/narrate.js';
import {
  fillScenic,
  narrateWithScenic,
  scenicCandidates,
  scenicChoice,
  sideAttacksEnemy,
  withScenicNarration,
} from '../js/scenic.js';
import { readScenicEnabled, scenicPhrases, writeScenicEnabled } from '../js/scenic-phrases.js';

function play(pgn) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  return chess.history({ verbose: true });
}

const games = JSON.parse(readFileSync(new URL('../data/games.json', import.meta.url), 'utf8'));
const opera = games.find((game) => game.id === 'opera-1858');
const operaMoves = play(opera.pgn);

test('the scenic switch defaults to off and the choice persists', () => {
  const memory = new Map();
  const storage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
  };
  assert.equal(readScenicEnabled(storage), false);
  writeScenicEnabled(storage, true);
  assert.equal(readScenicEnabled(storage), true);
  writeScenicEnabled(storage, false);
  assert.equal(readScenicEnabled(storage), false);
});

test('scenic off is byte-identical to the plain narration', () => {
  const parts = [
    'The Opera Game',
    'Paul Morphy against the Duke of Brunswick and Count Isouard',
    describeMove(operaMoves[0]),
  ];
  const plain = joinSpeech(parts);
  assert.equal(withScenicNarration(parts, ''), plain);
  assert.equal(withScenicNarration(parts, null), plain);
  assert.equal(narrateWithScenic(parts, {
    enabled: false,
    voiceOn: true,
    gameId: opera.id,
    moves: operaMoves,
    ply: 0,
  }), plain);
  assert.equal(narrateWithScenic(parts, {
    enabled: true,
    voiceOn: false,
    gameId: opera.id,
    moves: operaMoves,
    ply: 0,
  }), plain);
  assert.equal(plain, 'The Opera Game. Paul Morphy against the Duke of Brunswick and Count Isouard. Move 1, White: pawn to e4');
});

test('the same scenic phrase does not return within the cooldown', () => {
  const used = [];
  for (let ply = 0; ply < operaMoves.length; ply += 1) {
    const chosen = scenicChoice({ gameId: opera.id, moves: operaMoves, ply });
    if (!chosen) continue;
    const recent = used.filter((item) => ply - item.ply < 10);
    assert.equal(recent.some((item) => item.id === chosen.id), false, `${chosen.id} at ply ${ply}`);
    used.push({ id: chosen.id, ply });
  }
  assert.ok(used.length > 0);
});

test('every placeholder in the palette is filled', () => {
  const facts = { piece: 'knight', side: 'White', square: 'e4', wing: 'kingside' };
  for (const phrases of Object.values(scenicPhrases)) {
    assert.ok(phrases.length >= 6 && phrases.length <= 8);
    for (const phrase of phrases) {
      const filled = fillScenic(phrase.text, facts);
      assert.doesNotMatch(filled, /\{(piece|side|square|wing)\}/);
      assert.doesNotMatch(filled, /—/);
    }
  }
  for (let ply = 0; ply < operaMoves.length; ply += 1) {
    const chosen = scenicChoice({ gameId: opera.id, moves: operaMoves, ply });
    if (!chosen) continue;
    assert.doesNotMatch(chosen.text, /\{(piece|side|square|wing)\}/);
  }
});

test('threat phrases are offered only when a piece is attacked', () => {
  const quiet = play('1. e4 *');
  assert.equal(sideAttacksEnemy(quiet, 0), false);
  assert.equal(scenicCandidates(quiet, 0).some((phrase) => phrase.category === 'pressure'), false);

  const attack = play('1. e4 e5 2. Nf3 Nc6 3. Bb5 *');
  const ply = attack.length - 1;
  assert.equal(sideAttacksEnemy(attack, ply), true);
  assert.equal(scenicCandidates(attack, ply).some((phrase) => phrase.category === 'pressure'), true);

  for (let index = 0; index < operaMoves.length; index += 1) {
    const chosen = scenicChoice({ gameId: 'opera-1858', moves: operaMoves, ply: index });
    if (chosen && chosen.category === 'pressure') {
      assert.equal(sideAttacksEnemy(operaMoves, index), true, `ply ${index}`);
    }
  }
});
