// Noodle Tag arenas. Every map is plain data: primitives + mechanics.
// box:  B(x, z, w, d, h, {y, c, ry, surf, bounce, pad, conv, anim, knock, bump, bwall, kill, kids...})  (y = bottom)
// ramp: ramp(x0, z0, x1, z1, width, y0, y1, opts)  rises from (x0,z0,y0) to (x1,z1,y1)
// cyl:  C(x, z, r, h, opts)
// deco (no collision): S sphere, K cone, DB box, DC cylinder, T torus
const PI = Math.PI;
const B = (x, z, w, d, h, o = {}) => Object.assign({ t: 'box', x, z, w, d, h }, o);
const C = (x, z, r, h, o = {}) => Object.assign({ t: 'cyl', x, z, r, h }, o);
const S = (x, y, z, r, o = {}) => Object.assign({ t: 'sph', x, y, z, r, deco: true }, o);
const K = (x, y, z, r, h, o = {}) => Object.assign({ t: 'cone', x, y, z, r, h, deco: true }, o);
const DB = (x, y, z, w, h, d, o = {}) => Object.assign({ t: 'dbox', x, y, z, w, h, d, deco: true }, o);
const DC = (x, y, z, r, h, o = {}) => Object.assign({ t: 'dcyl', x, y, z, r, h, deco: true }, o);
const T = (x, y, z, r, tube, o = {}) => Object.assign({ t: 'torus', x, y, z, r, tube, deco: true }, o);
const ICO = (x, y, z, r, o = {}) => Object.assign({ t: 'ico', x, y, z, r, deco: true, flat: true }, o);
function ramp(x0, z0, x1, z1, w, y0, y1, o = {}) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
  return Object.assign({ t: 'ramp', x: (x0 + x1) / 2, z: (z0 + z1) / 2, w, d: L, h: y1 - y0, y: y0, ry: Math.atan2(dx, dz) }, o);
}
function floor(w, d, c, o = {}) { return B(o.x || 0, o.z || 0, w, d, 1, Object.assign({ y: -1, c, noCast: true }, o)); }
// perimeter: low south side so the camera can see in
// Walls collide up to `fence` (default 3.2) even when drawn lower (vh), so knockbacks,
// bumpers and ramps can never fling a noodle out of an enclosed arena.
function walls(w, d, h, c, o = {}) {
  const t = o.t || 1, hs = o.hs ?? Math.min(h, 1.1), base = o.y || 0;
  const xo = o.x || 0, zo = o.z || 0, F = o.fence ?? 3.2;
  const tall = (vh) => ({ vh, noNav: true });
  return [
    B(xo, zo - d / 2 - t / 2, w + 2 * t, t, Math.max(h, F), Object.assign({ y: base, c }, tall(h), o.n || {}, o.all)),
    B(xo, zo + d / 2 + t / 2, w + 2 * t, t, Math.max(hs, F), Object.assign({ y: base, c }, tall(hs), o.s || {}, o.all)),
    B(xo - w / 2 - t / 2, zo, t, d, Math.max(h, F), Object.assign({ y: base, c }, tall(h), o.w || {}, o.all)),
    B(xo + w / 2 + t / 2, zo, t, d, Math.max(h, F), Object.assign({ y: base, c }, tall(h), o.e || {}, o.all)),
  ];
}
function tree(x, z, s = 1, leaf = '#3f9b4a', trunk = '#7a5233') {
  return [C(x, z, 0.32 * s, 1.7 * s, { c: trunk }), S(x, 2.4 * s, z, 1.35 * s, { c: leaf, flat: true, t: 'ico', det: 1, occ: true }), S(x + 0.6 * s, 1.9 * s, z + 0.3 * s, 0.9 * s, { c: leaf, t: 'ico', det: 1, flat: true, occ: true })];
}
function pine(x, z, s = 1, leaf = '#2f6e57') {
  return [C(x, z, 0.3 * s, 1.0 * s, { c: '#6b4a2f' }), K(x, 0.8 * s, z, 1.4 * s, 2.0 * s, { c: leaf, flat: true }), K(x, 2.0 * s, z, 1.05 * s, 1.7 * s, { c: leaf, flat: true }), K(x, 3.0 * s, z, 0.7 * s, 1.3 * s, { c: leaf, flat: true })];
}
function crate(x, z, s = 1.4, o = {}) { return B(x, z, s, s, s, Object.assign({ c: '#c48a4a', tex: 'planks', ts: 1.4 }, o)); }
function barrel(x, z, o = {}) { return C(x, z, 0.5, 1.05, Object.assign({ c: '#8a5a33', kids: [T(0, 0.25, 0, 0.5, 0.05, { c: '#444', rx: PI / 2 }), T(0, 0.8, 0, 0.5, 0.05, { c: '#444', rx: PI / 2 })] }, o)); }
function rock(x, z, r, h, c = '#8c7f73', o = {}) { return C(x, z, r * 0.85, h, Object.assign({ c, hidden: true, kids: [ICO(0, h * 0.5, 0, r, { c, sy: h / r / 1.5 })] }, o)); }
function lamp(x, z, c = '#ffe9a8', h = 3.2) { return [C(x, z, 0.12, h, { c: '#333' }), S(x, h + 0.15, z, 0.3, { c, basic: true })]; }
// ring of hedge walls with gaps: gaps = {n:[...x], s:[...], w:[...z], e:[...]}
function ringWall(s, gaps, h, o) {
  const out = [], gw = 2.8, t = 1;
  const side = (fixed, axis, gl) => {
    const cuts = (gl || []).slice().sort((a, b) => a - b); let a = -s - t / 2;
    const segs = [];
    for (const g of cuts) { segs.push([a, g - gw / 2]); a = g + gw / 2; }
    segs.push([a, s + t / 2]);
    for (const [u0, u1] of segs) {
      if (u1 - u0 < 0.3) continue;
      const m = (u0 + u1) / 2, L = u1 - u0;
      out.push(axis === 'x' ? B(m, fixed, L, t, h, Object.assign({}, o)) : B(fixed, m, t, L, h, Object.assign({}, o)));
    }
  };
  side(-s, 'x', gaps.n); side(s, 'x', gaps.s); side(-s, 'z', gaps.w); side(s, 'z', gaps.e);
  return out;
}

export const MAPS = [];

// 1 ---------------------------------------------------------------- PLAYGROUND
MAPS.push({
  id: 'recess', name: 'Recess Rumble', size: 'M', icon: '🛝',
  blurb: 'Merry-go-round of doom, a slide, a sandbox that eats sneakers.',
  sig: 'Spinning merry-go-round, swing hazards, sand slows you down',
  sky: ['#5ab4ff', '#9fd8ff', '#e6f6ff'], fog: ['#cfeaff', 40, 110],
  light: { sun: [14, 26, 10], sunC: '#fff4dc', sunI: 2.2, hemi: ['#bfe3ff', '#6a9a4a', 1.3] },
  bounds: [-18, -14, 18, 14], music: { bpm: 116, root: 60, scale: 'major' },
  spawns: [[0, 6.5], [-12, 0], [12.5, 1], [-1, -11], [-4, 11], [15.5, -12]],
  prims: [
    floor(40, 32, '#7cc463', { tex: 'grass', ts: 3 }),
    ...walls(36, 28, 1.2, '#f4efe6', { t: 0.5 }),
    C(0, 0, 5.4, 0.06, { c: '#ff8a4c', noCast: true }),
    C(0, 0, 3.1, 0.42, { c: '#ffd23f', anim: { spin: 1.15 }, kids: [
      DB(0, 0.42, 0, 6.0, 0.08, 0.35, { c: '#e8413c' }), DB(0, 0.42, 0, 0.35, 0.08, 6.0, { c: '#2f7fe0' }),
      DC(2.4, 0.42, 0, 0.07, 1.0, { c: '#ddd' }), DC(-2.4, 0.42, 0, 0.07, 1.0, { c: '#ddd' }), DC(0, 0.42, 2.4, 0.07, 1.0, { c: '#ddd' }), DC(0, 0.42, -2.4, 0.07, 1.0, { c: '#ddd' }),
    ] }),
    C(0, 0, 0.38, 1.9, { y: 0.42, c: '#e8413c', kids: [K(0, 1.9, 0, 0.9, 0.7, { c: '#2f7fe0' })] }),
    // sandbox
    B(-11, -7.5, 8, 0.4, 0.32, { z: -10.3, c: '#b98551' }), B(-11, -4.7, 8, 0.4, 0.32, { c: '#b98551' }),
    B(-15.2, -7.5, 0.4, 6, 0.32, { c: '#b98551' }), B(-6.8, -7.5, 0.4, 6, 0.32, { c: '#b98551' }),
    B(-11, -7.5, 8, 5.2, 0.2, { c: '#f2d48b', surf: 'sand', tex: 'noise', ts: 1.5 }),
    C(-12.5, -8.5, 0.7, 0.9, { y: 0.2, c: '#e3bd6c', kids: [K(0, 0.9, 0, 0.75, 0.6, { c: '#e3bd6c' })] }),
    DB(-9, 0.2, -6.5, 0.6, 0.3, 0.3, { c: '#e8413c' }), K(-9.6, 0.2, -6.2, 0.35, 0.5, { c: '#2f7fe0' }),
    // fort with deck, stairs and slide
    B(10, -7, 7, 5, 0.3, { y: 2.1, c: '#3fa7a0', noOcc: true }),
    C(6.7, -9.3, 0.22, 2.1, { c: '#2b6c8c' }), C(13.3, -9.3, 0.22, 2.1, { c: '#2b6c8c' }), C(6.7, -4.7, 0.22, 2.1, { c: '#2b6c8c' }), C(13.3, -4.7, 0.22, 2.1, { c: '#2b6c8c' }),
    B(10, -9.4, 7, 0.2, 0.7, { y: 2.4, c: '#ffd23f' }), B(13.4, -7, 0.2, 5, 0.7, { y: 2.4, c: '#ffd23f' }),
    B(12.5, -4.6, 2, 0.2, 0.7, { y: 2.4, c: '#ffd23f' }), B(7.3, -4.6, 1.2, 0.2, 0.7, { y: 2.4, c: '#ffd23f' }),
    ramp(0.6, -8.4, 7.5, -8.4, 1.9, 0, 2.4, { c: '#e8413c', tex: 'planks', ts: 0.8 }),
    ramp(10, 3.0, 10, -5.4, 1.7, 0, 2.4, { c: '#2f7fe0', surf: 'ice' }),
    K(10, 2.4, -7, 3.2, 2.2, { c: '#e8413c', seg: 4, ry: PI / 4, occ: true }),
    // crawl tunnel
    B(-9, 6.8, 6, 0.3, 1.95, { c: '#9b5cff' }), B(-9, 9.6, 6, 0.3, 1.95, { c: '#9b5cff' }),
    B(-9, 8.2, 6, 3.1, 0.3, { y: 1.95, c: '#b98cff', occ: true }),
    // swings
    ...[7, 10, 13].map((x, i) => B(x, 8, 1.2, 0.5, 0.18, { y: 0.55, c: '#e8413c', knock: 8.5, anim: { move: [0, 0, 2.6], per: 3.1, ph: i * 0.33 }, kids: [DB(-0.5, 0.18, 0, 0.05, 2.5, 0.05, { c: '#888' }), DB(0.5, 0.18, 0, 0.05, 2.5, 0.05, { c: '#888' })] })),
    DB(10, 3.2, 8, 9, 0.25, 0.25, { c: '#2b6c8c' }),
    C(5.4, 7.2, 0.13, 3.3, { c: '#2b6c8c' }), C(5.4, 8.8, 0.13, 3.3, { c: '#2b6c8c' }), C(14.6, 7.2, 0.13, 3.3, { c: '#2b6c8c' }), C(14.6, 8.8, 0.13, 3.3, { c: '#2b6c8c' }),
    // spring riders
    C(-3.6, 7.2, 0.45, 0.95, { c: '#ffd23f', kids: [S(0, 1.15, 0.2, 0.38, { c: '#ffd23f' }), DC(0, -0.0, 0, 0.12, 0.3, { c: '#777' })] }),
    C(-0.2, 10.2, 0.45, 0.95, { c: '#3fbf7f', kids: [S(0, 1.15, 0.2, 0.38, { c: '#3fbf7f' })] }),
    // benches, trees
    B(4, -12.6, 3.2, 0.8, 0.5, { c: '#b98551', tex: 'planks' }), B(-16.6, 4, 0.8, 3.2, 0.5, { c: '#b98551', tex: 'planks' }),
    ...tree(-15.5, -12, 1.1), ...tree(16, 11.5, 1.0, '#58b04a'), ...tree(-16, 12, 0.9), ...tree(16.2, -2.5, 0.85, '#58b04a'),
    ...lamp(-5.5, -12.8), ...lamp(5.5, 12.8),
  ],
});

