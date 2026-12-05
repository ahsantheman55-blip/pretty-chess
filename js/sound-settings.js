// Drum, tick, pause-scale and engine-depth settings.
// All sliders are continuous: there are no fixed drum presets here.
// A sound preset (see js/presets.js) only moves these sliders.

export function clamp(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
}

export function qualityWord(value, words) {
  if (!words?.length) return '';
  const t = clamp(value, 0, 1);
  const index = Math.min(words.length - 1, Math.round(t * (words.length - 1)));
  return words[index];
}

export function spokenValue(label, word) {
  return `${label}, ${word}`;
}

export const SIZE_WORDS = ['very small', 'small', 'medium', 'large', 'very large'];
export const BASS_WORDS = ['none', 'a little', 'medium', 'a lot', 'full'];
export const VELOCITY_WORDS = ['very soft', 'soft', 'medium', 'hard', 'very hard'];
export const SPEED_WORDS = ['very slow', 'slow', 'medium', 'fast', 'very fast'];
export const SENSITIVITY_WORDS = ['only the biggest shifts', 'big shifts', 'medium', 'quite sensitive', 'very sensitive'];

export const DRUM_DEFAULTS = { size: 0.5, bass: 0.35, volume: 3, velocity: 0.55 };
export const DRUM_RANGES = {
  size: { min: 0, max: 1, step: 0.05, default: 0.5 },
  bass: { min: 0, max: 1, step: 0.05, default: 0.35 },
  volume: { min: 0, max: 6, step: 0.1, default: 3 },
  velocity: { min: 0, max: 1, step: 0.05, default: 0.55 },
};

export const TICK_DEFAULTS = { speed: 0.7, volume: 0.45 };
export const TICK_RANGES = {
  speed: { min: 0, max: 1, step: 0.05, default: 0.7 },
  volume: { min: 0, max: 1.5, step: 0.05, default: 0.45 },
};
export const TICK_DUCK = 0.18;

export const GREAT_CLOCK_DEFAULTS = { volume: 0.8, sensitivity: 0.5, oncePerShift: true, cooldownPlies: 4 };
export const GREAT_CLOCK_RANGES = {
  volume: { min: 0, max: 1.5, step: 0.05, default: 0.8 },
  sensitivity: { min: 0, max: 1, step: 0.05, default: 0.5 },
};

export const PAUSE_SCALE_RANGE = { min: 0.4, max: 2.5, step: 0.1, default: 1 };
export const ENGINE_DEPTH_RANGE = { min: 2, max: 21, step: 1, default: 21 };
export const FULL_DEPTH = 21;

// Bigger means lower and longer. Bass is a separate low-end weight.
// Velocity is strike hardness: a harder hit is brighter and has a sharper start.
export function drumShape(settings = {}) {
  const size = clamp(settings.size ?? DRUM_DEFAULTS.size, 0, 1);
  const bass = clamp(settings.bass ?? DRUM_DEFAULTS.bass, 0, 1);
  const volume = clamp(settings.volume ?? DRUM_DEFAULTS.volume, 0, DRUM_RANGES.volume.max);
  const velocity = clamp(settings.velocity ?? DRUM_DEFAULTS.velocity, 0, 1);
  return {
    size,
    bass,
    volume,
    velocity,
    pitchScale: 2 ** ((0.5 - size) * 1.2),
    durationScale: 0.55 + size * 1.1,
    bassGain: bass * 0.75,
    subFreq: 52 - size * 18,
    attack: 0.018 - velocity * 0.015,
    transientGain: 0.04 + velocity * 0.38,
    transientFreq: 1600 + velocity * 3000,
  };
}

export function applyDrumShape(event, shape) {
  return {
    ...event,
    frequency: event.frequency * shape.pitchScale,
    duration: event.duration * shape.durationScale,
    gain: event.gain * shape.volume,
    attack: shape.attack,
    bassGain: event.gain * shape.volume * shape.bassGain,
    subFreq: shape.subFreq,
    transientGain: shape.transientGain * shape.volume,
    transientFreq: shape.transientFreq,
  };
}

// Turn a rank and file plan into a recipe the synth can play, including the
// bass weight and the velocity transient.
export function drumRecipeFromPlan(plan, shape) {
  const layers = [];
  for (const event of plan) {
    const shaped = applyDrumShape(event, shape);
    const attack = Math.max(0.001, shaped.attack ?? shape.attack);
    layers.push({
      kind: 'tone',
      wave: event.type || 'sine',
      freq: shaped.frequency,
      at: shaped.at,
      attack,
      decay: Math.max(0.04, shaped.duration),
      gain: shaped.gain,
    });
    if (shaped.bassGain > 0.01) {
      layers.push({
        kind: 'tone',
        wave: 'sine',
        freq: Math.max(32, shaped.subFreq),
        at: shaped.at,
        attack: attack + 0.008,
        decay: Math.max(0.06, shaped.duration * 1.25),
        gain: shaped.bassGain,
      });
    }
    if (shaped.transientGain > 0.02) {
      layers.push({
        kind: 'noise',
        at: shaped.at,
        attack: 0.001,
        decay: 0.01 + attack,
        gain: shaped.transientGain,
        filter: 'bandpass',
        filterFreq: shaped.transientFreq,
        q: 1.1,
      });
    }
  }
  return { layers };
}

