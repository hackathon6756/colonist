// Slipstream arcade car physics. Fixed timestep, plain arrays, no three.js.
export const DT = 1 / 120;
export const G = 22;
const CELL = 8;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function rotAxis(v, k, ang) { // Rodrigues
  const c = Math.cos(ang), s = Math.sin(ang), kv = cross(k, v), kd = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd];
}

export class World {
  constructor(track) {
    this.track = track;
    this.tris = track.tris;
    this.walls = track.walls;
    this.th = new Map(); this.wh = new Map();
    const T = this.tris, nT = T.length / 18;
    for (let i = 0; i < nT; i++) {
      const o = i * 27;
      const x0 = Math.min(T[o], T[o + 3], T[o + 6]), x1 = Math.max(T[o], T[o + 3], T[o + 6]);
      const z0 = Math.min(T[o + 2], T[o + 5], T[o + 8]), z1 = Math.max(T[o + 2], T[o + 5], T[o + 8]);
      this._ins(this.th, x0, z0, x1, z1, i);
    }
    this.walls.forEach((w, i) => this._ins(this.wh, Math.min(w[0], w[3]) - 1, Math.min(w[2], w[5]) - 1, Math.max(w[0], w[3]) + 1, Math.max(w[2], w[5]) + 1, i));
    this.stamp = new Uint32Array(Math.max(nT, this.walls.length) + 1); this.st = 1;
  }
  _ins(map, x0, z0, x1, z1, i) {
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++)
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const k = gx * 73856 + gz; let a = map.get(k); if (!a) map.set(k, a = []); a.push(i);
      }
  }
  // segment cast from o along unit dir d up to len; only faces whose normal opposes d
  raycast(o, d, len) {
    const x0 = Math.min(o[0], o[0] + d[0] * len), x1 = Math.max(o[0], o[0] + d[0] * len);
    const z0 = Math.min(o[2], o[2] + d[2] * len), z1 = Math.max(o[2], o[2] + d[2] * len);
    const T = this.tris; let best = null, bt = len;
    const st = ++this.st;
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++)
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const a = this.th.get(gx * 73856 + gz); if (!a) continue;
        for (const i of a) {
          if (this.stamp[i] === st) continue; this.stamp[i] = st;
          const q = i * 27;
          const e1x = T[q + 3] - T[q], e1y = T[q + 4] - T[q + 1], e1z = T[q + 5] - T[q + 2];
          const e2x = T[q + 6] - T[q], e2y = T[q + 7] - T[q + 1], e2z = T[q + 8] - T[q + 2];
          const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det < 1e-8) continue; // back-face or parallel (front face: normal opposes dir gives det>0)
          const inv = 1 / det;
          const tx = o[0] - T[q], ty = o[1] - T[q + 1], tz = o[2] - T[q + 2];
          const u = (tx * px + ty * py + tz * pz) * inv; if (u < -1e-4 || u > 1.0001) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
          const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv; if (v < -1e-4 || u + v > 1.0001) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t < 0 || t > bt) continue;
          bt = t; best = { t, i, u, v };
        }
      }
    if (!best) return null;
    const q = best.i * 27 + 9, w = 1 - best.u - best.v;
    const n = norm([T[q] * w + T[q + 3] * best.u + T[q + 6] * best.v, T[q + 1] * w + T[q + 4] * best.u + T[q + 7] * best.v, T[q + 2] * w + T[q + 5] * best.u + T[q + 8] * best.v]);
    const g = q + 9;
    const gt = [T[g] * w + T[g + 3] * best.u + T[g + 6] * best.v, T[g + 1] * w + T[g + 4] * best.u + T[g + 7] * best.v, T[g + 2] * w + T[g + 5] * best.u + T[g + 8] * best.v];
    const gl = Math.hypot(gt[0], gt[1], gt[2]);
    return { t: best.t, p: [o[0] + d[0] * best.t, o[1] + d[1] * best.t, o[2] + d[2] * best.t], n, guide: gl > 0.3 ? [gt[0] / gl, gt[1] / gl, gt[2] / gl] : null };
  }
  nearWalls(x, z, fn) {
    const st = ++this.st, gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++) {
      const l = this.wh.get(a * 73856 + b); if (!l) continue;
      for (const i of l) { if (this.stamp[i] === st) continue; this.stamp[i] = st; fn(this.walls[i]); }
    }
  }
}

export const CAR = { maxV: 52, boostV: 70, acc: 24, brake: 40, revMax: 14, hover: 0, radius: 0.95, halfLen: 1.25 };

