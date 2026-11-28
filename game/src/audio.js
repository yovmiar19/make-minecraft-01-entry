// All sound is synthesized here with WebAudio: no files, no samples. A pair of detuned oscillators
// creak like stressed timber and climb in pitch as the isle leans, a low groan swells near capsize,
// Leadstone lands with a heavy thunk, a lit beacon rings a small gold chime and gusts breathe
// filtered noise past the player.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.creakGain = null;
    this.creakOscA = null;
    this.creakOscB = null;
    this.creakFilter = null;
    this.groanGain = null;
    this.groanOsc = null;
    this.windGain = null;
    this.ready = false;
    this.muted = false;
    this.lastCreak = 0;
    this.noiseBuffer = null;
  }

  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(this.ctx.destination);
    this.noiseBuffer = this.makeNoise(2.4);
    this.buildCreak();
    this.buildGroan();
    this.buildWind();
    this.ready = true;
  }

  makeNoise(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last;
    }
    return buffer;
  }

  buildCreak() {
    const ctx = this.ctx;
    this.creakFilter = ctx.createBiquadFilter();
    this.creakFilter.type = 'lowpass';
    this.creakFilter.frequency.value = 320;
    this.creakFilter.Q.value = 3.5;
    this.creakGain = ctx.createGain();
    this.creakGain.gain.value = 0;
    this.creakFilter.connect(this.creakGain);
    this.creakGain.connect(this.master);

    this.creakOscA = ctx.createOscillator();
    this.creakOscA.type = 'sawtooth';
    this.creakOscA.frequency.value = 64;
    this.creakOscB = ctx.createOscillator();
    this.creakOscB.type = 'triangle';
    this.creakOscB.frequency.value = 91;
    const gainA = ctx.createGain();
    gainA.gain.value = 0.24;
    this.creakOscA.connect(gainA);
    gainA.connect(this.creakFilter);
    const gainB = ctx.createGain();
    gainB.gain.value = 0.18;
    this.creakOscB.connect(gainB);
    gainB.connect(this.creakFilter);

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.23;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 7;
    lfo.connect(lfoGain);
    lfoGain.connect(this.creakOscA.frequency);

    this.creakOscA.start();
    this.creakOscB.start();
    lfo.start();
  }

  buildGroan() {
    const ctx = this.ctx;
    this.groanOsc = ctx.createOscillator();
    this.groanOsc.type = 'sawtooth';
    this.groanOsc.frequency.value = 41;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 140;
    this.groanGain = ctx.createGain();
    this.groanGain.gain.value = 0;
    this.groanOsc.connect(filter);
    filter.connect(this.groanGain);
    this.groanGain.connect(this.master);
    this.groanOsc.start();
  }

  buildWind() {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.9;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    source.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.master);
    source.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
    }
  }

  update(dt, tilt, windIntensity, warning) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const lean = Math.min(1, tilt / 35);
    const creakFreq = 52 + tilt * 4.6;
    this.creakOscA.frequency.setTargetAtTime(creakFreq, t, 0.12);
    this.creakOscB.frequency.setTargetAtTime(creakFreq * 1.48, t, 0.12);
    this.creakFilter.frequency.setTargetAtTime(260 + tilt * 26, t, 0.15);
    const creakLevel = tilt < 1.5 ? 0.015 : 0.02 + Math.pow(lean, 1.3) * 0.2;
    this.creakGain.gain.setTargetAtTime(creakLevel, t, 0.08);

    const groanLevel = tilt > 25 ? Math.pow((tilt - 25) / 10, 1.6) * 0.34 : 0;
    this.groanGain.gain.setTargetAtTime(groanLevel, t, 0.25);
    if (this.groanOsc) this.groanOsc.frequency.setTargetAtTime(38 + lean * 9, t, 0.3);

    const windLevel = Math.max(windIntensity * 0.28, warning ? 0.05 : 0);
    this.windGain.gain.setTargetAtTime(windLevel, t, 0.3);

    // Occasional timber pops while the island is leaning hard.
    if (tilt > 11 && t - this.lastCreak > 1.7 - lean * 0.9) {
      this.lastCreak = t;
      this.woodPop(0.06 + lean * 0.12);
    }
  }

  woodPop(level) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = 0.7 + Math.random() * 0.8;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 240 + Math.random() * 620;
    filter.Q.value = 8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t);
    source.stop(t + 0.2);
  }

  thunk(weight = 1) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startFreq = 150 - Math.min(80, weight * 12);
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    const gain = ctx.createGain();
    const level = 0.18 + Math.min(0.3, weight * 0.06);
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.32);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(level * 0.5, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.master);
    noise.start(t);
    noise.stop(t + 0.16);
  }

  place() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t);
    source.stop(t + 0.1);
  }

  chime() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const partials = [523.25, 659.25, 783.99, 1046.5];
    partials.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      osc.type = index % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      const start = t + index * 0.055;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.11 / (index * 0.5 + 1), start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.5);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(start);
      osc.stop(start + 1.6);
    });
  }

  capsizeSting() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 1.6);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, t);
    filter.frequency.exponentialRampToValueAtTime(120, t + 1.6);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.3, t + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 2);
    this.thunk(6);
  }

  gustWarning() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, t);
    osc.frequency.linearRampToValueAtTime(560, t + 0.5);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.06, t + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.75);
  }

  uiClick() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.14);
  }
}
