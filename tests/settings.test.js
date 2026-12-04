import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import { detectThemes, hangingVerdict, lexiconRemark, prepareLexicon, WITTY_MODE_DEFAULT } from '../js/lexicon.js';
import { readFileSync } from 'node:fs';

test('the word hoard is on by default, with 17 themes and 103 lines', () => {
  assert.equal(WITTY_MODE_DEFAULT, true);
  const data = JSON.parse(readFileSync(new URL('../data/lexicon.json', import.meta.url), 'utf8'));
  const themes = data.themes;
  assert.equal(themes.length, 17);
  const lines = themes.reduce((sum, theme) => sum + (theme.serious?.length || 0) + (theme.funny?.length || 0), 0);
  assert.equal(lines, 103);
});

test('a hanging piece that is really a sound sacrifice is kept quiet', () => {
  assert.equal(hangingVerdict({ evaluation: { type: 'cp', whiteCp: 50 }, mover: 'w' }), 'suppress');
  assert.equal(hangingVerdict({ evaluation: { type: 'cp', whiteCp: -300 }, mover: 'w' }), 'keep');
  assert.equal(hangingVerdict({ evaluation: { type: 'cp', whiteCp: -300 }, mover: 'b' }), 'suppress');
  assert.equal(hangingVerdict({ evaluation: { type: 'mate', moves: 4, winner: 'w' }, mover: 'w' }), 'suppress');
  assert.equal(hangingVerdict({ evaluation: { type: 'mate', moves: 4, winner: 'b' }, mover: 'w' }), 'keep');
  assert.equal(hangingVerdict({ evaluation: null, mover: 'w' }), 'suppress', 'no engine, no mockery');
});

test('the hanging-piece check is applied before a remark is picked', async () => {
  await prepareLexicon();
  const chess = new Chess();
  for (const san of ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+']) chess.move(san);
  const moves = chess.history({ verbose: true });
  const plies = moves.map((_, ply) => ply).filter((ply) => detectThemes(moves, ply).some((hit) => hit.themeId === 'hanging-piece'));
  for (const ply of plies) {
    const quiet = lexiconRemark(moves, ply, { wittyMode: true, checkHit: (hit) => (hit.themeId === 'hanging-piece' ? 'suppress' : 'keep') });
    const others = detectThemes(moves, ply).filter((hit) => hit.themeId !== 'hanging-piece');
    if (!others.length) assert.equal(quiet, '');
  }
});
