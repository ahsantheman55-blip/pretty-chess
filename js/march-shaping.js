// March shaping: the 4 dB drop on the knocks a piece passes on the way, so the
// arrival is the loudest, and the rising leap contour for a knight. Both only
// apply when the March shaping switch is on.

import { clampNumber } from './haptics.js';
import { FILES } from './board-model.js';
import { fileFrequency, TONE_DEFAULTS } from './navigation-tones.js';

export const MARCH_DEFAULTS = { dropDb: 4, leapVolume: 0.3 };

export function dropGain(db) {
  return 10 ** (-clampNumber(db, 0, 12, MARCH_DEFAULTS.dropDb) / 20);
}

// One sine glide over the whole journey, up a perfect fifth from the tone of
// the file the knight leaves. No new knock is added: the ordinary landing knock follows.
export function leapRecipe({ from, seconds, volume = MARCH_DEFAULTS.leapVolume, base = TONE_DEFAULTS.base, step = TONE_DEFAULTS.step }) {
  const fileIndex = Math.max(0, FILES.indexOf(from?.[0]));
  const start = fileFrequency(fileIndex, base, step);
  const length = Math.max(0.2, Number(seconds) || 0.2);
  return {
    layers: [{
      kind: 'tone', wave: 'sine', freq: start, freqEnd: start * 1.5, at: 0,
      attack: Math.min(0.15, length * 0.2), decay: Math.max(0.1, length - 0.15), gain: 0.2 * clampNumber(volume, 0, 1, MARCH_DEFAULTS.leapVolume),
    }],
  };
}

export function marchDropSpeech(value) {
  return `March knock drop, ${clampNumber(value, 0, 12, 4)} decibels`;
}
export function leapVolumeSpeech(value) {
  return `Knight leap volume, ${Math.round(clampNumber(value, 0, 1, 0.3) * 100)} percent`;
}
