// PGN import: split a file into games, check each one with chess.js, and turn the
// good ones into library records. Bad games are reported, never thrown.
import { Chess } from '../vendor/chess.js';

export const ACCEPTED_EXTENSIONS = ['.pgn', '.txt'];

export function acceptedFile(name) {
  const lower = String(name || '').toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext)) || !/\.[a-z0-9]+$/.test(lower);
}

// Split on each header block that follows movetext. A file without headers is one game.
export function splitPgn(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = clean.split('\n');
  const games = [];
  let current = [];
  let seenMoves = false;
  for (const line of lines) {
    const header = /^\s*\[\s*[A-Za-z0-9_]+\s+"/.test(line);
    if (header && seenMoves) {
      games.push(current.join('\n').trim());
      current = [];
      seenMoves = false;
    }
    if (!header && line.trim() && !line.trim().startsWith('%')) seenMoves = true;
    current.push(line);
  }
  const last = current.join('\n').trim();
  if (last) games.push(last);
  return games.filter(Boolean);
}

export function parseHeaders(text) {
  const headers = {};
  for (const match of String(text).matchAll(/^\s*\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]/gm)) {
    headers[match[1]] = match[2].replace(/\\(.)/g, '$1');
  }
  return headers;
}

function clean(value) {
  const text = String(value || '').trim();
  return text && text !== '?' && !/^[?.]+$/.test(text) ? text : '';
}

export function parseGame(text, index = 0, source = '') {
  const headers = parseHeaders(text);
  const chess = new Chess();
  try {
    chess.loadPgn(text, { strict: false });
  } catch (error) {
    return { ok: false, index, headers, error: plainError(error) };
  }
  const plies = chess.history().length;
  if (!plies) return { ok: false, index, headers, error: 'No moves were found.' };
  const white = clean(headers.White) || 'White';
  const black = clean(headers.Black) || 'Black';
  const event = clean(headers.Event);
  const date = clean(headers.Date).replace(/\.\?\?/g, '');
  const result = clean(headers.Result) || '*';
  const title = event ? `${white} against ${black}, ${event}` : `${white} against ${black}`;
  return {
    ok: true,
    index,
    record: {
      title,
      white,
      black,
      event,
      site: clean(headers.Site),
      date,
      round: clean(headers.Round),
      result,
      eco: clean(headers.ECO),
      opening: clean(headers.Opening),
      tags: headers,
      plies,
      pgn: text,
      source,
      where: [event, clean(headers.Site), date].filter(Boolean).join(', ') || 'Imported game',
      label: [white, 'against', black, event ? `, ${event}` : '', date ? `, ${date.slice(0, 4)}` : ''].join(' ').replace(/ ,/g, ','),
    },
  };
}

function plainError(error) {
  const message = String(error?.message || error || 'The game could not be read.');
  return message.length > 160 ? `${message.slice(0, 157)}...` : message;
}

// Parse many games without freezing the page: yields to the browser every batch.
export async function importPgnText(text, { source = '', batch = 50, onProgress = () => {}, onGames = async () => {} } = {}) {
  const chunks = splitPgn(text);
  const bad = [];
  let good = 0;
  for (let start = 0; start < chunks.length; start += batch) {
    const records = [];
    for (let index = start; index < Math.min(chunks.length, start + batch); index += 1) {
      const parsed = parseGame(chunks[index], index + 1, source);
      if (parsed.ok) records.push(parsed.record);
      else bad.push({ index: parsed.index, white: parsed.headers.White || '', black: parsed.headers.Black || '', error: parsed.error });
    }
    if (records.length) await onGames(records);
    good += records.length;
    onProgress({ done: Math.min(chunks.length, start + batch), total: chunks.length, good, bad: bad.length });
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  }
  return { total: chunks.length, good, bad };
}

// Simple search over the fields a listener would ask about.
export function matchesQuery(record, query, field = 'all') {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  let haystack;
  if (field === 'players') haystack = `${record.white} ${record.black}`;
  else if (field === 'event') haystack = `${record.event} ${record.site} ${record.date} ${record.round}`;
  else if (field === 'tags') haystack = Object.entries(record.tags || {}).map(([key, value]) => `${key} ${value}`).join(' ');
  else haystack = `${record.white} ${record.black} ${record.event} ${record.site} ${record.date} ${record.eco} ${record.opening} ${record.result} ${Object.values(record.tags || {}).join(' ')}`;
  haystack = haystack.toLowerCase();
  return words.every((word) => haystack.includes(word));
}
