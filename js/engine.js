import { evaluationFromUci, parseBestMove, parseInfoLine, sideToMove } from './uci.js';
import { FULL_DEPTH, goCommand, isFullDepth } from './sound-settings.js';

// One single-threaded Stockfish worker. It does not need SharedArrayBuffer.
export function createEngine({ moveTime, workerUrl, onError, depth = FULL_DEPTH }) {
  const worker = new Worker(workerUrl);
  const listeners = new Set();
  let generation = 0;
  let queue = [];
  let busy = false;
  let dead = false;
  let engineName = 'Stockfish';
  let depthLimit = depth;
  // Quiet engine murmurs: told when a search starts and ends, and given each
  // info line while it runs. Listeners can never change the search result.
  const thinkingListeners = new Set();
  let searching = false;

  function onThinking(listener) {
    thinkingListeners.add(listener);
  }

  function notifyThinking(event) {
    for (const listener of [...thinkingListeners]) {
      try { listener(event); } catch { /* a listener must not stop the engine */ }
    }
  }

  const ready = boot().catch((error) => {
    dead = true;
    onError?.(error);
    throw error;
  });

  worker.onmessage = (event) => {
    const text = String(event.data ?? '');
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('id name ')) engineName = trimmed.slice('id name '.length).trim();
      for (const listener of [...listeners]) listener(trimmed);
    }
  };

  worker.onerror = () => {
    dead = true;
    onError?.(new Error('The engine stopped.'));
    for (const job of queue) job.resolve(null);
    queue = [];
  };

  function listen(listener) {
    listeners.add(listener);
  }

  function unlisten(listener) {
    listeners.delete(listener);
  }

  function waitFor(pattern, send) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        unlisten(handler);
        reject(new Error('The engine did not answer.'));
      }, 20000);
      function handler(line) {
        if (!pattern.test(line)) return;
        clearTimeout(timer);
        unlisten(handler);
        resolve(line);
      }
      listen(handler);
      if (send) send();
    });
  }

  async function boot() {
    await waitFor(/^uciok\b/, () => worker.postMessage('uci'));
    worker.postMessage('setoption name Hash value 16');
    await waitFor(/^readyok\b/, () => worker.postMessage('isready'));
    return engineName;
  }

  function search(fen) {
    return new Promise((resolve) => {
      let evaluation = null;
      let depth = null;
      const side = sideToMove(fen);
      searching = true;
      notifyThinking({ type: 'start', fen });
      const limit = isFullDepth(depthLimit) ? moveTime + 15000 : Math.min(60000, 4000 + depthLimit * depthLimit * 80);
      const timer = setTimeout(() => {
        unlisten(handler);
        searching = false;
        notifyThinking({ type: 'end', fen });
        resolve({ evaluation, bestMove: null, depth });
      }, limit);

      function handler(line) {
        const info = parseInfoLine(line);
        if (info) {
          evaluation = evaluationFromUci(info.kind, info.value, side);
          if (info.depth) depth = info.depth;
        }
        if (line.startsWith('info ')) notifyThinking({ type: 'info', fen, line });
        if (!line.startsWith('bestmove')) return;
        clearTimeout(timer);
        unlisten(handler);
        searching = false;
        notifyThinking({ type: 'end', fen });
        resolve({ evaluation, bestMove: parseBestMove(line), depth });
      }

      listen(handler);
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(goCommand({ depth: depthLimit, moveTime }));
    });
  }

  async function pump() {
    if (busy) return;
    busy = true;
    try {
      await ready;
      while (queue.length && !dead) {
        const job = queue.shift();
        if (job.gen !== generation) {
          job.resolve(null);
          continue;
        }
        const result = await search(job.fen);
        job.resolve(job.gen === generation ? result : null);
      }
    } catch {
      dead = true;
      while (queue.length) queue.shift().resolve(null);
    } finally {
      busy = false;
      if (queue.length && !dead) pump();
    }
  }

  function analyse(fen, { priority = false } = {}) {
    if (dead) return Promise.resolve(null);
    return new Promise((resolve) => {
      const job = { fen, gen: generation, resolve };
      if (priority) queue.unshift(job);
      else queue.push(job);
      pump();
    });
  }

  function clear() {
    generation += 1;
    for (const job of queue) job.resolve(null);
    queue = [];
  }

  function name() {
    return engineName;
  }

  function setDepth(value) {
    depthLimit = value;
  }

  function getDepth() {
    return depthLimit;
  }

  return { ready, analyse, clear, name, setDepth, getDepth, onThinking, get searching() { return searching; }, get dead() { return dead; } };
}
