// Lamp Shady: procedural low-poly prop library.
// Every prop is a merged BufferGeometry (position, normal, color) in local space: y = 0 is its bottom,
// centred on x/z, front facing +z. All props share one vertex-coloured Lambert material, so the whole
// map can be merged into a handful of draw calls and a disguised Shady looks exactly like the real thing.
import * as THREE from './three.module.min.js';

// ---------------------------------------------------------------- palette (sRGB hex)
export const PAL = {
  oak: 0xb98552, oakD: 0x8d5d36, walnut: 0x6e4529, pine: 0xd8b07a, birch: 0xe6d1aa,
  cream: 0xf1e6d0, paper: 0xf7f2e7, white: 0xf3f1ec, bone: 0xe2d8c4,
  terra: 0xc8603f, tomato: 0xd9483b, rust: 0xa64a2a, brick: 0x9c4b39,
  mustard: 0xe0a83a, butter: 0xf0cf6b, olive: 0x8a8a3c, sage: 0x8fa37a, leaf: 0x5f8f4a, leafD: 0x3f6b36, moss: 0x6d7f3f,
  teal: 0x2f7275, tealL: 0x5aa4a2, sky: 0x8fb8d8, denim: 0x4f6d93, navy: 0x2e3e5c, plum: 0x7d4f6e, rose: 0xd88a8a, blush: 0xefb7a5,
  char: 0x34322f, ink: 0x23211f, slate: 0x5c6166, steel: 0xa6adb2, chrome: 0xd4d8da, grey: 0x8c8c88, greyL: 0xc4c2bc,
  black: 0x1d1d1d, glass: 0xbfd9e0, screen: 0x1c2a33, orange: 0xe8792e, red: 0xc23b30, green: 0x4f9a55, yellow: 0xf2c84b,
  cardboard: 0xc49a64, kraft: 0xb48a57, soil: 0x5a3e2b, rubber: 0x2a2a2a, brass: 0xc9a14a, lilac: 0xa890c0,
};
const _c = new THREE.Color();

// ---------------------------------------------------------------- builder
export class B {
  constructor() { this.parts = []; }
  _push(geo, color, m, shade = 1) {
    geo = geo.index ? geo.toNonIndexed() : geo;
    geo.applyMatrix4(m);
    _c.set(color); const r = _c.r * shade, g = _c.g * shade, b = _c.b * shade;
    const n = geo.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') geo.deleteAttribute(k);
    this.parts.push(geo); return this;
  }
  _m(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Matrix4();
    m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
    return m;
  }
  // box with its BOTTOM at y
  box(w, h, d, c, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { return this._push(new THREE.BoxGeometry(w, h, d), c, this._m(x, y + h / 2, z, rx, ry, rz)); }
  // rounded box, bottom at y
  rbox(w, h, d, r, c, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, seg = 2) { return this._push(roundedBox(w, h, d, r, seg), c, this._m(x, y + h / 2, z, rx, ry, rz)); }
  // cylinder, bottom at y
  cyl(rt, rb, h, c, x = 0, y = 0, z = 0, seg = 12, rx = 0, rz = 0, open = false) { return this._push(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), c, this._m(x, y + h / 2, z, rx, 0, rz)); }
  // cylinder lying along x (rz = 90deg) centred at (x,y,z)
  cylX(r, len, c, x, y, z, seg = 12, ry = 0) { return this._push(new THREE.CylinderGeometry(r, r, len, seg), c, this._m(x, y, z, 0, ry, Math.PI / 2)); }
  cylZ(r, len, c, x, y, z, seg = 12) { return this._push(new THREE.CylinderGeometry(r, r, len, seg), c, this._m(x, y, z, Math.PI / 2, 0, 0)); }
  sph(r, c, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ws = 10, hs = 7) { return this._push(new THREE.SphereGeometry(r, ws, hs), c, this._m(x, y, z, 0, 0, 0, sx, sy, sz)); }
  cone(r, h, c, x = 0, y = 0, z = 0, seg = 10, rx = 0, rz = 0) { return this._push(new THREE.ConeGeometry(r, h, seg), c, this._m(x, y + h / 2, z, rx, 0, rz)); }
  torus(r, t, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, rs = 6, ts = 14, arc = Math.PI * 2) { return this._push(new THREE.TorusGeometry(r, t, rs, ts, arc), c, this._m(x, y, z, rx, ry, rz)); }
  // lathe from [[r, y], ...] profile
  lathe(pts, c, x = 0, y = 0, z = 0, seg = 14) { return this._push(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), c, this._m(x, y, z)); }
  // flat panel facing +z (for labels, screens) centred at x,y,z
  plane(w, h, c, x, y, z, ry = 0, rx = 0) { return this._push(new THREE.PlaneGeometry(w, h), c, this._m(x, y, z, rx, ry, 0)); }
  build(opts = {}) {
    const geo = mergeGeos(this.parts);
    geo.computeBoundingBox();
    const bb = geo.boundingBox, H = Math.max(0.05, bb.max.y - bb.min.y);
    // baked contact darkening: the bottom of every prop is a little darker (cheap fake ambient occlusion)
    if (opts.ao !== false) {
      const p = geo.attributes.position, c = geo.attributes.color, band = Math.min(0.35, H * 0.45);
      for (let i = 0; i < p.count; i++) {
        const t = Math.min(1, Math.max(0, (p.getY(i) - bb.min.y) / band));
        const f = 0.7 + 0.3 * (t * t * (3 - 2 * t));
        c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f);
      }
    }
    return geo;
  }
}

export function mergeGeos(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + g.attributes.position.count) * 3);
    o += g.attributes.position.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// rounded box centred at origin: a segmented box whose corner bands are pushed onto spheres
export function roundedBox(w, h, d, r, cs = 2) {
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  const seg = cs * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const p = g.attributes.position, nrm = g.attributes.normal;
  const half = [w / 2, h / 2, d / 2];
  const remap = (u, hf) => {
    const j = Math.round((u + 0.5) * seg);
    if (j <= cs) return -hf + r * (j / cs);
    if (j >= seg - cs) return hf - r * ((seg - j) / cs);
    return 0; // middle segment collapses inward; fine because inner span is bounded by band edges
  };
  const v = [0, 0, 0], inner = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    const u = [p.getX(i), p.getY(i), p.getZ(i)];
    for (let a = 0; a < 3; a++) {
      const j = Math.round((u[a] + 0.5) * seg);
      if (j <= cs) v[a] = -half[a] + r * (j / cs);
      else if (j >= seg - cs) v[a] = half[a] - r * ((seg - j) / cs);
      else v[a] = u[a] < 0 ? -half[a] + r : half[a] - r; // unreachable for seg = 2cs+1 except middle line
      inner[a] = Math.max(-half[a] + r, Math.min(half[a] - r, v[a]));
    }
    let dx = v[0] - inner[0], dy = v[1] - inner[1], dz = v[2] - inner[2];
    const L = Math.hypot(dx, dy, dz);
    if (L > 1e-6) { dx /= L; dy /= L; dz /= L; p.setXYZ(i, inner[0] + dx * r, inner[1] + dy * r, inner[2] + dz * r); nrm.setXYZ(i, dx, dy, dz); }
    else p.setXYZ(i, v[0], v[1], v[2]);
  }
  void remap;
  return g;
}

// ---------------------------------------------------------------- small helpers for repeated details
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(12345);
function legs4(b, w, d, h, t, c, inset = 0.04, y = 0, round = false) {
  const x = w / 2 - inset - t / 2, z = d / 2 - inset - t / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    if (round) b.cyl(t / 2, t / 2 * 0.8, h, c, sx * x, y, sz * z, 8); else b.box(t, h, t, c, sx * x, y, sz * z);
  }
}
function bookRow(b, x0, x1, y, z, depth, maxH, seed, colors) {
  let x = x0, s = seed;
  const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  while (x < x1 - 0.03) {
    const t = 0.025 + r() * 0.035; if (x + t > x1) break;
    const h = maxH * (0.72 + r() * 0.28), c = colors[Math.floor(r() * colors.length)];
    if (r() < 0.08 && x + 0.12 < x1) { b.box(h * 0.9, t * 1.2, depth * 0.9, c, x + h * 0.45, y, z); x += h * 0.9 + 0.01; continue; } // lying book
    b.box(t, h, depth * (0.85 + r() * 0.15), c, x + t / 2, y, z); x += t + 0.003;
  }
}
const BOOKC = [PAL.terra, PAL.teal, PAL.mustard, PAL.navy, PAL.sage, PAL.plum, PAL.cream, PAL.rust, PAL.denim, PAL.olive];

// ---------------------------------------------------------------- prop definitions
// col: custom colliders in local space [x0,y0,z0,x1,y1,z1]; surf: surfaces items can be placed on {y, x0,x1,z0,z1}
// hide:false = cannot be copied (too big / decor). solid:false = walk-through.
const DEFS = {};
function def(id, name, cat, build, extra = {}) { DEFS[id] = Object.assign({ id, name, cat, build }, extra); }

