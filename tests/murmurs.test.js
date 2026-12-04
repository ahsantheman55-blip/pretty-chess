import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MURMUR_DEFAULTS,
  chooseMurmur,
  effectiveMurmurVolume,
  engineMurmurs,
  moveFacts,
  murmurChoices,
  murmurFrequencySpeech,
  murmurGate,
  murmurIntervalMs,
  murmurVolumeSpeech,
  parseThinkingLine,
  positionMurmurs,
} from '../js/murmurs.js';

const ITALIAN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

test('defaults: murmurs on but quiet, now and then', () => {
  assert.equal(MURMUR_DEFAULTS.volume, 0.25);
  assert.equal(MURMUR_DEFAULTS.frequency, 4);
});

test('reads the main line and the move being tried from Stockfish info lines', () => {
  const pv = parseThinkingLine('info depth 12 seldepth 17 multipv 1 score cp 34 nodes 22033 nps 489622 hashfull 8 time 45 pv f1b5 a7a6 b5a4');
  assert.deepEqual(pv, { depth: 12, pv: ['f1b5', 'a7a6', 'b5a4'], currMove: null });
  const curr = parseThinkingLine('info depth 15 currmove d2d4 currmovenumber 3');
  assert.equal(curr.currMove, 'd2d4');
  assert.equal(parseThinkingLine('info string Network replica 1'), null);
  assert.equal(parseThinkingLine('bestmove f1b5'), null);
});

test('a quiet engine move becomes a loose, labelled guess naming piece and squares', () => {
  const [text] = engineMurmurs(ITALIAN, { pv: ['f1b5', 'a7a6'], currMove: null }, 0);
  assert.match(text, /^(Perhaps|Maybe|Possibly) thinking about the bishop from f1 to b5, (just a guess|only a guess|a loose guess)\.$/);
});

test('a capture in the main line names the piece on the target square', () => {
  const fen = 'rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3';
  const [text] = engineMurmurs(fen, { pv: ['e4d5'], currMove: null }, 0);
  assert.match(text, /eyeing the pawn on d5/);
  assert.match(text, /guess\.$/);
});

test('currmove is mentioned when it differs from the main line', () => {
  const texts = engineMurmurs(ITALIAN, { pv: ['f1c4'], currMove: 'd2d4' }, 1);
  assert.ok(texts.some((text) => /trying the pawn from d2 to d4/.test(text)));
});

test('move facts know the moving piece and the captured piece', () => {
  const facts = moveFacts(ITALIAN, 'f1b5');
  assert.equal(facts.mover.type, 'b');
  assert.equal(facts.captured, null);
});

test('with no engine line, loose guesses come from the position', () => {
  const fen = 'rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3';
  const texts = positionMurmurs(fen, 1);
  assert.ok(texts.length >= 1);
  for (const text of texts) {
    assert.match(text, /^(Perhaps|Maybe|Possibly) /);
    assert.match(text, /guess\.$/);
  }
  assert.ok(texts.some((text) => /pawn on e5/.test(text)));
  assert.deepEqual(murmurChoices({ fen, thinking: null, seed: 1 }), texts);
});

test('engine thoughts are preferred over position guesses', () => {
  const choices = murmurChoices({ fen: ITALIAN, thinking: { pv: ['f1b5'], currMove: null }, seed: 0 });
  assert.ok(choices[0].includes('bishop from f1 to b5'));
});

test('the same murmur is not said twice in a row', () => {
  assert.equal(chooseMurmur(['a', 'b'], 'a'), 'b');
  assert.equal(chooseMurmur(['a'], 'a'), '');
});

test('frequency slider: 1 is about every 30 seconds, 10 about every 6', () => {
  assert.equal(murmurIntervalMs(1), 30000);
  assert.equal(murmurIntervalMs(10), 6000);
  assert.ok(murmurIntervalMs(4) > murmurIntervalMs(7));
  assert.match(murmurFrequencySpeech(4), /^Engine murmur frequency, 4 of 10, now and then, about one every 22 seconds$/);
  assert.equal(murmurVolumeSpeech(0), 'Engine murmur volume, 0 percent, silent');
  assert.equal(murmurVolumeSpeech(0.25), 'Engine murmur volume, 25 percent');
});

test('murmurs are always quieter than Daniel', () => {
  assert.equal(effectiveMurmurVolume(0.25, 1), 0.25);
  assert.equal(effectiveMurmurVolume(1, 1), 0.6);
  assert.equal(effectiveMurmurVolume(0.9, 0.5), 0.3);
  assert.equal(effectiveMurmurVolume(0.2, 0), 0);
});

const open = {
  enabled: true, volume: 0.25, danielOn: true, playing: true, engineThinking: true,
  thoughtAgeMs: 0, speaking: false, msSinceSpeech: 5000, msSinceMurmur: 60000, intervalMs: 22000,
};

test('a murmur may be spoken in a quiet gap while the engine thinks', () => {
  assert.equal(murmurGate(open), true);
  assert.equal(murmurGate({ ...open, engineThinking: false, thoughtAgeMs: 10000 }), true);
});

test('murmurs never talk over Daniel, and wait a moment after he stops', () => {
  assert.equal(murmurGate({ ...open, speaking: true }), false);
  assert.equal(murmurGate({ ...open, msSinceSpeech: 500 }), false);
});

test('murmurs are throttled, and stop when off, silent, paused, Daniel off, or no fresh thought', () => {
  assert.equal(murmurGate({ ...open, msSinceMurmur: 3000 }), false);
  assert.equal(murmurGate({ ...open, enabled: false }), false);
  assert.equal(murmurGate({ ...open, volume: 0 }), false);
  assert.equal(murmurGate({ ...open, playing: false }), false);
  assert.equal(murmurGate({ ...open, danielOn: false }), false);
  assert.equal(murmurGate({ ...open, engineThinking: false, thoughtAgeMs: 60000 }), false);
});

test('the speech packs switch gates the optional spoken packs, not the move announcements', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  // Scenic commentary, word hoard, serious quotes and jokes, and wisdom during a game.
  assert.equal((app.match(/scenicOn && voiceOn && speechPacksOn/g) || []).length, 2);
  assert.match(app, /scenic: scenicOn && speechPacksOn/);
  assert.match(app, /if \(!hoardOn \|\| !voiceOn \|\| !speechPacksOn/);
  assert.match(app, /async function maybeReadSeriousQuote\(plyIndex, my\) \{\n  if \(!speechPacksOn\) return;/);
  assert.match(app, /if \(wisdomQuiet && speechPacksOn && wisdomLoop/);
  // Default on, saved under its own key.
  assert.match(app, /speechPacksOn = readFlagDefault\('pc-speech-packs', true\)/);
});

test('the engine wrapper reports when it is thinking, without changing results', async () => {
  const { readFileSync } = await import('node:fs');
  const engine = readFileSync(new URL('../js/engine.js', import.meta.url), 'utf8');
  assert.match(engine, /notifyThinking\(\{ type: 'start', fen \}\)/);
  assert.match(engine, /notifyThinking\(\{ type: 'info', fen, line \}\)/);
  assert.match(engine, /notifyThinking\(\{ type: 'end', fen \}\)/);
});
