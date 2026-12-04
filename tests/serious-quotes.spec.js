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

test('serious quotes controls are present, labelled and saved', async ({ page }) => {
  await page.goto('/?movetime=150');
  const toggle = page.getByRole('switch', { name: 'Serious quotes', exact: true });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  const mode = page.getByLabel('Serious quotes mode');
  await expect(mode).toHaveValue('engine');
  await mode.selectOption('random');

  const frequency = page.getByLabel('Serious quote frequency');
  await frequency.focus();
  await frequency.press('ArrowRight');
  await expect(frequency).toHaveAttribute('aria-valuetext', /Serious quote frequency, 7 of 10/);

  await page.reload();
  await expect(page.getByRole('switch', { name: 'Serious quotes', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByLabel('Serious quotes mode')).toHaveValue('random');
  await expect(page.getByLabel('Serious quote frequency')).toHaveValue('7');
});

test('hear a serious quote reads one quote with its numeric id', async ({ page }) => {
  await page.goto('/?movetime=150');
  await page.getByRole('button', { name: 'Hear a serious quote' }).click();
  await expect.poll(() => page.evaluate(() => window.__spoken.length)).toBeGreaterThan(0);
  const spoken = await page.evaluate(() => window.__spoken.slice());
  expect(spoken[0].length).toBeGreaterThan(30);
  await expect(page.locator('#serious-now')).toContainText(/Number \d{8}/);
});