// ===== kitchen / dining small
def('mug', 'Mug', 'kitchen', (b, v = 0) => {
  const c = [PAL.terra, PAL.teal, PAL.cream, PAL.mustard][v % 4];
  b.cyl(0.045, 0.04, 0.1, c, 0, 0, 0, 12); b.cyl(0.037, 0.037, 0.005, 0x3a2415, 0, 0.088, 0, 10);
  b.torus(0.028, 0.008, c, 0.05, 0.05, 0, 0, 0, Math.PI / 2, 5, 10, Math.PI);
}, { variants: 4 });
def('plate', 'Plate stack', 'kitchen', b => { for (let i = 0; i < 4; i++) b.cyl(0.12, 0.09, 0.018, i % 2 ? PAL.white : PAL.bone, 0, i * 0.02, 0, 16); });
def('bowl', 'Fruit bowl', 'kitchen', b => {
  b.lathe([[0.04, 0], [0.12, 0.03], [0.15, 0.09], [0.14, 0.09], [0.11, 0.035], [0.0, 0.02]], PAL.teal, 0, 0, 0, 16);
  b.sph(0.045, PAL.red, -0.04, 0.09, 0.02); b.sph(0.045, PAL.orange, 0.045, 0.09, -0.02); b.sph(0.04, PAL.yellow, 0, 0.11, 0.05, 1.6, 0.8, 0.8); b.sph(0.042, PAL.green, 0.01, 0.12, -0.05);
});
def('bottle', 'Wine bottle', 'kitchen', (b, v = 0) => {
  const c = [0x2f4a2c, 0x5a2030, 0x7a5a1f][v % 3];
  b.lathe([[0, 0], [0.036, 0], [0.037, 0.18], [0.03, 0.22], [0.013, 0.25], [0.013, 0.31], [0, 0.31]], c, 0, 0, 0, 12);
  b.cyl(0.0375, 0.0375, 0.07, PAL.paper, 0, 0.06, 0, 12); b.cyl(0.015, 0.015, 0.03, v % 3 === 1 ? PAL.char : PAL.brass, 0, 0.29, 0, 8);
}, { variants: 3 });
def('jar', 'Cookie jar', 'kitchen', (b, v = 0) => {
  b.lathe([[0, 0], [0.07, 0], [0.08, 0.04], [0.08, 0.16], [0.06, 0.18], [0, 0.18]], [PAL.glass, PAL.cream, PAL.sage][v % 3], 0, 0, 0, 10);
  b.cyl(0.065, 0.065, 0.03, PAL.oak, 0, 0.18, 0, 10); b.sph(0.02, PAL.oak, 0, 0.22, 0, 1, 1, 1, 6, 4);
}, { variants: 3 });
def('toaster', 'Toaster', 'kitchen', b => {
  b.rbox(0.28, 0.2, 0.17, 0.04, PAL.chrome); b.box(0.2, 0.01, 0.03, PAL.char, 0, 0.2, -0.035); b.box(0.2, 0.01, 0.03, PAL.char, 0, 0.2, 0.035);
  b.box(0.03, 0.03, 0.03, PAL.char, 0.15, 0.12, 0); b.rbox(0.29, 0.03, 0.18, 0.012, PAL.char);
});
def('kettle', 'Kettle', 'kitchen', b => {
  b.lathe([[0, 0], [0.1, 0], [0.11, 0.05], [0.1, 0.16], [0.06, 0.2], [0, 0.21]], PAL.tomato, 0, 0, 0, 14);
  b.torus(0.07, 0.012, PAL.char, 0, 0.21, 0, 0, Math.PI / 2, 0, 5, 10, Math.PI); b.cone(0.025, 0.1, PAL.tomato, 0.11, 0.08, 0, 8, 0, -1.0);
});
def('pot', 'Cooking pot', 'kitchen', b => {
  b.cyl(0.13, 0.12, 0.15, PAL.steel, 0, 0, 0, 16); b.cyl(0.135, 0.135, 0.015, PAL.chrome, 0, 0.15, 0, 16); b.sph(0.02, PAL.char, 0, 0.175, 0);
  b.box(0.06, 0.02, 0.03, PAL.char, 0.16, 0.11, 0); b.box(0.06, 0.02, 0.03, PAL.char, -0.16, 0.11, 0);
});
def('cereal', 'Cereal box', 'grocery', (b, v = 0) => {
  const c = [PAL.tomato, PAL.mustard, PAL.teal, PAL.plum][v % 4];
  b.box(0.2, 0.3, 0.07, c); b.box(0.14, 0.1, 0.002, PAL.paper, 0, 0.13, 0.036); b.cylZ(0.03, 0.004, PAL.butter, 0, 0.18, 0.037, 8);
  b.box(0.2, 0.05, 0.072, PAL.paper, 0, 0.25, 0);
}, { variants: 4 });
def('can', 'Soup can', 'grocery', (b, v = 0) => {
  const c = [PAL.red, PAL.teal, PAL.mustard, PAL.green][v % 4];
  b.cyl(0.04, 0.04, 0.11, PAL.chrome, 0, 0, 0, 9); b.cyl(0.0405, 0.0405, 0.07, c, 0, 0.02, 0, 9, 0, 0, true); b.cyl(0.041, 0.041, 0.018, PAL.paper, 0, 0.045, 0, 9, 0, 0, true);
}, { variants: 4 });
def('milk', 'Milk jug', 'grocery', b => {
  b.rbox(0.12, 0.2, 0.12, 0.025, PAL.white, 0, 0, 0, 0, 0, 0, 1); b.cyl(0.03, 0.035, 0.04, PAL.white, 0, 0.2, 0, 8); b.cyl(0.032, 0.032, 0.02, PAL.denim, 0, 0.24, 0, 8);
  b.box(0.1, 0.07, 0.002, PAL.sky, 0, 0.06, 0.061);
});
def('soda', 'Soda bottle', 'grocery', (b, v = 0) => {
  const c = [0x6b2a1f, 0x3e7d3a, 0xd07a2a][v % 3];
  b.lathe([[0, 0], [0.045, 0.005], [0.047, 0.2], [0.02, 0.27], [0.015, 0.3], [0, 0.3]], c, 0, 0, 0, 9);
  b.cyl(0.048, 0.048, 0.07, PAL.tomato, 0, 0.09, 0, 9, 0, 0, true); b.cyl(0.017, 0.017, 0.02, PAL.white, 0, 0.3, 0, 6);
}, { variants: 3 });
def('bread', 'Bread loaf', 'grocery', b => {
  b.rbox(0.3, 0.1, 0.13, 0.04, 0xc98a4a, 0, 0, 0, 0, 0, 0, 1); b.sph(0.065, 0xb8743a, -0.08, 0.1, 0, 1.2, 0.6, 1, 8, 5); b.sph(0.065, 0xb8743a, 0.05, 0.1, 0, 1.4, 0.6, 1, 8, 5);
});
def('tp', 'Toilet paper pack', 'grocery', b => {
  b.rbox(0.33, 0.22, 0.22, 0.05, PAL.white, 0, 0, 0, 0, 0, 0, 1);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { b.cyl(0.05, 0.05, 0.012, PAL.white, -0.11 + i * 0.11, 0.215, -0.055 + j * 0.11, 8); b.cyl(0.015, 0.015, 0.014, PAL.greyL, -0.11 + i * 0.11, 0.216, -0.055 + j * 0.11, 6); }
  b.box(0.34, 0.06, 0.225, PAL.sky, 0, 0.08, 0);
});
def('watermelon', 'Watermelon', 'grocery', b => { b.sph(0.18, 0x3f7a34, 0, 0.15, 0, 1.25, 0.85, 1, 12, 8); for (let i = 0; i < 5; i++) b.sph(0.181, 0x2b5a26, 0, 0.15, 0, 1.25, 0.85, 0.18 + i * 0.002, 12, 8); });
def('crate', 'Produce crate', 'grocery', (b, v = 0) => {
  const fruit = [PAL.red, PAL.orange, PAL.yellow, PAL.green][v % 4];
  for (const y of [0, 0.09]) { b.box(0.5, 0.06, 0.02, PAL.pine, 0, y, 0.17); b.box(0.5, 0.06, 0.02, PAL.pine, 0, y, -0.17); b.box(0.02, 0.06, 0.36, PAL.pine, 0.24, y, 0); b.box(0.02, 0.06, 0.36, PAL.pine, -0.24, y, 0); }
  b.box(0.48, 0.02, 0.34, PAL.birch, 0, 0.01, 0);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) b.sph(0.045, fruit, -0.19 + i * 0.095, 0.13 + ((i + j) % 2) * 0.015, -0.13 + j * 0.087, 1, 0.9, 1, 8, 6);
}, { variants: 4 });
def('basket', 'Shopping basket', 'grocery', b => {
  b.box(0.44, 0.22, 0.3, PAL.tomato); b.box(0.4, 0.02, 0.26, 0x9a2e26, 0, 0.21, 0);
  b.torus(0.17, 0.012, PAL.char, 0, 0.22, 0, 0, Math.PI / 2, 0, 5, 12, Math.PI);
});
def('cart', 'Shopping cart', 'grocery', b => {
  const c = PAL.chrome;
  b.box(0.55, 0.42, 0.85, c, 0, 0.42, 0); b.box(0.5, 0.36, 0.8, 0x8f9a9f, 0, 0.47, 0);
  b.box(0.58, 0.04, 0.04, PAL.tomato, 0, 0.98, -0.47); b.box(0.04, 0.5, 0.04, c, -0.25, 0.48, -0.44); b.box(0.04, 0.5, 0.04, c, 0.25, 0.48, -0.44);
  b.box(0.5, 0.03, 0.75, c, 0, 0.12, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.box(0.03, 0.4, 0.03, c, sx * 0.24, 0.06, sz * 0.36); b.cylX(0.05, 0.03, PAL.rubber, sx * 0.24, 0.05, sz * 0.36, 10); }
}, { col: [[-0.3, 0.1, -0.48, 0.3, 1.0, 0.45]] });
def('freezer', 'Chest freezer', 'grocery', b => {
  b.rbox(1.6, 0.85, 0.8, 0.04, PAL.white); b.box(1.5, 0.02, 0.7, PAL.glass, 0, 0.85, 0); b.box(1.6, 0.06, 0.04, PAL.teal, 0, 0.7, 0.4);
  for (let i = 0; i < 6; i++) b.box(0.2, 0.06, 0.15, [PAL.sky, PAL.tomato, PAL.mustard][i % 3], -0.6 + i * 0.24, 0.8, (i % 2) * 0.2 - 0.1);
}, { hide: false });

