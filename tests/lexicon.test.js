import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';
import { describeMove, joinSpeech, wordHoardRemark } from '../js/narrate.js';
import {
  WITTY_MODE_DEFAULT,
  createLexicon,
  detectThemes,
  detectorStatus,
  fillPlaceholders,
  loadLexicon,
  mergeLexicons,
  pickLine,
  prepareLexicon,
  readWittyMode,
} from '../js/lexicon.js';

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
}

function play(pgn) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  return chess.history({ verbose: true });
}

const base = readJson('../data/lexicon.json');
const customFile = readJson('../data/lexicon-custom.json');

function seeded(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

test('the word hoard has at least 14 themes, each with 2 serious and 2 funny lines', () => {
  const themes = base.themes;
  assert.ok(themes.length >= 14, `themes: ${themes.length}`);
  const ids = new Set();
  for (const theme of themes) {
    assert.ok(theme.id && !ids.has(theme.id), theme.id);
    ids.add(theme.id);
    assert.ok(theme.description, theme.id);
    assert.ok(theme.detector, theme.id);
    assert.ok(theme.serious.length >= 2, theme.id);
    assert.ok(theme.funny.length >= 2, theme.id);
  }
  for (const wanted of [
    'useless-sacrifice', 'abandoned-post', 'last-defender', 'overextended-knight',
    'repeated-moves', 'greedy-pin', 'blocked-own-rook', 'retreat-not-advance',
  ]) {
    assert.ok(ids.has(wanted), wanted);
  }
  const historian = themes.find((theme) => theme.id === 'useless-sacrifice');
  assert.ok(historian.funny.includes('Are you a historian?'));
});

test('lines are safe for speech: no symbols, and only known placeholders', () => {
  for (const theme of base.themes) {
    for (const line of [...theme.serious, ...theme.funny]) {
      assert.doesNotMatch(line, /[^A-Za-z0-9 .,?!'{}\-]/, line);
      for (const match of line.matchAll(/\{([a-z]+)\}/g)) {
        assert.ok(['piece', 'square', 'side', 'opponent', 'target', 'attacker'].includes(match[1]), line);
      }
    }
  }
});

test('placeholders are filled and the sentence starts with a capital', () => {
  assert.equal(
    fillPlaceholders('{side} leaves the {piece} on {square} hanging. {opponent} can take it.', {
      side: 'White', piece: 'bishop', square: 'f5', opponent: 'Black',
    }),
    'White leaves the bishop on f5 hanging. Black can take it.',
  );
  assert.equal(
    fillPlaceholders('the {attacker} attacks {target}.', { attacker: "Black's pawn", target: 'the rook' }),
    "The Black's pawn attacks the rook.",
  );
  assert.equal(fillPlaceholders('The {piece} on {square} waits.', { piece: 'knight' }), 'The knight on {square} waits.');
});

test('no-repeat selection uses every line before any line comes round again', () => {
  const lexicon = createLexicon({ themes: base.themes, random: seeded(7) });
  const pool = lexicon.linesFor('useless-sacrifice', 'funny');
  const spoken = [];
  for (let i = 0; i < pool.length; i += 1) spoken.push(lexicon.pickLine('useless-sacrifice', 'funny'));
  assert.equal(new Set(spoken).size, pool.length);
  const nextRound = [];
  for (let i = 0; i < pool.length; i += 1) nextRound.push(lexicon.pickLine('useless-sacrifice', 'funny'));
  assert.equal(new Set(nextRound).size, pool.length);
  assert.notEqual(spoken[spoken.length - 1], nextRound[0]);
});

test('no-repeat selection never says the same line twice in a row, across many picks', () => {
  const lexicon = createLexicon({ themes: base.themes, random: seeded(3) });
  for (const theme of base.themes) {
    for (const mode of ['serious', 'funny']) {
      let previous = null;
      for (let i = 0; i < 30; i += 1) {
        const line = lexicon.pickLine(theme.id, mode);
        assert.ok(line, `${theme.id} ${mode}`);
        assert.notEqual(line, previous, `${theme.id} ${mode}`);
        previous = line;
      }
    }
  }
});

test('serious and funny are kept apart, and an unknown theme gives nothing', () => {
  const lexicon = createLexicon({ themes: base.themes, random: seeded(1) });
  const serious = new Set(lexicon.linesFor('fork', 'serious'));
  for (let i = 0; i < 10; i += 1) assert.ok(serious.has(lexicon.pickLine('fork', 'serious')));
  assert.equal(lexicon.pickLine('no-such-theme', 'funny'), '');
});

test('custom lines merge into existing themes and can add new themes', () => {
  const custom = {
    themes: [
      { id: 'useless-sacrifice', funny: ['Is this the Charge of the Light Brigade, by any chance?'] },
      {
        id: 'zugzwang',
        description: 'Any move makes the position worse.',
        serious: ['{side} is in zugzwang. Every move makes things worse.'],
        funny: ['{side} would dearly love to pass, but chess does not allow it.'],
      },
    ],
  };
  const merged = mergeLexicons(base, custom);
  const sacrifice = merged.find((theme) => theme.id === 'useless-sacrifice');
  assert.equal(sacrifice.funny.length, 5);
  assert.equal(sacrifice.funny.at(-1), 'Is this the Charge of the Light Brigade, by any chance?');
  assert.equal(sacrifice.serious.length, 3);
  const zugzwang = merged.find((theme) => theme.id === 'zugzwang');
  assert.ok(zugzwang);
  assert.equal(merged.length, base.themes.length + 1);
  assert.equal(base.themes.find((theme) => theme.id === 'useless-sacrifice').funny.length, 4, 'base unchanged');

  const lexicon = createLexicon({ themes: merged });
  lexicon.mergeCustom({ themes: [{ id: 'fork', serious: 'A fork, plain and simple.' }] });
  assert.ok(lexicon.linesFor('fork', 'serious').includes('A fork, plain and simple.'));
});

test('the shipped custom file is valid and empty, ready for Ahsan', async () => {
  assert.ok(Array.isArray(customFile.themes));
  const lexicon = await loadLexicon();
  assert.equal(lexicon.themes().length, base.themes.length + customFile.themes.length);
});

test('witty mode (the word hoard) is on by default in Pretty Chess', () => {
  assert.equal(WITTY_MODE_DEFAULT, true);
  assert.equal(readWittyMode({ getItem: () => null }), true);
  assert.equal(readWittyMode({ getItem: () => { throw new Error('blocked'); } }), true);
  assert.equal(readWittyMode({ getItem: () => 'on' }), true);
  assert.equal(readWittyMode({ getItem: () => 'off' }), false);
});

test('with witty mode off, the word hoard says nothing even after it has loaded', async () => {
  await prepareLexicon();
  const moves = play('1. Nf3 Nf6 2. Ng5 h6 3. Nf3');
  assert.ok(detectThemes(moves, 4).some((hit) => hit.themeId === 'repeated-moves'));
  assert.equal(wordHoardRemark(moves, 4), '');
  assert.equal(wordHoardRemark(moves, 4, { wittyMode: false, mode: 'funny' }), '');
  assert.equal(pickLine('repeated-moves', 'funny', {}, { wittyMode: false }), '');

  const plain = joinSpeech(['The Opera Game', describeMove(moves[0])]);
  assert.equal(joinSpeech(['The Opera Game', describeMove(moves[0]), wordHoardRemark(moves, 0)]), plain);

  const witty = wordHoardRemark(moves, 4, { wittyMode: true, mode: 'funny' });
  assert.ok(witty.length > 0);
  assert.doesNotMatch(witty, /\{/);
});

test('the repeated-move detector finds a piece going straight back', () => {
  const moves = play('1. Nf3 Nf6 2. Ng5 h6 3. Nf3');
  const hits = detectThemes(moves, 4);
  assert.equal(hits[0].themeId, 'repeated-moves');
  assert.deepEqual(hits[0].vars, { piece: 'knight', square: 'f3', side: 'White', opponent: 'Black' });
  assert.equal(detectThemes(moves, 2).length, 0);
});

test('the capture-into-pin detector finds a rook that captures onto a pinned line', () => {
  const moves = play('[FEN "4r1k1/8/8/8/R3p3/8/8/4K3 w - - 0 1"] 1. Rxe4');
  assert.ok(detectThemes(moves, 0).some((hit) => hit.themeId === 'greedy-pin'));
  const safe = play('[FEN "6k1/8/8/8/R3p3/8/8/4K3 w - - 0 1"] 1. Rxe4');
  assert.ok(!detectThemes(safe, 0).some((hit) => hit.themeId === 'greedy-pin'));
});

test('the hanging-piece detector finds a moved piece attacked by a cheaper piece', () => {
  // Bishop c1 to a3: the black pawn on b4 attacks a3, and nothing defends it.
  const loose = play('[FEN "6k1/8/8/8/1p6/8/8/2B3K1 w - - 0 1"] 1. Ba3');
  const hits = detectThemes(loose, 0);
  const hanging = hits.find((hit) => hit.themeId === 'hanging-piece');
  assert.ok(hanging);
  assert.equal(hanging.vars.piece, 'bishop');
  assert.equal(hanging.vars.square, 'a3');
  assert.equal(hanging.vars.attacker, "Black's pawn");
  // The same bishop move with no enemy pawn nearby is fine.
  const safe = play('[FEN "6k1/8/8/8/8/8/8/2B3K1 w - - 0 1"] 1. Ba3');
  assert.ok(!detectThemes(safe, 0).some((hit) => hit.themeId === 'hanging-piece'));
});

test('the overextended-knight detector finds a lone knight deep in enemy territory', () => {
  const lone = play('[FEN "7k/8/8/2N5/8/8/8/7K w - - 0 1"] 1. Nd7');
  assert.ok(detectThemes(lone, 0).some((hit) => hit.themeId === 'overextended-knight'));
  const opening = play('1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 5. Nb5');
  assert.ok(!detectThemes(opening, 8).some((hit) => hit.themeId === 'overextended-knight'));
});

test('four detectors are real and the rest are stubs that return nothing', () => {
  const real = ['overextended-knight', 'repeated-moves', 'greedy-pin', 'hanging-piece'];
  for (const theme of base.themes) {
    assert.equal(detectorStatus(theme.id), real.includes(theme.id) ? 'real' : 'stub', theme.id);
  }
});
