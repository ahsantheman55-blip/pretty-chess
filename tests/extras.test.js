import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Chess } from '../vendor/chess.js';
import {
  allSquaresTopDown, centrality, endgameFactor, materialTotal, neighbour, parseBoard, squareLabel,
} from '../js/board-model.js';
import {
  HAPTIC_DEFAULTS, hapticPattern, hapticsNote, hapticsSupported, placementBoost, pulseMs,
} from '../js/haptics.js';
import {
  TONE_DEFAULTS, fileFrequency, navigationPlan, planRecipe, pulseTimes, rankFrequency,
} from '../js/navigation-tones.js';
import { ensembleDensity, ensembleLayers, ensembleRecipe, planEnsembleWindow } from '../js/clock-ensemble.js';
import { dropGain, leapRecipe } from '../js/march-shaping.js';
import { EXTRA_SLIDERS, EXTRA_SWITCHES, sliderSpeech } from '../js/extras-spec.js';
import { createPlayer } from '../js/audio.js';
import { marchSchedule } from '../js/travel-timing.js';

const START = new Chess().fen();
const ENDGAME = '8/5k2/8/3K4/8/8/4P3/8 w - - 0 1';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the board model reads a FEN, labels squares and measures material', () => {
  const board = parseBoard(START);
  assert.equal(Object.keys(board).length, 32);
  assert.deepEqual(board.e1, { type: 'k', color: 'w' });
  assert.deepEqual(board.d8, { type: 'q', color: 'b' });
  assert.equal(squareLabel('e4', board.e4), 'e4, empty');
  assert.equal(squareLabel('g1', board.g1), 'g1, white knight');
  assert.equal(materialTotal(board), 78);
  assert.equal(endgameFactor(board), 0);
  assert.ok(endgameFactor(parseBoard(ENDGAME)) > 0.9);
  assert.equal(allSquaresTopDown()[0][0], 'a8');
  assert.equal(neighbour('e4', 'ArrowUp'), 'e5');
  assert.equal(neighbour('e8', 'ArrowUp'), 'e8');
  assert.equal(neighbour('e4', 'Home'), 'a4');
  assert.equal(neighbour('e4', 'PageDown'), 'e1');
});

test('centre squares are placed most strongly and corners least', () => {
  for (const square of ['d4', 'e4', 'd5', 'e5']) assert.equal(centrality(square), 1);
  assert.equal(centrality('a1'), 0);
  assert.ok(centrality('c3') < 1 && centrality('c3') > centrality('a3'));
});

test('haptic patterns name the piece by pulse count and colour by spacing', () => {
  const board = parseBoard(START);
  const counts = { a2: 1, b1: 2, c1: 3, a1: 4, d1: 5, e1: 6 };
  for (const [square, count] of Object.entries(counts)) {
    assert.equal((hapticPattern({ square, board }).length + 1) / 2, count, square);
  }
  assert.equal(hapticPattern({ square: 'e4', board }).length, 1, 'empty square is one tick');
  assert.ok(hapticPattern({ square: 'e2', board }).length === 1);
  const white = hapticPattern({ square: 'b1', board });
  const black = hapticPattern({ square: 'b8', board });
  assert.ok(white[1] > black[1]);
});

test('centre pulses are longer, the boost grows in endgames, and sliders scale them', () => {
  const full = parseBoard(START);
  const bare = parseBoard(ENDGAME);
  assert.ok(pulseMs({ square: 'e4', board: full }) > pulseMs({ square: 'a1', board: full }));
  assert.ok(pulseMs({ square: 'e4', board: bare }) > pulseMs({ square: 'e4', board: full }));
  assert.equal(pulseMs({ square: 'a1', board: full }), pulseMs({ square: 'a1', board: bare }), 'corners get no boost');
  assert.equal(placementBoost({ square: 'e4', board: full, settings: { ...HAPTIC_DEFAULTS, centre: 0 } }), 0);
  const noEndgame = { ...HAPTIC_DEFAULTS, endgame: 0 };
  assert.equal(pulseMs({ square: 'e4', board: bare, settings: noEndgame }), pulseMs({ square: 'e4', board: full, settings: noEndgame }));
  const strong = pulseMs({ square: 'e4', board: full, settings: { ...HAPTIC_DEFAULTS, strength: 2 } });
  assert.ok(strong > pulseMs({ square: 'e4', board: full }));
  assert.ok(pulseMs({ square: 'e4', board: bare, settings: { strength: 3, centre: 2, endgame: 3 } }) <= 240);
});

