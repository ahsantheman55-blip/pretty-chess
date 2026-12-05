import { expect, test } from '@playwright/test';

// Square knock loudness, measured offline through the real player and master bus.
// Loudness is a BS.1770 K-weighted 400 ms momentary window. Ten decibels is about twice as loud.
// Not a substitute for listening on an iPhone 11.
test('square knocking is about twice as loud as before, and never clips', async ({ page }) => {
  await page.goto('/icon.svg');
  const result = await page.evaluate(async () => {
    const synth = await import('/js/synth.js');
    const ss = await import('/js/sound-settings.js');
    const au = await import('/js/audio.js');
    const rate = 48000;
    const kWeight = (x) => {
      const filter = (b, a, s) => {
        const y = new Float32Array(s.length);
        let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
        for (let i = 0; i < s.length; i += 1) {
          const v = b[0] * s[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
          y[i] = v; x2 = x1; x1 = s[i]; y2 = y1; y1 = v;
        }
        return y;
      };
      const shelf = filter([1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585], x);
      return filter([1, -2, 1], [-1.99004745483398, 0.99007225036621], shelf);
    };
    const momentaryLufs = (x) => {
      const win = Math.floor(rate * 0.4);
      let best = 0;
      for (let s = 0; s + win < x.length; s += win / 4) {
        let e = 0;
        for (let i = s; i < s + win; i += 1) e += x[i] * x[i];
        best = Math.max(best, e / win);
      }
      return -0.691 + 10 * Math.log10(best || 1e-12);
    };
    const stats = (buffer) => {
      const left = buffer.getChannelData(0);
      let peak = 0; let clipped = 0;
      for (let i = 0; i < left.length; i += 1) {
        const a = Math.abs(left[i]);
        if (a > peak) peak = a;
        if (a >= 0.999) clipped += 1;
      }
      return { lufs: momentaryLufs(kWeight(left)), peakDb: 20 * Math.log10(peak || 1e-9), clipped };
    };
    // The legacy path: the old default (100 percent) straight into the master bus.
    const legacy = async () => {
      const ctx = new OfflineAudioContext(2, rate * 4, rate);
      const bus = synth.createMasterBus(ctx, 1);
      const shape = { ...ss.drumShape({ ...ss.DRUM_DEFAULTS, volume: 1 }) };
      synth.playRecipe(ctx, bus.input, ss.drumRecipeFromPlan(au.squareDrumPlan('e4', { fileGap: 0.5 }), shape), { when: 0.05, gainScale: 2 });
      synth.playRecipe(ctx, bus.input, ss.tinkleRecipe(1, shape), { when: 1.0, gainScale: 2 });
      return stats(await ctx.startRendering());
    };
    // The real player at a drum volume.
    const modern = async (square, volume, gain = 1) => {
      const ctx = new OfflineAudioContext(2, rate * 4, rate);
      const player = au.createPlayer(ctx, { volume: 1 });
      player.setDrumSettings({ ...ss.DRUM_DEFAULTS, volume });
      player.playSquare(square, { fileGap: 0.5, rankDirection: 1, gain });
      const buffer = await ctx.startRendering();
      player.stopAll();
      return stats(buffer);
    };
    const out = { legacy: await legacy(), defaults: await modern('e4', ss.DRUM_DEFAULTS.volume), max: await modern('e4', ss.DRUM_RANGES.volume.max), squares: [] };
    for (const square of ['a1', 'h8', 'd5', 'c3', 'f6']) out.squares.push({ square, ...(await modern(square, ss.DRUM_RANGES.volume.max, 1.4)) });
    return out;
  });
  const gain = result.defaults.lufs - result.legacy.lufs;
  console.log(`legacy ${result.legacy.lufs.toFixed(1)} LUFS, peak ${result.legacy.peakDb.toFixed(2)} dBFS; new default ${result.defaults.lufs.toFixed(1)} LUFS, peak ${result.defaults.peakDb.toFixed(2)} dBFS; gain ${gain.toFixed(1)} LU; new max ${result.max.lufs.toFixed(1)} LUFS, peak ${result.max.peakDb.toFixed(2)} dBFS`);
  expect(gain).toBeGreaterThan(8.5);
  expect(gain).toBeLessThan(13);
  expect(result.defaults.clipped).toBe(0);
  expect(result.defaults.peakDb).toBeLessThan(-0.5);
  expect(result.max.clipped).toBe(0);
  expect(result.max.peakDb).toBeLessThan(-0.5);
  for (const row of result.squares) {
    expect(row.clipped, row.square).toBe(0);
    expect(row.peakDb, row.square).toBeLessThan(-0.5);
  }
});
