import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  NUDGE_DEFAULTS,
  NUDGE_RANGES,
  centreIntervalSpeech,
  clampFrequency,
  isBlackHalf,
  legalMovesFrom,
  nudgeRecipe,
  nudgeSettings,
  planDurationMs,
  planKnightPath,
  planLegalReach,
  planMovePath,
  planSliderPath,
  practiceKnightPlan,
  pulseCentreSpeech,
  squaresAlong,
} from '../js/nudges.js';

const defaults = nudgeSettings(NUDGE_DEFAULTS);

test('defaults and ranges match the design page', () => {
  assert.equal(NUDGE_DEFAULTS.on, false);
  assert.equal(NUDGE_DEFAULTS.diagonals, false);
  assert.equal(NUDGE_DEFAULTS.clamp, true);
  assert.equal(NUDGE_DEFAULTS.centreInterval, 2);
  assert.equal(NUDGE_DEFAULTS.centreTimbre, 0.4);
  assert.equal(NUDGE_DEFAULTS.glideCentre, 700);
  assert.equal(NUDGE_DEFAULTS.glideDepth, 2);
  assert.equal(NUDGE_DEFAULTS.glideTimeMs, 90);
  assert.equal(NUDGE_DEFAULTS.panWidth, 0.3);
  assert.equal(NUDGE_DEFAULTS.pulseCentre, 2200);
  assert.equal(NUDGE_DEFAULTS.pulseLengthMs, 40);
  assert.equal(NUDGE_DEFAULTS.pulseGapMs, 70);
  assert.equal(NUDGE_DEFAULTS.chirpCents, 50);
  assert.equal(NUDGE_DEFAULTS.pitchStepCents, 25);
  assert.equal(NUDGE_DEFAULTS.dropDb, 2);
  assert.equal(NUDGE_DEFAULTS.cap, 7);
  assert.equal(NUDGE_DEFAULTS.joinGapMs, 60);
  assert.equal(NUDGE_DEFAULTS.volume, 0.7);
  assert.equal(NUDGE_RANGES.centreInterval.min, 0);
  assert.equal(NUDGE_RANGES.centreInterval.max, 5);
  assert.equal(NUDGE_RANGES.centreInterval.step, 0.5);
  assert.equal(NUDGE_RANGES.pulseCentre.min, 2050);
  assert.equal(NUDGE_RANGES.pulseCentre.max, 2350);
  assert.equal(NUDGE_RANGES.volume.max, 1.5);
});

test('a knight going two up and one left is two pulses then a downward glide', () => {
  const plan = planKnightPath('e4', 'd6', defaults);
  const kinds = plan.events.map((event) => event.kind);
  assert.deepEqual(kinds, ['pulse', 'pulse', 'glide']);
  const first = plan.events[0];
  const second = plan.events[1];
  const glide = plan.events[2];
  assert.equal(first.durationMs, 40);
  assert.equal(second.at, 40 + 70);
  assert.equal(glide.at, second.at + 40 + 60);
  assert.ok(glide.freqEnd < glide.freq, 'left is a downward glide');
  assert.ok(second.gain < first.gain, 'the second pulse is quieter');
  assert.ok(second.freq > first.freq, 'the second pulse steps up 25 cents when going up the board');
  assert.ok(first.freqEnd > first.freq, 'each pulse has an upward chirp');
  const recipe = nudgeRecipe(plan, defaults);
  assert.ok(recipe.layers.length >= 3);
  assert.ok(planDurationMs(plan) > 200);
});

test('a blocked rook only nudges the squares it can legally reach', () => {
  const fen = 'k7/8/8/8/8/P7/8/R1B4K w - - 0 1';
  const legal = legalMovesFrom(fen, 'a1').map((move) => move.to).sort();
  assert.deepEqual(legal, ['a2', 'b1']);
  const plan = planLegalReach(fen, 'a1', defaults);
  const squares = [...new Set(plan.events.map((event) => event.square))].sort();
  assert.deepEqual(squares, ['a2', 'b1']);
  const kinds = plan.events.map((event) => event.kind);
  assert.ok(kinds.includes('pulse'));
  assert.ok(kinds.includes('glide'));
  assert.equal(kinds.filter((kind) => kind === 'pulse').length, 1);
  assert.equal(kinds.filter((kind) => kind === 'glide').length, 1);
});

test('pulses appear only for reachable squares and stop at the cap of 7', () => {
  const plan = planSliderPath('a1', 'a8', defaults);
  assert.deepEqual(plan.events.map((event) => event.square), ['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']);
  const capped = planSliderPath('a1', 'a8', nudgeSettings({ ...NUDGE_DEFAULTS, cap: 3 }));
  assert.deepEqual(capped.events.map((event) => event.square), ['a2', 'a3', 'a4']);
  const evens = plan.events.filter((event) => event.kind === 'pulse');
  assert.ok(evens[4].freq > evens[0].freq * 1.1, 'ranks 5 to 8 sit two semitones higher');
  assert.equal(isBlackHalf('a4'), false);
  assert.equal(isBlackHalf('a5'), true);
});

