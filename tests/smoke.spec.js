import { expect, test } from '@playwright/test';

test('steps through a game and receives Stockfish evaluations', async ({ page }) => {
  test.setTimeout(90000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.addInitScript(() => {
    const spoken = [];
    window.__spoken = spoken;
    const voices = [{ name: 'Daniel', lang: 'en-GB', default: true, localService: true, voiceURI: 'Daniel' }];
    function Utterance(text) {
      this.text = text || '';
      this.lang = '';
      this.rate = 1;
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
        synth.speaking = true;
        queueMicrotask(() => {
          synth.speaking = false;
          if (typeof utterance.onend === 'function') utterance.onend();
        });
      },
      cancel() {
        synth.speaking = false;
        synth.pending = false;
      },
      pause() {},
      resume() {},
      addEventListener(type, listener) {
        if (type === 'voiceschanged') queueMicrotask(() => listener());
      },
      removeEventListener() {},
    };
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      get: () => synth,
    });
  });

  await page.setViewportSize({ width: 414, height: 896 });
  await page.goto('/?movetime=200');

  await expect(page.getByRole('heading', { level: 1, name: 'Pretty Chess' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous move', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next move', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restart', exact: true })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Daniel voice', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Endless loop', exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Drum squares', exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Military drums', exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('slider', { name: 'Speed limit', exact: true })).toHaveAttribute('aria-valuetext', '2.0 seconds');
  await expect(page.getByRole('slider', { name: 'Travel pace', exact: true })).toHaveAttribute('aria-valuetext', 'Travel pace, 6 seconds for a seven-square crossing');
  await expect(page.getByRole('button', { name: 'Where am I?', exact: true })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Speech rate', exact: true })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Pause between moves', exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Say the evaluation number' })).toBeVisible();
  await expect(page.locator('#status')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('#voice-line')).toContainText('Daniel');

  const scenic = page.getByRole('switch', { name: 'Scenic commentary', exact: true });
  await expect(scenic).toHaveAttribute('aria-checked', 'false');
  await expect(scenic).toBeEnabled();
  await scenic.click();
  await expect(scenic).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Scenic commentary', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('switch', { name: 'Scenic commentary', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Scenic commentary', exact: true })).toHaveAttribute('aria-checked', 'false');

  const playBox = await page.getByRole('button', { name: 'Play', exact: true }).boundingBox();
  expect(playBox.height).toBeGreaterThanOrEqual(44);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(overflow).toBe(false);
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(false);

  const wasm = await page.request.get('/vendor/stockfish/stockfish-19-lite-single.wasm');
  expect(wasm.headers()['content-type'] || '').toContain('application/wasm');

  await expect(page.locator('#game option')).toHaveCount(15);
  await page.getByLabel('Choose a game').selectOption('opera-1858');

  const next = page.getByRole('button', { name: 'Next move', exact: true });
  for (let step = 0; step < 4; step += 1) await next.click();
  await expect(page.locator('#current-move')).toContainText('Move 2, Black');

  const note = page.locator('#engine-note');
  await expect(note).toHaveAttribute('data-eval-state', 'ready', { timeout: 45000 });
  const cp = await note.getAttribute('data-white-cp');
  const mate = await note.getAttribute('data-mate');
  expect(cp !== null || mate !== null).toBe(true);
  if (cp !== null) expect(Number.isFinite(Number(cp))).toBe(true);
  expect(Number(await note.getAttribute('data-depth'))).toBeGreaterThan(0);
  expect(await note.getAttribute('data-best-move')).toMatch(/^[a-h][1-8][a-h][1-8]/);

  await page.screenshot({ path: '/tmp/mgr-iphone.png', fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
  await page.screenshot({ path: '/tmp/mgr-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 414, height: 896 });

  const spokenBefore = await page.evaluate(() => window.__spoken.slice());
  expect(spokenBefore.some((line) => line.includes('Move 1, White'))).toBe(true);

  const voiceSwitch = page.getByRole('switch', { name: 'Daniel voice', exact: true });
  await voiceSwitch.click();
  await expect(voiceSwitch).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#scenic-note')).toHaveText('Applies when Daniel is on.');
  await expect(page.getByRole('switch', { name: 'Scenic commentary', exact: true })).toBeEnabled();
  const spokenCount = await page.evaluate(() => window.__spoken.length);
  await next.click();
  await expect(page.locator('#status')).toContainText('Move 3, White');
  expect(await page.evaluate(() => window.__spoken.length)).toBe(spokenCount);

  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.locator('#current-move')).toHaveText('No move yet.');

  expect(errors, errors.join('\n')).toEqual([]);
});