// 2 ---------------------------------------------------------------- ROOFTOPS
(() => {
  const bld = (x, z, w, d, top, c) => B(x, z, w, d, top + 30, { y: -30, c, tex: 'tiles', ts: 1.6 });
  const roof = '#7d7f8c', roof2 = '#a06a5a', roof3 = '#5d7f8a';
  const ac = (x, z, top) => B(x, z, 1.7, 1.7, 1.25, { y: top, c: '#c7cbd1', kids: [DC(0, 1.25, 0, 0.62, 0.06, { c: '#555' }), DB(0, 1.31, 0, 1.1, 0.05, 0.12, { c: '#888', spinY: 12 })] });
  const city = [];
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * PI * 2, r = 40 + (i * 37 % 13);
    const h = 8 + (i * 53 % 17);
    city.push(DB(Math.cos(a) * r, -30, Math.sin(a) * r * 0.8, 7, h + 14, 7, { c: ['#2f2340', '#3a2a52', '#43305e'][i % 3], em: '#ffcf6b', emi: 0.12, tex: 'tiles', ts: 1.2, noShadow: true }));
  }
  MAPS.push({
    id: 'skyline', name: 'Skyline Sprint', size: 'L', icon: '🏙',
    blurb: 'Rooftop parkour at sunset. Mind the gap, it is a long way down.',
    sig: 'Gaps you can dive across, vent launchers, falling means a respawn',
    sky: ['#2b1a4a', '#8a3f88', '#ff9e6b'], fog: ['#a3587e', 45, 130],
    light: { sun: [-20, 18, -8], sunC: '#ffc18a', sunI: 2.4, hemi: ['#ffb0c8', '#40305a', 1.1] },
    bounds: [-22, -16, 22, 16], killY: -9, music: { bpm: 124, root: 57, scale: 'minor' },
    spawns: [[0, -9], [-12, -10.5], [14, -10.5], [-14, 8], [14, 8], [0, 10]],
    prims: [
      bld(-14, -8, 13, 13, 0, roof), bld(0, -9, 10, 12, 1.5, roof2), bld(14, -8, 13, 13, 0, roof),
      bld(-14, 8, 13, 13, 0, roof3), bld(0, 9, 10, 12, -1.2, roof), bld(14, 8, 13, 13, 0, roof3),
      // planks & ramps
      ramp(-8.2, -5.5, -4.6, -5.5, 1.5, 0, 1.5, { c: '#b07a45', tex: 'planks', ts: 0.8, noCast: true }),
      ramp(8.2, -12.5, 4.6, -12.5, 1.5, 0, 1.5, { c: '#b07a45', tex: 'planks', ts: 0.8, noCast: true }),
      B(-14, 0, 1.6, 4.4, 0.25, { y: -0.25, c: '#b07a45', tex: 'planks', ts: 0.8 }),
      B(10.5, 0, 1.6, 4.4, 0.25, { y: -0.25, c: '#b07a45', tex: 'planks', ts: 0.8 }),
      ramp(-4.6, 5.5, -8.2, 5.5, 1.5, -1.2, 0, { c: '#b07a45', tex: 'planks', ts: 0.8 }),
      ramp(4.6, 12.5, 8.2, 12.5, 1.5, -1.2, 0, { c: '#b07a45', tex: 'planks', ts: 0.8 }),
      ramp(0, 3.4, 0, -3.4, 3.0, -1.2, 1.5, { c: '#d0d4da', tex: 'stripes', ts: 1.2 }),
      // safety ledges on the middle roof
      B(-3.3, -3.2, 3.4, 0.35, 0.5, { y: 1.5, c: '#7b4a3e' }), B(3.3, -3.2, 3.4, 0.35, 0.5, { y: 1.5, c: '#7b4a3e' }),
      B(-4.85, -10.7, 0.3, 8.6, 0.5, { y: 1.5, c: '#7b4a3e' }), B(4.85, -7.3, 0.3, 8.6, 0.5, { y: 1.5, c: '#7b4a3e' }),
      B(-3.3, 3.2, 3.4, 0.35, 0.5, { y: -1.2, c: '#5f6170' }), B(3.3, 3.2, 3.4, 0.35, 0.5, { y: -1.2, c: '#5f6170' }),
      // vent launcher A -> B
      B(-10.5, -12, 1.6, 1.6, 0.15, { c: '#ff6a3d', em: '#ff3d00', emi: 0.5, pulse: 5, pad: [11.5, 11, 0], kids: [DB(0, 0.15, 0, 1.3, 0.04, 0.2, { c: '#333' }), DB(0, 0.15, 0.4, 1.3, 0.04, 0.2, { c: '#333' }), DB(0, 0.15, -0.4, 1.3, 0.04, 0.2, { c: '#333' })] }),
      B(-10, 4, 1.6, 1.6, 0.15, { y: 0, c: '#ff6a3d', em: '#ff3d00', emi: 0.5, pulse: 5, pad: [10.7, 11, -13.3] }),
      // roof props
      ac(-17, -12, 0), ac(-11, -4.5, 0), ac(17.5, -4, 0), ac(11, -12.5, 0), ac(-17.5, 4, 0), ac(-10, 12, 0), ac(17, 12.5, 0), ac(2.5, 12, -1.2), ac(-3, -13, 1.5),
      // water tower on A (walk under)
      ...[[-16.2, -6.2], [-14.2, -6.2], [-16.2, -8.2], [-14.2, -8.2]].map(([x, z]) => C(x, z, 0.14, 2.1, { c: '#6b4a2f' })),
      C(-15.2, -7.2, 1.55, 1.8, { y: 2.1, c: '#9c6b44', tex: 'planks', ts: 0.6, occ: true, kids: [K(0, 1.8, 0, 1.75, 1.0, { c: '#6b4a2f' })] }),
      // skylights and chimneys
      B(14, -8, 3, 2.2, 0.4, { c: '#9fd8ff', op: 0.75, em: '#5ab4ff', emi: 0.3 }), B(-14, 9, 2.2, 3, 0.4, { c: '#9fd8ff', op: 0.75, em: '#5ab4ff', emi: 0.3 }),
      B(1.5, -7, 1, 1, 2.6, { y: 1.5, c: '#a0523c', tex: 'bricks', ts: 0.8 }), B(-2, 6.5, 1, 1, 2.2, { y: -1.2, c: '#a0523c', tex: 'bricks', ts: 0.8 }),
      B(14, 4.2, 1, 1, 2.0, { c: '#a0523c', tex: 'bricks', ts: 0.8 }), B(13, 11, 1, 1, 2.0, { c: '#a0523c', tex: 'bricks', ts: 0.8 }),
      // billboard on C (walk under)
      C(11.5, -14, 0.15, 2.3, { c: '#444' }), C(16.5, -14, 0.15, 2.3, { c: '#444' }),
      DB(14, 2.3, -14, 6, 2.6, 0.25, { c: '#ffd23f', em: '#ff9e00', emi: 0.35, occ: true }),
      // parapets (low ledges)
      B(-14, -14.8, 13, 0.4, 0.5, { c: '#5f6170' }), B(14, -14.8, 13, 0.4, 0.5, { c: '#5f6170' }), B(0, -15.2, 10, 0.4, 0.5, { y: 1.5, c: '#7b4a3e' }),
      B(-20.8, -8, 0.4, 13, 0.5, { c: '#5f6170' }), B(20.8, -8, 0.4, 13, 0.5, { c: '#5f6170' }), B(-20.8, 8, 0.4, 13, 0.5, { c: '#4d6a73' }), B(20.8, 8, 0.4, 13, 0.5, { c: '#4d6a73' }),
      ...city,
    ],
    links: [
      { a: [-18, 0, -2.5], b: [-18, 0, 2.5], k: 'dive', two: true }, { a: [18, 0, -2.5], b: [18, 0, 2.5], k: 'dive', two: true },
      { a: [-10.5, 0, -12], b: [-2.5, 1.5, -12], k: 'pad' }, { a: [-10, 0, 4], b: [-2, 1.5, -6], k: 'pad' },
    ],
  });
})();

