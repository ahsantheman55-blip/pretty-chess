import { createKnockBus, createMasterBus, metalRingRecipe, pianoRecipe, playRecipe, recipeSeconds } from './synth.js';
import { greatClockRecipe } from './great-clock.js';
import { nudgeRecipe, planDurationMs } from './nudges.js';
import {
  DRUM_DEFAULTS,
  TICK_DEFAULTS,
  TICK_DUCK,
  applyDrumShape,
  drumRecipeFromPlan,
  drumShape,
  tempoTickRecipe,
  tinkleRecipe,
} from './sound-settings.js';

const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];
// One global multiplier for drums, lost drum, military drums and clock ticks.
// 2 is about +6 dB, twice the previous amplitude. The relative mix is unchanged.
const BOARD_GAIN = 2;
// Pause gates follow the same lift as the board sounds. The limiter catches any peak.
export const GATE_GAIN = BOARD_GAIN;

// The rank drum is heard first. The file follows after fileGap seconds: 0.15 in the
// original build, 0.5 in the Pretty Chess design notes (round 1, range 0.4 to 0.6).
export function squareDrumPlan(square, { fileGap = 0.15 } = {}) {
  const file = square.charCodeAt(0) - 96;
  const rank = Number(square[1]);
  if (file < 1 || file > 8 || rank < 1 || rank > 8) return [];
  return [
    { role: 'rank', step: rank, at: 0, duration: 0.34, gain: 0.9, frequency: stepFrequency(rank, -1), type: 'sine' },
    { role: 'file', step: file, at: fileGap, duration: 0.11, gain: 0.42, frequency: stepFrequency(file, 1), type: 'triangle' },
  ];
}

// Hint contour on a square: an invitation bounces (file drum lifted, one extra light
// bounce), a warning falls (softer, lower file hit, no bounce). Same pitch family as
// the square drums, so the square is still recognisable.
export function hintContourPlan(square, kind) {
  const plan = squareDrumPlan(square, { fileGap: 0.18 });
  if (!plan.length) return [];
  const [rank, file] = plan;
  if (kind === 'warning') {
    return [
      { ...rank, gain: rank.gain * 0.6, duration: 0.3 },
      { ...file, frequency: file.frequency * 0.84, gain: file.gain * 0.7, duration: 0.16 },
      { ...file, at: file.at + 0.16, frequency: file.frequency * 0.7, gain: file.gain * 0.45, duration: 0.18 },
    ];
  }
  return [
    rank,
    { ...file, frequency: file.frequency * 1.12 },
    { ...file, at: file.at + 0.14, frequency: file.frequency * 1.26, gain: file.gain * 0.55, duration: 0.08 },
  ];
}

export function lostDrumPlan() {
  const hits = [];
  let time = 0;
  let gap = 0.11;
  for (let index = 0; index < 9; index += 1) {
    hits.push({ at: time, duration: 0.2, gain: 0.75 * (1 - index / 12), frequency: 128 - index * 4 });
    time += gap;
    gap *= 1.22;
  }
  return hits;
}

export function planEndSeconds(events) {
  if (!events.length) return 0;
  return Math.max(...events.map((event) => event.at + event.duration));
}

export function allowAutoLostDrum({ enabled, ply, lastPly }) {
  if (!enabled) return false;
  if (lastPly == null) return true;
  return ply - lastPly >= 20;
}

export function patternForMove(move, { gameOver = false } = {}) {
  const san = move.san || '';
  if (gameOver || san.includes('#')) return 'cadence';
  if (san.includes('+')) return 'press';
  if (move.promotion || move.isPromotion?.()) return 'ruff';
  if (move.isKingsideCastle?.() || move.isQueensideCastle?.() || move.castle) return 'march';
  if (move.isCapture?.() || move.captured) return 'roll';
  if (isAdvance(move)) return 'flam';
  return 'paradiddle';
}

function isAdvance(move) {
  if (!move?.to || !move?.from) return false;
  const toRank = Number(move.to[1]);
  const fromRank = Number(move.from[1]);
  const forward = move.color === 'b' ? toRank < fromRank : toRank > fromRank;
  if (!forward) return false;
  const pawn = move.piece === 'p';
  const enemyHalf = move.color === 'b' ? toRank <= 4 : toRank >= 5;
  const doubleStep = pawn && Math.abs(toRank - fromRank) === 2;
  if (move.isCapture?.() || move.captured) return false;
  return pawn ? enemyHalf || doubleStep : enemyHalf;
}

