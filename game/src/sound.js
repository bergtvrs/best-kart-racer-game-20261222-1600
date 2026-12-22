// sound.js — tiny WebAudio synth: engine hum that tracks speed, countdown
// beeps, item pickup chirp, boost sweep, spin wobble and a finish fanfare.
// No audio files, everything is oscillators. Sound only starts after a user
// gesture (browser policy) and can be toggled with M or the SUARA button.

export function createSound() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let enabled = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return false;
      ctx = new AudioCtor();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, seconds, type = 'square', gain = 0.06, slideTo = null, delay = 0) {
    if (!enabled || !ensure()) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0008, start + seconds);
    osc.connect(amp).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  return {
    get enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      if (enabled && ensure() && ctx.state === 'suspended') ctx.resume();
      if (!enabled && engineGain) engineGain.gain.value = 0;
      return enabled;
    },
    // Called every frame while racing; ratio is speed / top speed.
    engine(ratio, drifting) {
      if (!enabled || !ctx || !engineOsc) return;
      engineOsc.frequency.value = 52 + ratio * 175 + (drifting ? 14 : 0);
      engineGain.gain.value = 0.016 + ratio * 0.03;
    },
    silenceEngine() {
      if (engineGain) engineGain.gain.value = 0;
    },
    countBeep(final) {
      tone(final ? 880 : 440, final ? 0.42 : 0.18, 'square', 0.07);
    },
    pickup() { tone(660, 0.12, 'triangle', 0.07, 1180); },
    boost() { tone(220, 0.45, 'sawtooth', 0.05, 940); },
    spin() { tone(520, 0.5, 'triangle', 0.07, 130); },
    crash() { tone(140, 0.22, 'square', 0.08, 70); },
    fanfare() {
      [523, 659, 784, 1047, 784, 1047].forEach((freq, i) => {
        tone(freq, 0.24, 'triangle', 0.08, null, i * 0.16);
      });
    },
  };
}
