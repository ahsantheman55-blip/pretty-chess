// The little book of wisdom: shuffled endless playback with a mood filter.
// Every segment is read once before any segment comes round again, and the
// first segment of a new round is never the one that was just read.

export const WISDOM_URL = new URL('../data/little-book.json', import.meta.url);
export const MOODS = ['calm', 'curious', 'wry', 'stirring'];

export function filterByMood(segments, mood) {
  if (!mood || mood === 'all') return segments.slice();
  return segments.filter((segment) => segment.mood === mood);
}

export function createShuffler(items, random = Math.random) {
  let bag = [];
  let last = null;
  function refill() {
    bag = items.slice();
    for (let index = bag.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1));
      [bag[index], bag[swap]] = [bag[swap], bag[index]];
    }
    // bag is used from the end. Do not start a round with the item just read.
    if (bag.length > 1 && bag[bag.length - 1] === last) {
      [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
  }
  return {
    next() {
      if (!items.length) return null;
      if (!bag.length) refill();
      last = bag.pop();
      return last;
    },
    remaining: () => bag.length,
  };
}

export function segmentSpeech(segment) {
  if (!segment) return '';
  const title = String(segment.title || '').trim();
  const text = String(segment.text || '').trim();
  return title ? `${title}. ${text}` : text;
}

// Runs the loop. All side effects are injected, so it can be tested without a browser.
// speak(text) and wait(ms) return promises. playGate(gate) starts the gate sound.
// gate is the wisdom-between-quotes pause gate: leadInMs, then the sound, then quiet
// until durationMs has passed since the quote ended.
export function createWisdomLoop({ segments, speak, wait, playGate, gate, random = Math.random, onSegment = () => {} }) {
  const shuffler = createShuffler(segments, random);
  let running = false;
  let runId = 0;

  async function gap(myRun) {
    const total = Math.max(0, gate?.durationMs ?? 2000);
    const leadIn = Math.min(total, Math.max(0, gate?.leadInMs ?? 200));
    await wait(leadIn);
    if (myRun !== runId) return;
    if (gate) playGate(gate);
    await wait(total - leadIn);
  }

  async function run(myRun, count) {
    let read = 0;
    while (running && myRun === runId && (count == null || read < count)) {
      const segment = shuffler.next();
      if (!segment) break;
      onSegment(segment);
      await speak(segmentSpeech(segment));
      read += 1;
      if (!running || myRun !== runId) break;
      if (count != null && read >= count) break;
      await gap(myRun);
    }
    if (myRun === runId) running = false;
  }

  return {
    start({ count = null } = {}) {
      runId += 1;
      running = true;
      return run(runId, count);
    },
    stop() {
      running = false;
      runId += 1;
    },
    // One segment with a gate on each side, for quiet positions in a game.
    async interlude() {
      runId += 1;
      const myRun = runId;
      running = true;
      if (gate) playGate(gate);
      await wait(Math.max(0, (gate?.durationMs ?? 2000) - (gate?.leadInMs ?? 200)));
      if (myRun !== runId) return;
      const segment = shuffler.next();
      if (segment) {
        onSegment(segment);
        await speak(segmentSpeech(segment));
      }
      if (myRun !== runId) return;
      await gap(myRun);
      if (myRun === runId) running = false;
    },
    running: () => running,
  };
}

// A quiet position: no capture or check on this move or the one before,
// and the engine (when it has spoken) sees a roughly level game.
export function isQuietPosition({ moves, ply, whiteCp = null }) {
  for (let index = ply; index >= 0 && index > ply - 2; index -= 1) {
    const move = moves[index];
    if (!move) continue;
    if (move.captured || /[+#]/.test(move.san || '')) return false;
  }
  if (whiteCp != null && Math.abs(whiteCp) > 80) return false;
  return true;
}
