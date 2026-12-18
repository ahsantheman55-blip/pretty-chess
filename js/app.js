import { Chess } from '../vendor/chess.js';
import { createEngine } from './engine.js';
import {
  assessmentSentence,
  describeMove,
  describeUci,
  evaluationLines,
  joinSpeech,
  numberSentence,
  wordHoardRemark,
} from './narrate.js';
import { hangingVerdict, prepareLexicon, readWittyMode, writeWittyMode } from './lexicon.js';
import { chooseGate, gateById, gateDurationMs, gateTension, loadPauseGates, moveGapEvent } from './pause-gates.js';
import { MOODS, WISDOM_URL, createWisdomLoop, filterByMood, isQuietPosition } from './wisdom.js';
import {
  SERIOUS_DEFAULTS,
  SERIOUS_QUOTES_URL,
  classifyEngineState,
  createQuotePicker,
  frequencyGapPlies,
  frequencySpeech,
  materialBySide,
  phaseOf,
  quoteSpeech,
  stateName,
  JOKES_URL,
  JOKE_MIX_DEFAULTS,
  clampJokeRatio,
  createJokePicker,
  createLibraryLoader,
  jokeRatioSpeech,
  jokeSpeech,
  mixSlotKind,
} from './serious-quotes.js';
import { chooseHintTarget, createHintLadder, hintText } from './hints.js';
import { briefMove, focusFacts, focusLines, pieceChoices, pieceName, stateAt, trackPiece } from './focus.js';
import { acceptedFile, importPgnText } from './pgn-import.js';
import { openLibrary } from './library.js';
import {
  DRUM_DEFAULTS,
  FULL_DEPTH,
  TICK_DEFAULTS,
  GREAT_CLOCK_DEFAULTS,
  BASS_WORDS,
  SIZE_WORDS,
  VELOCITY_WORDS,
  SENSITIVITY_WORDS,
  depthSpeech,
  drumBassSpeech,
  drumSizeSpeech,
  drumVelocitySpeech,
  drumVolumeSpeech,
  greatClockSensitivitySpeech,
  greatClockVolumeSpeech,
  isFullDepth,
  pauseScaleSpeech,
  qualityWord,
  tickIntervalMs,
  tickSpeedSpeech,
  tickVolumeSpeech,
} from './sound-settings.js';
import { gamePhase, leadSide, shouldToll, significance, toCp } from './great-clock.js';
import { DEFAULT_SNAPSHOT, PRESET_MINE, applyPreset, presetById } from './presets.js';
import {
  ASIDE_DEFAULTS,
  MOOD_NAMES,
  asideFrequencySpeech,
  clampAsideFrequency,
  createAsideDirector,
} from './daniel-moods.js';
import {
  NUDGE_DEFAULTS,
  capSpeech,
  centreIntervalSpeech,
  centreTimbreSpeech,
  chirpSpeech,
  dropSpeech,
  glideCentreSpeech,
  glideDepthSpeech,
  glideTimeSpeech,
  joinGapSpeech,
  nudgeSettings,
  nudgeVolumeSpeech,
  panWidthSpeech,
  pitchStepSpeech,
  planLegalReach,
  planMovePath,
  practiceKnightPlan,
  pulseCentreSpeech,
  pulseGapSpeech,
  pulseLengthSpeech,
} from './nudges.js';
import { scenicChoice, withScenicNarration } from './scenic.js';
import { readScenicEnabled, writeScenicEnabled } from './scenic-phrases.js';
import { chooseVoice, createSpeaker } from './speech.js';
import {
  MURMUR_DEFAULTS,
  chooseMurmur,
  effectiveMurmurVolume,
  murmurChoices,
  murmurFrequencySpeech,
  murmurGate,
  murmurIntervalMs,
  murmurVolumeSpeech,
  parseThinkingLine,
} from './murmurs.js';
import {
  LEAVING_LINE,
  buildMasterIndex,
  chooseWeave,
  graftMoves,
  steppingLine,
} from './weave.js';
import { TRAVEL_PACE, marchSchedule, travelPaceSpeech } from './travel-timing.js';
import { initExtras } from './pc-extras.js';
import { initCommentaryBot } from './commentary-ui.js';
import {
  LOOP_PAUSE_MS,
  finishAction,
  loopSeed,
  nextCollectionIndex,
  readLoopEnabled,
  transitionLine,
  writeLoopEnabled,
} from './loop.js';
import { analysisCount, remainingGapMs } from './scheduler.js';
import {
  allowAutoLostDrum,
  clockTempo,
  clockVoice,
  createPlayer,
  militaryTempo,
  needsAttackCadence,
  patternForMove,
} from './audio.js';
import './copy-brief.js';

const SAMPLE_URLS = {
  'equipment-on': new URL('../samples/equipment-on-walkie-button.mp3', import.meta.url),
  'equipment-off': new URL('../samples/equipment-off-walkie-beep.mp3', import.meta.url),
};
const WISDOM_EVERY_PLIES = 12;
const HOARD_COOLDOWN_PLIES = 4;

const DEFAULT_GAME = 'opera-1858';
const LOOKAHEAD = 8;

const status = document.querySelector('#status');
const voiceLine = document.querySelector('#voice-line');
const gameSelect = document.querySelector('#game');
const moveCount = document.querySelector('#move-count');
const currentMove = document.querySelector('#current-move');
const engineNote = document.querySelector('#engine-note');
const voiceSwitch = document.querySelector('#voice-switch');
const scenicSwitch = document.querySelector('#scenic-switch');
const scenicNote = document.querySelector('#scenic-note');
const loopSwitch = document.querySelector('#loop-switch');
const speedInput = document.querySelector('#speed-limit');
const speedReadout = document.querySelector('#speed-readout');
const travelPaceInput = document.querySelector('#travel-pace');
const travelPaceReadout = document.querySelector('#travel-pace-readout');
const drumSwitch = document.querySelector('#drum-switch');
const drumsOnlySwitch = document.querySelector('#drums-only-switch');
const lostAutoSwitch = document.querySelector('#lost-auto-switch');
const tempoSwitch = document.querySelector('#tempo-switch');
const militarySwitch = document.querySelector('#military-switch');
const weavePlyInput = document.querySelector('#weave-ply');
const weaveMinInput = document.querySelector('#weave-min');
const practiceSquare = document.querySelector('#practice-square');
const practicePattern = document.querySelector('#practice-pattern');
const rateInput = document.querySelector('#rate');
const rateReadout = document.querySelector('#rate-readout');
const gapInput = document.querySelector('#gap');
const gapReadout = document.querySelector('#gap-readout');
const sayNumberInput = document.querySelector('#say-number');
const volumeInput = document.querySelector('#volume');
const volumeReadout = document.querySelector('#volume-readout');
const soundVolumeInput = document.querySelector('#sound-volume');
const soundVolumeReadout = document.querySelector('#sound-volume-readout');
const fileGapInput = document.querySelector('#file-gap');
const fileGapReadout = document.querySelector('#file-gap-readout');
const hoardSwitch = document.querySelector('#hoard-switch');
const hoardStyle = document.querySelector('#hoard-style');
const pianoSwitch = document.querySelector('#piano-switch');
const ringSwitch = document.querySelector('#ring-switch');
const tinkleSwitch = document.querySelector('#tinkle-switch');
const gatesSwitch = document.querySelector('#gates-switch');
const equipmentSwitch = document.querySelector('#equipment-switch');
const gatePractice = document.querySelector('#gate-practice');
const wisdomQuietSwitch = document.querySelector('#wisdom-quiet-switch');
const wisdomMood = document.querySelector('#wisdom-mood');
const wisdomNow = document.querySelector('#wisdom-now');
const hintStatus = document.querySelector('#hint-status');
const focusSelect = document.querySelector('#focus-piece');
const focusStatus = document.querySelector('#focus-status');
const pgnFile = document.querySelector('#pgn-file');
const pgnText = document.querySelector('#pgn-text');
const libraryStatus = document.querySelector('#library-status');
const importProblems = document.querySelector('#import-problems');
const librarySearch = document.querySelector('#library-search');
const libraryField = document.querySelector('#library-field');
const libraryResults = document.querySelector('#library-results');
const libraryMore = document.querySelector('#library-more');
const drumSizeInput = document.querySelector('#drum-size');
const drumSizeReadout = document.querySelector('#drum-size-readout');
const drumBassInput = document.querySelector('#drum-bass');
const drumBassReadout = document.querySelector('#drum-bass-readout');
const drumVolumeInput = document.querySelector('#drum-volume');
const drumVolumeReadout = document.querySelector('#drum-volume-readout');
const drumVelocityInput = document.querySelector('#drum-velocity');
const drumVelocityReadout = document.querySelector('#drum-velocity-readout');
const tickSpeedInput = document.querySelector('#tick-speed');
const tickSpeedReadout = document.querySelector('#tick-speed-readout');
const tickVolumeInput = document.querySelector('#tick-volume');
const tickVolumeReadout = document.querySelector('#tick-volume-readout');
const greatClockSwitch = document.querySelector('#great-clock-switch');
const greatClockOnceSwitch = document.querySelector('#great-clock-once-switch');
const greatClockVolumeInput = document.querySelector('#great-clock-volume');
const greatClockVolumeReadout = document.querySelector('#great-clock-volume-readout');
const greatClockSensitivityInput = document.querySelector('#great-clock-sensitivity');
const greatClockSensitivityReadout = document.querySelector('#great-clock-sensitivity-readout');
const pauseScaleInput = document.querySelector('#pause-scale');
const pauseScaleReadout = document.querySelector('#pause-scale-readout');
const engineDepthInput = document.querySelector('#engine-depth');
const engineDepthReadout = document.querySelector('#engine-depth-readout');
const soundPreset = document.querySelector('#sound-preset');
const presetStatus = document.querySelector('#preset-status');
const nudgeSwitch = document.querySelector('#nudge-switch');
const nudgeDiagonalsSwitch = document.querySelector('#nudge-diagonals-switch');
const nudgeClampSwitch = document.querySelector('#nudge-clamp-switch');
const nudgeCentreIntervalInput = document.querySelector('#nudge-centre-interval');
const nudgeCentreIntervalReadout = document.querySelector('#nudge-centre-interval-readout');
const nudgeCentreTimbreInput = document.querySelector('#nudge-centre-timbre');
const nudgeCentreTimbreReadout = document.querySelector('#nudge-centre-timbre-readout');
const nudgeGlideCentreInput = document.querySelector('#nudge-glide-centre');
const nudgeGlideCentreReadout = document.querySelector('#nudge-glide-centre-readout');
const nudgeGlideDepthInput = document.querySelector('#nudge-glide-depth');
const nudgeGlideDepthReadout = document.querySelector('#nudge-glide-depth-readout');
const nudgeGlideTimeInput = document.querySelector('#nudge-glide-time');
const nudgeGlideTimeReadout = document.querySelector('#nudge-glide-time-readout');
const nudgePanWidthInput = document.querySelector('#nudge-pan-width');
const nudgePanWidthReadout = document.querySelector('#nudge-pan-width-readout');
const nudgePulseCentreInput = document.querySelector('#nudge-pulse-centre');
const nudgePulseCentreReadout = document.querySelector('#nudge-pulse-centre-readout');
const nudgePulseLengthInput = document.querySelector('#nudge-pulse-length');
const nudgePulseLengthReadout = document.querySelector('#nudge-pulse-length-readout');
const nudgePulseGapInput = document.querySelector('#nudge-pulse-gap');
const nudgePulseGapReadout = document.querySelector('#nudge-pulse-gap-readout');
const nudgeChirpInput = document.querySelector('#nudge-chirp');
const nudgeChirpReadout = document.querySelector('#nudge-chirp-readout');
const nudgePitchStepInput = document.querySelector('#nudge-pitch-step');
const nudgePitchStepReadout = document.querySelector('#nudge-pitch-step-readout');
const nudgeDropInput = document.querySelector('#nudge-drop');
const nudgeDropReadout = document.querySelector('#nudge-drop-readout');
const nudgeCapInput = document.querySelector('#nudge-cap');
const nudgeCapReadout = document.querySelector('#nudge-cap-readout');
const nudgeJoinGapInput = document.querySelector('#nudge-join-gap');
const nudgeJoinGapReadout = document.querySelector('#nudge-join-gap-readout');
const nudgeVolumeInput = document.querySelector('#nudge-volume');
const nudgeVolumeReadout = document.querySelector('#nudge-volume-readout');

const speaker = createSpeaker();
const moveTime = readMoveTime();

let games = [];
let game = null;
let moves = [];
let fens = [];
let ply = -1;
let playing = false;
let token = 0;
let voiceOn = true;
let scenicOn = false;
let loopOn = false;
let drumsOn = false;
let drumsOnly = false;
let lostAuto = false;
let tempoOn = false;
let militaryOn = false;
let sayNumber = false;
let voiceAnnounced = false;
let engineReady = false;
let engineError = '';
let masterIndex = null;
let collectionId = null;
let lineKind = 'pgn';
let wovenId = null;
let holdAhead = false;
let loopTimer = 0;
let waitTimer = 0;
let moveStartedAt = 0;
let soundTail = Promise.resolve();
let extras = null;
let commentaryBot = null;
let lastLostPly = null;
let enginePlies = 0;
let audio = null;
let pendingLead = '';
let hoardOn = true;
let pianoOn = false;
let ringOn = true;
let tinkleOn = true;
let gatesOn = true;
let equipmentOn = false;
let wisdomQuiet = false;
let gates = [];
let tension = null;
let wisdomSegments = [];
let wisdomLoop = null;
let lastWisdomPly = -100;
let lastHoardPly = -100;
const hintLadder = createHintLadder();
let focusSquare = '';
let focusCache = { moves: null, square: '', track: null };
let library = null;
let libraryOffset = 0;
let importing = false;
let greatClockOn = false;
let greatClockOnce = true;
let speechActive = false;
let pendingToll = null;
let lastTollPly = null;
let clockInShift = false;
let previousPhase = null;
let previousTension = 0;
let applyingPreset = false;
window.__pcGateLog = [];
window.__pcNudgeLog = [];
let nudgesOn = false;
let nudgeDiagonals = false;
let nudgeClamp = true;
let greatClockBusyUntil = 0;
let skipWeaveOnce = false;
// Speech packs: a master switch for the optional spoken packs. On by default,
// so everything already spoken stays as it was. Separate from the Daniel voice switch.
let speechPacksOn = true;

const engine = createEngine({
  moveTime,
  workerUrl: new URL('../vendor/stockfish/stockfish-19-lite-single.js', import.meta.url),
  onError: () => {
    engineError = 'The engine did not start. Moves can still be read.';
    analyser.failed = true;
    renderEngine();
    if (!playing) announce(engineError);
  },
});

const analyser = {
  token: 0,
  cache: new Map(),
  pending: new Set(),
  failed: false,
  reset() {
    this.token += 1;
    this.cache.clear();
    this.pending.clear();
    engine.clear();
  },
  get(fen) {
    return this.cache.get(fen) || null;
  },
  ready(fen) {
    return this.cache.has(fen);
  },
  prime(list, focus, count = LOOKAHEAD) {
    const myToken = this.token;
    const start = Math.max(0, focus);
    const order = [];
    for (let index = start; index < Math.min(list.length, start + count); index += 1) {
      order.push(index);
    }
    for (const index of order.reverse()) this.enqueue(list[index], myToken);
  },
  enqueue(fen, myToken) {
    if (!fen || this.failed || this.cache.has(fen) || this.pending.has(fen)) return;
    if (isTerminalFen(fen)) {
      this.cache.set(fen, { terminal: true });
      renderEngine();
      return;
    }
    this.pending.add(fen);
    engine.analyse(fen, { priority: true }).then((result) => {
      if (myToken !== this.token) return;
      this.pending.delete(fen);
      this.cache.set(fen, {
        evaluation: result?.evaluation || null,
        bestMove: result?.bestMove || null,
        depth: result?.depth || null,
      });
      renderEngine();
    });
  },
};

