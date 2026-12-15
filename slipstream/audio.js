// Slipstream sound: all synthesized with WebAudio.
export class Sfx {
  constructor() {
    this.muted = localStorage.getItem('sl_mute') === '1';
    this.ctx = null; this.eng = null;
  }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.55; this.master.connect(c.destination);
    // noise buffer
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    // engine
    const o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square'; o3.type = 'triangle';
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; f.Q.value = 3;
    const g = c.createGain(); g.gain.value = 0;
    const g2 = c.createGain(); g2.gain.value = 0.35; const g3 = c.createGain(); g3.gain.value = 0.5;
    o1.connect(f); o2.connect(g2); g2.connect(f); o3.connect(g3); g3.connect(f); f.connect(g); g.connect(this.master);
    o1.start(); o2.start(); o3.start();
    this.eng = { o1, o2, o3, f, g };
    // skid + wind
    const mk = (type, freq, q) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = freq; fl.Q.value = q; const gg = c.createGain(); gg.gain.value = 0; s.connect(fl); fl.connect(gg); gg.connect(this.master); s.start(); return { s, fl, g: gg }; };
    this.skid = mk('bandpass', 1400, 4);
    this.wind = mk('lowpass', 500, 0.5);
    this.scr = mk('bandpass', 3200, 2);
  }
  setMuted(m) {
    this.muted = m; localStorage.setItem('sl_mute', m ? '1' : '0');
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05);
  }
  // continuous engine update
  drive(speed, thr, slip, scrape, active, boost) {
    if (!this.eng) return;
    const t = this.ctx.currentTime, e = this.eng;
    const span = 15, gear = Math.min(5, Math.floor(speed / span));
    const rpm = Math.min(1.3, (speed - gear * span) / span + (gear ? 0.25 : 0));
    const base = 46 + rpm * 70 + gear * 9 + (thr ? 6 : 0);
    e.o1.frequency.setTargetAtTime(base, t, 0.03);
    e.o2.frequency.setTargetAtTime(base * 0.5, t, 0.03);
    e.o3.frequency.setTargetAtTime(base * 2.01, t, 0.03);
    e.f.frequency.setTargetAtTime(380 + rpm * 900 + (thr ? 500 : 0) + (boost ? 800 : 0), t, 0.05);
    e.g.gain.setTargetAtTime(active ? (thr ? 0.16 : 0.09) : 0, t, 0.08);
    this.skid.g.gain.setTargetAtTime(active ? Math.min(0.22, Math.max(0, slip - 3) * 0.025) : 0, t, 0.05);
    this.wind.g.gain.setTargetAtTime(active ? Math.min(0.2, speed * speed / 14000) : 0, t, 0.1);
    this.scr.g.gain.setTargetAtTime(active ? scrape * 0.25 : 0, t, 0.03);
  }
  tone(freq, dur, type = 'sine', vol = 0.3, when = 0, slide = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  noiseHit(dur, freq, vol = 0.3, type = 'lowpass', sweep = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(freq * sweep, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  beep(go) { if (go) { this.tone(880, 0.5, 'square', 0.18); this.tone(1320, 0.5, 'sine', 0.15); } else this.tone(440, 0.22, 'square', 0.16); }
  checkpoint(good) { this.tone(good ? 988 : 784, 0.14, 'triangle', 0.25); this.tone(good ? 1480 : 1046, 0.25, 'triangle', 0.22, 0.08); }
  boost() { this.noiseHit(0.7, 400, 0.35, 'bandpass', 8); this.tone(180, 0.5, 'sawtooth', 0.08, 0, 3); }
  land(v) { this.tone(90, 0.25, 'sine', Math.min(0.5, v * 0.03), 0, 0.5); this.noiseHit(0.18, 600, Math.min(0.3, v * 0.02)); }
  wall(v) { this.noiseHit(0.15, 1800, Math.min(0.35, v * 0.03), 'bandpass'); this.tone(140, 0.12, 'square', Math.min(0.12, v * 0.01), 0, 0.6); }
  finish() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.22, i * 0.09)); }
  click() { this.tone(660, 0.06, 'triangle', 0.12); }
  respawn() { this.tone(300, 0.25, 'sine', 0.2, 0, 2.5); }
  lap() { this.tone(660, 0.12, 'square', 0.14); this.tone(990, 0.3, 'square', 0.14, 0.12); }
}
