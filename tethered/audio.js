// Tethered sound: everything synthesized with WebAudio. Mute is saved in localStorage.
const KEY = 'tethered_mute';
export class Sfx {
  constructor() { this.muted = localStorage.getItem(KEY) === '1'; this.ctx = null; this.last = {}; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.6;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.nbuf = nb;
    // ambience: filtered noise bed (wind/drips) + a soft pad
    const s = c.createBufferSource(); s.buffer = nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 0.7;
    const g = c.createGain(); g.gain.value = 0.0;
    s.connect(f); f.connect(g); g.connect(this.master); s.start();
    this.amb = { f, g };
    const ws = c.createBufferSource(); ws.buffer = nb; ws.loop = true;
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 700; wf.Q.value = 0.8;
    const wg = c.createGain(); wg.gain.value = 0; ws.connect(wf); wf.connect(wg); wg.connect(this.master); ws.start();
    this.windN = { f: wf, g: wg };
    const pad = c.createGain(); pad.gain.value = 0; pad.connect(this.master);
    const pf = c.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 900; pf.connect(pad);
    this.padOsc = [0, 1, 2].map(i => { const o = c.createOscillator(); o.type = i === 2 ? 'sine' : 'triangle'; o.frequency.value = 110; o.connect(pf); o.start(); return o; });
    this.pad = pad;
  }
  setMuted(m) {
    this.muted = m; localStorage.setItem(KEY, m ? '1' : '0');
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }
  ok(name, gap = 0.05) { if (!this.ctx || this.muted) return false; const t = this.ctx.currentTime; if (this.last[name] && t - this.last[name] < gap) return false; this.last[name] = t; return true; }
  tone(freq, dur, type = 'sine', vol = 0.25, when = 0, slide = 0, dest) {
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.master); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  noise(dur, freq, vol = 0.25, type = 'lowpass', q = 1, when = 0, sweep = 0) {
    const c = this.ctx, t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this.nbuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  // --- game sounds ---
  jump(pitch = 1) { if (!this.ok('jump', 0.04)) return; this.tone(300 * pitch, 0.16, 'square', 0.07, 0, 2.1); this.noise(0.08, 2500, 0.05, 'highpass'); }
  land(speed) { if (!this.ok('land', 0.05)) return; const v = Math.min(1, speed / 25); this.noise(0.12 + v * 0.25, 300 + v * 300, 0.12 + v * 0.35, 'lowpass', 1, 0, 0.4); if (v > 0.5) this.tone(70, 0.35, 'sine', 0.35 * v, 0, 0.5); }
  clank(s = 1) {
    if (!this.ok('clank', 0.07)) return;
    const v = Math.min(1, 0.35 + s / 12);
    [1, 1.34, 2.03, 2.71].forEach((m, i) => this.tone(520 * m * (0.95 + Math.random() * 0.1), 0.25 + i * 0.05, i % 2 ? 'square' : 'triangle', 0.05 * v, 0));
    this.noise(0.06, 4000, 0.12 * v, 'bandpass', 3);
  }
  rattle() { if (!this.ok('rattle', 0.18)) return; for (let i = 0; i < 3; i++) this.tone(900 + Math.random() * 900, 0.05, 'square', 0.018, i * 0.04); }
  bounce() { if (!this.ok('bounce', 0.08)) return; this.tone(160, 0.45, 'sine', 0.3, 0, 3.2); this.tone(320, 0.3, 'triangle', 0.08, 0.02, 2.4); }
  // chain under too much load: a groaning metal creak plus scraping boots
  strain() { if (!this.ok('strain', 0.45)) return; this.tone(70 + Math.random() * 20, 0.4, 'sawtooth', 0.05, 0, 1.25); this.noise(0.35, 2600, 0.05, 'bandpass', 6, 0, 0.6); this.noise(0.25, 500, 0.07, 'lowpass', 1, 0.05); }
  crack() { if (!this.ok('crack', 0.08)) return; for (let i = 0; i < 5; i++) this.noise(0.04, 1500 + Math.random() * 2500, 0.1, 'bandpass', 4, i * 0.09); }
  crumble() { if (!this.ok('crumble', 0.1)) return; this.noise(0.7, 900, 0.3, 'lowpass', 1, 0, 0.2); this.tone(90, 0.5, 'sawtooth', 0.06, 0, 0.5); }
  hit() { if (!this.ok('hit', 0.08)) return; this.tone(140, 0.25, 'square', 0.2, 0, 0.4); this.noise(0.2, 1200, 0.3, 'lowpass', 1, 0, 0.3); this.tone(880, 0.12, 'sine', 0.08, 0.04, 1.5); }
  mantle() { if (!this.ok('mantle', 0.1)) return; this.noise(0.12, 1800, 0.06, 'bandpass', 2); this.tone(240, 0.12, 'triangle', 0.06, 0, 1.6); }
  heave() { if (!this.ok('heave', 0.1)) return; this.noise(0.3, 600, 0.12, 'bandpass', 2, 0, 3); this.tone(180, 0.2, 'sawtooth', 0.06, 0, 1.8); }
  scream(pitch = 1) {
    if (!this.ok('scream' + pitch, 1.2)) return;
    const c = this.ctx, t = c.currentTime, dur = 1.6;
    const o = c.createOscillator(); o.type = 'sawtooth';
    const base = 430 * pitch; o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * 1.15, t + 0.15); o.frequency.exponentialRampToValueAtTime(base * 0.45, t + dur);
    const lfo = c.createOscillator(); lfo.frequency.value = 7; const lg = c.createGain(); lg.gain.value = 18 * pitch; lfo.connect(lg); lg.connect(o.frequency);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.06); g.gain.setValueAtTime(0.16, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 800; f1.Q.value = 5;
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1250; f2.Q.value = 6;
    const mix = c.createGain(); mix.gain.value = 1.4;
    o.connect(f1); o.connect(f2); f1.connect(mix); f2.connect(mix); mix.connect(g); g.connect(this.master);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
  }
  whoosh() { if (!this.ok('whoosh', 0.3)) return; this.noise(0.6, 500, 0.2, 'bandpass', 1.5, 0, 4); }
  thunder() { if (!this.ok('thunder', 2)) return; this.noise(2.2, 300, 0.45, 'lowpass', 0.8, 0, 0.25); this.noise(0.3, 2000, 0.2, 'lowpass', 1); }
  zone() { if (!this.ok('zone', 1)) return; [0, 4, 7, 12].forEach((s, i) => this.tone(330 * Math.pow(2, s / 12), 0.9, 'triangle', 0.09, i * 0.09)); }
  checkpoint() { if (!this.ok('cp', 0.5)) return; [0, 7, 12].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), 0.35, 'square', 0.06, i * 0.07)); }
  fanfare() {
    if (!this.ctx || this.muted) return;
    const seq = [0, 4, 7, 12, 7, 12, 16, 19, 24];
    seq.forEach((s, i) => { this.tone(262 * Math.pow(2, s / 12), 0.4, 'square', 0.07, i * 0.12); this.tone(131 * Math.pow(2, s / 12), 0.5, 'triangle', 0.08, i * 0.12); });
    for (let i = 0; i < 6; i++) this.noise(0.5, 3000, 0.08, 'highpass', 1, 1.2 + i * 0.25);
  }
  firework() { if (!this.ok('fw', 0.15)) return; this.noise(0.5, 1800, 0.12, 'bandpass', 1, 0, 0.3); }
  gameOver() { if (!this.ctx || this.muted) return; [7, 3, 0, -5].forEach((s, i) => this.tone(220 * Math.pow(2, s / 12), 0.5, 'sawtooth', 0.06, i * 0.2)); }
  click() { if (!this.ok('click', 0.03)) return; this.tone(700, 0.05, 'square', 0.04); }
  tideWarn() { if (!this.ok('tide', 1.5)) return; this.tone(200, 0.4, 'sine', 0.12, 0, 0.8); this.tone(150, 0.4, 'sine', 0.12, 0.45, 0.8); }
  // continuous: ambience per zone, wind strength, tension creak
  ambience(zone, wind, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const roots = [98, 110, 92.5, 130.8, 82.4, 73.4];
    const r = roots[zone] || 98;
    this.padOsc[0].frequency.setTargetAtTime(r, t, 0.8); this.padOsc[1].frequency.setTargetAtTime(r * 1.5, t, 0.8); this.padOsc[2].frequency.setTargetAtTime(r * 2.52, t, 0.8);
    this.pad.gain.setTargetAtTime(active ? 0.03 : 0.015, t, 0.5);
    const ambF = [300, 500, 380, 900, 700, 200][zone] || 400;
    this.amb.f.frequency.setTargetAtTime(ambF, t, 0.5);
    this.amb.g.gain.setTargetAtTime(active ? [0.05, 0.035, 0.03, 0.03, 0.06, 0.015][zone] : 0.02, t, 0.5);
    this.windN.g.gain.setTargetAtTime(Math.min(0.25, wind * 0.03), t, 0.15);
    this.windN.f.frequency.setTargetAtTime(500 + wind * 80, t, 0.2);
  }
}
