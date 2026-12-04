// Trippy sound presets. Each one only moves sliders and switches. After a
// flick, any slider can still be tweaked. "Back to my settings" puts the
// listener's own last values back.

import { DRUM_DEFAULTS, FULL_DEPTH, GREAT_CLOCK_DEFAULTS, TICK_DEFAULTS } from './sound-settings.js';
import { nudgeSnapshotDefaults } from './nudges.js';

export const PRESET_MINE = 'mine';

export const DEFAULT_SNAPSHOT = {
  drumSize: DRUM_DEFAULTS.size,
  drumBass: DRUM_DEFAULTS.bass,
  drumVolume: DRUM_DEFAULTS.volume,
  drumVelocity: DRUM_DEFAULTS.velocity,
  tickSpeed: TICK_DEFAULTS.speed,
  tickVolume: TICK_DEFAULTS.volume,
  tempoOn: false,
  greatClockOn: false,
  greatClockVolume: GREAT_CLOCK_DEFAULTS.volume,
  greatClockSensitivity: GREAT_CLOCK_DEFAULTS.sensitivity,
  greatClockOnce: true,
  pauseScale: 1,
  engineDepth: FULL_DEPTH,
  fileGap: 0.5,
  soundVolume: 1,
  drumsOn: false,
  pianoOn: false,
  ringOn: true,
  tinkleOn: true,
  gatesOn: true,
  equipmentOn: false,
  militaryOn: false,
  ...nudgeSnapshotDefaults(),
};

export const PRESETS = [
  {
    id: 'moonlit-cavern',
    name: 'Moonlit cavern',
    description: 'Huge soft drums in a deep space, slow hovering ticks, and a watchful great clock. Pauses stretch out.',
    values: {
      drumSize: 0.95, drumBass: 0.9, drumVolume: 1.2, drumVelocity: 0.25,
      tickSpeed: 0.25, tickVolume: 0.3, tempoOn: true,
      greatClockOn: true, greatClockVolume: 0.95, greatClockSensitivity: 0.7, greatClockOnce: true,
      pauseScale: 1.8, engineDepth: 12, fileGap: 0.55, soundVolume: 1,
      drumsOn: true, pianoOn: false, ringOn: true, tinkleOn: true, gatesOn: true,
      equipmentOn: false, militaryOn: false,
    ...nudgeSnapshotDefaults(),
    },
  },
  {
    id: 'electric-ants',
    name: 'Electric ants',
    description: 'Tiny, hard, close-together drums and very fast ticks. Pauses are short. The engine looks a little way ahead.',
    values: {
      drumSize: 0.05, drumBass: 0.15, drumVolume: 1.35, drumVelocity: 0.95,
      tickSpeed: 1, tickVolume: 0.7, tempoOn: true,
      greatClockOn: true, greatClockVolume: 0.4, greatClockSensitivity: 0.2, greatClockOnce: true,
      pauseScale: 0.45, engineDepth: 5, fileGap: 0.15, soundVolume: 1.1,
      drumsOn: true, pianoOn: true, ringOn: false, tinkleOn: true, gatesOn: true,
      equipmentOn: false, militaryOn: false,
    ...nudgeSnapshotDefaults(),
    },
  },
  {
    id: 'oracle-at-two-plies',
    name: 'Oracle at two plies',
    description: 'The engine looks only two plies ahead, so its mood swings, and the great clock is very ready to toll.',
    values: {
      drumSize: 0.7, drumBass: 0.55, drumVolume: 1, drumVelocity: 0.4,
      tickSpeed: 0.4, tickVolume: 0.5, tempoOn: true,
      greatClockOn: true, greatClockVolume: 1, greatClockSensitivity: 0.95, greatClockOnce: false,
      pauseScale: 1.3, engineDepth: 2, fileGap: 0.5, soundVolume: 1,
      drumsOn: true, pianoOn: false, ringOn: true, tinkleOn: true, gatesOn: true,
      equipmentOn: true, militaryOn: false,
    ...nudgeSnapshotDefaults(),
    },
  },
  {
    id: 'thunder-tea-ceremony',
    name: 'Thunder tea ceremony',
    description: 'The largest, bassiest drums, hard strikes, long pauses and a loud great clock, with slow ticks underneath.',
    values: {
      drumSize: 1, drumBass: 1, drumVolume: 1.5, drumVelocity: 0.85,
      tickSpeed: 0.15, tickVolume: 0.55, tempoOn: true,
      greatClockOn: true, greatClockVolume: 1.2, greatClockSensitivity: 0.55, greatClockOnce: true,
      pauseScale: 2.2, engineDepth: 8, fileGap: 0.6, soundVolume: 1.15,
      drumsOn: true, pianoOn: false, ringOn: true, tinkleOn: true, gatesOn: true,
      equipmentOn: false, militaryOn: true,
    ...nudgeSnapshotDefaults(),
    },
  },
  {
    id: 'kaleidoscope-corridor',
    name: 'Kaleidoscope corridor',
    description: 'Piano, equipment and quick ticks all at once, with a shallow three-ply engine.',
    values: {
      drumSize: 0.35, drumBass: 0.6, drumVolume: 1.1, drumVelocity: 0.7,
      tickSpeed: 0.85, tickVolume: 0.6, tempoOn: true,
      greatClockOn: true, greatClockVolume: 0.65, greatClockSensitivity: 0.6, greatClockOnce: true,
      pauseScale: 0.8, engineDepth: 3, fileGap: 0.35, soundVolume: 1.05,
      drumsOn: true, pianoOn: true, ringOn: true, tinkleOn: true, gatesOn: true,
      equipmentOn: true, militaryOn: false,
    ...nudgeSnapshotDefaults(),
    },
  },
  {
    id: 'deep-well',
    name: 'Deep well, full strength',
    description: 'Large soft drums, a quiet hover, a rarer great clock, and the engine at full strength.',
    values: {
      drumSize: 0.8, drumBass: 0.75, drumVolume: 0.9, drumVelocity: 0.35,
      tickSpeed: 0.35, tickVolume: 0.25, tempoOn: true,
      greatClockOn: true, greatClockVolume: 0.85, greatClockSensitivity: 0.3, greatClockOnce: true,
      pauseScale: 1.1, engineDepth: FULL_DEPTH, fileGap: 0.5, soundVolume: 0.95,
      drumsOn: true, pianoOn: false, ringOn: true, tinkleOn: true, gatesOn: true,
      equipmentOn: false, militaryOn: false,
    ...nudgeSnapshotDefaults(),
    },
  },
];

export function presetById(id) {
  return PRESETS.find((preset) => preset.id === id) || null;
}

export function applyPreset(target, values) {
  const next = { ...target, ...values };
  return next;
}
