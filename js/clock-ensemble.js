// The Nightfire clock ensemble: a layered fire crackle and ticks that thickens
// as the clock runs low. Everything is synthesised in Web Audio from noise and
// sine tones. No recordings are used.

import { clampNumber } from './haptics.js';

export const ENSEMBLE_DEFAULTS = { volume: 0.5, threshold: 40, seconds: 30 };

// 0 while plenty of time is left, rising to 1 at zero. The threshold is the
// percentage of the time left at which the ensemble starts to thicken.
export function ensembleDensity({ remaining, total, threshold = ENSEMBLE_DEFAULTS.threshold }) {
  const whole = Number(total);
  if (!(whole > 0)) return 0;
  const fraction = clampNumber(Number(remaining) / whole, 0, 1, 0);
  const limit = clampNumber(threshold, 5, 90, ENSEMBLE_DEFAULTS.threshold) / 100;
  if (fraction >= limit) return 0;
  return clampNumber(1 - fraction / limit, 0, 1, 0);
}

export function ensembleLayers(density) {
  const d = clampNumber(density, 0, 1, 0);
  return {
    crackleRate: 0.8 + 11 * d,
    tickIntervalMs: Math.round(1000 - 600 * d),
    octaveTicks: d > 0.55,
    ember: d > 0.3,
    emberIntervalMs: Math.round(2200 - 1500 * d),
    layerCount: 2 + (d > 0.3 ? 1 : 0) + (d > 0.55 ? 1 : 0),
  };
}

function rng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Events falling in [from, to) seconds, on the clock's own time axis.
export function planEnsembleWindow({ from, to, density, seed = 1 }) {
  const layers = ensembleLayers(density);
  const random = rng(Math.floor(from * 1000) * 7919 + seed);
  const events = [];
  const every = (intervalMs, kind) => {
    const interval = intervalMs / 1000;
    for (let k = Math.ceil(from / interval); k * interval < to; k += 1) events.push({ kind, at: k * interval });
  };
  every(layers.tickIntervalMs, 'tick');
  if (layers.octaveTicks) every(layers.tickIntervalMs, 'octave');
  if (layers.ember) every(layers.emberIntervalMs, 'ember');
  let time = from;
  for (let guard = 0; guard < 80; guard += 1) {
    time += -Math.log(1 - random()) / layers.crackleRate;
    if (time >= to) break;
    events.push({ kind: 'crackle', at: time, bright: 900 + random() * 2600, size: 0.4 + random() * 0.6, decay: 0.004 + random() * 0.02, pan: random() * 1.2 - 0.6 });
  }
  events.sort((a, b) => a.at - b.at);
  return events;
}

export function ensembleRecipe(event, volume = ENSEMBLE_DEFAULTS.volume) {
  const v = clampNumber(volume, 0, 1.5, ENSEMBLE_DEFAULTS.volume);
  if (event.kind === 'crackle') {
    return { layers: [{ kind: 'noise', at: 0, attack: 0.001, decay: event.decay, gain: 0.16 * v * event.size, filter: 'bandpass', filterFreq: event.bright, q: 1.2, pan: event.pan }] };
  }
  if (event.kind === 'tick') {
    const gain = 0.11 * v;
    return { layers: [
      { kind: 'noise', at: 0, attack: 0.001, decay: 0.016, gain: gain * 0.65, filter: 'bandpass', filterFreq: 1450, q: 1.8 },
      { kind: 'tone', wave: 'sine', freq: 210, at: 0, attack: 0.001, decay: 0.038, gain, partials: [[1, 1], [2.5, 0.28]], tilt: 1 },
    ] };
  }
  if (event.kind === 'octave') {
    return { layers: [{ kind: 'tone', wave: 'sine', freq: 420, at: 0.5 * 0, attack: 0.001, decay: 0.03, gain: 0.07 * v, pan: 0.3 }] };
  }
  return { layers: [{ kind: 'tone', wave: 'sine', freq: 68, freqEnd: 54, at: 0, attack: 0.02, decay: 0.5, gain: 0.13 * v }] };
}

export function ensembleVolumeSpeech(value) {
  return `Ensemble volume, ${Math.round(clampNumber(value, 0, 1.5, 0.5) * 100)} percent`;
}
export function ensembleThresholdSpeech(value) {
  return `Urgency threshold, the ensemble thickens when ${Math.round(clampNumber(value, 5, 90, 40))} percent of the time is left`;
}
export function ensembleSecondsSpeech(value) {
  return `Time per move, ${Math.round(clampNumber(value, 10, 300, 30))} seconds`;
}
