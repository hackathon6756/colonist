// Hide & Hue sound: every effect is synthesized with WebAudio (no files). Volume saved in localStorage.
export class Sfx {
  constructor() { this.vol = +(localStorage.getItem('bi_vol') ?? 0.7); if (!(this.vol >= 0 && this.vol <= 1)) this.vol = 0.7; this.ctx = null; this.last = {}; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.vol * 0.8;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.nbuf = nb;
    // gentle room tone / outdoor air
    const s = c.createBufferSource(); s.buffer = nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start();
    this.amb = g;
  }
  setVol(v) { this.vol = v; localStorage.setItem('bi_vol', String(v)); if (this.master) this.master.gain.setTargetAtTime(v * 0.8, this.ctx.currentTime, 0.05); }
  ambience(on) { if (this.amb) this.amb.gain.setTargetAtTime(on ? 0.03 : 0, this.ctx.currentTime, 0.5); }
  ok(name, gap = 0.05) { if (!this.ctx || this.vol <= 0) return false; const t = this.ctx.currentTime; if (this.last[name] && t - this.last[name] < gap) return false; this.last[name] = t; return true; }
  tone(freq, dur, type = 'sine', vol = 0.25, when = 0, slide = 0) {
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, freq, vol = 0.25, type = 'lowpass', q = 1, when = 0, sweep = 0) {
    const c = this.ctx, t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this.nbuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  ui() { if (!this.ok('ui', 0.03)) return; this.tone(660, 0.05, 'triangle', 0.06); }
  step(v = 1) { if (!this.ok('step', 0.12)) return; this.noise(0.05, 900 + Math.random() * 300, 0.05 * v, 'bandpass', 2); }
  sample() { if (!this.ok('sample', 0.08)) return; this.tone(520, 0.12, 'sine', 0.14, 0, 1.8); this.tone(1040, 0.1, 'sine', 0.06, 0.06, 1.4); }
  paint(v = 1) { if (!this.ok('paint', 0.06)) return; this.noise(0.22, 700, 0.22 * v, 'bandpass', 1.4, 0, 2.6); this.tone(140, 0.12, 'sine', 0.12 * v, 0.02, 0.6); }
  splat(v = 1) { if (!this.ok('splat', 0.05)) return; this.noise(0.3, 1400, 0.3 * v, 'lowpass', 1, 0, 0.25); this.tone(90, 0.2, 'sine', 0.2 * v, 0, 0.5); }
  pose() { if (!this.ok('pose', 0.05)) return; this.tone(880, 0.05, 'square', 0.035); this.tone(1320, 0.06, 'square', 0.03, 0.04); }
  empty() { if (!this.ok('empty', 0.2)) return; this.tone(180, 0.18, 'sawtooth', 0.06, 0, 0.7); }
  jump() { if (!this.ok('jump', 0.1)) return; this.tone(300, 0.14, 'triangle', 0.08, 0, 1.8); }
  found() { if (!this.ok('found', 0.1)) return; [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.14, i * 0.07)); this.splat(1); }
  caughtMe() { if (!this.ok('cme', 0.3)) return; [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.14, i * 0.11)); }
  miss() { if (!this.ok('miss', 0.15)) return; this.tone(150, 0.3, 'sawtooth', 0.1, 0, 0.6); this.tone(110, 0.3, 'square', 0.05, 0.08, 0.7); }
  taunt(v = 1, pitch = 1) { if (!this.ok('taunt', 0.1)) return; const b = 700 * pitch; this.tone(b, 0.12, 'sine', 0.2 * v, 0, 1.5); this.tone(b * 1.5, 0.16, 'sine', 0.18 * v, 0.1, 0.7); this.tone(b * 2, 0.1, 'triangle', 0.08 * v, 0.2, 1.2); }
  heart(v = 1) { if (!this.ok('heart', 0.3)) return; this.tone(62, 0.16, 'sine', 0.32 * v, 0, 0.7); this.tone(54, 0.18, 'sine', 0.26 * v, 0.17, 0.7); }
  beep(hi) { if (!this.ok('beep' + hi, 0.3)) return; this.tone(hi ? 1046 : 660, hi ? 0.35 : 0.12, 'square', 0.07); }
  horn() { if (!this.ok('horn', 0.5)) return; [262, 330, 392].forEach(f => this.tone(f, 0.7, 'sawtooth', 0.05)); this.tone(131, 0.7, 'triangle', 0.12); }
  win() { if (!this.ok('win', 0.5)) return; [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.12, i * 0.09)); }
  lose() { if (!this.ok('lose', 0.5)) return; [440, 415, 392, 349].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.1, i * 0.15)); }
}