export function militaryEvents(kind, tempo = 1) {
  const rate = Math.min(1.25, Math.max(0.85, tempo));
  const at = (seconds) => seconds / rate;
  const snare = (seconds, gain, hand, frequency = 210) => ({
    drum: 'snare',
    at: at(seconds),
    duration: 0.055 / rate,
    gain,
    pan: hand === 'L' ? -0.55 : 0.55,
    frequency,
  });
  const bass = (seconds, gain = 0.85) => ({ drum: 'bass', at: at(seconds), duration: 0.14 / rate, gain, pan: 0, frequency: 68 });
  const rim = (seconds) => ({ drum: 'rim', at: at(seconds), duration: 0.04 / rate, gain: 0.75, pan: 0.2, frequency: 480 });
  const flam = (seconds, hand) => [snare(seconds, 0.22, hand), snare(seconds + 0.035, 0.58, hand)];
  const patterns = {
    paradiddle: [snare(0, 0.28, 'R'), snare(0.12, 0.22, 'L'), snare(0.24, 0.22, 'R'), snare(0.36, 0.32, 'R')],
    flam: [...flam(0, 'R'), snare(0.22, 0.4, 'L'), snare(0.38, 0.42, 'R')],
    roll: [snare(0, 0.32, 'R'), snare(0.05, 0.32, 'R'), snare(0.12, 0.36, 'L'), snare(0.17, 0.36, 'L'), snare(0.3, 0.7, 'R'), bass(0.3, 0.9)],
    press: [snare(0, 0.18, 'R'), snare(0.09, 0.26, 'L'), snare(0.16, 0.36, 'R'), snare(0.22, 0.48, 'L'), snare(0.27, 0.58, 'R'), rim(0.4)],
    march: [...flam(0, 'R'), ...flam(0.28, 'L')],
    ruff: [snare(0, 0.24, 'R', 160), snare(0.08, 0.36, 'L', 210), snare(0.16, 0.5, 'R', 270), bass(0.3, 0.92)],
    cadence: [bass(0, 0.7), snare(0.16, 0.4, 'R'), bass(0.32, 0.75), snare(0.48, 0.48, 'L'), bass(0.66, 0.9), rim(0.84)],
  };
  return patterns[kind] || patterns.paradiddle;
}

export function militaryTempo({ swing, hanging }) {
  let tempo = 1;
  let gain = 1;
  if (swing || hanging) {
    tempo = 1.18;
    gain = 1.2;
  }
  return { tempo: Math.min(1.25, Math.max(0.85, tempo)), gain: Math.min(1.25, gain) };
}

export function clockTempo({ hanging, evalAgainst, quiet, ahead, urge }) {
  let interval = 560;
  if (hanging || evalAgainst) interval = 320;
  else if (urge) interval = 380;
  else if (quiet || ahead) interval = 840;
  return Math.min(900, Math.max(280, interval));
}

// A side that has only shuffled for several plies, while the engine's best
// move is a capture or a check, gets the slightly urgent cadence.
export function needsAttackCadence({ recentMoves, engineAttacks }) {
  if (!engineAttacks || !recentMoves || recentMoves.length < 2) return false;
  return recentMoves.every((move) => !isActiveMove(move));
}

function isActiveMove(move) {
  const san = move?.san || '';
  if (san.includes('+') || san.includes('#') || san.includes('x')) return true;
  if (move?.captured || move?.isCapture?.()) return true;
  return isAdvance(move);
}

export function clockVoice(color) {
  return color === 'w'
    ? { frequency: 740, pan: -0.35 }
    : { frequency: 520, pan: 0.35 };
}