document.querySelector('#play').addEventListener('click', onPlay);
document.querySelector('#pause').addEventListener('click', onPause);
document.querySelector('#previous').addEventListener('click', onPrevious);
document.querySelector('#next').addEventListener('click', onNext);
document.querySelector('#restart').addEventListener('click', onRestart);
voiceSwitch.addEventListener('click', onVoiceToggle);
scenicSwitch.addEventListener('click', onScenicToggle);
loopSwitch.addEventListener('click', onLoopToggle);
drumSwitch.addEventListener('click', () => setSwitch(drumSwitch, (value) => { drumsOn = value; }, 'mgr-drum-squares'));
drumsOnlySwitch.addEventListener('click', () => setSwitch(drumsOnlySwitch, (value) => { drumsOnly = value; }, 'mgr-drums-only'));
lostAutoSwitch.addEventListener('click', () => setSwitch(lostAutoSwitch, (value) => { lostAuto = value; }, 'mgr-lost-auto'));
tempoSwitch.addEventListener('click', () => setSwitch(tempoSwitch, (value) => {
  tempoOn = value;
  if (!tempoOn) audio?.stopTicks();
}, 'mgr-tempo-clocks'));
militarySwitch.addEventListener('click', () => setSwitch(militarySwitch, (value) => { militaryOn = value; }, 'mgr-military-drums'));
document.querySelector('#where').addEventListener('click', onWhere);
document.querySelector('#drum-practice').addEventListener('click', onDrumPractice);
document.querySelector('#military-practice').addEventListener('click', onMilitaryPractice);
speedInput.addEventListener('input', () => {
  speedReadout.textContent = Number(speedInput.value).toFixed(1);
  speedInput.setAttribute('aria-valuetext', `${Number(speedInput.value).toFixed(1)} seconds`);
  storeValue('mgr-speed-limit', speedInput.value);
});
bindSpokenSlider(travelPaceInput, travelPaceReadout, 'pc-travel-pace', travelPaceSpeech);
weavePlyInput.addEventListener('change', () => storeValue('mgr-weave-ply', weavePlyInput.value));
hoardSwitch.addEventListener('click', () => setSwitch(hoardSwitch, (value) => {
  hoardOn = value;
  try { writeWittyMode(localStorage, value); } catch { /* private browsing */ }
}, 'mgr-witty-mode'));
hoardStyle.addEventListener('change', () => storeValue('pc-hoard-style', hoardStyle.value));
pianoSwitch.addEventListener('click', () => setSwitch(pianoSwitch, (value) => { pianoOn = value; }, 'pc-piano-file'));
ringSwitch.addEventListener('click', () => setSwitch(ringSwitch, (value) => { ringOn = value; }, 'pc-file-ring'));
tinkleSwitch.addEventListener('click', () => setSwitch(tinkleSwitch, (value) => { tinkleOn = value; }, 'pc-rank-tinkle'));
gatesSwitch.addEventListener('click', () => setSwitch(gatesSwitch, (value) => { gatesOn = value; }, 'pc-pause-gates'));
equipmentSwitch.addEventListener('click', () => setSwitch(equipmentSwitch, (value) => {
  equipmentOn = value;
  if (value) loadSamples(['equipment-on', 'equipment-off']);
}, 'pc-equipment'));
wisdomQuietSwitch.addEventListener('click', () => setSwitch(wisdomQuietSwitch, (value) => { wisdomQuiet = value; }, 'pc-wisdom-quiet'));
wisdomMood.addEventListener('change', () => {
  storeValue('pc-wisdom-mood', wisdomMood.value);
  const wasRunning = wisdomLoop?.running();
  buildWisdomLoop();
  if (wasRunning) onPlayWisdom();
});
document.querySelector('#play-wisdom').addEventListener('click', onPlayWisdom);
document.querySelector('#stop-wisdom').addEventListener('click', onStopWisdom);
document.querySelector('#play-gate').addEventListener('click', onPlayGate);
document.querySelector('#hint').addEventListener('click', onHint);
focusSelect.addEventListener('change', onFocusChange);
document.querySelector('#focus-where').addEventListener('click', onFocusWhere);
pgnFile.addEventListener('change', onPgnFile);
document.querySelector('#pgn-import').addEventListener('click', onPgnPaste);
document.querySelector('#library-go').addEventListener('click', () => searchLibrary(false));
librarySearch.addEventListener('keydown', (event) => { if (event.key === 'Enter') searchLibrary(false); });
libraryMore.addEventListener('click', () => searchLibrary(true));
document.querySelector('#library-clear').addEventListener('click', onLibraryClear);
document.querySelector('#tell-move').addEventListener('click', onTellMove);
volumeInput.addEventListener('input', () => {
  showNumber(volumeInput, volumeReadout, 'percent');
  storeValue('pc-daniel-volume', volumeInput.value);
});
soundVolumeInput.addEventListener('input', () => {
  showNumber(soundVolumeInput, soundVolumeReadout, 'percent');
  storeValue('pc-sound-volume', soundVolumeInput.value);
  audio?.setVolume(Number(soundVolumeInput.value));
  rememberMine();
});
fileGapInput.addEventListener('input', () => {
  showNumber(fileGapInput, fileGapReadout, 'seconds', 2);
  storeValue('pc-file-gap', fileGapInput.value);
  rememberMine();
});
bindQualitySlider(drumSizeInput, drumSizeReadout, 'pc-drum-size', drumSizeSpeech, SIZE_WORDS, () => applyDrumLive());
bindQualitySlider(drumBassInput, drumBassReadout, 'pc-drum-bass', drumBassSpeech, BASS_WORDS, () => applyDrumLive());
bindQualitySlider(drumVelocityInput, drumVelocityReadout, 'pc-drum-velocity', drumVelocitySpeech, VELOCITY_WORDS, () => applyDrumLive());
bindSpokenSlider(drumVolumeInput, drumVolumeReadout, 'pc-drum-volume', drumVolumeSpeech, () => applyDrumLive());
bindSpokenSlider(tickSpeedInput, tickSpeedReadout, 'pc-tick-speed', tickSpeedSpeech, () => { if (tempoOn) maybeStartTicks(); });
bindSpokenSlider(tickVolumeInput, tickVolumeReadout, 'pc-tick-volume', tickVolumeSpeech, () => {
  audio?.setTickVolume(Number(tickVolumeInput.value));
  if (tempoOn) maybeStartTicks();
});
bindSpokenSlider(greatClockVolumeInput, greatClockVolumeReadout, 'pc-great-clock-volume', greatClockVolumeSpeech);
bindSpokenSlider(greatClockSensitivityInput, greatClockSensitivityReadout, 'pc-great-clock-sensitivity', greatClockSensitivitySpeech);
bindSpokenSlider(pauseScaleInput, pauseScaleReadout, 'pc-pause-scale', pauseScaleSpeech);
bindSpokenSlider(nudgeCentreIntervalInput, nudgeCentreIntervalReadout, 'pc-nudge-centre-interval', centreIntervalSpeech);
bindSpokenSlider(nudgeCentreTimbreInput, nudgeCentreTimbreReadout, 'pc-nudge-centre-timbre', centreTimbreSpeech);
bindSpokenSlider(nudgeGlideCentreInput, nudgeGlideCentreReadout, 'pc-nudge-glide-centre', glideCentreSpeech);
bindSpokenSlider(nudgeGlideDepthInput, nudgeGlideDepthReadout, 'pc-nudge-glide-depth', glideDepthSpeech);
bindSpokenSlider(nudgeGlideTimeInput, nudgeGlideTimeReadout, 'pc-nudge-glide-time', glideTimeSpeech);
bindSpokenSlider(nudgePanWidthInput, nudgePanWidthReadout, 'pc-nudge-pan-width', panWidthSpeech);
bindSpokenSlider(nudgePulseCentreInput, nudgePulseCentreReadout, 'pc-nudge-pulse-centre', pulseCentreSpeech);
bindSpokenSlider(nudgePulseLengthInput, nudgePulseLengthReadout, 'pc-nudge-pulse-length', pulseLengthSpeech);
bindSpokenSlider(nudgePulseGapInput, nudgePulseGapReadout, 'pc-nudge-pulse-gap', pulseGapSpeech);
bindSpokenSlider(nudgeChirpInput, nudgeChirpReadout, 'pc-nudge-chirp', chirpSpeech);
bindSpokenSlider(nudgePitchStepInput, nudgePitchStepReadout, 'pc-nudge-pitch-step', pitchStepSpeech);
bindSpokenSlider(nudgeDropInput, nudgeDropReadout, 'pc-nudge-drop', dropSpeech);
bindSpokenSlider(nudgeCapInput, nudgeCapReadout, 'pc-nudge-cap', capSpeech);
bindSpokenSlider(nudgeJoinGapInput, nudgeJoinGapReadout, 'pc-nudge-join-gap', joinGapSpeech);
bindSpokenSlider(nudgeVolumeInput, nudgeVolumeReadout, 'pc-nudge-volume', nudgeVolumeSpeech);
nudgeSwitch.addEventListener('click', () => setSwitch(nudgeSwitch, (value) => { nudgesOn = value; }, 'pc-nudges'));
nudgeDiagonalsSwitch.addEventListener('click', () => setSwitch(nudgeDiagonalsSwitch, (value) => { nudgeDiagonals = value; }, 'pc-nudge-diagonals'));
nudgeClampSwitch.addEventListener('click', () => setSwitch(nudgeClampSwitch, (value) => { nudgeClamp = value; }, 'pc-nudge-clamp'));
document.querySelector('#play-nudge').addEventListener('click', onPlayNudge);
engineDepthInput.addEventListener('input', () => {
  showDepth();
  storeValue('pc-engine-depth', engineDepthInput.value);
  rememberMine();
  engine.setDepth(Number(engineDepthInput.value));
  analyser.reset();
  focusAnalysis();
});
greatClockSwitch.addEventListener('click', () => setSwitch(greatClockSwitch, (value) => { greatClockOn = value; }, 'pc-great-clock'));
greatClockOnceSwitch.addEventListener('click', () => setSwitch(greatClockOnceSwitch, (value) => { greatClockOnce = value; }, 'pc-great-clock-once'));
document.querySelector('#play-great-clock').addEventListener('click', onPlayGreatClock);
soundPreset.addEventListener('change', onPresetChange);
weaveMinInput.addEventListener('change', () => storeValue('mgr-weave-min', weaveMinInput.value));
scenicOn = readScenicEnabled(localStorage);
scenicSwitch.setAttribute('aria-checked', scenicOn ? 'true' : 'false');
loopOn = readLoopEnabled(localStorage);
loopSwitch.setAttribute('aria-checked', loopOn ? 'true' : 'false');
drumsOn = readFlag('mgr-drum-squares');
drumsOnly = readFlag('mgr-drums-only');
lostAuto = readFlag('mgr-lost-auto');
tempoOn = readFlag('mgr-tempo-clocks');
militaryOn = readFlag('mgr-military-drums');
hoardOn = readWittyMode(safeStorage());
pianoOn = readFlag('pc-piano-file');
ringOn = readFlagDefault('pc-file-ring', true);
tinkleOn = readFlagDefault('pc-rank-tinkle', true);
gatesOn = readFlagDefault('pc-pause-gates', true);
equipmentOn = readFlag('pc-equipment');
wisdomQuiet = readFlag('pc-wisdom-quiet');
for (const [button, value] of [
  [hoardSwitch, hoardOn], [pianoSwitch, pianoOn], [ringSwitch, ringOn], [tinkleSwitch, tinkleOn],
  [gatesSwitch, gatesOn], [equipmentSwitch, equipmentOn], [wisdomQuietSwitch, wisdomQuiet],
]) button.setAttribute('aria-checked', value ? 'true' : 'false');
restoreChoice(hoardStyle, 'pc-hoard-style', 'mixed');
// Serious quotes: read one quote in the pause after the move and its commentary.
const seriousSwitch = document.querySelector('#serious-switch');
const seriousAttributionSwitch = document.querySelector('#serious-attribution-switch');
const seriousModeSelect = document.querySelector('#serious-mode');
const seriousFrequencyInput = document.querySelector('#serious-frequency');
const seriousFrequencyReadout = document.querySelector('#serious-frequency-readout');
const seriousNow = document.querySelector('#serious-now');
let seriousOn = false;
let seriousAttribution = true;
let seriousPicker = null;
let seriousQuotes = [];
let lastSeriousPly = -1000;
let seriousAlternator = 0;

async function loadSeriousQuotes() {
  try {
    const response = await fetch(SERIOUS_QUOTES_URL);
    if (!response.ok) throw new Error('no quotes');
    const data = await response.json();
    seriousQuotes = Array.isArray(data) ? data : data.quotes || [];
  } catch {
    seriousQuotes = [];
  }
  seriousPicker = createQuotePicker({ quotes: seriousQuotes, storage: safeStorage(), tiered: true });
  startFullLibraryIfOn();
  showSeriousLibraryStatus();
}


function seriousFacts(plyIndex) {
  const move = moves[plyIndex];
  if (!move) return null;
  const beforeFen = fens[plyIndex];
  const afterFen = fens[plyIndex + 1] || move.after;
  const before = analyser.get(beforeFen);
  const after = analyser.get(afterFen);
  let beforeBoard = null;
  let afterBoard = null;
  try { beforeBoard = new Chess(beforeFen); } catch { beforeBoard = null; }
  try { afterBoard = new Chess(afterFen); } catch { afterBoard = null; }
  const materialBefore = beforeBoard ? materialBySide(beforeBoard) : null;
  const materialAfter = afterBoard ? materialBySide(afterBoard) : null;
  const san = move.san || '';
  const event = moveGapEvent(move, plyIndex, {
    evaluation: after?.evaluation || null,
    previousEvaluation: before?.evaluation || null,
    thresholds: tension?.thresholds,
  });
  const choice = chooseGate(gates, event);
  const currentTension = choice?.gate && choice.pause ? (gateTension(choice.gate, tension) ?? 0) : 0;
  const sig = significance({
    moves,
    ply: plyIndex,
    beforeEval: before?.evaluation || null,
    afterEval: after?.evaluation || null,
    previousTension,
    tension: currentTension,
    previousPhase,
    fen: afterFen,
  });
  const leadBefore = leadSide(toCp(before?.evaluation || null));
  const leadAfter = leadSide(toCp(after?.evaluation || null));
  const facts = event?.facts || {};
  let checkmate = false;
  let draw = false;
  if (afterBoard) {
    try {
      checkmate = afterBoard.isCheckmate();
      draw = afterBoard.isDraw();
    } catch { /* ignore */ }
  }
  return {
    beforeEval: before?.evaluation || null,
    afterEval: after?.evaluation || null,
    mover: move.color,
    playedUci: move.lan || `${move.from}${move.to}${move.promotion || ''}`,
    bestUci: before?.bestMove || null,
    materialBefore,
    materialAfter,
    isCapture: Boolean(move.captured),
    isCheck: san.includes('+') || san.includes('#'),
    phase: afterBoard ? phaseOf(afterBoard, plyIndex) : 'middlegame',
    checkmate,
    draw,
    significance: sig.score,
    leadChanged: leadBefore !== 'level' && leadAfter !== 'level' && leadBefore !== leadAfter,
    threat: Boolean(facts.majorPieceThreat || facts.overconfidentVsPanic || facts.mutualDeadlyAttacks),
    depthSetting: Number(engineDepthInput.value),
  };
}

function seriousMode() {
  const value = seriousModeSelect?.value;
  return ['random', 'engine', 'both'].includes(value) ? value : SERIOUS_DEFAULTS.mode;
}

