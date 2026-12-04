// Intention nudges: short pulses and glides that mark the squares a piece
// can legally reach, or the path of a move just played.
//
// When they fire (the Intention nudges switch is off by default):
// - After a move has been announced, once Daniel has finished speaking and
//   the destination drums and rank tinkle have finished, and not over the
//   great clock or a pause chime: one event per square on that move's path.
// - When a piece is chosen in Follow one piece, or when Where is my piece?
//   is used on a living piece: a preview of every legal move from that
//   square, ray by ray, only for squares the piece can legally reach.
// - Hear intention nudge plays the focused piece's preview if one is being
//   followed, or a practice knight path from e4 to d6 if not.
//
// This has not been tested on a real iPhone 11 with VoiceOver.

import { Chess } from '../vendor/chess.js';
import { clamp, spokenValue } from './sound-settings.js';

export const NUDGE_DEFAULTS = {
  on: false,
  diagonals: false,
  clamp: true,
  centreInterval: 2,
  centreTimbre: 0.4,
  glideCentre: 700,
  glideDepth: 2,
  glideTimeMs: 90,
  panWidth: 0.3,
  pulseCentre: 2200,
  pulseLengthMs: 40,
  pulseGapMs: 70,
  chirpCents: 50,
  pitchStepCents: 25,
  dropDb: 2,
  cap: 7,
  joinGapMs: 60,
  volume: 0.7,
};

export const NUDGE_RANGES = {
  centreInterval: { min: 0, max: 5, step: 0.5, default: 2 },
  centreTimbre: { min: 0, max: 1, step: 0.05, default: 0.4 },
  glideCentre: { min: 600, max: 850, step: 10, default: 700 },
  glideDepth: { min: 0.5, max: 5, step: 0.5, default: 2 },
  glideTimeMs: { min: 40, max: 200, step: 10, default: 90 },
  panWidth: { min: 0, max: 1, step: 0.05, default: 0.3 },
  pulseCentre: { min: 2050, max: 2350, step: 10, default: 2200 },
  pulseLengthMs: { min: 20, max: 80, step: 5, default: 40 },
  pulseGapMs: { min: 40, max: 150, step: 5, default: 70 },
  chirpCents: { min: 0, max: 150, step: 10, default: 50 },
  pitchStepCents: { min: 0, max: 100, step: 5, default: 25 },
  dropDb: { min: 0, max: 4, step: 0.5, default: 2 },
  cap: { min: 3, max: 7, step: 1, default: 7 },
  joinGapMs: { min: 20, max: 120, step: 10, default: 60 },
  volume: { min: 0, max: 1.5, step: 0.05, default: 0.7 },
};

// Bands already used by other Pretty Chess sounds, plus the decided Newspaper
// corner beats (White near 170 Hz, Black near 900 Hz, stamp from 2.5 kHz).
const RESERVED_BANDS = [
  [150, 190],
  [200, 220],
  [380, 405],
  [560, 610],
  [850, 950],
  [1140, 1210],
  [1410, 1500],
  [1540, 2020],
  [2450, 20000],
];

const RAY_GAP_MS = 150;
const BASE_GAIN = 0.16;

export function nudgeSettings(raw = {}) {
  const next = { ...NUDGE_DEFAULTS };
  for (const key of Object.keys(NUDGE_DEFAULTS)) {
    if (raw[key] == null) continue;
    if (key === 'on' || key === 'diagonals' || key === 'clamp') {
      next[key] = Boolean(raw[key]);
      continue;
    }
    const range = NUDGE_RANGES[key];
    next[key] = range ? clamp(raw[key], range.min, range.max) : Number(raw[key]);
  }
  return next;
}

export function centsToRatio(cents) {
  return 2 ** (cents / 1200);
}

export function semitoneRatio(semitones) {
  return 2 ** (semitones / 12);
}

export function fileIndex(square) {
  return square.charCodeAt(0) - 97;
}

export function rankOf(square) {
  return Number(square[1]);
}