// 3 ---------------------------------------------------------------- ICE RINK
(() => {
  const board = { c: '#f7fbff', kids: [] };
  const bw = (x, z, w, d) => B(x, z, w, d, 0.95, { c: '#f7fbff', kids: [DB(0, 0.6, 0, w + 0.02, 0.12, d + 0.02, { c: '#2f6fe0' })] });
  const snowman = (x, z) => C(x, z, 0.75, 1.2, { c: '#ffffff', kids: [S(0, 0.55, 0, 0.8, { c: '#fff' }), S(0, 1.55, 0, 0.55, { c: '#fff' }), S(0, 2.25, 0, 0.38, { c: '#fff' }), K(0, 2.2, 0.35, 0.08, 0.4, { c: '#ff7a1a', rx: PI / 2 }), DC(0, 2.55, 0, 0.3, 0.4, { c: '#222' })] });
  MAPS.push({
    id: 'rink', name: 'Frostbite Rink', size: 'M', icon: '⛸',
    blurb: 'Zero grip, full panic. The ice shaver does not brake for noodles.',
    sig: 'Slippery ice, a patrolling ice shaver, snowy outer loop',
    sky: ['#0b1030', '#1d3b6e', '#4f8fc4'], fog: ['#24406e', 35, 100],
    light: { sun: [-10, 24, 12], sunC: '#cfe3ff', sunI: 1.8, hemi: ['#9fc4ff', '#30406a', 1.4] },
    bounds: [-18, -13, 18, 13], music: { bpm: 104, root: 62, scale: 'major' },
    spawns: [[0, 1], [-15.5, -10.5], [15.5, 10.5], [-15.5, 10.5], [15.5, -10.5], [0, 11]],
    prims: [
      floor(40, 30, '#eef4fb', { tex: 'noise', ts: 2, surf: 'snow' }),
      ...walls(36, 26, 1.4, '#7a5233', { t: 0.5 }),
      B(0, 0, 24, 14, 0.1, { c: '#cfeeff', surf: 'ice', em: '#4fa8ff', emi: 0.12, noCast: true }),
      DC(0, 0.1, 0, 2.2, 0.02, { c: '#ff4d6d', seg: 32 }), DC(0, 0.11, 0, 2.0, 0.02, { c: '#cfeeff', seg: 32 }), DB(0, 0.1, 0, 0.25, 0.02, 14, { c: '#ff4d6d' }), DB(-6, 0.1, 0, 0.2, 0.02, 14, { c: '#2f6fe0' }), DB(6, 0.1, 0, 0.2, 0.02, 14, { c: '#2f6fe0' }),
      bw(-6.6, -7.2, 10.8, 0.4), bw(6.6, -7.2, 10.8, 0.4), bw(-6.6, 7.2, 10.8, 0.4), bw(6.6, 7.2, 10.8, 0.4),
      bw(-12.2, -4.4, 0.4, 5.2), bw(-12.2, 4.4, 0.4, 5.2), bw(12.2, -4.4, 0.4, 5.2), bw(12.2, 4.4, 0.4, 5.2),
      // goals
      B(-10.3, 0, 0.9, 2.4, 1.1, { c: '#ff4d6d', kids: [DB(0.3, 0.05, 0, 0.3, 1.0, 2.2, { c: '#fff', op: 0.6 })] }), B(10.3, 0, 0.9, 2.4, 1.1, { c: '#ff4d6d' }),
      // ice pillars
      ...[[-4.2, -2.5], [4.2, 2.5], [4.2, -2.5], [-4.2, 2.5]].map(([x, z]) => C(x, z, 0.75, 2.3, { y: 0.1, c: '#a9e4ff', em: '#56c7ff', emi: 0.45, op: 0.85, flat: true, seg: 6 })),
      // ice shaver
      B(0, -4.8, 1.7, 2.6, 1.45, { y: 0.1, c: '#ffb22e', knock: 8.5, anim: { path: [[-8.5, -4.9], [8.5, -4.9], [8.5, 4.9], [-8.5, 4.9]], per: 22 }, kids: [DB(0, 1.45, -0.4, 1.2, 0.8, 1.2, { c: '#2f6fe0' }), DB(0, 0.1, 1.45, 1.6, 0.4, 0.3, { c: '#888' }), S(0, 2.0, -0.6, 0.25, { c: '#ff3b30', basic: true })] }),
      // outside
      B(0, -10.2, 6, 1.0, 0.5, { c: '#7a5233', tex: 'planks' }), B(0, -11.6, 6, 0.4, 1.3, { c: '#7a5233' }),
      B(-16.3, 0, 1.2, 5, 0.4, { c: '#f7fbff', surf: 'snow' }), B(16.3, 0, 1.2, 5, 0.4, { c: '#f7fbff', surf: 'snow' }),
      snowman(-9, -10.4), snowman(9, 10.4), snowman(14.8, -6.5),
      B(-8, 10.6, 3, 1.6, 1.2, { c: '#a0523c', tex: 'bricks', kids: [DB(0, 1.2, 0, 3.4, 0.25, 2.0, { c: '#ff4d6d' }), DC(0.9, 1.45, 0, 0.25, 0.4, { c: '#fff' })] }),
      ...pine(-17, -12, 0.9), ...pine(17, -12, 1), ...pine(-17, 12, 1), ...pine(17, 12, 0.9), ...pine(-17, -5.5, 0.7),
      ...lamp(-12.6, -9.5, '#bfe0ff'), ...lamp(12.6, 9.5, '#bfe0ff'), ...lamp(12.6, -9.5, '#bfe0ff'), ...lamp(-12.6, 9.5, '#bfe0ff'),
    ],
  });
})();

// 4 ---------------------------------------------------------------- TRAMPOLINE PARK
(() => {
  const P = [];
  const cols = ['#ff4fa3', '#00c2ff', '#ffd23f', '#7c4dff', '#2ee59d'];
  let k = 0;
  for (const gx of [-4.6, 0, 4.6]) for (const gz of [-4.6, 0, 4.6]) {
    P.push(B(gx, gz, 3.6, 3.6, 0.3, { c: '#1d1d2b', bounce: 14.5, kids: [DB(0, 0.3, 0, 3.2, 0.02, 3.2, { c: cols[k++ % 5] })] }));
  }
  // beams between trampolines
  for (const v of [-2.3, 2.3]) {
    P.push(B(v, 0, 1.0, 14.8, 0.4, { c: '#ffffff', kids: [DB(0, 0.4, 0, 1.02, 0.04, 14.8, { c: '#00c2ff' })] }));
    P.push(B(-4.6, v, 3.6, 1.0, 0.4, { c: '#ffffff' }), B(0, v, 3.6, 1.0, 0.4, { c: '#ffffff' }), B(4.6, v, 3.6, 1.0, 0.4, { c: '#ffffff' }));
  }
  P.push(B(0, -7.4, 14.8, 1.0, 0.4, { c: '#ffffff' }), B(0, 7.4, 14.8, 1.0, 0.4, { c: '#ffffff' }), B(-7.4, 0, 1.0, 13.8, 0.4, { c: '#ffffff' }), B(7.4, 0, 1.0, 13.8, 0.4, { c: '#ffffff' }));
  MAPS.push({
    id: 'boing', name: 'Boing Barn', size: 'M', icon: '🤸',
    blurb: 'Nine trampolines, two balconies and a foam pit of shame.',
    sig: 'Bouncy floors launch you to balconies, foam pit slows to a crawl',
    sky: ['#2a1f4f', '#5b3fa0', '#a07ae0'], fog: ['#4d3b80', 40, 90],
    light: { sun: [8, 28, 14], sunC: '#fff0f6', sunI: 1.9, hemi: ['#ffd1f0', '#3d2f6b', 1.5] },
    bounds: [-16, -13, 16, 13], music: { bpm: 132, root: 64, scale: 'major' },
    spawns: [[0, 10.4], [-12.5, -2], [12.5, 2], [-8, 10.5], [8.5, -10.6], [-11.5, -11.5]],
    prims: [
      floor(36, 30, '#3d3566', { tex: 'checker', ts: 4 }),
      ...walls(32, 26, 4.5, '#ff4fa3', { t: 0.8, hs: 1.0, s: { c: '#ffd23f' } }),
      ...P,
      // balconies
      B(-13, -1, 6, 14, 3.4, { c: '#7c4dff', tex: 'stripes', ts: 2 }),
      ramp(-13, 11.8, -13, 5.1, 2.4, 0, 3.4, { c: '#00c2ff', tex: 'stripes', ts: 1.5 }),
      B(13, 1, 6, 14, 3.4, { c: '#2ee59d', tex: 'stripes', ts: 2 }),
      ramp(13, -11.8, 13, -5.1, 2.4, 0, 3.4, { c: '#ffd23f', tex: 'stripes', ts: 1.5 }),
      // pads to get down fast
      B(-13, -6, 1.6, 1.6, 0.1, { y: 3.4, c: '#ff4fa3', em: '#ff4fa3', emi: 0.4, pulse: 4, pad: [9, 9, 2] }),
      B(13, 6, 1.6, 1.6, 0.1, { y: 3.4, c: '#ff4fa3', em: '#ff4fa3', emi: 0.4, pulse: 4, pad: [-9, 9, -2] }),
      // foam pit
      B(0, -10.6, 10, 0.4, 0.4, { z: -8.6, c: '#ffd23f' }),
      B(0, -10.6, 10, 3.6, 0.25, { c: '#ff8fc7', surf: 'foam', kids: [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => DB(-4 + i, 0.25, -1 + (i % 3) * 0.8, 0.7, 0.5, 0.7, { c: cols[i % 5], ry: i })) }),
      // padded pillars & corner blocks
      C(-8.6, 9.3, 0.7, 2.4, { c: '#00c2ff', tex: 'stripes' }), C(8.6, -9.3, 0.7, 2.4, { c: '#ff4fa3', tex: 'stripes' }),
      B(8.5, 10.6, 3, 1.6, 0.8, { c: '#ffd23f', tex: 'dots' }), B(-8.5, -10.8, 2.2, 1.8, 1.2, { c: '#2ee59d', tex: 'dots' }),
      DB(0, 0, -13.2, 10, 4, 0.2, { c: '#ffd23f', tex: 'dots', ts: 1 }),
    ],
    links: [
      { a: [-4.6, 0.3, -4.6], b: [-12.5, 3.4, -4.6], k: 'bounce' }, { a: [-4.6, 0.3, 0], b: [-12.5, 3.4, 0], k: 'bounce' },
      { a: [4.6, 0.3, 4.6], b: [12.5, 3.4, 4.6], k: 'bounce' }, { a: [4.6, 0.3, 0], b: [12.5, 3.4, 0], k: 'bounce' },
      { a: [-13, 3.4, -6], b: [-4.6, 0.4, -2.3], k: 'pad' }, { a: [13, 3.4, 6], b: [4.6, 0.4, 2.3], k: 'pad' },
    ],
  });
})();