function pickSeriousQuote(plyIndex) {
  if (!seriousPicker) return { quote: null, state: null };
  const mode = seriousMode();
  let useEngine = mode === 'engine';
  if (mode === 'both') {
    useEngine = seriousAlternator % 2 === 0;
    seriousAlternator += 1;
  }
  if (!useEngine) return { quote: seriousPicker.nextRandom(), state: null };
  const facts = seriousFacts(plyIndex);
  const state = facts ? classifyEngineState(facts) : { code: '12' };
  return { quote: seriousPicker.nextForState(state.code), state: state.code };
}

function showSeriousQuote(quote, state) {
  if (!seriousNow || !quote) return;
  const who = quote.work ? `${quote.author}, ${quote.work}` : quote.author;
  const match = state ? ` Matched to: ${stateName(state)}.` : ' Random.';
  seriousNow.textContent = `Last serious quote: ${who}. Number ${quote.id}.${match}`;
}

async function maybeReadSeriousQuote(plyIndex, my) {
  if (!speechPacksOn) return;
  if (!seriousOn || !seriousPicker || !seriousQuotes.length || plyIndex < 0) return;
  const gap = frequencyGapPlies(Number(seriousFrequencyInput?.value));
  if (plyIndex - lastSeriousPly < gap) return;
  // Never talk over the wisdom loop or Daniel.
  if (wisdomLoop?.running?.() || speechActive) return;
  const item = pickSeriousOrJoke(plyIndex);
  if (item.kind === 'joke') {
    lastSeriousPly = plyIndex;
    advanceMix();
    showJoke(item.joke);
    await speakSeriousItem(jokeSpeech(item.joke), my);
    return;
  }
  const { quote, state } = item;
  if (!quote) return;
  lastSeriousPly = plyIndex;
  if (jokesOn) advanceMix();
  if (state) seriousLibraryLoader.prefer(state);
  showSeriousQuote(quote, state);
  const text = quoteSpeech(quote, { attribution: seriousAttribution });
  await speakSeriousItem(text, my);
}

async function speakSeriousItem(text, my) {
  await delay(400, my);
  if (my !== token || !playing) return;
  if (voiceOn) {
    setSpeechFlag(true);
    await speaker.speak(text, rate(), danielVolume());
    setSpeechFlag(false);
  } else {
    announce(text);
  }
  await delay(500, my);
}

function showJoke(joke) {
  if (!seriousNow || !joke) return;
  seriousNow.textContent = `Last item: a joke from the joke book. Number ${joke.id}.`;
}

function onHearSeriousQuote() {
  if (!seriousPicker || !seriousQuotes.length) {
    announce('The serious quotes are still loading.');
    return;
  }
  const item = pickSeriousOrJoke(ply);
  if (item.kind === 'joke') {
    advanceMix();
    showJoke(item.joke);
    const jokeText = jokeSpeech(item.joke);
    if (voiceOn) speaker.speak(jokeText, rate(), danielVolume());
    else announce(jokeText);
    return;
  }
  const { quote, state } = item;
  if (!quote) return;
  if (jokesOn) advanceMix();
  if (state) seriousLibraryLoader.prefer(state);
  showSeriousQuote(quote, state);
  const text = quoteSpeech(quote, { attribution: seriousAttribution });
  if (voiceOn) speaker.speak(text, rate(), danielVolume());
  else announce(text);
}

function restoreSeriousQuotes() {
  if (!seriousSwitch) return;
  seriousOn = readFlag('pc-serious-quotes');
  seriousAttribution = readFlagDefault('pc-serious-attribution', true);
  seriousSwitch.setAttribute('aria-checked', seriousOn ? 'true' : 'false');
  seriousAttributionSwitch.setAttribute('aria-checked', seriousAttribution ? 'true' : 'false');
  restoreChoice(seriousModeSelect, 'pc-serious-mode', SERIOUS_DEFAULTS.mode);
  restoreNumber(seriousFrequencyInput, null, 'pc-serious-frequency', SERIOUS_DEFAULTS.frequency, '');
  showSeriousFrequency();
}

function showSeriousFrequency() {
  const value = Number(seriousFrequencyInput.value);
  const text = frequencySpeech(value);
  seriousFrequencyInput.setAttribute('aria-valuetext', text);
  seriousFrequencyReadout.textContent = text.split(', ').slice(1).join(', ');
}

seriousSwitch?.addEventListener('click', () => setSwitch(seriousSwitch, (value) => { seriousOn = value; }, 'pc-serious-quotes'));
seriousAttributionSwitch?.addEventListener('click', () => setSwitch(seriousAttributionSwitch, (value) => { seriousAttribution = value; }, 'pc-serious-attribution'));
seriousModeSelect?.addEventListener('change', () => storeValue('pc-serious-mode', seriousModeSelect.value));
seriousFrequencyInput?.addEventListener('input', () => {
  showSeriousFrequency();
  storeValue('pc-serious-frequency', seriousFrequencyInput.value);
});
document.querySelector('#serious-hear')?.addEventListener('click', onHearSeriousQuote);

// Serious quotes to jokes mix, and the full serious quotes library, loaded lazily.
const jokesSwitch = document.querySelector('#jokes-switch');
const seriousFullSwitch = document.querySelector('#serious-full-switch');
const jokeRatioInput = document.querySelector('#joke-ratio');
const jokeRatioReadout = document.querySelector('#joke-ratio-readout');
const seriousLibraryStatus = document.querySelector('#serious-library-status');
let jokesOn = false;
let seriousFullOn = false;
let jokePicker = null;
let mixPosition = 0;

async function loadJokes() {
  let jokes = [];
  try {
    const response = await fetch(JOKES_URL);
    if (!response.ok) throw new Error('no jokes');
    const data = await response.json();
    jokes = Array.isArray(data) ? data : data.jokes || [];
  } catch {
    jokes = [];
  }
  jokePicker = createJokePicker({ jokes, storage: safeStorage() });
}

async function fetchLibraryJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('not available');
  return response.json();
}

const seriousLibraryLoader = createLibraryLoader({
  fetchJson: fetchLibraryJson,
  onQuotes(quotes) {
    seriousPicker?.addQuotes(quotes);
  },
  onProgress() {
    showSeriousLibraryStatus();
  },
});

function showSeriousLibraryStatus() {
  if (!seriousLibraryStatus) return;
  const total = seriousPicker ? seriousPicker.size() : seriousQuotes.length;
  const hand = seriousPicker ? seriousPicker.handCheckedCount() : 0;
  if (!seriousFullOn) {
    seriousLibraryStatus.textContent = `Serious quotes library: starter set of ${total.toLocaleString('en-GB')} quotes, ${hand.toLocaleString('en-GB')} hand-checked.`;
    return;
  }
  const loaded = seriousLibraryLoader.loadedCount();
  const chunks = seriousLibraryLoader.totalCount();
  const failed = seriousLibraryLoader.failedCount();
  const progress = chunks ? ` ${loaded} of ${chunks} parts loaded.` : ' Loading.';
  const offline = failed ? ` ${failed} parts could not be loaded, probably because the device is offline.` : '';
  seriousLibraryStatus.textContent = `Serious quotes library: full library, ${total.toLocaleString('en-GB')} quotes so far, ${hand.toLocaleString('en-GB')} hand-checked.${progress}${offline}`;
}

function startFullLibraryIfOn() {
  if (seriousFullOn && seriousPicker) seriousLibraryLoader.start();
}

function jokeRatio() {
  return clampJokeRatio(jokeRatioInput?.value ?? JOKE_MIX_DEFAULTS.ratio);
}

function showJokeRatio() {
  if (!jokeRatioInput) return;
  const text = jokeRatioSpeech(jokeRatioInput.value);
  jokeRatioInput.setAttribute('aria-valuetext', text);
  if (jokeRatioReadout) jokeRatioReadout.textContent = String(jokeRatio());
}

// The next item in the mix: a serious quote, or a joke after every N serious quotes.
function pickSeriousOrJoke(plyIndex) {
  const useJoke = jokesOn && jokePicker && jokePicker.size() > 0 && mixSlotKind(mixPosition, jokeRatio()) === 'joke';
  if (useJoke) {
    const joke = jokePicker.next();
    if (joke) return { kind: 'joke', joke };
  }
  const { quote, state } = pickSeriousQuote(plyIndex);
  return { kind: 'serious', quote, state };
}

function advanceMix() {
  mixPosition += 1;
  try { localStorage.setItem('pc-joke-mix-position', String(mixPosition)); } catch { /* private browsing */ }
}

function restoreMixAndLibrary() {
  jokesOn = readFlag('pc-jokes');
  seriousFullOn = readFlag('pc-serious-full-library');
  jokesSwitch?.setAttribute('aria-checked', jokesOn ? 'true' : 'false');
  seriousFullSwitch?.setAttribute('aria-checked', seriousFullOn ? 'true' : 'false');
  restoreNumber(jokeRatioInput, null, 'pc-joke-ratio', JOKE_MIX_DEFAULTS.ratio, '');
  showJokeRatio();
  try { mixPosition = Math.max(0, Number(localStorage.getItem('pc-joke-mix-position')) || 0); } catch { mixPosition = 0; }
  startFullLibraryIfOn();
  showSeriousLibraryStatus();
}

jokesSwitch?.addEventListener('click', () => setSwitch(jokesSwitch, (value) => { jokesOn = value; }, 'pc-jokes'));
seriousFullSwitch?.addEventListener('click', () => setSwitch(seriousFullSwitch, (value) => {
  seriousFullOn = value;
  startFullLibraryIfOn();
  showSeriousLibraryStatus();
}, 'pc-serious-full-library'));
jokeRatioInput?.addEventListener('input', () => {
  showJokeRatio();
  storeValue('pc-joke-ratio', jokeRatioInput.value);
});

loadJokes();
restoreMixAndLibrary();

restoreChoice(wisdomMood, 'pc-wisdom-mood', 'all');
restoreSeriousQuotes();
drumSwitch.setAttribute('aria-checked', drumsOn ? 'true' : 'false');
drumsOnlySwitch.setAttribute('aria-checked', drumsOnly ? 'true' : 'false');
lostAutoSwitch.setAttribute('aria-checked', lostAuto ? 'true' : 'false');
tempoSwitch.setAttribute('aria-checked', tempoOn ? 'true' : 'false');
militarySwitch.setAttribute('aria-checked', militaryOn ? 'true' : 'false');
restoreNumber(speedInput, speedReadout, 'mgr-speed-limit', 2, 'seconds');
restoreNumber(travelPaceInput, null, 'pc-travel-pace', TRAVEL_PACE.default, '');
travelPaceReadout.textContent = travelPaceSpeech(Number(travelPaceInput.value)).replace('Travel pace, ', '');
travelPaceInput.setAttribute('aria-valuetext', travelPaceSpeech(Number(travelPaceInput.value)));
restoreNumber(rateInput, rateReadout, 'pc-rate', 1, 'times');
restoreNumber(volumeInput, null, 'pc-daniel-volume', 1, '');
showNumber(volumeInput, volumeReadout, 'percent');
restoreNumber(soundVolumeInput, null, 'pc-sound-volume', 1, '');
showNumber(soundVolumeInput, soundVolumeReadout, 'percent');
restoreNumber(fileGapInput, null, 'pc-file-gap', 0.5, '');
showNumber(fileGapInput, fileGapReadout, 'seconds', 2);
restoreNumber(drumSizeInput, null, 'pc-drum-size', DRUM_DEFAULTS.size, '');
restoreNumber(drumBassInput, null, 'pc-drum-bass', DRUM_DEFAULTS.bass, '');
restoreNumber(drumVolumeInput, null, 'pc-drum-volume', DRUM_DEFAULTS.volume, '');
restoreNumber(drumVelocityInput, null, 'pc-drum-velocity', DRUM_DEFAULTS.velocity, '');
restoreNumber(tickSpeedInput, null, 'pc-tick-speed', TICK_DEFAULTS.speed, '');
restoreNumber(tickVolumeInput, null, 'pc-tick-volume', TICK_DEFAULTS.volume, '');
restoreNumber(greatClockVolumeInput, null, 'pc-great-clock-volume', GREAT_CLOCK_DEFAULTS.volume, '');
restoreNumber(greatClockSensitivityInput, null, 'pc-great-clock-sensitivity', GREAT_CLOCK_DEFAULTS.sensitivity, '');
restoreNumber(pauseScaleInput, null, 'pc-pause-scale', 1, '');
restoreNumber(engineDepthInput, null, 'pc-engine-depth', FULL_DEPTH, '');
refreshDrumSpeech();
refreshTickSpeech();
extras = initExtras({ ensureAudio, getFen: currentPositionFen, announce });
extras.setPlayingProbe(() => playing);
commentaryBot = initCommentaryBot({
  getMainFen: currentPositionFen,
  getMainPly: () => ply,
  analyseWithEngine: async (fen) => (engineReady ? engine.analyse(fen, { priority: true }) : null),
  speak: (text) => { if (voiceOn) speaker.speak(text, rate(), danielVolume()); },
  announce,
});
greatClockVolumeReadout.textContent = `${Math.round(Number(greatClockVolumeInput.value) * 100)}%`;
greatClockVolumeInput.setAttribute('aria-valuetext', greatClockVolumeSpeech(Number(greatClockVolumeInput.value)));
greatClockSensitivityReadout.textContent = qualityWord(Number(greatClockSensitivityInput.value), SENSITIVITY_WORDS);
greatClockSensitivityInput.setAttribute('aria-valuetext', greatClockSensitivitySpeech(Number(greatClockSensitivityInput.value)));
pauseScaleReadout.textContent = Number(pauseScaleInput.value).toFixed(1);
pauseScaleInput.setAttribute('aria-valuetext', pauseScaleSpeech(Number(pauseScaleInput.value)));
showDepth();
engine.setDepth(Number(engineDepthInput.value));
greatClockOn = readFlag('pc-great-clock');
greatClockOnce = readFlagDefault('pc-great-clock-once', true);
greatClockSwitch.setAttribute('aria-checked', greatClockOn ? 'true' : 'false');
greatClockOnceSwitch.setAttribute('aria-checked', greatClockOnce ? 'true' : 'false');
nudgesOn = readFlag('pc-nudges');
nudgeDiagonals = readFlag('pc-nudge-diagonals');
nudgeClamp = readFlagDefault('pc-nudge-clamp', true);
nudgeSwitch.setAttribute('aria-checked', nudgesOn ? 'true' : 'false');
nudgeDiagonalsSwitch.setAttribute('aria-checked', nudgeDiagonals ? 'true' : 'false');
nudgeClampSwitch.setAttribute('aria-checked', nudgeClamp ? 'true' : 'false');
restoreNumber(nudgeCentreIntervalInput, null, 'pc-nudge-centre-interval', NUDGE_DEFAULTS.centreInterval, '');
restoreNumber(nudgeCentreTimbreInput, null, 'pc-nudge-centre-timbre', NUDGE_DEFAULTS.centreTimbre, '');
restoreNumber(nudgeGlideCentreInput, null, 'pc-nudge-glide-centre', NUDGE_DEFAULTS.glideCentre, '');
restoreNumber(nudgeGlideDepthInput, null, 'pc-nudge-glide-depth', NUDGE_DEFAULTS.glideDepth, '');
restoreNumber(nudgeGlideTimeInput, null, 'pc-nudge-glide-time', NUDGE_DEFAULTS.glideTimeMs, '');
restoreNumber(nudgePanWidthInput, null, 'pc-nudge-pan-width', NUDGE_DEFAULTS.panWidth, '');
restoreNumber(nudgePulseCentreInput, null, 'pc-nudge-pulse-centre', NUDGE_DEFAULTS.pulseCentre, '');
restoreNumber(nudgePulseLengthInput, null, 'pc-nudge-pulse-length', NUDGE_DEFAULTS.pulseLengthMs, '');
restoreNumber(nudgePulseGapInput, null, 'pc-nudge-pulse-gap', NUDGE_DEFAULTS.pulseGapMs, '');
restoreNumber(nudgeChirpInput, null, 'pc-nudge-chirp', NUDGE_DEFAULTS.chirpCents, '');
restoreNumber(nudgePitchStepInput, null, 'pc-nudge-pitch-step', NUDGE_DEFAULTS.pitchStepCents, '');
restoreNumber(nudgeDropInput, null, 'pc-nudge-drop', NUDGE_DEFAULTS.dropDb, '');
restoreNumber(nudgeCapInput, null, 'pc-nudge-cap', NUDGE_DEFAULTS.cap, '');
restoreNumber(nudgeJoinGapInput, null, 'pc-nudge-join-gap', NUDGE_DEFAULTS.joinGapMs, '');
restoreNumber(nudgeVolumeInput, null, 'pc-nudge-volume', NUDGE_DEFAULTS.volume, '');
refreshNudgeSpeech();
ensureMineSnapshot();
soundPreset.value = PRESET_MINE;
restoreNumber(weavePlyInput, null, 'mgr-weave-ply', 8, '');
restoreNumber(weaveMinInput, null, 'mgr-weave-min', 6, '');
fillPracticeSquares();
updateScenicNote();
gameSelect.addEventListener('change', () => loadGame(gameSelect.value, true));
rateInput.addEventListener('input', () => {
  rateReadout.textContent = Number(rateInput.value).toFixed(1);
  rateInput.setAttribute('aria-valuetext', `${Number(rateInput.value).toFixed(1)} times`);
  storeValue('pc-rate', rateInput.value);
});
gapInput.addEventListener('input', () => {
  gapReadout.textContent = Number(gapInput.value).toFixed(1);
  gapInput.setAttribute('aria-valuetext', `${Number(gapInput.value).toFixed(1)} seconds`);
});
sayNumberInput.addEventListener('change', () => {
  sayNumber = sayNumberInput.checked;
  renderEngine();
});

