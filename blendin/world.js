// World: map builder DSL, world-space paint materials, merged geometry, ray grid, collision and navigation.
import * as THREE from './three.module.min.js';
import { paintSwatch, hashStr } from './textures.js';

// Faces: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
export const FACE_N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const FACE_KEYS = { px: 0, nx: 1, py: 2, ny: 3, pz: 4, nz: 5 };

// ---------------------------------------------------------------- world-space paint material
// Every paint texture is projected from world position (dominant normal axis, oriented so it reads correctly from the
// front). A Blok panel painted with a swatch reuses the very same material, so flush against that surface the
// pattern continues across the body. That is the whole camouflage trick.
function patchMat(mat, sw) {
  mat.userData.uTile = { value: new THREE.Vector2(sw.tile[0], sw.tile[1]) };
  mat.userData.uOrigin = { value: new THREE.Vector3(sw.origin[0], sw.origin[1], sw.origin[2]) };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTile = mat.userData.uTile; sh.uniforms.uOrigin = mat.userData.uOrigin;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW; varying vec3 vBN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 bwp = vec4(transformed, 1.0); vec3 bnn = objectNormal;
      #ifdef USE_INSTANCING
      bwp = instanceMatrix * bwp; bnn = mat3(instanceMatrix) * bnn;
      #endif
      bwp = modelMatrix * bwp; vBW = bwp.xyz; vBN = normalize(mat3(modelMatrix) * bnn);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW; varying vec3 vBN; uniform vec2 uTile; uniform vec3 uOrigin;')
      .replace('#include <map_fragment>', `
      vec3 an = abs(vBN);
      #ifdef USE_MAP
      vec3 rel = vBW - uOrigin; vec2 tuv;
      if (an.y > an.x && an.y > an.z) tuv = vec2(rel.x, -rel.z * sign(vBN.y));
      else if (an.x > an.z) tuv = vec2(-rel.z * sign(vBN.x), rel.y);
      else tuv = vec2(rel.x * sign(vBN.z), rel.y);
      diffuseColor *= texture2D(map, tuv / uTile);
      #endif
      diffuseColor.rgb *= mix(1.0, mix(0.7, 1.0, smoothstep(0.0, 0.8, vBW.y)), 1.0 - an.y);`);
  };
  mat.customProgramCacheKey = () => 'bwpaint';
  return mat;
}

export class Swatch {
  constructor(id, key, def) {
    this.id = id; this.key = key; this.def = def; this.name = def.name || key;
    this.tile = def.tile || [2, 2]; this.origin = def.origin || [0, 0, 0];
  }
  build(maxAniso) {
    if (this.mat) return;
    const st = paintSwatch(this.def, hashStr(this.key + (this.def.seed || '')));
    this.avg = st.avg; this.lab = st.lab; this.contrast = st.contrast;
    const tex = new THREE.CanvasTexture(st.canvas);
    tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = maxAniso || 4;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex = tex;
    this.mat = patchMat(new THREE.MeshLambertMaterial({ map: tex }), this);
    if (this.def.glow) { this.mat.emissive = new THREE.Color(this.def.glow); this.mat.emissiveIntensity = this.def.gi ?? 0.6; }
    this.css = `rgb(${st.avg.map(v => v | 0).join(',')})`;
  }
}

// camo similarity between two swatches (1 = identical paint)
export function swatchSim(a, b) {
  if (a === b) return 1;
  const dl = a.lab[0] - b.lab[0], da = a.lab[1] - b.lab[1], db = a.lab[2] - b.lab[2];
  const dE = Math.sqrt(dl * dl * 0.8 + da * da + db * db);
  const col = Math.max(0, 1 - dE / 45);
  const pat = 1 - Math.min(1, Math.abs(a.contrast - b.contrast) * 1.6);
  return col * (0.72 + 0.28 * pat) * (a.key === b.key ? 1 : 0.94);
}

