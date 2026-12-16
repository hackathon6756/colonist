// Lamp Shady: turns a map description into merged meshes, colliders and a prop index.
import * as THREE from './three.module.min.js';
import { propGeo, propInfo, mergeGeos, B, PAL } from './props.js';

export const WALL_H = 2.7, WALL_T = 0.16;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();

// seeded rng
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// ------------------------------------------------------------------ map builder used by maps.js
export class MapBuilder {
  constructor(seed) {
    this.r = rng(seed); this.floors = []; this.walls = []; this.props = []; this.extra = []; this.rooms = []; this.windows = [];
    this.bounds = [0, 0, 10, 10]; this.spawnH = [5, 5]; this.spawnS = [5, 5]; this.ground = 0x8fa36a; this.outside = []; this.wallTop = PAL.char;
  }
  rand(a = 1, b) { const r = this.r(); return b == null ? r * a : a + r * (b - a); }
  pick(a) { return a[Math.floor(this.r() * a.length)]; }
  room(name, x0, z0, x1, z1) { this.rooms.push({ name, x0, z0, x1, z1 }); }
  // floor kinds: planks, tiles, carpet, concrete, check
  floor(x0, z0, x1, z1, kind, c1, c2) { this.floors.push({ x0, z0, x1, z1, kind, c1, c2 }); }
  // axis-aligned wall; holes: [{at, w, kind:'door'|'window'}] at = distance from start
  wall(x0, z0, x1, z1, color, holes = [], opts = {}) { this.walls.push({ x0, z0, x1, z1, color, holes, h: opts.h || WALL_H, trim: opts.trim ?? PAL.white, low: !!opts.low }); }
  put(id, x, z, ry = 0, v = 0, y = 0) {
    const inf = propInfo(id, v);
    const p = { id, v: inf.v, x, y, z, ry, i: this.props.length };
    this.props.push(p); return p;
  }
  // world position of a local point on a placed prop
  local(p, lx, lz) { const c = Math.cos(p.ry), s = Math.sin(p.ry); return [p.x + lx * c + lz * s, p.z - lx * s + lz * c]; }
  // place an item on surface k of placed prop p at normalized u,w (0..1) across the surface
  on(p, k, id, u, w, ry = 0, v = 0) {
    const sf = propInfo(p.id, p.v).surf[k];
    const lx = sf.x0 + (sf.x1 - sf.x0) * u, lz = sf.z0 + (sf.z1 - sf.z0) * w;
    const [x, z] = this.local(p, lx, lz);
    return this.put(id, x, z, p.ry + ry, v, p.y + sf.y);
  }
  // fill surface k with a row (or rows) of items picked from ids; gap in metres
  fill(p, k, ids, opts = {}) {
    const sf = propInfo(p.id, p.v).surf[k]; const out = [];
    const len = sf.x1 - sf.x0, depth = sf.z1 - sf.z0;
    const rows = opts.rows || 1, gap = opts.gap ?? 0.03, skip = opts.skip || 0;
    for (let r = 0; r < rows; r++) {
      let x = 0; const id0 = Array.isArray(ids) ? ids : [ids];
      let id = opts.same ? id0[Math.floor(this.r() * id0.length)] : null, v = opts.v ?? Math.floor(this.r() * 6);
      while (x < len) {
        const cid = id || id0[Math.floor(this.r() * id0.length)];
        const inf = propInfo(cid, v); const w = (opts.turn ? inf.d : inf.w);
        if (x + w > len) break;
        if (this.r() >= skip) {
          const lz = rows === 1 ? (sf.z0 + sf.z1) / 2 + (opts.dz || 0) : sf.z0 + depth * (r + 0.5) / rows;
          const [wx, wz] = this.local(p, sf.x0 + x + w / 2, lz);
          out.push(this.put(cid, wx, wz, p.ry + (opts.turn ? Math.PI / 2 : 0) + (opts.jitter ? (this.r() - 0.5) * opts.jitter : 0), v, p.y + sf.y));
        }
        x += w + gap;
        if (!opts.same && opts.mix) v = Math.floor(this.r() * 6);
      }
    }
    return out;
  }
  // scatter n items of ids within a rectangle on the floor (or at height y), avoiding the given props' footprints
  scatter(ids, x0, z0, x1, z1, n, opts = {}) {
    const out = [];
    for (let k = 0, tries = 0; k < n && tries < n * 30; tries++) {
      const id = Array.isArray(ids) ? ids[Math.floor(this.r() * ids.length)] : ids, v = Math.floor(this.r() * 6);
      const inf = propInfo(id, v); const x = this.rand(x0, x1), z = this.rand(z0, z1);
      const rad = Math.max(inf.w, inf.d) / 2 + 0.05;
      if (this.blocked(x, z, rad, opts.y || 0)) continue;
      out.push(this.put(id, x, z, opts.ry != null ? opts.ry : this.rand(0, Math.PI * 2), v, opts.y || 0)); k++;
    }
    return out;
  }
  blocked(x, z, rad, y = 0) {
    for (const p of this.props) {
      const inf = propInfo(p.id, p.v); if (inf.flat || inf.wall) continue;
      if (p.y > y + 0.05 && y < 0.05) { /* above floor items still block footprint if low */ if (p.y > 1.0) continue; }
      const r2 = Math.max(inf.w, inf.d) / 2;
      if (Math.abs(p.x - x) < rad + r2 && Math.abs(p.z - z) < rad + r2 && Math.abs(p.y - y) < 0.5) return true;
    }
    return false;
  }
}

