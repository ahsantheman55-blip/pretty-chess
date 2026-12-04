// The offline games library, kept in IndexedDB on this device.
import { matchesQuery } from './pgn-import.js';

const DB_NAME = 'pretty-chess';
const STORE = 'games';

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function openLibrary(indexedDB = globalThis.indexedDB) {
  if (!indexedDB) return Promise.reject(new Error('This browser has no offline storage.'));
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains(STORE)) {
      const store = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      store.createIndex('white', 'white');
      store.createIndex('black', 'black');
      store.createIndex('event', 'event');
    }
  };
  return request(req).then((db) => createLibrary(db));
}

function createLibrary(db) {
  function tx(mode) {
    return db.transaction(STORE, mode).objectStore(STORE);
  }
  return {
    async addGames(records) {
      const transaction = db.transaction(STORE, 'readwrite');
      const store = transaction.objectStore(STORE);
      const stamp = Date.now();
      for (const record of records) store.add({ ...record, importedAt: stamp });
      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    },
    count() {
      return request(tx('readonly').count());
    },
    get(id) {
      return request(tx('readonly').get(id));
    },
    // Matching games in import order, a page at a time.
    search(query, { field = 'all', offset = 0, limit = 30 } = {}) {
      return new Promise((resolve, reject) => {
        const found = [];
        let skipped = 0;
        let total = 0;
        const cursorReq = tx('readonly').openCursor();
        cursorReq.onerror = () => reject(cursorReq.error);
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            resolve({ games: found, total });
            return;
          }
          const record = cursor.value;
          if (matchesQuery(record, query, field)) {
            total += 1;
            if (skipped < offset) skipped += 1;
            else if (found.length < limit) found.push(summary(record));
          }
          cursor.continue();
        };
      });
    },
    clear() {
      return request(tx('readwrite').clear());
    },
  };
}

function summary(record) {
  return {
    id: record.id,
    white: record.white,
    black: record.black,
    event: record.event,
    date: record.date,
    result: record.result,
    plies: record.plies,
  };
}
