import { expect, test } from '@playwright/test';

const stubSpeech = () => {
  const spoken = [];
  window.__spoken = spoken;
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

test('the serious quotes per joke slider and the library switches are labelled and saved', async ({ page }) => {
  const libraryRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('/serious-library/')) libraryRequests.push(request.url());
  });
  await page.goto('/?movetime=150');
  const ratio = page.getByLabel('Serious quotes per joke');
  await expect(ratio).toHaveAttribute('min', '3');
  await expect(ratio).toHaveAttribute('max', '6');
  await expect(ratio).toHaveValue('4');
  await expect(ratio).toHaveAttribute('aria-valuetext', 'Serious quotes per joke, 4');
  await ratio.focus();
  await ratio.press('ArrowRight');
  await expect(ratio).toHaveAttribute('aria-valuetext', 'Serious quotes per joke, 5');

  const jokes = page.getByRole('switch', { name: 'Jokes from the joke book', exact: true });
  await expect(jokes).toHaveAttribute('aria-checked', 'false');
  await jokes.click();
  const full = page.getByRole('switch', { name: 'Use the full serious quotes library', exact: true });
  await expect(full).toHaveAttribute('aria-checked', 'false');
  expect(libraryRequests.length, 'the full library is not fetched until switched on').toBe(0);
  await full.click();
  await expect(page.locator('#serious-library-status')).toContainText(/29,735 quotes/, { timeout: 60000 });
  expect(libraryRequests.length).toBeGreaterThan(1);

  await page.reload();
  await expect(page.getByLabel('Serious quotes per joke')).toHaveValue('5');
  await expect(page.getByRole('switch', { name: 'Jokes from the joke book', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Use the full serious quotes library', exact: true })).toHaveAttribute('aria-checked', 'true');
});

test('with jokes on, every fourth item from Hear a serious quote is a joke at the default ratio', async ({ page }) => {
  await page.goto('/?movetime=150');
  await page.getByRole('switch', { name: 'Jokes from the joke book', exact: true }).click();
  const hear = page.getByRole('button', { name: 'Hear a serious quote' });
  const status = page.locator('#serious-now');
  const kinds = [];
  for (let i = 0; i < 10; i += 1) {
    await hear.click();
    await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBeGreaterThanOrEqual(i + 1);
    const text = await status.textContent();
    kinds.push(/a joke from the joke book/.test(text) ? 'j' : 's');
  }
  expect(kinds.join('')).toBe('ssssjssssj');
});
