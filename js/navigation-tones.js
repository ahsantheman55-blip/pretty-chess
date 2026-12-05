// Navigation tones. Files a to h climb a frequency ladder from queenside to
// kingside, 200 Hz plus 100 Hz per file by default. Ranks use the same ladder.
// Moving up the board adds a rising pulse (ticks that speed up); moving down
// adds a falling pulse (ticks that slow down).

import { FILES } from './board-model.js';
import { clampNumber } from './haptics.js';

export const TONE_DEFAULTS = {
  base: 200,
  step: 100,
  fileVolume: 0.35,
  rankVolume: 0.3,
  pulseRate: 8,
  pulseVolume: 0.5,
};

export const TONE_LEVEL = 0.18;
export const PULSE_UP_FACTOR = 0.87;
export const PULSE_DOWN_FACTOR = 1.15;
export const MAX_PULSE_TICKS = 6;

export function fileFrequency(fileIndex, base = TONE_DEFAULTS.base, step = TONE_DEFAULTS.step) {
  return base + step * fileIndex;
}

export function rankFrequency(rank, base = TONE_DEFAULTS.base, step = TONE_DEFAULTS.step) {
  return base + step * (rank - 1);
}

export function pulseTimes({ direction, count, rate }) {
  const first = 1 / clampNumber(rate, 2, 16, TONE_DEFAULTS.pulseRate);
  const factor = direction >= 0 ? PULSE_UP_FACTOR : PULSE_DOWN_FACTOR;
  const times = [];
  let at = 0;
  let interval = first;
  for (let index = 0; index < count; index += 1) {
    times.push(at);
    at += interval;
    interval *= factor;
  }
  return times;
}

export function navigationPlan({ square, previousSquare = null, settings = TONE_DEFAULTS }) {
  const file = FILES.indexOf(square?.[0]);
  const rank = Number(square?.[1]);
  if (file < 0 || !(rank >= 1 && rank <= 8)) return { events: [], seconds: 0 };
  const base = clampNumber(settings.base, 100, 600, TONE_DEFAULTS.base);
  const step = clampNumber(settings.step, 20, 200, TONE_DEFAULTS.step);
  const events = [];
  const fileGain = clampNumber(settings.fileVolume, 0, 1, TONE_DEFAULTS.fileVolume) * TONE_LEVEL;
  const rankGain = clampNumber(settings.rankVolume, 0, 1, TONE_DEFAULTS.rankVolume) * TONE_LEVEL;
  const pulseGain = clampNumber(settings.pulseVolume, 0, 1, TONE_DEFAULTS.pulseVolume) * TONE_LEVEL;
  if (fileGain > 0) {
    events.push({ role: 'file', at: 0, duration: 0.16, frequency: fileFrequency(file, base, step), gain: fileGain, wave: 'triangle' });
  }
  const rankAt = 0.2;
  const rankHz = rankFrequency(rank, base, step);
  const previousRank = previousSquare ? Number(previousSquare[1]) : rank;
  const delta = rank - previousRank;
  if (delta === 0) {
    if (rankGain > 0) events.push({ role: 'rank', at: rankAt, duration: 0.14, frequency: rankHz, gain: rankGain, wave: 'sine' });
  } else {
    const count = Math.min(MAX_PULSE_TICKS, 2 + Math.abs(delta));
    const times = pulseTimes({ direction: delta, count, rate: settings.pulseRate });
    if (pulseGain > 0) {
      times.forEach((time, index) => {
        events.push({ role: 'pulse', index, direction: delta > 0 ? 'up' : 'down', at: rankAt + time, duration: 0.05, frequency: rankHz, gain: pulseGain, wave: 'sine' });
      });
    }
  }
  const seconds = events.reduce((max, event) => Math.max(max, event.at + event.duration), 0);
  return { events, seconds };
}

export function planRecipe(plan) {
  return {
    layers: plan.events.map((event) => ({
      kind: 'tone', wave: event.wave, freq: event.frequency, at: event.at, attack: 0.004, decay: event.duration, gain: event.gain,
    })),
  };
}

export function baseFrequencySpeech(value) {
  return `Base frequency, ${Math.round(clampNumber(value, 100, 600, 200))} hertz`;
}
export function stepFrequencySpeech(value) {
  return `Step between files, ${Math.round(clampNumber(value, 20, 200, 100))} hertz`;
}
export function fileVolumeSpeech(value) {
  return `File tone volume, ${Math.round(clampNumber(value, 0, 1, 0.35) * 100)} percent`;
}
export function rankVolumeSpeech(value) {
  return `Rank tone volume, ${Math.round(clampNumber(value, 0, 1, 0.3) * 100)} percent`;
}
export function pulseRateSpeech(value) {
  const rate = clampNumber(value, 2, 16, 8);
  return `Pulse rate, ${Number.isInteger(rate) ? rate : rate.toFixed(1)} ticks a second`;
}
export function pulseVolumeSpeech(value) {
  return `Pulse volume, ${Math.round(clampNumber(value, 0, 1, 0.5) * 100)} percent`;
}