// ===== living room
def('sofa', 'Sofa', 'living', (b, v = 0) => {
  const c = [PAL.teal, PAL.mustard, PAL.terra, PAL.sage][v % 4], cd = new THREE.Color(c).multiplyScalar(0.82).getHex();
  b.rbox(2.0, 0.28, 0.85, 0.05, cd, 0, 0.12, 0);
  b.rbox(0.95, 0.15, 0.68, 0.06, c, -0.48, 0.38, 0.06); b.rbox(0.95, 0.15, 0.68, 0.06, c, 0.48, 0.38, 0.06);
  b.rbox(2.0, 0.5, 0.22, 0.07, c, 0, 0.36, -0.33);
  b.rbox(0.2, 0.36, 0.85, 0.07, cd, -1.0, 0.28, 0); b.rbox(0.2, 0.36, 0.85, 0.07, cd, 1.0, 0.28, 0);
  legs4(b, 1.9, 0.75, 0.12, 0.05, PAL.walnut, 0.05, 0, true);
}, { variants: 4, col: [[-1.1, 0, -0.44, 1.1, 0.53, 0.44], [-1.1, 0, -0.44, 1.1, 0.86, -0.2]] });
def('armchair', 'Armchair', 'living', (b, v = 0) => {
  const c = [PAL.mustard, PAL.teal, PAL.blush, PAL.sage][v % 4], cd = new THREE.Color(c).multiplyScalar(0.82).getHex();
  b.rbox(0.8, 0.26, 0.78, 0.05, cd, 0, 0.12, 0); b.rbox(0.56, 0.14, 0.6, 0.05, c, 0, 0.36, 0.06);
  b.rbox(0.8, 0.5, 0.2, 0.06, c, 0, 0.36, -0.3); b.rbox(0.14, 0.32, 0.78, 0.06, cd, -0.33, 0.3, 0); b.rbox(0.14, 0.32, 0.78, 0.06, cd, 0.33, 0.3, 0);
  legs4(b, 0.72, 0.7, 0.12, 0.05, PAL.walnut, 0.03, 0, true);
}, { variants: 4 });
def('cushion', 'Cushion', 'living', (b, v = 0) => {
  const c = [PAL.terra, PAL.cream, PAL.mustard, PAL.plum, PAL.tealL][v % 5];
  b.rbox(0.38, 0.38, 0.12, 0.06, c, 0, 0, 0, 0, -0.25); b.sph(0.02, new THREE.Color(c).multiplyScalar(0.8).getHex(), 0, 0.2, 0.06, 1, 1, 0.5, 6, 4);
}, { variants: 5 });
def('coffeetable', 'Coffee table', 'living', b => {
  b.rbox(1.1, 0.06, 0.6, 0.02, PAL.oak, 0, 0.36, 0); b.box(1.0, 0.03, 0.5, PAL.oakD, 0, 0.12, 0); legs4(b, 1.05, 0.55, 0.42, 0.045, PAL.oakD, 0.04, 0, true);
}, { col: [[-0.55, 0.33, -0.3, 0.55, 0.42, 0.3]], surf: [{ y: 0.42, x0: -0.5, x1: 0.5, z0: -0.25, z1: 0.25 }] });
def('sidetable', 'Side table', 'living', b => {
  b.cyl(0.25, 0.25, 0.04, PAL.walnut, 0, 0.52, 0, 16); b.cyl(0.03, 0.04, 0.5, PAL.walnut, 0, 0.02, 0, 8); b.cyl(0.18, 0.2, 0.03, PAL.walnut, 0, 0, 0, 14);
}, { col: [[-0.25, 0.5, -0.25, 0.25, 0.56, 0.25]], surf: [{ y: 0.56, x0: -0.15, x1: 0.15, z0: -0.15, z1: 0.15 }] });
def('floorlamp', 'Floor lamp', 'living', (b, v = 0) => {
  const sh = [PAL.cream, PAL.mustard, PAL.blush][v % 3];
  b.cyl(0.16, 0.18, 0.04, PAL.char, 0, 0, 0, 14); b.cyl(0.015, 0.015, 1.4, PAL.brass, 0, 0.04, 0, 6);
  b.lathe([[0.12, 0], [0.22, -0.3], [0.21, -0.3], [0.11, 0]], sh, 0, 1.72, 0, 16); b.cyl(0.12, 0.2, 0.005, 0xfff4cf, 0, 1.42, 0, 16);
}, { variants: 3, col: [[-0.18, 0, -0.18, 0.18, 1.75, 0.18]] });
def('tablelamp', 'Table lamp', 'living', (b, v = 0) => {
  const base = [PAL.teal, PAL.terra, PAL.cream][v % 3];
  b.lathe([[0, 0], [0.07, 0], [0.09, 0.08], [0.06, 0.18], [0.02, 0.2], [0, 0.2]], base, 0, 0, 0, 12); b.cyl(0.008, 0.008, 0.08, PAL.brass, 0, 0.2, 0, 6);
  b.lathe([[0.08, 0], [0.14, -0.18], [0.135, -0.18], [0.075, 0]], PAL.cream, 0, 0.43, 0, 14);
}, { variants: 3 });
def('plant', 'Potted plant', 'living', (b, v = 0) => {
  const pot = [PAL.terra, PAL.cream, PAL.teal][v % 3];
  b.lathe([[0, 0], [0.09, 0], [0.12, 0.18], [0.125, 0.2], [0, 0.2]], pot, 0, 0, 0, 12); b.cyl(0.11, 0.11, 0.01, PAL.soil, 0, 0.18, 0, 12);
  for (let i = 0; i < 7; i++) { const a = i * 2.4, r = 0.05 + (i % 3) * 0.02; b.sph(0.07, i % 2 ? PAL.leaf : PAL.leafD, Math.cos(a) * r, 0.27 + (i % 3) * 0.05, Math.sin(a) * r, 0.8, 1.3, 0.5, 6, 5); }
}, { variants: 3 });
def('bigplant', 'Monstera', 'living', (b, v = 0) => {
  const pot = [PAL.cream, PAL.terra, PAL.char][v % 3];
  b.lathe([[0, 0], [0.16, 0], [0.2, 0.36], [0.21, 0.38], [0, 0.38]], pot, 0, 0, 0, 14); b.cyl(0.19, 0.19, 0.01, PAL.soil, 0, 0.36, 0, 12);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.2, h = 0.6 + (i % 4) * 0.18, r = 0.12 + (i % 3) * 0.08;
    b.cyl(0.008, 0.01, h - 0.3, PAL.leafD, Math.cos(a) * r * 0.4, 0.36, Math.sin(a) * r * 0.4, 5);
    b._push(new THREE.CircleGeometry(0.16, 9), i % 2 ? PAL.leaf : PAL.leafD, b._m(Math.cos(a) * r, 0.36 + h, Math.sin(a) * r, -1.1, a + Math.PI / 2, 0, 1, 1.4, 1));
    b._push(new THREE.CircleGeometry(0.16, 9), i % 2 ? PAL.leaf : PAL.leafD, b._m(Math.cos(a) * r, 0.36 + h, Math.sin(a) * r, -1.1, a + Math.PI / 2 + Math.PI, 0, 1, 1.4, 1));
  }
}, { variants: 3, col: [[-0.2, 0, -0.2, 0.2, 1.1, 0.2]] });
def('tv', 'TV', 'living', b => {
  b.rbox(1.2, 0.7, 0.06, 0.015, PAL.ink, 0, 0.08, 0); b.box(1.12, 0.62, 0.005, PAL.screen, 0, 0.12, 0.031);
  b.box(0.3, 0.02, 0.2, PAL.ink, 0, 0, 0); b.box(0.06, 0.1, 0.04, PAL.ink, 0, 0.0, -0.02);
});
def('tvstand', 'TV stand', 'living', b => {
  b.rbox(1.6, 0.45, 0.45, 0.02, PAL.walnut, 0, 0.08, 0); b.box(0.74, 0.34, 0.005, PAL.oak, -0.39, 0.13, 0.226); b.box(0.74, 0.34, 0.005, PAL.oak, 0.39, 0.13, 0.226);
  b.sph(0.015, PAL.brass, -0.05, 0.3, 0.23); b.sph(0.015, PAL.brass, 0.05, 0.3, 0.23); legs4(b, 1.5, 0.4, 0.08, 0.04, PAL.walnut, 0.03);
}, { surf: [{ y: 0.53, x0: -0.75, x1: 0.75, z0: -0.18, z1: 0.18 }] });
def('bookshelf', 'Bookshelf', 'living', (b, v = 0) => {
  const W = 0.9, H = 1.8, D = 0.32, c = [PAL.oak, PAL.walnut, PAL.white][v % 3];
  b.box(0.03, H, D, c, -W / 2 + 0.015, 0, 0); b.box(0.03, H, D, c, W / 2 - 0.015, 0, 0); b.box(W, 0.02, D, c, 0, H - 0.02, 0);
  b.box(W, H, 0.01, new THREE.Color(c).multiplyScalar(0.75).getHex(), 0, 0, -D / 2 + 0.005);
  for (let i = 0; i < 5; i++) { const y = 0.04 + i * 0.36; b.box(W - 0.04, 0.025, D, c, 0, y, 0); if (i < 4) bookRow(b, -W / 2 + 0.04, W / 2 - 0.04 - (i === 1 ? 0.3 : 0), y + 0.025, 0.0, D * 0.8, 0.28, 17 + i * 7 + v * 31, BOOKC); }
}, { variants: 3, col: [[-0.45, 0, -0.16, 0.45, 1.8, 0.16]] });
def('book', 'Book', 'living', (b, v = 0) => { const c = BOOKC[v % BOOKC.length]; b.box(0.16, 0.035, 0.23, c); b.box(0.155, 0.03, 0.005, PAL.paper, 0.0, 0.003, 0.113); }, { variants: 6 });
def('bookstack', 'Book stack', 'living', (b, v = 0) => {
  for (let i = 0; i < 4; i++) b.box(0.17 + (i % 2) * 0.03, 0.04, 0.24 - (i % 3) * 0.02, BOOKC[(i * 3 + v) % BOOKC.length], (i % 2) * 0.01, i * 0.04, 0, (i - 1.5) * 0.12);
}, { variants: 3 });
def('rug', 'Rug', 'decor', (b, v = 0) => {
  const c = [PAL.terra, PAL.teal, PAL.mustard, PAL.plum][v % 4];
  b.box(2.4, 0.012, 1.6, c); b.box(2.1, 0.014, 1.3, PAL.cream, 0, 0, 0); b.box(1.8, 0.016, 1.0, c);
  b.box(1.2, 0.018, 0.4, new THREE.Color(c).multiplyScalar(0.8).getHex());
}, { variants: 4, hide: false, solid: false, flat: true });
def('clock', 'Grandfather clock', 'living', b => {
  b.box(0.5, 1.9, 0.32, PAL.walnut); b.box(0.56, 0.1, 0.36, PAL.walnut, 0, 1.9, 0); b.cylZ(0.17, 0.02, PAL.cream, 0, 1.6, 0.16, 16);
  b.box(0.01, 0.12, 0.005, PAL.ink, 0, 1.6, 0.172); b.box(0.09, 0.01, 0.005, PAL.ink, 0.04, 1.6, 0.172); b.box(0.3, 0.8, 0.01, PAL.glass, 0, 0.5, 0.162); b.cylZ(0.06, 0.01, PAL.brass, 0, 0.68, 0.15, 12);
});
def('magrack', 'Magazine basket', 'living', b => { b.cyl(0.2, 0.17, 0.3, PAL.pine, 0, 0, 0, 14); b.box(0.22, 0.3, 0.02, PAL.tomato, -0.05, 0.08, 0, 0, 0.1); b.box(0.22, 0.28, 0.02, PAL.sky, 0.04, 0.08, 0.04, 0.2, -0.1); });
def('guitar', 'Guitar', 'dorm', b => {
  b.sph(0.19, PAL.oak, 0, 0.22, 0, 1, 1.1, 0.35, 12, 8); b.sph(0.15, PAL.oak, 0, 0.48, 0, 1, 1, 0.35, 12, 8); b.cylZ(0.055, 0.02, PAL.ink, 0, 0.36, 0.06, 12);
  b.box(0.05, 0.55, 0.03, PAL.walnut, 0, 0.6, 0); b.box(0.08, 0.14, 0.03, PAL.walnut, 0, 1.15, 0);
}, { col: [[-0.2, 0, -0.1, 0.2, 1.3, 0.1]] });

