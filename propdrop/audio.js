// Lamp Shady sound: everything synthesized with WebAudio, no files.
let ctx = null, master = null, sfx = null, music = null, noiseBuf = null, comp = null;
export const SND = {
  vol: +(localStorage.getItem('ls_vol') ?? 0.8),
  music: localStorage.getItem('ls_music') !== '0',
  listener: { x: 0, y: 0, z: 0, yaw: 0 },
};
function init() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = SND.vol; master.connect(ctx.destination);
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(master);
  sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(comp);
  music = ctx.createGain(); music.gain.value = SND.music ? 0.22 : 0; music.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
export function unlock() { const c = init(); if (c && c.state === 'suspended') c.resume(); }
export function setVolume(v) { SND.vol = v; localStorage.setItem('ls_vol', String(v)); if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.03); }
export function setMusic(on) { SND.music = on; localStorage.setItem('ls_music', on ? '1' : '0'); if (music) music.gain.setTargetAtTime(on ? 0.22 : 0, ctx.currentTime, 0.2); }
const ok = () => ctx && ctx.state === 'running' && SND.vol > 0 && !SND.quiet;

function out(bus, pos) {
  if (!pos) return bus || sfx;
  // simple spatialisation relative to the listener: distance gain + stereo pan
  const L = SND.listener, dx = pos[0] - L.x, dz = pos[2] - L.z, dy = (pos[1] || 0) - L.y;
  const dist = Math.hypot(dx, dy, dz);
  const g = ctx.createGain(); g.gain.value = Math.max(0.04, Math.min(1, 3 / (dist + 2.2)));
  let node = g;
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    // right vector for forward (sin yaw, cos yaw) is (-cos yaw, sin yaw)
    const rx = -Math.cos(L.yaw), rz = Math.sin(L.yaw);
    p.pan.value = dist > 0.01 ? Math.max(-0.9, Math.min(0.9, (dx * rx + dz * rz) / dist)) : 0;
    g.connect(p); p.connect(bus || sfx);
  } else g.connect(bus || sfx);
  return node;
}
function tone(f0, f1, dur, type = 'sine', vol = 0.3, when = 0, dest) {
  const t = ctx.currentTime + when; const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest || sfx); o.start(t); o.stop(t + dur + 0.05); return o;
}
function noise(dur, f0, f1, vol = 0.3, q = 1, type = 'bandpass', when = 0, dest) {
  const t = ctx.currentTime + when; const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(dest || sfx); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
// vibrato voice (for kazoo / honk style taunts)
function voice(notes, type, vol, dest, opts = {}) {
  let t = 0;
  for (const [f, d] of notes) {
    if (f > 0) {
      const tt = ctx.currentTime + t; const o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, tt); if (opts.bend) o.frequency.exponentialRampToValueAtTime(f * opts.bend, tt + d);
      lfo.frequency.value = opts.vib || 6; lg.gain.value = f * (opts.vd || 0.02); lfo.connect(lg); lg.connect(o.frequency);
      const flt = ctx.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = opts.formant || 1200; flt.Q.value = opts.q || 1.2;
      g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(vol, tt + 0.02); g.gain.setValueAtTime(vol, tt + d * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, tt + d);
      o.connect(flt); flt.connect(g); g.connect(dest); o.start(tt); o.stop(tt + d + 0.05); lfo.start(tt); lfo.stop(tt + d + 0.05);
    }
    t += d;
  }
}
let lastStep = 0;
export const TAUNTS = ['Kazoo solo', 'Rubber duck', 'Slide whistle', 'Boing', 'Raspberry', 'Bike horn', 'Tiny doorbell', 'Chicken'];
export const play = {
  click() { if (!ok()) return; tone(520, 700, 0.05, 'triangle', 0.08); },
  move() { if (!ok()) return; tone(880, 900, 0.03, 'sine', 0.03); },
  tick(hi) { if (!ok()) return; tone(hi ? 1320 : 990, hi ? 1320 : 990, 0.08, 'square', 0.06); },
  release() { if (!ok()) return; tone(196, 196, 0.5, 'sawtooth', 0.12); tone(247, 247, 0.5, 'sawtooth', 0.1, 0.0); tone(294, 294, 0.7, 'sawtooth', 0.1, 0.15); noise(0.4, 400, 3000, 0.06, 0.7); },
  step(pos) { if (!ok()) return; const n = performance.now(); if (n - lastStep < 90) return; lastStep = n; noise(0.05, 700, 300, 0.05, 2, 'bandpass', 0, out(null, pos)); },
  hop(pos, size = 1) { if (!ok()) return; const d = out(null, pos); tone(300 / size, 180 / size, 0.08, 'sine', 0.08, 0, d); noise(0.05, 900, 400, 0.04, 2, 'bandpass', 0, d); },
  jump(pos) { if (!ok()) return; tone(260, 620, 0.16, 'sine', 0.12, 0, out(null, pos)); },
  land(pos) { if (!ok()) return; noise(0.08, 500, 150, 0.08, 1, 'lowpass', 0, out(null, pos)); },
  poof(pos) { if (!ok()) return; const d = out(null, pos); noise(0.35, 3000, 400, 0.18, 0.8, 'bandpass', 0, d); tone(900, 200, 0.25, 'sine', 0.08, 0.02, d); tone(1400, 2400, 0.12, 'triangle', 0.04, 0.12, d); },
  lock() { if (!ok()) return; tone(180, 120, 0.09, 'square', 0.08); noise(0.06, 2000, 800, 0.08, 2); },
  unlock() { if (!ok()) return; tone(240, 360, 0.07, 'square', 0.06); },
  zap(pos) { if (!ok()) return; const d = out(null, pos); tone(1800, 200, 0.22, 'sawtooth', 0.09, 0, d); tone(2400, 300, 0.18, 'square', 0.04, 0.01, d); noise(0.15, 5000, 1500, 0.06, 1, 'highpass', 0, d); },
  miss(pos) { if (!ok()) return; const d = out(null, pos); tone(150, 110, 0.3, 'sawtooth', 0.12, 0.08, d); tone(155, 112, 0.3, 'square', 0.06, 0.08, d); },
  hit(pos) { if (!ok()) return; const d = out(null, pos); noise(0.2, 2500, 300, 0.25, 0.7, 'bandpass', 0, d); tone(700, 1100, 0.12, 'square', 0.08, 0.02, d); },
  tag(pos) { if (!ok()) return; const d = out(null, pos); noise(0.3, 4000, 500, 0.2, 0.6, 'bandpass', 0, d); [784, 988, 1175, 1568].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.12, 0.05 + i * 0.07, d)); },
  tagged() { if (!ok()) return; [523, 440, 349, 262].forEach((f, i) => tone(f, f * 0.98, 0.22, 'triangle', 0.14, i * 0.12)); },
  overheat() { if (!ok()) return; tone(900, 80, 1.1, 'sawtooth', 0.1); noise(1.0, 3000, 200, 0.1, 0.8); },
  win() { if (!ok()) return; [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.13, i * 0.1)); },
  lose() { if (!ok()) return; [392, 370, 349, 330].forEach((f, i) => tone(f, f * 0.97, 0.3, 'triangle', 0.12, i * 0.18)); },
  heart(k = 1) { if (!ok()) return; tone(62, 48, 0.12, 'sine', 0.22 * k); tone(58, 44, 0.12, 'sine', 0.16 * k, 0.17); },
  warn() { if (!ok()) return; tone(660, 660, 0.12, 'square', 0.07); tone(660, 660, 0.12, 'square', 0.07, 0.2); },
  taunt(i, pos) {
    if (!ok()) return; const d = out(null, pos);
    switch (i % TAUNTS.length) {
      case 0: voice([[392, 0.16], [440, 0.16], [494, 0.16], [392, 0.3], [0, 0.06], [587, 0.4]], 'sawtooth', 0.22, d, { formant: 1100, q: 2, vib: 7, vd: 0.015 }); break;
      case 1: voice([[620, 0.12], [0, 0.06], [620, 0.16]], 'sawtooth', 0.25, d, { formant: 1400, q: 3, bend: 0.75 }); break;
      case 2: { const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(500, t); o.frequency.exponentialRampToValueAtTime(1800, t + 0.45); o.frequency.exponentialRampToValueAtTime(400, t + 0.9); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.03); g.gain.setValueAtTime(0.2, t + 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95); o.connect(g); g.connect(d); o.start(t); o.stop(t + 1); break; }
      case 3: for (let k = 0; k < 3; k++) tone(180 + k * 20, 600 + k * 80, 0.18, 'sine', 0.22, k * 0.14, d); break;
      case 4: voice([[90, 0.55]], 'sawtooth', 0.28, d, { formant: 400, q: 0.8, vib: 28, vd: 0.25 }); break;
      case 5: voice([[330, 0.14], [0, 0.07], [330, 0.2]], 'square', 0.2, d, { formant: 900, q: 1.5, bend: 1.04 }); break;
      case 6: tone(1320, 1320, 0.5, 'sine', 0.18, 0, d); tone(1047, 1047, 0.7, 'sine', 0.18, 0.28, d); break;
      case 7: voice([[700, 0.08], [0, 0.05], [700, 0.08], [0, 0.05], [900, 0.25]], 'sawtooth', 0.2, d, { formant: 1600, q: 2.5, bend: 0.8 }); break;
    }
  },
};

