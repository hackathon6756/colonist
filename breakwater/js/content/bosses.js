// BREAKWATER content (agent B): bosses (BW.defBoss) + their patterns + sprites.
// Boss attack fields: pattern, telegraph, move ('none'|'strafe'|'chase'|'charge'|'center'|'teleport'), repeat, dur, speed (charge),
// onImpact (pattern id fired when a charge hits a wall), laser { len, w, sweep (deg), dur, dmg }, summon { id, n }.
// Phase fields: until (hp fraction), rest, attacks, summon { id, n, every (cycles) }, spawnOnEnter { id, n }, dark (bool).
// Patterns are replayed on the guest from emitter records, so custom fns only use the rng passed in, the emitter
// (em.x, em.y, em.ang, em.seed) and the room size. Option objects are module constants (no per-volley allocation).
(function () {
  'use strict';
  const BW = window.BW;
  const TAU = Math.PI * 2;
  // summons fall back to a registered enemy so a boss never asks for an unknown id
  const has = id => !!BW.reg.enemies[id];
  const pick = (...ids) => ids.find(has) || 'crab';
  const roomW = api => (api && api.room ? api.room.w : 528);
  const roomH = api => (api && api.room ? api.room.h : 336);

  // =====================================================================================
  // FLOOR 1: OLD RUSTJAW, the dredger crab machine
  // =====================================================================================
  BW.defPattern({ id: 'rj_claw_slam', kind: 'custom', bullet: 'big', fn(api, em, rng, emit) {
    // two lines of 6 slow slugs that crawl along the floor toward the target, splayed 17 degrees each side
    for (let s = -1; s <= 1; s += 2) {
      const a = em.ang + s * 0.3, ca = Math.cos(a), sa = Math.sin(a);
      for (let i = 0; i < 6; i++) emit(em.x + ca * (20 + i * 11), em.y + sa * (20 + i * 11), a, 55 + i * 12, 'big');
    }
  } });
  BW.defPattern({ id: 'rj_scrap_spray', kind: 'aimed', n: 5, arc: 50, speed: 150, bullet: 'orb', count: 3, interval: 0.3 });
  BW.defPattern({ id: 'rj_belch', kind: 'scatter', n: 12, arc: 80, speed: 72, bullet: 'big', count: 2, interval: 0.35, color: '#9fe8ff' });
  const BOLT = { accel: 150, color: '#ffd34d' };
  BW.defPattern({ id: 'rj_impact', kind: 'custom', bullet: 'orb', fn(api, em, rng, emit) {
    // the wall hit rings out, and 8 rivets shake loose from the ceiling (top wall) and drop down the arena
    const o = rng() * 0.5;
    for (let i = 0; i < 12; i++) emit(em.x, em.y, o + i * TAU / 12, 100, 'orb');
    const w = roomW(api);
    for (let k = 0; k < 8; k++) emit(32 + (k + rng()) * (w - 64) / 8, 22, Math.PI / 2 + (rng() - 0.5) * 0.25, 45, 'needle', BOLT);
  } });
  BW.defPattern({ id: 'rj_grinder', kind: 'spiral', n: 3, speed: 120, bullet: 'orb', count: 25, interval: 0.12, rotate: 14 });
  BW.defPattern({ id: 'rj_grinder_teeth', kind: 'ring', n: 9, speed: 85, bullet: 'big', offset: 20 });

  BW.defBoss({ id: 'rustjaw', name: 'OLD RUSTJAW', title: 'The Dredger', floor: 1, hp: 1800, r: 22, speed: 45, size: 64, music: 'boss1',
    intro: 'It was decommissioned. It did not agree.', teleLine: true, teleLen: 300, frames: 2,
    phases: [
      { until: 0.6, rest: 1.2, attacks: [
        { pattern: 'rj_claw_slam', telegraph: 0.7, move: 'none' },
        { pattern: 'rj_scrap_spray', telegraph: 0.5, move: 'strafe' },
        { pattern: 'rj_claw_slam', telegraph: 0.7, move: 'none' },
        { pattern: 'rj_belch', telegraph: 0.6, move: 'strafe' },
      ] },
      { until: 0.25, rest: 1.0, summon: { id: pick('rat', 'crab'), n: has('rat') ? 3 : 2, every: 2 }, attacks: [
        { pattern: 'rj_claw_slam', telegraph: 0.6 },
        { move: 'charge', telegraph: 0.8, speed: 280, dur: 2.2, onImpact: 'rj_impact' },
        { pattern: 'rj_scrap_spray', telegraph: 0.5, move: 'strafe' },
        { pattern: 'rj_belch', telegraph: 0.5, move: 'chase' },
      ] },
      { until: 0, rest: 0.9, attacks: [
        { pattern: 'rj_grinder', telegraph: 0.6, move: 'none' },
        { move: 'charge', telegraph: 0.7, speed: 300, dur: 2.2, onImpact: 'rj_impact' },
        { pattern: 'rj_grinder_teeth', telegraph: 0.5, move: 'none', repeat: 2 },
        { move: 'charge', telegraph: 0.7, speed: 300, dur: 2.2, onImpact: 'rj_impact' },
      ] },
    ],
    drops: { items: 1, rarity: { R: 70, L: 30 }, container: true } });

  BW.art.def('b_rustjaw', { w: 64, h: 48, frames: 2, draw(x, f) {
    const R = (c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w, h); };
    const k = '#06070c';
    // legs
    for (let i = 0; i < 3; i++) { const lx = 10 + i * 8, ly = 30 + ((f + i) & 1 ? 2 : 0); R(k, lx - 1, ly - 1, 5, 16); R('#8a3420', lx, ly, 3, 14); R('#c0562f', lx, ly, 1, 12); R(k, 63 - lx - 4, ly - 1, 5, 16); R('#8a3420', 63 - lx - 3, ly, 3, 14); R('#c0562f', 63 - lx - 3, ly, 1, 12); }
    // body hull
    R(k, 9, 13, 46, 24); R('#c0562f', 10, 14, 44, 22); R('#e07a4a', 10, 14, 44, 4); R('#6e2f1a', 10, 32, 44, 4);
    for (let i = 0; i < 6; i++) R('#ffd34d', 13 + i * 7, 26, 4, 2);
    for (let i = 0; i < 5; i++) R('#7a2a14', 14 + i * 9, 20, 1, 1);
    // rust streaks
    R('#8a3a1e', 15, 18, 1, 6); R('#8a3a1e', 47, 17, 1, 8); R('#8a3a1e', 31, 28, 1, 4);
    // smokestack cab
    R('#3c4a5a', 18, 8, 28, 8); R(k, 17, 7, 30, 1); R('#5f7f86', 19, 9, 26, 2);
    R(k, 41, 1, 6, 8); R('#4a5568', 42, 2, 4, 7); R('#ff8a3d', 42, 2, 4, 1);
    if (f) { R('#8a94a6', 43, 0, 2, 1); }
    // eyes (portholes)
    R(k, 22, 17, 8, 7); R(k, 34, 17, 8, 7); R('#ffb347', 23, 18, 6, 5); R('#ffb347', 35, 18, 6, 5); R('#fff2a8', 24, 19, 2, 2); R('#fff2a8', 36, 19, 2, 2);
    R('#ff5a3a', 26, 21, 2, 2); R('#ff5a3a', 38, 21, 2, 2);
    // claws
    const cy = f ? 18 : 15;
    R(k, 0, cy - 1, 12, 15); R('#d0603a', 1, cy, 10, 13); R('#ff9a5a', 1, cy, 10, 2); R(k, 4, cy + 5, 7, 2); R('#8a3420', 1, cy + 10, 10, 3);
    R(k, 52, cy - 1, 12, 15); R('#d0603a', 53, cy, 10, 13); R('#ff9a5a', 53, cy, 10, 2); R(k, 53, cy + 5, 7, 2); R('#8a3420', 53, cy + 10, 10, 3);
    // grinder teeth
    for (let i = 0; i < 8; i++) R((i + f) % 2 ? '#c8d0dc' : '#8a94a6', 16 + i * 4, 36, 3, 3);
    R(k, 15, 39, 34, 1);
  } });

  // =====================================================================================
  // FLOOR 2: THE KELP MATRON, a giant jellyfish wrapped in kelp
  // =====================================================================================
  BW.defPattern({ id: 'km_bloom', kind: 'ring', n: 18, speed: 72, bullet: 'orb', count: 4, interval: 0.5, rotate: 10 });
  BW.defPattern({ id: 'km_sting', kind: 'aimed', n: 7, arc: 60, speed: 200, bullet: 'needle' });
  BW.defPattern({ id: 'km_lash', kind: 'aimed', n: 3, arc: 44, speed: 110, bullet: 'orb', count: 4, interval: 0.22, wobble: 12, wobbleFreq: 5, color: '#9dff6a' });
  BW.defPattern({ id: 'km_spores', kind: 'homing', n: 5, arc: 150, speed: 68, turn: 55, life: 4, bullet: 'spore', count: 2, interval: 1.0, color: '#c6ff5a' });
  BW.defPattern({ id: 'km_sweep', kind: 'custom', bullet: 'orb', count: 8, interval: 0.12, fn(api, em, rng, emit) {
    // Tentacle Sweep: two 40 px lanes (one in each half of the arena), walls of bullets crawl across them from the side walls.
    // Lane spots come from the emitter seed so they stay fixed across volleys and match on the guest.
    const w = roomW(api), h = roomH(api), s = em.seed >>> 0;
    const yA = 52 + ((s % 997) / 997) * (h / 2 - 92), yB = h / 2 + 40 + (((s >>> 10) % 991) / 991) * (h / 2 - 92);
    const flip = (s >>> 20) & 1, xL = 22, xR = w - 22;
    for (let k = -2; k <= 2; k++) {
      emit(flip ? xR : xL, yA + k * 8, flip ? Math.PI : 0, 125, 'orb');
      emit(flip ? xL : xR, yB + k * 8, flip ? 0 : Math.PI, 125, 'orb');
    }
  } });
  BW.defPattern({ id: 'km_bloom_dark', kind: 'ring', n: 16, speed: 66, bullet: 'big', count: 3, interval: 0.55, rotate: 11.25, color: '#ffe14d' });

  BW.defBoss({ id: 'matron', name: 'THE KELP MATRON', title: 'Queen of the Vaults', floor: 2, hp: 3200, r: 24, speed: 38, size: 64, music: 'boss2',
    intro: 'She has been holding a grudge since the Cretaceous.', frames: 2,
    // P2 is the lights-out phase (spore pods glow in the dark, two jelly medics drift in to heal her, kill them first); P3 turns the lights back on for the frenzy.
    phases: [
      { until: 0.6, rest: 1.1, attacks: [
        { pattern: 'km_bloom', telegraph: 0.7, move: 'strafe' },
        { pattern: 'km_sting', telegraph: 0.6, move: 'none' },
        { pattern: 'km_lash', telegraph: 0.6, move: 'strafe' },
        { pattern: 'km_sting', telegraph: 0.6, move: 'none', repeat: 2 },
      ] },
      { until: 0.25, rest: 1.0, dark: true, spawnOnEnter: { id: pick('jelly', 'lamprey'), n: 2 }, attacks: [
        { pattern: 'km_spores', telegraph: 0.6, move: 'strafe' },
        { pattern: 'km_sweep', telegraph: 0.9, move: 'none' },
        { pattern: 'km_bloom_dark', telegraph: 0.6, move: 'none' },
        { pattern: 'km_spores', telegraph: 0.5, move: 'chase' },
        { pattern: 'km_sting', telegraph: 0.55, move: 'none' },
      ] },
      { until: 0, rest: 0.8, attacks: [
        { pattern: 'km_sweep', telegraph: 0.8, move: 'none' },
        { pattern: 'km_bloom', telegraph: 0.6, move: 'strafe' },
        { pattern: 'km_spores', telegraph: 0.5, move: 'strafe' },
        { pattern: 'km_lash', telegraph: 0.5, move: 'chase' },
        { pattern: 'km_sting', telegraph: 0.5, move: 'none', repeat: 2 },
      ] },
    ],
    drops: { items: 1, rarity: { R: 65, L: 35 }, container: true } });

  // crisp pixel ellipse helper (rows of rects, no anti-aliased arcs)
  function disc(x, cx, cy, rx, ry, col, y0, y1) {
    x.fillStyle = col;
    const a = Math.ceil(cy - ry), b = Math.floor(cy + ry);
    for (let y = Math.max(a, y0 == null ? a : y0); y <= Math.min(b, y1 == null ? b : y1); y++) {
      const t = (y + 0.5 - cy) / ry; if (t * t > 1) continue;
      const hw = Math.round(rx * Math.sqrt(1 - t * t)); if (hw <= 0) continue;
      x.fillRect(Math.round(cx - hw), y, hw * 2, 1);
    }
  }
  BW.art.def('b_matron', { w: 64, h: 64, frames: 2, draw(x, f) {
    const R = (c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w, h); };
    const k = '#06070c';
    // tentacles (behind the bell), wave alternates per frame
    const tc = ['#ff6ab0', '#c84a9a', '#ff9ad0'];
    for (let t = 0; t < 7; t++) {
      const bx = 14 + t * 6;
      for (let y = 34; y < 62; y++) {
        const sway = Math.round(Math.sin((y - 34) * 0.32 + t * 1.3 + (f ? 1.6 : 0)) * 2);
        R(k, bx + sway - 1, y, 4, 1); R(tc[t % 3], bx + sway, y, 2, 1);
        if (y % 6 === (t % 6)) R('#ffe0f0', bx + sway, y, 1, 1);
      }
    }
    // kelp strands hanging from the rim
    for (let t = 0; t < 4; t++) {
      const bx = 10 + t * 14 + (t > 1 ? 4 : 0);
      for (let y = 30; y < 52 + t * 2; y++) { const sway = Math.round(Math.sin(y * 0.25 + t + (f ? 0.8 : 0)) * 1.5); R(k, bx + sway - 1, y, 5, 1); R('#2f7a4a', bx + sway, y, 3, 1); if (y % 5 === 0) R('#6fd88a', bx + sway + 1, y, 1, 1); }
    }
    // bell: outline, body, inner glow, highlight
    disc(x, 32, 24, 27, 22, k, 1, 35);
    disc(x, 32, 24, 26, 21, '#b8327a', 2, 34);
    disc(x, 32, 23, 22, 17, '#ff5ab0', 4, 33);
    disc(x, 32, 22, 15, 11, '#ff9ad0', 8, 31);
    disc(x, 32, 22, 9, 7, f ? '#fff0f8' : '#ffd0e8', 13, 29);
    // frilly rim
    for (let i = 0; i < 13; i++) { R(k, 6 + i * 4, 33, 4, 3); R(i & 1 ? '#ff6ab0' : '#c84a9a', 7 + i * 4, 33, 2, 2); }
    // kelp wrapped around the bell
    for (let i = 0; i < 26; i++) { const xx = 8 + i * 2, yy = 14 + Math.round(Math.sin(i * 0.5) * 3) + (i >> 3); R('#1f5a36', xx, yy, 2, 2); R('#3f9a5a', xx, yy, 2, 1); }
    for (let i = 0; i < 20; i++) { const xx = 12 + i * 2, yy = 27 - Math.round(Math.sin(i * 0.6 + 1) * 2); R('#1f5a36', xx, yy, 2, 2); R('#3f9a5a', xx, yy, 2, 1); }
    // eyes: three glowing spots in the core
    const ey = f ? 20 : 21;
    R(k, 22, ey - 1, 6, 5); R(k, 36, ey - 1, 6, 5); R('#ffe14d', 23, ey, 4, 3); R('#ffe14d', 37, ey, 4, 3); R('#ffffff', 24, ey, 1, 1); R('#ffffff', 38, ey, 1, 1);
    R(k, 29, ey + 5, 6, 3); R('#3a0a24', 30, ey + 6, 4, 1);
    // crown highlight
    R('#ffe0f0', 22, 6, 8, 1); R('#ffe0f0', 19, 8, 3, 1); R('#ffffff', 24, 5, 3, 1);
  } });

  // =====================================================================================
  // FLOOR 3: THE WAKE, the heart of the fortress (a giant eye in a ribcage of pipes)
  // =====================================================================================
  const GOLD = { color: '#ffd34d' }, PIPE = { accel: 170, color: '#ff9a3c' }, CRAWL = { accel: -40, life: 4.2, color: '#ff6a3c' };
  BW.defPattern({ id: 'wk_pulse', kind: 'custom', bullet: 'orb', count: 3, interval: 0.4, fn(api, em, rng, emit, v) {
    // 3 rings of 24 with one 4-bullet gap; the gap drifts a little each ring so you weave instead of standing still
    if (v === 0) em.gapA = rng() * TAU; else em.gapA += (rng() - 0.5) * 1.3;
    const step = TAU / 24, shape = v === 1 ? 'big' : 'orb';
    for (let i = 2; i < 22; i++) emit(em.x, em.y, em.gapA + (i + 0.5) * step, v === 1 ? 70 : 84, shape);
  } });
  BW.defPattern({ id: 'wk_glare', kind: 'aimed', n: 3, arc: 18, speed: 230, bullet: 'needle', count: 3, interval: 0.18, color: '#ffffff' });
  BW.defPattern({ id: 'wk_walls', kind: 'custom', bullet: 'orb', count: 5, interval: 0.55, fn(api, em, rng, emit, v) {
    // The fortress flexes: columns of bullets peel off both side walls and crawl inward, squeezing the arena by ~4 tiles.
    const w = roomW(api), h = roomH(api), off = (v & 1) * 7;
    for (let y = 26 + off; y < h - 24; y += 14) { emit(20, y, 0, 50, 'orb', CRAWL); emit(w - 20, y, Math.PI, 50, 'orb', CRAWL); }
  } });
  BW.defPattern({ id: 'wk_pipes', kind: 'custom', bullet: 'needle', count: 6, interval: 0.45, fn(api, em, rng, emit, v) {
    // Pipe Barrage: pipes along the side walls vent needle lines, alternating sides. Needles leave slow, then rush.
    const w = roomW(api), h = roomH(api), side = v & 1, x = side ? w - 22 : 22, a = side ? Math.PI : 0, sh = ((v >> 1) % 3) * 16;
    for (let p = 0; p < 3; p++) { const y = h * (0.22 + p * 0.28) + sh - 16; for (let i = 0; i < 4; i++) emit(x, y, a, 30 + i * 28, 'needle', PIPE); }
  } });
  BW.defPattern({ id: 'wk_undertow', kind: 'custom', bullet: 'orb', count: 30, interval: 0.12, fn(api, em, rng, emit, v) {
    // Undertow: two counter-rotating 5-arm spirals (orange and gold), gaps every 72 degrees
    const a1 = em.ang + v * 0.16, a2 = em.ang + 0.63 - v * 0.16, st = TAU / 5;
    for (let i = 0; i < 5; i++) { emit(em.x, em.y, a1 + i * st, 92, 'orb'); emit(em.x, em.y, a2 + i * st, 80, 'orb', GOLD); }
  } });

  const GAZE = { len: 640, w: 8, sweep: 120, dur: 2, dmg: 1 };
  BW.defBoss({ id: 'wake', name: 'THE WAKE', title: 'Heart of the Fortress', floor: 3, hp: 5200, r: 26, speed: 0, size: 64, music: 'boss3',
    intro: 'It opens its eye. You are the dream it is waking up from.', frames: 2, knockResist: 1,
    phases: [
      { until: 0.66, rest: 1.2, attacks: [
        { laser: GAZE, telegraph: 1.0, move: 'none' },
        { pattern: 'wk_pulse', telegraph: 0.6, move: 'none' },
        { pattern: 'wk_glare', telegraph: 0.5, move: 'none' },
        { pattern: 'wk_pulse', telegraph: 0.6, move: 'none' },
      ] },
      { until: 0.33, rest: 1.0, spawnOnEnter: { id: pick('wraith', 'husk'), n: 2 }, attacks: [
        { pattern: 'wk_walls', telegraph: 1.0, move: 'none' },
        { pattern: 'wk_pipes', telegraph: 0.6, move: 'none' },
        { pattern: 'wk_pulse', telegraph: 0.5, move: 'none' },
        { laser: GAZE, telegraph: 1.0, move: 'none' },
        { pattern: 'wk_pipes', telegraph: 0.5, move: 'none' },
      ] },
      { until: 0, rest: 0.8, attacks: [
        { pattern: 'wk_undertow', telegraph: 0.7, move: 'none' },
        { laser: GAZE, telegraph: 0.9, move: 'none' },
        { pattern: 'wk_undertow', telegraph: 0.6, move: 'none' },
        { pattern: 'wk_glare', telegraph: 0.45, move: 'none', repeat: 2 },
      ] },
    ],
    drops: { items: 1, rarity: { R: 50, L: 50 }, container: true } });

  BW.art.def('b_wake', { w: 64, h: 64, frames: 2, draw(x, f) {
    const R = (c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w, h); };
    const k = '#06070c';
    // dark flesh mass behind the ribs
    disc(x, 32, 32, 30, 28, k);
    disc(x, 32, 32, 29, 27, '#2a1240');
    disc(x, 32, 32, 25, 23, '#3e1a5a');
    // pulsing veins
    const vc = f ? '#ff4fd8' : '#b83aa0';
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8 + 0.2; let px = 32 + Math.cos(a) * 12, py = 32 + Math.sin(a) * 12;
      for (let s = 0; s < 14; s++) { px += Math.cos(a + Math.sin(s * 0.9 + i) * 0.5); py += Math.sin(a + Math.sin(s * 0.9 + i) * 0.5); R(vc, Math.round(px), Math.round(py), 1, 1); }
    }
    // ribcage of pipes: curved bars on both sides with glowing joints
    for (let pass = 0; pass < 2; pass++) for (let r = 0; r < 4; r++) {
      const yy = 10 + r * 12;
      for (let s = -1; s <= 1; s += 2) {
        for (let t = 0; t <= 16; t++) {
          const px = Math.round(32 + s * (12 + t * 1.1)), py = yy + Math.round(Math.sin(t / 16 * Math.PI) * -5) + (r > 1 ? (r - 1) * 2 : 0);
          if (pass === 0) R(k, px - 1, py - 1, 4, 5); else { R('#6a5a8a', px, py, 2, 3); R('#b8a8dc', px, py, 2, 1); }
        }
        if (pass === 1) { R(k, 32 + s * 30 - 2, yy - 1, 5, 5); R('#4ff0ff', 32 + s * 30 - 1, yy, 3, 3); if (f) R('#e0ffff', 32 + s * 30, yy + 1, 1, 1); }
      }
    }
    // spine pipe down the middle top and bottom
    R(k, 29, 0, 6, 9); R('#6a5a8a', 30, 0, 4, 9); R('#a898c8', 30, 0, 1, 9); R(k, 29, 55, 6, 9); R('#6a5a8a', 30, 55, 4, 9); R('#a898c8', 30, 55, 1, 9);
    // the eye: lids, sclera, iris, slit pupil
    disc(x, 32, 32, 17, 12, k);
    disc(x, 32, 32, 16, 11, '#f4e8ff');
    disc(x, 32, 33, 16, 10, '#d8c8f0', 38, 43);
    disc(x, 32, 32, 9, 9, k);
    disc(x, 32, 32, 8, 8, '#ff9a3c');
    disc(x, 32, 32, 6, 6, '#ff5a1a');
    disc(x, 32, 32, 3, 3, '#ffd34d');
    const pw = f ? 1 : 2;
    R(k, 32 - pw, 24, pw * 2, 17);
    R('#ffffff', 26, 27, 3, 2); R('#ffffff', 27, 26, 1, 1);
    // red capillaries in the white
    R('#ff5a7a', 17, 31, 4, 1); R('#ff5a7a', 19, 30, 1, 1); R('#ff5a7a', 43, 34, 4, 1); R('#ff5a7a', 44, 35, 1, 1);
  } });
})();