export function newCar(spawn) {
  return {
    p: spawn.p.slice(), v: [0, 0, 0], f: spawn.f.slice(), u: spawn.u.slice(),
    grounded: true, air: 0, boost: 0, steer: 0, drift: 0, slip: 0, scrape: 0, gn: spawn.u.slice(),
    speed: 0, vf: 0, land: 0, fallen: false,
  };
}

export function placeCar(car, pose) {
  car.p = pose.p.slice(); car.f = pose.f.slice(); car.u = pose.u.slice(); car.v = [0, 0, 0];
  car.grounded = true; car.air = 0; car.boost = 0; car.steer = 0; car.drift = 0; car.guide = null; car.rel = null; car.gn = pose.u.slice(); car.speed = 0; car.vf = 0;
}

// max yaw rate (rad/s) at full lock for a forward speed av (m/s)
export function yawAuthority(av) {
  return Math.min(av / (4.5 + 0.2 * av), 2.9 - 0.011 * av, STEER.a0 + STEER.a1 / Math.max(1, av));
}
// Steering wheel. Keyboard (digital) input winds on gradually, slower the faster you go, and springs back to
// center quickly on release, so a tap is a nudge and holding is a turn. Analog input (autopilot) passes
// through with its own fixed rate. inp.sens scales the keyboard wind-on rate (settings slider, 0.7..1.6).
export function steerInput(car, inp, dt) {
  if (inp.steer != null) {
    const sr = (Math.sign(inp.steer) !== Math.sign(car.steer) && inp.steer !== 0) ? 10 : 6;
    car.steer += clamp(inp.steer - car.steer, -dt * sr, dt * sr);
    return;
  }
  const target = (inp.right ? 1 : 0) - (inp.left ? 1 : 0), s = car.steer, sens = inp.sens || 1;
  // airborne the wheel moves at the low speed rates: air control is about small fast trims, not grip
  const av = car.grounded ? Math.abs(car.vf || 0) : 0, k = clamp((av - STEER.v0) / (STEER.v1 - STEER.v0), 0, 1);
  if (s !== 0 && (target === 0 || Math.sign(target) !== Math.sign(s))) {
    // back to center (or through it on a reversal) at the return rate
    const ns = s - Math.sign(s) * (STEER.retLo + (STEER.retHi - STEER.retLo) * k) * dt;
    car.steer = Math.sign(ns) !== Math.sign(s) ? 0 : ns;
    return;
  }
  const rin = (STEER.inLo + (STEER.inHi - STEER.inLo) * k) * sens;
  car.steer += clamp(target - s, -dt * rin, dt * rin);
}
export const STEER = { inLo: 6.5, inHi: 4.5, v0: 8, v1: 50, retLo: 10, retHi: 7, a0: 0.9, a1: 60 };