// 5 ---------------------------------------------------------------- FACTORY
(() => {
  const P = [];
  const belt = (z, dir) => {
    P.push(B(0, z, 26, 2.8, 0.3, { c: '#d9d9d9', conv: [4.2 * dir, 0], ts: 1.4, noCast: true }));
    P.push(DB(-13.2, 0, z, 0.6, 0.6, 3.0, { c: '#ffc400' }), DB(13.2, 0, z, 0.6, 0.6, 3.0, { c: '#ffc400' }));
  };
  belt(-7, 1); belt(0, -1); belt(7, 1);
  // machines between belts with pistons
  const machine = (x, z, side, ph) => {
    P.push(B(x, z, 3, 2.2, 2.6, { c: '#2f7f86', kids: [DB(0, 2.6, 0, 2.2, 0.5, 1.4, { c: '#ffc400', tex: 'stripes', ts: 0.5 }), S(0.9, 2.2, side * 1.12, 0.18, { c: '#ff3b30', basic: true })] }));
    P.push(B(x, z + side * 1.4, 2.2, 0.55, 1.3, { y: 0.3, c: '#ff6a13', tex: 'stripes', ts: 0.6, knock: 11, warnGlow: true, unique: true, anim: { move: [0, 0, side * 2.6], wave: 'piston', per: 3.6, ph } }));
  };
  machine(-6, -3.5, -1, 0); machine(6, -3.5, 1, 0.5); machine(0, 3.5, 1, 0.25); machine(-10, 3.5, -1, 0.75); machine(10, 3.5, -1, 0.1);
  MAPS.push({
    id: 'gearbox', name: 'Gearbox Gauntlet', size: 'L', icon: '🏭',
    blurb: 'Conveyor belts, punchy pistons and a catwalk for dramatic exits.',
    sig: 'Moving belts carry you, pistons punch you across the room',
    sky: ['#1e1a17', '#4a3b2c', '#8a6a44'], fog: ['#3e3225', 40, 100],
    light: { sun: [10, 26, 8], sunC: '#ffd9a0', sunI: 2.0, hemi: ['#ffe2b8', '#4a4038', 1.3] },
    bounds: [-20, -15, 20, 15], music: { bpm: 120, root: 55, scale: 'minor' },
    spawns: [[0, 10.5], [-16.5, -3.5], [16.5, -3.5], [-16, 11], [16, 11], [3, -11]],
    prims: [
      floor(44, 34, '#8d8f93', { tex: 'noise', ts: 3 }),
      ...walls(40, 30, 3.5, '#5a5f66', { t: 0.8, hs: 1.0, all: { tex: 'bricks', ts: 2 } }),
      ...P,
      // catwalk loop along the north wall
      B(0, -13.2, 36, 2.4, 0.25, { y: 2.6, c: '#ffc400', tex: 'stripes', ts: 1, noOcc: true }),
      ...[-16, -8, 0, 8, 16].map(x => C(x, -12.2, 0.15, 2.6, { c: '#333' })),
      B(0, -12.0, 33, 0.12, 0.8, { y: 2.85, c: '#333', op: 0.8 }),
      ramp(-18.4, 1, -18.4, -12.9, 2.4, 0, 2.85, { c: '#ffc400', tex: 'stripes', ts: 1 }),
      ramp(18.4, 1, 18.4, -12.9, 2.4, 0, 2.85, { c: '#ffc400', tex: 'stripes', ts: 1 }),
      B(-18.4, -13.2, 2.4, 2.4, 2.85, { c: '#5a5f66' }), B(18.4, -13.2, 2.4, 2.4, 2.85, { c: '#5a5f66' }),
      // crates
      crate(-15, 11, 1.4), crate(-13.6, 11, 1.4), crate(-14.3, 11, 1.2, { y: 1.4 }), crate(15, -10.2, 1.4), crate(6, 11.5, 1.6), crate(-5, 11.5, 1.2), crate(-6.2, 11.5, 1.2),
      barrel(11, 11.5), barrel(12.1, 11.9), barrel(-11, -10.6), barrel(-10, -10.2),
      // spinning gears on back wall
      DC(-9, 6, -14.9, 2.2, 0.3, { c: '#ffc400', rx: PI / 2, seg: 10, spinY: 0 }),
      ...[[-9, 6, 2.2, 0.6], [-4.8, 4.2, 1.5, -0.9], [9, 6.2, 2.6, 0.5], [4.6, 4.4, 1.4, -0.95]].map(([x, y, r, s]) => T(x, y, -14.6, r, 0.35, { c: '#c9a227', spinZ: s })),
      DB(0, 4.0, -14.8, 6, 2, 0.3, { c: '#ff6a13', em: '#ff6a13', emi: 0.3 }),
    ],
  });
})();

// 6 ---------------------------------------------------------------- PIRATE SHIP
(() => {
  const P = [];
  const wood = '#b07a45', dark = '#6e4426', rail = '#5a3520';
  // hull deck: main + bow tip
  P.push(B(0, 0, 30, 12, 3, { y: -3, c: wood, tex: 'planks', ts: 1.2 }));
  P.push(B(-16.2, 0, 4.0, 8.4, 3, { y: -3, c: wood, tex: 'planks', ts: 1.2, ry: 0 }));
  // rails
  const r = (x, z, w, d, y = 0) => P.push(B(x, z, w, d, 0.95, { y, c: rail }));
  r(-0.85, -6.2, 17.7, 0.4); r(-0.85, 6.2, 17.7, 0.4); r(-12.2, -6.2, 5.2, 0.4, 1.2); r(-12.2, 6.2, 5.2, 0.4, 1.2);
  r(11.5, -6.2, 7.2, 0.4, 1.6); r(11.5, 6.2, 7.2, 0.4, 1.6); r(15.2, 0, 0.4, 12.8, 1.6);
  r(-16.2, -4.4, 4.0, 0.4, 1.2); r(-16.2, 4.4, 4.0, 0.4, 1.2); r(-18.4, 0, 0.4, 8.4, 1.2);
  r(-14.6, -5.3, 0.4, 2.0, 1.2); r(-14.6, 5.3, 0.4, 2.0, 1.2);
  // quarterdeck (stern)
  P.push(B(11.5, 0, 7, 12, 1.6, { c: '#9b6a3c', tex: 'planks', ts: 1.2 }));
  P.push(ramp(4.2, -4.6, 8.1, -4.6, 2.4, 0, 1.6, { c: wood, tex: 'planks', ts: 0.6 }));
  P.push(ramp(4.2, 4.6, 8.1, 4.6, 2.4, 0, 1.6, { c: wood, tex: 'planks', ts: 0.6 }));
  P.push(B(8.1, 0, 0.3, 6.8, 0.8, { y: 1.6, c: rail }));
  P.push(B(13.4, 0, 0.6, 0.6, 1.0, { y: 1.6, c: dark, kids: [T(0, 1.4, 0, 0.75, 0.08, { c: '#c9a227', ry: PI / 2, spinX: 0.6 }), DB(0, 1.4, 0, 0.05, 1.6, 0.05, { c: '#c9a227' })] }));
  // captain cabin door decor
  P.push(DB(8.0, 0, 0, 0.1, 1.4, 1.2, { c: '#3b2414' }));
  // forecastle (bow)
  P.push(B(-12.2, 0, 5.2, 12, 1.2, { c: '#9b6a3c', tex: 'planks', ts: 1.2 }));
  P.push(B(-16.2, 0, 4.0, 8.4, 1.2, { c: '#9b6a3c', tex: 'planks', ts: 1.2 }));
  P.push(ramp(-6.0, -4.6, -9.7, -4.6, 2.4, 0, 1.2, { c: wood, tex: 'planks', ts: 0.6 }));
  P.push(ramp(-6.0, 4.6, -9.7, 4.6, 2.4, 0, 1.2, { c: wood, tex: 'planks', ts: 0.6 }));
  P.push(B(-9.7, 0, 0.3, 6.8, 0.8, { y: 1.2, c: rail }));
  // masts with sails
  P.push(C(-3, 0, 0.42, 10, { c: dark, kids: [DB(0, 3.6, 0, 0.3, 4.2, 7.5, { c: '#f3ead6', op: 0.55, occ: true }), DB(0, 8.2, 0, 0.2, 0.2, 8.4, { c: dark }), DB(0, 3.4, 0, 0.2, 0.2, 8.4, { c: dark })] }));
  P.push(C(4, 0, 0.42, 9, { c: dark, kids: [DB(0, 3.6, 0, 0.3, 3.6, 6.5, { c: '#f3ead6', op: 0.55, occ: true }), DB(0, 7.4, 0, 0.2, 0.2, 7.2, { c: dark })] }));
  P.push(T(-3, 9.6, 0, 0.7, 0.1, { c: '#222', rx: PI / 2 }), DB(-3, 10.0, 0, 0.05, 0.9, 1.4, { c: '#111' }));
  // hatch, barrels, crates
  P.push(B(0.5, 0, 2.6, 2.2, 0.3, { c: dark, tex: 'planks', ts: 0.5 }));
  P.push(barrel(-1.8, 5.0), barrel(-2.4, 4.0), barrel(6.5, -1.6), barrel(-8.4, -1.4), crate(1.6, 4.6, 1.2), crate(1, -4.7, 1.2), crate(2.0, -4.6, 0.8));
  P.push(barrel(13.5, 4.4, { y: 1.6 }), crate(13.6, -4.3, 1.2, { y: 1.6 }));
  // cannon carriages on north rail (solid)
  [-4.2, 0, 3.4].forEach(x => P.push(B(x, -5.4, 1.1, 1.1, 0.9, { c: '#7a4a26', hidden: true })));
  // far island
  P.push(DC(-40, -4, -55, 14, 4, { c: '#e9d6a0', noShadow: true }), ...[[-42, -52], [-36, -57]].map(([x, z]) => DC(x, 0, z, 0.4, 7, { c: '#8a5a33', rz: 0.2, noShadow: true })), S(-41.5, 7, -52, 2.4, { c: '#3aa05a', noShadow: true, sy: 0.4 }), S(-35, 7, -57, 2.2, { c: '#3aa05a', noShadow: true, sy: 0.4 }));
  MAPS.push({
    id: 'pretzel', name: 'The Salty Pretzel', size: 'M', icon: '🏴‍☠️',
    blurb: 'A rocking pirate deck under cannon fire. Sea legs not included.',
    sig: 'The whole deck rocks you sideways and cannon volleys sweep the lanes',
    sky: ['#3d8fd6', '#8cc8f0', '#ffe6b0'], fog: ['#a7d3ef', 50, 160],
    light: { sun: [-12, 26, 14], sunC: '#fff1d0', sunI: 2.3, hemi: ['#cde9ff', '#6a5a3a', 1.2] },
    bounds: [-20, -7, 16, 7], killY: -2.5, music: { bpm: 110, root: 57, scale: 'dorian' },
    spawns: [[-1.5, 1.8], [-12.2, 0], [11.5, 0], [-6.5, -2.0], [6.0, 2.5], [-16.5, 1.5]],
    prims: P,
    mech: {
      rock: { amp: 0.075, per: 7.5 }, sea: { y: -2.2, c: '#2b7bb9' },
      cannons: [-4.2, 0, 3.4].map((x, i) => ({ x, z: -5.4, y: 0.9, base: 0, dir: [0, 1], range: 11.5, every: 5.4, off: 1.5 + i * 1.8, speed: 14 })),
    },
  });
})();

