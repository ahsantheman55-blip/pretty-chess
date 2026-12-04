import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SNAPSHOT, PRESETS, PRESET_MINE, applyPreset, presetById } from '../js/presets.js';
import { FULL_DEPTH, goCommand } from '../js/sound-settings.js';
import { readFileSync } from 'node:fs';

const KEYS = Object.keys(DEFAULT_SNAPSHOT);

test('there are at least five trippy presets, each setting every slider, plus Back to my settings', () => {
  assert.ok(PRESETS.length >= 5);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="sound-preset"/);
  assert.match(html, />Back to my settings</);
  for (const preset of PRESETS) {
    assert.ok(preset.name && preset.description);
    assert.doesNotMatch(`${preset.name} ${preset.description}`, /\u2014/);
    for (const key of KEYS) {
      assert.notEqual(preset.values[key], undefined, `${preset.id} missing ${key}`);
    }
    assert.match(html, new RegExp(`value="${preset.id}"`));
    assert.match(html, new RegExp(preset.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

test('at least one preset uses a very shallow engine search of 2 or 3 plies', () => {
  const shallow = PRESETS.filter((preset) => preset.values.engineDepth <= 3);
  assert.ok(shallow.length >= 1);
  assert.ok(shallow.some((preset) => preset.id === 'oracle-at-two-plies' && preset.values.engineDepth === 2));
  assert.equal(goCommand({ depth: 2, moveTime: 700 }), 'go depth 2');
});

test('applying a preset moves every slider, and Back to my settings restores the snapshot', () => {
  const mine = { ...DEFAULT_SNAPSHOT, drumSize: 0.2, engineDepth: 16, tickSpeed: 0.1, greatClockOn: false };
  const oracle = presetById('oracle-at-two-plies');
  const after = applyPreset(mine, oracle.values);
  assert.equal(after.engineDepth, 2);
  assert.equal(after.drumSize, oracle.values.drumSize);
  assert.equal(after.tickSpeed, oracle.values.tickSpeed);
  assert.equal(after.greatClockOn, true);
  const restored = applyPreset(after, mine);
  assert.deepEqual(
    KEYS.reduce((acc, key) => ({ ...acc, [key]: restored[key] }), {}),
    KEYS.reduce((acc, key) => ({ ...acc, [key]: mine[key] }), {}),
  );
  assert.equal(PRESET_MINE, 'mine');
  assert.equal(DEFAULT_SNAPSHOT.engineDepth, FULL_DEPTH);
});

test('the drum, tick, great clock and depth controls are real range sliders', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of ['drum-size', 'drum-bass', 'drum-volume', 'drum-velocity', 'tick-speed', 'tick-volume', 'great-clock-volume', 'great-clock-sensitivity', 'pause-scale', 'engine-depth']) {
    assert.match(html, new RegExp(`id="${id}" type="range"`), id);
  }
  assert.match(html, /id="great-clock-switch"[^>]*role="switch"/);
  assert.match(html, /id="tempo-switch"/);
});
