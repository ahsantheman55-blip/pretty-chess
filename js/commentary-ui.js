// Interactive UI wiring for Chess Commentary Bot inside Web Pretty Chess.
// Connects live square/piece selection, voice/dictation commands, branching
// side-line variations, Play-Along Mode, and all ten board-query buttons to
// the existing Pretty Chess board state, Stockfish worker, and British voice.

import { Chess } from '../vendor/chess.js';
import { FILES, PIECE_SYMBOLS, allSquaresTopDown, neighbour, parseBoard, squareLabel } from './board-model.js';
import { createCommentaryBot, opponentStrengthSpeech } from './commentary-bot.js';
import { legalMovesFromSquare, opponentOf } from './commentary-analysis.js';

const STORAGE = {
  helpMode: 'ccb-help-mode',
  verbosity: 'ccb-verbosity',
  quietMode: 'ccb-quiet-mode',
  strength: 'ccb-opponent-strength',
};

function readStore(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* private browsing */
  }
}

export function initCommentaryBot({
  getMainFen,
  getMainPly,
  analyseWithEngine,
  speak,
  announce,
}) {
  const el = (id) => document.getElementById(id);
  const root = el('commentary-bot-section');
  if (!root) {
    return { onRender() {}, onMainPositionChange() {}, bot: null };
  }

  const bot = createCommentaryBot({
    helpMode: readStore(STORAGE.helpMode, 'consult'),
    verbosity: readStore(STORAGE.verbosity, 'brief'),
    quietMode: readStore(STORAGE.quietMode, 'off') === 'on',
    opponentStrength: Number(readStore(STORAGE.strength, '10')) || 10,
  });

  const boardEl = el('ccb-board');
  const outputEl = el('ccb-output');
  const variationStatusEl = el('ccb-variation-status');
  const selectedStatusEl = el('ccb-selected-status');
  const formEl = el('ccb-form');
  const inputEl = el('ccb-command');
  const micBtn = el('ccb-mic');
  const micNoteEl = el('ccb-mic-note');
  const strengthInput = el('ccb-strength');
  const strengthReadout = el('ccb-strength-readout');
  const playAlongBtn = el('ccb-play-along-switch');
  const sideSelect = el('ccb-user-side');
  const opponentMoveBtn = el('ccb-opponent-move');

  const helpButtons = {
    'no-help': el('ccb-mode-no-help'),
    consult: el('ccb-mode-consult'),
    'full-guidance': el('ccb-mode-full-guidance'),
  };
  const pacingButtons = {
    brief: el('ccb-pace-brief'),
    full: el('ccb-pace-full'),
    quiet: el('ccb-pace-quiet'),
  };

  const cells = new Map();
  let focusSquare = 'e4';
  let lastMainFen = '';

  function activeFen() {
    const v = bot.variations.state();
    return v.active ? v.currentFen : getMainFen();
  }

  function deliver(text, { shouldSpeak = true } = {}) {
    if (!text) return;
    outputEl.textContent = text;
    if (announce) announce(text);
    if (shouldSpeak && speak) speak(text);
  }

  function syncModeButtons() {
    const st = bot.getState();
    for (const [mode, btn] of Object.entries(helpButtons)) {
      if (btn) btn.setAttribute('aria-pressed', st.helpMode === mode ? 'true' : 'false');
    }
    if (pacingButtons.brief) pacingButtons.brief.setAttribute('aria-pressed', st.verbosity === 'brief' ? 'true' : 'false');
    if (pacingButtons.full) pacingButtons.full.setAttribute('aria-pressed', st.verbosity === 'full' ? 'true' : 'false');
    if (pacingButtons.quiet) pacingButtons.quiet.setAttribute('aria-pressed', st.quietMode ? 'true' : 'false');
    if (playAlongBtn) playAlongBtn.setAttribute('aria-checked', st.playAlongActive ? 'true' : 'false');
    if (strengthInput) {
      strengthInput.value = String(st.opponentStrength);
      const label = opponentStrengthSpeech(st.opponentStrength);
      if (strengthReadout) strengthReadout.textContent = label;
      strengthInput.setAttribute('aria-valuetext', label);
    }
    writeStore(STORAGE.helpMode, st.helpMode);
    writeStore(STORAGE.verbosity, st.verbosity);
    writeStore(STORAGE.quietMode, st.quietMode ? 'on' : 'off');
    writeStore(STORAGE.strength, st.opponentStrength);
  }

  function syncVariationStatus() {
    const v = bot.variations.state();
    if (!variationStatusEl) return;
    if (v.active) {
      const plyText = v.branchPly >= 0
        ? 'step ' + (v.branchPly + 1) + ' of ' + v.branchLength
        : 'at branch start';
      variationStatusEl.textContent = 'Side line from move ' + v.mainMoveNumber + ' (' + plyText + '). Main game is untouched.';
    } else {
      variationStatusEl.textContent = 'On the main line.';
    }
    const returnBtn = el('ccb-var-return');
    const backBtn = el('ccb-var-back');
    const fwdBtn = el('ccb-var-forward');
    if (returnBtn) returnBtn.disabled = !v.active;
    if (backBtn) backBtn.disabled = !v.active || v.branchPly < 0;
    if (fwdBtn) fwdBtn.disabled = !v.active || v.branchPly + 1 >= v.branchLength;
  }

  function refreshBoard() {
    if (!boardEl) return;
    const fen = activeFen();
    const board = parseBoard(fen);
    const st = bot.getState();
    for (const [square, cell] of cells) {
      const piece = board[square];
      cell.textContent = piece ? PIECE_SYMBOLS[piece.color + piece.type] : '';
      const isSelected = st.selectedSquare === square;
      cell.classList.toggle('selected', isSelected);
      cell.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      cell.setAttribute('aria-label', squareLabel(square, piece) + (isSelected ? ', selected' : ''));
    }
    if (selectedStatusEl) {
      selectedStatusEl.textContent = st.selectedSquare
        ? 'Selected square: ' + st.selectedSquare + '.'
        : 'No square selected yet. Tap any square or name one below.';
    }
    syncVariationStatus();
  }

  async function maybePlayOpponentReply() {
    const st = bot.getState();
    if (!st.playAlongActive) return;
    const v = bot.variations.state();
    const fen = activeFen();
    const chess = new Chess(fen);
    if (chess.isGameOver()) return;
    const oppColor = opponentOf(st.userColor);
    if (chess.turn() !== oppColor) return;

    let engineResult = null;
    if (analyseWithEngine && st.opponentStrength >= 14) {
      try { engineResult = await analyseWithEngine(fen); } catch { engineResult = null; }
    }
    const reply = bot.chooseOpponentMove(fen, engineResult);
    if (!reply) return;

    if (v.active) {
      bot.variations.playMove(reply.move.san);
    } else {
      bot.variations.enter({ ply: getMainPly(), fen: getMainFen(), moveInput: reply.move.san });
    }
    refreshBoard();
    deliver(reply.announcement);
  }

  // Build interactive 8x8 board
  if (boardEl) {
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
        cell.className = 'explorer-cell ccb-cell ' + (dark ? 'dark' : 'light');
        cell.tabIndex = square === focusSquare ? 0 : -1;
        cell.addEventListener('click', () => handleSquareTap(square));
        row.append(cell);
        cells.set(square, cell);
      }
      boardEl.append(row);
    }

    boardEl.addEventListener('keydown', (event) => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) return;
      event.preventDefault();
      const next = neighbour(focusSquare, event.key);
      if (next !== focusSquare) {
        cells.get(focusSquare).tabIndex = -1;
        focusSquare = next;
        cells.get(next).tabIndex = 0;
        cells.get(next).focus();
      }
    });
  }

  async function handleSquareTap(square) {
    cells.get(focusSquare).tabIndex = -1;
    focusSquare = square;
    cells.get(square).tabIndex = 0;

    const st = bot.getState();
    const fen = activeFen();
    const chess = new Chess(fen);

    // If a piece was already selected and user is in a variation or Play-Along mode,
    // tapping a legal destination square plays that move in the branch!
    if ((st.variation.active || st.playAlongActive) && st.selectedSquare && st.selectedSquare !== square) {
      const legalFromSelected = legalMovesFromSquare(chess, st.selectedSquare);
      const matchingMove = legalFromSelected.find((m) => m.to === square);
      if (matchingMove && chess.turn() === matchingMove.color) {
        const res = st.variation.active
          ? bot.variations.playMove(matchingMove.san)
          : bot.variations.enter({ ply: getMainPly(), fen: getMainFen(), moveInput: matchingMove.san });
        bot.getState();
        refreshBoard();
        deliver(res.announcement);
        await maybePlayOpponentReply();
        return;
      }
    }

    const briefing = bot.pieceBriefing(fen, square);
    refreshBoard();
    deliver(briefing);
  }

  async function runCommand(rawText) {
    const fen = activeFen();
    let engineResult = null;
    const lower = String(rawText || '').toLowerCase();
    const st = bot.getState();

    // Consult Stockfish for candidate/guidance queries when allowed by helpMode
    if (
      analyseWithEngine &&
      st.helpMode !== 'no-help' &&
      /(candidate|bests+move|whats+shoulds+is+play|suggest|recommend|options?)/.test(lower)
    ) {
      try { engineResult = await analyseWithEngine(fen); } catch { engineResult = null; }
    }

    const response = bot.handleCommand(rawText, {
      fen,
      mainFen: getMainFen(),
      ply: getMainPly(),
      engineResult,
    });

    if (response.modeChanged) syncModeButtons();
    refreshBoard();
    deliver(response.text);

    if (response.action === 'play-move' || response.action === 'variation-move') {
      await maybePlayOpponentReply();
    }
  }

  // Command form submission (text or iPhone keyboard dictation)
  if (formEl && inputEl) {
    formEl.addEventListener('submit', async (event) => {
      event.preventDefault();
      const value = inputEl.value.trim();
      if (!value) return;
      await runCommand(value);
      inputEl.value = '';
    });
  }

  // Web Speech API microphone button
  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (micBtn) {
    if (!SpeechRecognitionCtor) {
      micBtn.disabled = true;
      if (micNoteEl) {
        micNoteEl.textContent = 'Direct browser microphone capture is not available here. Tap the command box and use your phone keyboard dictation instead.';
      }
    } else {
      let listening = false;
      let recognition = null;
      if (micNoteEl) {
        micNoteEl.textContent = 'Tap Speak command to talk directly, or use keyboard dictation in the box below.';
      }
      micBtn.addEventListener('click', () => {
        if (listening && recognition) {
          recognition.stop();
          return;
        }
        recognition = new SpeechRecognitionCtor();
        recognition.lang = 'en-GB';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        listening = true;
        micBtn.textContent = 'Listening...';
        micBtn.setAttribute('aria-pressed', 'true');
        recognition.onresult = async (event) => {
          const transcript = event.results?.[0]?.[0]?.transcript || '';
          if (inputEl) inputEl.value = transcript;
          if (transcript) await runCommand(transcript);
        };
        recognition.onerror = () => {
          deliver('I could not catch that on the microphone. Try again or dictate into the command box.');
        };
        recognition.onend = () => {
          listening = false;
          micBtn.textContent = 'Speak command';
          micBtn.setAttribute('aria-pressed', 'false');
        };
        recognition.start();
      });
    }
  }

  // Help gradation buttons
  for (const [mode, btn] of Object.entries(helpButtons)) {
    btn?.addEventListener('click', () => {
      const msg = bot.setHelpMode(mode);
      syncModeButtons();
      deliver(msg);
    });
  }

  // Pacing buttons
  pacingButtons.brief?.addEventListener('click', () => {
    const msg = bot.setVerbosity('brief');
    syncModeButtons();
    deliver(msg);
  });
  pacingButtons.full?.addEventListener('click', () => {
    const msg = bot.setVerbosity('full');
    syncModeButtons();
    deliver(msg);
  });
  pacingButtons.quiet?.addEventListener('click', () => {
    const msg = bot.setQuietMode(!bot.getState().quietMode);
    syncModeButtons();
    deliver(msg);
  });

  // Play-Along toggle, side selector, opponent strength slider, and manual opponent move
  playAlongBtn?.addEventListener('click', async () => {
    const next = !bot.getState().playAlongActive;
    const msg = bot.setPlayAlong(next, sideSelect?.value || 'w');
    syncModeButtons();
    deliver(msg);
    if (next) await maybePlayOpponentReply();
  });

  sideSelect?.addEventListener('change', () => {
    const msg = bot.setPlayAlong(bot.getState().playAlongActive, sideSelect.value);
    syncModeButtons();
    deliver(msg);
  });

  strengthInput?.addEventListener('input', () => {
    bot.setOpponentStrength(Number(strengthInput.value));
    syncModeButtons();
  });

  opponentMoveBtn?.addEventListener('click', async () => {
    const fen = activeFen();
    let engineResult = null;
    if (analyseWithEngine && bot.getState().opponentStrength >= 14) {
      try { engineResult = await analyseWithEngine(fen); } catch { engineResult = null; }
    }
    const reply = bot.chooseOpponentMove(fen, engineResult);
    if (!reply) {
      deliver('No legal move is available for the opponent here.');
      return;
    }
    if (bot.variations.state().active) {
      bot.variations.playMove(reply.move.san);
    } else {
      bot.variations.enter({ ply: getMainPly(), fen: getMainFen(), moveInput: reply.move.san });
    }
    refreshBoard();
    deliver(reply.announcement);
  });

  // Variation controls
  el('ccb-var-start')?.addEventListener('click', () => {
    const res = bot.variations.enter({ ply: getMainPly(), fen: getMainFen() });
    refreshBoard();
    deliver(res.announcement);
  });
  el('ccb-var-back')?.addEventListener('click', () => {
    const res = bot.variations.stepBack();
    refreshBoard();
    deliver(res.announcement);
  });
  el('ccb-var-forward')?.addEventListener('click', () => {
    const res = bot.variations.stepForward();
    refreshBoard();
    deliver(res.announcement);
  });
  el('ccb-var-compare')?.addEventListener('click', () => {
    deliver(bot.variations.compareLines());
  });
  el('ccb-var-return')?.addEventListener('click', () => {
    const res = bot.variations.returnToMain();
    refreshBoard();
    deliver(res.announcement);
  });

  // Quick accessible query buttons (Position + all 10 categories)
  const quickQueries = [
    ['ccb-q-describe', 'describe the position'],
    ['ccb-q-danger', 'is this piece in danger'],
    ['ccb-q-strength', 'is this piece doing well'],
    ['ccb-q-flanks', 'queenside vs kingside'],
    ['ccb-q-plan', 'plan for this piece'],
    ['ccb-q-candidates', 'best moves'],
    ['ccb-q-role', 'what is this piece job'],
    ['ccb-q-phase', 'what does the position call for'],
    ['ccb-q-kings', 'king safety'],
    ['ccb-q-pawns', 'pawn structure'],
  ];
  for (const [id, prompt] of quickQueries) {
    el(id)?.addEventListener('click', () => runCommand(prompt));
  }

  syncModeButtons();
  refreshBoard();

  function onRender() {
    const mainFen = getMainFen();
    if (mainFen !== lastMainFen) {
      lastMainFen = mainFen;
      if (!bot.variations.state().active) {
        refreshBoard();
      }
    }
  }

  function onMainPositionChange({ prevFen, nextFen, moveObj, direction = 'forward', evalDeltaCp = null }) {
    if (bot.variations.state().active) return;
    refreshBoard();
    const note = bot.narrateMainMove(prevFen, nextFen, moveObj, direction, evalDeltaCp);
    if (note.speak && note.text) {
      // Update the live region quietly without interrupting Daniel's move narration
      outputEl.textContent = note.text;
    }
  }

  const api = { bot, onRender, onMainPositionChange, runCommand, refreshBoard };
  window.__ccb = api;
  return api;
}