if (window.speechSynthesis) {
  window.speechSynthesis.addEventListener('voiceschanged', () => refreshVoice({ announceIfNew: true }));
  window.speechSynthesis.getVoices();
}
refreshVoice({ announceIfNew: true });

engine.ready
  .then(() => {
    engineReady = true;
    if (!playing && !engineError) announce('Engine is ready.');
  })
  .catch(() => {
    engineError = 'The engine did not start. Moves can still be read.';
    analyser.failed = true;
    renderEngine();
  });

loadGames();
prepareLexicon();
setupLibrary();
registerOffline();
loadGates();
loadWisdom();
loadSeriousQuotes();

function readMoveTime() {
  const requested = Number(new URLSearchParams(location.search).get('movetime'));
  if (Number.isFinite(requested) && requested >= 50 && requested <= 2000) return requested;
  return 700;
}

async function loadGames() {
  try {
    const response = await fetch(new URL('../data/games.json', import.meta.url));
    if (!response.ok) throw new Error('Could not fetch the games.');
    games = await response.json();
    masterIndex = buildMasterIndex(games);
  } catch {
    announce('The games could not be loaded.');
    return;
  }
  for (const record of games) {
    const option = document.createElement('option');
    option.value = record.id;
    option.textContent = record.label;
    gameSelect.append(option);
  }
  const initial = games.some((record) => record.id === DEFAULT_GAME) ? DEFAULT_GAME : games[0]?.id;
  if (initial) {
    gameSelect.value = initial;
    loadGame(initial, true);
  }
}

function loadGame(id, announceIt, options = {}) {
  const record = games.find((item) => item.id === id);
  if (!record) return;
  halt();
  const chess = new Chess();
  try {
    chess.loadPgn(record.pgn);
  } catch {
    announce('That game could not be read.');
    return;
  }
  game = record;
  collectionId = record.id;
  lineKind = 'pgn';
  wovenId = null;
  enginePlies = 0;
  lastLostPly = null;
  lastTollPly = null;
  clockInShift = false;
  previousPhase = fens[0] ? gamePhase(fens[0], -1) : null;
  previousTension = 0;
  pendingToll = null;
  moves = chess.history({ verbose: true });
  fens = moves.length ? [moves[0].before, ...moves.map((move) => move.after)] : [new Chess().fen()];
  ply = -1;
  asideDirector.resetGame();
  if (gameSelect.value !== id) gameSelect.value = id;
  fillFocusChoices();
  analyser.reset();
  focusAnalysis();
  render();
  if (announceIt) {
    announce(`Loaded ${record.title}. ${record.white} against ${record.black}. ${record.where}.`);
  }
  if (options.autoplay && loopOn) {
    const my = token;
    playing = true;
    refreshVoice();
    // The loop transition line has already introduced the next game, so skip
    // the title and players or Daniel would repeat those sentences at the start.
    showMove(my, { autoplay: true, withIntro: options.withIntro !== false });
  }
}

function onPlay() {
  unlockAudio();
  if (!game) {
    announce('The games are still loading.');
    return;
  }
  refreshVoice();
  if (playing) {
    announce('Already playing.');
    return;
  }
  if (ply >= moves.length - 1) {
    token += 1;
    const my = token;
    if (finishAction({ loopOn, paused: false }) === 'advance') {
      queueLoopAdvance(my);
      return;
    }
    sayUser(my, resultSentence(game.result));
    return;
  }
  token += 1;
  const my = token;
  playing = true;
  speaker.cancel();
  render();
  showMove(my, { autoplay: true, withIntro: ply < 0 });
}

function onPause() {
  const wasPlaying = playing || Boolean(window.speechSynthesis?.speaking);
  halt();
  announce(wasPlaying ? 'Paused.' : 'Paused.');
}

function onPrevious() {
  unlockAudio();
  if (!game) {
    announce('The games are still loading.');
    return;
  }
  refreshVoice();
  const my = halt();
  if (ply < 0) {
    sayUser(my, 'Already at the start. White to move.');
    return;
  }
  ply -= 1;
  focusAnalysis();
  render();
  commentaryBot?.onMainPositionChange({ prevFen: fens[ply + 2] || currentPositionFen(), nextFen: currentPositionFen(), moveObj: moves[ply + 1] || null, direction: 'backward' });
  if (ply < 0) {
    sayUser(my, 'At the start. White to move.');
    return;
  }
  speakStep(my, `Previous. ${describeMove(moves[ply])}`);
}

function onNext() {
  unlockAudio();
  if (!game) {
    announce('The games are still loading.');
    return;
  }
  refreshVoice();
  const my = halt();
  if (ply >= moves.length - 1) {
    sayUser(my, resultSentence(game.result));
    return;
  }
  showMove(my, { autoplay: false, withIntro: false });
}

function onRestart() {
  unlockAudio();
  if (!game) {
    announce('The games are still loading.');
    return;
  }
  refreshVoice();
  const my = halt();
  ply = -1;
  focusAnalysis();
  render();
  sayUser(my, 'Restarted. At the start. White to move.');
}

function onVoiceToggle() {
  voiceOn = !voiceOn;
  voiceSwitch.setAttribute('aria-checked', voiceOn ? 'true' : 'false');
  updateScenicNote();
  if (!voiceOn) speaker.cancel();
}

function onScenicToggle() {
  scenicOn = !scenicOn;
  scenicSwitch.setAttribute('aria-checked', scenicOn ? 'true' : 'false');
  writeScenicEnabled(localStorage, scenicOn);
}

function onLoopToggle() {
  loopOn = !loopOn;
  loopSwitch.setAttribute('aria-checked', loopOn ? 'true' : 'false');
  writeLoopEnabled(localStorage, loopOn);
  if (!loopOn) clearLoopTimer();
}

function updateScenicNote() {
  scenicNote.textContent = voiceOn
    ? 'Heard with Daniel, one remark at a time.'
    : 'Applies when Daniel is on.';
}

function showMove(my, { autoplay, withIntro }) {
  if (!tempoOn) audio?.stopTicks();
  let lead = pendingLead;
  pendingLead = '';
  if (autoplay && !skipWeaveOnce) lead = lead || maybeWeave();
  skipWeaveOnce = false;
  if (lead) announce(lead);
  if (ply + 1 >= moves.length) {
    finishOrLeave(my);
    return;
  }
  ply += 1;
  moveStartedAt = performance.now();
  holdAhead = true;
  const intro = withIntro ? [game.title, `${game.white} against ${game.black}`, game.where] : [];
  const leading = lead ? [...intro, lead] : intro;
  const { text, moveText, commentary, early } = speechFor(ply, leading);
  startMoveSounds(moves[ply]);
  extras?.onMoveStarted();
  focusAnalysis();
  render();
  commentaryBot?.onMainPositionChange({ prevFen: fens[ply] || null, nextFen: currentPositionFen(), moveObj: moves[ply] || null, direction: 'forward' });
  if (commentary && (gatesOn || equipmentOn)) {
    utter(moveText, my, () => speakCommentary(my, commentary, () => followUp(my, autoplay, text, early.length > 0)));
    return;
  }
  utter(text, my, () => followUp(my, autoplay, text, early.length > 0));
}

// Hand over from the move to the commentator: the gameplay-to-commentary gate,
// then (if on) the equipment switch-on, the line, and the equipment switch-off.
async function speakCommentary(my, text, then) {
  const player = ensureAudio();
  if (gatesOn) await playGateById('gameplay-to-commentary', my);
  if (my !== token) return;
  if (equipmentOn && player) {
    loadSamples(['equipment-on', 'equipment-off']);
    await player.playSample('equipment-on', { gain: 0.5, fadeOut: 0.05 });
  }
  if (my !== token) return;
  utter(text, my, async () => {
    if (equipmentOn && player) await player.playSample('equipment-off', { gain: 0.45, fadeOut: 0.05 });
    if (my === token && then) then();
  });
}

function playGateById(id, my) {
  const gate = gateById(gates, id);
  if (!gate || !gate.enabled) return Promise.resolve();
  return playGate(gate, {}, my);
}

function playGate(gate, options = {}, my = token) {
  window.__pcGateLog.push(gate.id);
  const player = ensureAudio();
  const lead = Math.max(0, gate.leadInMs || 0);
  return new Promise((resolve) => {
    window.setTimeout(() => {
      if (my === token && player && gate.sound) player.playGate(gate, options);
      window.setTimeout(resolve, Math.max(0, gateDurationMs(gate, tension, pauseScale()) - lead));
    }, lead);
  });
}

function followUp(my, autoplay, spokenText, hadEvaluation) {
  if (my !== token) return;
  const proceed = (latestText) => {
    if (!autoplay || my !== token || !playing) {
      holdAhead = false;
      audio?.stopTicks();
      focusAnalysis();
      playMoveNudgeWhenClear(my);
      // Stepping by hand: Daniel's aside, if any, follows once the move is fully spoken.
      speakDanielAsideWhenIdle(ply, my);
      return;
    }
    settleAndContinue(my, latestText || spokenText);
  };

  const beforeReady = analyser.ready(fens[ply]);
  const afterReady = analyser.ready(fens[ply + 1]) || isTerminalFen(fens[ply + 1]);
  if (hadEvaluation || (beforeReady && afterReady)) {
    proceed(spokenText);
    return;
  }
  waitForLines(ply, my).then((late) => {
    if (my !== token) return;
    if (!late) {
      proceed(spokenText);
      return;
    }
    if (gatesOn || equipmentOn) speakCommentary(my, late, () => proceed(late));
    else utter(late, my, () => proceed(late));
  });
}

function speakStep(my, text) {
  const early = linesFor(ply);
  const phrase = scenicOn && voiceOn && speechPacksOn ? scenicRemark(ply) : '';
  const spoken = withScenicNarration([text, ...early, hoardRemark(ply)], phrase);
  utter(spoken, my, () => {
    if (my !== token || early.length) return;
    waitForLines(ply, my).then((late) => {
      if (my !== token || !late) return;
      utter(late, my);
    });
  });
}

function sayUser(my, text) {
  if (voiceOn) utter(text, my);
  else announce(text);
}

function utter(text, my, then) {
  if (!text) {
    if (then) then();
    return;
  }
  if (!voiceOn) {
    announce(text);
    if (then) window.setTimeout(() => { if (my === token) then(); }, 0);
    return;
  }
  setSpeechFlag(true);
  speaker.speak(text, rate(), danielVolume()).then(() => {
    setSpeechFlag(false);
    if (my === token && then) then();
  });
}

function setSpeechFlag(on) {
  speechActive = on;
  audio?.setSpeechDuck(on);
  if (!on && pendingToll) {
    const play = pendingToll;
    pendingToll = null;
    play();
  }
}

function waitForLines(plyIndex, my) {
  const before = fens[plyIndex];
  const after = fens[plyIndex + 1];
  const limit = analyser.failed ? 0 : engineReady ? searchWaitMs() : 1200;
  const started = performance.now();
  return new Promise((resolve) => {
    const tick = () => {
      if (my !== token) {
        resolve('');
        return;
      }
      const ready = analyser.ready(before) && (analyser.ready(after) || isTerminalFen(after));
      if (ready || analyser.failed || performance.now() - started >= limit) {
        resolve(linesFor(plyIndex).join(' '));
        return;
      }
      window.setTimeout(tick, 40);
    };
    tick();
  });
}

function speechFor(plyIndex, leading) {
  const early = linesFor(plyIndex);
  const focus = focusFor(plyIndex);
  if (focus) {
    // Following one piece: its moves in full with extra lines, the others briefly.
    const lines = focusLines(focus);
    if (focus.captured) focusSay(lines[0]);
    const full = focus.involved;
    const moveText = full ? describeMove(moves[plyIndex], { omitSquare: drumsOn && drumsOnly }) : briefMove(moves[plyIndex]);
    const commentary = joinSpeech([...(full ? lines : []), ...early, full ? hoardRemark(plyIndex) : '']);
    const spokenMove = joinSpeech([...leading, moveText]);
    return { text: joinSpeech([spokenMove, commentary]), moveText: spokenMove, commentary, early };
  }
  const moveText = describeMove(moves[plyIndex], { omitSquare: drumsOn && drumsOnly });
  const hoard = hoardRemark(plyIndex);
  const parts = [...leading, moveText, ...early, hoard];
  const phrase = scenicOn && voiceOn && speechPacksOn ? scenicRemark(plyIndex) : '';
  return {
    text: withScenicNarration(parts, phrase),
    moveText: joinSpeech([...leading, moveText]),
    commentary: joinSpeech([phrase, ...early, hoard]),
    early,
  };
}

// Daniel's word hoard: at most one remark, not within a few plies of the last one.
// A hanging-piece remark is checked with Stockfish first: if the side that left the
// piece is not worse off, it is treated as a deliberate, sound sacrifice and dropped.
function hoardRemark(plyIndex) {
  if (!hoardOn || !voiceOn || !speechPacksOn || plyIndex - lastHoardPly < HOARD_COOLDOWN_PLIES) return '';
  const style = hoardStyle.value || 'mixed';
  const mode = style === 'mixed' ? (plyIndex % 2 ? 'funny' : 'serious') : style;
  const remark = wordHoardRemark(moves, plyIndex, {
    wittyMode: true,
    mode,
    checkHit: (hit) => {
      if (hit.themeId !== 'hanging-piece') return 'keep';
      const after = analyser.get(fens[plyIndex + 1]);
      return hangingVerdict({ evaluation: after?.evaluation || null, mover: moves[plyIndex].color });
    },
  });
  if (remark) lastHoardPly = plyIndex;
  return remark;
}

// Daniel's mood attributes: witty asides after the move and all commentary.
const asideFrequencyInput = document.querySelector('#aside-frequency');
const asideFrequencyReadout = document.querySelector('#aside-frequency-readout');
const asideNow = document.querySelector('#aside-now');
const asideDirector = createAsideDirector();