// ------------------------------------------------------------------ the built world
export class World {
  constructor(map) {
    const M = new MapBuilder(map.seed || 7);
    map.build(M);
    this.map = map; this.M = M; this.props = M.props; this.rooms = M.rooms; this.bounds = M.bounds;
    this.cols = []; // [x0,y0,z0,x1,y1,z1, kind(0 wall,1 prop), propIndex]
    this.grid = new Map(); this.cell = 1.0;
    this.group = new THREE.Group();
    this.infos = this.props.map(p => propInfo(p.id, p.v));
    this.cand = []; // prop indices that can be zapped / copied
    this.pgrid = new Map(); // prop index grid (2 m)
    this._build();
  }
  _key(ix, iz) { return ix * 4096 + iz; }
  addCol(x0, y0, z0, x1, y1, z1, kind, pi = -1) {
    const i = this.cols.length; this.cols.push([x0, y0, z0, x1, y1, z1, kind, pi]);
    const c = this.cell;
    for (let ix = Math.floor(x0 / c); ix <= Math.floor(x1 / c); ix++) for (let iz = Math.floor(z0 / c); iz <= Math.floor(z1 / c); iz++) {
      const k = this._key(ix + 512, iz + 512); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(i);
    }
  }
  colsNear(x0, z0, x1, z1, out) {
    out.length = 0; const c = this.cell; const seen = this._seen || (this._seen = new Uint32Array(65536)); this._stamp = (this._stamp || 0) + 1; const st = this._stamp;
    if (this.cols.length > seen.length) this._seen = new Uint32Array(this.cols.length * 2);
    for (let ix = Math.floor(x0 / c); ix <= Math.floor(x1 / c); ix++) for (let iz = Math.floor(z0 / c); iz <= Math.floor(z1 / c); iz++) {
      const a = this.grid.get(this._key(ix + 512, iz + 512)); if (!a) continue;
      for (const i of a) if (this._seen[i] !== st) { this._seen[i] = st; out.push(i); }
    }
    return out;
  }
  _build() {
    const M = this.M;
    const staticParts = [], shadowQuads = [];
    // ---- floors
    for (const f of M.floors) staticParts.push(floorGeo(f, M));
    // outside ground
    {
      const [bx0, bz0, bx1, bz1] = M.bounds, pad = 40;
      const g = new B(); g.box(bx1 - bx0 + pad * 2, 0.1, bz1 - bz0 + pad * 2, M.ground, (bx0 + bx1) / 2, -0.14, (bz0 + bz1) / 2);
      staticParts.push(g.build({ ao: false }));
    }
    // ---- walls
    for (const w of M.walls) this._wall(w, staticParts);
    // ---- props
    const chunks = new Map(), CH = 8;
    this.props.forEach((p, i) => {
      const inf = this.infos[i];
      const geo = propGeo(p.id, p.v).clone();
      _m.makeRotationY(p.ry); _m.setPosition(p.x, p.y, p.z); geo.applyMatrix4(_m);
      const k = Math.floor(p.x / CH) * 100 + Math.floor(p.z / CH);
      let a = chunks.get(k); if (!a) chunks.set(k, a = []); a.push(geo);
      // colliders
      if (inf.solid) {
        const list = inf.col || [[-inf.w / 2 + inf.cx, 0, -inf.d / 2 + inf.cz, inf.w / 2 + inf.cx, inf.h, inf.d / 2 + inf.cz]];
        for (const c of list) {
          const [ax0, az0] = rot2(c[0], c[2], p.ry), [ax1, az1] = rot2(c[3], c[5], p.ry), [ax2, az2] = rot2(c[0], c[5], p.ry), [ax3, az3] = rot2(c[3], c[2], p.ry);
          this.addCol(p.x + Math.min(ax0, ax1, ax2, ax3), p.y + c[1], p.z + Math.min(az0, az1, az2, az3), p.x + Math.max(ax0, ax1, ax2, ax3), p.y + c[4], p.z + Math.max(az0, az1, az2, az3), 1, i);
        }
      }
      if (!inf.flat && !inf.wall) shadowQuads.push([p.x + rot2(inf.cx, inf.cz, p.ry)[0], p.y, p.z + rot2(inf.cx, inf.cz, p.ry)[1], inf.w + 0.22, inf.d + 0.22, p.ry, inf.h]);
      const [bx0, bz0, bx1, bz1] = M.bounds;
      if (inf.hide && p.x > bx0 && p.x < bx1 && p.z > bz0 && p.z < bz1) {
        this.cand.push(i);
        const k2 = this._key(Math.floor(p.x / 2) + 512, Math.floor(p.z / 2) + 512); let b = this.pgrid.get(k2); if (!b) this.pgrid.set(k2, b = []); b.push(i);
      }
    });
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const sm = new THREE.Mesh(mergeGeos(staticParts), this.mat); sm.receiveShadow = true; sm.castShadow = true; sm.matrixAutoUpdate = false; this.group.add(sm); this.staticMesh = sm;
    this.chunkMeshes = [];
    for (const list of chunks.values()) {
      const m = new THREE.Mesh(mergeGeos(list), this.mat); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false;
      m.geometry.computeBoundingSphere(); this.group.add(m); this.chunkMeshes.push(m);
    }
    // ---- blob shadows (one merged transparent mesh)
    this.shadowTex = blobTex();
    const sq = [];
    for (const [x, y, z, w, d, ry, h] of shadowQuads) {
      const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.rotateY(ry); g.translate(x, y + 0.006 + Math.min(0.004, h * 0.001), z); sq.push(g.toNonIndexed());
    }
    if (sq.length) {
      const sg = mergeGeos(sq); sg.deleteAttribute('color');
      // uvs: rebuild per quad
      const uv = new Float32Array(sg.attributes.position.count * 2); const base = [0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1];
      for (let q = 0; q < sq.length; q++) uv.set(base, q * 12);
      sg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      this.shadowMat = new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
      const sh = new THREE.Mesh(sg, this.shadowMat); sh.renderOrder = 1; sh.matrixAutoUpdate = false; this.group.add(sh); this.blobMesh = sh;
    }
    // ---- windows: bright glass panes
    if (M.windows.length) {
      const gl = []; for (const w of M.windows) { const g = new THREE.BoxGeometry(w[3], w[4], w[5]); g.translate(w[0], w[1], w[2]); gl.push(g.toNonIndexed()); }
      const wg = mergeGeos(gl); wg.deleteAttribute('color');
      const wm = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: 0xdff0f4 })); wm.matrixAutoUpdate = false; this.group.add(wm);
    }
    this.group.updateMatrixWorld(true);
    // bounds as invisible walls
    const [bx0, bz0, bx1, bz1] = M.bounds;
    this.addCol(bx0 - 1, -1, bz0 - 1, bx1 + 1, 6, bz0, 0); this.addCol(bx0 - 1, -1, bz1, bx1 + 1, 6, bz1 + 1, 0);
    this.addCol(bx0 - 1, -1, bz0, bx0, 6, bz1, 0); this.addCol(bx1, -1, bz0, bx1 + 1, 6, bz1, 0);
  }
  _wall(w, parts) {
    const horiz = Math.abs(w.z1 - w.z0) < 1e-6; const len = horiz ? Math.abs(w.x1 - w.x0) : Math.abs(w.z1 - w.z0);
    const sx = horiz ? Math.min(w.x0, w.x1) : w.x0, sz = horiz ? w.z0 : Math.min(w.z0, w.z1);
    const holes = w.holes.slice().sort((a, b) => a.at - b.at);
    const segs = []; let t = 0;
    for (const h of holes) { const a = h.at - h.w / 2, b = h.at + h.w / 2; if (a > t) segs.push([t, a, 0, w.h]); const lo = h.kind === 'window' ? (h.lo ?? 0.95) : 0, hi = h.kind === 'window' ? (h.hi ?? 2.05) : 2.15; if (lo > 0) segs.push([a, b, 0, lo]); if (hi < w.h) segs.push([a, b, hi, w.h]); t = b; h._lo = lo; h._hi = hi; }
    if (t < len) segs.push([t, len, 0, w.h]);
    const g = new B(); const T = WALL_T;
    const dark = new THREE.Color(w.color).multiplyScalar(0.82).getHex();
    for (const [a, b, y0, y1] of segs) {
      const L = b - a, cx = horiz ? sx + (a + b) / 2 : sx, cz = horiz ? sz : sz + (a + b) / 2;
      const W = horiz ? L : T, D = horiz ? T : L;
      // lower band darker (fake AO), upper band base colour
      if (y0 < 0.5) { g.box(W, Math.min(y1, 0.5) - y0, D, dark, cx, y0, cz); if (y1 > 0.5) g.box(W, y1 - 0.5, D, w.color, cx, 0.5, cz); }
      else g.box(W, y1 - y0, D, w.color, cx, y0, cz);
      if (y1 >= w.h - 1e-3) g.box(W + (horiz ? 0 : 0.01), 0.04, D + (horiz ? 0.01 : 0), this.M.wallTop, cx, w.h, cz);
      if (y0 === 0 && !w.low) g.box(horiz ? L : T + 0.04, 0.12, horiz ? T + 0.04 : L, w.trim, cx, 0, cz);
      this.addCol(cx - W / 2, y0, cz - D / 2, cx + W / 2, y1, cz + D / 2, 0);
    }
    // frames and glass for openings
    for (const h of holes) {
      const cx = horiz ? sx + h.at : sx, cz = horiz ? sz : sz + h.at;
      const fw = 0.07, T2 = T + 0.06;
      const W = horiz ? h.w : T2, D = horiz ? T2 : h.w;
      // side posts
      for (const s of [-1, 1]) { const px = horiz ? cx + s * (h.w / 2 - fw / 2) : cx, pz = horiz ? cz : cz + s * (h.w / 2 - fw / 2); g.box(horiz ? fw : T2, h._hi - h._lo, horiz ? T2 : fw, w.trim, px, h._lo, pz); }
      g.box(W, fw, D, w.trim, cx, h._hi - fw, cz);
      if (h.kind === 'window') {
        g.box(horiz ? h.w + 0.1 : T2 + 0.08, 0.05, horiz ? T2 + 0.08 : h.w + 0.1, w.trim, cx, h._lo - 0.02, cz);
        g.box(horiz ? 0.04 : T2, h._hi - h._lo, horiz ? T2 : 0.04, w.trim, cx, h._lo, cz);
        this.M.windows.push([cx, (h._lo + h._hi) / 2, cz, horiz ? h.w - 0.1 : 0.03, h._hi - h._lo - 0.1, horiz ? 0.03 : h.w - 0.1]);
        this.addCol(cx - W / 2, h._lo, cz - D / 2, cx + W / 2, h._hi, cz + D / 2, 0);
      }
    }
    parts.push(g.build({ ao: false }));
  }
  // ---------------------------------------------------------------- physics
  // body: {x,y,z,hx,hz,h,vy,ground}; moves by (dx,dz) and integrates vy. Returns true if blocked horizontally.
  moveBody(b, dx, dz, dt, g = 20) {
    const out = this._tmp || (this._tmp = []);
    let blocked = false;
    // horizontal x
    if (dx) { b.x += dx; if (this._resolve(b, 0, dx, out)) blocked = true; }
    if (dz) { b.z += dz; if (this._resolve(b, 2, dz, out)) blocked = true; }
    // vertical
    b.vy -= g * dt; if (b.vy < -18) b.vy = -18;
    const y0 = b.y; b.y += b.vy * dt; b.ground = false;
    if (b.y <= 0) { b.y = 0; b.vy = 0; b.ground = true; }
    this.colsNear(b.x - b.hx, b.z - b.hz, b.x + b.hx, b.z + b.hz, out);
    for (const i of out) {
      const c = this.cols[i];
      if (b.x + b.hx <= c[0] || b.x - b.hx >= c[3] || b.z + b.hz <= c[2] || b.z - b.hz >= c[5]) continue;
      if (b.y + b.h <= c[1] || b.y >= c[4]) continue;
      if (b.vy <= 0 && y0 >= c[4] - 0.08) { b.y = c[4]; b.vy = 0; b.ground = true; }
      else if (b.vy > 0 && y0 + b.h <= c[1] + 0.05) { b.y = c[1] - b.h; b.vy = 0; }
    }
    return blocked;
  }
  _resolve(b, axis, d, out) {
    this.colsNear(b.x - b.hx, b.z - b.hz, b.x + b.hx, b.z + b.hz, out);
    let hit = false;
    for (const i of out) {
      const c = this.cols[i];
      if (b.x + b.hx <= c[0] || b.x - b.hx >= c[3] || b.z + b.hz <= c[2] || b.z - b.hz >= c[5]) continue;
      if (b.y + b.h <= c[1] + 0.001 || b.y >= c[4] - 0.001) continue;
      // tiny ledge: step up onto it
      if (c[4] - b.y <= 0.13 && c[7] >= 0 && !this._overlapAt(b, c[4], out, i)) { b.y = c[4]; continue; }
      hit = true;
      if (axis === 0) b.x = d > 0 ? c[0] - b.hx - 1e-4 : c[3] + b.hx + 1e-4;
      else b.z = d > 0 ? c[2] - b.hz - 1e-4 : c[5] + b.hz + 1e-4;
    }
    return hit;
  }
  _overlapAt(b, y, list, skip) {
    for (const j of list) { if (j === skip) continue; const c = this.cols[j]; if (b.x + b.hx <= c[0] || b.x - b.hx >= c[3] || b.z + b.hz <= c[2] || b.z - b.hz >= c[5]) continue; if (y + b.h <= c[1] || y >= c[4]) continue; return true; }
    return false;
  }
  // push a body out of anything it overlaps (after a shape change or rotation)
  unstick(b) {
    const out = this._tmp || (this._tmp = []);
    for (let it = 0; it < 6; it++) {
      this.colsNear(b.x - b.hx, b.z - b.hz, b.x + b.hx, b.z + b.hz, out); let moved = false;
      for (const i of out) {
        const c = this.cols[i];
        if (b.x + b.hx <= c[0] || b.x - b.hx >= c[3] || b.z + b.hz <= c[2] || b.z - b.hz >= c[5]) continue;
        if (b.y + b.h <= c[1] + 0.001 || b.y >= c[4] - 0.001) continue;
        const pen = [b.x + b.hx - c[0], c[3] - (b.x - b.hx), b.z + b.hz - c[2], c[5] - (b.z - b.hz), c[4] - b.y];
        let k = 0; for (let j = 1; j < 5; j++) if (pen[j] < pen[k]) k = j;
        if (k === 0) b.x -= pen[0] + 1e-3; else if (k === 1) b.x += pen[1] + 1e-3; else if (k === 2) b.z -= pen[2] + 1e-3; else if (k === 3) b.z += pen[3] + 1e-3; else b.y = c[4];
        moved = true;
      }
      if (!moved) break;
    }
  }
  overlaps(b) {
    const out = this._tmp2 || (this._tmp2 = []);
    this.colsNear(b.x - b.hx, b.z - b.hz, b.x + b.hx, b.z + b.hz, out);
    for (const i of out) { const c = this.cols[i]; if (b.x + b.hx <= c[0] || b.x - b.hx >= c[3] || b.z + b.hz <= c[2] || b.z - b.hz >= c[5]) continue; if (b.y + b.h <= c[1] + 0.001 || b.y >= c[4] - 0.001) continue; return true; }
    return false;
  }
  // ray vs walls (kind 0) only; returns distance or maxT
  rayWalls(ox, oy, oz, dx, dy, dz, maxT, propsToo = false) {
    const out = this._tmp3 || (this._tmp3 = []);
    const ex = ox + dx * maxT, ez = oz + dz * maxT;
    this.colsNear(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez), out);
    let best = maxT;
    for (const i of out) {
      const c = this.cols[i]; if (c[6] !== 0 && (!propsToo || c[4] - c[1] < 0.3)) continue;
      if (propsToo && c[6] === 1 && ox > c[0] && ox < c[3] && oy > c[1] && oy < c[4] && oz > c[2] && oz < c[5]) continue;
      const t = rayBox(ox, oy, oz, dx, dy, dz, c); if (t >= 0 && t < best) best = t;
    }
    return best;
  }
  propsNear(x, z, r, out = []) {
    out.length = 0;
    for (let ix = Math.floor((x - r) / 2); ix <= Math.floor((x + r) / 2); ix++) for (let iz = Math.floor((z - r) / 2); iz <= Math.floor((z + r) / 2); iz++) {
      const a = this.pgrid.get(this._key(ix + 512, iz + 512)); if (a) for (const i of a) out.push(i);
    }
    return out;
  }
  // world-space centre of prop i
  propCenter(i) { const p = this.props[i], inf = this.infos[i]; const [ox, oz] = rot2(inf.cx, inf.cz, p.ry); return [p.x + ox, p.y + inf.h / 2, p.z + oz]; }
  roomAt(x, z) { for (const r of this.rooms) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r; return null; }
}