test('without navigator.vibrate the page says so instead of failing', () => {
  assert.equal(hapticsSupported({}), false);
  assert.equal(hapticsSupported(null), false);
  assert.equal(hapticsSupported({ vibrate() {} }), true);
  assert.match(hapticsNote(false), /iPhone Safari has no vibration support/);
  assert.match(hapticsNote(true), /Android Chrome/);
});

test('file tones rise 100 Hz per file from 200 Hz and ranks use the same ladder', () => {
  assert.deepEqual([...Array(8).keys()].map((i) => fileFrequency(i)), [200, 300, 400, 500, 600, 700, 800, 900]);
  assert.equal(rankFrequency(1), 200);
  assert.equal(rankFrequency(8), 900);
  assert.equal(fileFrequency(3, 150, 40), 270);
  const plan = navigationPlan({ square: 'c4', previousSquare: 'c4' });
  assert.equal(plan.events.find((e) => e.role === 'file').frequency, 400);
  assert.equal(plan.events.find((e) => e.role === 'rank').frequency, 500);
});

test('moving up the board gives a rising pulse, down a falling pulse', () => {
  const up = navigationPlan({ square: 'e5', previousSquare: 'e4' }).events.filter((e) => e.role === 'pulse');
  const down = navigationPlan({ square: 'e3', previousSquare: 'e4' }).events.filter((e) => e.role === 'pulse');
  assert.ok(up.length >= 3 && down.length >= 3);
  const gaps = (list) => list.slice(1).map((e, i) => e.at - list[i].at);
  assert.ok(gaps(up).every((g, i, all) => i === 0 || g < all[i - 1]), 'up speeds up');
  assert.ok(gaps(down).every((g, i, all) => i === 0 || g > all[i - 1]), 'down slows down');
  const far = navigationPlan({ square: 'e8', previousSquare: 'e1' }).events.filter((e) => e.role === 'pulse');
  assert.ok(far.length > up.length && far.length <= 6, 'a longer climb gives more ticks, capped');
  assert.ok(pulseTimes({ direction: 1, count: 3, rate: 16 })[1] < pulseTimes({ direction: 1, count: 3, rate: 4 })[1], 'pulse rate slider');
  assert.equal(navigationPlan({ square: 'e5', previousSquare: 'e4', settings: { ...TONE_DEFAULTS, pulseVolume: 0 } }).events.filter((e) => e.role === 'pulse').length, 0);
  assert.equal(navigationPlan({ square: 'e5', settings: { ...TONE_DEFAULTS, fileVolume: 0 } }).events.some((e) => e.role === 'file'), false);
  assert.equal(planRecipe(navigationPlan({ square: 'a1' })).layers.length, 2);
});

test('navigation tones are quieter than the knock level and short', () => {
  const plan = navigationPlan({ square: 'h8', previousSquare: 'h1' });
  assert.ok(plan.events.every((e) => e.gain <= 0.18));
  assert.ok(plan.seconds < 1.5);
});

test('the ensemble is calm above the threshold and thickens as time runs low', () => {
  assert.equal(ensembleDensity({ remaining: 30, total: 30, threshold: 40 }), 0);
  assert.equal(ensembleDensity({ remaining: 12, total: 30, threshold: 40 }), 0);
  const mid = ensembleDensity({ remaining: 6, total: 30, threshold: 40 });
  assert.ok(mid > 0.4 && mid < 0.6);
  assert.equal(ensembleDensity({ remaining: 0, total: 30, threshold: 40 }), 1);
  assert.ok(ensembleDensity({ remaining: 15, total: 30, threshold: 80 }) > 0, 'threshold slider');
  const calm = ensembleLayers(0);
  const urgent = ensembleLayers(1);
  assert.ok(urgent.crackleRate > calm.crackleRate && urgent.tickIntervalMs < calm.tickIntervalMs);
  assert.ok(urgent.layerCount > calm.layerCount && urgent.ember && urgent.octaveTicks && !calm.ember);
  const count = (density) => planEnsembleWindow({ from: 10, to: 12, density, seed: 3 }).length;
  assert.ok(count(1) > count(0) * 2, 'denser events when urgent');
  assert.deepEqual(planEnsembleWindow({ from: 5, to: 6, density: 0.5 }), planEnsembleWindow({ from: 5, to: 6, density: 0.5 }));
  for (const kind of ['crackle', 'tick', 'octave', 'ember']) {
    const event = planEnsembleWindow({ from: 0, to: 4, density: 1 }).find((e) => e.kind === kind);
    assert.ok(event, kind);
    assert.ok(ensembleRecipe(event, 1).layers.length >= 1);
    assert.equal(ensembleRecipe(event, 0).layers[0].gain, 0, `${kind} volume 0 is silent`);
  }
});