// ===== dining / chairs / tables
def('chair', 'Chair', 'kitchen', (b, v = 0) => {
  const c = [PAL.oak, PAL.walnut, PAL.teal][v % 3];
  b.box(0.44, 0.04, 0.42, c, 0, 0.44, 0); legs4(b, 0.42, 0.4, 0.44, 0.035, c, 0.01);
  b.box(0.035, 0.45, 0.035, c, -0.19, 0.48, -0.185); b.box(0.035, 0.45, 0.035, c, 0.19, 0.48, -0.185);
  b.box(0.42, 0.12, 0.025, c, 0, 0.8, -0.185); b.box(0.42, 0.05, 0.02, c, 0, 0.62, -0.185);
}, { variants: 3, col: [[-0.22, 0.42, -0.21, 0.22, 0.48, 0.21], [-0.22, 0.42, -0.21, 0.22, 0.93, -0.16]] });
def('stool', 'Bar stool', 'kitchen', b => {
  b.cyl(0.18, 0.17, 0.06, PAL.tomato, 0, 0.66, 0, 14); b.cyl(0.02, 0.02, 0.62, PAL.char, 0, 0.04, 0, 6); b.cyl(0.17, 0.19, 0.04, PAL.char, 0, 0, 0, 14);
  b.torus(0.13, 0.01, PAL.char, 0, 0.3, 0, Math.PI / 2, 0, 0, 4, 14);
}, { col: [[-0.18, 0.62, -0.18, 0.18, 0.72, 0.18]] });
def('dtable', 'Dining table', 'kitchen', b => {
  b.rbox(1.8, 0.05, 0.95, 0.015, PAL.oak, 0, 0.72, 0); b.box(1.6, 0.08, 0.8, PAL.oakD, 0, 0.64, 0); legs4(b, 1.7, 0.85, 0.66, 0.07, PAL.oakD, 0.05);
}, { hide: false, col: [[-0.9, 0.62, -0.48, 0.9, 0.77, 0.48]], surf: [{ y: 0.77, x0: -0.82, x1: 0.82, z0: -0.4, z1: 0.4 }] });
def('roundtable', 'Round table', 'kitchen', b => {
  b.cyl(0.55, 0.55, 0.05, PAL.white, 0, 0.72, 0, 20); b.cyl(0.05, 0.06, 0.7, PAL.char, 0, 0.02, 0, 8); b.cyl(0.3, 0.32, 0.04, PAL.char, 0, 0, 0, 16);
}, { hide: false, col: [[-0.55, 0.7, -0.55, 0.55, 0.77, 0.55]], surf: [{ y: 0.77, x0: -0.3, x1: 0.3, z0: -0.3, z1: 0.3 }] });

// ===== kitchen fixtures
def('counter', 'Kitchen counter', 'kitchen', (b, v = 0) => {
  const cab = [PAL.sage, PAL.cream, PAL.teal][v % 3];
  b.box(0.9, 0.82, 0.6, cab, 0, 0.06, 0); b.box(0.9, 0.06, 0.55, PAL.char, 0, 0, -0.02); b.rbox(0.92, 0.05, 0.64, 0.01, PAL.bone, 0, 0.88, 0);
  b.box(0.42, 0.7, 0.01, new THREE.Color(cab).multiplyScalar(1.07).getHex(), -0.22, 0.12, 0.302); b.box(0.42, 0.7, 0.01, new THREE.Color(cab).multiplyScalar(1.07).getHex(), 0.22, 0.12, 0.302);
  b.box(0.012, 0.12, 0.02, PAL.brass, -0.04, 0.68, 0.31); b.box(0.012, 0.12, 0.02, PAL.brass, 0.04, 0.68, 0.31);
}, { variants: 3, hide: false, col: [[-0.46, 0, -0.32, 0.46, 0.93, 0.32]], surf: [{ y: 0.93, x0: -0.42, x1: 0.42, z0: -0.25, z1: 0.22 }] });
def('sinkcounter', 'Sink counter', 'kitchen', (b, v = 0) => {
  const cab = [PAL.sage, PAL.cream, PAL.teal][v % 3];
  b.box(0.9, 0.82, 0.6, cab, 0, 0.06, 0); b.box(0.9, 0.06, 0.55, PAL.char, 0, 0, -0.02); b.rbox(0.92, 0.05, 0.64, 0.01, PAL.bone, 0, 0.88, 0);
  b.box(0.6, 0.01, 0.4, PAL.steel, 0, 0.93, 0.02); b.cyl(0.015, 0.015, 0.3, PAL.chrome, 0, 0.93, -0.22, 8); b.cylZ(0.013, 0.16, PAL.chrome, 0, 1.22, -0.15, 8);
  b.box(0.85, 0.7, 0.01, new THREE.Color(cab).multiplyScalar(1.07).getHex(), 0, 0.12, 0.302);
}, { variants: 3, hide: false, col: [[-0.46, 0, -0.32, 0.46, 0.93, 0.32]] });
def('stove', 'Stove', 'kitchen', b => {
  b.box(0.76, 0.9, 0.62, PAL.white, 0, 0, 0); b.box(0.6, 0.4, 0.01, PAL.char, 0, 0.2, 0.311); b.box(0.5, 0.03, 0.04, PAL.chrome, 0, 0.66, 0.33);
  b.box(0.76, 0.18, 0.06, PAL.white, 0, 0.9, -0.28);
  for (const [x, z] of [[-0.18, -0.1], [0.18, -0.1], [-0.18, 0.15], [0.18, 0.15]]) b.cyl(0.1, 0.1, 0.012, PAL.char, x, 0.9, z, 14);
  for (let i = 0; i < 4; i++) b.cylZ(0.022, 0.03, PAL.char, -0.24 + i * 0.16, 0.8, 0.32, 10);
}, { hide: false });
def('fridge', 'Fridge', 'kitchen', (b, v = 0) => {
  const c = [PAL.white, PAL.butter, PAL.tealL][v % 3];
  b.rbox(0.8, 1.85, 0.7, 0.05, c); b.box(0.78, 0.01, 0.01, PAL.greyL, 0, 1.25, 0.355); b.box(0.03, 0.4, 0.04, PAL.chrome, -0.32, 1.35, 0.37); b.box(0.03, 0.5, 0.04, PAL.chrome, -0.32, 0.65, 0.37);
  b.box(0.1, 0.12, 0.01, PAL.tomato, 0.15, 1.45, 0.352); b.box(0.12, 0.08, 0.01, PAL.sky, 0.05, 1.1, 0.352, 0.1);
}, { variants: 3 });
def('microwave', 'Microwave', 'kitchen', b => {
  b.rbox(0.5, 0.3, 0.36, 0.02, PAL.white); b.box(0.32, 0.22, 0.005, PAL.screen, -0.06, 0.04, 0.182); b.box(0.1, 0.24, 0.005, PAL.char, 0.18, 0.03, 0.182);
});
def('trash', 'Trash can', 'kitchen', (b, v = 0) => {
  const c = [PAL.steel, PAL.teal, PAL.char][v % 3];
  b.cyl(0.17, 0.15, 0.58, c, 0, 0, 0, 14); b.cyl(0.175, 0.175, 0.04, PAL.char, 0, 0.58, 0, 14); b.box(0.12, 0.03, 0.06, PAL.char, 0, 0.62, 0);
}, { variants: 3 });
def('upper', 'Wall cabinet', 'kitchen', (b, v = 0) => {
  const cab = [PAL.sage, PAL.cream, PAL.teal][v % 3];
  b.box(0.9, 0.7, 0.35, cab); b.box(0.42, 0.64, 0.01, new THREE.Color(cab).multiplyScalar(1.07).getHex(), -0.22, 0.03, 0.176); b.box(0.42, 0.64, 0.01, new THREE.Color(cab).multiplyScalar(1.07).getHex(), 0.22, 0.03, 0.176);
  b.box(0.012, 0.1, 0.02, PAL.brass, -0.04, 0.06, 0.18); b.box(0.012, 0.1, 0.02, PAL.brass, 0.04, 0.06, 0.18);
}, { variants: 3, hide: false, wall: true });