export function isBlackHalf(square) {
  return rankOf(square) >= 5;
}

export function centreShiftSemitones(square, settings) {
  return isBlackHalf(square) ? settings.centreInterval : 0;
}

export function clampFrequency(hz, settings = NUDGE_DEFAULTS) {
  if (!settings.clamp) return hz;
  let freq = clampReserved(hz);
  if (freq > 2450) freq = 2450;
  return freq;
}

function clampReserved(hz) {
  let freq = hz;
  for (const [low, high] of RESERVED_BANDS) {
    if (high >= 20000) continue;
    if (freq > low && freq < high) {
      freq = freq - low <= high - freq ? low : high;
    }
  }
  return freq;
}

function withCentre(baseHz, square, settings) {
  const shifted = baseHz * semitoneRatio(centreShiftSemitones(square, settings));
  return settings.clamp ? clampReserved(shifted) : shifted;
}

function stepPitch(baseHz, index, towardHigher, settings) {
  const sign = towardHigher ? 1 : -1;
  return baseHz * centsToRatio(sign * index * settings.pitchStepCents);
}

function dropGain(index, settings) {
  return 10 ** ((-index * settings.dropDb) / 20);
}

function panFor(fileDelta, settings) {
  if (!settings.panWidth) return 0;
  if (fileDelta < 0) return -settings.panWidth;
  if (fileDelta > 0) return settings.panWidth;
  return 0;
}

function timbrePartials(square, settings) {
  const amount = isBlackHalf(square) ? settings.centreTimbre : 0;
  return [
    [1, 1],
    [2, 0.08 + amount * 0.28],
    [3, amount * 0.14],
  ];
}

function pulseFilter(square, settings) {
  const amount = isBlackHalf(square) ? settings.centreTimbre : 0;
  return 2400 + amount * 2000;
}

export function squaresAlong(from, to) {
  const fromFile = fileIndex(from);
  const fromRank = rankOf(from);
  const toFile = fileIndex(to);
  const toRank = rankOf(to);
  const fileStep = Math.sign(toFile - fromFile);
  const rankStep = Math.sign(toRank - fromRank);
  const distance = Math.max(Math.abs(toFile - fromFile), Math.abs(toRank - fromRank));
  if (!distance) return [];
  if (fileStep && rankStep && Math.abs(toFile - fromFile) !== Math.abs(toRank - fromRank)) {
    return [to];
  }
  const squares = [];
  for (let index = 1; index <= distance; index += 1) {
    squares.push(`${String.fromCharCode(97 + fromFile + fileStep * index)}${fromRank + rankStep * index}`);
  }
  return squares;
}

function directionOf(from, to) {
  return {
    fileDelta: Math.sign(fileIndex(to) - fileIndex(from)),
    rankDelta: Math.sign(rankOf(to) - rankOf(from)),
  };
}

function trimCap(squares, settings) {
  return squares.slice(0, Math.max(1, Math.round(settings.cap)));
}

function pulseEvent(square, index, towardHigher, settings, at) {
  const centre = withCentre(stepPitch(settings.pulseCentre, index, towardHigher, settings), square, settings);
  const end = settings.clamp ? clampReserved(centre * centsToRatio(settings.chirpCents)) : centre * centsToRatio(settings.chirpCents);
  return {
    kind: 'pulse',
    square,
    at,
    durationMs: settings.pulseLengthMs,
    freq: centre,
    freqEnd: end,
    gain: BASE_GAIN * settings.volume * dropGain(index, settings),
    pan: 0,
    partials: timbrePartials(square, settings),
    filterFreq: pulseFilter(square, settings),
  };
}

function horizontalGlide(square, fileDelta, index, settings, at) {
  const centre = withCentre(settings.glideCentre, square, settings);
  const ratio = semitoneRatio(settings.glideDepth);
  const freq = fileDelta < 0 ? centre : centre;
  const freqEnd = fileDelta < 0 ? centre / ratio : centre * ratio;
  return {
    kind: 'glide',
    square,
    at,
    durationMs: settings.glideTimeMs,
    freq,
    freqEnd,
    gain: BASE_GAIN * settings.volume * dropGain(index, settings) * 0.9,
    pan: panFor(fileDelta, settings),
    partials: timbrePartials(square, settings),
    filterFreq: 1800,
  };
}

