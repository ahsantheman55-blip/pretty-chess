import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  DRUM_DEFAULTS,
  DRUM_RANGES,
  FULL_DEPTH,
  TICK_DUCK,
  applyDrumShape,
  depthSpeech,
  drumBassSpeech,
  drumShape,
  drumSizeSpeech,
  drumVolumeSpeech,
  drumVelocitySpeech,
  goCommand,
  greatClockThreshold,
  isFullDepth,
  tickIntervalMs,
  tempoTickRecipe,
} from '../js/sound-settings.js';
import { createPlayer, squareDrumPlan } from '../js/audio.js';
import { KNOCK_BUS } from '../js/synth.js';
import { PRESETS } from '../js/presets.js';

function mockContext() {
  const oscs = [];
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    destination: {},
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() { osc.started = true; },
        stop() { osc.stopped = true; if (osc.onended) osc.onended(); },
        disconnect() { osc.disconnected = true; },
        onended: null,
      };
      oscs.push(osc);
      return osc;
    },
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
          linearRampToValueAtTime() {},
          cancelScheduledValues() {},
        },
        connect() {},
        disconnect() {},
      };
    },
    createStereoPanner() {
      return { pan: { value: 0 }, connect() {}, disconnect() {} };
    },
    createBiquadFilter() {
      return { type: 'lowpass', frequency: { value: 1000 }, Q: { value: 1 }, connect() {}, disconnect() {} };
    },
    createBuffer(_channels, length) {
      return { getChannelData: () => new Float32Array(length) };
    },
    createBufferSource() {
      const source = {
        buffer: null,
        connect() {},
        start() { source.started = true; },
        stop() { source.stopped = true; if (source.onended) source.onended(); },
        disconnect() {},
        onended: null,
      };
      oscs.push(source);
      return source;
    },
    oscs,
  };
  return ctx;
}

test('a larger drum is lower and longer, a smaller drum is higher and shorter', () => {
  const small = drumShape({ ...DRUM_DEFAULTS, size: 0 });
  const large = drumShape({ ...DRUM_DEFAULTS, size: 1 });
  const mid = drumShape(DRUM_DEFAULTS);
  assert.ok(large.pitchScale < mid.pitchScale && mid.pitchScale < small.pitchScale);
  assert.ok(large.durationScale > mid.durationScale && mid.durationScale > small.durationScale);
  const plan = squareDrumPlan('e4');
  const smallHit = applyDrumShape(plan[0], small);
  const largeHit = applyDrumShape(plan[0], large);
  assert.ok(largeHit.frequency < smallHit.frequency);
  assert.ok(largeHit.duration > smallHit.duration);
  assert.equal(plan[0].role, 'rank');
});

test('bass, volume and velocity change the synth parameters', () => {
  const light = drumShape({ size: 0.5, bass: 0, volume: 0.5, velocity: 0 });
  const heavy = drumShape({ size: 0.5, bass: 1, volume: 1.5, velocity: 1 });
  assert.ok(heavy.bassGain > light.bassGain);
  assert.equal(light.bassGain, 0);
  const plan = squareDrumPlan('e4');
  const soft = applyDrumShape(plan[0], light);
  const hard = applyDrumShape(plan[0], heavy);
  assert.ok(hard.gain > soft.gain, 'volume raises the drum layer gain');
  assert.ok(hard.bassGain > soft.bassGain);
  assert.ok(hard.attack < soft.attack, 'harder velocity is a shorter attack');
  assert.ok(hard.transientGain > soft.transientGain, 'harder velocity is a brighter transient');
  assert.ok(hard.transientFreq > soft.transientFreq);
});

test('spoken slider values include the control name', () => {
  assert.equal(drumSizeSpeech(1), 'Drum size, very large');
  assert.equal(drumSizeSpeech(0), 'Drum size, very small');
  assert.equal(drumSizeSpeech(0.5), 'Drum size, medium');
  assert.equal(drumBassSpeech(1), 'Bass amount, full');
  assert.match(drumVelocitySpeech(0), /very soft/);
});

test('tick speed sets the interval, and danger only shortens it a little', () => {
  const slow = tickIntervalMs(0);
  const fast = tickIntervalMs(1);
  const mid = tickIntervalMs(0.7);
  assert.ok(slow > mid && mid > fast);
  assert.ok(fast >= 80 && slow <= 900);
  const danger = tickIntervalMs(0.7, { hanging: true });
  assert.ok(danger < mid);
  assert.ok(mid - danger < mid * 0.4, 'the slider stays in charge');
});

