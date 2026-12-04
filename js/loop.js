import { scenicPhrases } from './scenic-phrases.js';

export const LOOP_PAUSE_MS = 2500;
export const LOOP_STORAGE_KEY = 'mgr-endless-loop';

export function readLoopEnabled(storage) {
  try {
    return storage.getItem(LOOP_STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

export function writeLoopEnabled(storage, enabled) {
  storage.setItem(LOOP_STORAGE_KEY, enabled ? 'on' : 'off');
}

export function nextCollectionIndex(ids, currentId) {
  const index = ids.indexOf(currentId);
  if (index < 0) return 0;
  return (index + 1) % ids.length;
}

export function finishAction({ loopOn, paused }) {
  if (paused || !loopOn) return 'stop';
  return 'advance';
}

export function sessionEnd({ isCheckmate, isDraw, scriptOver, lineKind }) {
  if (isCheckmate) return 'checkmate';
  if (isDraw) return 'draw';
  if (scriptOver && lineKind === 'weave') return 'leave-engine';
  if (scriptOver && lineKind === 'pgn') return 'pgn-end';
  if (scriptOver && lineKind === 'engine') return 'engine-stop';
  return null;
}

export function transitionLine({ scenic, next, seed }) {
  const facts = {
    white: next.white,
    black: next.black,
    event: next.title || next.event || 'the next game',
    year: yearFrom(next),
  };
  if (!scenic) {
    return `Game over. Next game: ${facts.white} against ${facts.black}, ${facts.event} ${facts.year}.`.replace(/\s{2,}/g, ' ').trim();
  }
  const list = scenicPhrases.transitions;
  const phrase = list[seed % list.length];
  return phrase.text.replace(/\{(white|black|event|year)\}/g, (match, key) => facts[key] || match);
}

export function loopSeed(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function yearFrom(game) {
  const match = String(game.where || game.year || game.date || '').match(/\d{4}/);
  return match ? match[0] : '';
}
