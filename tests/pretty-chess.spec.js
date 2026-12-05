import { expect, test } from '@playwright/test';

const stubSpeech = () => {
  const spoken = [];
  window.__spoken = spoken;
  window.__speech = [];
  const voices = [{ name: 'Daniel', lang: 'en-GB', default: true, localService: true, voiceURI: 'Daniel' }];
  function Utterance(text) {
    this.text = text || '';
    this.lang = '';
    this.rate = 1;
    this.volume = 1;
    this.voice = null;
    this.onend = null;
    this.onerror = null;
  }
  window.SpeechSynthesisUtterance = Utterance;
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => voices,
    speak(utterance) {
      spoken.push(utterance.text);
      window.__speech.push({ text: utterance.text, at: performance.now(), rate: utterance.rate, volume: utterance.volume });
      synth.speaking = true;
      queueMicrotask(() => {
        synth.speaking = false;
        if (typeof utterance.onend === 'function') utterance.onend();
      });
    },
    cancel() { synth.speaking = false; synth.pending = false; },
    pause() {},
    resume() {},
    addEventListener(type, listener) { if (type === 'voiceschanged') queueMicrotask(() => listener()); },
    removeEventListener() {},
  };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
};

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  return errors;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(stubSpeech);
});

test('loads with no console errors, word hoard and pause gates on', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?movetime=200');
  await expect(page.getByRole('heading', { level: 1, name: 'Pretty Chess' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Word hoard' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Pause gates' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Copy whole brief' })).toBeVisible();
  await expect(page.locator('#gate-practice option')).toHaveCount(13);
  await expect(page.locator('#library-status')).not.toHaveText('Checking the library.');
  await page.getByRole('button', { name: 'Hear pause gate' }).click();
  await page.waitForTimeout(500);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('speech rate, Daniel volume, sound volume, mood and switches are saved', async ({ page }) => {
  await page.goto('/?movetime=200');
  await page.locator('#rate').fill('1.2');
  await page.locator('#volume').fill('0.6');
  await page.locator('#sound-volume').fill('1.3');
  await page.getByLabel('Wisdom mood').selectOption('wry');
  await page.getByRole('switch', { name: 'Piano names the file' }).click();
  await page.getByRole('switch', { name: 'Word hoard' }).click();
  await page.reload();
  await expect(page.locator('#rate')).toHaveValue('1.2');
  await expect(page.locator('#rate')).toHaveAttribute('aria-valuetext', '1.2 times');
  await expect(page.locator('#volume')).toHaveValue('0.6');
  await expect(page.locator('#volume')).toHaveAttribute('aria-valuetext', '60 percent');
  await expect(page.locator('#sound-volume')).toHaveValue('1.3');
  await expect(page.getByLabel('Wisdom mood')).toHaveValue('wry');
  await expect(page.getByRole('switch', { name: 'Piano names the file' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Word hoard' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#game option')).toHaveCount(15);
  await page.getByRole('button', { name: 'Next move', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__speech.at(-1)?.volume)).toBeCloseTo(0.6);
  expect(await page.evaluate(() => window.__speech.at(-1).rate)).toBeCloseTo(1.2);
});

test('the hint ladder climbs one rung per tap and announces each through aria-live', async ({ page }) => {
  await page.goto('/?movetime=200');
  await expect(page.locator('#game option')).toHaveCount(15);
  const status = page.locator('#hint-status');
  await expect(status).toHaveAttribute('aria-live', 'polite');
  const next = page.getByRole('button', { name: 'Next move', exact: true });
  for (let step = 0; step < 4; step += 1) await next.click();
  await expect(page.locator('#engine-note')).toHaveAttribute('data-eval-state', 'ready', { timeout: 45000 });
  const hint = page.getByRole('button', { name: 'Hint', exact: true });
  await hint.click();
  await expect(status).toContainText('Hint 1 of 4');
  await hint.click();
  await expect(status).toContainText('Hint 2 of 4. The square is');
  await hint.click();
  await expect(status).toContainText('Hint 3 of 4.');
  await expect(status).toContainText('says:');
  await hint.click();
  await expect(status).toContainText('Hint 4 of 4. Look towards');
  await hint.click();
  await expect(status).toContainText('That is all the hints');
  await expect(status).not.toContainText("Stockfish's choice");
  await page.getByRole('button', { name: 'Tell me the move' }).click();
  await expect(status).toContainText(/Stockfish's choice here is|Stockfish has not finished/);
});

test('wisdom plays in a loop with about two seconds and the signature chime between quotes', async ({ page }) => {
  await page.goto('/?movetime=200');
  await expect(page.locator('#game option')).toHaveCount(15);
  await page.getByLabel('Wisdom mood').selectOption('calm');
  await page.getByRole('button', { name: 'Play wisdom' }).click();
  await expect.poll(() => page.evaluate(() => window.__speech.length), { timeout: 15000 }).toBeGreaterThanOrEqual(3);
  await page.getByRole('button', { name: 'Stop wisdom' }).click();
  const speech = await page.evaluate(() => window.__speech.slice(0, 3));
  const gaps = [speech[1].at - speech[0].at, speech[2].at - speech[1].at];
  for (const gap of gaps) {
    expect(gap).toBeGreaterThan(1800);
    expect(gap).toBeLessThan(2600);
  }
  expect(new Set(speech.map((item) => item.text)).size).toBe(3);
  const log = await page.evaluate(() => window.__pcGateLog.slice());
  expect(log.filter((id) => id === 'wisdom-between-quotes').length).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#wisdom-now')).toHaveText('Wisdom stopped.');
});

test('in a game, the opening e4 does not pause and the next moves fire their gates', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?movetime=150');
  await expect(page.locator('#game option')).toHaveCount(15);
  await page.getByLabel('Choose a game').selectOption('opera-1858');
  await page.locator('#speed-limit').fill('0.5');
  await page.locator('#gap').fill('0.5');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__pcGateLog.length), { timeout: 30000 }).toBeGreaterThanOrEqual(3);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const log = await page.evaluate(() => window.__pcGateLog.slice());
  expect(log[0]).toBe('opening-pawn-double-step');
  expect(log).toContain('pawns-bump');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('following the white queen: other moves are brief, the queen gets more', async ({ page }) => {
  await page.goto('/?movetime=150');
  await expect(page.locator('#game option')).toHaveCount(15);
  await page.getByLabel('Choose a game').selectOption('opera-1858');
  await page.getByLabel('Piece to follow').selectOption({ label: 'White queen, starts on d1' });
  await expect(page.locator('#focus-status')).toHaveText('Following White queen, starts on d1.');
  const next = page.getByRole('button', { name: 'Next move', exact: true });
  for (let step = 0; step < 9; step += 1) await next.click();
  const spoken = await page.evaluate(() => window.__spoken.join('\n'));
  expect(spoken).toContain('Black: pawn to e5');
  expect(spoken).toContain('Move 5, White: queen takes f3');
  await page.getByRole('button', { name: 'Where is my piece?' }).click();
  await expect(page.locator('#focus-status')).toHaveText('Your piece, the white queen, is on f3.');
});

test('PGN import from a file and from pasted text, with search and offline storage', async ({ page }) => {
  await page.goto('/?movetime=200');
  await expect(page.locator('#library-status')).not.toHaveText('Checking the library.');
  await page.getByLabel('Import a PGN file').setInputFiles('tests/fixtures/sample-games.pgn');
  await expect(page.locator('#library-status')).toContainText('Imported 4 games. 1 could not be read', { timeout: 15000 });
  await expect(page.locator('#import-problems')).toContainText('Game 3, Nobody against Somebody');
  await page.getByLabel('Search your games').fill('morphy');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('#library-status')).toHaveText('1 games found. Showing 1.');
  await page.getByLabel('Search in').selectOption('event');
  await page.getByLabel('Search your games').fill('batley');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const result = page.getByRole('button', { name: /^Ahsan against Work Mate/ });
  await expect(result).toBeVisible();
  await result.click();
  await expect(page.locator('#status')).toContainText('Loaded Ahsan against Work Mate, Club night');
  await page.getByLabel('Or paste PGN text').fill('[White "Pasted"]\n[Black "Game"]\n\n1. d4 d5 2. c4 *');
  await page.getByRole('button', { name: 'Import pasted games' }).click();
  await expect(page.locator('#library-status')).toContainText('Imported 1 games.');
  await expect(page.locator('#library-status')).toContainText('5 games in your library.');
  await page.reload();
  await expect(page.locator('#library-status')).toHaveText('5 games in your library.');
});

test('the whole app works offline once it has been opened', async ({ page, context }) => {
  const errors = watchErrors(page);
  await page.goto('/?movetime=200');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Pretty Chess' })).toBeVisible();
  await expect(page.locator('#game option')).toHaveCount(15);
  const book = await page.evaluate(() => fetch('data/little-book.json').then((response) => response.json()).then((data) => data.segments.length));
  expect(book).toBe(315);
  await page.getByRole('button', { name: 'Next move', exact: true }).click();
  await expect(page.locator('#engine-note')).toHaveAttribute('data-eval-state', 'ready', { timeout: 45000 });
  await context.setOffline(false);
  expect(errors.filter((text) => !/Failed to load resource/.test(text)), errors.join('\n')).toEqual([]);
});

test('drum, tick, great clock and depth sliders are saved with spoken values', async ({ page }) => {
  await page.goto('/?movetime=200');
  await page.locator('#drum-size').fill('1');
  await page.locator('#drum-bass').fill('1');
  await page.locator('#tick-speed').fill('0.2');
  await page.locator('#great-clock-sensitivity').fill('0.8');
  await page.locator('#engine-depth').fill('3');
  await page.locator('#travel-pace').fill('8');
  await expect(page.locator('#drum-size')).toHaveAttribute('aria-valuetext', 'Drum size, very large');
  await expect(page.locator('#travel-pace')).toHaveAttribute('aria-valuetext', 'Travel pace, 8 seconds for a seven-square crossing');
  await expect(page.locator('#drum-bass')).toHaveAttribute('aria-valuetext', 'Bass amount, full');
  await expect(page.locator('#engine-depth')).toHaveAttribute('aria-valuetext', '3 plies, about one and a half moves');
  await page.getByRole('switch', { name: 'Great clock', exact: true }).click();
  await page.reload();
  await expect(page.locator('#drum-size')).toHaveValue('1');
  await expect(page.locator('#drum-bass')).toHaveValue('1');
  await expect(page.locator('#tick-speed')).toHaveValue('0.2');
  await expect(page.locator('#great-clock-sensitivity')).toHaveValue('0.8');
  await expect(page.locator('#engine-depth')).toHaveValue('3');
  await expect(page.locator('#travel-pace')).toHaveValue('8');
  await expect(page.getByRole('switch', { name: 'Great clock', exact: true })).toHaveAttribute('aria-checked', 'true');
});

test('looping to the next master game does not repeat the intro Daniel just spoke', async ({ page }) => {
  await page.goto('/?movetime=150');
  await expect(page.locator('#game option')).toHaveCount(15);
  await page.getByLabel('Choose a game').selectOption('opera-1858');
  await expect(page.getByRole('switch', { name: 'Scenic commentary', exact: true })).toHaveAttribute('aria-checked', 'false');
  const next = page.getByRole('button', { name: 'Next move', exact: true });
  for (let step = 0; step < 50; step += 1) {
    const text = await page.locator('#move-count').textContent();
    if (/\bEnd\./.test(text || '')) break;
    await next.click();
  }
  await expect(page.locator('#move-count')).toContainText('End.');
  await page.locator('#speed-limit').fill('0.5');
  await page.locator('#gap').fill('0.5');
  await page.getByRole('switch', { name: 'Endless loop', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Endless loop', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.evaluate(() => {
    window.__spoken.length = 0;
    window.__speech.length = 0;
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByLabel('Choose a game')).toHaveValue('lasker-bauer-1889', { timeout: 15000 });
  await expect.poll(() => page.evaluate(() => window.__spoken.some((line) => /pawn to f4/i.test(line))), { timeout: 10000 }).toBe(true);
  const spoken = await page.evaluate(() => window.__spoken.slice());
  const transition = spoken.find((line) => /Next game:/.test(line));
  expect(transition).toMatch(/Emanuel Lasker against Johann Bauer/);
  expect(transition).toMatch(/Lasker against Bauer/);
  const introRepeats = spoken.filter((line) => /Lasker against Bauer/.test(line) && /Emanuel Lasker against Johann Bauer/.test(line));
  expect(introRepeats, spoken.join('\n')).toHaveLength(1);
});

test('a preset moves every slider and Back to my settings restores them', async ({ page }) => {
  await page.goto('/?movetime=200');
  await page.locator('#drum-size').fill('0.2');
  await page.locator('#engine-depth').fill('16');
  await expect(page.locator('#engine-depth')).toHaveValue('16');
  await page.getByLabel('Sound preset').selectOption('oracle-at-two-plies');
  await expect(page.locator('#preset-status')).toContainText('Oracle at two plies');
  await expect(page.locator('#engine-depth')).toHaveValue('2');
  await expect(page.locator('#drum-size')).not.toHaveValue('0.2');
  await expect(page.getByRole('switch', { name: 'Great clock', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.getByLabel('Sound preset').selectOption('mine');
  await expect(page.locator('#preset-status')).toHaveText('Your own settings are back.');
  await expect(page.locator('#drum-size')).toHaveValue('0.2');
  await expect(page.locator('#engine-depth')).toHaveValue('16');
});