function addPulse(events, square, index, towardHigher, settings, time) {
  events.push(pulseEvent(square, index, towardHigher, settings, time));
  return time + settings.pulseLengthMs + settings.pulseGapMs;
}

function addGlide(events, square, fileDelta, index, settings, time) {
  events.push(horizontalGlide(square, fileDelta, index, settings, time));
  return time + settings.glideTimeMs + settings.pulseGapMs;
}

function addDiagonal(events, square, fileDelta, index, towardHigher, settings, time) {
  const pulse = pulseEvent(square, index, towardHigher, settings, time);
  const glide = horizontalGlide(square, fileDelta, index, settings, time);
  glide.kind = 'mini-glide';
  glide.durationMs = Math.min(settings.glideTimeMs, settings.pulseLengthMs + 20);
  events.push(pulse, glide);
  return time + Math.max(settings.pulseLengthMs, glide.durationMs) + settings.pulseGapMs;
}


function capEventBand(events, settings) {
  if (!settings.clamp || !events.length) return events;
  for (const event of events) {
    event.freq = clampReserved(event.freq);
    event.freqEnd = clampReserved(event.freqEnd);
  }
  const highest = Math.max(...events.flatMap((event) => [event.freq, event.freqEnd]));
  if (highest > 2450) {
    const scale = 2450 / highest;
    for (const event of events) {
      event.freq *= scale;
      event.freqEnd *= scale;
    }
  }
  return events;
}

export function planSliderPath(from, to, settings, { diagonals = settings.diagonals } = {}) {
  const squares = trimCap(squaresAlong(from, to), settings);
  const { fileDelta, rankDelta } = directionOf(from, to);
  const diagonal = Boolean(fileDelta && rankDelta);
  const events = [];
  let time = 0;
  squares.forEach((square, index) => {
    if (diagonal && diagonals) {
      time = addDiagonal(events, square, fileDelta, index, rankDelta > 0, settings, time);
    } else if (diagonal && !diagonals) {
      time = addPulse(events, square, index, rankDelta > 0, settings, time);
    } else if (fileDelta && !rankDelta) {
      time = addGlide(events, square, fileDelta, index, settings, time);
    } else {
      time = addPulse(events, square, index, rankDelta > 0, settings, time);
    }
  });
  capEventBand(events, settings);
  return { kind: 'path', from, to, events, durationMs: durationOf(events) };
}

export function knightShape(from, to) {
  const fileDelta = fileIndex(to) - fileIndex(from);
  const rankDelta = rankOf(to) - rankOf(from);
  return {
    fileSteps: Math.abs(fileDelta),
    rankSteps: Math.abs(rankDelta),
    fileDelta: Math.sign(fileDelta),
    rankDelta: Math.sign(rankDelta),
  };
}


export function knightStepSquares(from, to) {
  const shape = knightShape(from, to);
  const fromFile = fileIndex(from);
  const fromRank = rankOf(from);
  if (shape.rankSteps === 2) {
    return [
      `${String.fromCharCode(97 + fromFile)}${fromRank + shape.rankDelta}`,
      `${String.fromCharCode(97 + fromFile)}${fromRank + shape.rankDelta * 2}`,
      to,
    ];
  }
  return [
    `${String.fromCharCode(97 + fromFile + shape.fileDelta)}${fromRank}`,
    `${String.fromCharCode(97 + fromFile + shape.fileDelta * 2)}${fromRank}`,
    to,
  ];
}