function asideFrequency() {
  return clampAsideFrequency(asideFrequencyInput?.value ?? ASIDE_DEFAULTS.frequency);
}

function updateAsideReadout() {
  if (!asideFrequencyInput) return;
  const text = asideFrequencySpeech(asideFrequencyInput.value);
  asideFrequencyInput.setAttribute('aria-valuetext', text);
  if (asideFrequencyReadout) asideFrequencyReadout.textContent = text.split(', ').slice(1).join(', ');
}

restoreNumber(asideFrequencyInput, null, 'pc-aside-frequency', ASIDE_DEFAULTS.frequency, '');
updateAsideReadout();
asideFrequencyInput?.addEventListener('input', () => {
  updateAsideReadout();
  storeValue('pc-aside-frequency', asideFrequencyInput.value);
});

// During autoplay this runs in the pause before the next move, after the move,
// the commentary and any serious quote. It waits until the sound tail is done.
async function maybeSpeakDanielAside(plyIndex, my) {
  if (plyIndex < 0) return;
  const evalAt = (fen) => analyser.get(fen)?.evaluation || null;
  asideDirector.observe({ moves, ply: plyIndex, evalAt });
  if (asideFrequency() === 0) return;
  if (wisdomLoop?.running?.() || speechActive) return;
  const aside = asideDirector.consider({
    moves,
    ply: plyIndex,
    evalAt: (fen) => analyser.get(fen)?.evaluation || null,
    frequency: asideFrequency(),
  });
  if (!aside || my !== token) return;
  showAside(aside);
  await delay(300, my);
  if (my !== token || !playing) return;
  if (voiceOn) {
    setSpeechFlag(true);
    await speaker.speak(aside.text, rate(), danielVolume());
    setSpeechFlag(false);
  } else {
    announce(aside.text);
  }
  await delay(400, my);
}

// Stepping by hand with Next move: there is no pause to slot into, so the aside is
// spoken only once Daniel has finished, and it is dropped if anything else starts.
function speakDanielAsideWhenIdle(plyIndex, my) {
  if (asideFrequency() === 0 || plyIndex < 0) return;
  asideDirector.observe({ moves, ply: plyIndex, evalAt: (fen) => analyser.get(fen)?.evaluation || null });
  window.setTimeout(() => {
    if (my !== token || playing || speechActive || wisdomLoop?.running?.()) return;
    const aside = asideDirector.consider({
      moves,
      ply: plyIndex,
      evalAt: (fen) => analyser.get(fen)?.evaluation || null,
      frequency: asideFrequency(),
    });
    if (!aside) return;
    showAside(aside);
    if (voiceOn) speaker.speak(aside.text, rate(), danielVolume());
    else announce(aside.text);
  }, 700);
}

function showAside(aside) {
  if (asideNow) asideNow.textContent = `Last aside (${MOOD_NAMES[aside.mood]}): ${aside.text}`;
}

function scenicRemark(plyIndex) {
  if (!game) return '';
  const chosen = scenicChoice({ gameId: game.id, moves, ply: plyIndex });
  return chosen ? chosen.text : '';
}

function linesFor(plyIndex) {
  const move = moves[plyIndex];
  if (!move) return [];
  const before = analyser.get(fens[plyIndex]);
  const after = analyser.get(fens[plyIndex + 1]);
  if (!after || after.terminal || !after.evaluation) return [];
  return evaluationLines({
    before: before?.evaluation || null,
    after: after.evaluation,
    mover: move.color,
    playedUci: move.lan || `${move.from}${move.to}${move.promotion || ''}`,
    bestUci: before?.bestMove || null,
    bestMoveText: before?.bestMove ? describeUci(fens[plyIndex], before.bestMove) : null,
    sayNumber,
  });
}

function focusAnalysis() {
  if (!fens.length) return;
  const count = analysisCount(holdAhead, LOOKAHEAD);
  analyser.prime(fens, ply < 0 ? 0 : ply, count);
}

function halt() {
  playing = false;
  token += 1;
  clearLoopTimer();
  clearTimeout(waitTimer);
  waitTimer = 0;
  holdAhead = false;
  soundTail = Promise.resolve();
  extras?.onHalt();
  audio?.stopAll();
  wisdomLoop?.stop();
  speaker.cancel();
  render();
  return token;
}

function render() {
  extras?.onRender();
  commentaryBot?.onRender();
  const total = gameLength();
  if (!game) {
    moveCount.textContent = 'No game yet.';
    currentMove.textContent = 'Choose a game, then tap Play.';
  } else if (ply < 0) {
    moveCount.textContent = playing ? 'Playing. At the start.' : 'At the start. White to move.';
    currentMove.textContent = 'No move yet.';
  } else {
    const number = moveNumber(moves[ply]);
    const prefix = playing ? 'Playing. ' : '';
    const end = ply >= moves.length - 1 ? 'End. ' : '';
    moveCount.textContent = `${prefix}${end}Move ${number} of ${total}.`;
    currentMove.textContent = describeMove(moves[ply]);
  }
  renderEngine();
}

function renderEngine() {
  engineNote.removeAttribute('data-white-cp');
  engineNote.removeAttribute('data-mate');
  engineNote.removeAttribute('data-mate-for');
  engineNote.removeAttribute('data-best-move');
  engineNote.removeAttribute('data-depth');
  if (engineError) {
    engineNote.dataset.evalState = 'error';
    engineNote.textContent = engineError;
    return;
  }
  const index = ply < 0 ? 0 : ply + 1;
  const fen = fens[index];
  if (!fen) {
    engineNote.dataset.evalState = 'pending';
    engineNote.textContent = 'Waiting for Stockfish.';
    return;
  }
  const record = analyser.get(fen);
  if (!record) {
    engineNote.dataset.evalState = 'pending';
    engineNote.textContent = 'Waiting for Stockfish.';
    return;
  }
  if (record.terminal) {
    engineNote.dataset.evalState = 'terminal';
    engineNote.textContent = 'This position is the end of the game.';
    return;
  }
  engineNote.dataset.evalState = 'ready';
  if (record.bestMove) engineNote.dataset.bestMove = record.bestMove;
  if (record.depth) engineNote.dataset.depth = String(record.depth);
  if (!record.evaluation) {
    engineNote.textContent = 'Stockfish did not return an evaluation for this position.';
    return;
  }
  if (record.evaluation.type === 'cp') engineNote.dataset.whiteCp = String(record.evaluation.whiteCp);
  if (record.evaluation.type === 'mate') {
    engineNote.dataset.mate = String(record.evaluation.moves);
    engineNote.dataset.mateFor = record.evaluation.winner;
  }
  const bits = [assessmentSentence(record.evaluation)];
  if (ply >= 0) {
    bits.push(...linesFor(ply).filter((line) => line.startsWith('Stockfish preferred')));
  }
  if (sayNumber && record.evaluation.type === 'cp') bits.push(numberSentence(record.evaluation.whiteCp));
  engineNote.textContent = bits.filter(Boolean).join(' ');
}

function refreshVoice({ announceIfNew = false } = {}) {
  if (!window.speechSynthesis) {
    voiceLine.textContent = 'Voice: speech is not available in this browser.';
    return;
  }
  const choice = chooseVoice(window.speechSynthesis.getVoices());
  speaker.setVoice(choice.voice);
  voiceLine.textContent = choice.note;
  if (announceIfNew && !voiceAnnounced && choice.voice && !playing) {
    voiceAnnounced = true;
    announce(choice.note);
  }
}

function announce(text) {
  status.textContent = '';
  window.requestAnimationFrame(() => {
    status.textContent = text;
  });
}

function pauseAfter(text) {
  const gap = Math.round(Number(gapInput.value) * 1000);
  if (voiceOn) return gap;
  return Math.max(gap, Math.min(12000, 700 + String(text || '').length * 55));
}

function rate() {
  return Number(rateInput.value) || 1;
}

function danielVolume() {
  const value = Number(volumeInput.value);
  return Number.isFinite(value) ? value : 1;
}

function resultSentence(result) {
  if (result === '1-0') return 'That is the end of the game. White wins.';
  if (result === '0-1') return 'That is the end of the game. Black wins.';
  if (result === '1/2-1/2') return 'That is the end of the game. It is a draw.';
  return 'That is the end of the game.';
}

function gameLength() {
  if (!moves.length) return 0;
  return moveNumber(moves.at(-1));
}

function moveNumber(move) {
  return Number(String(move.before).trim().split(/\s+/).pop());
}

function isTerminalFen(fen) {
  if (!fen) return false;
  try {
    return new Chess(fen).isGameOver();
  } catch {
    return false;
  }
}

function settleAndContinue(my, spokenText) {
  Promise.resolve(soundTail).then(async () => {
    if (my !== token || !playing) return false;
    await playMoveNudgeWhenClear(my);
    if (my !== token || !playing) return false;
    const move = moves[ply];
    if (wisdomQuiet && speechPacksOn && wisdomLoop && ply - lastWisdomPly >= WISDOM_EVERY_PLIES) {
      const record = analyser.get(currentPositionFen());
      const whiteCp = record?.evaluation?.type === 'cp' ? record.evaluation.whiteCp : null;
      if (isQuietPosition({ moves, ply, whiteCp })) {
        lastWisdomPly = ply;
        await wisdomLoop.interlude();
        if (my !== token || !playing) return false;
      }
    }
    await maybeReadSeriousQuote(ply, my);
    if (my !== token || !playing) return false;
    await maybeSpeakDanielAside(ply, my);
    if (my !== token || !playing) return false;
    let pauseMs = pauseAfter(spokenText);
    let gateMs = 0;
    const event = move ? moveGapEvent(move, ply, {
      evaluation: analyser.get(fens[ply + 1])?.evaluation || null,
      previousEvaluation: analyser.get(fens[ply])?.evaluation || null,
      thresholds: tension?.thresholds,
    }) : null;
    const choice = gatesOn && event ? chooseGate(gates, event) : null;
    if (choice && !choice.pause) {
      // An exception gate: no pause and no sound. The speed limit still holds.
      window.__pcGateLog.push(choice.gate.id);
      pauseMs = 0;
    } else if (choice) {
      const { facts } = event;
      gateMs = gateDurationMs(choice.gate, tension, pauseScale());
      playGate(choice.gate, { rankDirection: Math.sign(facts.rankDelta), fileDirection: Math.sign(facts.fileDelta) }, my);
    }
    considerGreatClock(ply);
    maybeStartTicks();
    const gap = remainingGapMs({
      startedAt: moveStartedAt,
      now: performance.now(),
      speechDone: true,
      drumsDone: true,
      speedLimitMs: speedLimitMs(),
      pauseMs,
    });
    return delay(Math.max(gap || 0, gateMs), my);
  }).then((ok) => {
    if (!ok || my !== token || !playing) return;
    audio?.stopTicks();
    if (ply >= moves.length - 1 || isTerminalFen(currentPositionFen())) {
      finishOrLeave(my);
      return;
    }
    holdAhead = false;
    if (lineKind === 'engine') playEngineMove(my);
    else showMove(my, { autoplay: true, withIntro: false });
  }).catch(() => {});
}

function delay(ms, my) {
  return new Promise((resolve) => {
    clearTimeout(waitTimer);
    waitTimer = window.setTimeout(() => {
      waitTimer = 0;
      resolve(my === token);
    }, ms);
  });
}

function clearLoopTimer() {
  clearTimeout(loopTimer);
  loopTimer = 0;
}

function finishOrLeave(my) {
  const over = isTerminalFen(currentPositionFen());
  const scriptOver = ply >= moves.length - 1;
  if (over || (scriptOver && lineKind === 'pgn')) {
    playing = false;
    holdAhead = false;
    render();
    if (finishAction({ loopOn, paused: false }) === 'advance') queueLoopAdvance(my);
    else utter(resultSentence(game.result), my);
    return;
  }
  if (scriptOver && lineKind === 'weave') {
    lineKind = 'engine';
    wovenId = null;
    playing = true;
    announce(LEAVING_LINE);
    const go = () => {
      if (my === token) playEngineMove(my);
    };
    if (voiceOn) utter(LEAVING_LINE, my, go);
    else go();
    return;
  }
  if (lineKind === 'engine') {
    playing = true;
    playEngineMove(my);
  }
}

function queueLoopAdvance(my) {
  clearLoopTimer();
  const wait = Math.max(LOOP_PAUSE_MS, speedLimitMs());
  loopTimer = window.setTimeout(() => {
    loopTimer = 0;
    if (my !== token || !loopOn) return;
    beginNextGame();
  }, wait);
}

function beginNextGame() {
  if (!loopOn || !collectionId) return;
  const next = games[nextCollectionIndex(games.map((item) => item.id), collectionId)];
  if (!next) return;
  const line = transitionLine({ scenic: scenicOn && speechPacksOn, next, seed: loopSeed(collectionId) });
  announce(line);
  const my = token;
  const go = () => {
    if (my !== token || !loopOn) return;
    loadGame(next.id, false, { autoplay: true, withIntro: false });
  };
  if (voiceOn) speaker.speak(line, rate(), danielVolume()).then(go);
  else go();
}

function maybeWeave() {
  if (!masterIndex || !game) return '';
  const choice = chooseWeave({
    index: masterIndex,
    fen: currentPositionFen(),
    plyPlayed: pliesPlayed(),
    entryPly: numberSetting(weavePlyInput, 8),
    minContinuation: numberSetting(weaveMinInput, 6),
    activeGameId: activeWeaveId(),
  });
  if (!choice) return '';
  const grafted = graftMoves(currentPositionFen(), choice.sans);
  if (grafted.length < numberSetting(weaveMinInput, 6)) return '';
  const playedMoves = ply < 0 ? [] : moves.slice(0, ply + 1);
  moves = playedMoves.concat(grafted);
  fens = moves.length ? [moves[0].before, ...moves.map((move) => move.after)] : fens;
  lineKind = 'weave';
  wovenId = choice.gameId;
  return steppingLine(choice);
}

async function playEngineMove(my) {
  if (my !== token) return;
  if (enginePlies >= 80) {
    lineKind = 'pgn';
    finishOrLeave(my);
    return;
  }
  const lead = maybeWeave();
  if (lead) {
    pendingLead = lead;
    announce(lead);
    skipWeaveOnce = true;
    playing = true;
    showMove(my, { autoplay: true, withIntro: false });
    return;
  }
  holdAhead = true;
  playing = true;
  const fen = currentPositionFen();
  const result = await engine.analyse(fen);
  if (my !== token) return;
  const chess = new Chess(fen);
  const uci = result?.bestMove || '';
  let move = null;
  try {
    move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
  } catch {
    move = null;
  }
  if (!move) {
    playing = false;
    if (finishAction({ loopOn, paused: false }) === 'advance') queueLoopAdvance(my);
    else utter('Stockfish has no move. The game stops here.', my);
    return;
  }
  moves = moves.concat([move]);
  fens = [moves[0].before, ...moves.map((item) => item.after)];
  enginePlies += 1;
  lineKind = 'engine';
  skipWeaveOnce = true;
  showMove(my, { autoplay: true, withIntro: false });
}

