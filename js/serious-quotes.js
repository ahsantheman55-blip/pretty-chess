// Serious quotes: a curated library of public-domain passages, read by Daniel.
// Each quote has an 8-digit numeric id: QQ DD SSSS.
//   QQ = engine-state category (01 to 12), DD = discipline (01 to 20), SSSS = serial.
// The engine-state classifier turns Stockfish's output and the board into one QQ code,
// and the picker chooses an unrepeated quote from that category.

export const SERIOUS_QUOTES_URL = new URL('../data/serious-quotes.json', import.meta.url);
export const SERIOUS_MODES = ['random', 'engine', 'both'];
export const SERIOUS_DEFAULTS = { on: false, mode: 'engine', frequency: 6, attribution: true };
export const GENERAL_STATE = '12';

export const ENGINE_STATES = [
  { code: '01', key: 'elegant-deadly', name: 'Elegant and deadly play' },
  { code: '02', key: 'quiet-manoeuvre', name: 'A quiet manoeuvre' },
  { code: '03', key: 'blunder', name: 'A blunder' },
  { code: '04', key: 'big-swing', name: 'A big swing' },
  { code: '05', key: 'sacrifice', name: 'A sacrifice' },
  { code: '06', key: 'defending-lost', name: 'Defending a lost position' },
  { code: '07', key: 'endgame-technique', name: 'Endgame technique' },
  { code: '08', key: 'turning-point', name: 'A turning point' },
  { code: '09', key: 'draw', name: 'A draw or balanced tension' },
  { code: '10', key: 'checkmate', name: 'Checkmate or a forced mate' },
  { code: '11', key: 'attack-initiative', name: 'Attack and initiative' },
  { code: '12', key: 'general-wisdom', name: 'General wisdom, any state' },
];

const STATE_NAMES = Object.fromEntries(ENGINE_STATES.map((s) => [s.code, s.name]));

export function stateName(code) {
  return STATE_NAMES[code] || STATE_NAMES[GENERAL_STATE];
}

export function stateCodeOf(id) {
  return String(id || '').slice(0, 2);
}

// Evaluation to centipawns from White's point of view. Mate scores become a large number.
export function evalToCp(evaluation) {
  if (!evaluation) return null;
  if (evaluation.type === 'mate') return evaluation.winner === 'w' ? 3000 : -3000;
  if (evaluation.type === 'cp' && Number.isFinite(evaluation.whiteCp)) return evaluation.whiteCp;
  return null;
}

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function materialBySide(chess) {
  const material = { w: 0, b: 0 };
  let pieces = 0;
  let queens = 0;
  for (const cell of chess.board().flat()) {
    if (!cell) continue;
    material[cell.color] += PIECE_VALUE[cell.type];
    pieces += 1;
    if (cell.type === 'q') queens += 1;
  }
  return { ...material, pieces, queens };
}

export function phaseOf(chess, ply) {
  const { pieces, queens } = materialBySide(chess);
  if (pieces <= 12 || (queens === 0 && pieces <= 16)) return 'endgame';
  if (ply < 12 || (ply < 20 && pieces >= 28)) return 'opening';
  return 'middlegame';
}

// Shallow engine depth: the depth slider runs from 2 to 20 plies, 21 means full strength.
export function isShallowDepth(depthSetting) {
  const value = Number(depthSetting);
  return Number.isFinite(value) && value > 0 && value <= 5;
}

