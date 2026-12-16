// Five hand-laid maps built from boxes, cylinders and balls. Everything is seeded so every client builds the exact same
// world (swatch ids are sent over the network as numbers).
import { Builder } from './world.js';
import { rng } from './textures.js';

// shared gouache palette
const C = {
  ink: '#2b2622', cream: '#f3ead6', paper: '#fbf6e9', terra: '#c8643b', brick: '#9b4b37', mustard: '#e0a93b', teal: '#2f7f7a',
  sage: '#9bb08a', navy: '#2d3a5c', plum: '#6e4a7e', rose: '#e0897e', sky: '#9cc7d6', forest: '#3d6b4a', tan: '#c9a77c',
  char: '#4a4744', olive: '#7d8a4a', red: '#c4453a', blue: '#3c6aa6', yellow: '#efc94c', green: '#5f9e5a', orange: '#e07b39', pink: '#e8a0b4', lilac: '#a796c8',
};

// ------------------------------------------------------------------ prefabs
function walls(b, x0, z0, x1, z1, h, sw, t = 0.4) {
  // sw: {n, s, e, w} swatches for the inner faces (n = z1 side)
  b.box(x0 - t, 0, z1, x1 + t, h, z1 + t, sw.n);
  b.box(x0 - t, 0, z0 - t, x1 + t, h, z0, sw.s);
  b.box(x1, 0, z0, x1 + t, h, z1, sw.e);
  b.box(x0 - t, 0, z0, x0, h, z1, sw.w);
}
// along: 'x' or 'z'; double sided shelf unit filled with boxed items
function shelf(b, R, cx, cz, len, along, h, frame, items, o = {}) {
  const d = o.depth || 0.8, rows = o.rows || 4, sh = h / rows;
  const W = along === 'x' ? len : d, D = along === 'x' ? d : len;
  // sides and back panel
  if (along === 'x') { b.bx(cx - len / 2 + 0.03, cz, 0.06, d, 0, h, frame); b.bx(cx + len / 2 - 0.03, cz, 0.06, d, 0, h, frame); b.bx(cx, cz, len, 0.05, 0, h, frame); }
  else { b.bx(cx, cz - len / 2 + 0.03, d, 0.06, 0, h, frame); b.bx(cx, cz + len / 2 - 0.03, d, 0.06, 0, h, frame); b.bx(cx, cz, 0.05, len, 0, h, frame); }
  for (let r = 0; r <= rows; r++) b.bx(cx, cz, W, D, r === 0 ? 0 : r * sh - 0.04, r === 0 ? 0.12 : 0.04, frame, { col: r === 0 || r === rows });
  // collision for the whole unit
  b.bx(cx, cz, W, D, 0, h, 'primer', { ray: false }).hidden = true;
  if (!items) return;
  for (let r = 0; r < rows; r++) {
    const y = r === 0 ? 0.12 : r * sh;
    for (const side of [-1, 1]) {
      if (o.oneSided && side < 0) continue;
      let p = -len / 2 + 0.1;
      while (p < len / 2 - 0.25) {
        const w = 0.22 + R() * 0.35, ih = sh * (0.45 + R() * 0.4), id = 0.3 + R() * 0.06, sw = items[Math.floor(R() * items.length)];
        if (p + w > len / 2 - 0.08) break;
        const off = side * (0.05 + id / 2);
        if (along === 'x') b.box(cx + p, y, cz + off - id / 2, cx + p + w, y + ih, cz + off + id / 2, sw, { col: false });
        else b.box(cx + off - id / 2, y, cz + p, cx + off + id / 2, y + ih, cz + p + w, sw, { col: false });
        p += w + 0.03 + R() * 0.05;
      }
    }
  }
}
function books(b, R, x0, y, z, len, along, depth, sws, hmin = 0.2, hmax = 0.3) {
  let p = 0;
  while (p < len - 0.06) {
    const w = 0.04 + R() * 0.05, h = hmin + R() * (hmax - hmin), sw = sws[Math.floor(R() * sws.length)];
    if (R() < 0.08) { p += 0.08; continue; }
    if (along === 'x') b.box(x0 + p, y, z - depth / 2, x0 + p + w, y + h, z + depth / 2, sw, { col: false });
    else b.box(z - depth / 2, y, x0 + p, z + depth / 2, y + h, x0 + p + w, sw, { col: false });
    p += w + 0.005;
  }
}
function crate(b, x, z, s, sw, y = 0) { return b.bx(x, z, s, s, y, s, sw); }
function tree(b, R, x, z, h, trunk, leaves, r = 2.2) {
  b.cyl(x, z, 0.28, 0, h * 0.55, trunk);
  b.ball(x, h * 0.62, z, r, leaves, { col: false });
  b.ball(x + r * 0.5, h * 0.5, z + r * 0.2, r * 0.7, leaves, { col: false });
  b.ball(x - r * 0.4, h * 0.55, z - r * 0.4, r * 0.72, leaves, { col: false });
  b.ball(x, h * 0.85, z, r * 0.7, leaves, { col: false });
}
function bench(b, x, z, len, along, seat, leg) {
  const W = along === 'x' ? len : 0.5, D = along === 'x' ? 0.5 : len;
  b.bx(x, z, W, D, 0.42, 0.08, seat);
  for (const s of [-1, 1]) { if (along === 'x') b.bx(x + s * (len / 2 - 0.15), z, 0.08, 0.45, 0, 0.42, leg); else b.bx(x, z + s * (len / 2 - 0.15), 0.45, 0.08, 0, 0.42, leg); }
  if (along === 'x') b.bx(x, z - 0.22, len, 0.06, 0.5, 0.45, seat); else b.bx(x - 0.22, z, 0.06, len, 0.5, 0.45, seat);
}
function pot(b, x, z, r, h, potSw, plant, ph = 0.8) {
  b.cyl(x, z, r, 0, h, potSw);
  b.ball(x, h + ph * 0.45, z, r * 1.5, plant, { col: false, ray: true });
}
function desk(b, x, z, top, leg, o = {}) {
  const w = o.w || 1.2, d = o.d || 0.65, h = o.h || 0.74;
  b.bx(x, z, w, d, h - 0.05, 0.05, top);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.bx(x + sx * (w / 2 - 0.05), z + sz * (d / 2 - 0.05), 0.05, 0.05, 0, h - 0.05, leg);
  if (o.drawer) b.bx(x + w / 2 - 0.25, z, 0.42, d - 0.06, h - 0.35, 0.3, o.drawer);
}
function chair(b, x, z, faceZ, seat, leg) {
  b.bx(x, z, 0.44, 0.42, 0.42, 0.05, seat);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.bx(x + sx * 0.19, z + sz * 0.18, 0.035, 0.035, 0, 0.42, leg);
  b.bx(x, z - faceZ * 0.2, 0.44, 0.04, 0.47, 0.4, seat);
}
// wall frame + picture: wall face at coordinate `at` along axis; facing = direction the picture looks
function pic(b, facing, at, u0, u1, y0, y1, def, frame = 'frameDark', depth = 0.06) {
  const f = frame; const m = 0.07;
  if (facing === 'pz') { b.box(u0 - m, y0 - m, at, u1 + m, y1 + m, at + depth * 0.6, f); return b.picture(u0, y0, at, u1, y1, at + depth, 'pz', def, f, { col: false }); }
  if (facing === 'nz') { b.box(u0 - m, y0 - m, at - depth * 0.6, u1 + m, y1 + m, at, f); return b.picture(u0, y0, at - depth, u1, y1, at, 'nz', def, f, { col: false }); }
  if (facing === 'px') { b.box(at, y0 - m, u0 - m, at + depth * 0.6, y1 + m, u1 + m, f); return b.picture(at, y0, u0, at + depth, y1, u1, 'px', def, f, { col: false }); }
  b.box(at - depth * 0.6, y0 - m, u0 - m, at, y1 + m, u1 + m, f); return b.picture(at - depth, y0, u0, at, y1, u1, 'nx', def, f, { col: false });
}
// plain flush wall panel (mural / poster without a frame)
function mural(b, facing, at, u0, u1, y0, y1, def, edge) {
  const d = 0.03;
  if (facing === 'pz') return b.picture(u0, y0, at, u1, y1, at + d, 'pz', def, edge, { col: false });
  if (facing === 'nz') return b.picture(u0, y0, at - d, u1, y1, at, 'nz', def, edge, { col: false });
  if (facing === 'px') return b.picture(at, y0, u0, at + d, y1, u1, 'px', def, edge, { col: false });
  return b.picture(at - d, y0, u0, at, y1, u1, 'nx', def, edge, { col: false });
}
function ceiling(b, x0, z0, x1, z1, y, sw, lights) {
  b.box(x0 - 1, y, z0 - 1, x1 + 1, y + 0.3, z1 + 1, sw, { col: false, ray: false });
  if (lights) for (const [x, z, w, d] of lights) b.bx(x, z, w, d, y - 0.06, 0.06, 'lightPanel', { col: false, ray: false });
}

