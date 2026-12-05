// Wiring for the touch, navigation tone, clock ensemble and march shaping controls.
// Every control here is off until switched on, so existing behaviour is unchanged.

import { FILES, PIECE_SYMBOLS, allSquaresTopDown, neighbour, parseBoard, squareLabel } from './board-model.js';
import { hapticPattern, hapticsNote, hapticsSupported } from './haptics.js';
import { navigationPlan, planRecipe } from './navigation-tones.js';
import { ensembleDensity, ensembleRecipe, planEnsembleWindow } from './clock-ensemble.js';
import { dropGain, leapRecipe } from './march-shaping.js';
import { EXTRA_SLIDERS, EXTRA_SWITCHES, sliderReadout, sliderSpeech } from './extras-spec.js';

const WINDOW = 0.5;

export function initExtras({ ensureAudio, getFen, announce }) {
  const log = [];
  window.__pcExtrasLog = log;
  const store = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private browsing */ } };
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const state = { on: {}, values: {} };
  const el = (id) => document.getElementById(id);

  for (const spec of EXTRA_SWITCHES) {
    const button = el(spec.id);
    state.on[spec.id] = read(spec.key) === 'on';
    button.setAttribute('aria-checked', state.on[spec.id] ? 'true' : 'false');
    button.addEventListener('click', () => {
      state.on[spec.id] = button.getAttribute('aria-checked') !== 'true';
      button.setAttribute('aria-checked', state.on[spec.id] ? 'true' : 'false');
      store(spec.key, state.on[spec.id] ? 'on' : 'off');
      ensureAudio()?.resume();
      onSwitch(spec.id);
    });
  }
  for (const spec of EXTRA_SLIDERS) {
    const input = el(spec.id);
    const readout = el(`${spec.id}-readout`);
    const stored = Number(read(spec.key));
    const initial = read(spec.key) !== null && Number.isFinite(stored) ? stored : spec.value;
    input.value = String(initial);
    state.values[spec.name] = Number(input.value);
    const show = () => {
      readout.textContent = sliderReadout(spec, input.value);
      input.setAttribute('aria-valuetext', sliderSpeech(spec, input.value));
    };
    show();
    input.addEventListener('input', () => {
      state.values[spec.name] = Number(input.value);
      show();
      store(spec.key, input.value);
    });
  }
  const values = (group) => Object.fromEntries(EXTRA_SLIDERS.filter((s) => s.group === group).map((s) => [s.name, state.values[s.name]]));
  const isOn = (id) => state.on[id];

  // ---- haptics ----
  const supported = hapticsSupported();
  el('haptics-note').textContent = hapticsNote(supported);
  const vibrate = (pattern) => {
    if (!supported) return false;
    try { return Boolean(navigator.vibrate(pattern)); } catch { return false; }
  };
  el('haptics-test').addEventListener('click', () => {
    if (!supported) { announce(hapticsNote(false)); return; }
    vibrate(hapticPattern({ square: 'e4', board: parseBoard(getFen()), settings: values('haptics') }));
  });

  // ---- board explorer ----
  const grid = el('explorer-board');
  const status = el('explorer-status');
  const cells = new Map();
  let board = {};
  let focusSquare = 'e4';
  let previousSquare = null;
  let lastEntered = { square: '', at: 0 };
  let moveSoundsBusyUntil = 0;

  for (const rowSquares of allSquaresTopDown()) {
    const row = document.createElement('div');
    row.setAttribute('role', 'row');
    row.className = 'explorer-row';
    for (const square of rowSquares) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.setAttribute('role', 'gridcell');
      cell.dataset.square = square;
      const dark = (FILES.indexOf(square[0]) + Number(square[1])) % 2 === 0;
      cell.className = `explorer-cell ${dark ? 'dark' : 'light'}`;
      cell.tabIndex = square === focusSquare ? 0 : -1;
      cell.addEventListener('focus', () => enter(square, 'focus'));
      cell.addEventListener('pointerdown', () => enter(square, 'touch'));
      row.append(cell);
      cells.set(square, cell);
    }
    grid.append(row);
  }
  grid.addEventListener('keydown', (event) => {
    const next = neighbour(focusSquare, event.key);
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) return;
    event.preventDefault();
    if (next !== focusSquare) cells.get(next).focus();
  });
  grid.addEventListener('touchmove', (event) => {
    const touch = event.touches[0];
    const target = touch && document.elementFromPoint(touch.clientX, touch.clientY);
    const square = target?.dataset?.square;
    if (square && square !== focusSquare) cells.get(square).focus();
  }, { passive: true });

  function refreshBoard() {
    board = parseBoard(getFen());
    for (const [square, cell] of cells) {
      const piece = board[square];
      cell.textContent = piece ? PIECE_SYMBOLS[`${piece.color}${piece.type}`] : '';
      cell.setAttribute('aria-label', squareLabel(square, piece));
    }
  }

  function enter(square, via) {
    const now = performance.now();
    if (lastEntered.square === square && now - lastEntered.at < 200) return;
    lastEntered = { square, at: now };
    cells.get(focusSquare).tabIndex = -1;
    focusSquare = square;
    cells.get(square).tabIndex = 0;
    const entry = { square, via };
    if (isOn('haptics-switch')) {
      entry.haptic = hapticPattern({ square, board, settings: values('haptics') });
      entry.vibrated = vibrate(entry.haptic);
    }
    if (isOn('tones-switch') && now >= moveSoundsBusyUntil) {
      const plan = navigationPlan({ square, previousSquare, settings: values('tones') });
      entry.tones = plan.events.map((e) => ({ role: e.role, hz: Math.round(e.frequency), at: Number(e.at.toFixed(3)), direction: e.direction }));
      const player = ensureAudio();
      if (player && plan.events.length) player.playRecipe(planRecipe(plan), { when: player.now() + 0.01 });
    }
    previousSquare = square;
    log.push(entry);
  }

  function onSwitch(id) {
    if (id === 'explorer-switch') {
      grid.hidden = !isOn(id);
      status.textContent = isOn(id) ? 'Board explorer is on. Use the arrow keys or touch a square.' : 'Board explorer is off.';
      if (isOn(id)) refreshBoard();
    }
    if (id === 'ensemble-switch') {
      if (!isOn(id)) stopEnsemble();
      else if (gamePlaying()) restartCountdown();
    }
  }
  grid.hidden = !isOn('explorer-switch');
  if (isOn('explorer-switch')) refreshBoard();

  // ---- clock ensemble ----
  let timer = 0;
  let countdownStart = 0;
  let total = 0;
  let scheduledUntil = 0;
  let demo = false;
  let playingNow = () => false;

  const gamePlaying = () => playingNow();

  function schedule() {
    const player = ensureAudio();
    if (!player) return;
    const elapsed = (performance.now() - countdownStart) / 1000;
    const remaining = Math.max(0, total - elapsed);
    const density = ensembleDensity({ remaining, total, threshold: state.values.threshold });
    if (scheduledUntil < elapsed) scheduledUntil = elapsed;
    const to = elapsed + WINDOW * 1.5;
    if (to <= scheduledUntil) return;
    const events = planEnsembleWindow({ from: scheduledUntil, to, density, seed: 3 });
    const origin = player.now() - elapsed;
    for (const event of events) player.playRecipe(ensembleRecipe(event, state.values.volume), { when: origin + event.at });
    scheduledUntil = to;
    window.__pcEnsembleLog = { density: Number(density.toFixed(3)), events: events.length, remaining: Number(remaining.toFixed(1)) };
    el('ensemble-status').textContent = `Clock ensemble: ${Math.ceil(remaining)} seconds left, density ${Math.round(density * 100)} percent.`;
    if (demo && remaining <= 0) stopEnsemble('Ensemble demo finished.');
  }

  function startEnsemble(seconds) {
    stopEnsemble();
    total = seconds;
    countdownStart = performance.now();
    scheduledUntil = 0;
    timer = window.setInterval(schedule, WINDOW * 1000);
    schedule();
  }
  function stopEnsemble(message) {
    window.clearInterval(timer);
    timer = 0;
    demo = false;
    if (message) el('ensemble-status').textContent = message;
  }
  function restartCountdown() {
    startEnsemble(state.values.seconds);
  }
  el('ensemble-demo').addEventListener('click', () => {
    ensureAudio()?.resume();
    startEnsemble(16);
    demo = true;
    announce('Ensemble demo: sixteen seconds from calm to urgent.');
  });

  return {
    setPlayingProbe(fn) { playingNow = fn; },
    onRender() { if (isOn('explorer-switch')) refreshBoard(); },
    onMoveStarted() { if (isOn('ensemble-switch')) restartCountdown(); },
    onHalt() { if (!demo) stopEnsemble(); },
    clockModeOn: () => isOn('ensemble-switch'),
    moveSoundsStarted(seconds) { moveSoundsBusyUntil = performance.now() + (seconds + 0.3) * 1000; },
    moveSoundsEnded() { moveSoundsBusyUntil = 0; },
    marchOptions() {
      if (!isOn('march-switch')) return {};
      const march = values('march');
      const tones = values('tones');
      return {
        passGain: dropGain(march.dropDb),
        leapFor: (leg) => (march.leapVolume > 0
          ? leapRecipe({ from: leg.from, seconds: leg.travelSeconds, volume: march.leapVolume, base: tones.base, step: tones.step })
          : null),
      };
    },
  };
}