function startMoveSounds(move) {
  const player = ensureAudio();
  const my = token;
  soundTail = (async () => {
    if (!move) return;
    try {
    const tempo = militaryTempo({
      swing: Boolean(linesFor(ply).some((line) => line.startsWith('Big swing'))),
      hanging: sideHanging(move.color === 'w' ? 'b' : 'w'),
    });
    if (player && militaryOn) {
      const gameOver = Boolean(move.after) && isTerminalFen(move.after) || (lineKind === 'pgn' && ply >= moves.length - 1);
      await player.playMilitary(patternForMove(move, { gameOver }), tempo.tempo, tempo.gain);
      if (token !== my) return;
    }
    const schedule = marchSchedule(move, Number(travelPaceInput.value));
    if (player && drumsOn && schedule.legs.length) {
      extras?.moveSoundsStarted(schedule.totalSeconds);
      try {
        await player.playSchedule(schedule, {
          fileGap: Number(fileGapInput.value) || 0.5,
          piano: pianoOn,
          ring: ringOn,
          gain: focusDrumGain(ply),
          rankDirectionFor(leg) {
            return tinkleOn ? Math.sign(Number(leg.to[1]) - Number(leg.from[1])) : 0;
          },
          ...(extras?.marchOptions() || {}),
        });
      } finally {
        extras?.moveSoundsEnded();
      }
      if (token !== my) return;
    } else if (schedule.totalSeconds) {
      await waitIfCurrent(schedule.totalSeconds * 1000, my);
      if (token !== my) return;
    }
    if (player && lostAuto && linesFor(ply).some((line) => line.startsWith('Big swing')) && allowAutoLostDrum({ enabled: true, ply, lastPly: lastLostPly })) {
      lastLostPly = ply;
      await player.playLost(move.to);
    }
    } catch {
      // A missing audio device should not stop the moves.
    }
  })();
}

function waitIfCurrent(ms, my) {
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(token === my), Math.max(0, ms));
  });
}

function maybeStartTicks() {
  if (!tempoOn || !moves[ply] || extras?.clockModeOn()) return;
  const player = ensureAudio();
  if (!player) return;
  const side = moves[ply].color === 'w' ? 'b' : 'w';
  const voice = clockVoice(side);
  const record = analyser.get(currentPositionFen());
  const evalCp = record?.evaluation?.type === 'cp' ? record.evaluation.whiteCp : 0;
  const against = side === 'w' ? evalCp < -40 : evalCp > 40;
  const ahead = side === 'w' ? evalCp > 150 : evalCp < -150;
  const recent = [];
  for (let index = ply; index >= 0 && ply - index < 6; index -= 1) {
    if (moves[index].color === side) recent.push(moves[index]);
  }
  const intervalMs = tickIntervalMs(Number(tickSpeedInput.value), {
    hanging: sideHanging(side),
    evalAgainst: against,
    quiet: !moves[ply].isCapture() && !moves[ply].san.includes('+'),
    ahead,
    urge: needsAttackCadence({
      recentMoves: recent,
      engineAttacks: engineHasAttack(currentPositionFen(), record, side),
    }),
  });
  // Thinking clocks: fade in over three seconds and lean towards the file of the
  // square the last move landed on, where the attention is.
  const file = moves[ply].to.charCodeAt(0) - 97;
  const pan = voice.pan * 0.5 + ((file - 3.5) / 3.5) * 0.4;
  player.setTickVolume(Number(tickVolumeInput.value));
  player.startTicks({
    intervalMs,
    frequency: voice.frequency,
    pan,
    fadeInMs: player.ticking() ? 0 : 3000,
    wood: true,
    volume: Number(tickVolumeInput.value),
  });
}

function engineHasAttack(fen, record, side) {
  if (record?.evaluation?.type === 'mate' && record.evaluation.winner === side) return true;
  const uci = record?.bestMove || '';
  if (uci.length < 4) return false;
  try {
    const move = new Chess(fen).move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] || undefined,
    });
    return Boolean(move && (move.captured || move.san.includes('+') || move.san.includes('#')));
  } catch {
    return false;
  }
}

function sideHanging(color) {
  try {
    const chess = new Chess(currentPositionFen());
    const enemy = color === 'w' ? 'b' : 'w';
    for (const square of allSquares()) {
      const piece = chess.get(square);
      if (!piece || piece.color !== color) continue;
      if (chess.attackers(square, enemy).length > chess.attackers(square, color).length) return true;
    }
  } catch {
    return false;
  }
  return false;
}

function currentPositionFen() {
  if (ply < 0) return fens[0] || new Chess().fen();
  return fens[ply + 1] || moves[ply]?.after || new Chess().fen();
}

function pliesPlayed() {
  return Math.max(0, ply + 1);
}

function activeWeaveId() {
  if (lineKind === 'engine') return null;
  if (lineKind === 'weave') return wovenId;
  return collectionId;
}

function speedLimitMs() {
  return Math.round(Number(speedInput.value) * 1000);
}

function numberSetting(input, fallback) {
  const value = Number(input.value);
  return Number.isFinite(value) ? value : fallback;
}

function unlockAudio() {
  const player = ensureAudio();
  player?.resume();
}

function ensureAudio() {
  if (audio) return audio;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return null;
  try {
    audio = createPlayer(new Context(), { volume: Number(soundVolumeInput.value) || 1 });
    audio.setDrumSettings(currentDrumSettings());
    audio.setTickVolume(Number(tickVolumeInput.value));
    engine.setDepth(Number(engineDepthInput.value));
  } catch {
    audio = null;
  }
  return audio;
}

function onWhere() {
  unlockAudio();
  const my = halt();
  if (ply < 0) {
    sayUser(my, 'No move yet. White to move.');
    return;
  }
  const square = moves[ply].to;
  ensureAudio()?.playLost(square);
  sayUser(my, `The last square was ${square}.`);
}

function onDrumPractice() {
  unlockAudio();
  ensureAudio()?.playSquare(practiceSquare.value || 'e4', {
    fileGap: Number(fileGapInput.value) || 0.5,
    piano: pianoOn,
    ring: ringOn,
  });
}

function onMilitaryPractice() {
  unlockAudio();
  const kind = practicePattern.value || 'paradiddle';
  const names = {
    paradiddle: 'Quiet developing move.',
    flam: 'Aggressive advance.',
    roll: 'Capture.',
    press: 'Check.',
    march: 'Castling.',
    ruff: 'Promotion.',
    cadence: 'Checkmate, or the end of the game.',
  };
  ensureAudio()?.playMilitary(kind, 1, 1);
  const my = token;
  sayUser(my, names[kind] || 'Military drums.');
}

function setSwitch(button, apply, key) {
  const next = button.getAttribute('aria-checked') !== 'true';
  button.setAttribute('aria-checked', next ? 'true' : 'false');
  apply(next);
  storeValue(key, next ? 'on' : 'off');
  rememberMine();
  unlockAudio();
}

function readFlagDefault(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    if (stored === 'on') return true;
    if (stored === 'off') return false;
    return fallback;
  } catch {
    return fallback;
  }
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem() {} };
  }
}

function restoreChoice(select, key, fallback) {
  let stored = null;
  try { stored = localStorage.getItem(key); } catch { stored = null; }
  const value = stored && [...select.options].some((option) => option.value === stored) ? stored : fallback;
  select.value = value;
}

function showNumber(input, readout, unit, digits = 1) {
  const value = Number(input.value);
  if (unit === 'percent') {
    const percent = `${Math.round(value * 100)} percent`;
    if (readout) readout.textContent = `${Math.round(value * 100)}%`;
    input.setAttribute('aria-valuetext', percent);
    return;
  }
  if (readout) readout.textContent = value.toFixed(digits);
  input.setAttribute('aria-valuetext', `${value.toFixed(digits)} ${unit}`);
}

function loadSamples(names) {
  const player = ensureAudio();
  if (!player) return;
  for (const name of names) player.loadSample(name, SAMPLE_URLS[name]);
}

async function loadGates() {
  try {
    ({ gates, tension } = await loadPauseGates());
  } catch {
    gates = [];
    tension = null;
  }
  gatePractice.textContent = '';
  for (const gate of gates) {
    const option = document.createElement('option');
    option.value = gate.id;
    option.textContent = gate.kind === 'exception' ? `${gate.name} (no sound)` : gate.name;
    gatePractice.append(option);
  }
  buildWisdomLoop();
}

async function loadWisdom() {
  try {
    const response = await fetch(WISDOM_URL);
    if (!response.ok) throw new Error('no book');
    const book = await response.json();
    wisdomSegments = book.segments || [];
  } catch {
    wisdomSegments = [];
    wisdomNow.textContent = 'The wisdom book could not be loaded.';
  }
  buildWisdomLoop();
}

function buildWisdomLoop() {
  wisdomLoop?.stop();
  const mood = wisdomMood.value || 'all';
  const chosen = filterByMood(wisdomSegments, MOODS.includes(mood) ? mood : 'all');
  wisdomLoop = createWisdomLoop({
    segments: chosen,
    gate: gateById(gates, 'wisdom-between-quotes')?.enabled ? gateById(gates, 'wisdom-between-quotes') : null,
    speak: (text) => {
      if (voiceOn) {
        setSpeechFlag(true);
        return speaker.speak(text, rate(), danielVolume()).finally(() => setSpeechFlag(false));
      }
      announce(text);
      return sleep(Math.min(20000, 1500 + text.length * 55));
    },
    wait: sleep,
    playGate: (gate) => {
      window.__pcGateLog.push(gate.id);
      ensureAudio()?.playGate(gate);
    },
    onSegment: (segment) => {
      wisdomNow.textContent = `Reading: ${segment.title}. Mood: ${segment.mood}.`;
    },
  });
}

function sleep(ms) {
  return new Promise((resolve) => { window.setTimeout(resolve, Math.max(0, ms)); });
}

function onPlayWisdom() {
  unlockAudio();
  refreshVoice();
  halt();
  if (!wisdomLoop || !wisdomSegments.length) {
    announce('The wisdom book is still loading.');
    return;
  }
  const mood = wisdomMood.value === 'all' ? 'all moods' : `${wisdomMood.value} mood`;
  announce(`Wisdom is playing, ${mood}. Tap Stop wisdom to stop.`);
  wisdomLoop.start();
}

function onStopWisdom() {
  wisdomLoop?.stop();
  speaker.cancel();
  wisdomNow.textContent = 'Wisdom stopped.';
  announce('Wisdom stopped.');
}

function onPlayGate() {
  unlockAudio();
  const gate = gateById(gates, gatePractice.value);
  if (!gate) return;
  if (gate.kind === 'exception') {
    announce(`${gate.name}. This gate has no sound: it removes the pause.`);
    return;
  }
  window.__pcGateLog.push(gate.id);
  ensureAudio()?.playGate(gate, { rankDirection: 1, fileDirection: 1 });
  const seconds = (gateDurationMs(gate, tension, pauseScale()) / 1000).toFixed(1);
  announce(`${gate.name}. Pause ${seconds} seconds. ${gate.description}`);
}

function hintSay(text) {
  hintStatus.textContent = '';
  window.requestAnimationFrame(() => { hintStatus.textContent = text; });
}

function onHint() {
  unlockAudio();
  if (!game) {
    hintSay('The games are still loading.');
    return;
  }
  const my = halt();
  const fen = currentPositionFen();
  const record = analyser.get(fen);
  if (!record && !analyser.failed) analyser.prime([fen], 0, 1);
  const target = chooseHintTarget(fen, record?.bestMove || null);
  const step = hintLadder.next(fen);
  const text = hintText(step, target, Math.max(0, ply));
  hintSay(text);
  if (!target || step.name === 'done') return;
  if (step.name === 'sound') {
    ensureAudio()?.playHint(target.square, target.kind);
    return;
  }
  if (voiceOn) utter(text.replace(/^Hint \d of 4\. /, ''), my);
}

function onTellMove() {
  unlockAudio();
  if (!game) {
    hintSay('The games are still loading.');
    return;
  }
  const my = halt();
  const fen = currentPositionFen();
  const record = analyser.get(fen);
  if (!record?.bestMove) {
    if (!analyser.failed) analyser.prime([fen], 0, 1);
    hintSay('Stockfish has not finished looking at this position. Try again in a moment.');
    return;
  }
  const words = describeUci(fen, record.bestMove);
  const text = `The move, as you asked: Stockfish's choice here is ${words}. In a master game, this may give away the next move.`;
  hintSay(text);
  if (voiceOn) utter(text, my);
}

// ---------------------------------------------------------------------------
// Piece focus
// ---------------------------------------------------------------------------

function currentTrack() {
  if (!focusSquare || !moves.length) return null;
  if (focusCache.moves !== moves || focusCache.square !== focusSquare) {
    focusCache = { moves, square: focusSquare, track: trackPiece(moves, focusSquare, fens[0]) };
  }
  return focusCache.track;
}

function focusFor(plyIndex) {
  const track = currentTrack();
  if (!track?.start) return null;
  const before = stateAt(track, plyIndex - 1);
  if (!before?.alive) return { involved: false, captured: false, gone: true };
  return focusFacts({
    moves,
    ply: plyIndex,
    track,
    analysis: { before: analyser.get(fens[plyIndex]), after: analyser.get(fens[plyIndex + 1]) },
  });
}

function focusDrumGain(plyIndex) {
  if (!focusSquare) return 1;
  const facts = focusFor(plyIndex);
  return facts?.involved ? 1.4 : 0.6;
}

function fillFocusChoices() {
  const stored = focusSquare || readText('pc-focus-square');
  focusSelect.length = 1;
  const choices = fens[0] ? pieceChoices(fens[0]) : [];
  for (const choice of choices) {
    const option = document.createElement('option');
    option.value = choice.square;
    option.textContent = choice.label;
    focusSelect.append(option);
  }
  focusSquare = choices.some((choice) => choice.square === stored) ? stored : '';
  focusSelect.value = focusSquare;
  focusCache = { moves: null, square: '', track: null };
}

function onFocusChange() {
  focusSquare = focusSelect.value;
  storeValue('pc-focus-square', focusSquare);
  focusCache = { moves: null, square: '', track: null };
  if (!focusSquare) {
    focusSay('No piece is being followed. Normal reading.');
    return;
  }
  const label = focusSelect.options[focusSelect.selectedIndex]?.textContent || focusSquare;
  focusSay(`Following ${label}.`);
  playReachNudgeWhenClear(myToken(), 'select');
}

function myToken() {
  return token;
}

function onFocusWhere() {
  const track = currentTrack();
  if (!track?.start) {
    focusSay('No piece is being followed. Choose one first.');
    return;
  }
  const state = stateAt(track, ply);
  const text = state.alive
    ? `Your piece, ${pieceName(state)}, is on ${state.square}.`
    : `Your piece, ${pieceName(state)}, has been captured.`;
  focusSay(text);
  const my = voiceOn ? halt() : token;
  const after = async () => {
    if (state.alive) {
      const player = ensureAudio();
      if (player) await player.playSquare(state.square, { fileGap: Number(fileGapInput.value) || 0.5, piano: pianoOn, ring: ringOn, gain: 1.4 });
      await playReachNudgeWhenClear(my, 'where');
    }
  };
  if (voiceOn) utter(text, my, after);
  else after();
}

function focusSay(text) {
  if (!text) return;
  focusStatus.textContent = '';
  window.requestAnimationFrame(() => { focusStatus.textContent = text; });
}

function readText(key) {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}

// ---------------------------------------------------------------------------
// Games library and offline use
// ---------------------------------------------------------------------------

async function setupLibrary() {
  try {
    library = await openLibrary();
    const count = await library.count();
    libraryStatus.textContent = count ? `${count.toLocaleString('en-GB')} games in your library.` : 'Your library is empty. Import a PGN file to add games.';
    if (count) searchLibrary(false, { quiet: true });
  } catch {
    library = null;
    libraryStatus.textContent = 'This browser cannot store games offline.';
  }
  try { await navigator.storage?.persist?.(); } catch { /* not supported */ }
}

function registerOffline() {
  if (!('serviceWorker' in navigator)) return;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (location.protocol !== 'https:' && !local) return;
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {});
}

async function onPgnFile() {
  const file = pgnFile.files?.[0];
  if (!file) return;
  if (!acceptedFile(file.name)) {
    libraryStatus.textContent = `${file.name} is not a PGN file. Choose a file ending in .pgn or .txt.`;
    return;
  }
  let text = '';
  try {
    text = await file.text();
  } catch {
    libraryStatus.textContent = 'That file could not be read.';
    return;
  }
  await runImport(text, file.name);
  pgnFile.value = '';
}