// ------------------------------------------------------------------ 1. Spraycan Alley
function alley() {
  const b = new Builder('alley'), R = rng(101);
  b.env = { outdoor: true, skyTop: '#8fb8cc', skyBot: '#f2d6ac', fog: '#e8d2b0', fogNear: 30, fogFar: 95, sun: [-0.5, 0.75, 0.35], sunCol: '#ffe2b8', sunI: 2.1, hemiTop: '#dfe9f0', hemiBot: '#8a6f5a', hemiI: 1.35, amb: 0.15 };
  b.defs({
    asphalt: { p: 'speckle', c: '#5d5a58', n: 2600, tile: [3, 3], name: 'Asphalt' },
    pavement: { p: 'tiles', c: '#b9b2a6', c2: '#b4ad9f', n: 4, g: 3, grout: '#8f897e', tile: [2.4, 2.4], name: 'Sidewalk' },
    curb: { p: 'concrete', c: '#a8a296', tile: [2, 2], name: 'Curb' },
    brickRed: { p: 'brick', c: C.brick, c2: '#cdbfa8', tile: [1.6, 1.6], name: 'Red brick' },
    brickCream: { p: 'brick', c: '#e3d6bd', c2: '#b9ac95', var: 0.05, tile: [1.6, 1.6], name: 'Cream brick' },
    brickTeal: { p: 'brick', c: '#3f8079', c2: '#2c5c57', var: 0.05, tile: [1.6, 1.6], name: 'Teal brick' },
    brickDark: { p: 'brick', c: '#6b3a30', c2: '#9a8a78', tile: [1.6, 1.6], name: 'Old brick' },
    concrete: { p: 'concrete', c: '#a6a39b', tile: [3, 3], name: 'Concrete' },
    stucco: { p: 'flat', c: '#d8b48a', tile: [3, 3], name: 'Peach stucco' },
    garage: { p: 'corrugated', c: '#8a9aa3', n: 14, tile: [2, 2], name: 'Shutter' },
    metalGreen: { p: 'metal', c: '#3e6b4e', tile: [1.5, 1.5], name: 'Dumpster green' },
    metalBlue: { p: 'metal', c: '#3c5f8a', tile: [1.5, 1.5], name: 'Dumpster blue' },
    metalGrey: { p: 'metal', c: '#7d7f80', rust: true, tile: [1.2, 1.2], name: 'Steel' },
    rail: { p: 'flat', c: '#46494c', tile: [2, 2], name: 'Iron' },
    cornice: { p: 'flat', c: '#d9cfbd', tile: [2, 2], name: 'Stone trim' },
    crate: { p: 'planks', c: '#b98d5a', rows: 4, tile: [0.8, 0.8], name: 'Crate wood' },
    pallet: { p: 'planks', c: '#c4a678', rows: 5, tile: [1.2, 1.2], name: 'Pallet' },
    cardboard: { p: 'cardboard', c: '#c59a62', tile: [0.7, 0.7], name: 'Cardboard' },
    cardboard2: { p: 'cardboard', c: '#b78a55', word: 'THIS SIDE UP', tile: [0.9, 0.9], name: 'Cardboard' },
    cone: { p: 'stripes', list: [['#e07b39', 3], ['#f3ead6', 1]], dir: 'h', tile: [0.5, 0.5], name: 'Cone orange' },
    barrelRed: { p: 'metal', c: '#a8403a', rust: true, tile: [1, 1], name: 'Red barrel' },
    barrelBlue: { p: 'metal', c: '#355a7a', tile: [1, 1], name: 'Blue barrel' },
    bag: { p: 'speckle', c: '#2d2d30', n: 400, tile: [1, 1], name: 'Trash bag' },
    lineY: { p: 'flat', c: '#e7bd4a', tile: [1, 1], name: 'Road paint' },
    lineW: { p: 'flat', c: '#ece6d8', tile: [1, 1], name: 'Road paint' },
    water: { p: 'water', c: '#58656e', tile: [2, 2], name: 'Puddle' },
    doorGreen: { p: 'planks', c: '#2f5d4a', rows: 6, tile: [1, 1], name: 'Green door' },
    doorRed: { p: 'metal', c: '#8c2f2a', tile: [1, 2.2], name: 'Red door' },
    windowDark: { p: 'window', c: '#4a5a66', c2: '#7f8f96', frame: '#d8d0c0', tile: [1.2, 1.6], name: 'Window', glow: '#222', gi: 0.3 },
    windowWarm: { p: 'window', c: '#f2c77d', c2: '#e39a52', frame: '#2f3133', tile: [1.2, 1.6], name: 'Lit window', glow: '#a56a2a', gi: 0.5 },
    mattress: { p: 'stripes', list: [['#f1ece0', 2], ['#5d7fa6', 1], ['#f1ece0', 2], ['#c4453a', 0.4]], tile: [0.6, 0.6], name: 'Mattress' },
    couch: { p: 'motif', c: '#7a5a8c', c2: '#e6b85c', n: 3, tile: [0.9, 0.9], name: 'Floral couch' },
    leaves: { p: 'leaves', c: '#5d8a4e', tile: [1.4, 1.4], name: 'Shrub' },
    planter: { p: 'wood', c: '#7a5236', tile: [1, 1], name: 'Planter' },
    cart: { p: 'stripes', list: [['#e0a93b', 1], ['#f3ead6', 1]], tile: [0.8, 0.8], name: 'Cart awning' },
    cartBody: { p: 'metal', c: '#d6d0c2', tile: [1.4, 1.4], name: 'Cart steel' },
    fence: { p: 'planks', c: '#9c7a55', rows: 1, tile: [0.25, 2], name: 'Fence boards' },
    poles: { p: 'flat', c: '#3c3f42', tile: [1, 1], name: 'Pole' },
    awningRed: { p: 'stripes', list: [['#c4453a', 1], ['#f3ead6', 1]], tile: [1, 1], name: 'Awning' },
    sign1: { p: 'sign', w: 512, h: 128, c: '#2d3a5c', c2: '#f3ead6', word: 'LAUNDRY', tile: [1, 1], name: 'Sign' },
    vanBody: { p: 'stripes', dir: 'h', list: [['#efe6d2', 5], ['#2f7f7a', 1.2], ['#e0a93b', 0.5], ['#efe6d2', 0.3]], tile: [2.1, 2.1], origin: [0, 0.4, 0], name: 'Van paint' },
    vanTop: { p: 'metal', c: '#e6dcc6', tile: [2, 2], name: 'Van roof' },
    tire: { p: 'speckle', c: '#2b2a2a', n: 300, tile: [0.8, 0.8], name: 'Tire' },
    binBlue: { p: 'metal', c: '#3f6f9e', tile: [0.8, 0.8], name: 'Recycling blue' },
    binGreen: { p: 'metal', c: '#4f8a56', tile: [0.8, 0.8], name: 'Recycling green' },
    binYellow: { p: 'metal', c: '#d9a53a', tile: [0.8, 0.8], name: 'Recycling yellow' },
    umbrella: { p: 'stripes', list: [['#2f7f7a', 1], ['#efe6d2', 1]], tile: [0.9, 0.9], name: 'Umbrella' },
    tableTop: { p: 'wood', c: '#c9a171', tile: [1, 1], name: 'Cafe table' },
    chairRed: { p: 'flat', c: '#b5483c', tile: [1, 1], name: 'Cafe chair' },
    vend: { p: 'stripes', list: [['#b9372f', 3], ['#e9dfca', 0.25], ['#b9372f', 3]], tile: [0.9, 0.9], name: 'Soda red' },
  });
  b.bounds = [-11.6, -23.6, 11.6, 23.6];
  b.box(-14, -0.3, -26, 14, 0, 26, { all: 'concrete', top: 'asphalt' }, { col: false });
  // sidewalks
  b.box(-12, 0, -24, -9.6, 0.14, 24, { all: 'curb', top: 'pavement' });
  b.box(9.6, 0, -24, 12, 0.14, 24, { all: 'curb', top: 'pavement' });
  // road paint
  for (let z = -22; z < 22; z += 4) b.box(-0.08, 0, z, 0.08, 0.012, z + 2, 'lineY', { col: false });
  b.box(-9.5, 0, -16, 9.5, 0.012, -15.7, 'lineW', { col: false });
  for (let x = -8; x <= 8; x += 1.6) b.box(x, 0, -15.2, x + 0.8, 0.012, -13.4, 'lineW', { col: false });
  // west facade (x = -12), sections
  const W = -12, E = 12;
  for (const [z0, z1, h] of [[-24, -8, 11], [-8, 1, 11], [1, 12, 9], [12, 24, 12]]) { b.box(W - 1, h, z0, W + 0.35, h + 0.35, z1, 'cornice', { col: false }); b.box(W - 1, 0.14, z0, W + 0.08, 0.6, z1, 'concrete', { col: false }); }
  for (const [z0, z1, h] of [[-24, -15, 10], [-15, -5, 10], [-5, 5, 12], [5, 13, 9], [13, 24, 11]]) { b.box(E - 0.35, h, z0, E + 1, h + 0.35, z1, 'cornice', { col: false }); }
  b.box(-12, 8, -25, 12, 8.35, -23.65, 'cornice', { col: false });
  b.box(W - 1, 0, -24, W, 11, -8, 'brickRed');
  b.box(W - 1, 0, -8, W, 11, 1, 'brickDark');
  b.box(W - 1, 0, 1, W, 9, 12, 'brickTeal');
  b.box(W - 1, 0, 12, W, 12, 24, 'stucco');
  mural(b, 'px', W, -7.6, 0.6, 0.14, 4.4, { p: 'graffiti', w: 1024, h: 512, base: 'brick', bc: '#7a4234', word: 'BLOKS', pal: ['#e2583e', '#efc94c', '#2f7f7a', '#3c5aa6', '#f3ead6', '#7b4ea3'] }, 'brickDark');
  mural(b, 'px', W, 13, 21, 0.14, 3.6, { p: 'graffiti', w: 1024, h: 512, base: 'flat', bc: '#d8b48a', word: 'HUE', pal: ['#c8643b', '#e0a93b', '#2f7f7a', '#2d3a5c', '#fbf6e9', '#6e4a7e'] }, 'stucco');
  // doors & windows west
  b.picture(W, 0.14, -14.5, W + 0.12, 2.4, -13.3, 'px', { p: 'planks', c: '#2f5d4a', rows: 7 }, 'rail');
  b.picture(W, 0.14, 5, W + 0.12, 2.4, 6.2, 'px', { p: 'metal', c: '#8c2f2a' }, 'rail');
  for (const z of [-21, -17, -11, 3, 8.5, 15, 19.5]) for (const y of [4.2, 7.4]) if (y < 8 || z < 12) b.picture(W, y, z, W + 0.1, y + 1.7, z + 1.3, 'px', { p: 'window', c: y > 6 ? '#f2c77d' : '#4a5a66', c2: y > 6 ? '#e39a52' : '#7f8f96', frame: '#d8d0c0', glow: y > 6 ? '#8a5a2a' : '#111', gi: 0.5 }, 'curb', { col: false });
  // fire escape (west, over the teal section)
  for (const y of [3.0, 5.8]) {
    b.box(W, y, 1.5, W + 1.4, y + 0.1, 9, 'metalGrey');
    for (let z = 1.55; z <= 9; z += 0.5) b.box(W + 1.35, y + 0.1, z, W + 1.39, y + 1.0, z + 0.04, 'rail', { col: false });
    b.box(W + 1.3, y + 0.95, 1.5, W + 1.45, y + 1.03, 9, 'rail'); b.box(W + 1.3, y + 0.5, 1.5, W + 1.42, y + 0.55, 9, 'rail', { col: false });
    b.box(W + 1.35, y + 0.1, 1.5, W + 1.4, y + 1.0, 9, 'rail', { ray: false }).hidden = true;
  }
  for (let i = 0; i < 6; i++) b.box(W + 0.2, 3.1 + i * 0.45, 9 - 0.2 - i * 0.5, W + 1.2, 3.18 + i * 0.45, 9 - i * 0.5, 'metalGrey');
  // AC units + pipes
  for (const [z, y] of [[-19, 3.3], [-3, 3.5], [16, 3.2]]) b.box(W, y, z, W + 0.6, y + 0.6, z + 0.9, 'metalGrey');
  b.cyl(W + 0.12, -9.5, 0.08, 0, 10, 'poles'); b.cyl(W + 0.12, 11.5, 0.08, 0, 9, 'poles');
  // east facade (x = 12)
  b.box(E, 0, -24, E + 1, 10, -15, 'brickCream');
  b.box(E, 0, -15, E + 1, 10, -5, 'brickCream');
  b.box(E, 0, -5, E + 1, 12, 5, 'brickRed');
  b.box(E, 0, 5, E + 1, 9, 13, 'concrete');
  b.box(E, 0, 13, E + 1, 11, 24, 'brickCream');
  mural(b, 'nx', E, -14.2, -5.8, 0.14, 4.2, { p: 'graffiti', w: 1024, h: 512, base: 'flat', bc: '#e3d6bd', word: 'SHH', pal: ['#2f7f7a', '#e0897e', '#efc94c', '#2d3a5c', '#fbf6e9', '#c8643b'] }, 'brickCream');
  b.picture(E - 0.12, 0.14, 6, E, 3.8, 12, 'nx', { p: 'corrugated', c: '#8a9aa3', n: 22 }, 'rail');
  b.picture(E - 0.1, 4.3, 6.5, E, 5.1, 11.5, 'nx', { p: 'sign', w: 512, h: 96, c: '#2d3a5c', c2: '#f3ead6', word: 'LAUNDRY' }, 'rail', { col: false });
  b.box(E - 1.4, 3.9, 6, E, 4.05, 12, 'awningRed', { col: false });
  for (const z of [-22, -18.5, -2.5, 1.5, 15.5, 19.5]) for (const y of [4.0, 7.2]) b.picture(E - 0.1, y, z, E, y + 1.7, z + 1.3, 'nx', { p: 'window', c: (z + y) % 3 < 1 ? '#f2c77d' : '#4a5a66', c2: '#7f8f96', frame: '#efe7d6', glow: '#3a2a1a', gi: 0.4 }, 'curb', { col: false });
  b.picture(E - 0.12, 0.14, -1.2, E, 2.4, 0.2, 'nx', { p: 'planks', c: '#6e4a7e', rows: 7 }, 'rail');
  b.picture(E - 0.12, 0.14, 17, E, 2.4, 18.3, 'nx', { p: 'metal', c: '#2f5d4a' }, 'rail');
  // posters wall: wheat-paste collage on the concrete section
  const postCols = [['#e0a93b', '#c4453a', 'GIG'], ['#2d3a5c', '#efc94c', 'LOST'], ['#f3ead6', '#2f7f7a', 'YARD'], ['#c8643b', '#f3ead6', 'NOPE'], ['#6e4a7e', '#e0897e', 'DANCE']];
  // south wall (z=-24): big mural wall
  b.box(-12, 0, -25, 12, 8, -24, 'brickRed');
  mural(b, 'pz', -24, -9, 9, 0.14, 5.2, { p: 'graffiti', w: 1024, h: 384, base: 'brick', bc: '#8e4a3a', word: 'STAY STILL', pal: ['#efc94c', '#e2583e', '#3c6aa6', '#2f7f7a', '#fbf6e9', '#6e4a7e'] }, 'brickRed');
  // north: board fence with posters and a gate
  b.box(-12, 0, 24, 12, 2.6, 24.3, 'fence');
  for (let i = 0; i < 5; i++) { const x = -9 + i * 4; const pc = postCols[i]; b.picture(x, 1.0, 24 - 0.02, x + 1.1, 2.4, 24, 'nz', { p: 'poster', w: 256, h: 340, c: pc[0], c2: pc[1], word: pc[2], sub: 'fri 8pm' }, 'fence', { col: false }); }
  // dumpsters
  const dumpster = (x, z, sw, along) => { const w = along === 'x' ? 2.2 : 1.3, d = along === 'x' ? 1.3 : 2.2; b.bx(x, z, w, d, 0.15, 1.25, sw); b.bx(x, z, w + 0.1, d + 0.1, 1.4, 0.08, 'rail'); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(x + sx * (w / 2 - 0.2), z + sz * (d / 2 - 0.2), 0.08, 0, 0.15, 'rail'); };
  dumpster(-8.8, -19, 'metalGreen', 'z'); dumpster(8.8, -9.5, 'metalBlue', 'z'); dumpster(-8.7, 10, 'metalGreen', 'z');
  // trash bags + boxes around dumpsters
  for (const [x, z] of [[-7.6, -20.3], [-7.4, -17.6], [7.3, -11.2], [7.5, -8], [-7.5, 11.4]]) b.ball(x, 0.35, z, 0.42, 'bag', { col: true });
  for (const [x, z, s, sw, y = 0.14] of [[-9, -15.8, 0.7, 'cardboard'], [-9, -15.8, 0.55, 'cardboard2', 0.84], [9.1, -6.6, 0.8, 'cardboard2'], [-9.3, 13.2, 0.7, 'cardboard'], [-8.7, 14.1, 0.6, 'cardboard2'], [8.9, 21.6, 0.75, 'cardboard']]) crate(b, x, z, s, sw, y);
  // crate stacks + pallets
  for (const [x, z, n] of [[-3.5, -11, 3], [4.5, 2, 2], [-4.5, 16, 3], [8.5, 15, 2]]) {
    for (let i = 0; i < n; i++) crate(b, x + (i % 2) * 1.02, z + (i > 1 ? 1.02 : 0), 1, 'crate');
    crate(b, x + 0.5, z + 0.2, 0.95, 'crate', 1);
  }
  for (const [x, z] of [[-10.6, -4], [10.9, -2.5]]) { b.box(x - 0.08, 0.14, z - 0.6, x + 0.08, 1.4, z + 0.6, 'pallet'); b.box(x + 0.15, 0.14, z - 0.6, x + 0.31, 1.4, z + 0.6, 'pallet'); }
  b.bx(5.5, -18, 1.2, 1.2, 0, 0.15, 'pallet'); b.bx(5.5, -18, 1.2, 1.2, 0.15, 0.15, 'pallet');
  // leaning mattress + dumped couch
  b.box(-11.98, 0.14, -2.2, -11.6, 2.1, -0.6, 'mattress');
  b.bx(10.3, 9.6, 1.0, 2.2, 0.14, 0.45, 'couch'); b.bx(10.75, 9.6, 0.25, 2.2, 0.6, 0.6, 'couch'); for (const s of [-1, 1]) b.bx(10.3, 9.6 + s * 1.0, 1.0, 0.22, 0.6, 0.35, 'couch');
  // barrels + cones
  for (const [x, z, sw] of [[-2, -5, 'barrelRed'], [-1.2, -5.6, 'barrelBlue'], [3, 9, 'barrelRed'], [9, 4, 'barrelBlue'], [-9.2, 20.5, 'barrelRed']]) b.cyl(x, z, 0.38, 0, 1.0, sw);
  for (const [x, z] of [[1.5, -14], [2.6, -14.3], [-6, 6], [6, 19]]) { b.cyl(x, z, 0.18, 0, 0.75, 'cone', { seg: 8 }); b.bx(x, z, 0.5, 0.5, 0, 0.05, 'cone'); }
  // newsstand kiosk in the middle
  b.bx(0, 0, 3, 2.4, 0, 2.4, 'metalGrey');
  b.bx(0, 0, 3.5, 2.9, 2.4, 0.15, 'awningRed');
  for (const [f, at] of [['pz', 1.2], ['nz', -1.2]]) mural(b, f, at, -1.4, 1.4, 0.4, 2.2, { p: 'poster', w: 512, h: 400, c: f === 'pz' ? '#efc94c' : '#2f7f7a', c2: f === 'pz' ? '#c4453a' : '#f3ead6', word: f === 'pz' ? 'NEWS' : 'SNACKS', sub: 'open late' }, 'metalGrey');
  for (const [f, at] of [['px', 1.5], ['nx', -1.5]]) mural(b, f, at, -1.1, 1.1, 0.3, 2.2, { p: 'graffiti', w: 512, h: 512, base: 'flat', bc: '#7d7f80', word: f === 'px' ? 'OOPS' : 'ZAP', pal: ['#e0897e', '#efc94c', '#2f7f7a', '#3c5aa6', '#fbf6e9', '#6e4a7e'] }, 'metalGrey');
  // food cart
  b.bx(-4, -1, 2.0, 1.1, 0.3, 1.0, 'cartBody'); b.bx(-4, -1, 2.3, 1.4, 2.1, 0.1, 'cart');
  for (const s of [-1, 1]) b.cyl(-4 + s * 0.95, -1.5, 0.04, 1.3, 0.8, 'poles'); for (const s of [-1, 1]) b.cyl(-4 + s * 0.7, -0.45, 0.28, 0, 0.56, 'rail', { col: false });
  // planters with shrubs on the sidewalks
  for (const [x, z] of [[-10.8, 6], [10.8, -19], [10.8, 22.5], [-10.8, -22.5]]) { b.bx(x, z, 1.1, 1.1, 0.14, 0.6, 'planter'); b.ball(x, 1.05, z, 0.7, 'leaves', { col: false }); }
  // bollards, manholes, puddles, streetlamp
  for (const z of [-6, -3, 3, 6]) b.cyl(-9.2, z, 0.12, 0.14, 0.95, 'poles');
  for (const [x, z] of [[-3, 5], [3.5, -20]]) b.cyl(x, z, 0.5, 0, 0.02, 'metalGrey', { col: false });
  for (const [x, z, w, d] of [[2, 12, 2.4, 1.4], [-5, -9, 1.6, 2.2], [6, -2, 1.2, 0.9]]) b.bx(x, z, w, d, 0, 0.015, 'water', { col: false });
  for (const z of [-12, 12]) { b.cyl(10.9, z, 0.09, 0.14, 5.2, 'poles'); b.bx(10.3, z, 1.2, 0.3, 5.2, 0.2, 'poles'); }
  // electrical box + bike rack
  b.bx(-11.4, -6.3, 0.6, 1.0, 0.14, 1.5, 'metalGreen');
  for (let i = 0; i < 4; i++) b.box(9.8, 0.14, 0.8 + i * 0.6, 10.6, 0.9, 0.86 + i * 0.6, 'rail', { col: i === 0 || i === 3 });
  // parked paint-shop van: big flat striped sides to press against
  const vx = 5.3, vz0 = -8.6, vz1 = -4.4;
  b.box(vx - 1.05, 0.42, vz0, vx + 1.05, 2.5, vz1, { all: 'vanBody', top: 'vanTop' });
  b.picture(vx + 1.05, 1.1, vz0 + 0.5, vx + 1.08, 1.95, vz1 - 0.6, 'px', { p: 'sign', w: 512, h: 128, c: '#2f7f7a', c2: '#efe6d2', word: 'HUE & CO.' }, 'vanBody', { col: false });
  b.picture(vx - 1.08, 1.1, vz0 + 0.5, vx - 1.05, 1.95, vz1 - 0.6, 'nx', { p: 'sign', w: 512, h: 128, c: '#2f7f7a', c2: '#efe6d2', word: 'PAINTS' }, 'vanBody', { col: false });
  b.box(vx - 1.0, 0.42, vz1, vx + 1.0, 1.95, vz1 + 1.3, { all: 'vanBody', top: 'vanTop' });
  b.picture(vx - 0.9, 1.35, vz1 + 1.3, vx + 0.9, 1.9, vz1 + 1.34, 'pz', { p: 'window', c: '#4a5a66', c2: '#9fb0b8', frame: '#2b2a2a' }, 'rail', { col: false });
  b.box(vx - 1.0, 1.95, vz1, vx + 1.0, 2.5, vz1 + 0.5, { all: 'vanBody', top: 'vanTop' });
  for (const z of [vz0 + 0.8, vz1 + 0.6]) for (const sx of [-1, 1]) b.box(vx + sx * 1.06 - 0.13, 0, z - 0.4, vx + sx * 1.06 + 0.13, 0.75, z + 0.4, 'tire');
  // recycling bins on the east sidewalk
  [['binBlue', -15.2], ['binGreen', -14.4], ['binYellow', -13.6]].forEach(([sw, z]) => { b.bx(10.95, z, 0.7, 0.72, 0.14, 1.05, sw); b.bx(10.95, z, 0.76, 0.78, 1.19, 0.08, 'rail'); });
  // soda machine against the west wall
  b.box(W, 0.14, -12.8, W + 0.75, 2.05, -11.85, { all: 'metalGrey', px: 'vend' });
  b.picture(W + 0.75, 1.15, -12.65, W + 0.78, 1.85, -12.0, 'px', { p: 'sign', w: 256, h: 256, c: '#efe6d2', c2: '#b9372f', word: 'FIZZ' }, 'vend', { col: false });
  // tire stack by the laundry
  for (let i = 0; i < 4; i++) b.cyl(10.6, 14.3, 0.4, 0.14 + i * 0.26, 0.25, 'tire', { seg: 14 });
  for (let i = 0; i < 3; i++) b.cyl(10.7, 15.2, 0.4, 0.14 + i * 0.26, 0.25, 'tire', { seg: 14 });
  // little cafe: two tables, chairs, a striped umbrella
  for (const [tx, tz] of [[-6.8, 19], [-6.6, 21.6]]) {
    b.cyl(tx, tz, 0.07, 0, 0.72, 'poles', { seg: 6 }); b.cyl(tx, tz, 0.48, 0.72, 0.05, 'tableTop', { seg: 16 });
    for (const [dx, dz] of [[0.75, 0], [-0.75, 0]]) { b.bx(tx + dx, tz + dz, 0.42, 0.42, 0, 0.45, 'chairRed'); b.bx(tx + dx * 1.22, tz + dz, 0.07, 0.42, 0.45, 0.5, 'chairRed'); }
  }
  b.cyl(-6.7, 20.3, 0.05, 0, 2.3, 'poles', { seg: 6 }); b.cyl(-6.7, 20.3, 1.5, 2.3, 0.12, 'umbrella', { seg: 16, col: false });
  b.hiderSpawn = [0, 7]; b.seekerSpawn = [0, -21.5, 0];
  b.hero = { cam: [-6.2, 1.45, -9.4], look: [-10.4, 1.15, -3.6], bloks: [[-11.7, -5.2, Math.PI / 2, 2, 1], [-11.7, -2.8, Math.PI / 2, 2, 1], [-10.2, -1.6, 2.0, 0, 0]] };
  return b;
}

