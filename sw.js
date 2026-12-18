// Pretty Chess service worker: keeps the whole app on the device, so it works with
// no internet. Bump VERSION whenever a file changes, so phones fetch the new set.
const VERSION = 'pretty-chess-v14';
const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icon.svg',
  'css/styles.css',
  'js/app.js',
  'js/audio.js',
  'js/copy-brief.js',
  'js/engine.js',
  'js/focus.js',
  'js/hints.js',
  'js/lexicon.js',
  'js/library.js',
  'js/loop.js',
  'js/narrate.js',
  'js/pause-gates.js',
  'js/pgn-import.js',
  'js/scenic-phrases.js',
  'js/scenic.js',
  'js/scheduler.js',
  'js/travel-timing.js',
  'js/board-model.js',
  'js/haptics.js',
  'js/navigation-tones.js',
  'js/clock-ensemble.js',
  'js/march-shaping.js',
  'js/extras-spec.js',
  'js/pc-extras.js',
  'js/commentary-analysis.js',
  'js/commentary-variations.js',
  'js/commentary-bot.js',
  'js/commentary-ui.js',
  'js/speech.js',
  'js/synth.js',
  'js/uci.js',
  'js/weave.js',
  'js/wisdom.js',
  'js/presets.js',
  'js/great-clock.js',
  'js/sound-settings.js',
  'js/nudges.js',
  'js/daniel-moods.js',
  'js/serious-quotes.js',
  'js/murmurs.js',
  'data/games.json',
  'data/lexicon.json',
  'data/lexicon-custom.json',
  'data/little-book.json',
  'data/pause-gates.json',
  'data/serious-quotes.json',
  'data/jokes.json',
  'vendor/chess.js',
  'vendor/stockfish/stockfish-19-lite-single.js',
  'vendor/stockfish/stockfish-19-lite-single.wasm',
  'samples/equipment-on-walkie-button.mp3',
  'samples/equipment-off-walkie-beep.mp3',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('pretty-chess-') && key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// Cache first, so the app opens instantly and offline. A copy fetched from the
// network refreshes the cache in the background when there is a connection.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const lookup = request.mode === 'navigate' ? 'index.html' : request;
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(lookup, { ignoreSearch: true });
      const network = fetch(request).then((response) => {
        if (response.ok && request.mode !== 'navigate') cache.put(request, response.clone());
        return response;
      }).catch(() => null);
      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      const fresh = await network;
      return fresh || new Response('Offline, and this file is not stored yet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }),
  );
});
