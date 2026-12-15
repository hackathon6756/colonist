// Noodle Tag sound: everything synthesized with WebAudio.
let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
export const SFX = {
  muted: localStorage.getItem('nt_mute') === '1',
  music: localStorage.getItem('nt_music') !== '0',
};
function init() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = SFX.muted ? 0 : 0.8; master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(comp);
  musicBus = ctx.createGain(); musicBus.gain.value = SFX.music ? 0.32 : 0; musicBus.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
export function unlock() { const c = init(); if (c && c.state === 'suspended') c.resume(); }
export function setMuted(m) { SFX.muted = m; localStorage.setItem('nt_mute', m ? '1' : '0'); if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02); }
export function setMusic(m) { SFX.music = m; localStorage.setItem('nt_music', m ? '1' : '0'); if (musicBus) musicBus.gain.setTargetAtTime(m ? 0.32 : 0, ctx.currentTime, 0.1); }
const ok = () => ctx && !SFX.muted && !SFX.quiet && ctx.state === 'running';

function tone(f0, f1, dur, type = 'sine', vol = 0.3, when = 0, bus) {
  const t = ctx.currentTime + when; const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus || sfxBus); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, f0, f1, vol = 0.3, q = 1, type = 'bandpass', when = 0, bus) {
  const t = ctx.currentTime + when; const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus || sfxBus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
let lastStep = 0;
export const play = {
  click() { if (!ok()) return; tone(660, 880, 0.06, 'square', 0.08); },
  hover() { if (!ok()) return; tone(900, 1000, 0.03, 'sine', 0.04); },
  step(v = 1) { if (!ok()) return; const n = performance.now(); if (n - lastStep < 60) return; lastStep = n; noise(0.05, 900, 400, 0.05 * v, 2); },
  dive() { if (!ok()) return; noise(0.35, 400, 2400, 0.22, 1.2); tone(300, 160, 0.2, 'triangle', 0.08); },
  flop() { if (!ok()) return; tone(160, 60, 0.18, 'sine', 0.3); noise(0.12, 500, 120, 0.15, 1, 'lowpass'); },
  land(v = 1) { if (!ok()) return; tone(120, 55, 0.12, 'sine', 0.18 * v); },
  tag() { if (!ok()) return; tone(880, 220, 0.25, 'square', 0.18); tone(1320, 440, 0.18, 'triangle', 0.15, 0.02); noise(0.2, 3000, 600, 0.25, 0.8); tone(90, 40, 0.3, 'sine', 0.4); },
  bonk() { if (!ok()) return; tone(520, 180, 0.12, 'square', 0.12); },
  boing() { if (!ok()) return; tone(180, 620, 0.28, 'sine', 0.22); tone(190, 640, 0.28, 'triangle', 0.08, 0.01); },
  pad() { if (!ok()) return; noise(0.5, 300, 3000, 0.25, 0.7); tone(200, 900, 0.4, 'sawtooth', 0.06); },
  splash() { if (!ok()) return; tone(900, 120, 0.5, 'sine', 0.18); noise(0.6, 2500, 300, 0.2, 0.6); },
  sizzle() { if (!ok()) return; noise(0.7, 5000, 2000, 0.22, 0.4, 'highpass'); tone(400, 90, 0.4, 'sawtooth', 0.08); },
  respawn() { if (!ok()) return; [523, 659, 784].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.1, i * 0.06)); },
  count(n) { if (!ok()) return; tone(n ? 660 : 990, n ? 660 : 990, n ? 0.18 : 0.5, 'square', 0.14); if (!n) tone(1320, 1320, 0.5, 'triangle', 0.1); },
  tick(fast) { if (!ok()) return; tone(fast ? 1800 : 1400, fast ? 1800 : 1400, 0.035, 'square', 0.07); },
  boom() { if (!ok()) return; noise(1.3, 1800, 60, 0.7, 0.5, 'lowpass'); tone(110, 30, 0.9, 'sine', 0.6); tone(70, 25, 1.2, 'triangle', 0.3); },
  freeze() { if (!ok()) return; [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, f * 0.98, 0.25, 'triangle', 0.08, i * 0.04)); noise(0.3, 6000, 3000, 0.12, 1, 'highpass'); },
  thaw() { if (!ok()) return; [3136, 2637, 2093, 1568].forEach((f, i) => tone(f, f, 0.15, 'sine', 0.08, i * 0.04)); tone(400, 800, 0.2, 'triangle', 0.08); },
  cannon() { if (!ok()) return; noise(0.6, 900, 80, 0.5, 0.6, 'lowpass'); tone(80, 35, 0.4, 'sine', 0.4); },
  whack() { if (!ok()) return; tone(300, 80, 0.2, 'square', 0.2); noise(0.15, 2000, 400, 0.25, 1); },
  portal() { if (!ok()) return; tone(300, 1600, 0.3, 'sine', 0.15); tone(1600, 300, 0.3, 'sine', 0.1, 0.15); },
  gust() { if (!ok()) return; noise(2.2, 300, 900, 0.18, 0.5); },
  warn() { if (!ok()) return; tone(880, 880, 0.08, 'square', 0.06); tone(660, 660, 0.08, 'square', 0.06, 0.12); },
  win() { if (!ok()) return; [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 'square', 0.1, i * 0.11)); [262, 330, 392].forEach(f => tone(f, f, 0.9, 'triangle', 0.08, 0.66)); },
  round() { if (!ok()) return; [392, 523, 659].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.12, i * 0.08)); },
  lose() { if (!ok()) return; [392, 349, 311, 262].forEach((f, i) => tone(f, f * 0.98, 0.22, 'triangle', 0.12, i * 0.14)); },
  pop() { if (!ok()) return; tone(1200, 300, 0.07, 'sine', 0.12); },
  strobe() { if (!ok()) return; tone(60, 60, 0.3, 'sawtooth', 0.12); },
};