test('march shaping: a 4 dB drop and a rising knight leap, with no recordings', () => {
  assert.ok(Math.abs(20 * Math.log10(dropGain(4)) + 4) < 1e-9);
  assert.equal(dropGain(0), 1);
  const leap = leapRecipe({ from: 'g1', seconds: 1.92 });
  assert.equal(leap.layers.length, 1);
  assert.ok(leap.layers[0].freqEnd > leap.layers[0].freq);
  assert.equal(leap.layers[0].freq, fileFrequency(6));
  const source = readFileSync(new URL('../js/clock-ensemble.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\.mp3|\.wav|fetch\(/);
});

function mockContext() {
  const starts = [];
  const node = () => ({ connect() {}, disconnect() {}, gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} }, pan: { value: 0 }, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: { value: 1 } });
  return {
    currentTime: 0, sampleRate: 8000, destination: {}, starts,
    createOscillator() { const o = { ...node(), start(t) { starts.push(t); }, stop() {}, onended: null }; return o; },
    createGain: node, createStereoPanner: node, createBiquadFilter: node,
    createBuffer(_c, length) { return { getChannelData: () => new Float32Array(length) }; },
    createBufferSource() { return { ...node(), buffer: null, start(t) { starts.push(t); }, stop() {}, onended: null }; },
  };
}

test('playSchedule is unchanged without march options, and drops pass-by knocks only when asked', () => {
  const rook = marchSchedule({ from: 'a1', to: 'a4', piece: 'r', san: 'Ra4' }, 6);
  const gainsFor = (options) => {
    const player = createPlayer(mockContext());
    const seen = [];
    const original = player.playSquare;
    player.playSquare = (square, o) => { seen.push(o.gain); return original.call(player, square, o); };
    player.playSchedule(rook, { gain: 1, ...options });
    return seen;
  };
  assert.deepEqual(gainsFor({}), [1, 1, 1]);
  const shapedGains = gainsFor({ passGain: dropGain(4) });
  assert.ok(Math.abs(shapedGains[0] - dropGain(4)) < 1e-9 && shapedGains[2] === 1, 'only the arrival keeps full level');
  const knight = marchSchedule({ from: 'g1', to: 'f3', piece: 'n', san: 'Nf3' }, 6);
  const ctx = mockContext();
  let leaps = 0;
  createPlayer(ctx).playSchedule(knight, { leapFor: () => { leaps += 1; return leapRecipe({ from: 'g1', seconds: 1.92 }); } });
  assert.equal(leaps, 1);
  let rookLeaps = 0;
  createPlayer(mockContext()).playSchedule(rook, { leapFor: () => { rookLeaps += 1; return null; } });
  assert.equal(rookLeaps, 0, 'only knights leap');
});

test('every new switch and slider is on the page, labelled, off or at its default, with a spoken value', () => {
  for (const spec of EXTRA_SWITCHES) {
    assert.match(html, new RegExp(`id="${spec.id}" class="toggle" role="switch" aria-checked="false"`), spec.id);
    assert.match(html, new RegExp(`${spec.label}\\s*<span class="switch-track"`), spec.label);
  }
  for (const spec of EXTRA_SLIDERS) {
    assert.match(html, new RegExp(`for="${spec.id}">${spec.label}<`), spec.label);
    assert.match(html, new RegExp(`id="${spec.id}" type="range" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${spec.value}" aria-valuetext="${sliderSpeech(spec, spec.value)}"`), spec.id);
    assert.ok(spec.value >= spec.min && spec.value <= spec.max);
  }
  const byId = Object.fromEntries(EXTRA_SLIDERS.map((s) => [s.id, s]));
  assert.deepEqual([byId['tone-base'].value, byId['tone-step'].value], [200, 100]);
  assert.match(html, /id="explorer-board" role="grid"[^>]*hidden/);
  assert.match(html, /id="haptics-note"[^>]*role="status"/);
  assert.doesNotMatch(html.slice(html.indexOf('extras-heading')), /\u2014/);
});

test('the new files are cached offline and in the unit test script', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const file of ['board-model', 'haptics', 'navigation-tones', 'clock-ensemble', 'march-shaping', 'extras-spec', 'pc-extras']) {
    assert.ok(sw.includes(`'js/${file}.js'`), file);
  }
  assert.match(sw, /pretty-chess-v1[34]/);
});
