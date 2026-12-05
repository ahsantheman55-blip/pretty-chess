import { expect, test } from '@playwright/test';

const stub = ({ vibrate }) => {
  window.__spoken = [];
  window.__speech = [];
  const synth = {
    speaking: false, pending: false, paused: false,
    getVoices: () => [{ name: 'Daniel', lang: 'en-GB', default: true, localService: true, voiceURI: 'Daniel' }],
    speak(u) { window.__spoken.push(u.text); queueMicrotask(() => u.onend && u.onend()); },
    cancel() {}, pause() {}, resume() {},
    addEventListener(type, l) { if (type === 'voiceschanged') queueMicrotask(() => l()); },
    removeEventListener() {},
  };
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
  window.__vibrations = [];
  if (vibrate) {
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern) => { window.__vibrations.push(pattern); return true; } });
  } else {
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: undefined });
  }
};

const withVibrate = (vibrate) => async ({ page }) => page.addInitScript(stub, { vibrate });

test.describe('with vibration', () => {
  test.beforeEach(withVibrate(true));

  test('everything new is off by default, labelled, and the explorer is hidden', async ({ page }) => {
    await page.goto('/?movetime=200');
    for (const name of ['Board explorer', 'Touch haptics', 'Navigation tones', 'Nightfire clock ensemble', 'March shaping and knight leap']) {
      await expect(page.getByRole('switch', { name, exact: true })).toHaveAttribute('aria-checked', 'false');
    }
    await expect(page.locator('#explorer-board')).toBeHidden();
    await expect(page.getByRole('slider', { name: 'Base frequency', exact: true })).toHaveAttribute('aria-valuetext', 'Base frequency, 200 hertz');
    await expect(page.getByRole('slider', { name: 'Step between files', exact: true })).toHaveAttribute('aria-valuetext', 'Step between files, 100 hertz');
    await expect(page.getByRole('slider', { name: 'Urgency threshold', exact: true })).toHaveAttribute('aria-valuetext', /40 percent of the time is left/);
    await expect(page.getByRole('slider', { name: 'March knock drop', exact: true })).toHaveAttribute('aria-valuetext', 'March knock drop, 4 decibels');
    await expect(page.locator('#haptics-note')).toContainText('can vibrate');
    expect(await page.evaluate(() => window.__pcExtrasLog.length)).toBe(0);
  });

  test('the explorer is a labelled grid; arrow keys move, play tones and vibrate', async ({ page }) => {
    await page.goto('/?movetime=200');
    await page.getByRole('switch', { name: 'Board explorer', exact: true }).click();
    await page.getByRole('switch', { name: 'Touch haptics', exact: true }).click();
    await page.getByRole('switch', { name: 'Navigation tones', exact: true }).click();
    await expect(page.locator('#explorer-board')).toBeVisible();
    await expect(page.getByRole('gridcell', { name: 'e1, white king', exact: true })).toBeVisible();
    await expect(page.getByRole('gridcell', { name: 'e4, empty', exact: true })).toBeVisible();
    await page.getByRole('gridcell', { name: 'e4, empty', exact: true }).focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByRole('gridcell', { name: 'e5, empty', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('gridcell', { name: 'f5, empty', exact: true })).toBeFocused();
    const log = await page.evaluate(() => window.__pcExtrasLog.slice());
    const up = log.find((entry) => entry.square === 'e5');
    expect(up.tones.filter((t) => t.role === 'pulse').length).toBeGreaterThanOrEqual(3);
    expect(up.tones.every((t) => t.role !== 'pulse' || t.direction === 'up')).toBe(true);
    expect(up.tones.find((t) => t.role === 'file').hz).toBe(600);
    expect(log.find((entry) => entry.square === 'f5').tones.find((t) => t.role === 'file').hz).toBe(700);
    const vibrations = await page.evaluate(() => window.__vibrations.slice());
    expect(vibrations.length).toBeGreaterThanOrEqual(3);
    // a knight on the first rank is two pulses
    await page.getByRole('gridcell', { name: 'b1, white knight', exact: true }).focus();
    const knight = await page.evaluate(() => window.__vibrations.at(-1));
    expect(knight.length).toBe(3);
    await page.getByRole('gridcell', { name: 'd1, white queen', exact: true }).focus();
    expect(await page.evaluate(() => window.__vibrations.at(-1).length)).toBe(9);
    await page.getByRole('button', { name: 'Test vibration' }).click();
    expect((await page.evaluate(() => window.__vibrations.length))).toBeGreaterThan(4);
  });

  test('the explorer follows the game position', async ({ page }) => {
    await page.goto('/?movetime=150');
    await expect(page.locator('#game option')).toHaveCount(15);
    await page.getByLabel('Choose a game').selectOption('opera-1858');
    await page.getByRole('switch', { name: 'Board explorer', exact: true }).click();
    await page.getByRole('button', { name: 'Next move', exact: true }).click();
    await expect(page.getByRole('gridcell', { name: 'e4, white pawn', exact: true })).toBeVisible();
    await expect(page.getByRole('gridcell', { name: 'e2, empty', exact: true })).toBeVisible();
  });

  test('sliders speak their values and are remembered', async ({ page }) => {
    await page.goto('/?movetime=200');
    await page.locator('#tone-base').fill('250');
    await page.locator('#haptic-strength').fill('2');
    await page.locator('#ensemble-volume').fill('1');
    await page.getByRole('switch', { name: 'Nightfire clock ensemble', exact: true }).click();
    await expect(page.locator('#tone-base')).toHaveAttribute('aria-valuetext', 'Base frequency, 250 hertz');
    await expect(page.locator('#haptic-strength')).toHaveAttribute('aria-valuetext', 'Haptic strength, 200 percent');
    await page.reload();
    await expect(page.locator('#tone-base')).toHaveValue('250');
    await expect(page.locator('#haptic-strength')).toHaveValue('2');
    await expect(page.locator('#ensemble-volume')).toHaveValue('1');
    await expect(page.getByRole('switch', { name: 'Nightfire clock ensemble', exact: true })).toHaveAttribute('aria-checked', 'true');
  });

  test('the ensemble demo thickens as the clock runs low', async ({ page }) => {
    await page.goto('/?movetime=200');
    await page.locator('#ensemble-threshold').fill('90');
    await page.getByRole('button', { name: 'Hear the ensemble' }).click();
    await expect.poll(() => page.evaluate(() => window.__pcEnsembleLog?.remaining ?? 99), { timeout: 5000 }).toBeLessThan(15);
    const early = await page.evaluate(() => window.__pcEnsembleLog.density);
    await expect.poll(() => page.evaluate(() => window.__pcEnsembleLog.remaining), { timeout: 20000 }).toBeLessThan(4);
    const late = await page.evaluate(() => window.__pcEnsembleLog.density);
    expect(late).toBeGreaterThan(early);
    await expect(page.locator('#ensemble-status')).toContainText('seconds left');
  });
});

test.describe('without vibration (iPhone Safari)', () => {
  test.beforeEach(withVibrate(false));

  test('a labelled note replaces haptics and nothing fails', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/?movetime=200');
    await expect(page.locator('#haptics-note')).toContainText('iPhone Safari has no vibration support');
    await page.getByRole('switch', { name: 'Board explorer', exact: true }).click();
    await page.getByRole('switch', { name: 'Touch haptics', exact: true }).click();
    await page.getByRole('gridcell', { name: 'e1, white king', exact: true }).focus();
    await page.getByRole('button', { name: 'Test vibration' }).click();
    await expect(page.locator('#status')).toContainText('cannot vibrate');
    const entry = await page.evaluate(() => window.__pcExtrasLog.at(-1));
    expect(entry.vibrated).toBe(false);
    expect(errors).toEqual([]);
  });
});
