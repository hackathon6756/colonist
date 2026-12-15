// Tiny WebAudio synth for Toss Up. Mute is saved in localStorage.
let ctx = null, master = null, noiseBuf = null;
let muted = false;
try { muted = localStorage.getItem('tossup.mute') === '1'; } catch (e) { }
const last = {};

function init() {
  if (ctx) return ctx;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
  return ctx;
}
export function unlock() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); }
export function isMuted() { return muted; }
export function setMuted(m) { muted = m; try { localStorage.setItem('tossup.mute', m ? '1' : '0'); } catch (e) { } if (master) master.gain.value = m ? 0 : 0.55; }

function tone(type, f0, f1, dur, vol = 0.3, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol, freq = 1200, q = 1, type = 'bandpass', delay = 0, f1) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.5 + Math.random();
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
function rate(key, ms) { const n = performance.now(); if (last[key] && n - last[key] < ms) return false; last[key] = n; return true; }

export const sfx = {
  click() { tone('triangle', 660, 880, 0.07, 0.15); },
  swing() { if (!rate('swing', 40)) return; noise(0.12, 0.08, 1800, 0.8, 'bandpass', 0, 600); },
  hit(s = 1) { if (!rate('hit', 30)) return; tone('sine', 180 * (s > 1 ? 0.8 : 1), 60, 0.18, 0.45); noise(0.08, 0.35, 900, 0.7); if (s > 1) tone('square', 900, 400, 0.05, 0.06); },
  thud(s = 1) { if (!rate('thud', 60)) return; tone('sine', 110, 40, 0.22, Math.min(0.5, 0.15 * s)); noise(0.1, 0.12 * s, 300, 0.6, 'lowpass'); },
  bonk() { if (!rate('bonk', 60)) return; tone('square', 520, 260, 0.12, 0.12); tone('sine', 130, 50, 0.2, 0.4); },
  jump() { if (!rate('jump', 50)) return; tone('sine', 300, 620, 0.14, 0.12); },
  grab() { if (!rate('grab', 60)) return; tone('triangle', 900, 1300, 0.05, 0.08); },
  lift() { tone('sawtooth', 160, 320, 0.25, 0.06); },
  toss() { noise(0.3, 0.2, 700, 0.7, 'bandpass', 0, 2500); },
  yeet() { noise(0.45, 0.3, 500, 0.8, 'bandpass', 0, 3200); tone('triangle', 400, 1200, 0.3, 0.1); },
  ko() { [0, 0.09, 0.18].forEach((d, i) => tone('triangle', 1400 - i * 180, 1200 - i * 180, 0.12, 0.12, d)); tone('sine', 220, 80, 0.4, 0.3); },
  wake() { tone('sine', 300, 600, 0.15, 0.1); },
  out(how) {
    tone('sawtooth', 820, 160, 0.9, 0.08); tone('sine', 640, 120, 0.9, 0.12);
    if (how === 'splash') noise(0.6, 0.35, 900, 0.5, 'lowpass', 0.3);
    else if (how === 'burn') noise(0.7, 0.3, 2500, 0.4, 'highpass', 0.05);
    else noise(0.3, 0.12, 200, 1, 'lowpass', 0.5);
  },
  count(n) { tone('square', n ? 520 : 1040, n ? 520 : 1040, n ? 0.12 : 0.35, 0.12); },
  roundEnd() { [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 0.16, 0.15, i * 0.09)); },
  win() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone('triangle', f, f, 0.2, 0.16, i * 0.11)); noise(1.6, 0.12, 3000, 0.3, 'highpass', 0.1); },
  cheer() { noise(1.4, 0.16, 1500, 0.4, 'bandpass', 0, 2500); },
  wind() { noise(2.0, 0.35, 400, 0.6, 'bandpass', 0, 1400); },
  windwarn() { tone('sine', 300, 500, 0.5, 0.08); noise(1.4, 0.12, 300, 0.6, 'bandpass', 0, 800); },
  thunder() { noise(1.8, 0.45, 160, 0.4, 'lowpass', 0.1); },
  crack() { if (!rate('crack', 80)) return; noise(0.12, 0.25, 2500, 2); tone('square', 120, 80, 0.06, 0.05); },
  crumble() { noise(0.6, 0.3, 300, 0.8, 'lowpass'); },
  hatch() { if (!rate('hatch', 100)) return; noise(0.5, 0.3, 1200, 0.7, 'bandpass', 0, 300); tone('sine', 200, 900, 0.3, 0.1); },
  slip() { tone('sine', 700, 300, 0.2, 0.08); },
  climb() { tone('triangle', 400, 700, 0.12, 0.08); },
  sudden() { [440, 415, 392, 370].forEach((f, i) => tone('sawtooth', f, f, 0.18, 0.07, i * 0.16)); },
  slowmo() { tone('sine', 300, 70, 1.2, 0.25); },
};