// input: {thr, brk, left, right, hb} booleans (or steer in [-1,1], +1 = right)
export function stepCar(car, inp, world, ev) {
  const dt = DT;
  steerInput(car, inp, dt);
  const prev = car.p.slice();
  let { v, f, u } = car;
  car.scrape = Math.max(0, car.scrape - dt * 4);
  car.land = 0;
  if (car.boost > 0) car.boost -= dt;
  const boosting = car.boost > 0;
  if (car.grounded) {
    const n = car.gn;
    f = norm([f[0] - n[0] * dot(f, n), f[1] - n[1] * dot(f, n), f[2] - n[2] * dot(f, n)]);
    u = n;
    let r = cross(f, u);
    let vf = dot(v, f), vr = dot(v, r);
    if (car.guide) {
      // ride the loop: keep the heading relative to the road tangent as the road twists
      let tg = car.guide; tg = norm([tg[0] - n[0] * dot(tg, n), tg[1] - n[1] * dot(tg, n), tg[2] - n[2] * dot(tg, n)]);
      if (car.rel == null) car.rel = Math.atan2(dot(cross(tg, f), n), dot(tg, f)) * 0.4;
      // loop assist: ease the heading back along the lane unless the player is steering hard
      car.rel *= Math.exp(-(Math.abs(car.steer) < 0.6 ? 6 : 1.5) * dt);
      f = norm(rotAxis(tg, n, car.rel)); r = cross(f, u);
    } else car.rel = null;
    const maxV = boosting ? CAR.boostV : CAR.maxV;
    if (inp.thr) {
      if (vf < -0.5) vf += CAR.brake * dt;
      else if (vf < maxV) vf += (CAR.acc * Math.pow(1 - vf / maxV, 0.55) + 2) * dt;
    }
    if (inp.brk) {
      if (vf > 0.5) vf -= CAR.brake * dt;
      else if (vf > -CAR.revMax) vf -= 15 * dt;
    }
    if (!inp.thr && !inp.brk) { const c = (2.2 + 0.0025 * vf * vf) * dt; vf = Math.abs(vf) < c ? 0 : vf - Math.sign(vf) * c; }
    if (boosting && vf < CAR.boostV) vf += 30 * dt;
    if (vf > maxV) vf -= (vf - maxV) * 0.9 * dt;
    // gravity along the surface
    const gf = -G * f[1], gr = -G * r[1];
    vf += gf * dt; vr += gr * dt;
    // steering
    const drifting = inp.hb && Math.abs(vf) > 9;
    car.drift = drifting ? Math.min(1, car.drift + dt * 5) : Math.max(0, car.drift - dt * 2.2);
    const av = Math.abs(vf);
    // linear in the steer value (no hidden saturation), and speed sensitive: full lock at a crawl swings the
    // nose round a hairpin, full lock at top speed is a firm sweeper, not a spin
    let yaw = car.steer * yawAuthority(av) * (car.guide ? 0.3 : 1) * (1 + 0.55 * car.drift);
    if (drifting) vf -= Math.sign(vf) * 4 * dt;
    const sgn = vf >= 0 ? 1 : -1;
    const fOld = f, rOld = r;
    f = norm(rotAxis(f, u, -yaw * sgn * dt));
    r = cross(f, u);
    // re-express velocity in rotated basis
    const vx = fOld[0] * vf + rOld[0] * vr, vy = fOld[1] * vf + rOld[1] * vr, vz = fOld[2] * vf + rOld[2] * vr;
    const vv = [vx, vy, vz];
    vf = dot(vv, f); vr = dot(vv, r);
    const k = 9 - 7.6 * car.drift;
    const vr2 = vr * Math.exp(-k * dt);
    if (vf > 0) vf = Math.sqrt(vf * vf + (vr * vr - vr2 * vr2) * (0.8 - 0.35 * car.drift));
    vr = vr2;
    car.slip = Math.abs(vr);
    v = [f[0] * vf + r[0] * vr, f[1] * vf + r[1] * vr, f[2] * vf + r[2] * vr];
    if (car.guide) { let tg = car.guide; tg = norm([tg[0] - n[0] * dot(tg, n), tg[1] - n[1] * dot(tg, n), tg[2] - n[2] * dot(tg, n)]); car.rel = Math.atan2(dot(cross(tg, f), n), dot(tg, f)); }
    car.vf = vf;
  } else {
    v = [v[0], v[1] - G * dt, v[2]];
    car.air += dt;
    // air control: yaw around world up, level out gently
    const yaw = -car.steer * 1.7 * dt;
    f = norm(rotAxis(f, [0, 1, 0], yaw));
    u = norm(rotAxis(u, [0, 1, 0], yaw));
    // pitch: nose follows velocity a bit, plus W/S tilt
    const hv = Math.hypot(v[0], v[2]);
    const desiredUp = [0, 1, 0];
    const lu = 1 - Math.exp(-2.2 * dt);
    u = norm([u[0] + (desiredUp[0] - u[0]) * lu, u[1] + (desiredUp[1] - u[1]) * lu, u[2] + (desiredUp[2] - u[2]) * lu]);
    let r = norm(cross(f, u));
    const pitchIn = (inp.thr ? -1 : 0) + (inp.brk ? 1 : 0);
    if (pitchIn) { f = norm(rotAxis(f, r, pitchIn * 1.2 * dt)); }
    if (hv > 5) {
      const vd = norm(v); const lf = 1 - Math.exp(-1.2 * dt);
      f = norm([f[0] + (vd[0] - f[0]) * lf * 0.5, f[1] + (vd[1] - f[1]) * lf, f[2] + (vd[2] - f[2]) * lf * 0.5]);
    }
    u = norm(cross(r, f));
    car.slip = 0;
    car.vf = dot(v, f);
    car.drift = Math.max(0, car.drift - dt * 2);
  }
  // integrate
  const p = [car.p[0] + v[0] * dt, car.p[1] + v[1] * dt, car.p[2] + v[2] * dt];
  car.v = v; car.f = f; car.u = u; car.p = p;
  // ground
  if (car.grounded) {
    const o = [p[0] + u[0] * 1.6, p[1] + u[1] * 1.6, p[2] + u[2] * 1.6];
    const h = world.raycast(o, [-u[0], -u[1], -u[2]], 1.6 + 1.3);
    let stick = false;
    if (h) {
      const sp2 = dot(v, v);
      stick = h.n[1] >= -0.05 || sp2 / 11 > -h.n[1] * G * 0.95;
      if (h.n[1] > -0.05 && h.n[1] < 0.35 && sp2 < 25) stick = false;
    }
    if (h && stick) {
      car.p = h.p;
      car.gn = h.n; car.guide = h.guide;
      const vn = dot(car.v, h.n);
      car.v = [car.v[0] - h.n[0] * vn, car.v[1] - h.n[1] * vn, car.v[2] - h.n[2] * vn];
      car.u = h.n;
    } else {
      car.grounded = false; car.air = 0; car.guide = null; car.rel = null;
      if (h) { // pushed off a ceiling: give a tiny nudge away
        car.v = [car.v[0] + h.n[0] * 1, car.v[1] + h.n[1] * 1, car.v[2] + h.n[2] * 1];
      }
    }
  } else {
    // sweep from previous position to detect landing
    const o = [prev[0] + car.u[0] * 1.2, prev[1] + car.u[1] * 1.2, prev[2] + car.u[2] * 1.2];
    let d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    const len = Math.hypot(d[0], d[1], d[2]) + 0.05; d = norm(d);
    let h = world.raycast(o, d, len);
    if (!h) { const o2 = [p[0], p[1] + 1.0, p[2]]; h = world.raycast(o2, [0, -1, 0], 1.05); }
    if (h && dot(car.v, h.n) < 2) {
      const vn = dot(car.v, h.n);
      car.land = Math.max(0, -vn);
      car.v = [car.v[0] - h.n[0] * vn, car.v[1] - h.n[1] * vn, car.v[2] - h.n[2] * vn];
      // small loss on hard landings
      if (car.land > 10) { const k = 1 - Math.min(0.12, (car.land - 10) * 0.006); car.v = car.v.map(x => x * k); }
      car.p = h.p; car.gn = h.n; car.u = h.n; car.grounded = true; car.guide = h.guide; car.rel = null;
      const ff = car.f; car.f = norm([ff[0] - h.n[0] * dot(ff, h.n), ff[1] - h.n[1] * dot(ff, h.n), ff[2] - h.n[2] * dot(ff, h.n)]);
      if (ev) ev.land = car.land;
    }
  }
  // walls (two circles)
  let hit = 0;
  for (const off of [CAR.halfLen, -CAR.halfLen]) {
    const cx = car.p[0] + car.f[0] * off, cz = car.p[2] + car.f[2] * off, cy = car.p[1] + car.f[1] * off;
    world.nearWalls(cx, cz, w => {
      const ax = w[0], az = w[2], bx = w[3], bz = w[5];
      const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1;
      let t = ((cx - ax) * ex + (cz - az) * ez) / L2; if (t < -0.05 || t > 1.05) return; t = clamp(t, 0, 1);
      const wy = w[1] + (w[4] - w[1]) * t;
      if (cy < wy - 1.2 || cy > wy + w[8]) return;
      const qx = ax + ex * t, qz = az + ez * t;
      const sd = (cx - qx) * w[6] + (cz - qz) * w[7];
      if (sd < CAR.radius && sd > -1.6) {
        const push = CAR.radius - sd;
        car.p[0] += w[6] * push; car.p[2] += w[7] * push;
        const vn = car.v[0] * w[6] + car.v[2] * w[7];
        if (vn < 0) {
          car.v[0] -= w[6] * vn * 1.15; car.v[2] -= w[7] * vn * 1.15;
          hit = Math.max(hit, -vn);
          // align heading with the wall a little
          const tx = ex / Math.sqrt(L2), tz = ez / Math.sqrt(L2);
          const s = (car.f[0] * tx + car.f[2] * tz) >= 0 ? 1 : -1;
          const k = Math.min(1, 0.04 * -vn + 0.02);
          car.f = norm([car.f[0] + (tx * s - car.f[0]) * k, car.f[1], car.f[2] + (tz * s - car.f[2]) * k]);
        }
        const sl = 1 - Math.min(0.5, 0.6 * dt + hit * 0.004);
        car.v = car.v.map(x => x * sl);
        car.scrape = Math.min(1, car.scrape + 0.15 + hit * 0.02);
      }
    });
  }
  if (hit && ev) ev.wall = hit;
  // re-orthonormalize basis
  const r = norm(cross(car.f, car.u)); car.f = norm(cross(car.u, r));
  car.speed = Math.hypot(car.v[0], car.v[1], car.v[2]);
  // boost pads
  if (car.grounded) {
    for (const b of world.track.boosts) {
      const dx = car.p[0] - b.p[0], dy = car.p[1] - b.p[1], dz = car.p[2] - b.p[2];
      if (Math.abs(dy) > 2) continue;
      const lz = dx * b.f[0] + dz * b.f[2], lx = dx * b.r[0] + dz * b.r[2];
      if (Math.abs(lz) < b.hl && Math.abs(lx) < b.hw) {
        if (car.boost < 0.9 && ev) ev.boost = 1;
        car.boost = 1.6;
      }
    }
  }
  car.prevP = prev;
  if (car.p[1] < world.track.minY - 28 || (!car.grounded && car.air > 7)) { car.fallen = true; if (ev) ev.fall = 1; }
}

