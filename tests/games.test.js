import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Chess } from '../vendor/chess.js';

const games = JSON.parse(readFileSync(new URL('../data/games.json', import.meta.url), 'utf8'));

const expected = {
  'immortal-1851': { last: 'Be7#', mate: true, result: '1-0' },
  'evergreen-1852': { last: 'Bxe7#', mate: true, result: '1-0' },
  'opera-1858': { last: 'Rd8#', mate: true, result: '1-0' },
  'lasker-bauer-1889': { includes: ['Bxh7+', 'Bxg7'], result: '1-0' },
  'steinitz-bardeleben-1895': { last: 'Rxh7+', mate: false, result: '1-0' },
  'rotlewi-rubinstein-1907': { last: 'Rh3', result: '0-1' },
  'levitsky-marshall-1912': { last: 'Qg3', result: '0-1' },
  'capablanca-marshall-1918': { first: 'e4', result: '1-0' },
  'reti-alekhine-1925': { first: 'g3', result: '0-1' },
  'century-1956': { last: 'Rc2#', mate: true, result: '0-1' },
  'tal-botvinnik-1960-6': { first: 'c4', result: '0-1' },
  'fischer-spassky-1972-6': { first: 'c4', last: 'Qf4', result: '1-0' },
  'karpov-kasparov-1985-16': { first: 'e4', result: '0-1' },
  'deep-blue-kasparov-1997-6': { first: 'e4', last: 'c4', mate: false, result: '1-0' },
  'kasparov-topalov-1999': { first: 'e4', last: 'Qa7', includes: ['Rxd4'], result: '1-0' },
};

function plyTokens(pgn) {
  const body = pgn.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ');
  return body
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token))
    .filter((token) => !/^\d+\.(\.\.)?$/.test(token));
}

test('the bundle holds between 10 and 20 games', () => {
  assert.ok(games.length >= 10 && games.length <= 20, `found ${games.length}`);
  assert.equal(new Set(games.map((game) => game.id)).size, games.length);
});

test('every bundled game parses to the end with chess.js', () => {
  for (const game of games) {
    const chess = new Chess();
    assert.doesNotThrow(() => chess.loadPgn(game.pgn), game.id);
    const history = chess.history({ verbose: true });
    assert.ok(history.length > 0, game.id);
    assert.equal(history.length, plyTokens(game.pgn).length, `${game.id} truncated`);

    const replay = new Chess();
    for (const move of history) {
      const played = replay.move(move.san);
      assert.ok(played, `${game.id} ${move.san}`);
    }
    assert.equal(replay.fen(), chess.fen(), game.id);
    assert.equal(chess.getHeaders().Result, game.result, game.id);

    const spec = expected[game.id];
    assert.ok(spec, `missing expectation for ${game.id}`);
    if (spec.first) assert.equal(history[0].san, spec.first, game.id);
    if (spec.last) assert.equal(history.at(-1).san, spec.last, game.id);
    if (spec.includes) {
      const sans = history.map((move) => move.san);
      for (const san of spec.includes) assert.ok(sans.includes(san), `${game.id} ${san}`);
    }
    if (spec.mate != null) assert.equal(chess.isCheckmate(), spec.mate, game.id);
    if (spec.mate) {
      const winner = chess.turn() === 'b' ? '1-0' : '0-1';
      assert.equal(game.result, winner, game.id);
    }
  }
});
