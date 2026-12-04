import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DRUM_DEFAULTS,
  FULL_DEPTH,
  TICK_DUCK,
  applyDrumShape,
  depthSpeech,
  drumBassSpeech,
  drumShape,
  drumSizeSpeech,
  drumVelocitySpeech,
  goCommand,
  greatClockThreshold,
  isFullDepth,
  tickIntervalMs,
  tempoTickRecipe,
} from '../js/sound-settings.js';
import { createPlayer, squareDrumPlan } from '../js/audio.js';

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