test('the wooden tick is short and soft, not a long bell', () => {
  const recipe = tempoTickRecipe({ volume: 0.45 });
  const end = Math.max(...recipe.layers.map((layer) => (layer.at || 0) + (layer.attack || 0) + (layer.decay || 0)));
  assert.ok(end <= 0.08, String(end));
  assert.ok(recipe.layers.some((layer) => layer.kind === 'noise'));
});

test('ticks are scheduled at the set rate and duck during speech', () => {
  const ctx = mockContext();
  const player = createPlayer(ctx);
  player.startTicks({ intervalMs: 120, pan: 0.2, volume: 0.5, fadeInMs: 0, wood: true });
  const first = player.tickState();
  assert.equal(first.ticking, true);
  assert.equal(first.intervalMs, 120);
  assert.equal(first.duck, 1);
  assert.ok(first.log.length >= 1);
  player.setSpeechDuck(true);
  assert.equal(player.tickState().duck, TICK_DUCK);
  assert.ok(player.tickState().duck < 1);
  player.setSpeechDuck(false);
  assert.equal(player.tickState().duck, 1);
  player.stopAll();
  assert.equal(player.ticking(), false);
});

test('live drum settings are stored on the player', () => {
  const player = createPlayer(mockContext());
  player.setDrumSettings({ size: 0.9, bass: 0.8, volume: 1.2, velocity: 0.2 });
  const stored = player.drumSettings();
  assert.equal(stored.size, 0.9);
  assert.equal(stored.bass, 0.8);
  player.playSquare('e4', { fileGap: 0.2 });
  player.stopAll();
  assert.equal(player.active(), 0);
});

test('engine depth labels and the UCI go command', () => {
  assert.equal(depthSpeech(2), '2 plies, about one move');
  assert.equal(depthSpeech(3), '3 plies, about one and a half moves');
  assert.equal(depthSpeech(4), '4 plies, about 2 moves');
  assert.equal(depthSpeech(FULL_DEPTH), 'Full strength, no ply limit');
  assert.equal(isFullDepth(21), true);
  assert.equal(isFullDepth(2), false);
  assert.equal(goCommand({ depth: 2, moveTime: 700 }), 'go depth 2');
  assert.equal(goCommand({ depth: 20, moveTime: 700 }), 'go depth 20');
  assert.equal(goCommand({ depth: FULL_DEPTH, moveTime: 700 }), 'go movetime 700');
  assert.ok(greatClockThreshold(1) < greatClockThreshold(0));
});

// Louder square knocking (5 December 2026, local only). The old drum volume ran 0 to 150 percent,
// default 100 percent, and the output peak was already -0.5 dBFS at the default.
test('square knock volume: new default 300 percent, new maximum 600 percent, same slider', () => {
  assert.equal(DRUM_DEFAULTS.volume, 3);
  assert.equal(DRUM_RANGES.volume.default, 3);
  assert.equal(DRUM_RANGES.volume.max, 6);
  assert.equal(DRUM_RANGES.volume.min, 0);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="drum-volume" type="range" min="0" max="6" step="0.1" value="3" aria-valuetext="Drum volume, 300 percent"/);
  assert.match(html, /id="drum-volume-readout"[^>]*>300%</);
  assert.equal(drumVolumeSpeech(3), 'Drum volume, 300 percent');
  assert.equal(drumVolumeSpeech(6), 'Drum volume, 600 percent');
  assert.equal(drumVolumeSpeech(9), 'Drum volume, 600 percent', 'the spoken value stops at the maximum');
  assert.equal(drumShape({ volume: 6 }).volume, 6);
  assert.equal(drumShape({ volume: 9 }).volume, 6);
});

test('presets keep their drum volume in the same proportion, inside the new range', () => {
  const expected = { 'moonlit-cavern': 3.6, 'electric-ants': 4.1, 'oracle-at-two-plies': 3, 'thunder-tea-ceremony': 4.5, 'kaleidoscope-corridor': 3.3, 'deep-well': 2.7 };
  for (const preset of PRESETS) {
    assert.equal(preset.values.drumVolume, expected[preset.id], preset.id);
    assert.ok(preset.values.drumVolume <= DRUM_RANGES.volume.max, preset.id);
  }
});

test('the knock bus is a headroom stage, a tanh saturator and a fast limiter, with a ceiling under full scale', () => {
  assert.ok(KNOCK_BUS.headroom > 0 && KNOCK_BUS.headroom < 1);
  assert.ok(KNOCK_BUS.drive > 1);
  assert.ok(KNOCK_BUS.limiter.ratio >= 12);
  assert.ok(KNOCK_BUS.limiter.attack <= 0.002);
  assert.ok(KNOCK_BUS.limiter.threshold <= -3);
  assert.ok(KNOCK_BUS.makeupDb <= 0, 'no positive makeup gain after the limiter, so nothing can clip');
});