// ---- music: a mellow lounge loop (Dm7 G7 Cmaj7 A7) scheduled ahead
let musicOn = false, nextBar = 0, bar = 0, timer = null;
const CH = [[146.8, 174.6, 220, 261.6], [196, 246.9, 293.7, 349.2], [130.8, 164.8, 196, 246.9], [110, 138.6, 164.8, 196]];
const BASS = [[73.4, 87.3, 110, 98], [98, 123.5, 146.8, 110], [65.4, 82.4, 98, 110.0], [55, 69.3, 82.4, 92.5]];
function schedBar(t, i) {
  const spb = 60 / 96, ch = CH[i % 4], bs = BASS[i % 4];
  for (let b = 0; b < 4; b++) {
    const tt = t + b * spb;
    // bass walk
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = bs[b];
    g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(0.35, tt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, tt + spb * 0.9); o.connect(g); g.connect(music); o.start(tt); o.stop(tt + spb);
    // brush
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 5000; const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, tt + spb * 0.5); ng.gain.exponentialRampToValueAtTime(0.05, tt + spb * 0.52); ng.gain.exponentialRampToValueAtTime(0.0001, tt + spb * 0.7);
    s.connect(f); f.connect(ng); ng.connect(music); s.start(tt + spb * 0.5, Math.random()); s.stop(tt + spb * 0.8);
  }
  // soft keys: chord stabs on 2 and 4
  for (const b of [1, 3]) for (const fr of ch) {
    const tt = t + b * spb + 0.02; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = fr * 2;
    g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(0.06, tt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, tt + spb * 1.2); o.connect(g); g.connect(music); o.start(tt); o.stop(tt + spb * 1.3);
  }
}
export function startMusic() {
  if (!init() || musicOn) return; musicOn = true; nextBar = ctx.currentTime + 0.2;
  timer = setInterval(() => { if (!musicOn || ctx.state !== 'running') return; while (nextBar < ctx.currentTime + 1.5) { schedBar(nextBar, bar++); nextBar += 4 * 60 / 96; } }, 300);
}
export function stopMusic() { musicOn = false; if (timer) clearInterval(timer); timer = null; }
