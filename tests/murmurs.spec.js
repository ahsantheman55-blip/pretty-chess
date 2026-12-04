import { expect, test } from '@playwright/test';

// Speech stub that records each utterance with its volume, and lets a test hold
// Daniel's speech open so murmur timing can be checked.
const stubSpeech = () => {
  const spoken = [];
  window.__spoken = spoken;
  window.__speech = [];
  window.__holdSpeech = false;
  window.__releaseSpeech = () => {};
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
      window.__speech.push({ text: utterance.text, at: performance.now(), volume: utterance.volume, lang: utterance.lang });
      synth.speaking = true;
      const end = () => {
        synth.speaking = false;
        if (typeof utterance.onend === 'function') utterance.onend();
      };
      if (window.__holdSpeech) {
        const previous = window.__releaseSpeech;
        window.__releaseSpeech = () => { previous(); end(); };
      } else {
        queueMicrotask(end);
      }
    },
    cancel() {
      synth.speaking = false;
      synth.pending = false;
      window.__releaseSpeech = () => {};
    },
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

test('speech packs and engine murmur controls are labelled, have defaults, and are saved', async ({ page }) => {
  await page.goto('/?movetime=150');
  const packs = page.getByRole('switch', { name: 'Speech packs', exact: true });
  await expect(packs).toHaveAttribute('aria-checked', 'true');
  await expect(packs).toHaveAttribute('aria-describedby', 'speech-packs-note');
  await packs.click();
  await expect(packs).toHaveAttribute('aria-checked', 'false');

  const murmurs = page.getByRole('switch', { name: 'Quiet engine murmurs', exact: true });
  await expect(murmurs).toHaveAttribute('aria-checked', 'true');

  const volume = page.getByLabel('Engine murmur volume');
  await expect(volume).toHaveValue('0.25');
  await expect(volume).toHaveAttribute('aria-valuetext', 'Engine murmur volume, 25 percent');
  await volume.focus();
  await volume.press('ArrowRight');
  await expect(volume).toHaveAttribute('aria-valuetext', 'Engine murmur volume, 30 percent');

  const frequency = page.getByLabel('Engine murmur frequency');
  await expect(frequency).toHaveValue('4');
  await expect(frequency).toHaveAttribute('aria-valuetext', 'Engine murmur frequency, 4 of 10, now and then, about one every 22 seconds');
  await frequency.focus();
  await frequency.press('ArrowLeft');
  await expect(frequency).toHaveAttribute('aria-valuetext', /^Engine murmur frequency, 3 of 10, now and then/);

  // The existing Daniel controls are unchanged.
  await expect(page.getByRole('switch', { name: 'Daniel voice', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByLabel('Daniel volume')).toHaveValue('1');

  await page.reload();
  await expect(page.getByRole('switch', { name: 'Speech packs', exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByLabel('Engine murmur volume')).toHaveValue('0.3');
  await expect(page.getByLabel('Engine murmur frequency')).toHaveValue('3');
});

test('while a game plays, quiet murmurs are spoken in gaps, softer than Daniel, and labelled as guesses', async ({ page }) => {
  await page.goto('/?movetime=300');
  await page.locator('#murmur-frequency').fill('10');
  await page.locator('#murmur-frequency').dispatchEvent('input');
  await page.locator('#speed-limit').fill('6');
  await page.locator('#speed-limit').dispatchEvent('input');
  await page.locator('#gap').fill('5');
  await page.locator('#gap').dispatchEvent('input');
  await expect(page.locator('#engine-note')).toHaveAttribute('data-eval-state', 'ready', { timeout: 45000 });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__pcMurmurLog.length), { timeout: 60000 }).toBeGreaterThan(0);
  await page.waitForTimeout(9000);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  const log = await page.evaluate(() => window.__pcMurmurLog);
  const speech = await page.evaluate(() => window.__speech);
  for (const murmur of log) {
    expect(murmur.text).toMatch(/guess\.$/);
    expect(murmur.volume).toBeLessThanOrEqual(0.6);
    const heard = speech.find((item) => item.text === murmur.text);
    expect(heard, `murmur not spoken: ${murmur.text}`).toBeTruthy();
    expect(heard.volume).toBeLessThan(1);
    expect(heard.lang).toBe('en-GB');
  }
  // Murmurs are spaced out: at least the 6 second gap for frequency 10, minus a little slack.
  for (let i = 1; i < log.length; i += 1) expect(log[i].at - log[i - 1].at).toBeGreaterThan(5500);
  // Normal move announcements still happen.
  expect(speech.some((item) => /^Move \d+, (White|Black):/.test(item.text))).toBe(true);
});

test('no murmurs while Daniel is held speaking, and none when murmurs are switched off', async ({ page }) => {
  await page.goto('/?movetime=300');
  await page.locator('#murmur-frequency').fill('10');
  await page.locator('#murmur-frequency').dispatchEvent('input');
  await expect(page.locator('#engine-note')).toHaveAttribute('data-eval-state', 'ready', { timeout: 45000 });
  await page.evaluate(() => { window.__holdSpeech = true; });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(8000);
  expect(await page.evaluate(() => window.__pcMurmurLog.length)).toBe(0);

  await page.evaluate(() => { window.__holdSpeech = false; window.__releaseSpeech(); });
  const murmurs = page.getByRole('switch', { name: 'Quiet engine murmurs', exact: true });
  await murmurs.click();
  await expect(murmurs).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(8000);
  expect(await page.evaluate(() => window.__pcMurmurLog.length)).toBe(0);
});