export function planKnightPath(from, to, settings) {
  const shape = knightShape(from, to);
  if (shape.fileSteps + shape.rankSteps !== 3 || !shape.fileSteps || !shape.rankSteps) {
    return { kind: 'knight', from, to, events: [], durationMs: 0 };
  }
  const steps = knightStepSquares(from, to);
  const events = [];
  let time = 0;
  const towardHigher = shape.rankDelta > 0;
  if (shape.rankSteps === 2) {
    time = addPulse(events, steps[0], 0, towardHigher, settings, time);
    time = addPulse(events, steps[1], 1, towardHigher, settings, time);
    time = time - settings.pulseGapMs + settings.joinGapMs;
    time = addGlide(events, to, shape.fileDelta, 2, settings, time);
  } else {
    time = addGlide(events, steps[0], shape.fileDelta, 0, settings, time);
    time = addGlide(events, steps[1], shape.fileDelta, 1, settings, time);
    time = time - settings.pulseGapMs + settings.joinGapMs;
    time = addPulse(events, to, 2, towardHigher, settings, time);
  }
  capEventBand(events, settings);
  return { kind: 'knight', from, to, events, durationMs: durationOf(events) };
}

export function planMovePath(move, settings = NUDGE_DEFAULTS) {
  const options = nudgeSettings(settings);
  if (!move?.from || !move?.to) return { kind: 'empty', events: [], durationMs: 0 };
  const piece = move.piece || move.type || '';
  if (piece === 'n') return planKnightPath(move.from, move.to, options);
  return planSliderPath(move.from, move.to, options, { diagonals: options.diagonals });
}

function rayKey(from, to) {
  const { fileDelta, rankDelta } = directionOf(from, to);
  return `${fileDelta},${rankDelta}`;
}

export function legalMovesFrom(fen, square) {
  try {
    const board = new Chess(fen);
    const piece = board.get(square);
    if (!piece) return [];
    const parts = String(fen).split(' ');
    if (parts[1] && parts[1] !== piece.color) {
      parts[1] = piece.color;
      parts[3] = '-';
      const flipped = new Chess(parts.join(' '));
      return flipped.moves({ square, verbose: true }) || [];
    }
    return board.moves({ square, verbose: true }) || [];
  } catch {
    return [];
  }
}

export function planLegalReach(fen, square, settings = NUDGE_DEFAULTS) {
  const options = nudgeSettings(settings);
  const moves = legalMovesFrom(fen, square);
  const piece = moves[0]?.piece;
  const groups = new Map();
  for (const move of moves) {
    const key = piece === 'n' ? `n:${move.to}` : rayKey(square, move.to);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(move);
  }
  const events = [];
  let time = 0;
  const rays = [];
  for (const group of groups.values()) {
    group.sort((a, b) => squaresAlong(square, a.to).length - squaresAlong(square, b.to).length);
    const farthest = group[group.length - 1];
    const plan = planMovePath({ from: square, to: farthest.to, piece: farthest.piece }, options);
    const shifted = plan.events.map((event) => ({ ...event, at: event.at + time }));
    events.push(...shifted);
    rays.push({ to: farthest.to, count: plan.events.filter((event) => event.kind !== 'mini-glide').length });
    time = durationOf(events) + RAY_GAP_MS;
  }
  return { kind: 'reach', from: square, rays, events, durationMs: durationOf(events) };
}

export function practiceKnightPlan(settings = NUDGE_DEFAULTS) {
  return planKnightPath('e4', 'd6', nudgeSettings(settings));
}

function durationOf(events) {
  if (!events.length) return 0;
  return Math.max(...events.map((event) => event.at + event.durationMs));
}

export function nudgeRecipe(plan, settings = NUDGE_DEFAULTS) {
  const options = nudgeSettings(settings);
  const layers = [];
  for (const event of plan.events || []) {
    const at = (event.at || 0) / 1000;
    const decay = Math.max(0.02, event.durationMs / 1000);
    layers.push({
      kind: 'tone',
      wave: 'sine',
      freq: event.freq,
      freqEnd: event.freqEnd,
      at,
      attack: 0.004,
      decay,
      gain: event.gain,
      pan: event.pan || 0,
      partials: event.partials || [[1, 1]],
      tilt: 0.5,
      filter: 'lowpass',
      filterFreq: event.filterFreq || 3000,
      q: 0.8,
    });
  }
  return { layers, durationMs: durationOf(plan.events || []), clamp: options.clamp };
}

