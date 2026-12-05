// One list of every new switch and slider, shared by the page, the wiring and the tests.

import { HAPTIC_DEFAULTS, hapticCentreSpeech, hapticEndgameSpeech, hapticStrengthSpeech } from './haptics.js';
import {
  TONE_DEFAULTS, baseFrequencySpeech, fileVolumeSpeech, pulseRateSpeech, pulseVolumeSpeech, rankVolumeSpeech, stepFrequencySpeech,
} from './navigation-tones.js';
import { ENSEMBLE_DEFAULTS, ensembleSecondsSpeech, ensembleThresholdSpeech, ensembleVolumeSpeech } from './clock-ensemble.js';
import { MARCH_DEFAULTS, leapVolumeSpeech, marchDropSpeech } from './march-shaping.js';

export const EXTRA_SWITCHES = [
  { id: 'explorer-switch', key: 'pc-x-explorer', label: 'Board explorer' },
  { id: 'haptics-switch', key: 'pc-x-haptics', label: 'Touch haptics' },
  { id: 'tones-switch', key: 'pc-x-tones', label: 'Navigation tones' },
  { id: 'ensemble-switch', key: 'pc-x-ensemble', label: 'Nightfire clock ensemble' },
  { id: 'march-switch', key: 'pc-x-march', label: 'March shaping and knight leap' },
];

const slider = (group, id, name, label, min, max, step, value, speech) => ({ group, id, name, key: `pc-x-${id}`, label, min, max, step, value, speech });

export const EXTRA_SLIDERS = [
  slider('haptics', 'haptic-strength', 'strength', 'Haptic strength', 0.5, 3, 0.1, HAPTIC_DEFAULTS.strength, hapticStrengthSpeech),
  slider('haptics', 'haptic-centre', 'centre', 'Centre boost', 0, 2, 0.1, HAPTIC_DEFAULTS.centre, hapticCentreSpeech),
  slider('haptics', 'haptic-endgame', 'endgame', 'Endgame boost', 0, 3, 0.1, HAPTIC_DEFAULTS.endgame, hapticEndgameSpeech),
  slider('tones', 'tone-base', 'base', 'Base frequency', 100, 600, 10, TONE_DEFAULTS.base, baseFrequencySpeech),
  slider('tones', 'tone-step', 'step', 'Step between files', 20, 200, 5, TONE_DEFAULTS.step, stepFrequencySpeech),
  slider('tones', 'tone-file-volume', 'fileVolume', 'File tone volume', 0, 1, 0.05, TONE_DEFAULTS.fileVolume, fileVolumeSpeech),
  slider('tones', 'tone-rank-volume', 'rankVolume', 'Rank tone volume', 0, 1, 0.05, TONE_DEFAULTS.rankVolume, rankVolumeSpeech),
  slider('tones', 'tone-pulse-rate', 'pulseRate', 'Pulse rate', 2, 16, 0.5, TONE_DEFAULTS.pulseRate, pulseRateSpeech),
  slider('tones', 'tone-pulse-volume', 'pulseVolume', 'Pulse volume', 0, 1, 0.05, TONE_DEFAULTS.pulseVolume, pulseVolumeSpeech),
  slider('ensemble', 'ensemble-volume', 'volume', 'Ensemble volume', 0, 1.5, 0.05, ENSEMBLE_DEFAULTS.volume, ensembleVolumeSpeech),
  slider('ensemble', 'ensemble-threshold', 'threshold', 'Urgency threshold', 5, 90, 5, ENSEMBLE_DEFAULTS.threshold, ensembleThresholdSpeech),
  slider('ensemble', 'ensemble-seconds', 'seconds', 'Time per move', 10, 300, 5, ENSEMBLE_DEFAULTS.seconds, ensembleSecondsSpeech),
  slider('march', 'march-drop', 'dropDb', 'March knock drop', 0, 12, 0.5, MARCH_DEFAULTS.dropDb, marchDropSpeech),
  slider('march', 'leap-volume', 'leapVolume', 'Knight leap volume', 0, 1, 0.05, MARCH_DEFAULTS.leapVolume, leapVolumeSpeech),
];

export function sliderSpeech(spec, value) {
  return spec.speech(Number(value));
}
export function sliderReadout(spec, value) {
  const text = sliderSpeech(spec, value);
  return text.slice(text.indexOf(', ') + 2);
}
