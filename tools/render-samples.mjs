// Renders every pause gate with a sound to samples/gate-<id>.wav, using the same
// recipe code the app plays (synth.js), through the same limiter, in Chromium's
// OfflineAudioContext. Each file is the gate's sound followed by its full pause,
// so the timing can be heard as well. Run: node tools/render-samples.mjs
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const port = 8743;
const server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 600));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/data/pause-gates.json`);
  const results = await page.evaluate(async () => {
    const synth = await import('/js/synth.js');
    const gatesModule = await import('/js/pause-gates.js');
    const { GATE_GAIN } = await import('/js/audio.js');
    const data = await (await fetch('/data/pause-gates.json')).json();
    const out = [];
    for (const gate of data.gates) {
      if (gate.kind !== 'sound' || !gate.sound) continue;
      const pauseMs = gatesModule.gateDurationMs(gate, data.tension);
      const lead = (gate.leadInMs || 0) / 1000;
      const soundSeconds = synth.recipeSeconds(gate.sound);
      const total = Math.max(lead + soundSeconds + 0.1, pauseMs / 1000);
      const rate = 44100;
      const ctx = new OfflineAudioContext(2, Math.ceil(total * rate), rate);
      const bus = synth.createMasterBus(ctx, 1);
      synth.playRecipe(ctx, bus.input, gate.sound, { when: lead, rankDirection: 1, fileDirection: 1, gainScale: GATE_GAIN });
      const buffer = await ctx.startRendering();
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);
      let peak = 0;
      for (let i = 0; i < left.length; i += 1) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      const wav = synth.wavFromChannels([left, right], rate);
      out.push({ id: gate.id, total, soundSeconds, pauseMs, peak, bytes: Array.from(wav) });
    }
    return out;
  });
  for (const item of results) {
    const file = `samples/gate-${item.id}.wav`;
    writeFileSync(file, Buffer.from(item.bytes));
    console.log(`${file}  file ${item.total.toFixed(2)} s, sound ${item.soundSeconds.toFixed(2)} s, pause ${item.pauseMs} ms, peak ${item.peak.toFixed(2)}`);
  }
} finally {
  await browser.close();
  server.kill();
}
