// Short remarks for Scenic commentary. Placeholders: {piece}, {side}, {square}, {wing}.

export const scenicPhrases = {
  direction: [
    { id: 'direction-heads', text: '{piece} heads towards {square}.' },
    { id: 'direction-intentions', text: 'The {piece} has intentions of {wing}.' },
    { id: 'direction-drifts', text: '{piece} drifts across to {square}, in no particular hurry.' },
    { id: 'direction-edges', text: '{piece} edges forward, testing the water.' },
    { id: 'direction-retreats', text: 'The {piece} retreats to {square}, with dignity mostly intact.' },
    { id: 'direction-long', text: '{piece} makes the long walk to {square}.' },
  ],
  activity: [
    { id: 'activity-content', text: 'The {piece} on {square} has not moved for some time, and seems content.' },
    { id: 'activity-stirring', text: "{side}'s {piece} is finally stirring." },
    { id: 'activity-wakes', text: 'The {wing}, mostly asleep so far, is starting to wake up.' },
    { id: 'activity-busy', text: 'That {piece} is having a busy afternoon.' },
    { id: 'activity-work', text: 'The {piece} has been doing all the work, and it shows.' },
    { id: 'activity-joins', text: 'A quiet {piece} joins the game at last.' },
  ],
  pressure: [
    { id: 'pressure-threatening', text: '{piece} is threatening {square}.' },
    { id: 'pressure-builds', text: 'Pressure builds on the {wing}.' },
    { id: 'pressure-looking', text: 'The {piece} is looking hard at {square}.' },
    { id: 'pressure-brewing', text: 'Something is brewing around {square}.' },
    { id: 'pressure-screw', text: '{side} turns the screw a little.' },
    { id: 'pressure-moved', text: 'The pressure has moved to the {wing}.' },
  ],
  quiet: [
    { id: 'quiet-hinting', text: '{piece} is hinting at something on the {wing}.' },
    { id: 'quiet-modest', text: 'A modest move, with ideas.' },
    { id: 'quiet-placed', text: 'Nothing dramatic, but the {piece} is better placed now.' },
    { id: 'quiet-small', text: 'A small improvement, the sort that matters later.' },
    { id: 'quiet-tidying', text: '{side} is quietly tidying up.' },
    { id: 'quiet-settling', text: 'The position is settling, for now.' },
  ],
  humour: [
    { id: 'humour-wing', text: 'The {wing}, asleep apart from one extremely vigilant knight, has finally had to wake up because the pressure has moved.' },
    { id: 'humour-wondering', text: 'The {piece} on {square} may be wondering when its turn will come.' },
    { id: 'humour-guarding', text: 'The {piece} is guarding three things at once and would like a word.' },
    { id: 'humour-rook', text: 'The rook in the corner has seen none of this.' },
    { id: 'humour-king', text: 'The king watches from a safe distance, as kings do.' },
    { id: 'humour-shift', text: '{piece} is back again. It has been quite the shift.' },
  ],
  transitions: [
    { id: 'transition-away', text: 'And that game is put away. The pieces are reset for {white} against {black}.' },
    { id: 'transition-clears', text: 'The board clears. Next up, {event}, {year}.' },
    { id: 'transition-breather', text: 'A short breather for the pieces, then on we go: {white} against {black}.' },
    { id: 'transition-leave', text: 'The pieces leave the board. Next, {white} against {black}, {year}.' },
    { id: 'transition-done', text: 'That game is done. {event}, {year}, is next: {white} against {black}.' },
    { id: 'transition-on', text: 'On to the next one. {event}, {year}. {white} against {black}.' },
  ],
};

export const SCENIC_STORAGE_KEY = 'mgr-scenic-commentary';

export function readScenicEnabled(storage) {
  try {
    return storage.getItem(SCENIC_STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

export function writeScenicEnabled(storage, enabled) {
  storage.setItem(SCENIC_STORAGE_KEY, enabled ? 'on' : 'off');
}
