// Procedural Web Audio API soundscape: altitude wind, surface footsteps, rover engine, skiff wake, and chimes.

import { clamp } from './math.js';

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
    this.windGain = null;
    this.windFilter = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.waterGain = null;
  }

  unlock() {
    if (this.started || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.started = true;
      this.#buildLoops();
    } catch {
      this.started = false;
    }
  }

  #buildLoops() {
    const ctx = this.ctx;
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufLen; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      ch[i] = last * 2.5;
    }

    // Wind ambience
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 340;
    this.windFilter.Q.value = 1.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.025;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(ctx.destination);
    windSrc.start();

    // Rover engine loop
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 58;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 240;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engFilter).connect(this.engineGain).connect(ctx.destination);
    this.engineOsc.start();

    // Skiff water wash loop
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = noiseBuf;
    waterSrc.loop = true;
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'highpass';
    waterFilter.frequency.value = 620;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0;
    waterSrc.connect(waterFilter).connect(this.waterGain).connect(ctx.destination);
    waterSrc.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx && this.muted) {
      this.windGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      this.engineGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      this.waterGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    return this.muted;
  }

  updateContinuous(mode, speed, altitude, boosting) {
    if (!this.started || !this.ctx || this.muted) return;
    if (this.ctx.state === 'suspended') return;
    const now = this.ctx.currentTime;
    const altFactor = clamp(altitude / 90, 0, 1);
    const speedFactor = clamp(speed / 40, 0, 1);
    this.windFilter.frequency.setTargetAtTime(280 + altFactor * 420 + speedFactor * 350, now, 0.12);
    this.windGain.gain.setTargetAtTime(0.018 + altFactor * 0.025 + speedFactor * 0.032, now, 0.12);

    if (mode === 'rover') {
      const freq = 56 + speed * 2.3 + (boosting ? 32 : 0);
      this.engineOsc.frequency.setTargetAtTime(freq, now, 0.07);
      this.engineGain.gain.setTargetAtTime(0.045 + speedFactor * 0.05, now, 0.08);
      this.waterGain.gain.setTargetAtTime(0, now, 0.08);
    } else if (mode === 'skiff') {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.waterGain.gain.setTargetAtTime(0.014 + speedFactor * 0.06, now, 0.08);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.waterGain.gain.setTargetAtTime(0, now, 0.08);
    }
  }

  #tone(freq, duration, type = 'sine', peak = 0.09, delay = 0) {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playFootstep(surfaceKind) {
    const pitch = surfaceKind === 'road' ? 165 : surfaceKind === 'rock' ? 210 : surfaceKind === 'water' ? 320 : 120;
    this.#tone(pitch + Math.random() * 25, 0.07, 'triangle', 0.032);
  }

  playJump() {
    this.#tone(190, 0.14, 'triangle', 0.06);
  }

  playVehicleToggle() {
    this.#tone(260, 0.09, 'triangle', 0.07, 0);
    this.#tone(390, 0.12, 'sine', 0.06, 0.06);
  }

  playRelicPickup() {
    this.#tone(523.25, 0.22, 'sine', 0.08, 0);
    this.#tone(659.25, 0.25, 'sine', 0.08, 0.08);
    this.#tone(783.99, 0.38, 'triangle', 0.08, 0.16);
  }

  playRelayActivated() {
    const chord = [261.63, 329.63, 392.0, 493.88, 587.33];
    chord.forEach((f, i) => this.#tone(f, 0.95, 'triangle', 0.07, i * 0.07));
  }
}