// ---------------- music: tiny step sequencer ----------------
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10] };
let seq = null;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
export function startMusic(cfg) {
  stopMusic(); if (!init()) return;
  const bpm = cfg.bpm || 118, root = cfg.root || 60, sc = SCALES[cfg.scale] || SCALES.major;
  const step = 60 / bpm / 4; let next = ctx.currentTime + 0.1, i = 0;
  const prog = [0, 5, 3, 4];
  let seed = root * 7 + bpm;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const mel = Array.from({ length: 32 }, () => rnd() < 0.55 ? Math.floor(rnd() * 7) : -1);
  seq = setInterval(() => {
    if (!ctx) return;
    while (next < ctx.currentTime + 0.25) {
      const bar = Math.floor(i / 16) % 4, s = i % 16, deg = prog[bar];
      const when = next - ctx.currentTime;
      if (SFX.music && !SFX.muted) {
        if (s % 4 === 0 || (cfg.four && s % 4 === 0)) { tone(110, 40, 0.18, 'sine', 0.5, when, musicBus); }
        if (s % 8 === 4) noise(0.12, 2500, 1200, 0.18, 0.8, 'bandpass', when, musicBus);
        if (s % 2 === 1) noise(0.03, 9000, 7000, 0.06, 1, 'highpass', when, musicBus);
        if (s % 4 === 2 || s % 8 === 0) { const n = root - 24 + sc[deg % 7] + (deg >= 7 ? 12 : 0); tone(mtof(n), mtof(n), step * 1.8, 'sawtooth', 0.09, when, musicBus); }
        const m = mel[(i % 32)];
        if (m >= 0 && s % 2 === 0) { const n = root + sc[(m + deg) % 7] + ((m + deg) >= 7 ? 12 : 0); tone(mtof(n), mtof(n), step * 1.6, 'triangle', 0.07, when, musicBus); }
      }
      next += step; i++;
    }
  }, 60);
}
export function stopMusic() { if (seq) clearInterval(seq); seq = null; }