export function tinkleRecipe(direction, shape, { gain = 0.08 } = {}) {
  const notes = [1568, 1760, 1976].map((freq) => freq * shape.pitchScale);
  const ordered = direction < 0 ? [...notes].reverse() : notes;
  const decay = 0.22 * shape.durationScale;
  const level = gain * shape.volume;
  const layers = ordered.flatMap((freq, index) => {
    const at = index * (0.07 * (0.8 + shape.size * 0.4));
    const parts = [
      { kind: 'tone', wave: 'sine', freq, at, attack: shape.attack, decay, gain: level, partials: [[1, 1], [2.76, 0.3]], tilt: 0.4 },
    ];
    if (shape.transientGain > 0.02) {
      parts.push({ kind: 'noise', at, attack: 0.001, decay: 0.012, gain: shape.transientGain * 0.35, filter: 'bandpass', filterFreq: freq * 1.5, q: 2 });
    }
    return parts;
  });
  return { layers };
}

// Speed 0 is a slow hover, about 620 ms. Speed 1 is a quick gentle tick, about 90 ms.
// Danger still shortens the gap a little, but the slider is in charge.
export function tickIntervalMs(speed, urgency = {}) {
  const t = clamp(speed, 0, 1);
  const base = 620 - t * 530;
  let scale = 1;
  if (urgency.hanging || urgency.evalAgainst) scale = 0.78;
  else if (urgency.urge) scale = 0.86;
  else if (urgency.quiet || urgency.ahead) scale = 1.1;
  return Math.round(Math.min(900, Math.max(80, base * scale)));
}

// A fast, soft wooden tick in the same family as the drums and pause gates.
export function tempoTickRecipe({ pan = 0, volume = 0.45, duck = 1 } = {}) {
  const gain = 0.11 * clamp(volume, 0, 1.5) * clamp(duck, 0, 1);
  return {
    layers: [
      { kind: 'noise', at: 0, attack: 0.001, decay: 0.016, gain: gain * 0.65, filter: 'bandpass', filterFreq: 1450, q: 1.8, pan },
      { kind: 'tone', wave: 'sine', freq: 210, at: 0, attack: 0.001, decay: 0.038, gain, pan, partials: [[1, 1], [2.5, 0.28]], tilt: 1 },
    ],
  };
}

// Sensitivity 0 is picky (only huge shifts). Sensitivity 1 is very ready to toll.
export function greatClockThreshold(sensitivity) {
  return 0.7 - clamp(sensitivity, 0, 1) * 0.55;
}

export function depthSpeech(value) {
  const depth = Math.round(Number(value));
  if (!Number.isFinite(depth) || depth >= FULL_DEPTH) return 'Full strength, no ply limit';
  const moves = depth / 2;
  let moveWords;
  if (moves === 1) moveWords = 'one move';
  else if (moves === 1.5) moveWords = 'one and a half moves';
  else if (Number.isInteger(moves)) moveWords = `${moves} moves`;
  else moveWords = `${moves} moves`;
  const plyWord = depth === 1 ? 'ply' : 'plies';
  return `${depth} ${plyWord}, about ${moveWords}`;
}

export function isFullDepth(value) {
  const depth = Number(value);
  return !Number.isFinite(depth) || depth >= FULL_DEPTH;
}

export function goCommand({ depth, moveTime }) {
  if (isFullDepth(depth)) return `go movetime ${moveTime}`;
  return `go depth ${Math.round(clamp(depth, 2, 20))}`;
}

export function percentSpeech(value) {
  return `${Math.round(clamp(value, 0, 1.5) * 100)} percent`;
}

export function drumSizeSpeech(value) {
  return spokenValue('Drum size', qualityWord(value, SIZE_WORDS));
}

export function drumBassSpeech(value) {
  return spokenValue('Bass amount', qualityWord(value, BASS_WORDS));
}

export function drumVolumeSpeech(value) {
  const percent = Math.round(clamp(value, 0, DRUM_RANGES.volume.max) * 100);
  return spokenValue('Drum volume', `${percent} percent`);
}

export function drumVelocitySpeech(value) {
  return spokenValue('Velocity', qualityWord(value, VELOCITY_WORDS));
}

export function tickSpeedSpeech(value) {
  const interval = tickIntervalMs(value);
  const perSecond = (1000 / interval).toFixed(1);
  return spokenValue('Tick speed', `${qualityWord(value, SPEED_WORDS)}, about ${perSecond} ticks a second`);
}

export function tickVolumeSpeech(value) {
  return spokenValue('Tick volume', percentSpeech(value));
}

export function greatClockVolumeSpeech(value) {
  return spokenValue('Great clock volume', percentSpeech(value));
}

export function greatClockSensitivitySpeech(value) {
  return spokenValue('Great clock sensitivity', qualityWord(value, SENSITIVITY_WORDS));
}

export function pauseScaleSpeech(value) {
  return spokenValue('Pause length scale', `${Number(value).toFixed(1)} times`);
}