// returns true if the segment a->b crossed gate g forward
export function crossedGate(a, b, g) {
  const da = (a[0] - g.p[0]) * g.f[0] + (a[1] - g.p[1]) * g.f[1] + (a[2] - g.p[2]) * g.f[2];
  const db = (b[0] - g.p[0]) * g.f[0] + (b[1] - g.p[1]) * g.f[1] + (b[2] - g.p[2]) * g.f[2];
  if (!(da < 0 && db >= 0)) return false;
  const t = da / (da - db);
  const x = a[0] + (b[0] - a[0]) * t - g.p[0], y = a[1] + (b[1] - a[1]) * t - g.p[1], z = a[2] + (b[2] - a[2]) * t - g.p[2];
  const lat = x * g.r[0] + z * g.r[2];
  return Math.abs(lat) < 9.5 && y > -3 && y < 5.2; // a road one level up (6 m) must not count
}

// nearest centerline sample index, searching around a hint
export function nearestSample(track, p, hint, back = 30, fwd = 60) {
  const S = track.samples, n = S.length;
  let best = 1e18, bi = hint | 0;
  const lo = hint == null ? 0 : -back, hi = hint == null ? n - 1 : fwd;
  for (let k = lo; k <= hi; k++) {
    let i = hint == null ? k : hint + k;
    if (track.closed) i = ((i % n) + n) % n; else if (i < 0 || i >= n) continue;
    const q = S[i].p; const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 * 1.5 + (q[2] - p[2]) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  return bi;
}

// simple autopilot used by tests and the menu attract mode
export function autopilot(car, track, state) {
  const S = track.samples, n = S.length;
  state.idx = nearestSample(track, car.p, state.idx);
  const sp = car.speed;
  const look = 3 + sp * 0.1;
  let j = state.idx, acc = 0;
  while (acc < look) { const a = S[j % n], b = S[(j + 1) % n]; if (!track.closed && j + 1 >= n) break; acc += Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]); j++; }
  const tgtS = S[track.closed ? j % n : Math.min(j, n - 1)];
  const near = S[state.idx];
  const nR = cross(near.f, near.u);
  const e = (car.p[0] - near.p[0]) * nR[0] + (car.p[1] - near.p[1]) * nR[1] + (car.p[2] - near.p[2]) * nR[2];
  const Ta = tgtS.f;
  const tR = cross(Ta, car.u);
  const ang = Math.atan2(dot(car.f, tR), dot(car.f, Ta));
  const off = (state.off || 0);
  // advisory speed for the next stretch
  let adv = 99, a2 = 0, k = state.idx;
  const brakeDist = 12 + sp * sp / 60;
  while (a2 < brakeDist && k < state.idx + 400) { const s = S[(k) % n]; if (!track.closed && k >= n) break; adv = Math.min(adv, s.adv); const b = S[(k + 1) % n]; a2 += Math.hypot(b.p[0] - s.p[0], b.p[2] - s.p[2]); k++; }
  let steer = car.guide ? clamp(-0.15 * (e - off), -0.25, 0.25) : clamp(-(1.8 * ang + 1.1 * Math.atan(0.3 * (e - off))), -1, 1);
  if (!car.guide) { // the gains were tuned on the older, saturating steering curve: ask for the same yaw rate on the linear one
    const av = Math.max(1, Math.abs(car.vf || sp)), want = clamp(steer * av / (4.5 + 0.2 * av), -(2.9 - 0.011 * av), 2.9 - 0.011 * av);
    steer = clamp(want / yawAuthority(av), -1, 1);
  }
  const thr = sp < adv + 1;
  const brk = sp > adv + 5;
  return { steer, thr, brk, hb: false };
}