// ------------------------------------------------------------------ 2. Toybox Emporium
function toys() {
  const b = new Builder('toys'), R = rng(202);
  b.env = { outdoor: false, fog: '#efe3cf', fogNear: 25, fogFar: 70, sun: [0.3, 1, 0.2], sunCol: '#fff4e0', sunI: 1.25, hemiTop: '#fff6e8', hemiBot: '#b9a58e', hemiI: 1.6, amb: 0.25, bg: '#efe3cf' };
  b.defs({
    checker: { p: 'tiles', c: '#efe5d0', c2: '#3f8079', n: 2, g: 2, grout: '#cbbfa8', tile: [1.2, 1.2], name: 'Checker floor' },
    parquet: { p: 'parquet', c: '#b98852', n: 4, tile: [1.6, 1.6], name: 'Parquet' },
    rainbow: { p: 'stripes', dir: 'h', list: [['#c4453a', 1], ['#e07b39', 1], ['#efc94c', 1], ['#5f9e5a', 1], ['#3c6aa6', 1], ['#6e4a7e', 1]], tile: [2, 3], name: 'Rainbow wall' },
    starsWall: { p: 'stars', c: '#2d3a5c', c2: '#efc94c', n: 4, tile: [1.6, 1.6], name: 'Star wallpaper' },
    dotsWall: { p: 'dots', c: '#f1d8d2', c2: '#e0897e', n: 5, r: 0.18, tile: [1.4, 1.4], name: 'Polka wall' },
    mint: { p: 'flat', c: '#a9d3c0', tile: [3, 3], name: 'Mint paint' },
    ceilingT: { p: 'ceiling', c: '#f3ece0', tile: [1.2, 1.2], name: 'Ceiling' },
    lightPanel: { p: 'light', c: '#fff8e8', glow: '#fff3da', gi: 0.9, tile: [1, 1], name: 'Light' },
    shelfWood: { p: 'wood', c: '#e8dcc4', tile: [1, 1], name: 'Shelf' },
    tbRed: { p: 'toybox', c: '#c4453a', c2: '#efc94c', tile: [0.5, 0.5], name: 'Red toy box' },
    tbBlue: { p: 'toybox', c: '#3c6aa6', c2: '#f3ead6', tile: [0.5, 0.5], name: 'Blue toy box' },
    tbYellow: { p: 'toybox', c: '#efc94c', c2: '#c4453a', tile: [0.5, 0.5], name: 'Yellow toy box' },
    tbGreen: { p: 'toybox', c: '#5f9e5a', c2: '#f3ead6', tile: [0.5, 0.5], name: 'Green toy box' },
    tbPurple: { p: 'toybox', c: '#6e4a7e', c2: '#e0897e', tile: [0.5, 0.5], name: 'Purple toy box' },
    tbPink: { p: 'toybox', c: '#e8a0b4', c2: '#2d3a5c', tile: [0.5, 0.5], name: 'Pink toy box' },
    blockR: { p: 'flat', c: '#c4453a', tile: [2, 2], name: 'Red block' }, blockB: { p: 'flat', c: '#3c6aa6', tile: [2, 2], name: 'Blue block' },
    blockY: { p: 'flat', c: '#efc94c', tile: [2, 2], name: 'Yellow block' }, blockG: { p: 'flat', c: '#5f9e5a', tile: [2, 2], name: 'Green block' },
    pad: { p: 'flat', c: '#3c6aa6', tile: [2, 2], name: 'Soft pad' },
    balls: { p: 'dots', c: '#f3ead6', list: ['#c4453a', '#efc94c', '#3c6aa6', '#5f9e5a', '#e8a0b4'], n: 6, r: 0.36, tile: [0.9, 0.9], name: 'Ball pit' },
    stone: { p: 'stone', c: '#bdb3a2', c2: '#8f8677', rows: 5, tile: [1.5, 1.5], name: 'Castle stone' },
    plushTan: { p: 'plush', c: '#c9a77c', tile: [1, 1], name: 'Plush' }, plushPink: { p: 'plush', c: '#e8a0b4', tile: [1, 1], name: 'Pink plush' },
    plushMint: { p: 'plush', c: '#a9d3c0', tile: [1, 1], name: 'Mint plush' }, plushLilac: { p: 'plush', c: '#a796c8', tile: [1, 1], name: 'Lilac plush' },
    counter: { p: 'wood', c: '#8a5a3a', tile: [1.2, 1.2], name: 'Counter' },
    candy: { p: 'stripes', list: [['#c4453a', 1], ['#f3ead6', 1]], tile: [0.6, 0.6], name: 'Candy stripe' },
    windowShop: { p: 'window', c: '#bfe0ea', c2: '#f6eed8', frame: '#2d3a5c', tile: [2, 2.6], glow: '#9ab', gi: 0.6, name: 'Shop window' },
    frameDark: { p: 'flat', c: '#2d3a5c', tile: [1, 1], name: 'Navy trim' },
    rail: { p: 'flat', c: '#3c3f42', tile: [1, 1], name: 'Rail' },
    eye: { p: 'flat', c: '#2b2622', tile: [1, 1], name: 'Button eye' },
    track: { p: 'wood', c: '#c49a62', tile: [0.5, 0.5], name: 'Train track' },
    puzzle: { p: 'tiles', list: ['#c4453a', '#efc94c', '#3c6aa6', '#5f9e5a', '#e07b39', '#6e4a7e'], n: 4, g: 3, grout: '#e8dcc4', tile: [2, 2], name: 'Foam mat' },
  });
  b.bounds = [-15, -12.5, 15, 12.5];
  b.box(-16, -0.3, -14, 16, 0, 14, { all: 'parquet', top: 'checker' }, { col: false });
  b.box(-15, 0, 3, -6, 0.02, 12.5, { all: 'parquet', top: 'parquet' }, { col: false });
  b.box(5, 0, -12.5, 15, 0.02, -2, { all: 'puzzle', top: 'puzzle' }, { col: false });
  walls(b, -15, -12.5, 15, 12.5, 5, { n: 'rainbow', s: 'mint', e: 'starsWall', w: 'dotsWall' });
  ceiling(b, -15, -12.5, 15, 12.5, 5, 'ceilingT', [[-9, -6, 3, 1], [-9, 6, 3, 1], [0, -6, 3, 1], [0, 6, 3, 1], [9, -6, 3, 1], [9, 6, 3, 1], [0, 0, 3, 1]]);
  // storefront: windows on the south wall
  for (const x of [-12, -7, 7, 12]) b.picture(x - 1.8, 0.5, -12.5, x + 1.8, 3.6, -12.44, 'pz', { p: 'window', c: '#bfe0ea', c2: '#f6eed8', frame: '#2d3a5c', glow: '#889', gi: 0.7 }, 'frameDark', { col: false });
  b.picture(-1.5, 0, -12.5, 1.5, 3, -12.44, 'pz', { p: 'window', c: '#cfe6ef', c2: '#f4efd8', frame: '#c4453a' }, 'frameDark', { col: false });
  b.picture(-6, 3.7, 12.5 - 0.08, 6, 4.8, 12.5, 'nz', { p: 'sign', w: 1024, h: 96, c: '#2d3a5c', c2: '#efc94c', word: 'TOYBOX EMPORIUM' }, 'frameDark', { col: false });
  // aisles
  const items = ['tbRed', 'tbBlue', 'tbYellow', 'tbGreen', 'tbPurple', 'tbPink'];
  for (const z of [-5.5, -1, 3.5]) shelf(b, R, -5, z, 9, 'x', 2.0, 'shelfWood', items, { rows: 4 });
  // wall shelves (east) with plush
  shelf(b, R, 14.5, 7, 9, 'z', 2.4, 'shelfWood', ['plushTan', 'plushPink', 'plushMint', 'plushLilac', 'tbBlue'], { oneSided: true, depth: 0.7, rows: 4 });
  // north wall low shelving with blocks
  shelf(b, R, -9, 12.1, 8, 'x', 1.6, 'shelfWood', ['tbYellow', 'tbRed', 'tbGreen'], { oneSided: true, depth: 0.6, rows: 3 });
  // ball pit (south-east)
  b.box(6.5, 0, -10.5, 11.5, 0.7, -10.2, 'pad'); b.box(6.5, 0, -6.3, 11.5, 0.7, -6, 'pad'); b.box(6.5, 0, -10.2, 6.8, 0.7, -6.3, 'pad'); b.box(11.2, 0, -10.2, 11.5, 0.7, -6.3, 'pad');
  b.box(6.8, 0, -10.2, 11.2, 0.5, -6.3, { all: 'balls', top: 'balls' }, { col: false });
  b.box(6.8, 0, -10.2, 11.2, 0.36, -6.3, 'balls', { ray: false }).hidden = true; // you sink into the balls but not under them
  const ballSw = ['blockR', 'blockY', 'blockB', 'blockG', 'plushPink'];
  for (let i = 0; i < 90; i++) b.ball(6.95 + R() * 4.1, 0.5 + R() * 0.08, -10.05 + R() * 3.6, 0.13, ballSw[i % 5], { ray: false });
  // giant blocks
  const blocks = [[3.5, 6, 2, 1, 1, 'blockR'], [3.5, 6, 1, 1, 1, 'blockY', 1], [5.6, 6.5, 1, 1, 1, 'blockB'], [5.6, 7.5, 1, 1, 1, 'blockG'], [5.6, 7, 1, 2, 1, 'blockR', 1], [3, 9.5, 1, 1, 1, 'blockB'], [4, 9.5, 1, 1, 1, 'blockY'], [3.5, 9.5, 2, 1, 1, 'blockG', 1]];
  for (const [x, z, w, d, h, sw, y = 0] of blocks) { b.bx(x, z, w, d, y, h, sw); for (let i = 0; i < w * 2; i++) for (let j = 0; j < d * 2; j++) b.cyl(x - w / 2 + 0.25 + i * 0.5, z - d / 2 + 0.25 + j * 0.5, 0.15, y + h, 0.12, sw, { col: false, ray: false, seg: 8 }); }
  // castle playhouse (north-east)
  const cx = 9.5, cz = 8.5;
  b.box(cx - 2, 0, cz - 2, cx + 2, 2.2, cz - 1.7, 'stone'); b.box(cx - 2, 0, cz + 1.7, cx + 2, 2.2, cz + 2, 'stone');
  b.box(cx + 1.7, 0, cz - 1.7, cx + 2, 2.2, cz + 1.7, 'stone'); b.box(cx - 2, 0, cz - 1.7, cx - 1.7, 2.2, cz - 0.6, 'stone'); b.box(cx - 2, 0, cz + 0.6, cx - 1.7, 2.2, cz + 1.7, 'stone');
  b.box(cx - 2, 1.6, cz - 0.6, cx - 1.7, 2.2, cz + 0.6, 'stone');
  for (let i = 0; i < 5; i++) for (const [x0, z0, along] of [[cx - 2, cz - 2, 'x'], [cx - 2, cz + 1.7, 'x']]) b.box(x0 + i * 0.9, 2.2, z0, x0 + i * 0.9 + 0.45, 2.55, z0 + 0.3, 'stone');
  for (const [x, z] of [[cx - 2, cz - 2], [cx + 2, cz - 2], [cx - 2, cz + 2], [cx + 2, cz + 2]]) { b.cyl(x, z, 0.45, 0, 2.9, 'stone'); b.cyl(x, z, 0.5, 2.9, 0.12, 'candy'); }
  // giant teddy (north-west corner)
  const tx = -12.5, tz = 9.5;
  b.ball(tx, 0.9, tz, 0.95, 'plushTan', { col: true }); b.ball(tx, 2.15, tz, 0.62, 'plushTan', { col: true });
  for (const s of [-1, 1]) { b.ball(tx + s * 0.45, 2.7, tz, 0.2, 'plushTan'); b.ball(tx + s * 0.95, 1.1, tz + 0.2, 0.32, 'plushTan'); b.ball(tx + s * 0.5, 0.3, tz + 0.75, 0.33, 'plushTan'); b.ball(tx + s * 0.2, 2.25, tz + 0.55, 0.06, 'eye', { ray: false }); }
  b.ball(tx, 2.05, tz + 0.58, 0.16, 'plushPink', { ray: false });
  // plush cube stacks
  for (const [x, z, sw, y = 0] of [[-13.6, 0, 'plushPink'], [-13.6, 1.2, 'plushMint'], [-12.4, 0, 'plushLilac'], [-13.6, 0.6, 'plushTan', 1.1]]) b.bx(x, z, 1.1, 1.1, y, 1.1, sw);
  // playmat + train track loop on the parquet
  b.floorPic(-12, 4, -7, 8, 0.03, { p: 'playmat', w: 512, h: 400 }, 'pad');
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; b.bx(-9.5 + Math.cos(a) * 2.8, 6 + Math.sin(a) * 2.2, 0.5, 0.5, 0.03, 0.04, 'track', { col: false }); }
  // checkout counter (south-west)
  b.box(-14, 0, -9, -10, 1.05, -8.2, 'counter'); b.box(-10.8, 0, -11.8, -10, 1.05, -9, 'counter');
  b.bx(-12.5, -8.6, 0.6, 0.45, 1.05, 0.35, 'rail'); b.bx(-11.5, -8.6, 0.5, 0.4, 1.05, 0.5, 'tbYellow');
  // candy-cane pillars
  for (const [x, z] of [[-3.4, -8.8], [-1, 8], [6, 0]]) b.cyl(x, z, 0.4, 0, 5, 'candy');
  // stacked boxes near shelves
  for (const [x, z, sw, y] of [[1.2, -8.5, 'tbBlue', 0], [1.2, -8.5, 'tbRed', 0.6], [2, -8.4, 'tbGreen', 0], [-11, -3.3, 'tbPurple', 0], [-11, -3.3, 'tbYellow', 0.6], [-11.7, -3.2, 'tbPink', 0]]) b.bx(x, z, 0.7, 0.7, y, 0.6, sw);
  b.hiderSpawn = [0, 1.2]; b.seekerSpawn = [0, -11, 0];
  return b;
}

