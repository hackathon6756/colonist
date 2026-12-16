// BREAKWATER audio: procedural WebAudio SFX and a small step-sequencer for music. No files.
(function () {
  'use strict';
  const BW = window.BW = window.BW || {};
  let ctx = null, master, comp, musicBus, sfxBus, duckG, noiseBuf = null, duckUntil = 0;
  const vol = { master: 0.8, music: 0.6, sfx: 0.9, mute: false };
  const lastPlay = {};

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain(); musicBus = ctx.createGain(); sfxBus = ctx.createGain();
    duckG = ctx.createGain(); musicBus.connect(duckG); duckG.connect(master); sfxBus.connect(master); master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); let s = 12345; for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x3fffffff) - 1; }
    applyVol(); return ctx;
  }
  function applyVol() { if (!ctx) return; const t = ctx.currentTime; master.gain.setTargetAtTime(vol.mute ? 0 : vol.master, t, 0.02); musicBus.gain.setTargetAtTime(vol.music * 0.55, t, 0.05); sfxBus.gain.setTargetAtTime(vol.sfx * 0.7, t, 0.02); }
  // music ducking: dip the music under big moments so the hit reads, then swell back
  function duck(depth, dur) {
    if (!ctx || !duckG) return;
    const t = ctx.currentTime, g = duckG.gain, lvl = Math.max(0.15, 1 - depth);
    const cur = g.value, to = t < duckUntil ? Math.min(lvl, cur) : lvl;
    g.cancelScheduledValues(t); g.setValueAtTime(cur, t); g.linearRampToValueAtTime(to, t + 0.03);
    duckUntil = Math.max(duckUntil, t + dur); g.setTargetAtTime(1, duckUntil, Math.max(0.08, dur * 0.35));
  }
  function unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume().catch(() => { }); }
  ['keydown', 'pointerdown', 'touchstart'].forEach(ev => window.addEventListener(ev, unlock, { passive: true }));

  // ---- primitive voices ----
  function out(pan) {
    if (!pan) return sfxBus;
    if (!ctx.createStereoPanner) return sfxBus;
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(sfxBus); return p;
  }
  function tone(o) { // {type,f,f2,t,a,d,v,dest,when,q,filt}
    const t0 = (o.when || ctx.currentTime), osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'square'; osc.frequency.setValueAtTime(o.f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t0 + (o.slide || o.d || 0.1));
    if (o.det) osc.detune.value = o.det;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(o.v || 0.2, t0 + (o.a || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.a || 0.005) + (o.d || 0.1));
    let node = osc;
    if (o.filt) { const f = ctx.createBiquadFilter(); f.type = o.filtType || 'lowpass'; f.frequency.setValueAtTime(o.filt, t0); if (o.filt2) f.frequency.exponentialRampToValueAtTime(o.filt2, t0 + (o.d || 0.1)); f.Q.value = o.q || 1; osc.connect(f); node = f; }
    node.connect(g); g.connect(o.dest || sfxBus);
    osc.start(t0); osc.stop(t0 + (o.a || 0.005) + (o.d || 0.1) + 0.05);
  }
  function noise(o) { // {t,d,v,filt,filt2,type,q,dest,when}
    const t0 = (o.when || ctx.currentTime), src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    src.buffer = noiseBuf; src.loop = true; f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.filt || 2000, t0);
    if (o.filt2) f.frequency.exponentialRampToValueAtTime(o.filt2, t0 + (o.d || 0.1)); f.Q.value = o.q || 0.8;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(o.v || 0.2, t0 + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.a || 0.004) + (o.d || 0.1));
    src.connect(f); f.connect(g); g.connect(o.dest || sfxBus); src.start(t0, Math.random() * 0.5); src.stop(t0 + (o.d || 0.1) + 0.06);
  }

  // ---- SFX recipes ----
  const R = {
    shot_pistol(v, d) { tone({ type: 'square', f: 880, f2: 220, d: 0.07, v: 0.12 * v, dest: d, filt: 3000 }); noise({ d: 0.04, v: 0.1 * v, filt: 4000, type: 'highpass', dest: d }); tone({ type: 'sine', f: 170, f2: 60, d: 0.06, v: 0.12 * v, dest: d }); },
    shot_smg(v, d) { tone({ type: 'square', f: 640 + Math.random() * 80, f2: 200, d: 0.045, v: 0.08 * v, dest: d, filt: 2600 }); noise({ d: 0.03, v: 0.07 * v, filt: 5000, type: 'highpass', dest: d }); },
    shot_shotgun(v, d) { noise({ d: 0.22, v: 0.35 * v, filt: 2400, filt2: 300, dest: d }); tone({ type: 'sawtooth', f: 180, f2: 50, d: 0.18, v: 0.18 * v, dest: d }); },
    shot_beam(v, d) { tone({ type: 'sawtooth', f: 1200 + Math.random() * 200, f2: 900, d: 0.06, v: 0.05 * v, dest: d, filt: 2500, filtType: 'bandpass', q: 4 }); },
    shot_launcher(v, d) { tone({ type: 'triangle', f: 300, f2: 90, d: 0.2, v: 0.25 * v, dest: d }); noise({ d: 0.15, v: 0.12 * v, filt: 900, dest: d }); },
    explosion(v, d) { noise({ d: 0.5, v: 0.5 * v, filt: 1800, filt2: 120, dest: d }); tone({ type: 'sine', f: 110, f2: 30, d: 0.45, v: 0.45 * v, dest: d }); },
    melee_swish(v, d) { noise({ d: 0.14, v: 0.22 * v, filt: 900, filt2: 4000, type: 'bandpass', q: 2, dest: d }); },
    enemy_hit(v, d) { tone({ type: 'square', f: 320 + Math.random() * 60, f2: 140, d: 0.05, v: 0.07 * v, dest: d, filt: 1800 }); },
    squish(v, d) { tone({ type: 'sine', f: 260, f2: 120, d: 0.08, v: 0.12 * v, dest: d }); noise({ d: 0.05, v: 0.05 * v, filt: 900, dest: d }); },
    clank(v, d) { tone({ type: 'square', f: 1400, f2: 900, d: 0.06, v: 0.06 * v, dest: d, filt: 3000, filtType: 'bandpass', q: 6 }); },
    enemy_die(v, d) { tone({ type: 'square', f: 420, f2: 60, d: 0.18, v: 0.13 * v, dest: d, filt: 2000 }); noise({ d: 0.16, v: 0.16 * v, filt: 1400, filt2: 200, dest: d }); tone({ type: 'sine', f: 140, f2: 45, d: 0.14, v: 0.2 * v, dest: d }); tone({ type: 'square', f: 1600, f2: 2400, d: 0.03, v: 0.03 * v, dest: d, filt: 4000 }); },
    heartbeat(v, d) { tone({ type: 'sine', f: 70, f2: 42, d: 0.12, v: 0.42 * v, dest: d }); tone({ type: 'sine', f: 62, f2: 38, d: 0.14, v: 0.32 * v, dest: d, when: ctx.currentTime + 0.17 }); },
    boss_down(v, d) {
      R.explosion(v, d); tone({ type: 'sine', f: 80, f2: 22, d: 1.4, v: 0.5 * v, dest: d });
      const t = ctx.currentTime + 0.35;
      [523, 659, 784, 1047].forEach((f, i) => { tone({ type: 'square', f, d: 0.16, v: 0.07 * v, dest: d, when: t + i * 0.09, filt: 3200 }); tone({ type: 'triangle', f: f / 2, d: 0.2, v: 0.1 * v, dest: d, when: t + i * 0.09 }); });
      [784, 1047, 1568].forEach(f => tone({ type: 'triangle', f, a: 0.01, d: 0.9, v: 0.07 * v, dest: d, when: t + 0.4 }));
      noise({ d: 1.2, v: 0.05 * v, filt: 6000, type: 'highpass', dest: d, when: t + 0.4 });
    },
    player_hurt(v, d) { tone({ type: 'sawtooth', f: 300, f2: 80, d: 0.28, v: 0.28 * v, dest: d, filt: 1600 }); noise({ d: 0.12, v: 0.2 * v, filt: 1200, dest: d }); },
    armor_break(v, d) { tone({ type: 'square', f: 1800, f2: 600, d: 0.12, v: 0.12 * v, dest: d }); tone({ type: 'triangle', f: 900, f2: 300, d: 0.25, v: 0.15 * v, dest: d, when: ctx.currentTime + 0.03 }); },
    dash(v, d) { noise({ d: 0.16, v: 0.2 * v, filt: 600, filt2: 3500, type: 'bandpass', q: 1.5, dest: d }); },
    pickup_scrap(v, d, p) { const f = 900 * Math.pow(1.06, Math.min(12, p || 0)); tone({ type: 'square', f, d: 0.05, v: 0.07 * v, dest: d }); tone({ type: 'square', f: f * 1.5, d: 0.06, v: 0.06 * v, dest: d, when: ctx.currentTime + 0.04 }); },
    pickup_heart(v, d) { [523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f, d: 0.12, v: 0.15 * v, dest: d, when: ctx.currentTime + i * 0.06 })); },
    pickup_item(v, d) { [392, 523, 659, 784, 1047].forEach((f, i) => tone({ type: 'square', f, d: 0.14, v: 0.09 * v, dest: d, when: ctx.currentTime + i * 0.07, filt: 3000 })); },
    door_slam(v, d) { noise({ d: 0.35, v: 0.45 * v, filt: 700, filt2: 80, dest: d }); tone({ type: 'square', f: 90, f2: 40, d: 0.3, v: 0.3 * v, dest: d, filt: 500 }); tone({ type: 'square', f: 1250, f2: 1100, d: 0.25, v: 0.05 * v, dest: d, filt: 2500, filtType: 'bandpass', q: 8 }); },
    door_open(v, d) { tone({ type: 'sawtooth', f: 120, f2: 260, d: 0.35, v: 0.12 * v, dest: d, filt: 900 }); noise({ d: 0.3, v: 0.08 * v, filt: 3000, type: 'highpass', dest: d }); },
    room_clear(v, d) { [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: 'triangle', f, d: 0.3, v: 0.16 * v, dest: d, when: ctx.currentTime + i * 0.07 })); },
    telegraph_charge(v, d) { tone({ type: 'sine', f: 300, f2: 900, d: 0.4, v: 0.05 * v, dest: d, slide: 0.4 }); },
    laser_warn(v, d) { tone({ type: 'square', f: 1500, d: 0.08, v: 0.05 * v, dest: d }); tone({ type: 'square', f: 1500, d: 0.08, v: 0.05 * v, dest: d, when: ctx.currentTime + 0.12 }); },
    enemy_shot(v, d) { tone({ type: 'triangle', f: 520, f2: 260, d: 0.08, v: 0.06 * v, dest: d }); },
    boss_roar(v, d) { tone({ type: 'sawtooth', f: 90, f2: 45, d: 1.0, v: 0.4 * v, dest: d, filt: 600 }); tone({ type: 'sawtooth', f: 93, f2: 46, d: 1.0, v: 0.3 * v, dest: d, filt: 600 }); noise({ d: 0.9, v: 0.25 * v, filt: 500, dest: d }); },
    revive_tick(v, d) { tone({ type: 'sine', f: 700, d: 0.05, v: 0.06 * v, dest: d }); },
    revive_done(v, d) { [440, 554, 659, 880].forEach((f, i) => tone({ type: 'triangle', f, d: 0.2, v: 0.16 * v, dest: d, when: ctx.currentTime + i * 0.06 })); },
    downed(v, d) { [440, 330, 220].forEach((f, i) => tone({ type: 'square', f, d: 0.2, v: 0.12 * v, dest: d, when: ctx.currentTime + i * 0.12, filt: 1500 })); },
    ping(v, d) { tone({ type: 'sine', f: 1320, d: 0.25, v: 0.15 * v, dest: d }); tone({ type: 'sine', f: 1760, d: 0.3, v: 0.1 * v, dest: d, when: ctx.currentTime + 0.08 }); },
    chat_blip(v, d) { tone({ type: 'square', f: 990, d: 0.04, v: 0.06 * v, dest: d }); tone({ type: 'square', f: 1320, d: 0.05, v: 0.06 * v, dest: d, when: ctx.currentTime + 0.05 }); },
    menu_move(v, d) { tone({ type: 'square', f: 660, d: 0.03, v: 0.05 * v, dest: d, filt: 2500 }); },
    menu_ok(v, d) { tone({ type: 'square', f: 660, d: 0.05, v: 0.07 * v, dest: d }); tone({ type: 'square', f: 990, d: 0.08, v: 0.07 * v, dest: d, when: ctx.currentTime + 0.05 }); },
    menu_back(v, d) { tone({ type: 'square', f: 500, f2: 330, d: 0.08, v: 0.06 * v, dest: d }); },
    buy(v, d) { [784, 1047, 1568].forEach((f, i) => tone({ type: 'square', f, d: 0.07, v: 0.07 * v, dest: d, when: ctx.currentTime + i * 0.05 })); },
    broke(v, d) { tone({ type: 'square', f: 200, f2: 150, d: 0.2, v: 0.1 * v, dest: d, filt: 900 }); },
    duck_squeak(v, d) { tone({ type: 'square', f: 1400, f2: 2200, d: 0.08, v: 0.08 * v, dest: d, filt: 3000, filtType: 'bandpass', q: 3 }); },
    unlock(v, d) { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone({ type: 'square', f, d: 0.16, v: 0.08 * v, dest: d, when: ctx.currentTime + i * 0.09 })); },
    spawn(v, d) { tone({ type: 'sine', f: 200, f2: 500, d: 0.3, v: 0.05 * v, dest: d, slide: 0.3 }); },
    bomb(v, d) { R.explosion(v * 1.2, d); tone({ type: 'sine', f: 60, f2: 25, d: 0.8, v: 0.5 * v, dest: d }); },
    swap(v, d) { tone({ type: 'square', f: 300, d: 0.03, v: 0.08 * v, dest: d }); tone({ type: 'square', f: 450, d: 0.04, v: 0.08 * v, dest: d, when: ctx.currentTime + 0.05 }); },
    ability(v, d) { tone({ type: 'sawtooth', f: 200, f2: 800, d: 0.25, v: 0.12 * v, dest: d, filt: 2000 }); noise({ d: 0.2, v: 0.08 * v, filt: 2000, dest: d }); },
    harpoon(v, d) { tone({ type: 'sawtooth', f: 220, f2: 70, d: 0.18, v: 0.2 * v, dest: d, filt: 1400 }); noise({ d: 0.1, v: 0.14 * v, filt: 3000, filt2: 600, type: 'bandpass', q: 2, dest: d }); },
    rail(v, d) { tone({ type: 'sawtooth', f: 2400, f2: 180, d: 0.3, v: 0.16 * v, dest: d, filt: 5000 }); noise({ d: 0.18, v: 0.16 * v, filt: 6000, type: 'highpass', dest: d }); },
    coin(v, d) { tone({ type: 'square', f: 988, d: 0.05, v: 0.07 * v, dest: d }); tone({ type: 'square', f: 1319, d: 0.09, v: 0.07 * v, dest: d, when: ctx.currentTime + 0.05 }); },
    zap(v, d) { tone({ type: 'sawtooth', f: 1800, f2: 300, d: 0.1, v: 0.1 * v, dest: d, filt: 4000, filtType: 'bandpass', q: 3 }); noise({ d: 0.08, v: 0.1 * v, filt: 5000, type: 'highpass', dest: d }); },
    anchor(v, d) { tone({ type: 'triangle', f: 160, f2: 60, d: 0.35, v: 0.3 * v, dest: d }); tone({ type: 'square', f: 1100, f2: 1500, d: 0.12, v: 0.06 * v, dest: d, when: ctx.currentTime + 0.04 }); },
    crate_break(v, d) { noise({ d: 0.2, v: 0.25 * v, filt: 1500, filt2: 300, dest: d }); tone({ type: 'square', f: 160, f2: 80, d: 0.1, v: 0.1 * v, dest: d }); },
  };
  let scrapStreak = 0, scrapT = 0;
  function sfx(name, v, pan) {
    if (!ctx || vol.mute || ctx.state !== 'running') return;
    const r = R[name]; if (!r) return;
    const now = ctx.currentTime;
    const gap = name.indexOf('shot') === 0 || name === 'enemy_hit' ? 0.035 : 0.02;
    if (lastPlay[name] && now - lastPlay[name] < gap) return;
    lastPlay[name] = now;
    let p = 0;
    if (name === 'pickup_scrap') { if (now - scrapT < 0.4) scrapStreak++; else scrapStreak = 0; scrapT = now; p = scrapStreak; }
    try { r(v == null ? 1 : v, out(pan), p); } catch (e) { }
  }

  // ---- Music ----
  // Tracks: bpm, root (midi), scale (semitones), prog (scale degrees per bar), styles.
  const SC = { minpent: [0, 3, 5, 7, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], harm: [0, 2, 3, 5, 7, 8, 11] };
  const TRACKS = {
    title: { bpm: 100, root: 45, scale: 'aeolian', prog: [0, 5, 3, 4], bass: 'pulse', drums: 'soft', lead: 'melody', leadWave: 'triangle', pad: true },
    f1: { bpm: 128, root: 45, scale: 'minpent', prog: [0, 0, 3, 4], bass: 'drive', drums: 'clank', lead: 'arp', leadWave: 'square' },
    f2: { bpm: 138, root: 50, scale: 'dorian', prog: [0, 3, 0, 4], bass: 'syncop', drums: 'break', lead: 'arp', leadWave: 'triangle', bubbly: true },
    f3: { bpm: 148, root: 40, scale: 'phrygian', prog: [0, 1, 0, 5], bass: 'sub', drums: 'heart', lead: 'melody', leadWave: 'sawtooth' },
    boss1: { bpm: 160, root: 45, scale: 'harm', prog: [0, 5, 3, 4], bass: 'drive', drums: 'four', lead: 'melody', leadWave: 'square', dist: true },
    boss2: { bpm: 160, root: 50, scale: 'harm', prog: [0, 3, 5, 4], bass: 'syncop', drums: 'four', lead: 'melody', leadWave: 'square', dist: true },
    boss3: { bpm: 160, root: 40, scale: 'phrygian', prog: [0, 1, 5, 1], bass: 'sub', drums: 'four', lead: 'melody', leadWave: 'sawtooth', dist: true },
    shop: { bpm: 96, root: 48, scale: 'major', prog: [1, 4, 0, 5], bass: 'walk', drums: 'lounge', lead: 'melody', leadWave: 'sine', pad: true },
    results: { bpm: 110, root: 48, scale: 'major', prog: [0, 3, 4, 0], bass: 'pulse', drums: 'soft', lead: 'arp', leadWave: 'triangle' },
  };
  const mus = { track: null, def: null, step: 0, next: 0, timer: null, layers: 3, motif: null, bossLayer: 0 };
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function noteOf(def, deg, oct) { const s = SC[def.scale]; const n = s.length; const o = Math.floor(deg / n); const d = ((deg % n) + n) % n; return def.root + s[d] + 12 * (o + (oct || 0)); }
  function seeded(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
  function makeMotif(id, def) {
    const r = seeded(id), m = [];
    for (let i = 0; i < 32; i++) {
      const rest = def.lead === 'melody' ? (r() < (i % 4 === 0 ? 0.15 : 0.5)) : false;
      m.push(rest ? null : Math.floor(r() * 7) - 1 + (i % 8 === 0 ? 0 : (r() < 0.3 ? 2 : 0)));
    }
    return m;
  }
  function schedStep(def, step, t) {
    const spb = 60 / def.bpm / 4; // sixteenth
    const bar = Math.floor(step / 16) % def.prog.length, s16 = step % 16;
    const chord = def.prog[bar];
    const dB = musicBus, L = mus.layers;
    // bass
    let bassOn = false, bassDeg = chord;
    switch (def.bass) {
      case 'drive': bassOn = s16 % 2 === 0; if (s16 === 14) bassDeg = chord + 1; break;
      case 'syncop': bassOn = [0, 3, 6, 8, 10, 13].indexOf(s16) >= 0; if (s16 === 13) bassDeg = chord + 2; break;
      case 'sub': bassOn = s16 % 4 === 0 || s16 === 7; break;
      case 'walk': bassOn = s16 % 4 === 0; bassDeg = chord + (s16 / 4); break;
      default: bassOn = s16 % 8 === 0;
    }
    if (bassOn) {
      const f = mtof(noteOf(def, bassDeg, -1));
      tone({ type: def.bass === 'sub' ? 'sine' : 'sawtooth', f, d: def.bass === 'walk' ? spb * 3 : spb * 1.6, v: def.bass === 'sub' ? 0.32 : 0.16, dest: dB, when: t, filt: def.dist ? 900 : 600, filt2: 200, q: 3 });
      if (def.bass === 'sub') tone({ type: 'square', f: f * 2, d: spb, v: 0.04, dest: dB, when: t, filt: 500 });
    }
    // drums
    if (L >= 2) {
      const D = def.drums;
      const kick = D === 'four' ? s16 % 4 === 0 : D === 'heart' ? (s16 === 0 || s16 === 3 || s16 === 8 || s16 === 11) : D === 'break' ? (s16 === 0 || s16 === 10) : D === 'lounge' ? s16 === 0 || s16 === 8 : D === 'soft' ? s16 === 0 : (s16 === 0 || s16 === 8 || s16 === 11);
      const snare = D === 'lounge' ? false : D === 'soft' ? s16 === 8 : (s16 === 4 || s16 === 12);
      const hat = D === 'lounge' ? (s16 % 4 === 2) : D === 'soft' ? s16 % 4 === 2 : s16 % 2 === 0;
      if (kick) tone({ type: 'sine', f: 150, f2: 40, d: 0.22, v: 0.5, dest: dB, when: t, slide: 0.12 });
      if (snare) { noise({ d: 0.13, v: 0.2, filt: 1800, type: 'bandpass', q: 0.7, dest: dB, when: t }); tone({ type: 'triangle', f: 220, f2: 120, d: 0.08, v: 0.12, dest: dB, when: t }); }
      if (hat) noise({ d: 0.03, v: s16 % 4 === 2 ? 0.06 : 0.035, filt: 7000, type: 'highpass', dest: dB, when: t });
      if (D === 'clank' && (s16 === 6 || s16 === 15)) tone({ type: 'square', f: 1250, f2: 1100, d: 0.07, v: 0.035, dest: dB, when: t, filt: 2600, filtType: 'bandpass', q: 9 });
      if (D === 'lounge' && s16 % 2 === 0) noise({ d: 0.08, v: 0.03, filt: 5000, type: 'highpass', dest: dB, when: t });
    }
    // lead / arp
    if (L >= 3) {
      if (def.lead === 'arp') {
        if (s16 % 2 === 0 || def.bubbly) {
          const pat = [0, 2, 4, 2, 0, 4, 2, 5];
          const deg = chord + pat[(step >> (def.bubbly ? 0 : 1)) % 8];
          tone({ type: def.leadWave, f: mtof(noteOf(def, deg, 1)), d: spb * 0.9, v: def.bubbly ? 0.05 : 0.045, dest: dB, when: t, filt: 2400 });
        }
      } else {
        const m = mus.motif[step % 32];
        if (m !== null && (s16 % 2 === 0)) tone({ type: def.leadWave, f: mtof(noteOf(def, chord + m, 1)), d: spb * 1.8, v: def.dist ? 0.05 : 0.055, dest: dB, when: t, filt: def.dist ? 3200 : 2200 });
      }
    }
    if (def.pad && s16 === 0) {
      [0, 2, 4].forEach(k => tone({ type: 'triangle', f: mtof(noteOf(def, chord + k, 0)), a: 0.3, d: spb * 15, v: 0.03, dest: dB, when: t }));
    }
    if (mus.bossLayer > 0 && def.dist && s16 % 4 === 2) tone({ type: 'square', f: mtof(noteOf(def, chord + 4, 2)), d: spb, v: 0.025 * mus.bossLayer, dest: dB, when: t, filt: 3000 });
  }
  function pump() {
    if (!ctx || !mus.def) return;
    const spb = 60 / mus.def.bpm / 4;
    if (mus.next < ctx.currentTime - 0.5) mus.next = ctx.currentTime + 0.05;
    while (mus.next < ctx.currentTime + 0.15) { try { schedStep(mus.def, mus.step, mus.next); } catch (e) { } mus.step++; mus.next += spb; }
  }
  function music(id) {
    if (mus.track === id) return;
    mus.track = id; mus.def = TRACKS[id] || null; mus.step = 0; mus.bossLayer = 0;
    if (mus.def) mus.motif = makeMotif(id, mus.def);
    if (!mus.timer) mus.timer = setInterval(() => { if (ctx && ctx.state === 'running') pump(); }, 30);
    if (ctx) mus.next = ctx.currentTime + 0.1;
  }
  function setLayers(n) { mus.layers = n; }
  function setBossLayer(n) { mus.bossLayer = n; }

  BW.audio = {
    sfx, music, setLayers, setBossLayer, unlock, duck, TRACKS,
    setVolume(o) { Object.assign(vol, o); applyVol(); },
    get vol() { return vol; },
    get ready() { return !!ctx && ctx.state === 'running'; },
  };
})();