// ---------------------------------------------------------------- builder
export class Builder {
  constructor(id) {
    this.id = id; this.swatches = []; this.byKey = new Map(); this.boxes = []; this.meshes = []; this.uniq = 0;
    this.hiderSpawn = [0, 0]; this.seekerSpawn = [0, 0, 0]; this.bounds = [-20, -20, 20, 20];
    this.env = { outdoor: true }; this.lamps = [];
    this.sw('primer', { p: 'flat', c: '#f1eee8', name: 'Primer' }); // id 0: bare Blok white
  }
  sw(key, def) { if (this.byKey.has(key)) return this.byKey.get(key); const s = new Swatch(this.swatches.length, key, def); this.swatches.push(s); this.byKey.set(key, s.id); return s.id; }
  defs(obj) { for (const k in obj) this.sw(k, obj[k]); }
  id_(k) { if (typeof k === 'number') return k; const i = this.byKey.get(k); if (i == null) throw new Error('unknown swatch ' + k + ' in ' + this.id); return i; }
  faces(sw) {
    if (typeof sw === 'string' || typeof sw === 'number') { const i = this.id_(sw); return [i, i, i, i, i, i]; }
    const side = sw.side != null ? this.id_(sw.side) : null, all = sw.all != null ? this.id_(sw.all) : side;
    const f = [all, all, sw.top != null ? this.id_(sw.top) : all, sw.bottom != null ? this.id_(sw.bottom) : all, all, all];
    for (const k in FACE_KEYS) if (sw[k] != null) f[FACE_KEYS[k]] = this.id_(sw[k]);
    return f;
  }
  // axis aligned box by min/max corners
  box(x0, y0, z0, x1, y1, z1, sw, o = {}) {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (y0 > y1) [y0, y1] = [y1, y0]; if (z0 > z1) [z0, z1] = [z1, z0];
    const b = { x0, y0, z0, x1, y1, z1, f: this.faces(sw), col: o.col !== false, ray: o.ray !== false, shape: o.shape || 'box', nav: o.nav !== false };
    this.boxes.push(b); return b;
  }
  // centered helper: (cx, cz) center, w along x, d along z, from y0 up h
  bx(cx, cz, w, d, y0, h, sw, o) { return this.box(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, sw, o); }
  cyl(cx, cz, r, y0, h, sw, o = {}) { return this.box(cx - r, y0, cz - r, cx + r, y0 + h, cz + r, sw, Object.assign({}, o, { shape: 'cyl', seg: o.seg || 12 })); }
  ball(cx, cy, cz, r, sw, o = {}) { return this.box(cx - r, cy - r, cz - r, cx + r, cy + r, cz + r, sw, Object.assign({ col: false }, o, { shape: 'sphere' })); }
  // a one-off picture on a face: frame box with the picture on the front face. facing: 'px','nx','pz','nz'
  picture(x0, y0, z0, x1, y1, z1, facing, def, frameSw, o = {}) {
    const key = this.id + ':u' + (this.uniq++);
    let w, h = y1 - y0, origin;
    if (facing === 'pz') { w = x1 - x0; origin = [x0, y0, 0]; }
    else if (facing === 'nz') { w = x1 - x0; origin = [x1, y0, 0]; }
    else if (facing === 'px') { w = z1 - z0; origin = [0, y0, z1]; }
    else { w = z1 - z0; origin = [0, y0, z0]; }
    const id = this.sw(key, Object.assign({}, def, { tile: [w, h], origin }));
    const f = { all: frameSw }; f[facing] = id;
    return this.box(x0, y0, z0, x1, y1, z1, f, o);
  }
  // a floor decal (rug, mat) seen from above: origin at min corner
  floorPic(x0, z0, x1, z1, y, def, sideSw, o = {}) {
    const key = this.id + ':u' + (this.uniq++);
    const id = this.sw(key, Object.assign({}, def, { tile: [x1 - x0, z1 - z0], origin: [x0, 0, z1] }));
    return this.box(x0, 0, z0, x1, y, z1, { all: sideSw || id, top: id }, Object.assign({ col: false }, o));
  }
}