// ===== bathroom
def('toilet', 'Toilet', 'bath', b => {
  b.lathe([[0, 0], [0.12, 0], [0.16, 0.3], [0.2, 0.4], [0, 0.4]], PAL.white, 0, 0, 0.08, 14); b.cyl(0.2, 0.2, 0.03, PAL.white, 0, 0.4, 0.08, 16);
  b.rbox(0.42, 0.38, 0.18, 0.03, PAL.white, 0, 0.42, -0.2); b.box(0.06, 0.02, 0.03, PAL.chrome, 0.12, 0.76, -0.12);
});
def('bathsink', 'Pedestal sink', 'bath', b => {
  b.cyl(0.08, 0.12, 0.75, PAL.white, 0, 0, 0, 12); b.rbox(0.55, 0.14, 0.42, 0.05, PAL.white, 0, 0.72, 0); b.cyl(0.012, 0.012, 0.14, PAL.chrome, 0, 0.86, -0.13, 8);
});
def('towel', 'Folded towels', 'bath', (b, v = 0) => { const c = [PAL.sky, PAL.blush, PAL.white, PAL.sage][v % 4]; for (let i = 0; i < 3; i++) b.rbox(0.3, 0.07, 0.22, 0.03, i === 1 ? PAL.white : c, 0, i * 0.07, 0); }, { variants: 4 });
def('laundry', 'Laundry basket', 'bath', b => {
  b.cyl(0.25, 0.21, 0.45, PAL.birch, 0, 0, 0, 14); b.cyl(0.255, 0.255, 0.04, PAL.pine, 0, 0.45, 0, 14);
  b.sph(0.14, PAL.denim, -0.05, 0.47, 0, 1.2, 0.5, 1, 8, 6); b.sph(0.12, PAL.tomato, 0.08, 0.5, 0.05, 1, 0.5, 1, 8, 6);
});
def('bathtub', 'Bathtub', 'bath', b => {
  b.rbox(1.6, 0.55, 0.75, 0.08, PAL.white); b.rbox(1.45, 0.1, 0.6, 0.08, PAL.sky, 0, 0.47, 0); b.cyl(0.015, 0.015, 0.25, PAL.chrome, -0.72, 0.55, 0, 8);
}, { hide: false });

