// Toss Up physics: a small Verlet particle world with kinematic boxes and cylinders.
// Characters are a handful of particles held together by distance constraints.

export const G = 24;           // gravity, m/s^2 (a bit snappier than real life)
export const SUB = 2;          // substeps per tick
export const TICK = 1 / 60;
export const SDT = TICK / SUB;

// Seedable RNG for everything that affects the simulation, so a match plays out the same
// no matter how often the screen redraws (render effects keep using Math.random).
export let rand = Math.random;
export function seedRand(seed) {
  let a = seed >>> 0;
  rand = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- tiny 3x3 rotation helpers (row-major, world = M * local + p) ----------
export const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
export function rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
export function rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
export function mul3(a, b) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
// local -> world direction
function mv(m, x, y, z, o) { o[0] = m[0] * x + m[1] * y + m[2] * z; o[1] = m[3] * x + m[4] * y + m[5] * z; o[2] = m[6] * x + m[7] * y + m[8] * z; return o; }
// world -> local direction (transpose)
function mtv(m, x, y, z, o) { o[0] = m[0] * x + m[3] * y + m[6] * z; o[1] = m[1] * x + m[4] * y + m[7] * z; o[2] = m[2] * x + m[5] * y + m[8] * z; return o; }

const T0 = [0, 0, 0], T1 = [0, 0, 0], T2 = [0, 0, 0], T3 = [0, 0, 0];

let SHAPE_ID = 1;
export class Shape {
  constructor(o) {
    this.id = SHAPE_ID++;
    this.type = o.type || 'box';          // 'box' | 'cyl' (cylinder axis = local Y)
    this.h = o.h || [1, 1, 1];            // box half extents, cyl: [radius, halfHeight, radius]
    this.p = (o.p || [0, 0, 0]).slice();
    this.m = (o.m || I3()).slice();
    this.pp = this.p.slice(); this.pm = this.m.slice();
    this.kind = o.kind || 'stone';
    this.color = o.color;
    this.fric = o.fric ?? 0.85;
    this.bounce = o.bounce || 0;
    this.belt = o.belt || null;           // world-space surface velocity (conveyors)
    this.solid = o.solid !== false;
    this.grab = o.grab !== false;
    this.kill = !!o.kill;                 // kill volume (not solid)
    this.anim = o.anim || null;           // (t, shape) => sets p and m
    this.active = true;
    this.vis = o.vis !== false;
    this.tag = o.tag || null;
    this.data = o.data || {};
    this.br = this.type === 'box' ? Math.hypot(this.h[0], this.h[1], this.h[2]) : Math.hypot(this.h[0], this.h[1]);
  }
  setTime(t) {
    if (!this.anim) return;
    this.pp[0] = this.p[0]; this.pp[1] = this.p[1]; this.pp[2] = this.p[2];
    for (let i = 0; i < 9; i++) this.pm[i] = this.m[i];
    this.anim(t, this);
    const dx = this.p[0] - this.pp[0], dy = this.p[1] - this.pp[1], dz = this.p[2] - this.pp[2];
    this.jumped = dx * dx + dy * dy + dz * dz > 1; // wrapped around (ski chairs): no velocity, drop anything pinned
    if (this.jumped) { this.pp = this.p.slice(); this.pm = this.m.slice(); }
  }
  snapTime(t) { // jump to time t with no velocity
    if (!this.anim) return;
    this.anim(t, this);
    this.pp = this.p.slice(); this.pm = this.m.slice();
  }
  // displacement of a world point attached to this shape over the last tick (per tick)
  pointDelta(x, y, z, o) {
    if (!this.anim) { o[0] = o[1] = o[2] = 0; return o; }
    mtv(this.m, x - this.p[0], y - this.p[1], z - this.p[2], T3);
    mv(this.pm, T3[0], T3[1], T3[2], o);
    o[0] = x - (o[0] + this.pp[0]); o[1] = y - (o[1] + this.pp[1]); o[2] = z - (o[2] + this.pp[2]);
    return o;
  }
  // world velocity (m/s) of a point on the surface
  surfVel(x, y, z, o) {
    this.pointDelta(x, y, z, o);
    o[0] /= TICK; o[1] /= TICK; o[2] /= TICK;
    if (this.belt) { o[0] += this.belt[0]; o[1] += this.belt[1]; o[2] += this.belt[2]; }
    return o;
  }
  toLocal(x, y, z, o) { return mtv(this.m, x - this.p[0], y - this.p[1], z - this.p[2], o); }
  toWorld(x, y, z, o) { mv(this.m, x, y, z, o); o[0] += this.p[0]; o[1] += this.p[1]; o[2] += this.p[2]; return o; }
  // closest point on (or in) the shape to a world point
  closest(x, y, z, o) {
    const l = this.toLocal(x, y, z, T0), h = this.h;
    let cx, cy, cz;
    if (this.type === 'box') { cx = Math.max(-h[0], Math.min(h[0], l[0])); cy = Math.max(-h[1], Math.min(h[1], l[1])); cz = Math.max(-h[2], Math.min(h[2], l[2])); }
    else { const rho = Math.hypot(l[0], l[2]), R = h[0], f = rho > R ? R / rho : 1; cx = l[0] * f; cz = l[2] * f; cy = Math.max(-h[1], Math.min(h[1], l[1])); }
    return this.toWorld(cx, cy, cz, o);
  }
  contains(x, y, z, pad = 0) {
    const l = this.toLocal(x, y, z, T0);
    if (this.type === 'box') return Math.abs(l[0]) < this.h[0] + pad && Math.abs(l[1]) < this.h[1] + pad && Math.abs(l[2]) < this.h[2] + pad;
    return Math.abs(l[1]) < this.h[1] + pad && l[0] * l[0] + l[2] * l[2] < (this.h[0] + pad) ** 2;
  }
}

export class Particle {
  constructor(x, y, z, r, mass) {
    this.x = x; this.y = y; this.z = z; this.ox = x; this.oy = y; this.oz = z;
    this.px = x; this.py = y; this.pz = z; // position at the start of the last tick (render interpolation)
    this.r = r; this.mass = mass; this.im = 1 / mass;
    this.ax = 0; this.ay = 0; this.az = 0;
    this.body = null; this.idx = 0; this.active = true;
    this.pinned = null;      // {shape, l:[x,y,z]} hand holding the world
    this.cn = 0; this.cs = null; this.cAge = 9; this.impact = 0; this.cvel = [0, 0, 0];
    this.grav = 1;
  }
  vel(o) { o[0] = (this.x - this.ox) / SDT; o[1] = (this.y - this.oy) / SDT; o[2] = (this.z - this.oz) / SDT; return o; }
  setVel(vx, vy, vz) { this.ox = this.x - vx * SDT; this.oy = this.y - vy * SDT; this.oz = this.z - vz * SDT; }
  addVel(vx, vy, vz) { this.ox -= vx * SDT; this.oy -= vy * SDT; this.oz -= vz * SDT; }
  place(x, y, z) { this.x = this.ox = this.px = x; this.y = this.oy = this.py = y; this.z = this.oz = this.pz = z; }
}

export class World {
  constructor() {
    this.shapes = []; this.parts = []; this.cons = []; this.joints = [];
    this.wind = [0, 0, 0];
    this.onImpact = null;     // (particle, speed, shape)
    this.onBump = null;       // (pa, pb, speed)
  }
  addShape(s) { this.shapes.push(s); return s; }
  addPart(p) { this.parts.push(p); return p; }
  addCon(a, b, min, max, k = 1) { const c = { a, b, min, max, k, on: true }; this.cons.push(c); return c; }

  step() {
    for (let s = 0; s < SUB; s++) this.substep();
  }
  substep() {
    const dt2 = SDT * SDT;
    for (const p of this.parts) {
      if (!p.active) continue;
      let vx = (p.x - p.ox) * 0.998, vy = (p.y - p.oy) * 0.998, vz = (p.z - p.oz) * 0.998;
      const sp = vx * vx + vy * vy + vz * vz, max = 34 * SDT;
      if (sp > max * max) { const f = max / Math.sqrt(sp); vx *= f; vy *= f; vz *= f; }
      p.ox = p.x; p.oy = p.y; p.oz = p.z;
      p.x += vx + p.ax * dt2;
      p.y += vy + (p.ay - G * p.grav) * dt2;
      p.z += vz + p.az * dt2;
      p.cAge++;
      if (p.cAge > 2) { p.cn = 0; p.cs = null; }
    }
    for (let it = 0; it < 4; it++) {
      this.solveCons();
      if (it === 1) this.collidePairs();
    }
    for (const p of this.parts) if (p.active && !p.pinned) this.collideShapes(p);
    this.solveCons();
    this.pinHands();
  }
  pinHands() {
    for (const p of this.parts) if (p.pinned && p.active) {
      const s = p.pinned.shape, l = p.pinned.l;
      s.toWorld(l[0], l[1], l[2], T0);
      const d = s.pointDelta(T0[0], T0[1], T0[2], T1);
      p.x = T0[0]; p.y = T0[1]; p.z = T0[2];
      p.ox = p.x - d[0] / SUB; p.oy = p.y - d[1] / SUB; p.oz = p.z - d[2] / SUB;
    }
  }
  solveCons() {
    this.pinHands();
    for (const c of this.cons) {
      if (!c.on) continue;
      const a = c.a, b = c.b;
      if (!a.active || !b.active) continue;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      let tgt;
      if (d < c.min) tgt = c.min; else if (d > c.max) tgt = c.max; else continue;
      const wa = a.pinned ? 0 : a.im, wb = b.pinned ? 0 : b.im, w = wa + wb;
      if (w <= 0) continue;
      const f = (d - tgt) / d * c.k / w;
      a.x += dx * f * wa; a.y += dy * f * wa; a.z += dz * f * wa;
      b.x -= dx * f * wb; b.y -= dy * f * wb; b.z -= dz * f * wb;
    }
    // grab joints between particles
    for (const j of this.joints) {
      const a = j.a, b = j.b;
      if (!a.active || !b.active) continue;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const tgt = j.len;
      if (d <= tgt) continue;
      const wa = j.wa, wb = j.wb, w = wa + wb;
      const f = (d - tgt) / d / w;
      a.x += dx * f * wa; a.y += dy * f * wa; a.z += dz * f * wa;
      b.x -= dx * f * wb; b.y -= dy * f * wb; b.z -= dz * f * wb;
    }
  }
  // particle-vs-particle contacts. Bodies (a Dumpling is 7 particles, a prop is 1) are culled
  // with bounding spheres first, so 8 players cost ~28 cheap sphere tests instead of ~1700 pairs.
  bodyList() {
    if (this._bl && this._blN === this.parts.length) return this._bl;
    const map = new Map();
    for (const p of this.parts) { const k = p.body || p; let e = map.get(k); if (!e) map.set(k, e = { parts: [], x: 0, y: 0, z: 0, r: 0, on: false }); e.parts.push(p); }
    this._bl = [...map.values()]; this._blN = this.parts.length;
    return this._bl;
  }
  collidePairs() {
    const bl = this.bodyList(), nb = bl.length;
    for (const e of bl) {
      let x = 0, y = 0, z = 0, n = 0;
      for (const p of e.parts) if (p.active && !p.noPair) { x += p.x; y += p.y; z += p.z; n++; }
      e.on = n > 0; if (!n) continue;
      x /= n; y /= n; z /= n;
      let r = 0;
      for (const p of e.parts) if (p.active && !p.noPair) { const d = Math.sqrt((p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2) + p.r; if (d > r) r = d; }
      e.x = x; e.y = y; e.z = z; e.r = r;
    }
    for (let i = 0; i < nb; i++) {
      const A = bl[i]; if (!A.on) continue;
      for (let j = i + 1; j < nb; j++) {
        const B = bl[j]; if (!B.on) continue;
        const rr = A.r + B.r, dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
        if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
        for (const a of A.parts) {
          if (!a.active || a.noPair) continue;
          for (const b of B.parts) if (b.active && !b.noPair) this.pair(a, b);
        }
      }
    }
  }
  pair(a, b) {
    if (a.ignore === b.body || b.ignore === a.body) return;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, rr = a.r + b.r;
    if (dx > rr || dx < -rr || dy > rr || dy < -rr || dz > rr || dz < -rr) return;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= rr * rr || d2 < 1e-10) return;
    const d = Math.sqrt(d2), pen = (rr - d) / d;
    const wa = a.pinned ? 0 : a.im, wb = b.pinned ? 0 : b.im, w = wa + wb;
    if (w <= 0) return;
    if (this.onBump) {
      const rvx = (b.x - b.ox) - (a.x - a.ox), rvy = (b.y - b.oy) - (a.y - a.oy), rvz = (b.z - b.oz) - (a.z - a.oz);
      const appr = -(rvx * dx + rvy * dy + rvz * dz) / d / SDT;
      if (appr > 6) this.onBump(a, b, appr);
    }
    const f = pen * 0.9 / w;
    a.x -= dx * f * wa; a.y -= dy * f * wa; a.z -= dz * f * wa;
    b.x += dx * f * wb; b.y += dy * f * wb; b.z += dz * f * wb;
  }
  collideShapes(p) {
    for (const s of this.shapes) {
      if (!s.solid || !s.active) continue;
      const dx = p.x - s.p[0], dy = p.y - s.p[1], dz = p.z - s.p[2], rr = s.br + p.r;
      if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
      this.collideOne(p, s);
    }
  }
  collideOne(p, s) {
    const l = s.toLocal(p.x, p.y, p.z, T0);
    const h = s.h, r = p.r;
    let cx, cy, cz, nx, ny, nz, pen;
    if (s.type === 'box') {
      cx = Math.max(-h[0], Math.min(h[0], l[0])); cy = Math.max(-h[1], Math.min(h[1], l[1])); cz = Math.max(-h[2], Math.min(h[2], l[2]));
      const ex = l[0] - cx, ey = l[1] - cy, ez = l[2] - cz, d2 = ex * ex + ey * ey + ez * ez;
      if (d2 > r * r) return;
      if (d2 > 1e-10) { const d = Math.sqrt(d2); nx = ex / d; ny = ey / d; nz = ez / d; pen = r - d; }
      else {
        const px = h[0] - Math.abs(l[0]), py = h[1] - Math.abs(l[1]), pz = h[2] - Math.abs(l[2]);
        nx = ny = nz = 0;
        if (py <= px && py <= pz) { ny = l[1] >= 0 ? 1 : -1; pen = py + r; cy = ny * h[1]; }
        else if (px <= pz) { nx = l[0] >= 0 ? 1 : -1; pen = px + r; cx = nx * h[0]; }
        else { nz = l[2] >= 0 ? 1 : -1; pen = pz + r; cz = nz * h[2]; }
      }
    } else {
      const R = h[0], H = h[1], rho = Math.hypot(l[0], l[2]);
      const inR = rho <= R;
      cx = inR ? l[0] : l[0] * R / rho; cz = inR ? l[2] : l[2] * R / rho;
      cy = Math.max(-H, Math.min(H, l[1]));
      const ex = l[0] - cx, ey = l[1] - cy, ez = l[2] - cz, d2 = ex * ex + ey * ey + ez * ez;
      if (d2 > r * r) return;
      if (d2 > 1e-10) { const d = Math.sqrt(d2); nx = ex / d; ny = ey / d; nz = ez / d; pen = r - d; }
      else {
        const pr = R - rho, py = H - Math.abs(l[1]);
        if (py <= pr || rho < 1e-6) { nx = 0; nz = 0; ny = l[1] >= 0 ? 1 : -1; pen = py + r; cy = ny * H; }
        else { nx = l[0] / rho; nz = l[2] / rho; ny = 0; pen = pr + r; cx = nx * R; cz = nz * R; }
      }
    }
    // to world
    const n = mv(s.m, nx, ny, nz, T1);
    const wnx = n[0], wny = n[1], wnz = n[2];
    const c = s.toWorld(cx, cy, cz, T2);
    // velocity before correction (per substep)
    const vx = p.x - p.ox, vy = p.y - p.oy, vz = p.z - p.oz;
    p.x += wnx * pen; p.y += wny * pen; p.z += wnz * pen;
    // surface displacement per substep
    const sd = s.pointDelta(c[0], c[1], c[2], T3);
    let sx = sd[0] / SUB, sy = sd[1] / SUB, sz = sd[2] / SUB;
    if (s.belt) { sx += s.belt[0] * SDT; sy += s.belt[1] * SDT; sz += s.belt[2] * SDT; }
    const rx = vx - sx, ry = vy - sy, rz = vz - sz;
    const vn = rx * wnx + ry * wny + rz * wnz;
    let tx = rx - vn * wnx, ty = ry - vn * wny, tz = rz - vn * wnz;
    const fr = p.pinned ? 0 : Math.min(1, s.fric * (p.fricMul ?? 1));
    tx *= 1 - fr * 0.5; ty *= 1 - fr * 0.5; tz *= 1 - fr * 0.5;
    const nOut = vn < 0 ? -vn * s.bounce : vn;
    const nvx = sx + tx + nOut * wnx, nvy = sy + ty + nOut * wny, nvz = sz + tz + nOut * wnz;
    p.ox = p.x - nvx; p.oy = p.y - nvy; p.oz = p.z - nvz;
    if (vn < 0) {
      const sp = -vn / SDT;
      if (sp > p.impact) p.impact = sp;
      if (this.onImpact && sp > 9) this.onImpact(p, sp, s);
    }
    if (p.cAge > 0 || wny > p.cn) { p.cn = wny; p.cs = s; p.cvel[0] = sx / SDT; p.cvel[1] = sy / SDT; p.cvel[2] = sz / SDT; }
    p.cAge = 0;
    if (s.onTouch) s.onTouch(p);
  }
  // ray: returns {t, shape, nx,ny,nz, x,y,z} or null
  raycast(ox, oy, oz, dx, dy, dz, maxT, filter) {
    let best = null, bt = maxT;
    for (const s of this.shapes) {
      if (!s.solid || !s.active) continue;
      if (filter && !filter(s)) continue;
      // bounding sphere reject
      const qx = s.p[0] - ox, qy = s.p[1] - oy, qz = s.p[2] - oz;
      const tc = qx * dx + qy * dy + qz * dz;
      const d2 = qx * qx + qy * qy + qz * qz - tc * tc;
      if (d2 > s.br * s.br) continue;
      if (tc + s.br < 0 || tc - s.br > bt) continue;
      const lo = s.toLocal(ox, oy, oz, RL);
      const ld = mtv(s.m, dx, dy, dz, RD);
      const t = s.type === 'box' ? rayBox(lo, ld, s.h) : rayCyl(lo, ld, s.h);
      if (t >= 0 && t < bt) {
        bt = t;
        const n = mv(s.m, RN[0], RN[1], RN[2], T3);
        if (!best) best = {};
        best.t = t; best.shape = s; best.nx = n[0]; best.ny = n[1]; best.nz = n[2]; best.x = ox + dx * t; best.y = oy + dy * t; best.z = oz + dz * t;
      }
    }
    return best;
  }
}

// ray helpers in shape-local space: return hit distance (or -1) and leave the local normal in RN
const RL = [0, 0, 0], RD = [0, 0, 0], RN = [0, 0, 0];
function rayBox(o, d, h) {
  let tmin = -1e9, tmax = 1e9, axis = -1, sgn = 1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (Math.abs(o[i]) > h[i]) return -1; continue; }
    let t1 = (-h[i] - o[i]) / d[i], t2 = (h[i] - o[i]) / d[i], s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = i; sgn = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (tmax < 0 || tmin < 0 || axis < 0) return -1;
  RN[0] = RN[1] = RN[2] = 0; RN[axis] = sgn;
  return tmin;
}
function rayCyl(o, d, h) {
  const R = h[0], H = h[1];
  let best = -1;
  const a = d[0] * d[0] + d[2] * d[2];
  if (a > 1e-9) {
    const b = 2 * (o[0] * d[0] + o[2] * d[2]), c = o[0] * o[0] + o[2] * o[2] - R * R, disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t >= 0 && Math.abs(o[1] + d[1] * t) <= H) { best = t; RN[0] = (o[0] + d[0] * t) / R; RN[1] = 0; RN[2] = (o[2] + d[2] * t) / R; }
    }
  }
  if (Math.abs(d[1]) > 1e-9) {
    for (let k = 0; k < 2; k++) {
      const cy = k ? -H : H;
      if (cy > 0 ? !(o[1] > H && d[1] < 0) : !(o[1] < -H && d[1] > 0)) continue;
      const t = (cy - o[1]) / d[1];
      if (t < 0) continue;
      const x = o[0] + d[0] * t, z = o[2] + d[2] * t;
      if (x * x + z * z <= R * R && (best < 0 || t < best)) { best = t; RN[0] = 0; RN[1] = cy > 0 ? 1 : -1; RN[2] = 0; }
    }
  }
  return best;
}