async function onPgnPaste() {
  const text = pgnText.value.trim();
  if (!text) {
    libraryStatus.textContent = 'Paste some PGN text first.';
    return;
  }
  await runImport(text, 'Pasted text');
}

async function runImport(text, source) {
  if (!library) {
    libraryStatus.textContent = 'This browser cannot store games offline.';
    return;
  }
  if (importing) {
    libraryStatus.textContent = 'An import is already running.';
    return;
  }
  importing = true;
  importProblems.textContent = '';
  libraryStatus.textContent = 'Importing games.';
  let lastNote = Date.now();
  try {
    const result = await importPgnText(text, {
      source,
      onGames: (records) => library.addGames(records),
      onProgress: ({ done, total }) => {
        if (Date.now() - lastNote > 4000) {
          lastNote = Date.now();
          libraryStatus.textContent = `Importing: ${done.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')} games checked.`;
        }
      },
    });
    const count = await library.count();
    const badNote = result.bad.length ? ` ${result.bad.length.toLocaleString('en-GB')} could not be read, listed below.` : '';
    libraryStatus.textContent = `Imported ${result.good.toLocaleString('en-GB')} games.${badNote} ${count.toLocaleString('en-GB')} games in your library.`;
    showProblems(result.bad);
    pgnText.value = '';
    searchLibrary(false, { quiet: true });
  } catch {
    libraryStatus.textContent = 'The import stopped. Games already imported are kept.';
  } finally {
    importing = false;
  }
}

function showProblems(bad) {
  importProblems.textContent = '';
  if (!bad.length) return;
  const heading = document.createElement('h3');
  heading.textContent = 'Games that could not be read';
  const list = document.createElement('ul');
  for (const item of bad.slice(0, 50)) {
    const entry = document.createElement('li');
    const who = [item.white, item.black].filter(Boolean).join(' against ');
    entry.textContent = `Game ${item.index}${who ? `, ${who}` : ''}: ${item.error}`;
    list.append(entry);
  }
  importProblems.append(heading, list);
  if (bad.length > 50) {
    const more = document.createElement('p');
    more.textContent = `And ${bad.length - 50} more.`;
    importProblems.append(more);
  }
}

async function searchLibrary(more, { quiet = false } = {}) {
  if (!library) return;
  libraryOffset = more ? libraryOffset : 0;
  const { games: found, total } = await library.search(librarySearch.value, { field: libraryField.value, offset: libraryOffset, limit: 30 });
  if (!more) libraryResults.textContent = '';
  for (const item of found) {
    const entry = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const extra = [item.event, item.date, item.result].filter(Boolean).join(', ');
    button.textContent = `${item.white} against ${item.black}${extra ? `, ${extra}` : ''}`;
    button.addEventListener('click', () => openLibraryGame(item.id));
    entry.append(button);
    libraryResults.append(entry);
  }
  libraryOffset += found.length;
  libraryMore.hidden = libraryOffset >= total;
  if (!quiet) libraryStatus.textContent = total ? `${total.toLocaleString('en-GB')} games found. Showing ${libraryOffset}.` : 'No games found.';
}

async function openLibraryGame(id) {
  const record = await library.get(id);
  if (!record) return;
  const gameId = `lib-${id}`;
  if (!games.some((item) => item.id === gameId)) {
    games.push({ ...record, id: gameId });
    const option = document.createElement('option');
    option.value = gameId;
    option.textContent = `Library: ${record.label || record.title}`;
    gameSelect.append(option);
  }
  loadGame(gameId, true);
  document.querySelector('#play').focus();
}

async function onLibraryClear() {
  if (!library) return;
  if (!window.confirm('Delete all imported games from this device?')) return;
  await library.clear();
  libraryResults.textContent = '';
  libraryMore.hidden = true;
  libraryStatus.textContent = 'All imported games were deleted. The built-in games are still here.';
}


function currentNudgeSettings() {
  return nudgeSettings({
    on: nudgesOn,
    diagonals: nudgeDiagonals,
    clamp: nudgeClamp,
    centreInterval: Number(nudgeCentreIntervalInput.value),
    centreTimbre: Number(nudgeCentreTimbreInput.value),
    glideCentre: Number(nudgeGlideCentreInput.value),
    glideDepth: Number(nudgeGlideDepthInput.value),
    glideTimeMs: Number(nudgeGlideTimeInput.value),
    panWidth: Number(nudgePanWidthInput.value),
    pulseCentre: Number(nudgePulseCentreInput.value),
    pulseLengthMs: Number(nudgePulseLengthInput.value),
    pulseGapMs: Number(nudgePulseGapInput.value),
    chirpCents: Number(nudgeChirpInput.value),
    pitchStepCents: Number(nudgePitchStepInput.value),
    dropDb: Number(nudgeDropInput.value),
    cap: Number(nudgeCapInput.value),
    joinGapMs: Number(nudgeJoinGapInput.value),
    volume: Number(nudgeVolumeInput.value),
  });
}

function markGreatClockBusy() {
  greatClockBusyUntil = performance.now() + 4200;
}

function nudgeBlocked() {
  return speechActive || performance.now() < greatClockBusyUntil;
}

function logNudge(entry) {
  window.__pcNudgeLog.push(entry);
}

async function waitForNudgeClear(my) {
  await Promise.resolve(soundTail);
  for (let step = 0; step < 200; step += 1) {
    if (my !== token) return false;
    if (!nudgeBlocked()) return true;
    const ok = await delay(40, my);
    if (!ok) return false;
  }
  return my === token && !speechActive;
}

async function playPlanWhenClear(plan, my, entry) {
  if (!plan?.events?.length) return;
  const ready = await waitForNudgeClear(my);
  if (!ready || my !== token || speechActive) return;
  logNudge({
    type: entry.type,
    from: entry.from || plan.from || '',
    to: entry.to || plan.to || '',
    kinds: plan.events.map((event) => event.kind),
    squares: plan.events.map((event) => event.square),
  });
  const player = ensureAudio();
  if (player) await player.playNudge(plan, currentNudgeSettings());
}

async function playMoveNudgeWhenClear(my) {
  if (!nudgesOn) return;
  const move = moves[ply];
  if (!move) return;
  const plan = planMovePath(move, currentNudgeSettings());
  await playPlanWhenClear(plan, my, { type: 'move', from: move.from, to: move.to });
}

function focusedLivingState() {
  const track = currentTrack();
  if (!track?.start) return null;
  const state = stateAt(track, ply);
  if (!state?.alive || !state.square) return null;
  return state;
}

async function playReachNudgeWhenClear(my, reason) {
  if (!nudgesOn) return;
  const state = focusedLivingState();
  if (!state) return;
  const fen = currentPositionFen();
  const plan = planLegalReach(fen, state.square, currentNudgeSettings());
  await playPlanWhenClear(plan, my, { type: reason || 'reach', from: state.square });
}

function onPlayNudge() {
  unlockAudio();
  const settings = currentNudgeSettings();
  const state = focusedLivingState();
  const plan = state
    ? planLegalReach(currentPositionFen(), state.square, settings)
    : practiceKnightPlan(settings);
  const my = token;
  playPlanWhenClear(plan, my, {
    type: 'practice',
    from: plan.from,
    to: plan.to,
  });
  announce(state ? 'Intention nudge, legal moves for the followed piece.' : 'Intention nudge, knight from e4 to d6.');
}

function refreshNudgeSpeech() {
  const settings = currentNudgeSettings();
  const bindings = [
    [nudgeCentreIntervalInput, nudgeCentreIntervalReadout, centreIntervalSpeech, settings.centreInterval],
    [nudgeCentreTimbreInput, nudgeCentreTimbreReadout, centreTimbreSpeech, settings.centreTimbre],
    [nudgeGlideCentreInput, nudgeGlideCentreReadout, glideCentreSpeech, settings.glideCentre],
    [nudgeGlideDepthInput, nudgeGlideDepthReadout, glideDepthSpeech, settings.glideDepth],
    [nudgeGlideTimeInput, nudgeGlideTimeReadout, glideTimeSpeech, settings.glideTimeMs],
    [nudgePanWidthInput, nudgePanWidthReadout, panWidthSpeech, settings.panWidth],
    [nudgePulseCentreInput, nudgePulseCentreReadout, pulseCentreSpeech, settings.pulseCentre],
    [nudgePulseLengthInput, nudgePulseLengthReadout, pulseLengthSpeech, settings.pulseLengthMs],
    [nudgePulseGapInput, nudgePulseGapReadout, pulseGapSpeech, settings.pulseGapMs],
    [nudgeChirpInput, nudgeChirpReadout, chirpSpeech, settings.chirpCents],
    [nudgePitchStepInput, nudgePitchStepReadout, pitchStepSpeech, settings.pitchStepCents],
    [nudgeDropInput, nudgeDropReadout, dropSpeech, settings.dropDb],
    [nudgeCapInput, nudgeCapReadout, capSpeech, settings.cap],
    [nudgeJoinGapInput, nudgeJoinGapReadout, joinGapSpeech, settings.joinGapMs],
    [nudgeVolumeInput, nudgeVolumeReadout, nudgeVolumeSpeech, settings.volume],
  ];
  for (const [input, readout, speech, value] of bindings) {
    const text = speech(value);
    input.setAttribute('aria-valuetext', text);
    if (text.includes('percent')) readout.textContent = `${Math.round(value * 100)}%`;
    else readout.textContent = text.split(', ').slice(1).join(', ');
  }
}

function currentDrumSettings() {
  return {
    size: Number(drumSizeInput.value),
    bass: Number(drumBassInput.value),
    volume: Number(drumVolumeInput.value),
    velocity: Number(drumVelocityInput.value),
  };
}

function applyDrumLive() {
  audio?.setDrumSettings(currentDrumSettings());
}

function pauseScale() {
  const value = Number(pauseScaleInput.value);
  return Number.isFinite(value) ? value : 1;
}

function searchWaitMs() {
  const depth = Number(engineDepthInput.value);
  if (isFullDepth(depth)) return moveTime * 2 + 400;
  return Math.min(25000, 250 + depth * depth * 50);
}

function showDepth() {
  const text = depthSpeech(engineDepthInput.value);
  engineDepthReadout.textContent = isFullDepth(engineDepthInput.value) ? 'Full strength' : `${engineDepthInput.value} plies`;
  engineDepthInput.setAttribute('aria-valuetext', text);
}

function refreshDrumSpeech() {
  drumSizeReadout.textContent = qualityWord(Number(drumSizeInput.value), SIZE_WORDS);
  drumSizeInput.setAttribute('aria-valuetext', drumSizeSpeech(Number(drumSizeInput.value)));
  drumBassReadout.textContent = qualityWord(Number(drumBassInput.value), BASS_WORDS);
  drumBassInput.setAttribute('aria-valuetext', drumBassSpeech(Number(drumBassInput.value)));
  drumVolumeReadout.textContent = `${Math.round(Number(drumVolumeInput.value) * 100)}%`;
  drumVolumeInput.setAttribute('aria-valuetext', drumVolumeSpeech(Number(drumVolumeInput.value)));
  drumVelocityReadout.textContent = qualityWord(Number(drumVelocityInput.value), VELOCITY_WORDS);
  drumVelocityInput.setAttribute('aria-valuetext', drumVelocitySpeech(Number(drumVelocityInput.value)));
}

function refreshTickSpeech() {
  tickSpeedReadout.textContent = tickSpeedSpeech(Number(tickSpeedInput.value)).replace('Tick speed, ', '').split(',')[0];
  tickSpeedInput.setAttribute('aria-valuetext', tickSpeedSpeech(Number(tickSpeedInput.value)));
  tickVolumeReadout.textContent = `${Math.round(Number(tickVolumeInput.value) * 100)}%`;
  tickVolumeInput.setAttribute('aria-valuetext', tickVolumeSpeech(Number(tickVolumeInput.value)));
}

function bindSpokenSlider(input, readout, key, speech, onChange) {
  input.addEventListener('input', () => {
    const value = Number(input.value);
    const text = speech(value);
    input.setAttribute('aria-valuetext', text);
    if (readout) {
      if (text.includes('percent')) readout.textContent = `${Math.round(value * 100)}%`;
      else if (text.includes('times')) readout.textContent = value.toFixed(1);
      else readout.textContent = text.split(', ').slice(1).join(', ');
    }
    storeValue(key, input.value);
    rememberMine();
    onChange?.(value);
  });
}

function bindQualitySlider(input, readout, key, speech, words, onChange) {
  input.addEventListener('input', () => {
    const value = Number(input.value);
    readout.textContent = qualityWord(value, words);
    input.setAttribute('aria-valuetext', speech(value));
    storeValue(key, input.value);
    rememberMine();
    onChange?.(value);
  });
}

function currentSnapshot() {
  return {
    drumSize: Number(drumSizeInput.value),
    drumBass: Number(drumBassInput.value),
    drumVolume: Number(drumVolumeInput.value),
    drumVelocity: Number(drumVelocityInput.value),
    tickSpeed: Number(tickSpeedInput.value),
    tickVolume: Number(tickVolumeInput.value),
    tempoOn,
    greatClockOn,
    greatClockVolume: Number(greatClockVolumeInput.value),
    greatClockSensitivity: Number(greatClockSensitivityInput.value),
    greatClockOnce,
    pauseScale: pauseScale(),
    engineDepth: Number(engineDepthInput.value),
    fileGap: Number(fileGapInput.value),
    soundVolume: Number(soundVolumeInput.value),
    drumsOn,
    pianoOn,
    ringOn,
    tinkleOn,
    gatesOn,
    equipmentOn,
    militaryOn,
    nudgesOn,
    nudgeDiagonals,
    nudgeClamp,
    nudgeCentreInterval: Number(nudgeCentreIntervalInput.value),
    nudgeCentreTimbre: Number(nudgeCentreTimbreInput.value),
    nudgeGlideCentre: Number(nudgeGlideCentreInput.value),
    nudgeGlideDepth: Number(nudgeGlideDepthInput.value),
    nudgeGlideTimeMs: Number(nudgeGlideTimeInput.value),
    nudgePanWidth: Number(nudgePanWidthInput.value),
    nudgePulseCentre: Number(nudgePulseCentreInput.value),
    nudgePulseLengthMs: Number(nudgePulseLengthInput.value),
    nudgePulseGapMs: Number(nudgePulseGapInput.value),
    nudgeChirpCents: Number(nudgeChirpInput.value),
    nudgePitchStepCents: Number(nudgePitchStepInput.value),
    nudgeDropDb: Number(nudgeDropInput.value),
    nudgeCap: Number(nudgeCapInput.value),
    nudgeJoinGapMs: Number(nudgeJoinGapInput.value),
    nudgeVolume: Number(nudgeVolumeInput.value),
  };
}

function rememberMine() {
  if (applyingPreset || soundPreset.value !== PRESET_MINE) return;
  try { localStorage.setItem('pc-my-settings', JSON.stringify(currentSnapshot())); } catch { /* private browsing */ }
}

