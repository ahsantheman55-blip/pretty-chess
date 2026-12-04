// Pretty Chess sound recipes.
// A recipe is plain data: { layers: [...] }. Each layer is a tone or a noise burst.
// The same function plays a recipe live (AudioContext) and renders it to a WAV
// (OfflineAudioContext), so what Ahsan hears in a sample is what the app plays.
//
// Tone layer:  { kind: 'tone', wave, freq, freqEnd, at, attack, decay, gain, pan,
//                partials: [[ratio, weight], ...], tilt, filter, filterFreq, q,
//                followRank, panFollowsFile }
// Noise layer: { kind: 'noise', at, attack, decay, gain, pan, filter, filterFreq, q }
//
// followRank: when the move goes down the board, freq and freqEnd swap, so the glide falls.
// panFollowsFile: when the move goes towards the a-file, the pan is mirrored.

export function recipeSeconds(recipe) {
  const layers = recipe?.layers || [];
  if (!layers.length) return 0;
  return Math.max(...layers.map((layer) => (layer.at || 0) + (layer.attack || 0.005) + (layer.decay || 0.1)));
}

// Master bus: sound volume, then a gentle compressor acting as a limiter,
// so stacked drums, gates and samples do not clip.
export const LIMITER = { threshold: -6, knee: 6, ratio: 12, attack: 0.003, release: 0.25 };

export function createMasterBus(ctx, volume = 1) {
  const input = ctx.createGain();
  input.gain.value = volume;
  let output = input;
  if (ctx.createDynamicsCompressor) {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = LIMITER.threshold;
    limiter.knee.value = LIMITER.knee;
    limiter.ratio.value = LIMITER.ratio;
    limiter.attack.value = LIMITER.attack;
    limiter.release.value = LIMITER.release;
    input.connect(limiter);
    output = limiter;
  }
  output.connect(ctx.destination);
  return {
    input,
    setVolume(value) {
      const level = Math.max(0, Math.min(1.5, Number(value) || 0));
      try { input.gain.setValueAtTime(level, ctx.currentTime); } catch { input.gain.value = level; }
    },
  };
}

export function playRecipe(ctx, destination, recipe, { when, rankDirection = 0, fileDirection = 0, gainScale = 1 } = {}) {
  const start = when ?? ctx.currentTime + 0.02;
  const nodes = [];
  for (const layer of recipe?.layers || []) {
    if (layer.kind === 'noise') nodes.push(...noiseLayer(ctx, destination, layer, start, fileDirection, gainScale));
    else nodes.push(...toneLayer(ctx, destination, layer, start, rankDirection, fileDirection, gainScale));
  }
  return { seconds: recipeSeconds(recipe), nodes };
}

function envelope(ctx, gainNode, start, attack, decay, level) {
  const peak = Math.max(0.0002, level);
  gainNode.gain.setValueAtTime(0.0001, start);
  gainNode.gain.exponentialRampToValueAtTime(peak, start + Math.max(0.001, attack));
  gainNode.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.001, attack) + Math.max(0.01, decay));
}

function panned(ctx, node, destination, pan) {
  if (ctx.createStereoPanner && pan) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(panner);
    panner.connect(destination);
    return panner;
  }
  node.connect(destination);
  return null;
}

function filtered(ctx, layer) {
  if (!layer.filter || !ctx.createBiquadFilter) return null;
  const filter = ctx.createBiquadFilter();
  filter.type = layer.filter;
  filter.frequency.value = layer.filterFreq || 1000;
  filter.Q.value = layer.q ?? 1;
  return filter;
}

function toneLayer(ctx, destination, layer, origin, rankDirection, fileDirection, gainScale) {
  const start = origin + (layer.at || 0);
  const attack = layer.attack ?? 0.005;
  const decay = layer.decay ?? 0.3;
  let from = layer.freq;
  let to = layer.freqEnd ?? layer.freq;
  if (layer.followRank && rankDirection < 0) [from, to] = [to, from];
  const pan = (layer.pan || 0) * (layer.panFollowsFile && fileDirection < 0 ? -1 : 1);
  const partials = layer.partials || [[1, 1]];
  const tilt = layer.tilt ?? 0.5;
  const mix = ctx.createGain();
  mix.gain.value = 1;
  const filter = filtered(ctx, layer);
  if (filter) {
    mix.connect(filter);
    panned(ctx, filter, destination, pan);
  } else {
    panned(ctx, mix, destination, pan);
  }
  const nodes = [];
  for (const [ratio, weight] of partials) {
    const osc = ctx.createOscillator();
    osc.type = layer.wave || 'sine';
    osc.frequency.setValueAtTime(from * ratio, start);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to * ratio, start + attack + decay);
    const amp = ctx.createGain();
    const partialDecay = decay / (1 + Math.max(0, ratio - 1) * tilt);
    envelope(ctx, amp, start, attack, partialDecay, (layer.gain || 0.2) * weight * gainScale);
    osc.connect(amp);
    amp.connect(mix);
    osc.start(start);
    osc.stop(start + attack + partialDecay + 0.05);
    nodes.push(osc);
  }
  return nodes;
}