// 7 ---------------------------------------------------------------- DISCO
(() => {
  const P = [];
  const neon = ['#ff2fd0', '#00e5ff', '#ffe600', '#7cff4f'];
  // floor tiles that pulse
  for (let x = -10; x <= 10; x += 4) for (let z = -10; z <= 10; z += 4) {
    if (Math.hypot(x, z) < 8.2) continue;
    P.push(B(x, z, 3.9, 3.9, 0.04, { c: '#26103a', em: neon[(x + z + 40) / 4 % 4], emi: 0.55, pulse: 3 + ((x * 7 + z * 3) % 5 + 5) % 5, noCast: true }));
  }
  MAPS.push({
    id: 'disco', name: 'Spin Cycle Disco', size: 'S', icon: '🪩',
    blurb: 'The dance floor spins, the lights cut out, the DJ is unbothered.',
    sig: 'Rotating dance floor plus strobe blackouts where only the glow shows',
    sky: ['#05000c', '#1a0630', '#3a0c5c'], fog: ['#1a0630', 25, 70],
    light: { sun: [6, 22, 10], sunC: '#d8b8ff', sunI: 1.4, hemi: ['#ff7ad9', '#2a0a40', 1.2] },
    bounds: [-12, -12, 12, 12], music: { bpm: 126, root: 57, scale: 'minor', four: true },
    spawns: [[0, 10.2], [-10, 0.5], [10, -0.5], [0, -6.8], [-6, 9.6], [7.5, -7.2]],
    prims: [
      floor(28, 28, '#120820'),
      ...walls(24, 24, 1.2, '#2a0f45', { t: 0.6, all: { em: '#ff2fd0', emi: 0.25 } }),
      ...P,
      C(0, 0, 7.5, 0.25, { c: '#ffffff', tex: 'checker', ts: 1.5, em: '#7a2cff', emi: 0.25, anim: { spin: 0.55 }, noCast: true, kids: [0, 1, 2, 3, 4, 5].map(i => DB(Math.cos(i * PI / 3) * 4.8, 0.25, Math.sin(i * PI / 3) * 4.8, 0.4, 0.04, 2.4, { c: neon[i % 4], basic: true, ry: -i * PI / 3 })) }),
      C(0, 0, 2.2, 1.3, { c: '#1a1a2a', kids: [DC(-0.8, 1.3, 0.3, 0.45, 0.08, { c: '#111' }), DC(0.8, 1.3, 0.3, 0.45, 0.08, { c: '#111' }), DB(0, 1.3, -0.6, 1.4, 0.4, 0.5, { c: '#ff2fd0', em: '#ff2fd0', emi: 0.8 })] }),
      S(0, 6.4, 0, 1.25, { c: '#dddddd', em: '#9b8cff', emi: 0.35, t: 'ico', det: 1, flat: true, occ: true, kids: [] }),
      ...[[-9.3, 0], [9.3, 0], [0, -9.3], [0, 9.3]].map(([x, z], i) => C(x, z, 0.45, 2.8, { c: neon[i], em: neon[i], emi: 0.9, pulse: 6 })),
      ...[[-10, -10], [10, -10], [-10, 10], [10, 10]].map(([x, z]) => B(x, z, 2.4, 2.4, 2.4, { c: '#1a1a22', kids: [DC(0, 0.9, 1.22, 0.7, 0.05, { c: '#444', rx: PI / 2 }), DC(0, 1.9, 1.22, 0.4, 0.05, { c: '#444', rx: PI / 2 })] })),
      B(0, -10.3, 8, 3.4, 0.8, { c: '#ff2fd0', em: '#ff2fd0', emi: 0.35, tex: 'stripes', ts: 1 }),
      ramp(-7.4, -10.3, -3.2, -10.3, 2.2, 0, 0.8, { c: '#00e5ff', em: '#00e5ff', emi: 0.3 }),
      ramp(7.4, -10.3, 3.2, -10.3, 2.2, 0, 0.8, { c: '#00e5ff', em: '#00e5ff', emi: 0.3 }),
    ],
    mech: { strobe: { per: 10, dark: 2.6 } },
  });
})();

// 8 ---------------------------------------------------------------- LAVA
(() => {
  const P = [];
  const rockC = '#3b2f2f', rockT = { c: rockC, tex: 'noise', ts: 2, flat: true };
  const isl = (x, z, w, d) => B(x, z, w, d, 3.5, Object.assign({ y: -3 }, rockT));
  P.push(isl(-12.5, -8.5, 8, 7), isl(12.5, -8.5, 8, 7), isl(-12.5, 8.5, 8, 7), isl(12.5, 8.5, 8, 7));
  P.push(C(0, 0, 4, 3.5, Object.assign({ y: -3 }, rockT)));
  // bridges (safe loop)
  const plank = { c: '#8a5a33', tex: 'planks', ts: 0.8 };
  P.push(B(0, -10.5, 19.2, 2.2, 0.35, Object.assign({ y: 0.15 }, plank)), B(0, 10.5, 19.2, 2.2, 0.35, Object.assign({ y: 0.15 }, plank)));
  P.push(B(-14.6, 0, 2.6, 12.2, 0.35, Object.assign({ y: 0.15 }, plank)), B(14.6, 0, 2.6, 12.2, 0.35, Object.assign({ y: 0.15 }, plank)));
  // sinking stepping stones (diagonals)
  const st = (x, z, ph) => C(x, z, 1.02, 2.5, { y: -2.0, c: '#5a4a44', flat: true, seg: 7, em: '#000000', emi: 1, warnGlow: true, unique: true, anim: { move: [0, -1.7, 0], wave: 'sink', per: 7, ph } });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], i) => {
    [5.0, 6.95, 8.9].forEach((d, j) => P.push(st(sx * d * 0.862, sz * d * 0.507, i * 0.25 + j * 0.09)));
  });
  // rafts W and E
  P.push(B(-12.1, 0, 2.6, 2.6, 0.5, { y: 0.0, c: '#6e4426', tex: 'planks', ts: 0.7, anim: { move: [6.7, 0, 0], per: 9, wave: 'smooth' } }));
  P.push(B(12.1, 0, 2.6, 2.6, 0.5, { y: 0.0, c: '#6e4426', tex: 'planks', ts: 0.7, anim: { move: [-6.7, 0, 0], per: 9, wave: 'smooth', ph: 0.5 } }));
  // props on islands
  P.push(K(0, 0.5, 0, 1.6, 1.8, { c: '#2a2020', flat: true, kids: [] }), C(0, 0, 0.9, 2.3, { y: 0.5, hidden: true }), S(0, 2.2, 0, 0.6, { c: '#ffb300', basic: true }));
  P.push(rock(-14, -10, 1.1, 1.6, '#2a2020'), rock(14.5, 10, 1.2, 1.8, '#2a2020'), rock(-10.5, 10.5, 0.9, 1.2, '#2a2020'), rock(11, -10.5, 0.9, 1.3, '#2a2020'));
  P.push(C(-10.8, -6.8, 0.5, 2.2, { y: 0.5, c: '#1e1717', kids: [K(0, 2.2, 0, 0.6, 0.6, { c: '#1e1717' })] }), C(10.8, 6.8, 0.5, 2.2, { y: 0.5, c: '#1e1717', kids: [K(0, 2.2, 0, 0.6, 0.6, { c: '#1e1717' })] }));
  P.push(...[-15, -8, 8, 15].map(x => DC(x, -3, -17, 3 + Math.abs(x) % 3, 10, { c: '#2a2020', noShadow: true, flat: true, seg: 6 })));
  MAPS.push({
    id: 'lava', name: 'Floor Is Lava', size: 'M', icon: '🌋',
    blurb: 'Stones sink, rafts drift, and the floor is extremely not a floor.',
    sig: 'Sinking stepping stones and drifting rafts over a lava lake',
    sky: ['#1a0505', '#5a1408', '#c2410c'], fog: ['#5a1a0a', 30, 90],
    light: { sun: [10, 22, 6], sunC: '#ffb27a', sunI: 1.7, hemi: ['#ff9b66', '#ff3d00', 1.3] },
    bounds: [-17, -13, 17, 13], killY: -3, music: { bpm: 128, root: 52, scale: 'phrygian' },
    spawns: [[0, -10.5], [-12.5, -8.5], [12.5, -8.5], [-12.5, 8.5], [12.5, 8.5], [0, 10.5]],
    prims: P,
    mech: { lava: { y: -0.45 } },
    links: [
      { a: [-14, 0.5, 0], b: [-4.5, 0.5, 0], k: 'raft', two: true, cost: 1.5 },
      { a: [14, 0.5, 0], b: [4.5, 0.5, 0], k: 'raft', two: true, cost: 1.5 },
    ],
  });
})();