// ------------------------------------------------------------------ 3. Room 204 (classroom + hallway)
function school() {
  const b = new Builder('school'), R = rng(303);
  b.env = { outdoor: false, fog: '#e9e3d2', fogNear: 25, fogFar: 70, sun: [-0.7, 0.8, 0.2], sunCol: '#fff1d8', sunI: 1.35, hemiTop: '#fff8ea', hemiBot: '#a8977e', hemiI: 1.55, amb: 0.25, bg: '#e9e3d2' };
  b.defs({
    floorWood: { p: 'planks', c: '#c49a62', rows: 8, tile: [2, 2], name: 'Wood floor' },
    lino: { p: 'tiles', c: '#e9e2d0', c2: '#6c8fa3', n: 2, g: 1, grout: '#bcb4a2', tile: [1, 1], name: 'Linoleum' },
    wallUpper: { p: 'flat', c: '#efe0b6', tile: [3, 3], name: 'Butter wall' },
    wainscot: { p: 'planks', c: '#8fa883', rows: 1, tile: [0.3, 1.1], name: 'Sage panel' },
    hallWall: { p: 'flat', c: '#d6dfe0', tile: [3, 3], name: 'Hall wall' },
    hallLower: { p: 'tiles', c: '#2f7f7a', c2: '#2f7f7a', n: 4, g: 2, grout: '#246660', tile: [1, 1], name: 'Hall tile' },
    ceilingT: { p: 'ceiling', c: '#f2ede2', tile: [1.2, 1.2], name: 'Ceiling' },
    lightPanel: { p: 'light', c: '#fff8e8', glow: '#fff3da', gi: 0.9, tile: [1, 1], name: 'Light' },
    deskTop: { p: 'wood', c: '#d8b98a', tile: [1, 1], name: 'Desk top' },
    metal: { p: 'flat', c: '#5c6066', tile: [1, 1], name: 'Metal' },
    seatO: { p: 'flat', c: '#e07b39', tile: [1, 1], name: 'Orange seat' }, seatT: { p: 'flat', c: '#2f7f7a', tile: [1, 1], name: 'Teal seat' },
    seatY: { p: 'flat', c: '#efc94c', tile: [1, 1], name: 'Yellow seat' }, seatR: { p: 'flat', c: '#c4453a', tile: [1, 1], name: 'Red seat' },
    teacher: { p: 'wood', c: '#7a5236', tile: [1.2, 1.2], name: 'Teacher desk' },
    lockerB: { p: 'lockers', c: '#3c6aa6', n: 2, tile: [0.9, 1.9], name: 'Blue lockers' },
    lockerR: { p: 'lockers', c: '#b5453a', n: 2, tile: [0.9, 1.9], name: 'Red lockers' },
    radiator: { p: 'corrugated', c: '#d9d3c6', n: 10, tile: [0.8, 0.8], name: 'Radiator' },
    bookR: { p: 'flat', c: '#b5453a', tile: [1, 1], name: 'Red book' }, bookB: { p: 'flat', c: '#3c6aa6', tile: [1, 1], name: 'Blue book' },
    bookG: { p: 'flat', c: '#5f9e5a', tile: [1, 1], name: 'Green book' }, bookY: { p: 'flat', c: '#efc94c', tile: [1, 1], name: 'Yellow book' },
    bookP: { p: 'flat', c: '#6e4a7e', tile: [1, 1], name: 'Purple book' }, bookC: { p: 'flat', c: '#f3ead6', tile: [1, 1], name: 'Cream book' },
    shelfWood: { p: 'wood', c: '#a77b4f', tile: [1, 1], name: 'Bookshelf' },
    cubby: { p: 'wood', c: '#e8dcc4', tile: [1, 1], name: 'Cubby' },
    bagR: { p: 'plush', c: '#c4453a', tile: [1, 1], name: 'Backpack' }, bagB: { p: 'plush', c: '#2d3a5c', tile: [1, 1], name: 'Backpack' }, bagG: { p: 'plush', c: '#5f9e5a', tile: [1, 1], name: 'Backpack' }, bagY: { p: 'plush', c: '#e0a93b', tile: [1, 1], name: 'Backpack' },
    bean1: { p: 'plush', c: '#e0897e', tile: [1, 1], name: 'Bean bag' }, bean2: { p: 'plush', c: '#7a9cc6', tile: [1, 1], name: 'Bean bag' }, bean3: { p: 'plush', c: '#efc94c', tile: [1, 1], name: 'Bean bag' },
    frameDark: { p: 'flat', c: '#5a3d2a', tile: [1, 1], name: 'Frame' },
    trim: { p: 'flat', c: '#f6f0e2', tile: [1, 1], name: 'Trim' },
    glass: { p: 'window', c: '#cfe6ef', c2: '#e9f1ec', frame: '#f6f0e2', glow: '#9ab', gi: 0.5, tile: [1, 1], name: 'Glass' },
    leaves: { p: 'leaves', c: '#5d8a4e', tile: [0.8, 0.8], name: 'Plant' },
    terracotta: { p: 'terracotta', c: '#c06a43', tile: [1, 1], name: 'Pot' },
    binB: { p: 'metal', c: '#3c6aa6', tile: [1, 1], name: 'Recycling' }, binG: { p: 'metal', c: '#5f9e5a', tile: [1, 1], name: 'Compost' }, binY: { p: 'metal', c: '#efc94c', tile: [1, 1], name: 'Paper bin' },
    water: { p: 'water', c: '#6fa8b8', tile: [0.6, 0.6], name: 'Aquarium' },
    door: { p: 'planks', c: '#a77b4f', rows: 1, tile: [1, 2.2], name: 'Door' },
    bench: { p: 'wood', c: '#b98852', tile: [1, 1], name: 'Bench' },
  });
  b.bounds = [-14, -11.6, 14, 11.6];
  b.box(-15, -0.3, -13, 15, 0, 13, { all: 'metal', top: 'floorWood' }, { col: false });
  b.box(6.2, 0, -11.6, 14, 0.015, 11.6, { all: 'lino', top: 'lino' }, { col: false });
  // outer walls: two stacked boxes (wainscot + upper)
  const wall2 = (x0, z0, x1, z1, lower, upper) => { b.box(x0, 0, z0, x1, 1.1, z1, lower); b.box(x0, 1.1, z0, x1, 4.2, z1, upper); };
  wall2(-14.4, 11.6, 6, 12, 'wainscot', 'wallUpper'); wall2(-14.4, -12, 6, -11.6, 'wainscot', 'wallUpper'); wall2(-14.4, -11.6, -14, 11.6, 'wainscot', 'wallUpper');
  b.box(6, 0, 11.6, 14.4, 4.2, 12, { all: 'hallWall' }); b.box(6, 0, -12, 14.4, 4.2, -11.6, 'hallWall'); b.box(14, 0, -11.6, 14.4, 4.2, 11.6, 'hallWall');
  // dividing wall (x = 6) with two doorways
  for (const [z0, z1] of [[-11.6, -3], [0, 6], [8.5, 11.6]]) { b.box(5.8, 0, z0, 6.2, 1.1, z1, { all: 'wainscot', px: 'hallLower' }); b.box(5.8, 1.1, z0, 6.2, 4.2, z1, { all: 'wallUpper', px: 'hallWall' }); }
  b.box(5.8, 2.4, -3, 6.2, 4.2, 0, 'wallUpper', { col: false }); b.box(5.8, 2.4, 6, 6.2, 4.2, 8.5, 'wallUpper', { col: false });
  b.box(6.2, 0, -11.6, 6.21, 1.1, 11.6, 'hallLower', { col: false, ray: false });
  ceiling(b, -14, -11.6, 14, 11.6, 4.2, 'ceilingT', [[-10, -6, 1.2, 2.4], [-4, -6, 1.2, 2.4], [2, -6, 1.2, 2.4], [-10, 3, 1.2, 2.4], [-4, 3, 1.2, 2.4], [2, 3, 1.2, 2.4], [10, -6, 1.2, 1.2], [10, 0, 1.2, 1.2], [10, 6, 1.2, 1.2]]);
  // front: chalkboard + alphabet + clock
  pic(b, 'pz', -11.6, -9, -1, 1.0, 2.5, { p: 'board', w: 1024, h: 256, c: '#2f4a3c', text: ['Blend in. Stand still.', 'HW: p. 204 #1-12', 'Hue = color, not hiding?'] }, 'frameDark', 0.06);
  b.box(-9, 0.95, -11.6, -1, 1.0, -11.45, 'frameDark', { col: false });
  mural(b, 'pz', -11.6, -10.5, 0.5, 3.0, 3.6, { p: 'alphabet', w: 1024, h: 96 }, 'trim');
  pic(b, 'pz', -11.6, 1.5, 4.5, 1.2, 2.6, { p: 'poster', w: 256, h: 340, c: '#3c6aa6', c2: '#efc94c', word: 'READ!', sub: 'it is free' }, 'frameDark');
  // windows on the west wall + radiators + sills with plants
  for (const z of [-8, -3, 2, 7]) { b.picture(-14, 1.2, z - 1.6, -13.94, 3.6, z + 1.6, 'px', { p: 'window', c: '#bfe0ea', c2: '#f4efd8', frame: '#f6f0e2', glow: '#9ab', gi: 0.7 }, 'trim', { col: false }); b.box(-14, 1.1, z - 1.7, -13.7, 1.18, z + 1.7, 'trim', { col: false }); b.box(-14, 0.1, z - 1.2, -13.75, 0.85, z + 1.2, 'radiator'); }
  for (const z of [-8.8, -2.2, 6.4]) pot(b, -13.85, z, 0.12, 0.22, 'terracotta', 'leaves', 0.3);
  // back wall: cork boards, cubbies with backpacks, bookshelf
  pic(b, 'nz', 11.6, -12.5, -7.5, 1.4, 2.8, { p: 'cork', w: 512, h: 160, papers: 9 }, 'frameDark');
  pic(b, 'nz', 11.6, -6.5, -2.5, 1.4, 2.8, { p: 'cork', w: 512, h: 180, papers: 8 }, 'frameDark');
  shelf(b, R, -0.5, 11.3, 4, 'x', 1.4, 'cubby', ['bagR', 'bagB', 'bagG', 'bagY'], { oneSided: true, depth: 0.55, rows: 2 });
  // bookshelf on the east (x=6) wall inside the classroom
  shelf(b, R, 5.5, 3, 5.5, 'z', 2.0, 'shelfWood', null, { oneSided: true, depth: 0.45, rows: 4 });
  for (let r = 0; r < 4; r++) books(b, R, 0.3, r === 0 ? 0.12 : r * 0.5, 5.5, 5.4, 'z', 0.32, ['bookR', 'bookB', 'bookG', 'bookY', 'bookP', 'bookC'], 0.22, 0.36);
  pic(b, 'nx', 5.8, -10.5, -5, 1.6, 3.3, { p: 'worldmap', w: 512, h: 200 }, 'frameDark');
  // student desks 4 x 4
  const seats = ['seatO', 'seatT', 'seatY', 'seatR'];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const x = -10.5 + i * 3.1, z = -7 + j * 3; desk(b, x, z, 'deskTop', 'metal', { w: 1.1, d: 0.6, h: 0.74 }); chair(b, x, z + 0.75, -1, seats[(i + j) % 4], 'metal'); if (R() < 0.6) b.bx(x - 0.2 + R() * 0.3, z, 0.24, 0.32, 0.74, 0.04 + R() * 0.05, ['bookR', 'bookB', 'bookY', 'bookG'][Math.floor(R() * 4)], { col: false }); }
  // teacher desk + globe + aquarium cabinet
  desk(b, -4, -9.6, 'teacher', 'teacher', { w: 2.2, d: 0.9, h: 0.78, drawer: 'teacher' });
  b.box(-5.1, 0, -10.05, -2.9, 0.73, -9.95, 'teacher');
  b.cyl(-3.2, -9.6, 0.06, 0.78, 0.2, 'metal'); b.ball(-3.2, 1.2, -9.6, 0.22, { all: 'bookB' });
  b.box(2.8, 0, 10.6, 4.8, 0.85, 11.4, 'teacher'); b.box(2.9, 0.85, 10.7, 4.7, 1.55, 11.3, { all: 'glass', top: 'metal' }); b.box(3, 0.9, 10.8, 4.6, 1.4, 11.2, 'water', { col: false, ray: false });
  // reading corner: rug + bean bags
  b.floorPic(-13, 5.5, -8.5, 10.5, 0.02, { p: 'rug', w: 512, h: 512, pal: ['#2d3a5c', '#e0a93b', '#c8643b', '#f3ead6'] }, 'frameDark');
  b.ball(-12, 0.38, 9.4, 0.62, 'bean1', { col: true }); b.ball(-10.2, 0.38, 9.8, 0.62, 'bean2', { col: true }); b.ball(-12.6, 0.38, 7, 0.62, 'bean3', { col: true });
  shelf(b, R, -8.3, 11.3, 2.4, 'x', 1.0, 'shelfWood', null, { oneSided: true, depth: 0.45, rows: 2 });
  for (let r = 0; r < 2; r++) books(b, R, -9.45, r === 0 ? 0.12 : 0.5, 11.3, 2.3, 'x', 0.32, ['bookR', 'bookB', 'bookG', 'bookY', 'bookP'], 0.2, 0.32);
  // hallway: lockers on the east wall, trophy case, fountain, bins, benches, banner
  for (let i = 0; i < 10; i++) { const z0 = -11.2 + i * 2.25; b.box(13.4, 0, z0, 14, 1.95, z0 + 2.2, { all: 'metal', nx: i % 3 === 2 ? 'lockerR' : 'lockerB' }); }
  b.box(6.2, 0, 1.5, 6.9, 1.9, 4.5, { all: 'teacher', px: 'glass' });
  for (let i = 0; i < 3; i++) b.ball(6.55, 1.2 + (i % 2) * 0.3, 2 + i * 0.9, 0.14, 'bookY', { ray: false });
  b.box(6.2, 0, 9.4, 6.7, 0.95, 10.3, 'metal');
  for (const [z, sw] of [[-10.8, 'binB'], [-10.1, 'binG'], [-9.4, 'binY']]) b.bx(6.6, z, 0.6, 0.6, 0, 1.0, sw);
  bench(b, 10, -4, 2.2, 'z', 'bench', 'metal'); bench(b, 10, 8, 2.2, 'z', 'bench', 'metal');
  pic(b, 'nz', 11.6, 7.5, 12.5, 1.8, 3.3, { p: 'poster', w: 512, h: 160, c: '#c4453a', c2: '#efc94c', word: 'GO BLOKS', sub: 'spirit week' }, 'frameDark');
  pic(b, 'px', 6.2, -8, -4, 1.4, 2.6, { p: 'cork', w: 400, h: 140, papers: 6 }, 'frameDark');
  // doors at the hall ends
  b.picture(8, 0, 11.52, 10.4, 2.3, 11.6, 'nz', { p: 'planks', c: '#a77b4f', rows: 1 }, 'trim', { col: false });
  b.picture(8, 0, -11.6, 10.4, 2.3, -11.52, 'pz', { p: 'planks', c: '#a77b4f', rows: 1 }, 'trim', { col: false });
  // trash can + coat hooks
  b.cyl(4.6, -10.8, 0.28, 0, 0.7, 'binB');
  for (let i = 0; i < 6; i++) b.bx(-12 + i * 0.7, 11.55, 0.06, 0.12, 1.65, 0.06, 'metal', { col: false });
  b.hiderSpawn = [-4.5, 1]; b.seekerSpawn = [10, -10, 0];
  return b;
}