// ===== bedroom / dorm
def('bed', 'Bed', 'dorm', (b, v = 0) => {
  const sheet = [PAL.denim, PAL.sage, PAL.blush, PAL.mustard][v % 4];
  b.box(1.0, 0.3, 2.0, PAL.walnut, 0, 0.08, 0); b.rbox(0.96, 0.2, 1.95, 0.05, PAL.white, 0, 0.38, 0); b.rbox(0.98, 0.08, 1.4, 0.04, sheet, 0, 0.55, 0.28);
  b.rbox(0.6, 0.12, 0.32, 0.06, PAL.white, 0, 0.58, -0.75); b.box(1.04, 0.95, 0.06, PAL.walnut, 0, 0, -1.0); legs4(b, 1.0, 2.0, 0.08, 0.06, PAL.walnut);
}, { variants: 4, hide: false, col: [[-0.52, 0, -1.03, 0.52, 0.64, 1.0], [-0.52, 0, -1.03, 0.52, 0.95, -0.96]] });
def('desk', 'Desk', 'office', (b, v = 0) => {
  const c = [PAL.birch, PAL.oak, PAL.white][v % 3];
  b.box(1.4, 0.04, 0.7, c, 0, 0.72, 0); b.box(0.45, 0.72, 0.66, PAL.greyL, 0.45, 0, 0); b.box(0.03, 0.72, 0.66, PAL.greyL, -0.67, 0, 0);
  for (let i = 0; i < 3; i++) { b.box(0.41, 0.2, 0.01, PAL.white, 0.45, 0.05 + i * 0.23, 0.335); b.box(0.12, 0.015, 0.02, PAL.chrome, 0.45, 0.2 + i * 0.23, 0.345); }
  b.box(1.0, 0.3, 0.015, PAL.greyL, -0.2, 0.4, -0.32);
}, { variants: 3, hide: false, col: [[-0.7, 0.7, -0.35, 0.7, 0.76, 0.35], [0.22, 0, -0.35, 0.7, 0.76, 0.35], [-0.7, 0, -0.35, -0.64, 0.76, 0.35]], surf: [{ y: 0.76, x0: -0.62, x1: 0.62, z0: -0.28, z1: 0.25 }] });
def('monitor', 'Monitor', 'office', b => {
  b.box(0.2, 0.015, 0.16, PAL.char); b.box(0.04, 0.2, 0.03, PAL.char, 0, 0.015, -0.03); b.rbox(0.56, 0.34, 0.04, 0.01, PAL.char, 0, 0.18, 0);
  b.box(0.52, 0.3, 0.005, 0x2d4a5a, 0, 0.2, 0.021); b.box(0.2, 0.06, 0.006, 0x4c7d8e, -0.1, 0.36, 0.022);
});
def('keyboard', 'Keyboard', 'office', b => { b.rbox(0.44, 0.025, 0.14, 0.008, PAL.greyL); for (let i = 0; i < 4; i++) b.box(0.4, 0.008, 0.022, PAL.white, 0, 0.025, -0.045 + i * 0.03); });
def('laptop', 'Laptop', 'office', b => {
  b.rbox(0.34, 0.02, 0.24, 0.008, PAL.steel); b.box(0.3, 0.004, 0.12, PAL.char, 0, 0.02, -0.02);
  b.box(0.34, 0.22, 0.012, PAL.steel, 0, 0.0, -0.12, 0, -0.25); b.box(0.3, 0.18, 0.002, PAL.screen, 0, 0.025, -0.108, 0, -0.25);
});
def('tower', 'PC tower', 'office', b => { b.rbox(0.2, 0.45, 0.45, 0.015, PAL.char); b.box(0.16, 0.38, 0.005, PAL.slate, 0, 0.04, 0.226); b.cylZ(0.012, 0.01, 0x7fd0c8, 0.05, 0.4, 0.228, 8); });
def('officechair', 'Office chair', 'office', (b, v = 0) => {
  const c = [PAL.navy, PAL.char, PAL.terra][v % 3];
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; b.box(0.28, 0.03, 0.04, PAL.char, Math.cos(a) * 0.14, 0.05, Math.sin(a) * 0.14, -a); b.sph(0.03, PAL.char, Math.cos(a) * 0.28, 0.03, Math.sin(a) * 0.28, 1, 1, 1, 6, 4); }
  b.cyl(0.025, 0.03, 0.38, PAL.chrome, 0, 0.06, 0, 8); b.rbox(0.5, 0.08, 0.48, 0.03, c, 0, 0.44, 0); b.rbox(0.46, 0.55, 0.07, 0.04, c, 0, 0.56, -0.24, 0, -0.1);
  b.box(0.04, 0.2, 0.3, PAL.char, -0.25, 0.5, 0); b.box(0.04, 0.2, 0.3, PAL.char, 0.25, 0.5, 0);
}, { variants: 3, col: [[-0.27, 0.4, -0.3, 0.27, 0.52, 0.27], [-0.27, 0.4, -0.32, 0.27, 1.1, -0.18]] });
def('filecab', 'Filing cabinet', 'office', (b, v = 0) => {
  const c = [PAL.greyL, PAL.sage, PAL.mustard][v % 3];
  b.rbox(0.46, 1.3, 0.6, 0.015, c); for (let i = 0; i < 4; i++) { b.box(0.42, 0.29, 0.01, new THREE.Color(c).multiplyScalar(1.05).getHex(), 0, 0.03 + i * 0.32, 0.301); b.box(0.14, 0.02, 0.03, PAL.chrome, 0, 0.25 + i * 0.32, 0.31); b.box(0.08, 0.04, 0.005, PAL.white, 0, 0.19 + i * 0.32, 0.307); }
}, { variants: 3 });
def('watercooler', 'Water cooler', 'office', b => {
  b.rbox(0.34, 0.95, 0.34, 0.03, PAL.white); b.lathe([[0, 0], [0.14, 0.02], [0.15, 0.3], [0.08, 0.38], [0.04, 0.42], [0, 0.42]], 0x9fd0e6, 0, 0.95, 0, 14);
  b.box(0.04, 0.04, 0.04, PAL.tomato, -0.06, 0.75, 0.18); b.box(0.04, 0.04, 0.04, PAL.denim, 0.06, 0.75, 0.18); b.box(0.22, 0.02, 0.1, PAL.char, 0, 0.6, 0.16);
});
def('printer', 'Printer', 'office', b => {
  b.rbox(0.6, 0.45, 0.5, 0.03, PAL.greyL); b.box(0.45, 0.02, 0.3, PAL.char, 0, 0.45, 0); b.box(0.3, 0.015, 0.2, PAL.paper, 0, 0.47, 0.02);
  b.box(0.15, 0.08, 0.01, PAL.screen, 0.18, 0.32, 0.251); b.box(0.5, 0.06, 0.2, PAL.char, 0, 0.18, 0.22);
});
def('paperbox', 'Box of paper', 'office', b => { b.box(0.45, 0.26, 0.3, PAL.white); b.box(0.46, 0.06, 0.31, PAL.denim, 0, 0.22, 0); b.box(0.2, 0.05, 0.002, PAL.denim, 0, 0.08, 0.151); });
def('vending', 'Vending machine', 'office', b => {
  b.rbox(0.95, 1.9, 0.8, 0.03, PAL.tomato); b.box(0.6, 1.3, 0.01, PAL.glass, -0.12, 0.45, 0.401);
  for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) b.box(0.1, 0.16, 0.05, [PAL.mustard, PAL.teal, PAL.plum, PAL.orange][(r + c) % 4], -0.34 + c * 0.15, 0.5 + r * 0.25, 0.35);
  b.box(0.18, 0.4, 0.01, PAL.char, 0.32, 1.0, 0.401); b.box(0.5, 0.15, 0.01, PAL.char, -0.12, 0.2, 0.401);
}, { hide: false });
def('whiteboard', 'Whiteboard', 'office', b => { b.box(1.8, 1.0, 0.04, PAL.greyL, 0, 0.9, 0); b.box(1.72, 0.92, 0.01, PAL.white, 0, 0.94, 0.021); b.box(0.6, 0.02, 0.005, PAL.denim, -0.4, 1.5, 0.027, 0, 0, 0.1); b.box(0.4, 0.02, 0.005, PAL.tomato, 0.3, 1.2, 0.027, 0, 0, -0.2); legs4(b, 1.6, 0.5, 0.9, 0.04, PAL.char); b.box(1.6, 0.03, 0.04, PAL.char, 0, 0.05, 0); }, { hide: false });
def('partition', 'Cubicle wall', 'office', (b, v = 0) => { const c = [PAL.sky, PAL.sage, PAL.greyL][v % 3]; b.rbox(1.6, 1.3, 0.06, 0.02, c); b.box(1.62, 0.04, 0.07, PAL.greyL, 0, 1.3, 0); }, { variants: 3, hide: false });
def('confchair', 'Meeting chair', 'office', b => {
  b.rbox(0.48, 0.07, 0.46, 0.03, PAL.char, 0, 0.44, 0); b.rbox(0.46, 0.4, 0.06, 0.03, PAL.char, 0, 0.55, -0.22, 0, -0.12); b.cyl(0.025, 0.025, 0.42, PAL.chrome, 0, 0.02, 0, 8); b.cyl(0.24, 0.26, 0.03, PAL.chrome, 0, 0, 0, 14);
}, { col: [[-0.25, 0.4, -0.25, 0.25, 0.52, 0.25], [-0.25, 0.4, -0.28, 0.25, 1.0, -0.17]] });
def('coatrack', 'Coat rack', 'office', b => {
  b.cyl(0.2, 0.22, 0.04, PAL.walnut, 0, 0, 0, 12); b.cyl(0.025, 0.025, 1.7, PAL.walnut, 0, 0.04, 0, 8);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; b.box(0.15, 0.02, 0.02, PAL.walnut, Math.cos(a) * 0.07, 1.6, Math.sin(a) * 0.07, -a, 0, 0.4); }
  b.rbox(0.36, 0.7, 0.18, 0.06, PAL.mustard, 0.1, 0.9, 0.05, 0.4); b.sph(0.1, PAL.terra, -0.08, 1.75, 0, 1, 0.5, 1);
}, { col: [[-0.2, 0, -0.2, 0.2, 1.8, 0.2]] });
def('minifridge', 'Mini fridge', 'dorm', (b, v = 0) => {
  const c = [PAL.white, PAL.char, PAL.tealL][v % 3]; b.rbox(0.5, 0.85, 0.52, 0.03, c); b.box(0.03, 0.3, 0.04, PAL.chrome, -0.2, 0.45, 0.27); b.box(0.12, 0.1, 0.005, PAL.mustard, 0.08, 0.6, 0.262, 0, 0, 0.2);
}, { variants: 3, surf: [{ y: 0.85, x0: -0.2, x1: 0.2, z0: -0.2, z1: 0.2 }] });
def('beanbag', 'Beanbag', 'dorm', (b, v = 0) => {
  const c = [PAL.tomato, PAL.denim, PAL.mustard, PAL.plum][v % 4]; b.sph(0.45, c, 0, 0.3, 0, 1, 0.66, 1, 12, 8); b.sph(0.32, new THREE.Color(c).multiplyScalar(0.9).getHex(), 0, 0.45, -0.18, 1, 0.8, 0.6, 10, 6);
}, { variants: 4 });
def('pizzabox', 'Pizza box', 'dorm', b => { b.box(0.38, 0.045, 0.38, PAL.cardboard); b.box(0.2, 0.002, 0.2, PAL.tomato, 0, 0.045, 0); b.box(0.12, 0.002, 0.04, PAL.paper, 0, 0.047, 0.1); });
def('pizzastack', 'Pizza tower', 'dorm', b => { for (let i = 0; i < 5; i++) { b.box(0.38, 0.045, 0.38, i % 2 ? PAL.cardboard : PAL.kraft, (i % 3 - 1) * 0.02, i * 0.046, 0, (i - 2) * 0.06); } b.box(0.2, 0.002, 0.2, PAL.tomato, 0, 0.23, 0); });
def('cone', 'Traffic cone', 'garage', b => {
  b.box(0.36, 0.03, 0.36, PAL.orange); b.cone(0.14, 0.55, PAL.orange, 0, 0.03, 0, 12); b.cyl(0.105, 0.085, 0.08, PAL.white, 0, 0.18, 0, 12); b.cyl(0.065, 0.05, 0.06, PAL.white, 0, 0.34, 0, 12);
});
def('backpack', 'Backpack', 'dorm', (b, v = 0) => {
  const c = [PAL.navy, PAL.tomato, PAL.olive, PAL.mustard][v % 4]; b.rbox(0.32, 0.44, 0.18, 0.07, c); b.rbox(0.24, 0.18, 0.06, 0.04, new THREE.Color(c).multiplyScalar(0.8).getHex(), 0, 0.06, 0.1);
  b.torus(0.05, 0.012, PAL.char, 0, 0.45, -0.02, 0, 0, 0, 4, 8, Math.PI);
}, { variants: 4 });
def('sneakers', 'Sneakers', 'dorm', b => {
  for (const x of [-0.07, 0.07]) { b.rbox(0.1, 0.03, 0.28, 0.015, PAL.white, x); b.rbox(0.095, 0.08, 0.24, 0.04, PAL.tomato, x, 0.02, -0.02); b.box(0.06, 0.01, 0.08, PAL.white, x, 0.09, 0.04); }
});
def('clothes', 'Laundry pile', 'dorm', b => {
  b.sph(0.3, PAL.denim, 0, 0.08, 0, 1.2, 0.45, 1, 10, 6); b.sph(0.22, PAL.mustard, 0.12, 0.17, 0.05, 1.1, 0.4, 0.9, 10, 6); b.sph(0.18, PAL.white, -0.12, 0.2, -0.05, 1.2, 0.4, 0.8, 8, 6); b.sph(0.12, PAL.tomato, 0.02, 0.25, 0.1, 1.2, 0.5, 1, 8, 6);
});
def('deskchair', 'Gaming chair', 'dorm', b => {
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; b.box(0.3, 0.03, 0.04, PAL.char, Math.cos(a) * 0.15, 0.05, Math.sin(a) * 0.15, -a); }
  b.cyl(0.03, 0.03, 0.38, PAL.char, 0, 0.06, 0, 8); b.rbox(0.52, 0.1, 0.5, 0.04, PAL.char, 0, 0.44, 0); b.rbox(0.5, 0.8, 0.1, 0.05, PAL.char, 0, 0.52, -0.25, 0, -0.1);
  b.box(0.08, 0.7, 0.105, PAL.tomato, -0.15, 0.56, -0.25, 0, -0.1); b.box(0.08, 0.7, 0.105, PAL.tomato, 0.15, 0.56, -0.25, 0, -0.1); b.rbox(0.3, 0.12, 0.08, 0.04, PAL.tomato, 0, 1.15, -0.28);
}, { col: [[-0.27, 0.4, -0.3, 0.27, 0.55, 0.27], [-0.27, 0.4, -0.34, 0.27, 1.3, -0.2]] });
def('lamp_desk', 'Desk lamp', 'office', (b, v = 0) => {
  const c = [PAL.mustard, PAL.teal, PAL.char][v % 3];
  b.cyl(0.08, 0.09, 0.03, c, 0, 0, 0, 12); b.box(0.02, 0.3, 0.02, c, 0, 0.03, 0, 0, 0.35); b.box(0.02, 0.25, 0.02, c, 0.0, 0.3, 0.1, 0, -0.6); b.cone(0.08, 0.12, c, 0, 0.36, 0.22, 12, 2.3);
}, { variants: 3 });
def('globe', 'Desk globe', 'office', b => { b.cyl(0.07, 0.08, 0.03, PAL.walnut); b.cyl(0.01, 0.01, 0.06, PAL.brass, 0, 0.03, 0, 6); b.sph(0.13, PAL.denim, 0, 0.21, 0, 1, 1, 1, 12, 9); b.sph(0.131, PAL.leaf, 0.03, 0.24, 0.05, 0.6, 0.7, 0.6, 8, 6); b.torus(0.14, 0.007, PAL.brass, 0, 0.21, 0, 0, 0, 0.4, 4, 16); });
def('trophy', 'Trophy', 'office', b => { b.box(0.12, 0.05, 0.12, PAL.walnut); b.cyl(0.02, 0.03, 0.08, PAL.brass, 0, 0.05, 0, 8); b.lathe([[0, 0], [0.03, 0], [0.07, 0.06], [0.075, 0.12], [0, 0.12]], PAL.brass, 0, 0.13, 0, 12); });
def('dumbbell', 'Dumbbell', 'dorm', b => { b.cylX(0.015, 0.3, PAL.chrome, 0, 0.06, 0, 8); b.cylX(0.06, 0.05, PAL.char, -0.12, 0.06, 0, 10); b.cylX(0.06, 0.05, PAL.char, 0.12, 0.06, 0, 10); });
def('speaker', 'Speaker', 'dorm', b => { b.rbox(0.26, 0.42, 0.24, 0.02, PAL.walnut); b.cylZ(0.08, 0.01, PAL.char, 0, 0.14, 0.12, 14); b.cylZ(0.04, 0.01, PAL.char, 0, 0.32, 0.12, 12); });