// 9 ---------------------------------------------------------------- HEDGE MAZE
(() => {
  const hedge = { c: '#3f8f3a', tex: 'hedge', ts: 1.5, occ: true, occH: 1.9 };
  const P = [
    floor(44, 44, '#cfe8a8', { tex: 'grass', ts: 3 }),
    ...ringWall(19, {}, 2.3, hedge),
    ...ringWall(14, { n: [-6], s: [6], w: [5], e: [-5] }, 2.1, hedge),
    ...ringWall(9.5, { n: [4], s: [-4], w: [-3], e: [3] }, 2.1, hedge),
    ...ringWall(5, { n: [0], s: [0], w: [0], e: [0] }, 1.6, Object.assign({}, hedge, { occ: false })),
    // chicanes in corridors
    B(0, -17.2, 1, 2.6, 2.1, hedge), B(0, 17.2, 1, 2.6, 2.1, hedge), B(-17.2, 0, 2.6, 1, 2.1, hedge), B(17.2, 0, 2.6, 1, 2.1, hedge),
    B(-12.6, 0, 1.8, 1, 1.3, hedge), B(12.6, 0, 1.8, 1, 1.3, hedge), B(0, 12.6, 1, 1.8, 1.3, hedge), B(0, -12.6, 1, 1.8, 1.3, hedge),
    // fountain
    C(0, 0, 2.0, 0.7, { c: '#e9e4da', kids: [DC(0, 0.68, 0, 1.75, 0.04, { c: '#5ab4ff', basic: true }), DC(0, 0.7, 0, 0.3, 1.4, { c: '#e9e4da' }), DC(0, 2.0, 0, 0.8, 0.2, { c: '#e9e4da' }), S(0, 2.5, 0, 0.35, { c: '#9fd8ff', basic: true })] }),
    // gravel paths look
    ...[16.5, 11.75, 7.25].map(s => [B(0, -s, 2 * s + 2, 2.8, 0.03, { c: '#efe3c8', noCast: true }), B(0, s, 2 * s + 2, 2.8, 0.03, { c: '#efe3c8', noCast: true }), B(-s, 0, 2.8, 2 * s - 1, 0.03, { c: '#efe3c8', noCast: true }), B(s, 0, 2.8, 2 * s - 1, 0.03, { c: '#efe3c8', noCast: true })]).flat(),
    // topiary & benches
    ...[[-16.5, -9], [16.5, 9], [9, -16.5], [-9, 16.5]].map(([x, z]) => C(x, z, 0.6, 0.8, { c: '#3f8f3a', kids: [S(0, 1.4, 0, 0.75, { c: '#4fa84a', t: 'ico', det: 1, flat: true }), S(0, 2.3, 0, 0.45, { c: '#4fa84a', t: 'ico', det: 1, flat: true })] })),
    ...[[-11.75, 7], [11.75, -7]].map(([x, z]) => B(x, z, 0.8, 2.2, 0.5, { c: '#b98551', tex: 'planks' })),
    ...[[7.25, 5], [-7.25, -5]].map(([x, z]) => C(x, z, 0.35, 1.2, { c: '#e9e4da', kids: [S(0, 1.5, 0, 0.35, { c: '#ff7ab6' })] })),
    ...lamp(-4.2, 4.2, '#fff3c4', 2.6), ...lamp(4.2, -4.2, '#fff3c4', 2.6),
  ];
  MAPS.push({
    id: 'hedge', name: 'Hedge Your Bets', size: 'L', icon: '🌿',
    blurb: 'A loop-de-loop garden maze with magic arches. Very posh, very sweaty.',
    sig: 'Ring maze with no dead ends and teleporting garden arches',
    sky: ['#79c0ff', '#bfe3ff', '#fff4d6'], fog: ['#dff0ff', 45, 120],
    light: { sun: [16, 26, -6], sunC: '#fff0cc', sunI: 2.3, hemi: ['#d8ecff', '#6a8a4a', 1.2] },
    bounds: [-19, -19, 19, 19], music: { bpm: 100, root: 62, scale: 'lydian' },
    spawns: [[0, 3.4], [-16.5, 3], [16.5, -3], [-3, -16.5], [3, 16.5], [-11.75, -11.75]],
    prims: P,
    mech: {
      portals: [
        [[-16.5, 0, -16.5, 0], [16.5, 0, 16.5, PI], '#9b5cff'],
        [[16.5, 0, -16.5, 0], [-16.5, 0, 16.5, PI], '#00c2ff'],
      ],
    },
  });
})();

// 10 --------------------------------------------------------------- MOON
(() => {
  const reg = '#a9a9b8';
  const crater = (x, z, r) => C(x, z, r, 0.28, { c: '#b9b9c6', flat: true, seg: 14, kids: [DC(0, 0.28, 0, r * 0.75, 0.02, { c: '#7d7d8c', seg: 14 })] });
  const P = [
    floor(50, 40, reg, { tex: 'noise', ts: 4 }),
    // boulder rim
    ...walls(44, 34, 2.2, '#8a8a99', { t: 1.2, hs: 1.4, all: { flat: true, tex: 'noise' } }),
    // mesas with ramps
    C(-12, -8, 3.4, 2.4, { c: '#9a9aab', flat: true, seg: 10, tex: 'noise' }),
    ramp(-12, -0.6, -12, -5.8, 2.4, 0, 2.4, { c: '#9a9aab', tex: 'noise' }),
    C(13, 7, 3.4, 2.4, { c: '#9a9aab', flat: true, seg: 10, tex: 'noise' }),
    ramp(13, -0.4, 13, 4.8, 2.4, 0, 2.4, { c: '#9a9aab', tex: 'noise' }),
    // geysers
    B(-5.5, -8, 1.8, 1.8, 0.12, { c: '#58ffd6', em: '#2ee5b5', emi: 0.7, pulse: 4, pad: [-3.4, 9, 0], kids: [DC(0, 0.12, 0, 0.6, 0.05, { c: '#0c3', basic: true })] }),
    B(6.5, 7, 1.8, 1.8, 0.12, { c: '#58ffd6', em: '#2ee5b5', emi: 0.7, pulse: 4, pad: [3.4, 9, 0] }),
    // base modules
    B(-1, -13.5, 6, 4, 2.6, { c: '#e9edf2', kids: [DB(0, 2.6, 0, 6.2, 0.2, 4.2, { c: '#ff8a3d' }), DB(0, 1.4, 2.01, 1.2, 1.2, 0.05, { c: '#6ad0ff', em: '#6ad0ff', emi: 0.5 })] }),
    B(10, -12.5, 5, 4, 2.6, { c: '#e9edf2', kids: [DB(0, 2.6, 0, 5.2, 0.2, 4.2, { c: '#3d8aff' })] }),
    // habitat tube (walk through)
    B(0, 11.0, 9, 0.4, 2.0, { c: '#dfe4ea' }), B(0, 13.6, 9, 0.4, 2.0, { c: '#dfe4ea' }),
    B(0, 12.3, 9, 3.0, 0.3, { y: 2.0, c: '#ffffff', occ: true, kids: [DB(0, 0.3, 0, 9, 0.05, 0.6, { c: '#ff8a3d' })] }),
    // lander (walk under)
    ...[[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]].map(([x, z]) => C(x, z, 0.16, 2.4, { c: '#c9a227' })),
    B(0, 0, 3.0, 3.0, 1.6, { y: 2.4, c: '#d8d8e0', occ: true, kids: [K(0, 1.6, 0, 1.4, 1.2, { c: '#e9e9f0', seg: 8 }), DB(0, -0.2, 0, 3.2, 0.25, 3.2, { c: '#c9a227' })] }),
    crater(-6, 6, 2.6), crater(7, -4, 2.2), crater(-17, 10, 2.4), crater(17, -9, 2.4), crater(-17, -3, 1.8), crater(4, 13.5, 1.6),
    rock(-8, -2, 0.9, 1.2, '#8f8f9e'), rock(9, 2, 1.0, 1.4, '#8f8f9e'), rock(-3, 9, 0.8, 1.0, '#8f8f9e'), rock(16, 13, 1.0, 1.3, '#8f8f9e'), rock(-18, -13, 1.1, 1.4, '#8f8f9e'),
    // rover
    B(0, 0, 1.8, 2.6, 1.0, { y: 0.25, c: '#f0f0f4', knock: 8, anim: { orbit: [7.5, 5.6], per: 17, face: 1 }, kids: [S(-0.95, 0.0, -0.9, 0.38, { c: '#333' }), S(0.95, 0.0, -0.9, 0.38, { c: '#333' }), S(-0.95, 0.0, 0.9, 0.38, { c: '#333' }), S(0.95, 0.0, 0.9, 0.38, { c: '#333' }), DC(0, 1.0, 0.6, 0.05, 1.0, { c: '#888' }), DC(0, 2.0, 0.6, 0.4, 0.05, { c: '#ccc', rx: 0.4 })] }),
    // earth and flag
    S(-60, 30, -95, 11, { c: '#3d8aff', basic: true, noShadow: true }), S(-57, 33, -88, 4, { c: '#3fbf5f', basic: true, noShadow: true }),
    DC(-12, 2.4, -8, 0.06, 2.2, { c: '#ddd' }), DB(-11.4, 4.0, -8, 1.1, 0.7, 0.04, { c: '#ff4fa3' }),
  ];
  MAPS.push({
    id: 'moon', name: 'Moon Bounce', size: 'L', icon: '🌙',
    blurb: 'Low gravity, long dives, and a rover with zero chill.',
    sig: 'Low gravity makes dives fly far, geysers launch you to the mesas',
    sky: ['#000003', '#06061a', '#1a1a3a'], fog: ['#0a0a1c', 55, 160], stars: true,
    light: { sun: [-18, 22, 12], sunC: '#ffffff', sunI: 2.6, hemi: ['#9aa3ff', '#2a2a36', 0.9] },
    bounds: [-22, -17, 22, 17], gravity: 9, music: { bpm: 92, root: 57, scale: 'lydian' },
    spawns: [[0, 7.8], [-18.5, 0], [18.5, 0], [-8, 14], [5.5, -15.5], [-12, -8]],
    prims: P,
    links: [{ a: [-5.5, 0, -8], b: [-12, 2.4, -8], k: 'pad' }, { a: [6.5, 0, 7], b: [13, 2.4, 7], k: 'pad' }],
  });
})();

