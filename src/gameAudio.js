// Web Audio must be unlocked by a gesture. Pit service and the tyres share it.
let context, sleepTimer;

// Let the last fade finish before releasing the playback device.
export function sleepAudio() {
  if (!context) return;
  clearTimeout(sleepTimer);
  sleepTimer = setTimeout(() => context.suspend().catch(() => {}), 180);
}

export function unlockAudio() {
  clearTimeout(sleepTimer);
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!context || context.state === 'closed') context = new Audio();
    if (context.state !== 'running') context.resume().catch(() => {});
    return context;
  } catch {
    return null;
  }
}

// Smooth inverse-distance falloff. Soften the first 8 m so a close pass
// never exceeds the player's normal mix, even right inside the car.
export function distanceGain(listener, source) {
  const softRadius = 8;
  return 1 / Math.sqrt(1 + listener.distanceToSquared(source) / (softRadius * softRadius));
}

const volumeKey = 'gravity-racer.rolling-volume';

export function createRollingSound(slider, label, racing) {
  let buffer, windBuffer, loading = false, voice, windVoice;
  try {
    const saved = localStorage.getItem(volumeKey);
    if (saved !== null) slider.value = saved;
  } catch {} // Storage can be disabled.
  let volume = slider.valueAsNumber / 100;
  // Warm the small loop while the track loads, without opening the audio device.
  const url = new URL('../assets/roll.wav', import.meta.url);
  let preload = volume ? fetch(url, { priority: 'low' }).catch(() => null) : null;

  function buildWindBuffer(ctx) {
    // 2-second lightweight pink-filtered noise loop (~88KB RAM, zero network cost!)
    const len = Math.floor(ctx.sampleRate * 2.0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      out[i] = (b0 + b1 + b2 + white * 0.018) * 1.4;
    }
    return buf;
  }

  function showVolume() {
    label.textContent = volume ? slider.value + '%' : '静音';
  }
  showVolume();
  slider.addEventListener('input', () => {
    volume = slider.valueAsNumber / 100;
    showVolume();
    try { localStorage.setItem(volumeKey, slider.value); } catch {}
    if (!volume) stop();
    else if (racing()) unlock();
  });

  async function unlock() {
    if (!volume) return;
    const ctx = unlockAudio();
    if (!ctx) return;
    if (!windBuffer) {
      try { windBuffer = buildWindBuffer(ctx); } catch {}
    }
    if (buffer || loading) return;
    loading = true;
    try {
      const cached = await preload;
      preload = null;
      const response = cached?.ok ? cached : await fetch(url);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      console.warn('滚动声加载失败，下次发车时重试', error);
    } finally {
      loading = false;
    }
  }

  function stop() {
    const now = context ? context.currentTime : 0;
    if (voice) {
      voice.gain.setTargetAtTime(0, now, 0.012);
      voice.source.stop(now + 0.09);
      voice = null;
    }
    if (windVoice) {
      windVoice.gain.setTargetAtTime(0, now, 0.02);
      windVoice.source.stop(now + 0.11);
      windVoice = null;
    }
  }

  function update(tel, attenuation = 1, isFirstPerson = false) {
    if (!volume || !context || context.state !== 'running') return;
    const speed = tel?.speedKmh;
    if (!(speed > 1) || !Number.isFinite(speed) || tel.isFlipped || tel.pitState === 'stopping') {
      stop();
      return;
    }

    const now = context.currentTime;

    // 1) Procedural Aerodynamic Wind-Rush (works both grounded AND airborne, loudest in First-Person POV!)
    if (windBuffer) {
      const windNorm = Math.max(0, Math.min(1.3, (speed - 45) / 165));
      if (windNorm > 0.02) {
        if (!windVoice) {
          const src = context.createBufferSource();
          src.buffer = windBuffer;
          src.loop = true;
          const flt = context.createBiquadFilter();
          flt.type = 'bandpass';
          flt.Q.value = 0.85;
          flt.frequency.value = 320;
          const out = context.createGain();
          out.gain.value = 0;
          src.connect(flt).connect(out).connect(context.destination);
          src.onended = () => { src.disconnect(); flt.disconnect(); out.disconnect(); };
          src.start(now);
          windVoice = { source: src, freq: flt.frequency, gain: out.gain };
        }
        const draftMute = 1.0 - Math.min(0.45, (tel.draftFactor || 0) * 0.45);
        const boostPunch = tel.boostActive ? 1.38 : 1.0;
        const fpMult = isFirstPerson ? 1.55 : 0.72;
        const targetFreq = (260 + Math.pow(windNorm, 1.3) * 1380) * (tel.boostActive ? 1.18 : 1.0);
        const targetGain = Math.min(0.32, volume * 0.145 * windNorm * windNorm * fpMult * draftMute * boostPunch * attenuation);
        windVoice.freq.setTargetAtTime(targetFreq, now, 0.06);
        windVoice.gain.setTargetAtTime(targetGain, now, 0.055);
      } else if (windVoice) {
        windVoice.gain.setTargetAtTime(0, now, 0.05);
      }
    }

    if (!buffer) return;
    // 2) Keep the tyre rolling loop in phase over jumps and brief gaps between track sections.
    if (!tel.groundedCount) {
      if (voice) voice.gain.setTargetAtTime(0, now, 0.032);
      return;
    }
    const motion = 1 - Math.exp(-(speed - 1) / 105);
    const rate = 0.64 + 0.86 * motion;
    if (!voice) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rate;
      const output = context.createGain();
      output.gain.value = 0;
      source.connect(output).connect(context.destination);
      source.onended = () => {
        source.disconnect();
        output.disconnect();
      };
      source.start(now);
      voice = { source, gain: output.gain };
    }

    // Ease into contact and cap the level even on the fastest boost strips.
    const contact = Math.sqrt(tel.groundedCount / 4);
    const level = volume * 0.5 * Math.sqrt(motion) * contact * attenuation;
    voice.source.playbackRate.setTargetAtTime(rate, now, 0.085);
    voice.gain.setTargetAtTime(level, now, 0.055);
  }

  return { unlock, update, stop };
}