// ===== garage
def('tire', 'Tire', 'garage', b => { b.torus(0.25, 0.1, PAL.rubber, 0, 0.1, 0, Math.PI / 2, 0, 0, 8, 16); b.cyl(0.16, 0.16, 0.12, PAL.slate, 0, 0.04, 0, 12); });
def('tirestack', 'Tire stack', 'garage', b => { for (let i = 0; i < 3; i++) { b.torus(0.25, 0.1, PAL.rubber, (i % 2) * 0.03, 0.1 + i * 0.2, 0, Math.PI / 2, 0, 0, 8, 16); } b.cyl(0.15, 0.15, 0.56, 0x222222, 0, 0.02, 0, 12); });
def('drum', 'Oil drum', 'garage', (b, v = 0) => {
  const c = [PAL.denim, PAL.tomato, PAL.olive][v % 3];
  b.cyl(0.29, 0.29, 0.88, c, 0, 0, 0, 16); b.torus(0.29, 0.015, new THREE.Color(c).multiplyScalar(0.8).getHex(), 0, 0.3, 0, Math.PI / 2, 0, 0, 4, 16); b.torus(0.29, 0.015, new THREE.Color(c).multiplyScalar(0.8).getHex(), 0, 0.6, 0, Math.PI / 2, 0, 0, 4, 16);
  b.cyl(0.27, 0.27, 0.01, PAL.steel, 0, 0.88, 0, 16); b.cyl(0.03, 0.03, 0.02, PAL.steel, 0.15, 0.88, 0, 8);
}, { variants: 3 });
def('gascan', 'Gas can', 'garage', b => { b.rbox(0.3, 0.32, 0.16, 0.03, PAL.red); b.box(0.2, 0.04, 0.04, PAL.char, -0.02, 0.33, 0); b.cyl(0.02, 0.025, 0.12, PAL.char, 0.12, 0.3, 0, 8, 0, -0.5); });
def('paint', 'Paint can', 'garage', (b, v = 0) => {
  const c = [PAL.teal, PAL.mustard, PAL.terra, PAL.white][v % 4];
  b.cyl(0.09, 0.09, 0.19, PAL.chrome, 0, 0, 0, 12); b.cyl(0.091, 0.091, 0.11, c, 0, 0.04, 0, 12); b.torus(0.09, 0.004, PAL.char, 0, 0.19, 0, 0, 0, 0, 3, 10, Math.PI);
}, { variants: 4 });
def('bucket', 'Bucket', 'garage', (b, v = 0) => { const c = [PAL.orange, PAL.white, PAL.denim][v % 3]; b.cyl(0.15, 0.12, 0.3, c, 0, 0, 0, 14); b.torus(0.15, 0.006, PAL.char, 0, 0.3, 0, 0, 0, 0, 3, 12, Math.PI); }, { variants: 3 });
def('toolbox', 'Toolbox', 'garage', b => { b.rbox(0.5, 0.22, 0.22, 0.02, PAL.red); b.box(0.52, 0.02, 0.23, PAL.char, 0, 0.12, 0); b.box(0.3, 0.03, 0.03, PAL.char, 0, 0.27, 0); b.box(0.02, 0.05, 0.02, PAL.char, -0.14, 0.22, 0); b.box(0.02, 0.05, 0.02, PAL.char, 0.14, 0.22, 0); });
def('toolchest', 'Tool chest', 'garage', b => {
  b.rbox(0.75, 1.0, 0.5, 0.02, PAL.red, 0, 0.08, 0); for (let i = 0; i < 6; i++) { b.box(0.7, 0.13, 0.01, 0xa52a22, 0, 0.13 + i * 0.155, 0.251); b.box(0.4, 0.02, 0.03, PAL.chrome, 0, 0.23 + i * 0.155, 0.26); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cylX(0.04, 0.03, PAL.rubber, sx * 0.3, 0.04, sz * 0.18, 8);
}, { surf: [{ y: 1.08, x0: -0.3, x1: 0.3, z0: -0.18, z1: 0.18 }] });
def('workbench', 'Workbench', 'garage', b => {
  b.box(2.0, 0.08, 0.75, PAL.pine, 0, 0.84, 0); legs4(b, 1.9, 0.7, 0.84, 0.08, PAL.oakD, 0.02); b.box(1.8, 0.04, 0.6, PAL.oakD, 0, 0.18, 0);
  b.box(2.0, 0.8, 0.03, 0xb08a5a, 0, 0.92, -0.36); for (let i = 0; i < 6; i++) b.box(0.03, 0.18, 0.02, [PAL.red, PAL.char, PAL.steel][i % 3], -0.7 + i * 0.25, 1.3, -0.34);
}, { hide: false, col: [[-1.0, 0.82, -0.38, 1.0, 0.92, 0.38], [-1.0, 0.0, -0.38, 1.0, 1.72, -0.33]], surf: [{ y: 0.92, x0: -0.9, x1: 0.9, z0: -0.28, z1: 0.3 }] });
def('shelfrack', 'Metal shelving', 'garage', (b, v = 0) => {
  const W = 1.2, D = 0.5, c = [PAL.char, PAL.slate, PAL.steel][v % 3];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.035, 1.9, 0.035, c, sx * (W / 2 - 0.02), 0, sz * (D / 2 - 0.02));
  for (let i = 0; i < 4; i++) b.box(W, 0.025, D, c, 0, 0.12 + i * 0.55, 0);
}, { variants: 3, hide: false, col: [[-0.6, 0.12, -0.25, 0.6, 0.145, 0.25], [-0.6, 0.67, -0.25, 0.6, 0.695, 0.25], [-0.6, 1.22, -0.25, 0.6, 1.245, 0.25], [-0.6, 1.77, -0.25, 0.6, 1.795, 0.25], [-0.6, 0, -0.25, -0.56, 1.9, 0.25], [0.56, 0, -0.25, 0.6, 1.9, 0.25]], surf: [{ y: 0.145, x0: -0.55, x1: 0.55, z0: -0.2, z1: 0.2 }, { y: 0.695, x0: -0.55, x1: 0.55, z0: -0.2, z1: 0.2 }, { y: 1.245, x0: -0.55, x1: 0.55, z0: -0.2, z1: 0.2 }, { y: 1.795, x0: -0.55, x1: 0.55, z0: -0.2, z1: 0.2 }] });
def('box_s', 'Small box', 'garage', b => { b.box(0.3, 0.22, 0.25, PAL.cardboard); b.box(0.3, 0.005, 0.05, PAL.kraft, 0, 0.22, 0); });
def('box_m', 'Cardboard box', 'garage', b => { b.box(0.5, 0.4, 0.4, PAL.cardboard); b.box(0.5, 0.006, 0.08, 0xd6b98a, 0, 0.4, 0); b.box(0.12, 0.08, 0.002, PAL.paper, 0.12, 0.25, 0.201); });
def('box_l', 'Big box', 'garage', b => { b.box(0.8, 0.65, 0.65, PAL.kraft); b.box(0.8, 0.008, 0.1, 0xd6b98a, 0, 0.65, 0); b.box(0.2, 0.2, 0.002, PAL.paper, -0.2, 0.3, 0.326); b.box(0.06, 0.15, 0.002, PAL.tomato, 0.25, 0.35, 0.326); });
def('mower', 'Lawn mower', 'garage', b => {
  b.rbox(0.55, 0.22, 0.6, 0.06, PAL.green, 0, 0.1, 0); b.cyl(0.12, 0.12, 0.15, PAL.char, 0, 0.3, 0.05, 12); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cylX(0.09, 0.05, PAL.rubber, sx * 0.28, 0.09, sz * 0.22, 12);
  b.box(0.03, 0.03, 0.8, PAL.char, -0.2, 0.5, -0.5, 0, 0.75); b.box(0.03, 0.03, 0.8, PAL.char, 0.2, 0.5, -0.5, 0, 0.75); b.box(0.43, 0.03, 0.03, PAL.char, 0, 0.95, -0.78);
}, { col: [[-0.32, 0, -0.35, 0.32, 0.45, 0.35]] });
def('bike', 'Bicycle', 'garage', b => {
  b.torus(0.32, 0.03, PAL.rubber, -0.55, 0.33, 0, 0, Math.PI / 2, 0, 5, 18); b.torus(0.32, 0.03, PAL.rubber, 0.55, 0.33, 0, 0, Math.PI / 2, 0, 5, 18);
  const f = PAL.teal; b.box(1.0, 0.04, 0.04, f, 0, 0.55, 0, 0, 0, 0.05); b.box(0.04, 0.5, 0.04, f, -0.1, 0.33, 0, 0, 0, 0.25); b.box(0.6, 0.04, 0.04, f, -0.3, 0.33, 0, 0, 0, -0.35); b.box(0.04, 0.5, 0.04, f, 0.5, 0.35, 0, 0, 0, -0.3);
  b.rbox(0.2, 0.05, 0.09, 0.02, PAL.char, -0.18, 0.8, 0); b.box(0.04, 0.04, 0.5, PAL.char, 0.42, 0.88, 0);
}, { col: [[-0.9, 0, -0.15, 0.9, 0.95, 0.15]] });
def('car', 'Car', 'garage', b => {
  const c = PAL.teal; b.rbox(1.8, 0.65, 4.0, 0.15, c, 0, 0.3, 0); b.rbox(1.6, 0.55, 2.1, 0.15, c, 0, 0.88, -0.2);
  b.box(1.5, 0.42, 0.05, PAL.glass, 0, 0.94, 0.85, 0, -0.45); b.box(1.5, 0.4, 0.05, PAL.glass, 0, 0.94, -1.28, 0, 0.4); b.box(0.02, 0.38, 1.7, PAL.glass, -0.81, 0.96, -0.2); b.box(0.02, 0.38, 1.7, PAL.glass, 0.81, 0.96, -0.2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.cylX(0.33, 0.25, PAL.rubber, sx * 0.82, 0.33, sz * 1.35, 14); b.cylX(0.18, 0.26, PAL.chrome, sx * 0.82, 0.33, sz * 1.35, 10); }
  b.box(0.3, 0.12, 0.04, PAL.butter, -0.6, 0.6, 2.0); b.box(0.3, 0.12, 0.04, PAL.butter, 0.6, 0.6, 2.0); b.box(1.84, 0.12, 0.12, PAL.chrome, 0, 0.3, 2.0); b.box(1.84, 0.12, 0.12, PAL.chrome, 0, 0.3, -2.0);
  b.box(0.3, 0.1, 0.04, PAL.red, -0.6, 0.65, -2.0); b.box(0.3, 0.1, 0.04, PAL.red, 0.6, 0.65, -2.0);
}, { hide: false, col: [[-0.92, 0, -2.05, 0.92, 0.95, 2.05], [-0.8, 0.9, -1.3, 0.8, 1.45, 0.9]] });
def('gnome', 'Garden gnome', 'garage', (b, v = 0) => {
  const hat = [PAL.red, PAL.teal, PAL.mustard][v % 3];
  b.cyl(0.1, 0.12, 0.18, PAL.denim, 0, 0, 0, 10); b.sph(0.1, PAL.blush, 0, 0.25, 0, 1, 1, 1, 10, 8); b.cone(0.11, 0.25, hat, 0, 0.3, 0, 10);
  b.cone(0.08, 0.14, PAL.white, 0, 0.12, 0.06, 8, Math.PI); b.sph(0.025, PAL.rose, 0, 0.26, 0.1);
}, { variants: 3 });
def('trashbin', 'Wheelie bin', 'garage', (b, v = 0) => {
  const c = [PAL.leafD, PAL.navy, PAL.char][v % 3]; b.box(0.58, 1.0, 0.7, c, 0, 0.05, 0); b.box(0.62, 0.05, 0.76, new THREE.Color(c).multiplyScalar(0.8).getHex(), 0, 1.05, 0.02); b.cylX(0.06, 0.66, PAL.rubber, 0, 0.07, -0.3, 10); b.box(0.5, 0.04, 0.04, PAL.char, 0, 1.0, -0.38);
}, { variants: 3 });
def('planter', 'Planter box', 'garage', b => { b.box(1.2, 0.4, 0.45, PAL.oakD); b.box(1.15, 0.02, 0.4, PAL.soil, 0, 0.38, 0); for (let i = 0; i < 6; i++) b.sph(0.13, i % 2 ? PAL.leaf : PAL.moss, -0.48 + i * 0.19, 0.48, (i % 2 - 0.5) * 0.08, 1, 0.9, 1, 8, 6); for (let i = 0; i < 4; i++) b.sph(0.04, [PAL.red, PAL.mustard, PAL.rose][i % 3], -0.4 + i * 0.28, 0.6, 0.05, 1, 1, 1, 6, 4); }, { hide: false });
def('bush', 'Shrub', 'decor', b => { b.sph(0.5, PAL.leafD, 0, 0.42, 0, 1, 0.85, 1, 10, 8); b.sph(0.35, PAL.leaf, 0.25, 0.6, 0.1, 1, 0.9, 1, 8, 6); b.sph(0.3, PAL.moss, -0.25, 0.55, -0.1, 1, 0.9, 1, 8, 6); }, { hide: false });
def('tree', 'Tree', 'decor', b => { b.cyl(0.12, 0.18, 1.6, PAL.walnut, 0, 0, 0, 8); b.sph(1.0, PAL.leafD, 0, 2.2, 0, 1, 0.9, 1, 10, 8); b.sph(0.75, PAL.leaf, 0.4, 2.7, 0.2, 1, 0.9, 1, 9, 6); b.sph(0.6, PAL.moss, -0.5, 2.5, -0.3, 1, 0.9, 1, 8, 6); }, { hide: false, col: [[-0.2, 0, -0.2, 0.2, 2, 0.2]] });
def('fence', 'Fence', 'decor', b => { for (let i = 0; i < 9; i++) { b.box(0.16, 1.0, 0.04, PAL.white, -0.9 + i * 0.225, 0, 0); b.cone(0.08, 0.1, PAL.white, -0.9 + i * 0.225, 1.0, 0, 4); } b.box(2.0, 0.07, 0.03, PAL.white, 0, 0.25, -0.03); b.box(2.0, 0.07, 0.03, PAL.white, 0, 0.75, -0.03); }, { hide: false });
def('checkout', 'Checkout counter', 'grocery', b => {
  b.box(2.0, 0.85, 0.7, PAL.white, 0, 0, 0); b.box(2.02, 0.05, 0.72, PAL.char, 0, 0.85, 0); b.box(1.2, 0.01, 0.5, PAL.slate, -0.35, 0.9, 0);
  b.box(0.35, 0.25, 0.3, PAL.char, 0.7, 0.9, 0); b.box(0.3, 0.2, 0.02, PAL.screen, 0.7, 1.15, -0.05, 0, -0.3); b.box(2.0, 0.12, 0.02, PAL.tomato, 0, 0.6, 0.36);
}, { hide: false, col: [[-1.0, 0, -0.36, 1.0, 0.9, 0.36]] });
def('gshelf', 'Store shelf', 'grocery', (b, v = 0) => {
  const W = 2.0, D = 0.6, c = [PAL.white, PAL.greyL][v % 2];
  b.box(W, 1.6, 0.06, c, 0, 0, 0); b.box(W, 0.1, D, PAL.char, 0, 0, 0);
  for (let i = 0; i < 4; i++) { b.box(W, 0.03, D, c, 0, 0.1 + i * 0.42, 0); b.box(W, 0.05, 0.01, PAL.tomato, 0, 0.09 + i * 0.42, D / 2); }
  b.box(0.04, 1.75, D, PAL.char, -W / 2, 0, 0); b.box(0.04, 1.75, D, PAL.char, W / 2, 0, 0); b.box(W * 0.4, 0.22, 0.03, PAL.mustard, 0, 1.75, 0);
}, { variants: 2, hide: false, col: [[-1, 0, -0.04, 1, 1.75, 0.04], [-1, 0, -0.3, 1, 0.13, 0.3], [-1, 0.52, -0.3, 1, 0.55, 0.3], [-1, 0.94, -0.3, 1, 0.97, 0.3], [-1, 1.36, -0.3, 1, 1.39, 0.3], [-1.02, 0, -0.3, -0.98, 1.75, 0.3], [0.98, 0, -0.3, 1.02, 1.75, 0.3]],
  surf: [0.13, 0.55, 0.97, 1.39].flatMap(y => [{ y, x0: -0.93, x1: 0.93, z0: 0.05, z1: 0.27 }, { y, x0: -0.93, x1: 0.93, z0: -0.27, z1: -0.05 }]) });