test('horizontal glides go left downward and right upward at 700 Hz', () => {
  const left = planSliderPath('e1', 'd1', defaults).events[0];
  const right = planSliderPath('e1', 'f1', defaults).events[0];
  assert.equal(left.kind, 'glide');
  assert.equal(right.kind, 'glide');
  assert.equal(Math.round(left.freq), 700);
  assert.ok(left.freqEnd < left.freq);
  assert.ok(right.freqEnd > right.freq);
  assert.ok(left.pan < 0);
  assert.ok(right.pan > 0);
  const mono = planSliderPath('e1', 'f1', nudgeSettings({ ...NUDGE_DEFAULTS, panWidth: 0 })).events[0];
  assert.equal(mono.pan, 0);
});

test('a downward rook run steps pulse centres down but keeps an upward chirp', () => {
  const plan = planSliderPath('a8', 'a6', defaults);
  assert.equal(plan.events.length, 2);
  assert.ok(plan.events[1].freq < plan.events[0].freq);
  assert.ok(plan.events[0].freqEnd > plan.events[0].freq);
});

test('diagonals add a pulse plus a mini-glide only when the suggestion is on', () => {
  const off = planSliderPath('c1', 'e3', defaults);
  assert.deepEqual(off.events.map((event) => event.kind), ['pulse', 'pulse']);
  const on = planSliderPath('c1', 'e3', nudgeSettings({ ...NUDGE_DEFAULTS, diagonals: true }));
  assert.deepEqual(on.events.map((event) => event.kind), ['pulse', 'mini-glide', 'pulse', 'mini-glide']);
  const move = planMovePath({ from: 'c1', to: 'e3', piece: 'b' }, { ...NUDGE_DEFAULTS, diagonals: true });
  assert.ok(move.events.some((event) => event.kind === 'mini-glide'));
});

test('the band clamp keeps frequencies out of reserved tones', () => {
  assert.equal(clampFrequency(900, defaults) <= 850 || clampFrequency(900, defaults) >= 950, true);
  assert.ok(clampFrequency(2600, defaults) <= 2450);
  assert.equal(clampFrequency(700, defaults), 700);
  assert.equal(clampFrequency(2200, defaults), 2200);
  const loose = clampFrequency(900, { clamp: false });
  assert.equal(loose, 900);
  const high = planSliderPath('e5', 'e8', nudgeSettings({
    ...NUDGE_DEFAULTS,
    pulseCentre: 2350,
    pitchStepCents: 100,
    centreInterval: 5,
    chirpCents: 150,
  }));
  for (const event of high.events) {
    assert.ok(event.freq <= 2450, String(event.freq));
    assert.ok(event.freqEnd <= 2450, String(event.freqEnd));
    assert.ok(event.freqEnd < 2500);
  }
});

test('a two-file knight path is two glides then a pulse', () => {
  const plan = planKnightPath('e4', 'c5', defaults);
  assert.deepEqual(plan.events.map((event) => event.kind), ['glide', 'glide', 'pulse']);
});

test('practice e4 to d6 matches the worked example, and spoken labels have no em dashes', () => {
  const plan = practiceKnightPlan();
  assert.equal(plan.from, 'e4');
  assert.equal(plan.to, 'd6');
  assert.deepEqual(plan.events.map((event) => event.kind), ['pulse', 'pulse', 'glide']);
  assert.equal(centreIntervalSpeech(2), 'Centre-line interval, 2.0 semitones');
  assert.equal(pulseCentreSpeech(2200), 'Pulse centre, 2200 hertz');
  assert.doesNotMatch(centreIntervalSpeech(2), /\u2014/);
  assert.deepEqual(squaresAlong('a1', 'a3'), ['a2', 'a3']);
});

test('the page has the nudge sliders, switches and suggestion label', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="nudge-switch"[^>]*role="switch"[^>]*aria-checked="false"/);
  assert.match(html, /id="nudge-diagonals-switch"/);
  assert.match(html, /suggestion still to be decided/);
  const section = html.slice(html.indexOf('id="nudge-heading"'), html.indexOf('id="play-nudge"') + 80);
  assert.doesNotMatch(section, /\u2014/);
  const ids = [
    'nudge-centre-interval', 'nudge-centre-timbre', 'nudge-glide-centre', 'nudge-glide-depth',
    'nudge-glide-time', 'nudge-pan-width', 'nudge-pulse-centre', 'nudge-pulse-length',
    'nudge-pulse-gap', 'nudge-chirp', 'nudge-pitch-step', 'nudge-drop', 'nudge-cap',
    'nudge-join-gap', 'nudge-volume',
  ];
  for (const id of ids) {
    assert.match(html, new RegExp(`id="${id}" type="range"`), id);
  }
  assert.match(html, /id="play-nudge"/);
  assert.match(html, /id="nudge-clamp-switch"/);
});

test('a white piece still gets a reach preview when it is Black\'s turn', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const plan = planLegalReach(fen, 'd1', defaults);
  assert.ok(plan.events.length > 0);
  assert.ok(plan.events.some((event) => event.square === 'd2' || event.square === 'e2' || event.square === 'f3'));
});