function readMine() {
  try {
    const raw = localStorage.getItem('pc-my-settings');
    if (raw) return { ...DEFAULT_SNAPSHOT, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...DEFAULT_SNAPSHOT, ...currentSnapshot() };
}

function ensureMineSnapshot() {
  try {
    if (!localStorage.getItem('pc-my-settings')) localStorage.setItem('pc-my-settings', JSON.stringify(currentSnapshot()));
  } catch { /* ignore */ }
}

function applySnapshot(values) {
  applyingPreset = true;
  const next = applyPreset(DEFAULT_SNAPSHOT, values);
  drumSizeInput.value = String(next.drumSize);
  drumBassInput.value = String(next.drumBass);
  drumVolumeInput.value = String(next.drumVolume);
  drumVelocityInput.value = String(next.drumVelocity);
  tickSpeedInput.value = String(next.tickSpeed);
  tickVolumeInput.value = String(next.tickVolume);
  greatClockVolumeInput.value = String(next.greatClockVolume);
  greatClockSensitivityInput.value = String(next.greatClockSensitivity);
  pauseScaleInput.value = String(next.pauseScale);
  engineDepthInput.value = String(next.engineDepth);
  fileGapInput.value = String(next.fileGap);
  soundVolumeInput.value = String(next.soundVolume);
  nudgeCentreIntervalInput.value = String(next.nudgeCentreInterval);
  nudgeCentreTimbreInput.value = String(next.nudgeCentreTimbre);
  nudgeGlideCentreInput.value = String(next.nudgeGlideCentre);
  nudgeGlideDepthInput.value = String(next.nudgeGlideDepth);
  nudgeGlideTimeInput.value = String(next.nudgeGlideTimeMs);
  nudgePanWidthInput.value = String(next.nudgePanWidth);
  nudgePulseCentreInput.value = String(next.nudgePulseCentre);
  nudgePulseLengthInput.value = String(next.nudgePulseLengthMs);
  nudgePulseGapInput.value = String(next.nudgePulseGapMs);
  nudgeChirpInput.value = String(next.nudgeChirpCents);
  nudgePitchStepInput.value = String(next.nudgePitchStepCents);
  nudgeDropInput.value = String(next.nudgeDropDb);
  nudgeCapInput.value = String(next.nudgeCap);
  nudgeJoinGapInput.value = String(next.nudgeJoinGapMs);
  nudgeVolumeInput.value = String(next.nudgeVolume);
  storeValue('pc-drum-size', drumSizeInput.value);
  storeValue('pc-drum-bass', drumBassInput.value);
  storeValue('pc-drum-volume', drumVolumeInput.value);
  storeValue('pc-drum-velocity', drumVelocityInput.value);
  storeValue('pc-tick-speed', tickSpeedInput.value);
  storeValue('pc-tick-volume', tickVolumeInput.value);
  storeValue('pc-great-clock-volume', greatClockVolumeInput.value);
  storeValue('pc-great-clock-sensitivity', greatClockSensitivityInput.value);
  storeValue('pc-pause-scale', pauseScaleInput.value);
  storeValue('pc-engine-depth', engineDepthInput.value);
  storeValue('pc-file-gap', fileGapInput.value);
  storeValue('pc-sound-volume', soundVolumeInput.value);
  storeValue('pc-nudge-centre-interval', nudgeCentreIntervalInput.value);
  storeValue('pc-nudge-centre-timbre', nudgeCentreTimbreInput.value);
  storeValue('pc-nudge-glide-centre', nudgeGlideCentreInput.value);
  storeValue('pc-nudge-glide-depth', nudgeGlideDepthInput.value);
  storeValue('pc-nudge-glide-time', nudgeGlideTimeInput.value);
  storeValue('pc-nudge-pan-width', nudgePanWidthInput.value);
  storeValue('pc-nudge-pulse-centre', nudgePulseCentreInput.value);
  storeValue('pc-nudge-pulse-length', nudgePulseLengthInput.value);
  storeValue('pc-nudge-pulse-gap', nudgePulseGapInput.value);
  storeValue('pc-nudge-chirp', nudgeChirpInput.value);
  storeValue('pc-nudge-pitch-step', nudgePitchStepInput.value);
  storeValue('pc-nudge-drop', nudgeDropInput.value);
  storeValue('pc-nudge-cap', nudgeCapInput.value);
  storeValue('pc-nudge-join-gap', nudgeJoinGapInput.value);
  storeValue('pc-nudge-volume', nudgeVolumeInput.value);
  showNumber(fileGapInput, fileGapReadout, 'seconds', 2);
  showNumber(soundVolumeInput, soundVolumeReadout, 'percent');
  refreshDrumSpeech();
  refreshTickSpeech();
  refreshNudgeSpeech();
  greatClockVolumeReadout.textContent = `${Math.round(next.greatClockVolume * 100)}%`;
  greatClockVolumeInput.setAttribute('aria-valuetext', greatClockVolumeSpeech(next.greatClockVolume));
  greatClockSensitivityReadout.textContent = qualityWord(next.greatClockSensitivity, SENSITIVITY_WORDS);
  greatClockSensitivityInput.setAttribute('aria-valuetext', greatClockSensitivitySpeech(next.greatClockSensitivity));
  pauseScaleReadout.textContent = Number(next.pauseScale).toFixed(1);
  pauseScaleInput.setAttribute('aria-valuetext', pauseScaleSpeech(next.pauseScale));
  showDepth();
  const switches = [
    [drumSwitch, 'drumsOn', 'mgr-drum-squares', (v) => { drumsOn = v; }],
    [tempoSwitch, 'tempoOn', 'mgr-tempo-clocks', (v) => { tempoOn = v; if (!v) audio?.stopTicks(); }],
    [greatClockSwitch, 'greatClockOn', 'pc-great-clock', (v) => { greatClockOn = v; }],
    [greatClockOnceSwitch, 'greatClockOnce', 'pc-great-clock-once', (v) => { greatClockOnce = v; }],
    [pianoSwitch, 'pianoOn', 'pc-piano-file', (v) => { pianoOn = v; }],
    [ringSwitch, 'ringOn', 'pc-file-ring', (v) => { ringOn = v; }],
    [tinkleSwitch, 'tinkleOn', 'pc-rank-tinkle', (v) => { tinkleOn = v; }],
    [gatesSwitch, 'gatesOn', 'pc-pause-gates', (v) => { gatesOn = v; }],
    [equipmentSwitch, 'equipmentOn', 'pc-equipment', (v) => { equipmentOn = v; }],
    [militarySwitch, 'militaryOn', 'mgr-military-drums', (v) => { militaryOn = v; }],
    [nudgeSwitch, 'nudgesOn', 'pc-nudges', (v) => { nudgesOn = v; }],
    [nudgeDiagonalsSwitch, 'nudgeDiagonals', 'pc-nudge-diagonals', (v) => { nudgeDiagonals = v; }],
    [nudgeClampSwitch, 'nudgeClamp', 'pc-nudge-clamp', (v) => { nudgeClamp = v; }],
  ];
  for (const [button, field, key, apply] of switches) {
    const value = Boolean(next[field]);
    button.setAttribute('aria-checked', value ? 'true' : 'false');
    apply(value);
    storeValue(key, value ? 'on' : 'off');
  }
  audio?.setDrumSettings(currentDrumSettings());
  audio?.setTickVolume(next.tickVolume);
  audio?.setVolume(next.soundVolume);
  engine.setDepth(next.engineDepth);
  analyser.reset();
  focusAnalysis();
  applyingPreset = false;
}

function onPresetChange() {
  const id = soundPreset.value;
  if (id === PRESET_MINE) {
    applySnapshot(readMine());
    presetSay('Your own settings are back.');
    return;
  }
  const preset = presetById(id);
  if (!preset) return;
  applySnapshot(preset.values);
  presetSay(`${preset.name}. ${preset.description}`);
}

function presetSay(text) {
  presetStatus.textContent = '';
  window.requestAnimationFrame(() => { presetStatus.textContent = text; });
}

function onPlayGreatClock() {
  unlockAudio();
  markGreatClockBusy();
  ensureAudio()?.playGreatClock({ volume: Number(greatClockVolumeInput.value) });
  announce('Great clock.');
}


function considerGreatClock(plyIndex) {
  if (!greatClockOn || plyIndex < 0 || !moves[plyIndex]) return;
  const after = analyser.get(fens[plyIndex + 1]);
  const before = analyser.get(fens[plyIndex]);
  const move = moves[plyIndex];
  const event = moveGapEvent(move, plyIndex, {
    evaluation: after?.evaluation || null,
    previousEvaluation: before?.evaluation || null,
    thresholds: tension?.thresholds,
  });
  const choice = chooseGate(gates, event);
  const currentTension = choice?.gate && choice.pause ? (gateTension(choice.gate, tension) ?? 0) : 0;
  const result = significance({
    moves,
    ply: plyIndex,
    beforeEval: before?.evaluation || null,
    afterEval: after?.evaluation || null,
    previousTension,
    tension: currentTension,
    previousPhase,
    fen: fens[plyIndex + 1] || move.after,
  });
  const decision = shouldToll({
    score: result.score,
    sensitivity: Number(greatClockSensitivityInput.value),
    lastTollPly,
    ply: plyIndex,
    oncePerShift: greatClockOnce,
    inShift: clockInShift,
  });
  clockInShift = decision.inShift;
  previousPhase = result.phase || previousPhase;
  previousTension = currentTension;
  if (!decision.toll) return;
  lastTollPly = plyIndex;
  const play = () => {
    markGreatClockBusy();
    return ensureAudio()?.playGreatClock({ volume: Number(greatClockVolumeInput.value) });
  };
  if (speechActive) pendingToll = play;
  else play();
}

function readFlag(key) {
  try {
    return localStorage.getItem(key) === 'on';
  } catch {
    return false;
  }
}

function storeValue(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing can refuse storage. The control still works for this visit.
  }
}

function restoreNumber(input, readout, key, fallback, unit) {
  let stored = null;
  try { stored = localStorage.getItem(key); } catch { stored = null; }
  const value = stored == null || stored === '' ? fallback : Number(stored);
  if (!Number.isFinite(value)) return;
  input.value = String(value);
  if (readout) readout.textContent = value.toFixed(1);
  if (unit) input.setAttribute('aria-valuetext', `${value.toFixed(1)} ${unit}`);
}

function fillPracticeSquares() {
  for (const square of allSquares()) {
    const option = document.createElement('option');
    option.value = square;
    option.textContent = square;
    practiceSquare.append(option);
  }
  practiceSquare.value = 'e4';
}

function allSquares() {
  const squares = [];
  for (const file of 'abcdefgh') {
    for (let rank = 1; rank <= 8; rank += 1) squares.push(`${file}${rank}`);
  }
  return squares;
}

// ---------------------------------------------------------------------------
// Speech packs master switch, and quiet engine murmurs.
// ---------------------------------------------------------------------------
const speechPacksSwitch = document.querySelector('#speech-packs-switch');
const murmurSwitch = document.querySelector('#murmur-switch');
const murmurVolumeInput = document.querySelector('#murmur-volume');
const murmurVolumeReadout = document.querySelector('#murmur-volume-readout');
const murmurFrequencyInput = document.querySelector('#murmur-frequency');
const murmurFrequencyReadout = document.querySelector('#murmur-frequency-readout');
const murmurLast = document.querySelector('#murmur-last');

speechPacksOn = readFlagDefault('pc-speech-packs', true);
speechPacksSwitch?.setAttribute('aria-checked', speechPacksOn ? 'true' : 'false');
speechPacksSwitch?.addEventListener('click', () => setSwitch(speechPacksSwitch, (value) => { speechPacksOn = value; }, 'pc-speech-packs'));

let murmursOn = readFlagDefault('pc-engine-murmurs', true);
murmurSwitch?.setAttribute('aria-checked', murmursOn ? 'true' : 'false');
murmurSwitch?.addEventListener('click', () => setSwitch(murmurSwitch, (value) => { murmursOn = value; }, 'pc-engine-murmurs'));

function showMurmurVolume() {
  if (!murmurVolumeInput) return;
  const value = Number(murmurVolumeInput.value);
  murmurVolumeInput.setAttribute('aria-valuetext', murmurVolumeSpeech(value));
  if (murmurVolumeReadout) murmurVolumeReadout.textContent = `${Math.round(value * 100)}%`;
}

function showMurmurFrequency() {
  if (!murmurFrequencyInput) return;
  const text = murmurFrequencySpeech(murmurFrequencyInput.value);
  murmurFrequencyInput.setAttribute('aria-valuetext', text);
  if (murmurFrequencyReadout) murmurFrequencyReadout.textContent = `${Math.round(Number(murmurFrequencyInput.value))} of 10`;
}

restoreNumber(murmurVolumeInput, null, 'pc-murmur-volume', MURMUR_DEFAULTS.volume, '');
restoreNumber(murmurFrequencyInput, null, 'pc-murmur-frequency', MURMUR_DEFAULTS.frequency, '');
showMurmurVolume();
showMurmurFrequency();
murmurVolumeInput?.addEventListener('input', () => {
  showMurmurVolume();
  storeValue('pc-murmur-volume', murmurVolumeInput.value);
});
murmurFrequencyInput?.addEventListener('input', () => {
  showMurmurFrequency();
  storeValue('pc-murmur-frequency', murmurFrequencyInput.value);
});

// What Stockfish is looking at, from its own info lines, kept per position.
const engineThoughts = new Map();
let engineThinkingNow = false;

function thoughtFor(fen) {
  return engineThoughts.get(fen) || null;
}

engine.onThinking((event) => {
  if (event.type === 'start') {
    engineThinkingNow = true;
    return;
  }
  if (event.type === 'end') {
    engineThinkingNow = false;
    const thought = thoughtFor(event.fen);
    if (thought) thought.endedAt = performance.now();
    return;
  }
  const parsed = parseThinkingLine(event.line);
  if (!parsed) return;
  const thought = thoughtFor(event.fen) || { pv: [], currMove: null, depth: null, endedAt: null };
  if (parsed.pv.length && (parsed.depth == null || thought.depth == null || parsed.depth >= thought.depth)) {
    thought.pv = parsed.pv;
    if (parsed.depth != null) thought.depth = parsed.depth;
  }
  if (parsed.currMove) thought.currMove = parsed.currMove;
  engineThoughts.set(event.fen, thought);
  if (engineThoughts.size > 60) engineThoughts.delete(engineThoughts.keys().next().value);
});

let lastSpeechEndedAt = performance.now();
let lastMurmurAt = -Infinity;
let lastMurmurText = '';
let murmurSpeaking = false;
let murmurSeed = 0;
window.__pcMurmurLog = [];

// Daniel is counted as speaking while the app's speech flag is set, or while
// the browser says any speech is in progress.
function danielBusy() {
  return speechActive || Boolean(speaker.isBusy?.());
}

function noteSpeechState() {
  if (danielBusy()) lastSpeechEndedAt = performance.now();
}

function maybeMurmur() {
  const now = performance.now();
  noteSpeechState();
  if (!murmurVolumeInput || !murmurFrequencyInput || murmurSpeaking) return;
  const fen = currentPositionFen();
  const thought = thoughtFor(fen);
  const thinkingHere = engineThinkingNow || engine.searching;
  const thoughtAgeMs = thought ? (thought.endedAt == null ? 0 : now - thought.endedAt) : Infinity;
  const frequency = Number(murmurFrequencyInput.value);
  const allowed = murmurGate({
    enabled: murmursOn,
    volume: Number(murmurVolumeInput.value),
    danielOn: voiceOn,
    playing,
    engineThinking: thinkingHere,
    thoughtAgeMs,
    speaking: danielBusy(),
    msSinceSpeech: now - lastSpeechEndedAt,
    msSinceMurmur: now - lastMurmurAt,
    intervalMs: murmurIntervalMs(frequency),
  });
  if (!allowed || !fen) return;
  murmurSeed += 1;
  const choices = murmurChoices({ fen, thinking: thought, seed: murmurSeed });
  const text = chooseMurmur(choices, lastMurmurText);
  if (!text) return;
  const volume = effectiveMurmurVolume(Number(murmurVolumeInput.value), danielVolume());
  if (volume <= 0) return;
  lastMurmurAt = now;
  lastMurmurText = text;
  murmurSpeaking = true;
  window.__pcMurmurLog.push({ text, volume, at: now, fromEngine: Boolean(thought && (thought.pv.length || thought.currMove)) });
  if (murmurLast) murmurLast.textContent = `Last engine murmur: ${text}`;
  speaker.speakMurmur(text, rate(), volume).finally(() => {
    murmurSpeaking = false;
    lastSpeechEndedAt = performance.now();
  });
}

window.setInterval(maybeMurmur, 500);
