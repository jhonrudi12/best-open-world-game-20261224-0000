// LANTERN VALE — audio.js
// Procedural WebAudio: a slow plucked-string theme that follows the region
// and the hour, plus soft synthesized effects. No audio files, ever.

import { clamp, makeRng } from './util.js';

const SCALES = {
  port: [0, 2, 4, 7, 9], fields: [0, 2, 4, 7, 9], wilds: [0, 3, 5, 7, 10],
  marsh: [0, 2, 3, 7, 9], canyon: [0, 1, 5, 7, 8], peak: [0, 2, 4, 6, 9],
  caldera: [0, 3, 5, 6, 10], coast: [0, 2, 4, 7, 11],
};
const ROOTS = { port: 196, fields: 220, wilds: 174.6, marsh: 185, canyon: 207.7, peak: 261.6, caldera: 164.8, coast: 233.1 };

export class ValeAudio {
  constructor() {
    this.ctx = null; this.master = null; this.musicGain = null; this.sfxGain = null;
    this.enabled = true; this.volume = 0.8; this.region = 'port'; this.night = false;
    this.nextNote = 0; this.stepCount = 0; this.rng = makeRng(777); this.started = false;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp); comp.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.5;
      this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.9;
      // A gentle feedback delay gives the plucks a harbour-at-dusk echo.
      this.delay = this.ctx.createDelay(1); this.delay.delayTime.value = 0.34;
      const fb = this.ctx.createGain(); fb.gain.value = 0.32;
      const wet = this.ctx.createGain(); wet.gain.value = 0.35;
      this.musicGain.connect(this.master);
      this.musicGain.connect(this.delay); this.delay.connect(fb); fb.connect(this.delay);
      this.delay.connect(wet); wet.connect(this.master);
      this.sfxGain.connect(this.master);
      this.started = true;
      return true;
    } catch { return false; }
  }
  setVolume(v) { this.volume = clamp(v, 0, 1); if (this.master) this.master.gain.value = this.enabled ? this.volume : 0; }
  setEnabled(on) { this.enabled = on; if (this.master) this.master.gain.value = on ? this.volume : 0; }
  setMood(region, night) { this.region = region; this.night = night; }

  pluck(freq, time, dur = 1.6, gain = 0.16, type = 'triangle') {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.001;
    const g = this.ctx.createGain(); const g2 = this.ctx.createGain(); g2.gain.value = 0.35;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(gain, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(this.musicGain);
    o.start(time); o2.start(time); o.stop(time + dur + 0.1); o2.stop(time + dur + 0.1);
  }
  pad(freq, time, dur = 6, gain = 0.045) {
    if (!this.ctx) return;
    for (const det of [-4, 3]) {
      const o = this.ctx.createOscillator(); o.type = 'sine';
      o.frequency.value = freq; o.detune.value = det;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(gain, time + dur * 0.3);
      g.gain.linearRampToValueAtTime(0, time + dur);
      o.connect(g); g.connect(this.musicGain);
      o.start(time); o.stop(time + dur + 0.1);
    }
  }
  // Called every frame; schedules sparse notes ahead of the playhead.
  update() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (this.nextNote < now) this.nextNote = now + 0.1;
    while (this.nextNote < now + 0.6) {
      const scale = SCALES[this.region] || SCALES.port;
      const root = ROOTS[this.region] || 196;
      const beat = this.night ? 0.92 : 0.72;
      const t = this.nextNote;
      // Bass root every four beats, a soft pad every eight.
      if (this.stepCount % 8 === 0) this.pad(root / 2, t, beat * 8, 0.05);
      if (this.stepCount % 4 === 0) this.pluck(root / 2, t, 2.2, 0.10, 'sine');
      // Melody: a wandering walk over the pentatonic scale, often resting.
      if (this.rng.chance(this.night ? 0.45 : 0.62)) {
        const deg = scale[this.rng.int(0, scale.length - 1)];
        const oct = this.rng.chance(0.3) ? 2 : 1;
        const freq = root * oct * Math.pow(2, deg / 12);
        this.pluck(freq, t, 1.8, 0.11);
        if (this.rng.chance(0.22)) this.pluck(freq * 1.5, t + beat / 2, 1.2, 0.05);
      }
      this.stepCount++;
      this.nextNote += beat;
    }
  }
  tone(freq, dur = 0.18, gain = 0.14, type = 'sine', slide = 0) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur = 0.25, gain = 0.1, freq = 900) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start(t);
  }
  // Named effects used across the game.
  click() { this.tone(660, 0.07, 0.06, 'triangle'); }
  talk() { this.tone(520, 0.09, 0.05, 'sine', 120); }
  pickup() { this.tone(880, 0.14, 0.10, 'triangle'); setTimeout(() => this.tone(1320, 0.2, 0.08, 'triangle'), 70); }
  shard() { [1046, 1318, 1568].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 0.09, 'sine'), i * 90)); }
  quest() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.4, 0.10, 'triangle'), i * 110)); }
  coin() { this.tone(1568, 0.1, 0.08, 'square'); setTimeout(() => this.tone(2093, 0.22, 0.06, 'square'), 60); }
  swing() { this.noise(0.16, 0.08, 1400); }
  hit() { this.noise(0.12, 0.12, 500); this.tone(160, 0.15, 0.10, 'sawtooth', -60); }
  hurt() { this.tone(220, 0.25, 0.12, 'sawtooth', -110); }
  splash() { this.noise(0.35, 0.09, 700); }
  bell() { this.tone(392, 2.4, 0.12, 'sine'); this.tone(587, 1.8, 0.05, 'sine'); this.tone(784, 1.2, 0.03, 'sine'); }
  fanfare() { [392, 523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.6, 0.11, 'triangle'), i * 130)); }
  discover() { this.tone(784, 0.3, 0.09, 'sine'); setTimeout(() => this.tone(1175, 0.45, 0.08, 'sine'), 120); }
  step() { this.noise(0.05, 0.015, 400); }
  creak() { this.tone(140, 0.2, 0.03, 'sawtooth', 40); }
}