// Classify the position after the move at `ply` into one engine-state code.
// facts: {
//   beforeEval, afterEval: Stockfish evaluations ({ type: 'cp', whiteCp } or { type: 'mate', winner, moves })
//   mover: 'w' | 'b'
//   playedUci, bestUci: the move played and Stockfish's preferred move before it
//   materialBefore, materialAfter: { w, b } piece values
//   isCapture, isCheck, gaveCheck: move facts
//   phase: 'opening' | 'middlegame' | 'endgame'
//   checkmate, draw, gameOver
//   significance: great clock significance score, 0 to 1
//   leadChanged: the side in front changed with this move
//   threat: check, a major-piece threat or king-zone pressure
//   depthSetting: the engine depth slider
// }
export function classifyEngineState(facts = {}) {
  const reasons = [];
  const mover = facts.mover === 'b' ? 'b' : 'w';
  const other = mover === 'w' ? 'b' : 'w';
  const before = evalToCp(facts.beforeEval);
  const after = evalToCp(facts.afterEval);
  const sign = mover === 'w' ? 1 : -1;
  const moverBefore = before == null ? null : sign * before;
  const moverAfter = after == null ? null : sign * after;
  const change = moverBefore == null || moverAfter == null ? 0 : moverAfter - moverBefore;
  const swing = before == null || after == null ? 0 : Math.abs(after - before);

  const mateAfter = facts.afterEval?.type === 'mate' ? facts.afterEval : null;

  if (facts.checkmate || (mateAfter && mateAfter.moves <= 3)) {
    reasons.push(facts.checkmate ? 'checkmate' : 'forced mate');
    return { code: '10', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }
  if (facts.draw) {
    reasons.push('draw');
    return { code: '09', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }

  // A blunder: the mover lost a lot, and did not play the engine's best move.
  const missedBest = Boolean(facts.bestUci && facts.playedUci && normalUci(facts.bestUci) !== normalUci(facts.playedUci));
  // At a shallow engine depth the evaluation is noisier, so a blunder needs a bigger loss.
  const blunderLoss = isShallowDepth(facts.depthSetting) ? 300 : 200;
  if (change <= -blunderLoss && (missedBest || !facts.bestUci)) {
    reasons.push('mover lost evaluation');
    return { code: '03', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }

  // A sacrifice: the mover gave up material and the evaluation held or improved.
  const mb = facts.materialBefore;
  const ma = facts.materialAfter;
  if (mb && ma) {
    const gaveUp = (mb[mover] - ma[mover]) - (mb[other] - ma[other]);
    if (gaveUp >= 2 && change >= -50) {
      reasons.push('material given up, evaluation held');
      return { code: '05', reasons, shallow: isShallowDepth(facts.depthSetting) };
    }
  }

  // The great clock's significance: a turning point.
  if ((facts.significance ?? 0) >= 0.5 || facts.leadChanged) {
    reasons.push(facts.leadChanged ? 'lead changed' : 'great clock significance');
    return { code: '08', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }

  if (swing >= 150) {
    reasons.push('big swing');
    return { code: '04', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }

  // The side to move next is the mover's opponent.
  if (moverAfter != null && moverAfter <= -300) {
    reasons.push('mover is much worse');
    return { code: '06', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }

  if (facts.phase === 'endgame' && (moverAfter == null || Math.abs(moverAfter) >= 60)) {
    reasons.push('endgame');
    return { code: '07', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }

  if (moverAfter != null && moverAfter >= 150 && change >= -30) {
    reasons.push('mover clearly better, advantage kept');
    return { code: '01', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }

  if (facts.threat || facts.isCheck) {
    reasons.push('attack or threat');
    return { code: '11', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }

  if (!facts.isCapture && !facts.isCheck && (moverAfter == null || Math.abs(moverAfter) < 80)) {
    reasons.push('quiet, level');
    return { code: '02', reasons, shallow: isShallowDepth(facts.depthSetting) };
  }

  reasons.push('no strong signal');
  return { code: GENERAL_STATE, reasons, shallow: isShallowDepth(facts.depthSetting) };
}

function normalUci(uci) {
  return String(uci || '').toLowerCase().replace(/[^a-h1-8nbrq]/g, '');
}

// Frequency slider: 1 to 10. Returns how many half-moves must pass between quotes.
export function frequencyGapPlies(frequency) {
  const value = Math.max(1, Math.min(10, Math.round(Number(frequency) || SERIOUS_DEFAULTS.frequency)));
  const gaps = { 1: 24, 2: 18, 3: 14, 4: 11, 5: 9, 6: 7, 7: 5, 8: 4, 9: 3, 10: 2 };
  return gaps[value];
}

export function frequencySpeech(frequency) {
  const value = Math.max(1, Math.min(10, Math.round(Number(frequency) || SERIOUS_DEFAULTS.frequency)));
  const words = { 1: 'very rare', 2: 'rare', 3: 'occasional', 4: 'occasional', 5: 'sometimes', 6: 'sometimes', 7: 'regular', 8: 'regular', 9: 'often', 10: 'often' };
  return `Serious quote frequency, ${value} of 10, ${words[value]}`;
}

export function modeSpeech(mode) {
  if (mode === 'random') return 'Random quotes';
  if (mode === 'both') return 'Random and engine-triggered quotes';
  return 'Engine-triggered quotes';
}

// Deterministic seeded shuffle, so a stored position in the order is stable across reloads.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, seed) {
  const random = mulberry32(seed);
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Picks quotes without repetition: every quote in a pool is used once before any is used again.
// The order and position are kept in storage, so reloading the page does not restart the list.
export function createQuotePicker({ quotes, storage = null, seed = 20261204, keyPrefix = 'pc-serious-order', tiered = false }) {
  const byState = new Map();
  const byId = new Map();
  function registerQuotes(list) {
    let added = 0;
    for (const quote of list || []) {
      if (!quote || !quote.id || byId.has(quote.id)) continue;
      byId.set(quote.id, quote);
      added += 1;
      const codes = new Set([GENERAL_STATE, stateCodeOf(quote.id), ...(quote.engine_states || []).map(String)]);
      for (const code of codes) {
        if (!byState.has(code)) {
          byState.set(code, []);
        }
        byState.get(code).push(quote.id);
      }
    }
    return added;
  }
  registerQuotes(quotes);
  const orders = new Map();
  const positions = new Map();
  // Every id read from each pool since that pool's current round began. Used when lazily
  // loaded quotes are merged in, so nothing already heard is read again this round.
  const readIds = new Map();

  function readStore(code) {
    if (!storage) return null;
    try {
      const raw = storage.getItem(`${keyPrefix}-${code}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeStore(code) {
    if (!storage) return;
    try {
      storage.setItem(`${keyPrefix}-${code}`, JSON.stringify({ position: positions.get(code) || 0, round: rounds.get(code) || 0 }));
    } catch {
      // Storage can be unavailable; the order then lasts for this visit only.
    }
  }
  const rounds = new Map();

  function orderFor(code) {
    if (orders.has(code)) return orders.get(code);
    const ids = byState.get(code) || [];
    const stored = readStore(code);
    const round = stored?.round || 0;
    const order = tiered
      ? tieredOrder(ids, byId, seed + Number(code) * 7919 + round * 104729)
      : shuffled(ids, seed + Number(code) * 7919 + round * 104729);
    orders.set(code, order);
    positions.set(code, Math.min(stored?.position || 0, order.length));
    rounds.set(code, round);
    readIds.set(code, new Set(order.slice(0, positions.get(code))));
    return order;
  }

  function poolFinished(code) {
    const order = orderFor(code);
    return (positions.get(code) || 0) >= order.length;
  }

  function nextFromPool(code, avoid) {
    const order = orderFor(code);
    if (!order.length) return null;
    let position = positions.get(code) || 0;
    if (position >= order.length) {
      rounds.set(code, (rounds.get(code) || 0) + 1);
      const fresh = tiered
        ? tieredOrder(byState.get(code) || [], byId, seed + Number(code) * 7919 + rounds.get(code) * 104729)
        : shuffled(byState.get(code) || [], seed + Number(code) * 7919 + rounds.get(code) * 104729);
      // Do not begin a new round with the quote that ended the last one.
      if (fresh.length > 1 && fresh[0] === order[order.length - 1]) {
        [fresh[0], fresh[fresh.length - 1]] = [fresh[fresh.length - 1], fresh[0]];
      }
      orders.set(code, fresh);
      position = 0;
      readIds.set(code, new Set());
    }
    const current = orders.get(code);
    let chosen = current[position];
    if (avoid && chosen === avoid && current.length > 1) {
      const swap = (position + 1) % current.length;
      [current[position], current[swap]] = [current[swap], current[position]];
      chosen = current[position];
    }
    positions.set(code, position + 1);
    writeStore(code);
    if (chosen !== undefined) readIds.get(code)?.add(chosen);
    return byId.get(chosen) || null;
  }

  let lastId = null;
  return {
    // Engine-triggered: use the category's pool, then the general pool.
    nextForState(code) {
      let quote = null;
      // Use the category while it still has unread quotes this round; then the general pool.
      if (code && code !== GENERAL_STATE && !poolFinished(code)) quote = nextFromPool(code, lastId);
      if (!quote) quote = nextFromPool(GENERAL_STATE, lastId);
      if (quote) lastId = quote.id;
      return quote;
    },
    nextRandom() {
      const quote = nextFromPool(GENERAL_STATE, lastId);
      if (quote) lastId = quote.id;
      return quote;
    },
    poolSize(code) {
      return (byState.get(code) || []).length;
    },
    // Add quotes from a lazily loaded chunk. Pools not yet started pick the new quotes up
    // when their order is first built. A pool already under way keeps the quotes already
    // heard this round in place, and rebuilds only its unread part, so nothing repeats
    // until the whole pool has been heard. With tiered on, the unread part keeps the tier
    // order: hand-checked good, then curated, then extended.
    addQuotes(list) {
      const added = registerQuotes(list);
      if (!added) return 0;
      for (const code of [...orders.keys()]) {
        const old = orders.get(code);
        const heardSet = readIds.get(code) || new Set();
        const heard = old.filter((id) => heardSet.has(id));
        const all = byState.get(code) || [];
        const unread = all.filter((id) => !heardSet.has(id));
        const round = rounds.get(code) || 0;
        const seedValue = seed + Number(code) * 7919 + round * 104729 + 17;
        const rest = tiered ? tieredOrder(unread, byId, seedValue) : shuffled(unread, seedValue);
        orders.set(code, [...heard, ...rest]);
        positions.set(code, heard.length);
        readIds.set(code, new Set(heard));
      }
      return added;
    },
    size() {
      return byId.size;
    },
    handCheckedCount() {
      let n = 0;
      for (const q of byId.values()) if (q.hand_checked) n += 1;
      return n;
    },
  };
}

// What Daniel says: the quote, then who wrote it and from which book, if attribution is on.
export function quoteSpeech(quote, { attribution = true } = {}) {
  if (!quote) return '';
  const text = String(quote.text || '').trim();
  if (!attribution) return text;
  const author = String(quote.author || '').trim();
  const work = String(quote.work || '').trim();
  if (!author) return text;
  const lead = /[.!?]$/.test(text) ? text : `${text}.`;
  return work ? `${lead} ${author}, ${work}.` : `${lead} ${author}.`;
}

// ---------------------------------------------------------------------------
// Full library: the whole serious quotes library, 29,735 quotes, in compact chunks
// under serious-library/. The starter subset in data/serious-quotes.json loads
// first; chunks are fetched only when the full library is switched on.
// Chunk row format: [id, text, author_work_index, other_engine_state_codes, tier]
// tier: h = hand-checked good, c = curated (heuristic), e = extended.
// ---------------------------------------------------------------------------

const STATE_KEY_TO_CODE = Object.fromEntries(ENGINE_STATES.map((s) => [s.key, s.code]));

export const SERIOUS_LIBRARY_INDEX_URL = new URL('../serious-library/index.json', import.meta.url);

export function decodeLibraryChunk(chunk, authorWorks) {
  const rows = Array.isArray(chunk) ? chunk : chunk?.quotes || [];
  const table = authorWorks || [];
  const out = [];
  for (const row of rows) {
    if (!Array.isArray(row) || !/^\d{8}$/.test(String(row[0]))) continue;
    const pair = table[row[2]] || ['', ''];
    const codes = String(row[3] || '').split(',').filter(Boolean).map((value) => STATE_KEY_TO_CODE[value] || value);
    out.push({
      id: String(row[0]),
      text: String(row[1] || ''),
      author: pair[0] || '',
      work: pair[1] || '',
      engine_states: codes,
      hand_checked: row[4] === 'h',
      tier: row[4] === 'e' ? 'extended' : 'curated',
    });
  }
  return out;
}

// Which chunks to fetch: the engine-state category's own chunk, then the general pool parts.
export function chunksForState(index, code) {
  const chunks = index?.chunks || [];
  const own = chunks.filter((c) => c.category === code && !c.file.startsWith('12-'));
  return own.map((c) => c.file);
}

export function generalChunkFiles(index) {
  return (index?.chunks || []).filter((c) => c.file.startsWith('12-')).map((c) => c.file);
}

// Loads the full library lazily. Nothing is fetched until start() is called. Then chunks
// are fetched one at a time in the background: first the hand-checked-rich general parts
// and the small category chunks, and the category of the latest move is brought forward.
export function createLibraryLoader({ fetchJson, indexUrl = SERIOUS_LIBRARY_INDEX_URL, onQuotes = () => {}, onProgress = () => {} } = {}) {
  const base = new URL('.', indexUrl);
  let index = null;
  let started = false;
  const loaded = new Set();
  const failed = new Set();
  const wanted = [];
  let running = null;

  function queue(file, front = false) {
    if (!file || loaded.has(file)) return;
    const at = wanted.indexOf(file);
    if (at >= 0) {
      if (front && at > 0) {
        wanted.splice(at, 1);
        wanted.unshift(file);
      }
      return;
    }
    if (front) wanted.unshift(file);
    else wanted.push(file);
  }

  async function pump() {
    if (running) return running;
    running = (async () => {
      if (!index) {
        try {
          index = await fetchJson(indexUrl);
        } catch {
          index = null;
          running = null;
          return;
        }
        // Default order: general parts richest in hand-checked quotes first, then categories.
        const chunks = [...(index.chunks || [])];
        const general = chunks.filter((c) => c.file.startsWith('12-')).sort((a, b) => (b.hand_checked || 0) - (a.hand_checked || 0));
        const own = chunks.filter((c) => !c.file.startsWith('12-')).sort((a, b) => (a.bytes || 0) - (b.bytes || 0));
        for (const c of general) queue(c.file);
        for (const c of own) queue(c.file);
      }
      while (wanted.length) {
        const file = wanted.shift();
        if (loaded.has(file)) continue;
        try {
          const chunk = await fetchJson(new URL(file, base));
          loaded.add(file);
          onQuotes(decodeLibraryChunk(chunk, index.author_works), file);
        } catch {
          failed.add(file);
        }
        onProgress({ loaded: loaded.size, total: (index.chunks || []).length, failed: failed.size });
      }
      running = null;
    })();
    return running;
  }

  return {
    start() {
      started = true;
      return pump();
    },
    // Bring the chunk for this engine-state category to the front of the queue.
    prefer(code) {
      if (!started || !index || !code || code === GENERAL_STATE) return;
      queue(`${code}.json`, true);
      pump();
    },
    loadedCount() {
      return loaded.size;
    },
    totalCount() {
      return index ? (index.chunks || []).length : 0;
    },
    failedCount() {
      return failed.size;
    },
    isStarted() {
      return started;
    },
  };
}

// ---------------------------------------------------------------------------
// Preferring the better quotes: a tiered order. Within each round a pool is read in
// three tiers: hand-checked good first, then the curated tier, then the extended tier.
// Each tier is shuffled on its own, so the order inside a tier is varied.
// ---------------------------------------------------------------------------

export function quoteTier(quote) {
  if (quote?.hand_checked) return 0;
  if (quote?.tier === 'extended') return 2;
  return 1;
}

export function tieredOrder(ids, byId, seedValue) {
  const tiers = [[], [], []];
  for (const id of ids) tiers[quoteTier(byId.get(id))].push(id);
  return tiers.flatMap((tier, i) => shuffled(tier, seedValue + i * 31));
}

// ---------------------------------------------------------------------------
// Serious quotes to jokes mix. The slider sets N, 3 to 6 serious quotes per joke.
// The pattern repeats: N serious quotes, then 1 joke.
// ---------------------------------------------------------------------------

export const JOKE_MIX_DEFAULTS = { jokesOn: false, ratio: 4 };
export const JOKE_MIX_MIN = 3;
export const JOKE_MIX_MAX = 6;
export const JOKES_URL = new URL('../data/jokes.json', import.meta.url);

export function clampJokeRatio(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return JOKE_MIX_DEFAULTS.ratio;
  return Math.max(JOKE_MIX_MIN, Math.min(JOKE_MIX_MAX, n));
}

export function jokeRatioSpeech(value) {
  return `Serious quotes per joke, ${clampJokeRatio(value)}`;
}

// position counts every item in the mix, serious quotes and jokes alike, from 0.
export function mixSlotKind(position, ratio) {
  const n = clampJokeRatio(ratio);
  return (Math.max(0, Math.floor(Number(position) || 0)) % (n + 1)) === n ? 'joke' : 'serious';
}

export function createJokePicker({ jokes = [], storage = null, seed = 20261205, key = 'pc-joke-order' } = {}) {
  const list = jokes.filter((j) => j && j.text);
  const byId = new Map(list.map((j) => [j.id, j]));
  let order = null;
  let position = 0;
  let round = 0;

  function read() {
    if (!storage) return;
    try {
      const raw = JSON.parse(storage.getItem(key) || 'null');
      if (raw) {
        position = Math.min(Number(raw.position) || 0, list.length);
        round = Number(raw.round) || 0;
      }
    } catch {
      // Storage can be unavailable.
    }
  }

  function write() {
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify({ position, round }));
    } catch {
      // Ignore.
    }
  }
  read();

  return {
    next() {
      if (!list.length) return null;
      if (!order) order = shuffled(list.map((j) => j.id), seed + round * 104729);
      if (position >= order.length) {
        const last = order[order.length - 1];
        round += 1;
        order = shuffled(list.map((j) => j.id), seed + round * 104729);
        if (order.length > 1 && order[0] === last) [order[0], order[order.length - 1]] = [order[order.length - 1], order[0]];
        position = 0;
      }
      const joke = byId.get(order[position]) || null;
      position += 1;
      write();
      return joke;
    },
    size() {
      return list.length;
    },
  };
}

export function jokeSpeech(joke, { attribution = false } = {}) {
  if (!joke) return '';
  const text = String(joke.text || '').trim();
  if (!attribution || !joke.source || /^original$/i.test(joke.source)) return text;
  return `${text} ${joke.source}.`;
}