// 11 --------------------------------------------------------------- KITCHEN
(() => {
  const P = [
    B(0, 0, 34, 22, 1.2, { y: -1.2, c: '#efe9e1', tex: 'noise', ts: 3 }),
    DB(0, -1.2, 0, 34.2, 0.3, 22.2, { c: '#7a5233', y: -1.5 }),
    DB(0, -14, 1.5, 36, 12.4, 1, { c: '#7a5233', noShadow: true }),
    B(0, -11.5, 36, 1, 8, { c: '#cfe8e6', tex: 'tiles', ts: 1.5 }),
    B(-17.5, 0, 1, 22, 8, { c: '#cfe8e6', tex: 'tiles', ts: 1.5 }),
    DB(-6, 5.5, -11.7, 16, 2.5, 0.2, { c: '#ffffff', y: 5.5 }),
    // toaster
    B(-10.5, -6.5, 6, 4, 3.4, { c: '#d7dde3', kids: [DB(0, 3.4, -0.9, 3.8, 0.02, 0.7, { c: '#222' }), DB(0, 3.4, 0.9, 3.8, 0.02, 0.7, { c: '#222' }), DB(3.05, 1.6, 0, 0.3, 0.3, 1.0, { c: '#333' }), DB(-3.05, 2.5, 0, 0.15, 0.5, 0.25, { c: '#333' })] }),
    B(-10.5, -7.4, 3.6, 0.7, 0.12, { y: 3.3, c: '#d9a35b', pad: [9, 12.5, 7], anim: { move: [0, 0.7, 0], wave: 'pop', per: 5.5 }, kids: [DB(0, -0.85, 0, 3.2, 1.0, 0.5, { c: '#c98b3f' })] }),
    B(-10.5, -5.6, 3.6, 0.7, 0.12, { y: 3.3, c: '#d9a35b', pad: [9, 12.5, 9], anim: { move: [0, 0.7, 0], wave: 'pop', per: 5.5 }, kids: [DB(0, -0.85, 0, 3.2, 1.0, 0.5, { c: '#c98b3f' })] }),
    ramp(-1.0, -5.6, -8.4, -5.6, 1.8, 0, 3.4, { c: '#ff6a3d', tex: 'stripes', ts: 1 }),
    // cereal box
    B(-1.0, -9.0, 4.2, 1.6, 6, { c: '#ffd23f', kids: [DB(0, 3.8, 0.81, 3.4, 1.4, 0.02, { c: '#ff4d6d' }), DB(0, 1.6, 0.81, 2.6, 1.2, 0.02, { c: '#2f7fe0' })] }),
    // mug
    C(6.5, -6.5, 1.6, 2.3, { c: '#2f7fe0', kids: [T(1.7, 1.2, 0, 0.6, 0.18, { c: '#2f7fe0', rx: 0 }), DC(0, 2.28, 0, 1.4, 0.03, { c: '#5b3a1e' })] }),
    // cutting board + carrots
    B(3.5, 2.0, 8, 5, 0.35, { c: '#d9a35b', tex: 'planks', ts: 1.6 }),
    C(2.0, 1.2, 0.6, 0.45, { y: 0.35, c: '#ff8a1a' }), C(3.4, 3.0, 0.6, 0.45, { y: 0.35, c: '#ff8a1a' }), C(5.6, 1.4, 0.6, 0.45, { y: 0.35, c: '#ff8a1a' }),
    DB(6.6, 0.35, 3.4, 3.2, 0.12, 0.5, { c: '#c0c6cc', ry: 0.3 }), DB(4.6, 0.35, 3.9, 1.2, 0.2, 0.55, { c: '#222', ry: 0.3 }),
    // butter slick
    B(-6.5, 4.5, 6.5, 4, 0.05, { c: '#ffe680', surf: 'ice', noCast: true, kids: [DB(-1.5, 0.05, -0.5, 1.6, 0.8, 1.2, { c: '#fff0a0' })] }),
    // plate stack (steps)
    C(12.5, -5, 2.7, 0.4, { c: '#ffffff' }), C(12.5, -5, 2.05, 0.8, { c: '#f4f4f4' }), C(12.5, -5, 1.4, 1.2, { c: '#ffffff', kids: [S(0, 1.5, 0, 0.45, { c: '#ff3b5c' }), K(0, 1.85, 0, 0.25, 0.3, { c: '#3fbf5f' })] }),
    // sponge trampoline
    B(12.5, 4.2, 3.2, 2.2, 0.42, { c: '#3fbf5f', bounce: 12, kids: [DB(0, 0, 0, 3.24, 0.22, 2.24, { c: '#ffd23f' })] }),
    // salt & pepper
    C(0.5, -4.0, 0.75, 2.4, { c: '#ffffff', kids: [S(0, 2.4, 0, 0.75, { c: '#ccc', sy: 0.5 })] }), C(2.6, -4.3, 0.75, 2.4, { c: '#333', kids: [S(0, 2.4, 0, 0.75, { c: '#888', sy: 0.5 })] }),
    // rolling pin
    B(-3, 8.0, 1.2, 5.6, 1.2, { c: '#d9a35b', knock: 9, anim: { move: [11, 0, 0], per: 7, wave: 'smooth' }, kids: [DB(0, 0.5, 3.1, 0.3, 0.3, 0.8, { c: '#a8763d' }), DB(0, 0.5, -3.1, 0.3, 0.3, 0.8, { c: '#a8763d' })] }),
    // fruit bowl
    C(-13.5, 6.5, 1.8, 0.9, { c: '#ff8fc7', kids: [S(-0.6, 1.1, 0, 0.55, { c: '#ff4d4d' }), S(0.5, 1.15, 0.3, 0.55, { c: '#ffd23f' }), S(0, 1.2, -0.5, 0.5, { c: '#3fbf5f' })] }),
    ...[[-12, 0], [-4, 0], [4, 0], [12, 0]].map(([x]) => DB(x, -1.0, 11.35, 7.6, 0.6, 0.12, { c: '#5b3a1e' })),
  ];
  MAPS.push({
    id: 'kitchen', name: 'Countertop Chaos', size: 'M', icon: '🍞',
    blurb: 'You are tiny, the kitchen is huge, and the toaster is armed.',
    sig: 'Toaster launches you across the counter, butter slick and a rolling pin',
    sky: ['#ffe9c7', '#fff6e6', '#ffffff'], fog: ['#fff3df', 40, 110],
    light: { sun: [18, 24, 12], sunC: '#fff0d6', sunI: 2.3, hemi: ['#fff6e6', '#b9a28a', 1.3] },
    bounds: [-17, -11, 17, 11], killY: -6, music: { bpm: 112, root: 65, scale: 'major' },
    spawns: [[2, -1.0], [-14.5, 9.3], [15, -9], [-14.5, -2], [15, 8.5], [-8, 9.5]],
    prims: P,
    links: [{ a: [-10.5, 3.4, -6.5], b: [-2, 0, 1.5], k: 'pad' }, { a: [12.5, 0.42, 4.2], b: [12.5, 0, 7.5], k: 'bounce' }],
  });
})();

// 12 --------------------------------------------------------------- WINDY CLIFFS
(() => {
  const rk = { c: '#c96f3b', flat: true, tex: 'noise', ts: 3 };
  const cactus = (x, z) => C(x, z, 0.32, 2.1, { c: '#4f9a4a', kids: [DC(0.45, 0.9, 0, 0.2, 0.7, { c: '#4f9a4a' }), DC(-0.45, 1.2, 0, 0.2, 0.6, { c: '#4f9a4a' }), DB(0.3, 0.9, 0, 0.4, 0.15, 0.15, { c: '#4f9a4a' }), DB(-0.3, 1.2, 0, 0.4, 0.15, 0.15, { c: '#4f9a4a' })] });
  const P = [
    B(-11, 0, 13, 26, 8, Object.assign({ y: -8 }, rk)), B(11, 0, 13, 26, 8, Object.assign({ y: -8 }, rk)),
    DB(0, -30, 0, 70, 1, 60, { c: '#7a3d22', y: -30 }),
    B(0, -14.5, 38, 2, 5, Object.assign({}, rk, { c: '#b35e30' })),
    B(-18, 0, 1.2, 26, 1.3, Object.assign({}, rk, { c: '#b35e30' })), B(18, 0, 1.2, 26, 1.3, Object.assign({}, rk, { c: '#b35e30' })),
    // arch bridge north, rope bridge south, pillar island middle
    B(0, -8, 9.4, 3.6, 1.2, Object.assign({ y: -1.2 }, rk, { c: '#d98048' })),
    DB(0, -4, -8, 9.4, 2.8, 3.6, Object.assign({}, rk, { c: '#b35e30', y: -4 })),
    B(0, 8, 9.4, 2.0, 0.3, { y: -0.3, c: '#a0703f', tex: 'planks', ts: 0.6, kids: [DB(0, 0.3, -1.05, 9.4, 0.06, 0.06, { c: '#6b4a2f', y: 0.9 }), DB(0, 1.0, 1.05, 9.4, 0.06, 0.06, { c: '#6b4a2f' })] }),
    C(0, 0, 2.8, 8, Object.assign({ y: -8, seg: 9 }, rk, { c: '#d98048' })),
    // canyon floor far below
    // arches on mesas (walk under)
    C(-11, -5.5, 0.8, 2.4, rk), C(-11, -0.5, 0.8, 2.4, rk), B(-11, -3, 1.8, 6.6, 1.0, Object.assign({ y: 2.4, occ: true }, rk)),
    C(11, 5.5, 0.8, 2.4, rk), C(11, 0.5, 0.8, 2.4, rk), B(11, 3, 1.8, 6.6, 1.0, Object.assign({ y: 2.4, occ: true }, rk)),
    // boulders and cacti
    rock(-14.5, 5, 1.4, 1.6, '#b35e30'), rock(14.5, -5, 1.4, 1.6, '#b35e30'), rock(-6.5, 10.5, 1.1, 1.2, '#b35e30'), rock(6.5, -10.5, 1.1, 1.2, '#b35e30'), rock(-15, -11, 1.2, 1.5, '#b35e30'), rock(15, 11, 1.2, 1.5, '#b35e30'),
    cactus(-7, -11), cactus(7.5, 11), cactus(-15.5, 1), cactus(15.5, -1), cactus(-6.5, 3.5), cactus(6.5, -3.5),
    // wind sock
    DC(-17, 0, 12, 0.07, 3.2, { c: '#ddd' }), K(-16.2, 3.0, 12, 0.3, 1.4, { c: '#ff6a3d', rz: -PI / 2 }),
    // distant mesas
    ...[[-30, -40, 9], [10, -45, 12], [40, -20, 8], [-45, 5, 10]].map(([x, z, h]) => DC(x, -10, z, 7, h + 10, { c: '#b35e30', noShadow: true, flat: true, seg: 7 })),
  ];
  MAPS.push({
    id: 'gulch', name: 'Gusty Gulch', size: 'M', icon: '🌵',
    blurb: 'Two mesas, one canyon, and gusts that will yeet you off a cliff.',
    sig: 'Wind gusts shove everyone, cliff edges respawn you, dive to the pillar',
    sky: ['#3aa6b9', '#9fd6d0', '#ffd08a'], fog: ['#e8b27a', 45, 130],
    light: { sun: [22, 18, 8], sunC: '#ffd29a', sunI: 2.4, hemi: ['#bfe6ff', '#a04a20', 1.2] },
    bounds: [-18, -14, 18, 13], killY: -8, music: { bpm: 98, root: 52, scale: 'mixolydian' },
    spawns: [[-8, 6], [8, -6], [-14, -10], [14, 10], [-14, 10], [14, -10]],
    prims: P,
    mech: { wind: { every: 8, len: 3.2, str: 3.4, spin: true } },
    links: [
      { a: [-5.6, 0, 0], b: [-1.0, 0, 0], k: 'dive', two: true }, { a: [5.6, 0, 0], b: [1.0, 0, 0], k: 'dive', two: true },
    ],
  });
})();

