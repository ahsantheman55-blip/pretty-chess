export function chooseVoice(voices) {
  const list = Array.from(voices || []);
  const daniel = list.find((voice) => /daniel/i.test(voice.name) && /^en-GB/i.test(voice.lang || ''));
  if (daniel) return { voice: daniel, note: `Voice: ${daniel.name} (${daniel.lang}).` };

  const enGB = list.find((voice) => /^en-GB/i.test(voice.lang || ''));
  if (enGB) return { voice: enGB, note: `Voice: Daniel was not found. Using ${enGB.name} (${enGB.lang}).` };

  // Never pick a voice from another English accent, such as American English.
  // With no voice set, each line still asks for en-GB, so the device chooses a British voice if it can.
  if (!list.length) return { voice: null, note: 'Voice: waiting for the device voice list.' };
  return { voice: null, note: 'Voice: no English (UK) voice found. Asking the device for English (UK).' };
}

export function createSpeaker() {
  let generation = 0;
  let pendingFinish = null;
  let chosen = null;

  function setVoice(voice) {
    chosen = voice || null;
  }

  function finishCurrent(force) {
    const finish = pendingFinish;
    pendingFinish = null;
    if (finish) finish(force);
  }

  function speak(text, rate, volume = 1) {
    const synth = window.speechSynthesis;
    const gen = ++generation;
    return new Promise((resolve) => {
      if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') {
        resolve();
        return;
      }

      let settled = false;
      let timer = 0;
      let keepAlive = 0;
      let retries = 0;
      let replacing = false;
      const finish = (force) => {
        if (settled) return;
        if (!force && gen !== generation) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(keepAlive);
        if (pendingFinish === finish) pendingFinish = null;
        resolve();
      };
      pendingFinish = finish;

      const makeUtterance = () => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'en-GB';
        utterance.rate = rate;
        utterance.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
        if (chosen) utterance.voice = chosen;
        utterance.onend = () => { if (!replacing) finish(false); };
        utterance.onerror = () => { if (!replacing) finish(false); };
        return utterance;
      };
      const armWatchdog = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (settled || gen !== generation) return;
          // iOS can stop firing onend in a long session. Say the line once more, then carry on.
          if (retries < 1) {
            retries += 1;
            replacing = true;
            try { synth.cancel(); } catch { /* ignore */ }
            setTimeout(() => {
              if (settled || gen !== generation) return;
              replacing = false;
              try { synth.speak(makeUtterance()); } catch { finish(true); return; }
              armWatchdog();
            }, 50);
            return;
          }
          finish(true);
        }, watchdogMs(text, rate));
      };

      armWatchdog();
      keepAlive = setInterval(() => {
        if (settled || gen !== generation || !synth.speaking) return;
        try {
          synth.pause();
          synth.resume();
        } catch { /* ignore */ }
      }, 10000);

      const start = () => {
        if (gen !== generation) {
          finish(true);
          return;
        }
        synth.speak(makeUtterance());
      };

      // The first speak() in a tap has to happen immediately, or iOS stays silent.
      if (synth.speaking || synth.pending) synth.cancel();
      start();
      setTimeout(() => {
        if (gen !== generation || settled) return;
        if (!synth.speaking && !synth.pending) synth.speak(makeUtterance());
      }, 80);
    });
  }

  // Quiet engine murmurs. A murmur never interrupts Daniel: it is only spoken
  // when nothing else is speaking, and it does not touch the main speech
  // generation, so Daniel's own timing is unchanged. Starting any main line
  // cancels speech, which also stops a murmur in progress.
  let murmurUtterance = null;

  function isBusy() {
    const synth = window.speechSynthesis;
    return Boolean(synth && (synth.speaking || synth.pending));
  }

  function speakMurmur(text, rate, volume) {
    const synth = window.speechSynthesis;
    if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') return Promise.resolve(false);
    if (isBusy()) return Promise.resolve(false);
    return new Promise((resolve) => {
      let settled = false;
      let timer = 0;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (murmurUtterance === utterance) murmurUtterance = null;
        resolve(true);
      };
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-GB';
      utterance.rate = rate;
      utterance.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.25));
      if (chosen) utterance.voice = chosen;
      utterance.onend = done;
      utterance.onerror = done;
      timer = setTimeout(done, watchdogMs(text, rate));
      murmurUtterance = utterance;
      try {
        synth.speak(utterance);
      } catch {
        done();
      }
    });
  }

  function cancel() {
    generation += 1;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore browsers that throw when nothing is speaking.
    }
    finishCurrent(true);
  }

  return { speak, cancel, setVoice, speakMurmur, isBusy };
}

function watchdogMs(text, rate) {
  const estimate = text.length * (75 / Math.max(rate, 0.5)) + 1200;
  return Math.min(20000, Math.max(4000, estimate));
}