export function createPlayer(ctx, { volume = 1 } = {}) {
  const live = new Set();
  let tickTimer = 0;
  let ticking = false;
  // Everything goes through one master bus with a gentle limiter, so stacked sounds do not clip.
  const bus = createMasterBus(ctx, volume);
  const out = bus.input;
  // Square knocks (drums, ring, piano note, tinkle, hints) get their own saturating limiter bus.
  const knockBus = createKnockBus(ctx, out);
  const samples = new Map();
  const clockBus = ctx.createGain();
  clockBus.gain.value = 1;
  clockBus.connect(out);
  let drums = { ...DRUM_DEFAULTS };
  let tickVolume = TICK_DEFAULTS.volume;
  let tickDuck = 1;
  let tickInterval = 0;
  let tickPan = 0;
  const tickLog = [];

  function forget(node, ...others) {
    live.delete(node);
    try { node.disconnect(); } catch { /* already gone */ }
    for (const other of others) {
      try { other.disconnect(); } catch { /* already gone */ }
    }
  }

  function blip({ frequency, duration, type, gain, pan, when }) {
    const start = when ?? ctx.currentTime;
    const level = Math.max(0.001, gain * BOARD_GAIN);
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = frequency;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(level, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    let panner = null;
    if (ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.value = pan || 0;
      amp.connect(panner);
      panner.connect(out);
    } else {
      amp.connect(out);
    }
    osc.start(start);
    osc.stop(start + duration);
    live.add(osc);
    osc.onended = () => forget(osc, amp, panner);
    return osc;
  }

  function noise({ duration, gain, frequency, when, pan }) {
    const start = when ?? ctx.currentTime;
    const level = Math.max(0.001, gain * BOARD_GAIN);
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(level, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.02, duration));
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.value = frequency;
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(Math.max(0.001, level * 0.4), start);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.02, duration));
    let panner = null;
    source.connect(amp);
    body.connect(bodyGain);
    if (ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.value = pan || 0;
      amp.connect(panner);
      bodyGain.connect(panner);
      panner.connect(out);
    } else {
      amp.connect(out);
      bodyGain.connect(out);
    }
    source.start(start);
    source.stop(start + duration);
    body.start(start);
    body.stop(start + duration);
    live.add(source);
    live.add(body);
    source.onended = () => forget(source, amp);
    body.onended = () => forget(body, bodyGain);
  }

  function playEvents(events, options = {}) {
    playEventsAt(events, ctx.currentTime + 0.02, options);
    return wait(planEndSeconds(events) * 1000 + 40);
  }

  function playEventsAt(events, origin, { noiseHits = false } = {}) {
    for (const event of events) {
      if (noiseHits || event.drum) {
        noise({
          duration: event.duration,
          gain: event.gain,
          frequency: event.frequency || (event.drum === 'bass' ? 70 : 190),
          pan: event.pan || 0,
          when: origin + event.at,
        });
        if (event.drum === 'bass' || event.drum === 'rim') {
          blip({
            frequency: event.drum === 'bass' ? 70 : 420,
            duration: event.duration,
            type: event.drum === 'bass' ? 'sine' : 'square',
            gain: event.gain * 0.5,
            when: origin + event.at,
          });
        }
      } else {
        blip({
          frequency: event.frequency,
          duration: event.duration,
          type: event.type,
          gain: event.gain,
          when: origin + event.at,
        });
      }
    }
  }

  function stopAll() {
    ticking = false;
    clearTimeout(tickTimer);
    tickTimer = 0;
    tickDuck = 1;
    try { clockBus.gain.value = 1; } catch { /* ignore */ }
    for (const node of [...live]) {
      try { node.stop(); } catch { /* already stopped */ }
      try { node.disconnect(); } catch { /* already gone */ }
      live.delete(node);
    }
  }

  // Thinking clocks: fast, gentle wooden ticks that hover towards the last
  // square and fade in over a few seconds. They sit on the clock bus so they
  // duck under Daniel rather than stopping.
  function startTicks({ intervalMs, frequency, pan, fadeInMs = 0, wood = true, volume } = {}) {
    stopTicks();
    ticking = true;
    tickInterval = intervalMs;
    tickPan = pan || 0;
    if (volume != null) tickVolume = volume;
    tickLog.length = 0;
    const began = Date.now();
    const hit = () => {
      if (!ticking) return;
      const fade = fadeInMs > 0 ? Math.min(1, 0.15 + (Date.now() - began) / fadeInMs) : 1;
      const duckNow = tickDuck;
      // Keep the old sine blip if a caller asks for a non-wood tick (tests).
      if (wood === false && frequency) {
        blip({ frequency, duration: 0.05, type: 'sine', gain: 0.08 * fade * tickVolume * duckNow, pan: tickPan });
      } else {
        recipe(tempoTickFromSettings(fade * duckNow), { destination: clockBus });
      }
      tickLog.push({ intervalMs: tickInterval, duck: duckNow, volume: tickVolume * fade * duckNow, pan: tickPan });
      tickTimer = setTimeout(hit, tickInterval);
    };
    hit();
  }

  function tempoTickFromSettings(scale) {
    return tempoTickRecipe({ pan: tickPan, volume: tickVolume * scale, duck: 1 });
  }

  function setSpeechDuck(on) {
    tickDuck = on ? TICK_DUCK : 1;
    const level = tickDuck;
    try {
      clockBus.gain.cancelScheduledValues?.(ctx.currentTime);
      if (clockBus.gain.linearRampToValueAtTime) clockBus.gain.linearRampToValueAtTime(level, ctx.currentTime + 0.08);
      else clockBus.gain.value = level;
    } catch {
      clockBus.gain.value = level;
    }
  }

  function setDrumSettings(next) {
    drums = { ...DRUM_DEFAULTS, ...next };
  }

  function setTickVolume(value) {
    tickVolume = value;
  }

  function recipe(recipeData, options = {}) {
    const dest = options.destination || out;
    const { seconds, nodes } = playRecipe(ctx, dest, recipeData, options);
    for (const node of nodes) {
      live.add(node);
      node.onended = () => forget(node);
    }
    return seconds;
  }

  async function loadSample(name, url) {
    if (samples.has(name)) return samples.get(name);
    const job = (async () => {
      try {
        const response = await fetch(url);
        if (!response.ok) return null;
        const data = await response.arrayBuffer();
        return await new Promise((resolve) => {
          const done = ctx.decodeAudioData(data, resolve, () => resolve(null));
          if (done && typeof done.then === 'function') done.then(resolve, () => resolve(null));
        });
      } catch {
        return null;
      }
    })();
    samples.set(name, job);
    return job;
  }

  async function playSample(name, { gain = 0.6, offset = 0, duration = null, fadeIn = 0.02, fadeOut = 0.3 } = {}) {
    const buffer = await samples.get(name);
    if (!buffer) return 0;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const amp = ctx.createGain();
    const start = ctx.currentTime + 0.02;
    const length = Math.max(0.05, Math.min(duration ?? buffer.duration, buffer.duration - offset));
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(gain, start + fadeIn);
    amp.gain.setValueAtTime(gain, start + Math.max(fadeIn, length - fadeOut));
    amp.gain.linearRampToValueAtTime(0.0001, start + length);
    source.connect(amp);
    amp.connect(out);
    source.start(start, offset, length);
    live.add(source);
    source.onended = () => forget(source, amp);
    await wait(length * 1000 + 40);
    return length;
  }

  function stopTicks() {
    ticking = false;
    clearTimeout(tickTimer);
    tickTimer = 0;
  }

  return {
    playSquare(square, { fileGap = 0.15, piano = false, ring = false, rankDirection = 0, gain = 1, drum, when } = {}) {
      const plan = squareDrumPlan(square, { fileGap });
      if (!plan.length) return Promise.resolve();
      const shape = drumShape({ ...drums, ...(drum || {}), volume: (drum?.volume ?? drums.volume) * gain });
      const shaped = plan.map((event) => applyDrumShape(event, shape));
      const [rank, file] = shaped;
      const origin = when ?? (ctx.currentTime + 0.02);
      let seconds = planEndSeconds(shaped);
      if (piano) {
        recipe(drumRecipeFromPlan([plan[0]], shape), { when: origin, gainScale: BOARD_GAIN, destination: knockBus });
        const fileIndex = square.charCodeAt(0) - 97;
        seconds = Math.max(seconds, file.at + recipe(pianoRecipe(fileIndex, { at: 0, gain: 0.32 * shape.volume }), { when: origin + file.at, destination: knockBus }) * 0.6);
      } else {
        recipe(drumRecipeFromPlan(plan, shape), { when: origin, gainScale: BOARD_GAIN, destination: knockBus });
        if (ring) {
          recipe(metalRingRecipe(file.frequency, { at: 0, gain: 0.1 * shape.volume }), { when: origin + file.at, destination: knockBus });
          seconds += 0.12;
        }
      }
      if (rankDirection) {
        const tinkleAt = seconds + 0.05;
        const tinkle = tinkleRecipe(rankDirection, shape);
        seconds = tinkleAt + recipe(tinkle, { when: origin + tinkleAt, gainScale: BOARD_GAIN, destination: knockBus });
      }
      const delay = Math.max(0, origin - ctx.currentTime);
      return wait((delay + seconds) * 1000 + 40);
    },
    // Schedule existing square knocks along a distance-matched march. Sounds are
    // unchanged; only their start times follow the travel plan.
    playSchedule(schedule, options = {}) {
      if (!schedule?.legs?.length) {
        return wait(Math.max(0, (schedule?.totalSeconds || 0) * 1000));
      }
      const origin = options.when ?? (ctx.currentTime + 0.02);
      let last = wait(Math.max(0, schedule.totalSeconds * 1000));
      for (const leg of schedule.legs) {
        const direction = options.rankDirectionFor?.(leg) || 0;
        const legStart = leg.knockAt[leg.knockAt.length - 1] - leg.travelSeconds;
        if (options.leapFor && leg.piece === 'n') {
          const leap = options.leapFor(leg);
          if (leap) this.playRecipe(leap, { when: origin + legStart });
        }
        for (let index = 0; index < leg.squares.length; index += 1) {
          const arrival = index === leg.squares.length - 1;
          last = this.playSquare(leg.squares[index], {
            fileGap: options.fileGap,
            piano: options.piano,
            ring: options.ring,
            gain: arrival ? options.gain : (options.gain ?? 1) * (options.passGain ?? 1),
            drum: options.drum,
            when: origin + leg.knockAt[index],
            rankDirection: arrival ? direction : 0,
          });
        }
      }
      return last;
    },
    now: () => ctx.currentTime,
    playGreatClock({ volume = 0.8 } = {}) {
      const sound = greatClockRecipe({ volume });
      recipe(sound, { destination: clockBus, gainScale: BOARD_GAIN });
      return wait(recipeSeconds(sound) * 1000 + 40);
    },
    playPiano(fileIndex) {
      return wait(recipe(pianoRecipe(fileIndex)) * 1000);
    },
    playHint(square, kind) {
      const plan = hintContourPlan(square, kind);
      const shape = drumShape(drums);
      recipe(drumRecipeFromPlan(plan, shape), { gainScale: BOARD_GAIN, destination: knockBus });
      return wait(planEndSeconds(plan.map((event) => applyDrumShape(event, shape))) * 1000 + 40);
    },
    playRecipe(recipeData, options) {
      return recipe(recipeData, options);
    },
    playNudge(plan, settings) {
      if (!plan?.events?.length) return Promise.resolve(0);
      const sound = nudgeRecipe(plan, settings);
      const seconds = recipe(sound);
      return wait(Math.max(seconds * 1000, planDurationMs(plan)) + 40);
    },
    playGate(gate, options = {}) {
      if (!gate?.sound) return 0;
      return recipe(gate.sound, { gainScale: GATE_GAIN, ...options });
    },
    loadSample,
    playSample,
    setVolume: (value) => bus.setVolume(value),
    playLost(square) {
      const shift = square ? (square.charCodeAt(0) - 97) * 4 + Number(square[1]) * 2 : 0;
      return playEvents(lostDrumPlan().map((hit) => ({
        ...hit,
        frequency: Math.max(70, hit.frequency + shift),
        type: 'sine',
      })));
    },
    playMilitary(kind, tempo = 1, gain = 1) {
      const events = militaryEvents(kind, tempo).map((event) => ({ ...event, gain: event.gain * gain }));
      return playEvents(events, { noiseHits: true });
    },
    startTicks,
    stopTicks,
    setSpeechDuck,
    setDrumSettings,
    setTickVolume,
    drumSettings: () => ({ ...drums }),
    tickState: () => ({ ticking, intervalMs: tickInterval, duck: tickDuck, volume: tickVolume, pan: tickPan, log: tickLog.slice() }),
    stopAll,
    active: () => live.size,
    ticking: () => ticking,
    resume() {
      if (ctx.resume) return ctx.resume();
      return Promise.resolve();
    },
  };
}

function stepFrequency(step, octave) {
  return 110 * 2 ** ((SCALE[step - 1] + octave * 12) / 12);
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