// 13 --------------------------------------------------------------- BUMPER CARS
(() => {
  const car = (col, anim) => C(0, 0, 1.1, 1.0, { y: 0.0, c: '#222', knock: 9.5, anim, kids: [DC(0, 0.25, 0, 1.0, 0.55, { c: col }), DB(0, 0.8, -0.35, 0.9, 0.5, 0.5, { c: col }), T(0, 0.3, 0, 1.1, 0.14, { c: '#333', rx: PI / 2 }), DC(0, 0.8, 0.5, 0.05, 3.6, { c: '#aaa' }), S(0, 4.4, 0.5, 0.12, { c: '#ffe600', basic: true })] });
  const P = [
    floor(30, 26, '#34345a', { tex: 'checker', ts: 3 }),
    ...walls(26, 22, 1.3, '#ff3b5c', { t: 0.8, hs: 1.0, all: { bwall: 9, tex: 'stripes', ts: 1.2 } }),
    B(0, 0, 2.6, 2.6, 2.4, { c: '#ffffff', tex: 'stripes', ts: 1, kids: [K(0, 2.4, 0, 2.2, 1.4, { c: '#ff3b5c', seg: 8 }), DB(0, 1.1, 1.31, 1.4, 0.8, 0.04, { c: '#ffe600' })] }),
    car('#00c2ff', { orbit: [8.2, 6.2], per: 9, face: 1 }), car('#ffe600', { orbit: [8.2, 6.2], per: 9, ph: 0.5, face: 1 }),
    car('#7cff4f', { orbit: [4.2, 3.6], per: -7.5, face: 1 }), car('#ff4fa3', { orbit: [4.2, 3.6], per: -7.5, ph: 0.5, face: 1 }),
    ...[[-6.8, -6.6], [6.8, 6.6], [6.8, -6.6], [-6.8, 6.6]].map(([x, z]) => C(x, z, 0.6, 1.0, { c: '#ffe600', bump: 9, em: '#ffe600', emi: 0.4, pulse: 5 })),
    C(-11, -9, 0.8, 1.6, { c: '#ff3b5c', kids: [S(0, 1.9, 0, 0.7, { c: '#fff7c2', t: 'ico', det: 1, flat: true })] }), C(11, 9, 0.8, 1.6, { c: '#00c2ff', kids: [S(0, 1.9, 0, 0.7, { c: '#fff7c2', t: 'ico', det: 1, flat: true })] }),
    ...[[-14, -12], [14, -12], [-14, 12], [14, 12]].map(([x, z]) => DC(x, 0, z, 0.15, 6, { c: '#555' })),
    ...Array.from({ length: 14 }, (_, i) => S(-13 + i * 2, 5.8 + Math.sin(i) * 0.3, -12, 0.2, { c: ['#ffe600', '#ff3b5c', '#00c2ff'][i % 3], basic: true })),
    DB(0, 4.0, -12.1, 10, 2, 0.3, { c: '#ff3b5c', em: '#ff3b5c', emi: 0.5 }),
  ];
  MAPS.push({
    id: 'bumper', name: 'Bumper Bash', size: 'S', icon: '🎪',
    blurb: 'Driverless bumper cars and bouncy walls. Insurance does not cover this.',
    sig: 'Orbiting bumper cars smack you, walls bounce you back in',
    sky: ['#0d0a26', '#2a1650', '#5a2a6e'], fog: ['#2a1650', 30, 80],
    light: { sun: [-8, 24, 10], sunC: '#ffe6c8', sunI: 1.9, hemi: ['#ffb3d9', '#2a2050', 1.3] },
    bounds: [-13, -11, 13, 11], music: { bpm: 138, root: 60, scale: 'major' },
    spawns: [[0, 9], [-11, 0.5], [11, -0.5], [0, -9], [-9.5, -8.5], [9.5, 8.5]],
    prims: P,
  });
})();

// 14 --------------------------------------------------------------- PINBALL
(() => {
  const chrome = '#cfd6e0';
  const P = [
    B(-6.5, 0, 9, 32, 1, { y: -1, c: '#16204a', tex: 'dots', ts: 1.5 }), B(6.5, 0, 9, 32, 1, { y: -1, c: '#16204a', tex: 'dots', ts: 1.5 }),
    B(0, -3, 4, 26, 1, { y: -1, c: '#16204a', tex: 'dots', ts: 1.5 }),
    DB(0, -8, 0, 26, 1, 36, { c: '#05081a', y: -8 }),
    ...walls(22, 30, 2.0, chrome, { t: 0.6, hs: 1.0, all: { bwall: 8 } }),
    // upper deck loop
    B(0, -13.4, 21, 3.2, 1.6, { c: '#2a3a8a', tex: 'stripes', ts: 1 }),
    ramp(9.0, 5, 9.0, -12.7, 3.0, 0, 1.6, { c: '#ff3bd4', em: '#ff3bd4', emi: 0.25, tex: 'stripes', ts: 1.2 }),
    ramp(-9.0, 5, -9.0, -12.7, 3.0, 0, 1.6, { c: '#00e5ff', em: '#00e5ff', emi: 0.25, tex: 'stripes', ts: 1.2 }),
    // pop bumpers
    ...[[0, -8.6], [-3.2, -5.6], [3.2, -5.6]].map(([x, z], i) => C(x, z, 0.95, 1.1, { c: ['#ff3bd4', '#00e5ff', '#ffe600'][i], bump: 13, bumpFlop: 0.5, em: ['#ff3bd4', '#00e5ff', '#ffe600'][i], emi: 0.5, pulse: 6, kids: [DC(0, 1.1, 0, 1.15, 0.15, { c: '#fff' })] })),
    // slingshots
    B(-4.2, 7.6, 3.4, 0.6, 1.0, { ry: 0.9, c: '#ffe600', bump: 11, em: '#ffe600', emi: 0.3 }), B(4.2, 7.6, 3.4, 0.6, 1.0, { ry: -0.9, c: '#ffe600', bump: 11, em: '#ffe600', emi: 0.3 }),
    // spinners
    B(-4.2, 2.4, 4.2, 0.5, 0.8, { c: '#ff3bd4', knock: 8.5, anim: { spin: 1.7 } }), C(-4.2, 2.4, 0.3, 1.2, { c: chrome }),
    B(4.2, 2.4, 4.2, 0.5, 0.8, { c: '#00e5ff', knock: 8.5, anim: { spin: -1.7 } }), C(4.2, 2.4, 0.3, 1.2, { c: chrome }),
    // drain guards
    B(-3.4, 12.6, 3.2, 0.5, 0.9, { ry: -0.35, c: chrome }), B(3.4, 12.6, 3.2, 0.5, 0.9, { ry: 0.35, c: chrome }),
    // lane posts
    ...[-6.5, -3, 3, 6.5].map(x => C(x, -2, 0.3, 1.0, { c: chrome })),
    // rogue pinball
    C(0, 11, 0.95, 1.9, { c: chrome, knock: 10, knockAny: true, hidden: true, anim: { move: [6.5, 0, 0], per: 6, wave: 'sin' } }),
    S(0, 0.95, 11, 0.95, { c: '#e9eef5', anim: { move: [6.5, 0, 0], per: 6, wave: 'sin' } }),
    DB(0, 3.0, -15.4, 12, 3.2, 0.3, { c: '#ff3bd4', em: '#ff3bd4', emi: 0.6 }),
  ];
  MAPS.push({
    id: 'pinball', name: 'Full Tilt', size: 'S', icon: '🕹',
    blurb: 'You are the ball now. Bumpers bonk, spinners whack, the drain hungers.',
    sig: 'Pop bumpers fling you, spinning bars, a rogue pinball and a hungry drain',
    sky: ['#03030f', '#0e1240', '#1e2a7a'], fog: ['#0e1240', 30, 80],
    light: { sun: [6, 24, 12], sunC: '#e0e8ff', sunI: 1.9, hemi: ['#a0b0ff', '#20103a', 1.3] },
    bounds: [-11, -15, 11, 15], killY: -6, music: { bpm: 140, root: 62, scale: 'minor' },
    spawns: [[0, 5.4], [-6.9, -3.6], [6.9, -3.6], [0, -13.4], [-6.8, 9.0], [6.8, 9.0]],
    prims: P,
  });
})();

export const MAP_BY_ID = Object.fromEntries(MAPS.map(m => [m.id, m]));
