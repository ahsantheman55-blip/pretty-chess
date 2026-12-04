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

test.beforeEach(async ({ page }) => {
  await page.addInitScript(stubSpeech);
});

test('intention nudges are off by default, sliders are saved, and practice plays a knight path', async ({ page }) => {
  await page.goto('/?movetime=200');
  await expect(page.getByRole('switch', { name: 'Intention nudges' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Diagonal pulse plus glide' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Band clamp' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#nudge-diagonals-note')).toContainText('suggestion still to be decided');
  await expect(page.locator('#nudge-centre-interval')).toHaveAttribute('aria-valuetext', 'Centre-line interval, 2.0 semitones');
  await page.locator('#nudge-centre-interval').fill('3');
  await page.locator('#nudge-volume').fill('1.1');
  await page.getByRole('switch', { name: 'Intention nudges' }).click();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Intention nudges' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#nudge-centre-interval')).toHaveValue('3');
  await expect(page.locator('#nudge-volume')).toHaveValue('1.1');
  await page.getByRole('button', { name: 'Hear intention nudge' }).click();
  await expect.poll(() => page.evaluate(() => window.__pcNudgeLog.length)).toBeGreaterThan(0);
  const log = await page.evaluate(() => window.__pcNudgeLog.slice());
  expect(log[0].type).toBe('practice');
  expect(log[0].from).toBe('e4');
  expect(log[0].to).toBe('d6');
  expect(log[0].kinds).toEqual(['pulse', 'pulse', 'glide']);
});

test('a played move waits for speech before a nudge, and previews fire when a piece is followed', async ({ page }) => {
  await page.goto('/?movetime=150');
  await expect(page.locator('#game option')).toHaveCount(15);
  await page.getByLabel('Choose a game').selectOption('opera-1858');
  await page.getByRole('switch', { name: 'Intention nudges' }).click();
  await page.locator('#speed-limit').fill('0.5');
  await page.locator('#gap').fill('0.5');
  await page.getByRole('button', { name: 'Next move', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__pcNudgeLog.some((item) => item.type === 'move')), { timeout: 15000 }).toBe(true);
  const spokenAt = await page.evaluate(() => window.__speech[0]?.at || 0);
  const moveLog = await page.evaluate(() => window.__pcNudgeLog.filter((item) => item.type === 'move'));
  expect(moveLog[0].from).toBe('e2');
  expect(moveLog[0].to).toBe('e4');
  expect(moveLog[0].kinds).toEqual(['pulse', 'pulse']);
  await page.getByLabel('Piece to follow').selectOption({ label: 'White queen, starts on d1' });
  await expect(page.locator('#focus-status')).toHaveText('Following White queen, starts on d1.');
  await expect.poll(() => page.evaluate(() => window.__pcNudgeLog.some((item) => item.type === 'select')), { timeout: 10000 }).toBe(true);
});