// ------------------------------------------------------------------ 4. Grandma's Garden
function garden() {
  const b = new Builder('garden'), R = rng(404);
  b.env = { outdoor: true, skyTop: '#87b7d6', skyBot: '#eaf0dc', fog: '#dfe9d8', fogNear: 35, fogFar: 110, sun: [0.45, 0.8, -0.3], sunCol: '#fff3d6', sunI: 2.2, hemiTop: '#e9f1f4', hemiBot: '#6f7a4a', hemiI: 1.3, amb: 0.15 };
  b.defs({
    grass: { p: 'grass', c: '#7fa05a', tile: [2.5, 2.5], name: 'Lawn' },
    grassDaisy: { p: 'grass', c: '#86a660', flowers: ['#f6f1e4', '#f6d65a'], tile: [2.5, 2.5], name: 'Daisy lawn' },
    pavers: { p: 'brick', c: '#b8674a', c2: '#d9c9ad', rows: 6, cols: 3, tile: [1.2, 1.2], name: 'Brick path' },
    patio: { p: 'tiles', c: '#c98a5c', c2: '#bd7d50', n: 3, g: 3, grout: '#e2d3b8', tile: [1.5, 1.5], name: 'Terracotta patio' },
    fence: { p: 'planks', c: '#b3a58a', rows: 1, tile: [0.22, 2], name: 'Fence' },
    siding: { p: 'siding', c: '#a9c3cf', rows: 10, tile: [2, 2], name: 'Blue siding' },
    sidingSage: { p: 'siding', c: '#8fa883', rows: 8, tile: [1.6, 1.6], name: 'Shed siding' },
    shingles: { p: 'siding', c: '#5a4a44', rows: 6, tile: [1, 1], name: 'Shingles' },
    trim: { p: 'flat', c: '#f6f0e2', tile: [1, 1], name: 'White trim' },
    hedge: { p: 'leaves', c: '#4e7a43', n: 900, size: 5, tile: [1.3, 1.3], name: 'Hedge' },
    leaves: { p: 'leaves', c: '#5f9450', n: 700, size: 8, tile: [2, 2], name: 'Tree leaves' },
    leavesA: { p: 'leaves', c: '#a3a548', n: 700, size: 8, tile: [2, 2], name: 'Yellow leaves' },
    bark: { p: 'wood', c: '#6e5240', tile: [0.8, 0.8], name: 'Bark' },
    soil: { p: 'soil', c: '#6b4e36', tile: [1.5, 1.5], name: 'Soil' },
    flowersR: { p: 'leaves', c: '#4f7d46', size: 4, n: 500, blooms: ['#d9534f', '#e8a0b4', '#f3ead6'], tile: [1.2, 1.2], name: 'Rose bed' },
    flowersB: { p: 'leaves', c: '#4f7d46', size: 4, n: 500, blooms: ['#7a8fd6', '#a796c8', '#f6f1e4'], tile: [1.2, 1.2], name: 'Bluebell bed' },
    flowersY: { p: 'leaves', c: '#5a8a48', size: 4, n: 500, blooms: ['#efc94c', '#e07b39'], tile: [1.2, 1.2], name: 'Marigold bed' },
    bedWood: { p: 'wood', c: '#8a6646', tile: [1, 1], name: 'Bed border' },
    terracotta: { p: 'terracotta', c: '#c06a43', tile: [1, 1], name: 'Terracotta pot' },
    stone: { p: 'stone', c: '#b5ad9c', c2: '#7f786b', rows: 4, tile: [1.4, 1.4], name: 'Stone wall' },
    gingham: { p: 'gingham', c: '#f6f0e2', c2: '#c4453a', n: 8, tile: [0.8, 0.8], name: 'Picnic blanket' },
    sheet1: { p: 'stripes', list: [['#f3ead6', 1], ['#7a9cc6', 1]], tile: [0.5, 0.5], name: 'Striped sheet' },
    sheet2: { p: 'motif', c: '#f1d8d2', c2: '#c8643b', n: 3, tile: [0.9, 0.9], name: 'Floral sheet' },
    sheet3: { p: 'gingham', c: '#f6f0e2', c2: '#5f9e5a', n: 6, tile: [0.6, 0.6], name: 'Green check sheet' },
    sheet4: { p: 'flat', c: '#efc94c', tile: [2, 2], name: 'Yellow towel' },
    water: { p: 'water', c: '#5f8f96', tile: [2, 2], name: 'Pond' },
    glass: { p: 'window', c: '#d6e8e4', c2: '#eef3e6', frame: '#f6f0e2', tile: [1, 1.2], name: 'Greenhouse glass' },
    windowW: { p: 'window', c: '#bcd4de', c2: '#eef3e6', frame: '#f6f0e2', tile: [1.2, 1.6], name: 'Window' },
    door: { p: 'planks', c: '#c4453a', rows: 1, tile: [0.3, 2.2], name: 'Red door' },
    metal: { p: 'metal', c: '#6d7275', tile: [1, 1], name: 'Metal' },
    wheel: { p: 'metal', c: '#3c6aa6', tile: [1, 1], name: 'Wheelbarrow' },
    hive: { p: 'siding', c: '#efe3c2', rows: 4, tile: [0.6, 0.6], name: 'Beehive' },
    sun: { p: 'flat', c: '#efc94c', tile: [1, 1], name: 'Sunflower' }, stem: { p: 'flat', c: '#5a8a48', tile: [1, 1], name: 'Stem' },
    gnomeR: { p: 'flat', c: '#c4453a', tile: [1, 1], name: 'Gnome hat' }, gnomeB: { p: 'flat', c: '#3c6aa6', tile: [1, 1], name: 'Gnome coat' }, skin: { p: 'flat', c: '#efc6a4', tile: [1, 1], name: 'Gnome face' },
    lettuce: { p: 'leaves', c: '#8fbf5a', size: 7, n: 500, tile: [0.8, 0.8], name: 'Lettuce' },
    pumpkin: { p: 'flat', c: '#e07b39', tile: [1, 1], name: 'Pumpkin' },
    benchW: { p: 'wood', c: '#f0ebe0', tile: [1, 1], name: 'White bench' },
  });
  b.bounds = [-18, -15.6, 18, 15.6];
  b.box(-20, -0.3, -18, 20, 0, 18, { all: 'soil', top: 'grass' }, { col: false });
  b.box(-17.8, 0, -15.6, 0, 0.012, -4, { all: 'grassDaisy', top: 'grassDaisy' }, { col: false });
  // fence (3 sides) + house wall (north)
  b.box(-18.3, 0, -16, 18.3, 2.1, -15.6, 'fence'); b.box(-18.3, 0, -15.6, -18, 2.1, 12, 'fence'); b.box(18, 0, -15.6, 18.3, 2.1, 12, 'fence');
  for (let x = -18; x <= 18; x += 2.4) b.bx(x, -15.65, 0.14, 0.14, 0, 2.3, 'trim', { col: false });
  b.box(-18.3, 0, 12, 18.3, 7, 13, 'siding');
  b.box(-18.3, 7, 11.7, 18.3, 7.3, 13, 'trim');
  for (const x of [-14, -9, 5, 10, 14.5]) for (const y of [1.2, 4.3]) b.picture(x - 0.8, y, 11.92, x + 0.8, y + 1.8, 12, 'nz', { p: 'window', c: '#bcd4de', c2: '#eef3e6', frame: '#f6f0e2', glow: '#556', gi: 0.2 }, 'trim', { col: false });
  b.picture(-1.6, 0, 11.92, 0.2, 2.4, 12, 'nz', { p: 'planks', c: '#c4453a', rows: 1 }, 'trim', { col: false });
  // patio + steps
  b.box(-6, 0, 8.6, 4, 0.12, 12, { all: 'stone', top: 'patio' });
  b.box(-2.2, 0.12, 11.2, 0.8, 0.3, 12, { all: 'stone', top: 'patio' });
  // paths
  b.box(-1.2, 0, -15.6, 1.2, 0.03, 8.6, { all: 'pavers', top: 'pavers' }, { col: false });
  b.box(-17.8, 0, -1.2, 17.8, 0.03, 1.2, { all: 'pavers', top: 'pavers' }, { col: false });
  // hedges
  for (const [x0, z0, x1, z1, h] of [[-15, 3, -8, 3.9, 1.5], [-15, 3.9, -14.1, 8, 1.5], [8, -4, 15, -3.1, 1.7], [14.1, -10, 15, -4, 1.7], [-6, -9, -3, -8.1, 1.2], [3, 4, 6, 4.9, 1.2]]) b.box(x0, 0, z0, x1, h, z1, 'hedge');
  // raised flower beds
  const bed = (x, z, w, d, sw) => { b.bx(x, z, w, d, 0, 0.45, { all: 'bedWood', top: sw }); for (let i = 0; i < Math.round(w * d * 2); i++) b.ball(x - w / 2 + 0.2 + R() * (w - 0.4), 0.5 + R() * 0.15, z - d / 2 + 0.2 + R() * (d - 0.4), 0.12 + R() * 0.08, sw, { ray: false }); };
  bed(-10, -6, 4, 1.4, 'flowersR'); bed(-10, -10, 4, 1.4, 'flowersB'); bed(10, 6, 1.4, 4, 'flowersY'); bed(5, -10, 4, 1.4, 'flowersR'); bed(-4.5, 6, 2.8, 1.2, 'flowersB');
  // sunflowers along the east fence
  for (let i = 0; i < 7; i++) { const z = -13 + i * 1.3; b.cyl(17.2, z, 0.05, 0, 2.2 + (i % 3) * 0.25, 'stem', { seg: 6 }); b.cyl(17.2, z + 0.12, 0.3, 2.1 + (i % 3) * 0.25, 0.08, 'sun', { col: false, seg: 12 }); }
  // shed (east)
  const sx = 13, sz = 8;
  b.box(sx - 2.5, 0, sz - 2, sx + 2.5, 2.6, sz + 2, 'sidingSage');
  b.box(sx - 2.8, 2.6, sz - 2.3, sx + 2.8, 2.9, sz + 2.3, 'shingles');
  b.picture(sx - 0.6, 0, sz - 2.06, sx + 0.6, 2.1, sz - 2, 'nz', { p: 'planks', c: '#c4453a', rows: 1 }, 'trim', { col: false });
  b.picture(sx - 2.56, 1.0, sz - 0.6, sx - 2.5, 2.0, sz + 0.6, 'nx', { p: 'window', c: '#bcd4de', c2: '#eef3e6', frame: '#f6f0e2' }, 'trim', { col: false });
  for (let i = 0; i < 3; i++) b.box(sx - 2.7, 0, sz - 1.8 + i * 0.35, sx - 2.55, 1.5, sz - 1.72 + i * 0.35, 'bedWood', { col: false });
  // greenhouse (west)
  const gx = -12, gz = -12;
  b.box(gx - 3, 0, gz - 2, gx + 3, 2.4, gz - 1.9, { all: 'glass' }); b.box(gx - 3, 0, gz + 1.9, gx - 0.8, 2.4, gz + 2, { all: 'glass' }); b.box(gx + 0.8, 0, gz + 1.9, gx + 3, 2.4, gz + 2, { all: 'glass' });
  b.box(gx - 3, 0, gz - 1.9, gx - 2.9, 2.4, gz + 1.9, 'glass'); b.box(gx + 2.9, 0, gz - 1.9, gx + 3, 2.4, gz + 1.9, 'glass');
  b.box(gx - 3.1, 2.4, gz - 2.1, gx + 3.1, 2.55, gz + 2.1, { all: 'trim', top: 'glass' }, { col: false });
  for (const x of [-3, -1, 1, 3]) b.box(gx + x - 0.05, 0, gz - 2.05, gx + x + 0.05, 2.45, gz - 1.85, 'trim', { col: false });
  b.box(gx - 2.7, 0, gz - 1.6, gx + 2.7, 0.8, gz - 0.9, { all: 'bedWood', top: 'soil' });
  for (let i = 0; i < 6; i++) pot(b, gx - 2.2 + i * 0.9, gz - 1.25, 0.18, 0.3, 'terracotta', 'lettuce', 0.25), b.boxes[b.boxes.length - 2].y0 += 0.8, b.boxes[b.boxes.length - 2].y1 += 0.8, b.boxes[b.boxes.length - 1].y0 += 0.8, b.boxes[b.boxes.length - 1].y1 += 0.8;
  // trees
  tree(b, R, -14, 10, 6, 'bark', 'leaves', 2.2); tree(b, R, 15, -13, 5.5, 'bark', 'leavesA', 2.0); tree(b, R, 6, 9.5, 5, 'bark', 'leaves', 1.8);
  // pond with stone ring
  b.box(4, 0, -8, 9, 0.02, -5.5, 'water', { col: false });
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; b.ball(6.5 + Math.cos(a) * 2.7, 0.12, -6.75 + Math.sin(a) * 1.5, 0.32, 'stone', { col: true }); }
  // washing line with sheets
  b.cyl(-8, -1.9 + 3.2, 0.06, 0, 2.3, 'metal'); b.cyl(-17, -1.9 + 3.2, 0.06, 0, 2.3, 'metal');
  for (const [x, sw] of [[-15.8, 'sheet1'], [-13.6, 'sheet2'], [-11.4, 'sheet3'], [-9.4, 'sheet4']]) b.box(x - 0.95, 0.55, 1.28, x + 0.95, 2.2, 1.32, sw);
  // picnic blanket + basket
  b.box(2.5, 0, -14, 6, 0.03, -11.5, 'gingham', { col: false }); b.bx(3.4, -12.5, 0.6, 0.4, 0.03, 0.35, 'bedWood');
  // benches, stone wall, birdbath, gnomes, wheelbarrow, beehives, veg patch, pots
  bench(b, -4.5, 10.8, 2.2, 'x', 'benchW', 'benchW');
  b.box(-17.8, 0, -4.5, -12, 1.1, -3.8, 'stone');
  b.cyl(-6, -2.8, 0.18, 0, 0.8, 'stone'); b.cyl(-6, -2.8, 0.55, 0.8, 0.12, 'stone');
  const gnome = (x, z) => { b.cyl(x, z, 0.16, 0, 0.32, 'gnomeB', { seg: 8 }); b.ball(x, 0.42, z, 0.11, 'skin', { ray: false }); b.cyl(x, z, 0.12, 0.5, 0.22, 'gnomeR', { col: false, seg: 8 }); };
  gnome(-7.3, -6.2); gnome(9.4, -4.8); gnome(-3.4, 8.2);
  b.bx(9.5, 1.9, 0.8, 1.4, 0.2, 0.5, 'wheel'); b.cyl(9.5, 2.75, 0.2, 0, 0.4, 'metal', { col: false });
  for (const x of [-16.6, -15.4]) { b.bx(x, -14.7, 0.8, 0.8, 0, 0.2, 'bedWood'); b.bx(x, -14.7, 0.7, 0.7, 0.2, 0.9, 'hive'); b.bx(x, -14.7, 0.85, 0.85, 1.1, 0.1, 'shingles'); }
  for (let i = 0; i < 4; i++) { b.box(9 + i * 1.6, 0, -15, 10 + i * 1.6, 0.25, -11, { all: 'soil', top: 'soil' }); for (let k = 0; k < 4; k++) b.ball(9.5 + i * 1.6, 0.38, -14.5 + k * 1.05, 0.3, i % 2 ? 'lettuce' : 'stem', { ray: false }); }
  b.ball(8.2, 0.3, -12, 0.32, 'pumpkin'); b.ball(7.6, 0.25, -13.2, 0.26, 'pumpkin');
  for (const [x, z] of [[-6.5, 9.2], [3.5, 9.2], [-2.8, 9.4], [1.2, 9.6]]) pot(b, x, z, 0.32, 0.6, 'terracotta', ['flowersR', 'flowersY', 'lettuce', 'flowersB'][Math.floor(R() * 4)], 0.5);
  b.hiderSpawn = [0, 3]; b.seekerSpawn = [0, -14, 0];
  return b;
}