function noiseLayer(ctx, destination, layer, origin, fileDirection, gainScale) {
  const start = origin + (layer.at || 0);
  const attack = layer.attack ?? 0.001;
  const decay = layer.decay ?? 0.03;
  const length = Math.max(1, Math.floor(ctx.sampleRate * (attack + decay + 0.02)));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 1234567;
  for (let index = 0; index < length; index += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    data[index] = (seed / 1073741824) - 1;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const amp = ctx.createGain();
  envelope(ctx, amp, start, attack, decay, (layer.gain || 0.1) * gainScale);
  const filter = filtered(ctx, layer);
  if (filter) {
    source.connect(filter);
    filter.connect(amp);
  } else {
    source.connect(amp);
  }
  const pan = (layer.pan || 0) * (layer.panFollowsFile && fileDirection < 0 ? -1 : 1);
  panned(ctx, amp, destination, pan);
  source.start(start);
  source.stop(start + attack + decay + 0.02);
  return [source];
}

// ---------------------------------------------------------------------------
// Instruments built from recipes: piano file notes, the file drum's metal ring,
// the rank tinkle and the hint contours.
// ---------------------------------------------------------------------------

// Files a to h are the C major scale from middle C, so a is C4 and h is C5.
const PIANO_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12];
const MIDDLE_C = 261.63;
const PIANO_INHARMONICITY = 0.0004;

export function pianoFrequency(fileIndex) {
  return MIDDLE_C * 2 ** (PIANO_SEMITONES[fileIndex] / 12);
}

export function pianoRecipe(fileIndex, { at = 0, gain = 0.32 } = {}) {
  const partials = [1, 2, 3, 4, 5, 6].map((n) => [n * Math.sqrt(1 + PIANO_INHARMONICITY * n * n), [1, 0.5, 0.28, 0.14, 0.07, 0.035][n - 1]]);
  return {
    layers: [
      { kind: 'tone', wave: 'sine', freq: pianoFrequency(fileIndex), at, attack: 0.004, decay: 1.1, gain, partials, tilt: 0.6 },
      { kind: 'noise', at, attack: 0.001, decay: 0.02, gain: gain * 0.25, filter: 'bandpass', filterFreq: 2500, q: 1.2 },
    ],
  };
}

export function metalRingRecipe(frequency, { at = 0, gain = 0.1 } = {}) {
  return {
    layers: [
      { kind: 'tone', wave: 'sine', freq: frequency * 2.76, at, attack: 0.002, decay: 0.28, gain, partials: [[1, 1], [1.96, 0.45], [3.1, 0.2]], tilt: 0.3 },
    ],
  };
}

// A small metal tinkle: three pings, rising when the piece goes up the board and
// falling when it comes back down (direction is from White's side, rank 1 to 8).
export function rankTinkleRecipe(direction, { gain = 0.08 } = {}) {
  const notes = [1568, 1760, 1976];
  const ordered = direction < 0 ? [...notes].reverse() : notes;
  return {
    layers: ordered.map((freq, index) => ({
      kind: 'tone', wave: 'sine', freq, at: index * 0.07, attack: 0.002, decay: 0.22, gain, partials: [[1, 1], [2.76, 0.3]], tilt: 0.4,
    })),
  };
}

export function wavFromChannels(channels, sampleRate) {
  const frames = channels[0].length;
  const count = channels.length;
  const buffer = new ArrayBuffer(44 + frames * count * 2);
  const view = new DataView(buffer);
  const text = (offset, value) => { for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, 'RIFF');
  view.setUint32(4, 36 + frames * count * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, count, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * count * 2, true);
  view.setUint16(32, count * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, frames * count * 2, true);
  let offset = 44;
  for (let frame = 0; frame < frames; frame += 1) {
    for (let channel = 0; channel < count; channel += 1) {
      const sample = Math.max(-1, Math.min(1, channels[channel][frame]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}
