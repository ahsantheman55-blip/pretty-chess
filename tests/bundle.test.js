import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const appFiles = [
  'index.html',
  'css/styles.css',
  'js/app.js',
  'js/copy-brief.js',
  'js/engine.js',
  'js/speech.js',
  'js/narrate.js',
  'js/uci.js',
  'js/scenic.js',
  'js/scenic-phrases.js',
  'js/weave.js',
  'js/loop.js',
  'js/scheduler.js',
  'js/audio.js',
  'js/synth.js',
  'js/pause-gates.js',
  'js/wisdom.js',
  'js/hints.js',
  'js/focus.js',
  'js/pgn-import.js',
  'js/library.js',
  'js/lexicon.js',
  'sw.js',
];

test('the service worker stores every file the app needs offline', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const needed = [
    'index.html', 'css/styles.css', 'manifest.webmanifest',
    ...readdirSync(new URL('../js/', import.meta.url)).map((name) => `js/${name}`),
    ...readdirSync(new URL('../data/', import.meta.url)).map((name) => `data/${name}`),
    'vendor/chess.js',
    'vendor/stockfish/stockfish-19-lite-single.js',
    'vendor/stockfish/stockfish-19-lite-single.wasm',
    'samples/equipment-on-walkie-button.mp3',
    'samples/equipment-off-walkie-beep.mp3',
  ];
  for (const file of needed) assert.ok(sw.includes(`'${file}'`), `${file} is not in the offline list`);
});

test('the page does not load libraries from a CDN', () => {
  for (const file of appFiles) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /cdn|unpkg|jsdelivr|cdnjs/i, file);
    assert.doesNotMatch(text, /(?:src|href)\s*=\s*["']https?:\/\//i, file);
  }
});

test('Stockfish is the single-threaded lite build', () => {
  const source = readFileSync(new URL('../vendor/stockfish/stockfish-19-lite-single.js', import.meta.url), 'utf8');
  assert.equal(source.includes('SharedArrayBuffer'), false);
  assert.match(source, /Stockfish\.js 19/);
  assert.match(source, /arrayBuffer/);
  const wasm = readFileSync(new URL('../vendor/stockfish/stockfish-19-lite-single.wasm', import.meta.url));
  assert.equal(wasm.subarray(0, 4).toString(), '\0asm');
});
