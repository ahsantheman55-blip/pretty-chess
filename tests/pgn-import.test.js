import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { acceptedFile, importPgnText, matchesQuery, parseGame, splitPgn } from '../js/pgn-import.js';

const sample = readFileSync(new URL('./fixtures/sample-games.pgn', import.meta.url), 'utf8');

test('a multi-game PGN file splits into its games', () => {
  assert.equal(splitPgn(sample).length, 5);
  assert.equal(splitPgn('1. e4 e5 2. Nf3 *').length, 1, 'a game with no headers');
  assert.equal(splitPgn('').length, 0);
  assert.equal(splitPgn(sample.replace(/\n/g, '\r\n')).length, 5, 'Windows line endings');
});

test('good games become records; a bad game is reported, not thrown', async () => {
  const stored = [];
  const result = await importPgnText(sample, { source: 'sample-games.pgn', onGames: async (records) => { stored.push(...records); } });
  assert.equal(result.total, 5);
  assert.equal(result.good, 4);
  assert.equal(result.bad.length, 1);
  assert.equal(result.bad[0].index, 3);
  assert.equal(result.bad[0].white, 'Nobody');
  assert.match(result.bad[0].error, /Ke3/);
  const opera = stored.find((record) => record.white === 'Paul Morphy');
  assert.equal(opera.event, 'Paris Opera');
  assert.equal(opera.result, '1-0');
  assert.equal(opera.eco, 'C41');
  assert.equal(opera.plies, 33);
  assert.equal(opera.source, 'sample-games.pgn');
  assert.ok(stored.find((record) => record.event === 'Promotion test'), 'a game set up from a FEN');
  assert.ok(stored.find((record) => record.white === 'Tal'), 'comments and variations are fine');
});

test('thousands of games import in batches without crashing', async () => {
  const one = splitPgn(sample)[1];
  const big = Array.from({ length: 3000 }, (_, index) => one.replace('Ahsan', `Ahsan ${index}`)).join('\n\n');
  let batches = 0;
  let stored = 0;
  const result = await importPgnText(big, { batch: 250, onGames: async (records) => { batches += 1; stored += records.length; } });
  assert.equal(result.total, 3000);
  assert.equal(result.good, 3000);
  assert.equal(stored, 3000);
  assert.equal(batches, 12);
});

test('only PGN and plain text files are accepted', () => {
  assert.equal(acceptedFile('games.pgn'), true);
  assert.equal(acceptedFile('GAMES.PGN'), true);
  assert.equal(acceptedFile('games.txt'), true);
  assert.equal(acceptedFile('games.pdf'), false);
  assert.equal(acceptedFile('games.docx'), false);
});

test('search by players, event and tags', () => {
  const record = parseGame(splitPgn(sample)[0]).record;
  assert.equal(matchesQuery(record, 'morphy'), true);
  assert.equal(matchesQuery(record, 'morphy opera'), true);
  assert.equal(matchesQuery(record, 'paris', 'players'), false);
  assert.equal(matchesQuery(record, 'paris', 'event'), true);
  assert.equal(matchesQuery(record, 'C41', 'tags'), true);
  assert.equal(matchesQuery(record, 'kasparov'), false);
  assert.equal(matchesQuery(record, ''), true);
});