export function planDurationMs(plan) {
  return plan?.durationMs || durationOf(plan?.events || []);
}

function formatNumber(value, digits) {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  return digits == null ? String(number) : number.toFixed(digits);
}

export function centreIntervalSpeech(value) {
  return spokenValue('Centre-line interval', `${formatNumber(value, 1)} semitones`);
}

export function centreTimbreSpeech(value) {
  return spokenValue('Centre-line timbre', `${Math.round(clamp(value, 0, 1) * 100)} percent`);
}

export function glideCentreSpeech(value) {
  return spokenValue('Glide centre', `${Math.round(value)} hertz`);
}

export function glideDepthSpeech(value) {
  return spokenValue('Glide depth', `${formatNumber(value, 1)} semitones`);
}

export function glideTimeSpeech(value) {
  return spokenValue('Glide time', `${Math.round(value)} milliseconds`);
}

export function panWidthSpeech(value) {
  return spokenValue('Headphone pan width', `${Math.round(clamp(value, 0, 1) * 100)} percent`);
}

export function pulseCentreSpeech(value) {
  return spokenValue('Pulse centre', `${Math.round(value)} hertz`);
}

export function pulseLengthSpeech(value) {
  return spokenValue('Pulse length', `${Math.round(value)} milliseconds`);
}

export function pulseGapSpeech(value) {
  return spokenValue('Gap between pulses', `${Math.round(value)} milliseconds`);
}

export function chirpSpeech(value) {
  return spokenValue('Upward chirp', `${Math.round(value)} cents`);
}

export function pitchStepSpeech(value) {
  return spokenValue('Pitch step per square', `${Math.round(value)} cents`);
}

export function dropSpeech(value) {
  return spokenValue('Loudness drop per pulse', `${formatNumber(value, 1)} decibels`);
}

export function capSpeech(value) {
  return spokenValue('Pulse count cap', `${Math.round(value)}`);
}

export function joinGapSpeech(value) {
  return spokenValue('Join gap after a knight\'s pulses', `${Math.round(value)} milliseconds`);
}

export function nudgeVolumeSpeech(value) {
  return spokenValue('Nudge volume', `${Math.round(clamp(value, 0, 1.5) * 100)} percent`);
}

export function nudgeSnapshotDefaults() {
  return {
    nudgesOn: NUDGE_DEFAULTS.on,
    nudgeDiagonals: NUDGE_DEFAULTS.diagonals,
    nudgeClamp: NUDGE_DEFAULTS.clamp,
    nudgeCentreInterval: NUDGE_DEFAULTS.centreInterval,
    nudgeCentreTimbre: NUDGE_DEFAULTS.centreTimbre,
    nudgeGlideCentre: NUDGE_DEFAULTS.glideCentre,
    nudgeGlideDepth: NUDGE_DEFAULTS.glideDepth,
    nudgeGlideTimeMs: NUDGE_DEFAULTS.glideTimeMs,
    nudgePanWidth: NUDGE_DEFAULTS.panWidth,
    nudgePulseCentre: NUDGE_DEFAULTS.pulseCentre,
    nudgePulseLengthMs: NUDGE_DEFAULTS.pulseLengthMs,
    nudgePulseGapMs: NUDGE_DEFAULTS.pulseGapMs,
    nudgeChirpCents: NUDGE_DEFAULTS.chirpCents,
    nudgePitchStepCents: NUDGE_DEFAULTS.pitchStepCents,
    nudgeDropDb: NUDGE_DEFAULTS.dropDb,
    nudgeCap: NUDGE_DEFAULTS.cap,
    nudgeJoinGapMs: NUDGE_DEFAULTS.joinGapMs,
    nudgeVolume: NUDGE_DEFAULTS.volume,
  };
}