// ------------------------------------------------------------------ 5. The Hue Museum
function museum() {
  const b = new Builder('museum'), R = rng(505);
  b.env = { outdoor: false, fog: '#ece7de', fogNear: 30, fogFar: 80, sun: [0.2, 1, 0.4], sunCol: '#fffaf0', sunI: 1.3, hemiTop: '#fffaf2', hemiBot: '#b5aa98', hemiI: 1.6, amb: 0.25, bg: '#ece7de' };
  b.defs({
    marble: { p: 'marble', c: '#e9e3d6', grid: true, tile: [1.6, 1.6], name: 'Marble' },
    oak: { p: 'planks', c: '#b98852', rows: 10, tile: [2.4, 2.4], name: 'Oak floor' },
    opfloor: { p: 'tiles', c: '#efebe3', c2: '#2b2622', n: 2, g: 0, grout: '#2b2622', tile: [1.2, 1.2], name: 'Op checker' },
    white: { p: 'flat', c: '#f1ede4', tile: [3, 3], name: 'Gallery white' },
    red: { p: 'flat', c: '#8f3a34', tile: [3, 3], name: 'Oxblood wall' },
    teal: { p: 'flat', c: '#2f6b6a', tile: [3, 3], name: 'Teal wall' },
    opstripe: { p: 'stripes', list: [['#efebe3', 1], ['#2b2622', 1]], tile: [0.5, 0.5], name: 'Op stripes' },
    opwave: { p: 'chevron', list: ['#efebe3', '#2b2622'], rep: 3, tile: [1.2, 1.2], name: 'Op zigzag' },
    ceilingT: { p: 'ceiling', c: '#f4f0e8', tile: [1.5, 1.5], name: 'Ceiling' },
    lightPanel: { p: 'light', c: '#fffaf0', glow: '#fff6e6', gi: 0.9, tile: [1, 1], name: 'Skylight' },
    frameGold: { p: 'flat', c: '#b89448', tile: [1, 1], name: 'Gold frame' }, frameDark: { p: 'flat', c: '#2b2622', tile: [1, 1], name: 'Black frame' }, frameOak: { p: 'wood', c: '#9b7448', tile: [1, 1], name: 'Oak frame' },
    plinth: { p: 'flat', c: '#f6f3ec', tile: [2, 2], name: 'Plinth' },
    bronze: { p: 'metal', c: '#8c6a3e', tile: [1, 1], name: 'Bronze' },
    leather: { p: 'plush', c: '#5a3d2a', tile: [1, 1], name: 'Leather bench' },
    rope: { p: 'flat', c: '#8f3a34', tile: [1, 1], name: 'Velvet rope' }, brass: { p: 'flat', c: '#c9a34f', tile: [1, 1], name: 'Brass' },
    desk: { p: 'wood', c: '#6e4a32', tile: [1, 1], name: 'Front desk' },
    leaves: { p: 'leaves', c: '#4f7d46', tile: [1, 1], name: 'Palm' }, pot: { p: 'flat', c: '#d8d2c6', tile: [1, 1], name: 'Planter' },
    pillarA: { p: 'stripes', list: [['#c8643b', 1], ['#e0a93b', 1], ['#2f7f7a', 1]], tile: [0.9, 0.9], name: 'Installation' },
    pillarB: { p: 'stripes', dir: 'h', list: [['#2d3a5c', 1], ['#e0897e', 1]], tile: [0.8, 0.8], name: 'Installation' },
    giftR: { p: 'toybox', c: '#8f3a34', c2: '#f1ede4', tile: [0.5, 0.5], name: 'Gift box' }, giftT: { p: 'toybox', c: '#2f6b6a', c2: '#e0a93b', tile: [0.5, 0.5], name: 'Gift box' }, giftY: { p: 'toybox', c: '#e0a93b', c2: '#2b2622', tile: [0.5, 0.5], name: 'Gift box' },
    shelfW: { p: 'flat', c: '#e8e2d6', tile: [1, 1], name: 'Shelf' },
    carpet: { p: 'speckle', c: '#5a4a6e', n: 2500, sz: 1, tile: [1.5, 1.5], name: 'Carpet' },
  });
  b.bounds = [-16, -14, 16, 14];
  b.box(-17, -0.3, -15, 17, 0, 15, { all: 'white', top: 'marble' }, { col: false });
  b.box(-16, 0, -14, -6, 0.015, 3, { all: 'oak', top: 'oak' }, { col: false });
  b.box(6, 0, -14, 16, 0.015, 3, { all: 'oak', top: 'oak' }, { col: false });
  b.box(-6, 0, 6, 6, 0.015, 14, { all: 'opfloor', top: 'opfloor' }, { col: false });
  walls(b, -16, -14, 16, 14, 5.5, { n: 'white', s: 'white', e: 'teal', w: 'red' });
  // internal walls: west room (red), east room (teal), north op-art room, south lobby
  const wseg = (x0, z0, x1, z1, sw) => b.box(x0, 0, z0, x1, 4.2, z1, sw);
  wseg(-6.2, -14, -5.8, -9, { all: 'white', nx: 'red' }); wseg(-6.2, -5, -5.8, 3.2, { all: 'white', nx: 'red' });
  wseg(5.8, -14, 6.2, -9, { all: 'white', px: 'teal' }); wseg(5.8, -5, 6.2, 3.2, { all: 'white', px: 'teal' });
  wseg(-16, 2.8, -9, 3.2, { all: 'red', pz: 'white' }); wseg(-5, 2.8, -5.8, 3.2, 'white');
  wseg(9, 2.8, 16, 3.2, { all: 'teal', pz: 'white' });
  wseg(-6.2, 5.8, -2, 6.2, { all: 'white', pz: 'opstripe' }); wseg(2, 5.8, 6.2, 6.2, { all: 'white', pz: 'opstripe' });
  wseg(-6.2, 6.2, -5.8, 14, { all: 'white', px: 'opwave' }); wseg(5.8, 6.2, 6.2, 14, { all: 'white', nx: 'opwave' });
  b.box(-16, 0, 13.6, 16, 5.5, 14, { all: 'white', nz: 'opstripe' });
  ceiling(b, -16, -14, 16, 14, 5.5, 'ceilingT', [[-11, -6, 4, 4], [11, -6, 4, 4], [0, -4, 5, 5], [0, 10, 4, 3], [-11, 9, 3, 3], [11, 9, 3, 3]]);
  // paintings
  const pals = [['#f1e6cf', '#c8643b', '#2d3a5c', '#e0a93b'], ['#2d3a5c', '#e0897e', '#efc94c', '#f1ede4'], ['#e8dcc4', '#2f6b6a', '#8f3a34', '#2b2622', '#e0a93b'], ['#8f3a34', '#e0a93b', '#f1ede4'], ['#a9c3cf', '#2d3a5c', '#5f9e5a', '#efc94c', '#f1ede4'], ['#efebe3', '#c4453a', '#3c6aa6', '#efc94c'], ['#3d6b4a', '#e0a93b', '#f1ede4', '#c8643b'], ['#6e4a7e', '#e0897e', '#f3ead6', '#2f7f7a']];
  const styles = ['fields', 'circles', 'grid', 'waves', 'blobs'];
  let pi = 0;
  const art = (facing, at, u0, u1, y0, y1, frame) => pic(b, facing, at, u0, u1, y0, y1, { p: 'painting', w: 512, h: Math.round(512 * (y1 - y0) / (u1 - u0)), pal: pals[pi % pals.length], style: styles[(pi * 3 + 1) % styles.length], seed: 'p' + (pi++) }, frame, 0.07);
  // west room (red walls): big paintings
  art('px', -16, -12, -8.5, 1.2, 3.6, 'frameGold'); art('px', -16, -6, -1, 1.0, 4.0, 'frameGold'); art('pz', -14, -15, -11, 1.3, 3.5, 'frameGold'); art('pz', -14, -10, -7.5, 1.4, 3.0, 'frameGold');
  art('nz', 2.8, -14.5, -10.5, 1.3, 3.2, 'frameGold');
  // east room (teal)
  art('nx', 16, -12, -7.5, 1.0, 3.8, 'frameOak'); art('nx', 16, -5, -0.5, 1.4, 3.4, 'frameOak'); art('pz', -14, 8, 11, 1.2, 3.6, 'frameOak'); art('pz', -14, 12, 15, 1.5, 3.2, 'frameDark'); art('nz', 2.8, 10.5, 14.5, 1.2, 3.4, 'frameOak');
  // central hall: paintings on the inner walls
  art('nx', 5.8, -4.2, -0.8, 1.2, 3.3, 'frameDark'); art('nx', 5.8, 0.4, 2.6, 1.0, 3.0, 'frameOak'); art('px', -5.8, -4.2, -1.2, 1.2, 3.3, 'frameDark'); art('px', -5.8, -0.2, 2.6, 1.4, 2.8, 'frameGold');
  art('nz', 5.8, -5.6, -2.6, 1.3, 3.4, 'frameDark'); art('nz', 5.8, 2.6, 5.6, 1.3, 3.4, 'frameDark');
  art('nx', 5.8, -13.5, -10, 1.0, 3.4, 'frameGold'); art('px', -5.8, -13.5, -10, 1.0, 3.4, 'frameGold');
  art('px', -16, 4, 6, 1.2, 2.6, 'frameDark'); art('nx', 16, 4, 6.5, 1.0, 3.6, 'frameOak'); art('nz', 13.6, -15, -7, 1.6, 3.6, 'frameDark'); art('nz', 13.6, 7, 15, 1.6, 3.6, 'frameDark');
  art('pz', 3.2, -15, -10, 1.2, 3.4, 'frameGold'); art('pz', 3.2, 10, 15, 1.2, 3.4, 'frameOak');
  // placards next to the big pieces
  for (const [x, z, f] of [[-15.95, -7.8, 'px'], [15.95, -4.6, 'nx'], [-5.82, -0.9, 'px'], [5.82, -0.6, 'nx']]) mural(b, f, x, z - 0.15, z + 0.15, 1.35, 1.55, { p: 'flat', c: '#f6f3ec' }, 'plinth');
  art('pz', -14, -4.5, -1.5, 1.4, 3.2, 'frameDark'); art('pz', -14, 1.5, 4.5, 1.4, 3.2, 'frameDark');
  // op-art room: zigzag canvases
  art('nz', 13.6, -3.5, 3.5, 1.2, 4.0, 'frameDark');
  // sculptures on plinths
  const plinth = (x, z, s, h) => b.bx(x, z, s, s, 0, h, 'plinth');
  plinth(-2.5, -7, 1, 1.0); b.ball(-2.5, 1.45, -7, 0.45, 'plinth');
  plinth(2.5, -7, 1, 1.0); b.bx(2.5, -7, 0.4, 0.4, 1.0, 0.9, 'bronze'); b.ball(2.5, 2.1, -7, 0.25, 'bronze');
  plinth(0, -1, 1.2, 0.6); b.cyl(0, -1, 0.35, 0.6, 1.6, 'plinth'); b.ball(0, 2.4, -1, 0.35, 'plinth');
  plinth(-11, -2, 1.1, 0.9); b.bx(-11, -2, 0.7, 0.7, 0.9, 0.7, 'red');
  plinth(11, -2, 1.1, 0.9); b.cyl(11, -2, 0.3, 0.9, 1.1, 'bronze');
  // installation pillars in the op-art room and east room
  for (const [x, z, sw] of [[-3, 9, 'pillarA'], [0, 11, 'pillarB'], [3, 9, 'pillarA'], [12, -10, 'pillarB']]) b.cyl(x, z, 0.5, 0, 3.6, sw);
  // benches
  for (const [x, z, along] of [[0, -4, 'x'], [-11, -8, 'z'], [11, -8, 'z']]) { b.bx(x, z, along === 'x' ? 2.4 : 0.7, along === 'x' ? 0.7 : 2.4, 0, 0.45, 'leather'); }
  // rope barriers in front of the big paintings
  const rope = (x0, z0, x1, z1) => { b.cyl(x0, z0, 0.06, 0, 0.95, 'brass', { seg: 8 }); b.cyl(x1, z1, 0.06, 0, 0.95, 'brass', { seg: 8 }); b.box(Math.min(x0, x1) - 0.02, 0.82, Math.min(z0, z1) - 0.02, Math.max(x0, x1) + 0.02, 0.86, Math.max(z0, z1) + 0.02, 'rope', { col: false }); };
  rope(-14.8, -12.5, -14.8, -8); rope(-14.8, -6.5, -14.8, -0.5); rope(14.8, -12.5, 14.8, -7); rope(14.8, -5.5, 14.8, 0);
  // lobby: front desk, gift shop shelves, palms, carpet runner
  b.box(-3, 0, -12.2, 3, 1.05, -11.4, 'desk');
  b.floorPic(-2, -14, 2, -9, 0.01, { p: 'rug', w: 256, h: 320, pal: ['#5a4a6e', '#c9a34f', '#8f3a34', '#f1ede4'] }, 'carpet');
  shelf(b, R, 9.5, -13.4, 6, 'x', 1.8, 'shelfW', ['giftR', 'giftT', 'giftY'], { oneSided: true, depth: 0.5, rows: 3 });
  b.bx(9.5, -10.5, 2, 1, 0, 0.9, 'shelfW'); for (let i = 0; i < 4; i++) b.bx(8.8 + i * 0.45, -10.5, 0.35, 0.35, 0.9, 0.25 + (i % 2) * 0.15, ['giftR', 'giftT', 'giftY'][i % 3], { col: false });
  for (const [x, z] of [[-5, -13.2], [5, -13.2], [-5, 5], [5, 5], [-15, 2], [15, 2]]) { b.cyl(x, z, 0.35, 0, 0.6, 'pot'); b.ball(x, 1.4, z, 0.6, 'leaves', { col: false }); b.ball(x + 0.3, 1.8, z, 0.4, 'leaves', { col: false }); }
  b.picture(-4, 3.5, -14 + 0.0, 4, 4.6, -13.92, 'pz', { p: 'sign', w: 1024, h: 140, c: '#2b2622', c2: '#e0a93b', word: 'THE HUE MUSEUM' }, 'frameDark', { col: false });
  b.hiderSpawn = [0, 2.5]; b.seekerSpawn = [0, -13, 0];
  return b;
}

