// Touchscreen piece-analyser haptics. A pattern encodes the piece (number of
// pulses: pawn 1 up to king 6) and its colour (white pulses are spaced out,
// black pulses are tight). How strongly the square is placed sets the pulse
// length: centre squares buzz longer, and the centre boost grows as material
// leaves the board.

import { centrality, endgameFactor } from './board-model.js';

export const PIECE_PULSES = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
export const BASE_PULSE_MS = 28;
export const MAX_PULSE_MS = 240;
export const GAP_MS = { w: 90, b: 38 };

export const HAPTIC_DEFAULTS = { strength: 1, centre: 0.8, endgame: 1 };

export function clampNumber(value, min, max, fallback = min) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function hapticsSupported(nav = (typeof navigator === 'undefined' ? null : navigator)) {
  return Boolean(nav) && typeof nav.vibrate === 'function';
}

export function hapticsNote(supported) {
  return supported
    ? 'This device can vibrate, so touch haptics should work here (Android Chrome). Use Test vibration to feel one.'
    : 'This device cannot vibrate. iPhone Safari has no vibration support, so touch haptics will not work here. The navigation tones still work.';
}

// Extra length on top of the base pulse, as a multiple of 1.
export function placementBoost({ square, board, settings = HAPTIC_DEFAULTS }) {
  const centre = clampNumber(settings.centre, 0, 2, HAPTIC_DEFAULTS.centre);
  const endgame = clampNumber(settings.endgame, 0, 3, HAPTIC_DEFAULTS.endgame);
  return centre * centrality(square) * (1 + endgame * endgameFactor(board || {}));
}

export function pulseMs({ square, board, settings = HAPTIC_DEFAULTS }) {
  const strength = clampNumber(settings.strength, 0.5, 3, HAPTIC_DEFAULTS.strength);
  const length = BASE_PULSE_MS * strength * (1 + placementBoost({ square, board, settings }));
  return Math.round(Math.min(MAX_PULSE_MS, Math.max(5, length)));
}

// [on, off, on, off, ...] in milliseconds, ready for navigator.vibrate.
export function hapticPattern({ square, board, settings = HAPTIC_DEFAULTS }) {
  const piece = board?.[square];
  const length = pulseMs({ square, board, settings });
  if (!piece) return [Math.max(5, Math.round(length * 0.4))];
  const count = PIECE_PULSES[piece.type] || 1;
  const gap = GAP_MS[piece.color] ?? GAP_MS.w;
  const pattern = [];
  for (let index = 0; index < count; index += 1) {
    if (index) pattern.push(gap);
    pattern.push(length);
  }
  return pattern;
}

export function hapticStrengthSpeech(value) {
  return `Haptic strength, ${Math.round(clampNumber(value, 0.5, 3, 1) * 100)} percent`;
}
export function hapticCentreSpeech(value) {
  return `Centre boost, ${Math.round(clampNumber(value, 0, 2, 0.8) * 100)} percent`;
}
export function hapticEndgameSpeech(value) {
  return `Endgame boost, ${Math.round(clampNumber(value, 0, 3, 1) * 100)} percent`;
}