export function rot2(x, z, ry) { const c = Math.cos(ry), s = Math.sin(ry); return [x * c + z * s, -x * s + z * c]; }
function rayBox(ox, oy, oz, dx, dy, dz, c) {
  let t0 = -Infinity, t1 = Infinity;
  const o = [ox, oy, oz], d = [dx, dy, dz];
  for (let a = 0; a < 3; a++) {
    const lo = c[a], hi = c[a + 3];
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) return -1; continue; }
    let ta = (lo - o[a]) / d[a], tb = (hi - o[a]) / d[a]; if (ta > tb) { const t = ta; ta = tb; tb = t; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return -1;
  }
  if (t1 < 0) return -1; return t0 >= 0 ? t0 : 0;
}

// ------------------------------------------------------------------ floors
function floorGeo(f, M) {
  const g = new B(); const W = f.x1 - f.x0, D = f.z1 - f.z0; const r = M.r;
  const shade = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex();
  if (f.kind === 'planks') {
    const pw = 0.22; let row = 0;
    for (let x = f.x0; x < f.x1 - 1e-3; x += pw, row++) {
      const w = Math.min(pw, f.x1 - x); let z = f.z0 - (row % 3) * 0.4;
      while (z < f.z1) { const L = 1.0 + r() * 0.6; const za = Math.max(z, f.z0), zb = Math.min(z + L, f.z1); if (zb > za) g.box(w - 0.008, 0.02, zb - za - 0.008, shade(f.c1, 0.9 + r() * 0.16), x + w / 2, -0.02, (za + zb) / 2); z += L; }
    }
    g.box(W, 0.015, D, shade(f.c1, 0.55), (f.x0 + f.x1) / 2, -0.035, (f.z0 + f.z1) / 2);
  } else if (f.kind === 'tiles' || f.kind === 'check') {
    const s = f.kind === 'check' ? 0.5 : 0.6;
    for (let x = f.x0, i = 0; x < f.x1 - 1e-3; x += s, i++) for (let z = f.z0, j = 0; z < f.z1 - 1e-3; z += s, j++) {
      const w = Math.min(s, f.x1 - x), d = Math.min(s, f.z1 - z);
      const c = f.kind === 'check' ? ((i + j) % 2 ? f.c2 : f.c1) : shade(f.c1, 0.95 + r() * 0.08);
      g.box(w - 0.012, 0.02, d - 0.012, c, x + w / 2, -0.02, z + d / 2);
    }
    g.box(W, 0.015, D, shade(f.c2 ?? f.c1, 0.6), (f.x0 + f.x1) / 2, -0.035, (f.z0 + f.z1) / 2);
  } else if (f.kind === 'carpet') {
    const s = 1.0;
    for (let x = f.x0; x < f.x1 - 1e-3; x += s) for (let z = f.z0; z < f.z1 - 1e-3; z += s) { const w = Math.min(s, f.x1 - x), d = Math.min(s, f.z1 - z); g.box(w, 0.02, d, shade(f.c1, 0.96 + r() * 0.06), x + w / 2, -0.02, z + d / 2); }
  } else { // concrete with seams
    const s = 2.0;
    for (let x = f.x0; x < f.x1 - 1e-3; x += s) for (let z = f.z0; z < f.z1 - 1e-3; z += s) { const w = Math.min(s, f.x1 - x), d = Math.min(s, f.z1 - z); g.box(w - 0.02, 0.02, d - 0.02, shade(f.c1, 0.94 + r() * 0.1), x + w / 2, -0.02, z + d / 2); }
    g.box(W, 0.015, D, shade(f.c1, 0.6), (f.x0 + f.x1) / 2, -0.035, (f.z0 + f.z1) / 2);
  }
  return g.build({ ao: false });
}

export function blobTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(30,20,10,.85)'); gr.addColorStop(0.55, 'rgba(30,20,10,.45)'); gr.addColorStop(1, 'rgba(30,20,10,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
