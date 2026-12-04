// Renders the drum examples, wooden tempo ticks and the great clock
// through the same synth path the app uses.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const port = 8743;
const server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 600));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/`);
  const results = await page.evaluate(async () => {
    const synth = await import('/js/synth.js');
    const audio = await import('/js/audio.js');
    const settings = await import('/js/sound-settings.js');
    const clock = await import('/js/great-clock.js');
    const BOARD_GAIN = 2;
    const rate = 44100;

    async function render(recipe, total, gainScale = BOARD_GAIN) {
      const ctx = new OfflineAudioContext(2, Math.ceil(total * rate), rate);
      const bus = synth.createMasterBus(ctx, 1);
      synth.playRecipe(ctx, bus.input, recipe, { when: 0.05, rankDirection: 1, gainScale });
      const buffer = await ctx.startRendering();
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);
      let peak = 0;
      for (let i = 0; i < left.length; i += 1) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      return { peak, bytes: Array.from(synth.wavFromChannels([left, right], rate)), total };
    }

    function squareRecipe(drum) {
      const plan = audio.squareDrumPlan('e4', { fileGap: 0.5 });
      const shape = settings.drumShape(drum);
      const drumSound = settings.drumRecipeFromPlan(plan, shape);
      const tinkle = settings.tinkleRecipe(1, shape);
      const tinkleAt = synth.recipeSeconds(drumSound) + 0.08;
      return {
        layers: [
          ...drumSound.layers,
          ...tinkle.layers.map((layer) => ({ ...layer, at: (layer.at || 0) + tinkleAt })),
        ],
      };
    }

    const out = {};
    const def = squareRecipe(settings.DRUM_DEFAULTS);
    out['drums-default'] = await render(def, Math.max(1.8, synth.recipeSeconds(def) + 0.3));
    const small = squareRecipe({ ...settings.DRUM_DEFAULTS, size: 0 });
    out['drums-small'] = await render(small, Math.max(1.4, synth.recipeSeconds(small) + 0.3));
    const large = squareRecipe({ ...settings.DRUM_DEFAULTS, size: 1 });
    out['drums-large'] = await render(large, Math.max(2.4, synth.recipeSeconds(large) + 0.3));

    const tick = settings.tempoTickRecipe({ volume: settings.TICK_DEFAULTS.volume, pan: 0.2 });
    const interval = settings.tickIntervalMs(settings.TICK_DEFAULTS.speed) / 1000;
    const tickLayers = [];
    for (let i = 0; i < 12; i += 1) {
      const at = 0.15 + i * interval;
      const fade = Math.min(1, 0.2 + i / 8);
      for (const layer of tick.layers) {
        tickLayers.push({ ...layer, at: at + (layer.at || 0), gain: (layer.gain || 0) * fade, pan: (i % 2 ? 0.25 : -0.15) });
      }
    }
    const ticks = { layers: tickLayers };
    out['tempo-ticks'] = await render(ticks, 0.15 + 12 * interval + 0.4);

    const toll = clock.greatClockRecipe({ volume: 0.8 });
    out['great-clock'] = await render(toll, synth.recipeSeconds(toll) + 0.4);
    return out;
  });
  for (const [name, item] of Object.entries(results)) {
    const file = `samples/${name}.wav`;
    writeFileSync(file, Buffer.from(item.bytes));
    console.log(`${file}  ${item.total.toFixed(2)} s, peak ${item.peak.toFixed(2)}`);
  }
} finally {
  await browser.close();
  server.kill();
}