def('pallet', 'Pallet', 'grocery', b => { for (let i = 0; i < 5; i++) b.box(0.16, 0.025, 1.0, PAL.pine, -0.5 + i * 0.25, 0.115, 0); for (const x of [-0.5, 0, 0.5]) b.box(0.1, 0.09, 1.0, 0xc29a62, x, 0.025, 0); for (const z of [-0.45, 0, 0.45]) b.box(1.2, 0.025, 0.1, PAL.pine, 0, 0, z); }, { hide: false, col: [[-0.6, 0, -0.5, 0.6, 0.14, 0.5]], surf: [{ y: 0.14, x0: -0.5, x1: 0.5, z0: -0.4, z1: 0.4 }] });
def('sign', 'Wet floor sign', 'grocery', b => { b.box(0.3, 0.6, 0.02, PAL.yellow, 0, 0, 0.1, 0, -0.25); b.box(0.3, 0.6, 0.02, PAL.yellow, 0, 0, -0.1, 0, 0.25); b.box(0.14, 0.12, 0.002, PAL.ink, 0, 0.32, 0.18, 0, -0.25); });
def('pingpong', 'Ping pong table', 'dorm', b => { b.box(2.4, 0.05, 1.3, PAL.teal, 0, 0.72, 0); b.box(2.4, 0.006, 0.02, PAL.white, 0, 0.77, 0); b.box(0.02, 0.15, 1.36, PAL.white, 0, 0.77, 0); legs4(b, 2.2, 1.2, 0.72, 0.06, PAL.char, 0.1); }, { hide: false, col: [[-1.2, 0.7, -0.65, 1.2, 0.77, 0.65]], surf: [{ y: 0.77, x0: -1.1, x1: 1.1, z0: -0.55, z1: 0.55 }] });
def('console', 'Game console', 'dorm', b => { b.rbox(0.3, 0.07, 0.24, 0.02, PAL.white); b.box(0.28, 0.01, 0.01, PAL.sky, 0, 0.05, 0.121); b.rbox(0.13, 0.04, 0.08, 0.02, PAL.char, 0.25, 0, 0.12); });
def('easel', 'Poster board', 'dorm', b => { b.box(0.7, 0.9, 0.03, PAL.paper, 0, 0.5, 0, 0, -0.15); b.box(0.5, 0.4, 0.005, PAL.teal, 0, 0.75, 0.02, 0, -0.15); b.box(0.03, 1.4, 0.03, PAL.walnut, -0.3, 0, -0.1, 0, -0.15); b.box(0.03, 1.4, 0.03, PAL.walnut, 0.3, 0, -0.1, 0, -0.15); b.box(0.03, 1.4, 0.03, PAL.walnut, 0, 0, -0.35, 0, 0.3); }, { col: [[-0.35, 0, -0.4, 0.35, 1.4, 0.2]] });

export const PROPS = DEFS;

// ---------------------------------------------------------------- geometry cache + derived stats
const cache = new Map();
export function propGeo(id, v = 0) {
  const d = DEFS[id]; if (!d) throw new Error('no prop ' + id);
  v = d.variants ? v % d.variants : 0;
  const k = id + ':' + v;
  let g = cache.get(k);
  if (!g) {
    const b = new B(); d.build(b, v); g = b.build({ ao: !d.flat });
    g.computeBoundingBox(); cache.set(k, g);
  }
  return g;
}
// size class drives speed, jump and hit points for a disguised Shady
export const SIZES = {
  tiny: { label: 'Tiny', speed: 6.2, jump: 7.0, hp: 1 },
  small: { label: 'Small', speed: 5.4, jump: 6.0, hp: 1 },
  medium: { label: 'Medium', speed: 4.4, jump: 4.6, hp: 2 },
  large: { label: 'Large', speed: 3.4, jump: 3.4, hp: 3 },
};
// everything can be copied except scenery that is too big or not a standalone object
const NO_COPY = new Set(['car', 'tree', 'fence', 'gshelf', 'rug', 'upper']);
const infoCache = new Map();
export function propInfo(id, v = 0) {
  const d = DEFS[id]; v = d.variants ? v % d.variants : 0;
  const k = id + ':' + v; let inf = infoCache.get(k); if (inf) return inf;
  const g = propGeo(id, v), bb = g.boundingBox;
  const w = bb.max.x - bb.min.x, h = bb.max.y - bb.min.y, dd = bb.max.z - bb.min.z;
  const m = Math.max(w, h, dd);
  const size = m <= 0.36 ? 'tiny' : m <= 0.72 ? 'small' : m <= 1.35 ? 'medium' : 'large';
  const solid = d.solid !== undefined ? d.solid : !(m <= 0.36 || d.flat);
  inf = { id, v, name: d.name, cat: d.cat, w, h, d: dd, cx: (bb.max.x + bb.min.x) / 2, cz: (bb.max.z + bb.min.z) / 2, size, solid, hide: d.hide !== false && !d.flat && !d.wall && !NO_COPY.has(id), col: d.col, surf: d.surf, wall: !!d.wall, flat: !!d.flat };
  infoCache.set(k, inf); return inf;
}