// ---------------------------------------------------------------- geometry
function pushQuad(G, a, b, c, d, n) {
  const base = G.p.length / 3;
  for (const v of [a, b, c, d]) { G.p.push(v[0], v[1], v[2]); G.n.push(n[0], n[1], n[2]); }
  G.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
function boxFaces(b, onFace) {
  const { x0, y0, z0, x1, y1, z1 } = b;
  onFace(0, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  onFace(1, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  onFace(2, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  if (y0 > 0.001) onFace(3, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  onFace(4, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  onFace(5, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
}
function addCyl(G, b, swSide, swTop, groups) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, rx = (b.x1 - b.x0) / 2, rz = (b.z1 - b.z0) / 2, seg = b.seg || 12;
  const S = groups(swSide), T = groups(swTop);
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const base = S.p.length / 3;
    S.p.push(cx + c0 * rx, b.y0, cz + s0 * rz, cx + c1 * rx, b.y0, cz + s1 * rz, cx + c1 * rx, b.y1, cz + s1 * rz, cx + c0 * rx, b.y1, cz + s0 * rz);
    S.n.push(c0, 0, s0, c1, 0, s1, c1, 0, s1, c0, 0, s0);
    S.i.push(base, base + 2, base + 1, base, base + 3, base + 2);
    const tb = T.p.length / 3;
    T.p.push(cx, b.y1, cz, cx + c0 * rx, b.y1, cz + s0 * rz, cx + c1 * rx, b.y1, cz + s1 * rz); T.n.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    T.i.push(tb, tb + 2, tb + 1);
  }
}
function addSphere(G, b, sw, groups) {
  const g = groups(sw), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, cz = (b.z0 + b.z1) / 2, rx = (b.x1 - b.x0) / 2, ry = (b.y1 - b.y0) / 2, rz = (b.z1 - b.z0) / 2;
  const W = 10, Hh = 7, base = g.p.length / 3;
  for (let j = 0; j <= Hh; j++) for (let i = 0; i <= W; i++) {
    const th = j / Hh * Math.PI, ph = i / W * Math.PI * 2;
    const nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
    g.p.push(cx + nx * rx, cy + ny * ry, cz + nz * rz); g.n.push(nx, ny, nz);
  }
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const a = base + j * (W + 1) + i, b2 = a + W + 1;
    g.i.push(a, a + 1, b2, a + 1, b2 + 1, b2);
  }
}

export class World {
  constructor(builder, renderer) {
    const B = this.B = builder;
    this.swatches = B.swatches; this.boxes = B.boxes; this.env = B.env;
    // bushes you could otherwise climb into (planters, potted shrubs) are solid: no hiding inside the leaves
    for (const b of this.boxes) if (b.shape === 'sphere' && !b.col && b.ray && b.y0 < 1.2 && b.y1 - b.y0 > 0.6) b.col = true;
    const aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    for (const s of this.swatches) s.build(aniso);
    this.group = new THREE.Group();
    // merge geometry per swatch
    const G = new Map();
    const groups = (id) => { let g = G.get(id); if (!g) { g = { p: [], n: [], i: [] }; G.set(id, g); } return g; };
    for (const b of this.boxes) {
      if (b.hidden) continue;
      if (b.shape === 'cyl') addCyl(null, b, b.f[0], b.f[2], groups);
      else if (b.shape === 'sphere') addSphere(null, b, b.f[0], groups);
      else boxFaces(b, (fi, a, bb, c, d) => pushQuad(groups(b.f[fi]), a, bb, c, d, FACE_N[fi]));
    }
    this.meshes = [];
    for (const [id, g] of G) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
      geo.setIndex(g.p.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(g.i, 1) : new THREE.Uint16BufferAttribute(g.i, 1));
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, this.swatches[id].mat);
      m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = true;
      this.group.add(m); this.meshes.push(m);
    }
    this.buildGrid(); this.buildNav();
  }
  // -------------------------------------------------------------- spatial grid for rays + collision
  buildGrid() {
    let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
    for (const b of this.boxes) { minX = Math.min(minX, b.x0); minZ = Math.min(minZ, b.z0); maxX = Math.max(maxX, b.x1); maxZ = Math.max(maxZ, b.z1); }
    const C = this.C = 2; this.gx0 = minX - 0.01; this.gz0 = minZ - 0.01;
    this.gw = Math.ceil((maxX - this.gx0) / C) + 1; this.gh = Math.ceil((maxZ - this.gz0) / C) + 1;
    this.cells = Array.from({ length: this.gw * this.gh }, () => []);
    this.boxes.forEach((b, i) => {
      b.i = i;
      const i0 = Math.floor((b.x0 - this.gx0) / C), i1 = Math.floor((b.x1 - this.gx0) / C), j0 = Math.floor((b.z0 - this.gz0) / C), j1 = Math.floor((b.z1 - this.gz0) / C);
      for (let x = i0; x <= i1; x++) for (let z = j0; z <= j1; z++) this.cells[z * this.gw + x].push(i);
    });
    this.stamp = new Uint32Array(this.boxes.length); this.stampN = 1;
  }
  // ray vs boxes: returns {t, b, face} or null. Boxes containing the origin are ignored.
  raycast(ox, oy, oz, dx, dy, dz, maxT, filter) {
    const C = this.C; this.stampN++; if (this.stampN > 4e9) { this.stamp.fill(0); this.stampN = 1; }
    let cx = Math.floor((ox - this.gx0) / C), cz = Math.floor((oz - this.gz0) / C);
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tdx = Math.abs(dx) > 1e-9 ? C / Math.abs(dx) : 1e9, tdz = Math.abs(dz) > 1e-9 ? C / Math.abs(dz) : 1e9;
    let tmx = Math.abs(dx) > 1e-9 ? ((this.gx0 + (cx + (dx > 0 ? 1 : 0)) * C) - ox) / dx : 1e9;
    let tmz = Math.abs(dz) > 1e-9 ? ((this.gz0 + (cz + (dz > 0 ? 1 : 0)) * C) - oz) / dz : 1e9;
    let best = maxT, hit = null, tcell = 0;
    for (let guard = 0; guard < 400; guard++) {
      if (cx >= 0 && cz >= 0 && cx < this.gw && cz < this.gh) {
        const list = this.cells[cz * this.gw + cx];
        for (let k = 0; k < list.length; k++) {
          const i = list[k]; if (this.stamp[i] === this.stampN) continue; this.stamp[i] = this.stampN;
          const b = this.boxes[i]; if (!b.ray || (filter && !filter(b))) continue;
          const r = slab(b, ox, oy, oz, dx, dy, dz, best);
          if (r) { best = r.t; hit = { t: r.t, b, face: r.face }; }
        }
      } else if ((cx < 0 && stepX < 0) || (cz < 0 && stepZ < 0) || (cx >= this.gw && stepX > 0) || (cz >= this.gh && stepZ > 0)) break;
      tcell = Math.min(tmx, tmz);
      if (tcell > best) break;
      if (tmx < tmz) { tmx += tdx; cx += stepX; } else { tmz += tdz; cz += stepZ; }
    }
    return hit;
  }
  swAt(hit) { return hit ? this.swatches[hit.b.f[hit.face]] : null; }
  boxesNear(x0, z0, x1, z1, out) {
    const C = this.C; out.length = 0; this.stampN++;
    const i0 = Math.max(0, Math.floor((x0 - this.gx0) / C)), i1 = Math.min(this.gw - 1, Math.floor((x1 - this.gx0) / C));
    const j0 = Math.max(0, Math.floor((z0 - this.gz0) / C)), j1 = Math.min(this.gh - 1, Math.floor((z1 - this.gz0) / C));
    for (let x = i0; x <= i1; x++) for (let z = j0; z <= j1; z++) for (const i of this.cells[z * this.gw + x]) { if (this.stamp[i] !== this.stampN) { this.stamp[i] = this.stampN; out.push(this.boxes[i]); } }
    return out;
  }
  // -------------------------------------------------------------- character collision (vertical cylinder)
  groundAt(x, z, r, y, step = 0.4) {
    let g = 0; const near = this.boxesNear(x - r, z - r, x + r, z + r, this._tmp || (this._tmp = []));
    for (const b of near) {
      if (!b.col || b.y1 > y + step) continue;
      if (x + r * 0.7 < b.x0 || x - r * 0.7 > b.x1 || z + r * 0.7 < b.z0 || z - r * 0.7 > b.z1) continue;
      if (b.y1 > g) g = b.y1;
    }
    return g;
  }
  move(p, v, dt, r, h, out) {
    const [bx0, bz0, bx1, bz1] = this.B.bounds;
    // vertical
    v.y -= 24 * dt; if (v.y < -30) v.y = -30;
    let ny = p.y + v.y * dt;
    const g = this.groundAt(p.x, p.z, r, Math.max(p.y, ny));
    out.ground = false;
    if (ny <= g) { if (v.y <= 0) { ny = g; v.y = 0; out.ground = true; } }
    // head bump
    if (v.y > 0) {
      const near = this.boxesNear(p.x - r, p.z - r, p.x + r, p.z + r, this._tmp2 || (this._tmp2 = []));
      for (const b of near) { if (!b.col) continue; if (b.y0 >= p.y + h - 0.01 && b.y0 < ny + h && p.x + r * 0.7 > b.x0 && p.x - r * 0.7 < b.x1 && p.z + r * 0.7 > b.z0 && p.z - r * 0.7 < b.z1) { ny = b.y0 - h; v.y = 0; } }
    }
    p.y = ny;
    // horizontal
    p.x += v.x * dt; p.z += v.z * dt;
    for (let pass = 0; pass < 2; pass++) {
      const near = this.boxesNear(p.x - r - 0.1, p.z - r - 0.1, p.x + r + 0.1, p.z + r + 0.1, this._tmp3 || (this._tmp3 = []));
      for (const b of near) {
        if (!b.col || b.y1 <= p.y + 0.4 || b.y0 >= p.y + h) continue;
        const qx = Math.max(b.x0, Math.min(p.x, b.x1)), qz = Math.max(b.z0, Math.min(p.z, b.z1));
        let dx = p.x - qx, dz = p.z - qz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = r - d; p.x += dx / d * push; p.z += dz / d * push; const vn = (v.x * dx + v.z * dz) / d; if (vn < 0) { v.x -= vn * dx / d; v.z -= vn * dz / d; } }
        else { // center inside: shortest way out
          const opts = [[p.x - b.x0 + r, -1, 0], [b.x1 - p.x + r, 1, 0], [p.z - b.z0 + r, 0, -1], [b.z1 - p.z + r, 0, 1]].sort((a, c) => a[0] - c[0]);
          p.x += opts[0][1] * opts[0][0]; p.z += opts[0][2] * opts[0][0];
        }
      }
    }
    p.x = Math.max(bx0 + r, Math.min(bx1 - r, p.x)); p.z = Math.max(bz0 + r, Math.min(bz1 - r, p.z));
    // snap onto a step we walked onto
    if (out.ground || v.y <= 0) { const g2 = this.groundAt(p.x, p.z, r, p.y); if (g2 > p.y && g2 - p.y <= 0.42) { p.y = g2; v.y = 0; out.ground = true; } }
  }
  // is a standing column free (for viewpoints / spawns)?
  freeAt(x, y, z, r = 0.3, h = 1.6) {
    const near = this.boxesNear(x - r, z - r, x + r, z + r, this._tmp4 || (this._tmp4 = []));
    for (const b of near) if (b.col && b.y1 > y + 0.4 && b.y0 < y + h && x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return false;
    const [bx0, bz0, bx1, bz1] = this.B.bounds; return x > bx0 + r && x < bx1 - r && z > bz0 + r && z < bz1 - r;
  }
  // -------------------------------------------------------------- nav grid (ground level) + A*
  buildNav() {
    const [bx0, bz0, bx1, bz1] = this.B.bounds, S = this.ns = 0.5;
    this.nx0 = bx0; this.nz0 = bz0; this.nw = Math.ceil((bx1 - bx0) / S); this.nh = Math.ceil((bz1 - bz0) / S);
    const blocked = this.blocked = new Uint8Array(this.nw * this.nh);
    const r = 0.3;
    for (const b of this.boxes) {
      if (!b.col || !b.nav || b.y0 > 1.4 || b.y1 < 0.45) continue;
      const i0 = Math.max(0, Math.floor((b.x0 - r - bx0) / S)), i1 = Math.min(this.nw - 1, Math.floor((b.x1 + r - bx0) / S));
      const j0 = Math.max(0, Math.floor((b.z0 - r - bz0) / S)), j1 = Math.min(this.nh - 1, Math.floor((b.z1 + r - bz0) / S));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const cx = bx0 + (i + 0.5) * S, cz = bz0 + (j + 0.5) * S;
        if (cx > b.x0 - r && cx < b.x1 + r && cz > b.z0 - r && cz < b.z1 + r) blocked[j * this.nw + i] = 1;
      }
    }
    for (let i = 0; i < this.nw; i++) { blocked[i] = 1; blocked[(this.nh - 1) * this.nw + i] = 1; }
    for (let j = 0; j < this.nh; j++) { blocked[j * this.nw] = 1; blocked[j * this.nw + this.nw - 1] = 1; }
    // keep only the region connected to the hider spawn (no unreachable pockets)
    const reach = this.reach = new Uint8Array(this.nw * this.nh);
    const s = this.cellOf(this.B.hiderSpawn[0], this.B.hiderSpawn[1]);
    const s0 = this.nearestFree(s, true); const st = s0 >= 0 ? [s0] : []; if (s0 >= 0) reach[s0] = 1;
    while (st.length) { const c = st.pop(); const x = c % this.nw, z = (c / this.nw) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= this.nw || nz >= this.nh) continue; const n = nz * this.nw + nx; if (!blocked[n] && !reach[n]) { reach[n] = 1; st.push(n); } } }
    this.freeCells = []; for (let i = 0; i < reach.length; i++) if (reach[i]) this.freeCells.push(i);
  }
  cellOf(x, z) { const i = Math.floor((x - this.nx0) / this.ns), j = Math.floor((z - this.nz0) / this.ns); if (i < 0 || j < 0 || i >= this.nw || j >= this.nh) return -1; return j * this.nw + i; }
  cellPos(c) { return [this.nx0 + (c % this.nw + 0.5) * this.ns, this.nz0 + (((c / this.nw) | 0) + 0.5) * this.ns]; }
  nearestFree(c, any) {
    const ok = n => !this.blocked[n] && (any || this.reach[n]);
    if (c >= 0 && ok(c)) return c;
    if (c < 0) return -1;
    const x0 = c % this.nw, z0 = (c / this.nw) | 0;
    for (let r = 1; r < 12; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = x0 + dx, z = z0 + dz; if (x < 0 || z < 0 || x >= this.nw || z >= this.nh) continue;
      const n = z * this.nw + x; if (ok(n)) return n;
    }
    return -1;
  }
  lineFree(a, b) { // grid LOS between two cells
    let [x0, z0] = [a % this.nw, (a / this.nw) | 0], [x1, z1] = [b % this.nw, (b / this.nw) | 0];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) * 2 + 1;
    for (let k = 0; k <= n; k++) { const t = k / n; const x = Math.round(x0 + (x1 - x0) * t), z = Math.round(z0 + (z1 - z0) * t); const c = z * this.nw + x; if (this.blocked[c] || !this.reach[c]) return false; }
    return true;
  }
  path(ax, az, bx, bz) {
    const s = this.nearestFree(this.cellOf(ax, az)), g = this.nearestFree(this.cellOf(bx, bz));
    if (s < 0 || g < 0) return null;
    if (s === g) return [[bx, bz]];
    const N = this.nw * this.nh; const gS = this.gS || (this.gS = new Float32Array(N)); const from = this.from || (this.from = new Int32Array(N)); const seen = this.seen || (this.seen = new Uint32Array(N)); this.seenN = (this.seenN || 0) + 1;
    const W = this.nw, gx = g % W, gz = (g / W) | 0;
    const h = c => { const dx = Math.abs(c % W - gx), dz = Math.abs(((c / W) | 0) - gz); return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz); };
    const heap = [[h(s), s]]; seen[s] = this.seenN; gS[s] = 0; from[s] = -1;
    const closed = this.closed || (this.closed = new Uint32Array(N));
    let found = false, it = 0;
    while (heap.length && it++ < 30000) {
      const [, c] = hpop(heap); if (c === g) { found = true; break; }
      if (closed[c] === this.seenN) continue; closed[c] = this.seenN;
      const x = c % W, z = (c / W) | 0;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue; const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= W || nz >= this.nh) continue;
        const n = nz * W + nx; if (this.blocked[n] || !this.reach[n]) continue;
        if (dx && dz && (this.blocked[z * W + nx] || this.blocked[nz * W + x])) continue;
        const ng = gS[c] + (dx && dz ? 1.4142 : 1);
        if (seen[n] !== this.seenN || ng < gS[n]) { seen[n] = this.seenN; gS[n] = ng; from[n] = c; hpush(heap, [ng + h(n), n]); }
      }
    }
    if (!found) return null;
    const cells = []; for (let c = g; c !== -1; c = from[c]) cells.push(c); cells.reverse();
    // string pulling
    const out = []; let i = 0;
    while (i < cells.length - 1) { let j = cells.length - 1; while (j > i + 1 && !this.lineFree(cells[i], cells[j])) j--; out.push(this.cellPos(cells[j])); i = j; }
    if (out.length) out[out.length - 1] = [bx, bz];
    return out;
  }
  randomFree(R = Math.random) { const c = this.freeCells[Math.floor(R() * this.freeCells.length)]; return this.cellPos(c); }
}
function hpush(h, v) { h.push(v); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
function hpop(h) { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break;[h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; }

function slab(b, ox, oy, oz, dx, dy, dz, maxT) {
  let tmin = -1e9, tmax = 1e9, face = -1;
  // x
  if (Math.abs(dx) < 1e-9) { if (ox < b.x0 || ox > b.x1) return null; }
  else { let t1 = (b.x0 - ox) / dx, t2 = (b.x1 - ox) / dx, f = dx > 0 ? 1 : 0; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } if (t1 > tmin) { tmin = t1; face = f; } if (t2 < tmax) tmax = t2; }
  if (Math.abs(dy) < 1e-9) { if (oy < b.y0 || oy > b.y1) return null; }
  else { let t1 = (b.y0 - oy) / dy, t2 = (b.y1 - oy) / dy, f = dy > 0 ? 3 : 2; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } if (t1 > tmin) { tmin = t1; face = f; } if (t2 < tmax) tmax = t2; }
  if (Math.abs(dz) < 1e-9) { if (oz < b.z0 || oz > b.z1) return null; }
  else { let t1 = (b.z0 - oz) / dz, t2 = (b.z1 - oz) / dz, f = dz > 0 ? 5 : 4; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } if (t1 > tmin) { tmin = t1; face = f; } if (t2 < tmax) tmax = t2; }
  if (tmax < tmin || tmax < 0 || tmin > maxT) return null;
  if (b.shape === 'box') { if (tmin < 0) return null; return { t: tmin, face }; }
  // round shapes: exact hit inside the bounding box (so you can not hide in the empty corners of a bush's box)
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, rx = (b.x1 - b.x0) / 2 || 1e-6, rz = (b.z1 - b.z0) / 2 || 1e-6;
  const px = (ox - cx) / rx, pz = (oz - cz) / rz, qx = dx / rx, qz = dz / rz;
  if (b.shape === 'sphere') {
    const cy = (b.y0 + b.y1) / 2, ry = (b.y1 - b.y0) / 2 || 1e-6, py = (oy - cy) / ry, qy = dy / ry;
    const A = qx * qx + qy * qy + qz * qz, B = 2 * (px * qx + py * qy + pz * qz), C = px * px + py * py + pz * pz - 1;
    if (C < 0) return null; // origin inside
    const D = B * B - 4 * A * C; if (D < 0) return null;
    const t = (-B - Math.sqrt(D)) / (2 * A); if (t < 0 || t > maxT) return null;
    const nx = (px + qx * t) / rx, ny = (py + qy * t) / ry, nz = (pz + qz * t) / rz, ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    return { t, face: ay >= ax && ay >= az ? (ny > 0 ? 2 : 3) : ax >= az ? (nx > 0 ? 0 : 1) : (nz > 0 ? 4 : 5) };
  }
  // vertical cylinder
  const inside = px * px + pz * pz <= 1 && oy >= b.y0 && oy <= b.y1; if (inside) return null;
  let best = 1e9, bf = -1;
  const A = qx * qx + qz * qz;
  if (A > 1e-12) {
    const B = 2 * (px * qx + pz * qz), C = px * px + pz * pz - 1, D = B * B - 4 * A * C;
    if (D >= 0) { const t = (-B - Math.sqrt(D)) / (2 * A); const y = oy + dy * t; if (t >= 0 && y >= b.y0 && y <= b.y1) { best = t; const hx = px + qx * t, hz = pz + qz * t; bf = Math.abs(hx) >= Math.abs(hz) ? (hx > 0 ? 0 : 1) : (hz > 0 ? 4 : 5); } }
  }
  if (Math.abs(dy) > 1e-9) for (const [yy, f] of [[b.y1, 2], [b.y0, 3]]) {
    const t = (yy - oy) / dy; if (t < 0 || t >= best) continue;
    const hx = px + qx * t, hz = pz + qz * t; if (hx * hx + hz * hz <= 1) { best = t; bf = f; }
  }
  if (bf < 0 || best > maxT) return null;
  return { t: best, face: bf };
}