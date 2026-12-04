import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ENGINE_STATES, createQuotePicker, stateCodeOf } from '../js/serious-quotes.js';

const data = JSON.parse(readFileSync(new URL('../data/serious-quotes.json', import.meta.url), 'utf8'));
const quotes = data.quotes;

test('app subset has quotes, each with an 8-digit numeric id', () => {
  assert.ok(quotes.length >= 500, `only ${quotes.length} quotes`);
  for (const q of quotes) {
    assert.match(q.id, /^\d{8}$/, q.id);
    assert.ok(q.text && q.text.length > 10);
    assert.ok(q.author);
  }
});

test('ids are unique and their leading digits are known engine-state codes', () => {
  const ids = new Set(quotes.map((q) => q.id));
  assert.equal(ids.size, quotes.length);
  const codes = new Set(ENGINE_STATES.map((s) => s.code));
  for (const q of quotes) assert.ok(codes.has(stateCodeOf(q.id)), q.id);
});

test('every engine-state category has a pool of at least 40 quotes in the app', () => {
  const picker = createQuotePicker({ quotes });
  for (const s of ENGINE_STATES) {
    assert.ok(picker.poolSize(s.code) >= 40, `${s.code} ${s.name}: ${picker.poolSize(s.code)}`);
  }
});

test('the random pool covers the whole app subset', () => {
  const picker = createQuotePicker({ quotes });
  assert.equal(picker.poolSize('12'), quotes.length);
});

test('texts have no em dashes and no Gutenberg boilerplate', () => {
  for (const q of quotes) {
    assert.ok(!q.text.includes('\u2014'), q.id);
    assert.ok(!/project gutenberg/i.test(q.text), q.id);
  }
});