export const MAPS = [
  { id: 'alley', name: 'Spraycan Alley', blurb: 'Murals, dumpsters and a very judgmental newsstand.', make: alley, chips: ['#9b4b37', '#3f8079', '#e0a93b', '#5d5a58', '#e3d6bd'] },
  { id: 'toys', name: 'Toybox Emporium', blurb: 'Rainbow walls, ball pit, a giant teddy who sees all.', make: toys, chips: ['#c4453a', '#efc94c', '#3c6aa6', '#3f8079', '#e8a0b4'] },
  { id: 'school', name: 'Room 204', blurb: 'Desks, lockers, chalkboard. Detention for whoever moves.', make: school, chips: ['#efe0b6', '#8fa883', '#c49a62', '#3c6aa6', '#2f4a3c'] },
  { id: 'garden', name: "Grandma's Garden", blurb: 'Hedges, flower beds, laundry day. Grandma is watching.', make: garden, chips: ['#7fa05a', '#b8674a', '#a9c3cf', '#c4453a', '#efc94c'] },
  { id: 'museum', name: 'The Hue Museum', blurb: 'Priceless paintings. Please do not become one.', make: museum, chips: ['#8f3a34', '#2f6b6a', '#f1ede4', '#2b2622', '#b89448'] },
];
export const MAP_BY_ID = Object.fromEntries(MAPS.map(m => [m.id, m]));
