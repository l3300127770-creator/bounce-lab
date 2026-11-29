// Bounce Lab — sound, synthesized live with WebAudio. No audio files: a pop
// is a falling sine blip, a thud is a short burst of filtered noise with a
// low sine under it, and a bomb is the same noise through a sweeping
// low-pass with a deeper thump. The context is created lazily on the first
// user gesture, as browsers require, and everything is safe to call before
// that (it just stays silent).

export class SoundKit {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.lastThudAt = 0;
  }

  unlock() {
    if (this.ctx !== null) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext ?? window.webkitAudioContext;
    if (AudioCtor === undefined) return;
    this.ctx = new AudioCtor();
  }

  tone(freqFrom, freqTo, seconds, type, gainPeak) {
    if (this.ctx === null || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t + seconds);
    gain.gain.setValueAtTime(gainPeak, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  noise(seconds, filterFrom, filterTo, gainPeak) {
    if (this.ctx === null || !this.enabled) return;
    const t = this.ctx.currentTime;
    const frames = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFrom, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, filterTo), t + seconds);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(filter).connect(gain).connect(this.ctx.destination);
    source.start(t);
  }

  pop() {
    this.tone(340, 90, 0.09, 'triangle', 0.16);
  }

  click() {
    this.tone(660, 520, 0.045, 'square', 0.05);
  }

  thud(strength) {
    if (this.ctx === null || !this.enabled) return;
    const now = performance.now();
    if (now - this.lastThudAt < 55) return;
    this.lastThudAt = now;
    const s = Math.min(1, Math.max(0.12, strength));
    this.noise(0.1 + s * 0.08, 500 + s * 500, 140, 0.1 + s * 0.22);
    this.tone(120, 45, 0.11, 'sine', 0.08 + s * 0.16);
  }

  boom() {
    this.noise(0.5, 2600, 90, 0.5);
    this.tone(110, 30, 0.5, 'sine', 0.42);
  }

  spring() {
    this.tone(180, 420, 0.12, 'sine', 0.07);
  }
}
