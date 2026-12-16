// Tethered physics: kinematic platforms, capsule-ish character controller, and a verlet chain
// that wraps around geometry and pulls bodies along the path it actually takes.
// Pure JS (no three.js) so it can be stepped headless in tests.

export const C = {
  GRAV: 26, GRAV_HELD: 16, JUMP_V: 8.6, WALK: 5.2, SPRINT: 7.6,
  ACC_G: 60, FRIC_G: 42, ACC_AIR: 16, ACC_ICE: 5, FRIC_ICE: 1.2,
  R: 0.36, H: 1.7, WAIST: 0.95, COYOTE: 0.12, BUFFER: 0.15, MAXFALL: 45,
  LINK: 3.6, BALL_LINK: 3.2, MANTLE: 1.05, HEAVE: 2.4, SEGS: 14, BOUNCE_V: 14, STEP: 0.45,
  W_GROUND: 0.12, W_AIR: 1, BALL_W_GROUND: 0.9, BALL_W_AIR: 1.6,
  OVERLOAD: 6, HAUL_SLOW: 0.55, SWING_DAMP: 0.35, PREDICT: true,
};

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// segment vs slab clip (no allocations): narrows [t0,t1] into SL, returns -1 when the segment misses
const SL = [0, 1];
function slab(s0, s1, e, t0, t1) {
  const d = s1 - s0;
  if (Math.abs(d) < 1e-9) { if (s0 < -e || s0 > e) return -1; SL[0] = t0; SL[1] = t1; return 1; }
  let ta = (-e - s0) / d, tb = (e - s0) / d; if (ta > tb) { const t = ta; ta = tb; tb = t; }
  if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return -1;
  SL[0] = t0; SL[1] = t1; return 1;
}
const smooth = (x) => x * x * (3 - 2 * x);
function liftU(u) { u -= Math.floor(u); if (u < 0.25) return 0; if (u < 0.5) return smooth((u - 0.25) / 0.25); if (u < 0.75) return 1; return 1 - smooth((u - 0.75) / 0.25); }

export class Body {
  constructor(o = {}) {
    Object.assign(this, {
      kind: 'player', r: C.R, h: C.H, waist: C.WAIST, local: true, idx: 0,
      pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0,
      grounded: false, ground: null, coyote: 0, jumpBuf: 0, jumping: false, stun: 0, hitCd: 0,
      airPeak: 0, airT: 0, heaveCd: 0, mantleCd: 0, mantleT: 0, mantleDir: [0, 0], remoteGround: false,
      input: { mx: 0, mz: 0, jump: false, sprint: false, jumpPressed: false, heavePressed: false },
    }, o);
    this.isBody = true;
  }
  weight() {
    const g = this.local ? this.grounded : this.remoteGround;
    if (this.kind === 'ball') return g ? C.BALL_W_GROUND : C.BALL_W_AIR;
    // a planted climber holds one dangling friend easily; two or more hanging per anchor starts dragging them
    if (g) { const r = this.load || 0; return r > 1 ? C.W_GROUND * (1 + (r - 1) * C.OVERLOAD) : C.W_GROUND; }
    return C.W_AIR;
  }
}

export class Link {
  constructor(a, b, len, n = C.SEGS) {
    this.a = a; this.b = b; this.len = len; this.n = n; this.seg = len / n;
    this.p = new Float32Array((n + 1) * 3); this.o = new Float32Array((n + 1) * 3); this.q = new Float32Array((n + 1) * 3); this.contact = new Uint8Array(n + 1);
    this.tension = 0; this.pathLen = 0; this.wasTaut = false;
    this.reset();
  }
  reset() {
    const a = this.a, b = this.b, n = this.n;
    const ax = a.pos.x, ay = a.pos.y + a.waist, az = a.pos.z, bx = b.pos.x, by = b.pos.y + b.waist, bz = b.pos.z;
    const d = Math.hypot(bx - ax, by - ay, bz - az);
    const sag = Math.max(0, (this.len - d) * 0.45);
    for (let i = 0; i <= n; i++) {
      const u = i / n, k = i * 3;
      this.p[k] = ax + (bx - ax) * u; this.p[k + 1] = ay + (by - ay) * u - Math.sin(u * Math.PI) * sag; this.p[k + 2] = az + (bz - az) * u;
      this.o[k] = this.p[k]; this.o[k + 1] = this.p[k + 1]; this.o[k + 2] = this.p[k + 2];
    }
    this.q.set(this.p);
  }
}

export class World {
  constructor(course) {
    this.course = course;
    this.plats = course.plats; this.hazards = course.hazards; this.winds = course.winds;
    this.zoneY = course.zoneY;
    this.t = 0; this.bodies = []; this.links = []; this.events = [];
    this.spheres = [];
    this.lowG = course.zoneY[5] - 0.5;
    for (const p of this.plats) {
      p.x = p.bx; p.y = p.by; p.z = p.bz; p.yaw = p.byaw; p.ox = p.x; p.oz = p.z;
      p.dx = p.dy = p.dz = p.dyaw = 0; p.vx = p.vy = p.vz = 0;
      p.cos = Math.cos(p.yaw); p.sin = Math.sin(p.yaw);
      p.solid = true; p.moving = !!p.motion; p.cr = 0; p.crT = 0; p.shake = 0;
      p.stamp = 0;
    }
    this.moving = this.plats.filter(p => p.motion);
    this.special = this.plats.filter(p => p.t === 'crumble' || p.t === 'vanish');
    // vertical buckets for broadphase
    this.B = 3; this.buckets = new Map();
    for (const p of this.plats) {
      let y0 = p.by - p.hy, y1 = p.by + p.hy;
      if (p.motion && p.motion.type === 'lift') { const e = p.motion.ax[1] * p.motion.d; y0 = Math.min(y0, y0 + e); y1 = Math.max(y1, y1 + e); }
      if (p.motion && p.motion.type === 'bob') { y0 -= p.motion.amp; y1 += p.motion.amp; }
      for (let b = Math.floor(y0 / this.B); b <= Math.floor(y1 / this.B); b++) {
        if (!this.buckets.has(b)) this.buckets.set(b, []);
        this.buckets.get(b).push(p);
      }
    }
    this.stampN = 1; this.qbuf = [];
    this.floor = { kind: 'cyl', r: 400, hy: 1, x: 0, y: -1, z: 0, yaw: 0, cos: 1, sin: 0, solid: true, vx: 0, vy: 0, vz: 0, floor: true, t: null, look: 'floor' };
    this.spire = { kind: 'cyl', r: 4.5, hy: 400, x: 0, y: 400, z: 0, yaw: 0, cos: 1, sin: 0, solid: true, vx: 0, vy: 0, vz: 0, spire: true, t: null };
    this.updatePlatforms(0, 1 / 120); for (const p of this.moving) { p.dx = p.dy = p.dz = p.dyaw = 0; p.vx = p.vy = p.vz = 0; }
  }

  query(y0, y1) {
    const out = this.qbuf; out.length = 0; const st = ++this.stampN;
    for (let b = Math.floor(y0 / this.B); b <= Math.floor(y1 / this.B); b++) {
      const arr = this.buckets.get(b); if (!arr) continue;
      for (const p of arr) if (p.stamp !== st) { p.stamp = st; out.push(p); }
    }
    return out;
  }

  gravScale(y) { return y >= this.lowG ? 0.55 : 1; }

  platPose(p, t) {
    const m = p.motion;
    let x = p.bx, y = p.by, z = p.bz, yaw = p.byaw; const o = this._pose || (this._pose = [0, 0, 0, 0]);
    if (m.type === 'lift') { const u = liftU(t / m.period + m.phase) * m.d; x += m.ax[0] * u; y += m.ax[1] * u; z += m.ax[2] * u; }
    else if (m.type === 'bob') { const u = Math.sin(t / m.period * Math.PI * 2 + m.phase) * m.amp; x += m.ax[0] * u; y += m.ax[1] * u; z += m.ax[2] * u; }
    else if (m.type === 'spin') { yaw = p.byaw + m.w * t; }
    else if (m.type === 'orbit') { const a = m.a0 + m.w * t; x = m.rc * Math.cos(a); z = m.rc * Math.sin(a); yaw = -a; }
    o[0] = x; o[1] = y; o[2] = z; o[3] = yaw; return o;
  }

  updatePlatforms(t, dt) {
    for (const p of this.moving) {
      const pp = this.platPose(p, t), x = pp[0], y = pp[1], z = pp[2], yaw = pp[3];
      p.ox = p.x; p.oz = p.z;
      p.dx = x - p.x; p.dy = y - p.y; p.dz = z - p.z; p.dyaw = yaw - p.yaw;
      p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.cos = Math.cos(yaw); p.sin = Math.sin(yaw);
      p.vx = p.dx / dt; p.vy = p.dy / dt; p.vz = p.dz / dt; p.w = p.dyaw / dt;
    }
    for (const p of this.special) {
      if (p.t === 'vanish') {
        const v = p.vanish, u = (((t + v.phase) / v.period) % 1 + 1) % 1;
        p.solid = u < v.on; p.fade = p.solid ? (u > v.on - 0.16 ? 1 - (u - (v.on - 0.16)) / 0.16 * 0.65 : 1) : 0;
        p.warn = p.solid && u > v.on - 0.2;
      } else if (p.t === 'crumble') {
        if (p.cr === 1) { p.crT -= dt; p.shake = 1; if (p.crT <= 0) { p.cr = 2; p.crT = 4.5; p.solid = false; this.events.push({ type: 'crumble', p }); } }
        else if (p.cr === 2) { p.crT -= dt; p.shake = 0; if (p.crT <= 0 && !this.bodyInside(p)) { p.cr = 0; p.solid = true; this.events.push({ type: 'restore', p }); } }
        else p.shake = 0;
      }
    }
  }

  bodyInside(p) {
    for (const b of this.bodies) if (this.overlapXZ(b, p, 0) && b.pos.y < p.y + p.hy + 0.2 && b.pos.y + b.h > p.y - p.hy) return true;
    return false;
  }

  triggerCrumble(p) { if (p.t === 'crumble' && p.cr === 0) { p.cr = 1; p.crT = 0.75; this.events.push({ type: 'crack', p }); } }

  overlapXZ(b, p, margin) {
    if (p.kind === 'box') {
      const wx = b.pos.x - p.x, wz = b.pos.z - p.z;
      const lx = wx * p.cos - wz * p.sin, lz = wx * p.sin + wz * p.cos;
      return Math.abs(lx) < p.hx + margin && Math.abs(lz) < p.hz + margin;
    }
    return Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < p.r + margin;
  }

  // highest solid top under a point (for drop shadows and AI)
  groundBelow(x, z, yFrom, maxDrop = 40) {
    let best = -Infinity, bp = null;
    const fake = this._fake || (this._fake = { pos: { x: 0, y: 0, z: 0 } }); fake.pos.x = x; fake.pos.z = z;
    for (const p of this.query(yFrom - maxDrop, yFrom + 0.5)) {
      if (!p.solid) continue; const top = p.y + p.hy;
      if (top <= yFrom + 0.05 && top > best && this.overlapXZ(fake, p, 0)) { best = top; bp = p; }
    }
    if (best === -Infinity && yFrom >= 0) { best = 0; bp = this.floor; }
    const o = this._gb || (this._gb = [0, null]); o[0] = best; o[1] = bp; return o;
  }

  windAt(x, y, z, t) {
    let fx = 0, fz = 0;
    for (const w of this.winds) {
      if (y < w.y0 || y > w.y1) continue;
      const d = Math.hypot(x - w.x, z - w.z); if (d > w.rad) continue;
      const u = ((t / w.period + w.phase) % 1);
      if (u > w.duty) continue;
      const ramp = Math.min(1, u / 0.12, (w.duty - u) / 0.12);
      fx += w.dir[0] * w.f * ramp; fz += w.dir[2] * w.f * ramp;
    }
    const o = this._wd || (this._wd = [0, 0]); o[0] = fx; o[1] = fz; return o;
  }
  windActive(w, t) { const u = ((t / w.period + w.phase) % 1); return u < w.duty; }

  hazardSpheres(t) {
    const out = this.spheres; out.length = 0; const pool = this.spool || (this.spool = []); let pi = 0;
    const S = (x, y, z, r, h) => { let o = pool[pi]; if (!o) o = pool[pi] = { x: 0, y: 0, z: 0, r: 0, h: null }; pi++; o.x = x; o.y = y; o.z = z; o.r = r; o.h = h; out.push(o); };
    for (const h of this.hazards) {
      if (h.type === 'pend') {
        const ang = h.amp * Math.sin(t / h.period * Math.PI * 2 + (h.phase || 0));
        const px = h.cx, pz = h.cz, py = h.top + h.len + 1.0;
        const c = h.cur || (h.cur = { dir: h.axis === 'r' ? [Math.cos(h.th), Math.sin(h.th)] : [-Math.sin(h.th), Math.cos(h.th)] }), dir = c.dir;
        const bx = px + dir[0] * Math.sin(ang) * h.len, bz = pz + dir[1] * Math.sin(ang) * h.len, by = py - Math.cos(ang) * h.len;
        c.px = px; c.py = py; c.pz = pz; c.bx = bx; c.by = by; c.bz = bz; c.ang = ang;
        if (h.log) { for (let k = -2; k <= 2; k++) S(bx - dir[1] * k * 0.55, by, bz + dir[0] * k * 0.55, h.r, h); }
        else S(bx, by, bz, h.r, h);
      } else if (h.type === 'bar') {
        const a = h.w * t; const c = h.cur || (h.cur = {}); c.a = a; c.y = h.top + 0.38;
        const ca = Math.cos(a), sa = Math.sin(a);
        for (let k = -h.len; k <= h.len + 1e-6; k += 0.45) S(h.cx + ca * k, h.top + 0.38, h.cz + sa * k, 0.22, h);
      } else if (h.type === 'orb') {
        const a = h.w * t; const x = h.cx + Math.cos(a) * h.rad, z = h.cz + Math.sin(a) * h.rad;
        const c = h.cur || (h.cur = {}); c.x = x; c.y = h.top + 0.9; c.z = z; S(x, h.top + 0.9, z, h.r, h);
      }
    }
    return out;
  }

  addBody(b) { this.bodies.push(b); return b; }
  link(a, b, len) { const l = new Link(a, b, len); this.links.push(l); return l; }

  // ---------------------------------------------------------------------
  step(dt) {
    // previous state, so the renderer can interpolate between fixed steps
    for (const b of this.bodies) { b.px = b.pos.x; b.py = b.pos.y; b.pz = b.pos.z; }
    for (const L of this.links) L.q.set(L.p);
    this.t += dt;
    this.updatePlatforms(this.t, dt);
    const sph = this.hazardSpheres(this.t);
    this.computeLoads();
    for (const b of this.bodies) if (b.local) this.stepBody(b, dt);
    for (const b of this.bodies) if (!b.local) { b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; b.pos.z += b.vel.z * dt; if (b.pos.y < 0) b.pos.y = 0; this.remoteProbe(b); }
    this.stepChains(dt);
    for (const b of this.bodies) if (b.local) { this.collide(b, true); this.hazardHits(b, sph, dt); if (b.grounded && b.ground && b.ground.t === 'crumble') this.triggerCrumble(b.ground); }
  }

  // Who is holding whom. Bodies joined by (nearly) taut links form a group; the airborne climbers in a group
  // hang off its planted ones. load = hanging / planted, and pull = direction toward the hanging side.
  computeLoads() {
    const bs = this.bodies;
    for (const b of bs) { b.load = 0; b.grp = -1; b.pullX = 0; b.pullZ = 0; }
    if (!this.links.length) return;
    const isG = (b) => b.local ? b.grounded : b.remoteGround;
    // planted friends on the same chain share the strain even before the slack between them is gone
    const taut = (L) => L.pathLen > L.len * 0.97 || (isG(L.a) && isG(L.b) && L.pathLen < L.len * 1.2);
    let gid = 0;
    for (const s of bs) {
      if (s.grp >= 0) continue;
      const stack = this._stk || (this._stk = []), members = this._mem || (this._mem = []); stack.length = 0; members.length = 0; stack.push(s); s.grp = gid;
      while (stack.length) {
        const b = stack.pop(); members.push(b);
        for (const L of this.links) {
          if (!taut(L)) continue;
          const o = L.a === b ? L.b : L.b === b ? L.a : null;
          if (o && o.grp < 0) { o.grp = gid; stack.push(o); }
        }
      }
      let nAir = 0, nG = 0;
      for (const b of members) { if (isG(b)) nG++; else nAir++; }
      if (nAir && nG) for (const b of members) if (isG(b)) b.load = nAir / nG;
      gid++;
    }
    for (const L of this.links) {
      if (!taut(L)) continue;
      const ga = isG(L.a), gb = isG(L.b);
      if (ga === gb) continue;
      const g = ga ? L.a : L.b, o = ga ? L.b : L.a;
      const dx = o.pos.x - g.pos.x, dz = o.pos.z - g.pos.z, d = Math.hypot(dx, dz);
      if (d > 1e-3) { g.pullX += dx / d; g.pullZ += dz / d; }
    }
  }

  remoteProbe(b) {
    if (!b.remoteGround) return;
    for (const p of this.query(b.pos.y - 0.5, b.pos.y + 0.5)) {
      if (p.t === 'crumble' && p.solid && Math.abs(b.pos.y - (p.y + p.hy)) < 0.25 && this.overlapXZ(b, p, 0)) this.triggerCrumble(p);
    }
  }

  stepBody(b, dt) {
    const inp = b.input;
    if (b.stun > 0) b.stun -= dt;
    if (b.hitCd > 0) b.hitCd -= dt;
    if (b.heaveCd > 0) b.heaveCd -= dt;
    if (b.mantleCd > 0) b.mantleCd -= dt;
    if (b.haulT > 0) b.haulT -= dt;
    if (b.flyT > 0) b.flyT -= dt;
    // carry on moving ground
    const gp = b.ground;
    if (b.grounded && gp) {
      if (gp.isBody) { b.pos.x += gp.vel.x * dt; b.pos.z += gp.vel.z * dt; }
      else if (gp.moving) {
        if (gp.dyaw) {
          const ox = b.pos.x - gp.ox, oz = b.pos.z - gp.oz, c = Math.cos(gp.dyaw), s = Math.sin(gp.dyaw);
          b.pos.x = gp.x + ox * c + oz * s; b.pos.z = gp.z - ox * s + oz * c; b.yaw += gp.dyaw;
        } else { b.pos.x += gp.dx; b.pos.z += gp.dz; }
        b.pos.y += gp.dy;
      }
      if (gp.conv) { b.pos.x += gp.cos * gp.conv * dt; b.pos.z += -gp.sin * gp.conv * dt; }
    }
    const ice = b.grounded && gp && gp.t === 'ice';
    if (b.kind === 'player') {
      let mx = inp.mx, mz = inp.mz; const ml = Math.hypot(mx, mz);
      if (ml > 1) { mx /= ml; mz /= ml; }
      let spd = (inp.sprint ? C.SPRINT : C.WALK) * (b.stun > 0 ? 0.15 : 1);
      // hauling someone up is hard work: walking away from the hanging side is slower
      const hauling = b.grounded && b.load > 0 && ml > 0.05 && (mx * b.pullX + mz * b.pullZ) < 0;
      if (hauling) spd /= 1 + C.HAUL_SLOW * b.load * b.load;
      const tx = mx * spd, tz = mz * spd;
      if (b.mantleT > 0) {
        b.mantleT -= dt; b.vel.x = b.mantleDir[0] * 2.8; b.vel.z = b.mantleDir[1] * 2.8;
      } else if (b.grounded || ml > 0.05) {
        let acc;
        if (b.grounded) acc = ice ? (ml > 0.05 ? C.ACC_ICE : C.FRIC_ICE) : (ml > 0.05 ? C.ACC_G : C.FRIC_G);
        if (b.grounded && b.load > 1) acc /= b.load; // more friends hanging than you can hold: your feet start to slide
        else acc = C.ACC_AIR;
        const dvx = tx - b.vel.x, dvz = tz - b.vel.z, dl = Math.hypot(dvx, dvz), mxd = acc * dt;
        if (dl > mxd) { b.vel.x += dvx / dl * mxd; b.vel.z += dvz / dl * mxd; } else { b.vel.x = tx; b.vel.z = tz; }
      } else { const k = 1 - 0.3 * dt; b.vel.x *= k; b.vel.z *= k; }
      if (ml > 0.1 && b.stun <= 0) {
        const ty = Math.atan2(mx, mz); let d = ty - b.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
        b.yaw += d * Math.min(1, dt * 14);
      }
      if (inp.jumpPressed) { b.jumpBuf = C.BUFFER; inp.jumpPressed = false; } else b.jumpBuf -= dt;
      if (b.grounded) b.coyote = C.COYOTE; else b.coyote -= dt;
      if (b.jumpBuf > 0 && b.coyote > 0 && b.stun <= 0) {
        let vy = C.JUMP_V;
        if (gp && !gp.isBody && gp.moving) {
          b.vel.x += gp.vx; b.vel.z += gp.vz; vy += Math.max(0, gp.vy);
          if (gp.w) { const ox = b.pos.x - gp.x, oz = b.pos.z - gp.z; b.vel.x += gp.w * oz; b.vel.z += -gp.w * ox; }
        }
        if (gp && gp.isBody) vy += 1.2; // springy friend boost
        b.vel.y = vy; b.grounded = false; b.ground = null; b.coyote = 0; b.jumpBuf = 0; b.jumping = true; b.airPeak = b.pos.y;
        this.events.push({ type: 'jump', b });
      }
      // heave the ball (solo)
      if (inp.heavePressed) {
        inp.heavePressed = false;
        const ball = this.bodies.find(o => o.kind === 'ball');
        if (ball && b.heaveCd <= 0 && (b.grounded || b.coyote > 0)) {
          const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
          // aim for solid ground a few meters ahead (the next ledge if there is one), lob high enough to clear it
          let tx2 = b.pos.x + fx * C.HEAVE, tz2 = b.pos.z + fz * C.HEAVE, hT = b.pos.y;
          let lip = -1, lipTop = 0, lipP = null;
          for (let d = 1.3; d <= 3.01; d += 0.15) {
            const [top, gp] = this.groundBelow(b.pos.x + fx * d, b.pos.z + fz * d, b.pos.y + 3.2, 3.5);
            if (top > b.pos.y - 0.6 && top <= b.pos.y + 3.2 && !(gp && gp === b.ground)) { lip = d; lipTop = top; lipP = gp; break; }
          }
          if (lip > 0) {
            // land a body length past the lip, but stay on that platform and within the chain
            let d = Math.min(3.0, lip + 0.9);
            while (d > lip && !this.overlapXZ({ pos: { x: b.pos.x + fx * d, z: b.pos.z + fz * d } }, lipP, -0.3)) d -= 0.1;
            tx2 = b.pos.x + fx * d; tz2 = b.pos.z + fz * d; hT = lipTop;
          }
          const g = C.GRAV * this.gravScale(ball.pos.y), apex = Math.max(ball.pos.y, hT) + 1.5;
          const vy0 = Math.sqrt(2 * g * Math.max(0.5, apex - ball.pos.y)), T = vy0 / g + Math.sqrt(2 * Math.max(0, apex - hT) / g);
          let vx = (tx2 - ball.pos.x) / T, vz = (tz2 - ball.pos.z) / T, vl = Math.hypot(vx, vz);
          if (vl > 9) { vx *= 9 / vl; vz *= 9 / vl; }
          // a running heave carries your momentum, so you can lob Clunk over a gap and leap after it
          const fwd = Math.max(0, b.vel.x * fx + b.vel.z * fz);
          if (fwd > 3) { vx += fx * fwd * 0.95; vz += fz * fwd * 0.95; vl = Math.hypot(vx, vz); if (vl > 12) { vx *= 12 / vl; vz *= 12 / vl; } }
          ball.vel.x = vx; ball.vel.z = vz; ball.vel.y = vy0; ball.flyT = Math.min(0.9, T);
          ball.grounded = false; ball.ground = null; ball.airPeak = ball.pos.y;
          b.heaveCd = 0.9; this.events.push({ type: 'heave', b, ball });
        }
      }
    } else {
      // ball: slides and rolls to a stop
      if (b.grounded) { const k = Math.exp(-(ice ? 0.4 : 3.2) * dt); b.vel.x *= k; b.vel.z *= k; }
      else { const k = 1 - 0.15 * dt; b.vel.x *= k; b.vel.z *= k; }
    }
    // gravity
    const gs = this.gravScale(b.pos.y);
    let g = C.GRAV;
    if (b.jumping && b.vel.y > 0 && inp.jump) g = C.GRAV_HELD;
    if (b.vel.y <= 0) b.jumping = false;
    b.vel.y -= g * gs * dt;
    if (b.vel.y < -C.MAXFALL) b.vel.y = -C.MAXFALL;
    // wind
    if (this.winds.length) {
      const wd = this.windAt(b.pos.x, b.pos.y, b.pos.z, this.t), fx = wd[0], fz = wd[1];
      if (fx || fz) { const k = b.grounded ? (ice ? 1 : 0.55) : 1; b.vel.x += fx * k * dt; b.vel.z += fz * k * dt; }
    }
    b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; b.pos.z += b.vel.z * dt;
    if (!b.grounded) { b.airT += dt; if (b.pos.y > b.airPeak) b.airPeak = b.pos.y; } else b.airT = 0;
    this.collide(b, false);
  }

  collide(b, second) {
    const wasG = b.grounded, prevGround = b.ground;
    const impactVy = b.vel.y;
    b.grounded = false; b.ground = null;
    const list = this.query(b.pos.y - 0.7, b.pos.y + b.h + 0.7);
    for (let pass = 0; pass < 2; pass++) {
      for (const p of list) if (p.solid) this.resolve(b, p);
      this.resolve(b, this.spire);
    }
    if (b.pos.y < 0) { b.pos.y = 0; if (b.vel.y < 0) b.vel.y = 0; b.grounded = true; b.ground = this.floor; }
    for (const o of this.bodies) if (o !== b && !(b.flyT > 0 || o.flyT > 0)) this.resolvePair(b, o);
    // stick to ground when walking down small slopes / descending lifts
    if (!b.grounded && wasG && prevGround && !prevGround.isBody && prevGround.solid && b.vel.y <= 0.01 && !b.jumping) {
      const top = prevGround.y + prevGround.hy, d = b.pos.y - top;
      if (d > -0.05 && d < 0.3 && this.overlapXZ(b, prevGround, b.r * 0.9)) { b.pos.y = top; b.vel.y = 0; b.grounded = true; b.ground = prevGround; }
    }
    if (b.grounded && b.ground && b.ground.t === 'bounce' && b.ground.solid) {
      b.vel.y = C.BOUNCE_V; b.grounded = false; b.ground = null; b.jumping = false; b.airPeak = b.pos.y; b.coyote = 0;
      this.events.push({ type: 'bounce', b });
      return;
    }
    if (b.grounded && !wasG) {
      const fall = b.airPeak - b.pos.y;
      this.events.push({ type: 'land', b, speed: -impactVy, fall, airT: b.airT, ground: b.ground });
      if (b.kind === 'ball' && impactVy < -6) { b.vel.y = -impactVy * 0.3; b.grounded = false; b.ground = null; }
      else if (b.ground && b.ground.net && impactVy < -9) { b.vel.y = Math.min(9, -impactVy * 0.32); b.grounded = false; b.ground = null; b.airPeak = b.pos.y; b.jumping = false; this.events.push({ type: 'netbounce', b }); }
    }
    if (b.grounded) { b.airPeak = b.pos.y; b.mantleT = 0; }
  }

  resolve(b, p) {
    const top = p.y + p.hy, bot = p.y - p.hy, feet = b.pos.y, head = b.pos.y + b.h;
    if (feet > top + 0.002 || head <= bot) return;
    let nx, nz, pen;
    if (p.kind === 'box') {
      const c = p.cos, s = p.sin, wx = b.pos.x - p.x, wz = b.pos.z - p.z;
      const lx = wx * c - wz * s, lz = wx * s + wz * c;
      const qx = clamp(lx, -p.hx, p.hx), qz = clamp(lz, -p.hz, p.hz);
      const dx = lx - qx, dz = lz - qz, d2 = dx * dx + dz * dz;
      if (d2 >= b.r * b.r) return;
      let lnx, lnz;
      if (d2 > 1e-10) { const d = Math.sqrt(d2); lnx = dx / d; lnz = dz / d; pen = b.r - d; }
      else { const ex = p.hx - Math.abs(lx), ez = p.hz - Math.abs(lz); if (ex < ez) { lnx = lx < 0 ? -1 : 1; lnz = 0; pen = ex + b.r; } else { lnx = 0; lnz = lz < 0 ? -1 : 1; pen = ez + b.r; } }
      nx = lnx * c + lnz * s; nz = -lnx * s + lnz * c;
    } else {
      const dx = b.pos.x - p.x, dz = b.pos.z - p.z, d2 = dx * dx + dz * dz, rr = p.r + b.r;
      if (d2 >= rr * rr) return;
      const d = Math.sqrt(d2); if (d > 1e-6) { nx = dx / d; nz = dz / d; } else { nx = 1; nz = 0; }
      pen = rr - d;
      if (p.spire) { b.pos.x += nx * pen; b.pos.z += nz * pen; const vn = b.vel.x * nx + b.vel.z * nz; if (vn < 0) { b.vel.x -= nx * vn; b.vel.z -= nz * vn; } return; }
    }
    const penUp = top - feet, penDown = head - bot;
    const vyRel = b.vel.y - (p.vy || 0);
    if (penUp < C.STEP && vyRel <= 0.6 && (penUp <= pen + 0.25 || vyRel <= 0)) {
      b.pos.y = top; if (b.vel.y < 0 || vyRel <= 0.6) b.vel.y = 0; b.grounded = true; b.ground = p;
    } else if (penDown < 0.35 && vyRel > 0 && penDown < pen && !(pen < b.r && (b.haulT > 0 || penUp < b.h + 0.6))) {
      // head bump (but a climber whose middle is past the edge slides up the side instead of getting stuck under the lip)
      b.pos.y = bot - b.h; b.vel.y = Math.min(b.vel.y, p.vy || 0); b.jumping = false;
    } else {
      b.pos.x += nx * pen; b.pos.z += nz * pen;
      // Clunk pops over a lip when hauled into it
      if (b.kind === 'ball' && (!b.grounded || b.haulT > 0) && penUp < (b.haulT > 0 ? 1.7 : 0.95) && p.solid) {
        b.pos.y = top; b.pos.x -= nx * (pen + b.r * 0.6); b.pos.z -= nz * (pen + b.r * 0.6); b.vel.y = Math.max(0, b.vel.y);
        b.grounded = true; b.ground = p; return;
      }
      // ledge mantle: chest-high ledge + pushing into it = hop up and over
      if (b.kind === 'player' && !b.grounded && penUp >= C.STEP && penUp < C.MANTLE && vyRel < 2.5 && b.mantleCd <= 0 && b.stun <= 0 && p.solid) {
        const push = -(b.input.mx * nx + b.input.mz * nz);
        if (push > 0.35 || b.haulT > 0) {
          b.vel.y = Math.sqrt(2 * C.GRAV * this.gravScale(b.pos.y) * (penUp + 0.45)) + (p.vy > 0 ? p.vy : 0); b.jumping = false; b.mantleCd = 0.6;
          b.mantleT = 0.42; b.mantleDir = [-nx, -nz];
          b.vel.x = -nx * 2.2 + (p.vx || 0); b.vel.z = -nz * 2.2 + (p.vz || 0);
          this.events.push({ type: 'mantle', b });
          return;
        }
      }
      const vn = (b.vel.x - (p.vx || 0)) * nx + (b.vel.z - (p.vz || 0)) * nz;
      if (vn < 0) { b.vel.x -= nx * vn; b.vel.z -= nz * vn; }
    }
  }

  resolvePair(b, o) {
    const dx = b.pos.x - o.pos.x, dz = b.pos.z - o.pos.z, rr = b.r + o.r * 0.9, d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return;
    const top = o.pos.y + o.h;
    if (b.pos.y > top + 0.002 || b.pos.y + b.h <= o.pos.y) return;
    const penUp = top - b.pos.y;
    if (penUp < 0.42 && b.vel.y - o.vel.y <= 0.6) {
      b.pos.y = top; if (b.vel.y < 0) b.vel.y = 0; b.grounded = true; b.ground = o; return;
    }
    if (b.pos.y + b.h - o.pos.y < 0.45 && b.pos.y < o.pos.y) return; // the other one is standing on us
    const d = Math.sqrt(d2) || 1e-3, nx = d2 > 1e-8 ? dx / d : 1, nz = d2 > 1e-8 ? dz / d : 0, pen = rr - d;
    const share = o.local ? (b.kind === 'ball' ? 0.75 : o.kind === 'ball' ? 0.25 : 0.5) : 1;
    b.pos.x += nx * pen * share; b.pos.z += nz * pen * share;
    const vn = (b.vel.x - o.vel.x) * nx + (b.vel.z - o.vel.z) * nz;
    if (vn < 0) { b.vel.x -= nx * vn * share; b.vel.z -= nz * vn * share; }
  }

  hazardHits(b, sph, dt) {
    if (b.hitCd > 0) return;
    for (const s of sph) {
      const cy = clamp(s.y, b.pos.y + b.r, b.pos.y + b.h - b.r);
      const dx = b.pos.x - s.x, dy = cy - s.y, dz = b.pos.z - s.z, d = Math.hypot(dx, dy, dz);
      if (d < s.r + b.r) {
        let hx = dx, hz = dz; let hl = Math.hypot(hx, hz);
        // push along the hazard's motion when we can, so pendulums actually sweep you
        const h = s.h;
        if (h.type === 'pend' && h.cur) { const sg = Math.cos(this.t / h.period * Math.PI * 2 + (h.phase || 0)) >= 0 ? 1 : -1; hx = h.cur.dir[0] * sg + hx * 0.3; hz = h.cur.dir[1] * sg + hz * 0.3; hl = Math.hypot(hx, hz); }
        if (hl < 1e-4) { hx = 1; hz = 0; hl = 1; }
        const k = (h.type === 'bar' ? 4 : h.type === 'orb' ? 7 : 9) * (b.kind === 'ball' ? 0.8 : 1);
        b.vel.x = hx / hl * k; b.vel.z = hz / hl * k; b.vel.y = Math.max(b.vel.y, 4.5);
        b.pos.x += dx / (d || 1) * (s.r + b.r - d); b.pos.z += dz / (d || 1) * (s.r + b.r - d);
        b.grounded = false; b.ground = null; b.stun = 0.35; b.hitCd = 0.45; b.airPeak = b.pos.y;
        this.events.push({ type: 'hit', b, x: s.x, y: s.y, z: s.z });
        return;
      }
    }
  }

  // ---------------------------------------------------------------------
  stepChains(dt) {
    if (!this.links.length) return;
    const g = 9.8 * dt * dt;
    for (const L of this.links) {
      const a = L.a, b = L.b, n = L.n, p = L.p, o = L.o, seg = L.seg;
      p[0] = a.pos.x; p[1] = a.pos.y + a.waist; p[2] = a.pos.z;
      const e = n * 3; p[e] = b.pos.x; p[e + 1] = b.pos.y + b.waist; p[e + 2] = b.pos.z;
      const gs = this.gravScale(p[1]);
      for (let i = 1; i < n; i++) {
        const k = i * 3;
        const vx = (p[k] - o[k]) * 0.985, vy = (p[k + 1] - o[k + 1]) * 0.985, vz = (p[k + 2] - o[k + 2]) * 0.985;
        o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2];
        p[k] += vx; p[k + 1] += vy - g * gs; p[k + 2] += vz;
      }
      L.contact.fill(0);
      // one broadphase query per link per step (particles barely move during the solver iterations)
      let cy0 = Infinity, cy1 = -Infinity;
      for (let i = 0; i <= n; i++) { const y = p[i * 3 + 1]; if (y < cy0) cy0 = y; if (y > cy1) cy1 = y; }
      const cl = L.cl || (L.cl = []); cl.length = 0;
      for (const q of this.query(cy0 - 1.2, cy1 + 1.2)) if (q.solid) cl.push(q);
      for (let it = 0; it < 10; it++) {
        for (let i = 0; i < n; i++) {
          const k = i * 3, j = k + 3;
          const dx = p[j] - p[k], dy = p[j + 1] - p[k + 1], dz = p[j + 2] - p[k + 2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d <= seg || d < 1e-9) continue;
          const wi = i === 0 ? 0 : 1, wj = i + 1 === n ? 0 : 1, sw = wi + wj; if (!sw) continue;
          const f = (d - seg) / d / sw;
          p[k] += dx * f * wi; p[k + 1] += dy * f * wi; p[k + 2] += dz * f * wi;
          p[j] -= dx * f * wj; p[j + 1] -= dy * f * wj; p[j + 2] -= dz * f * wj;
        }
        if (it % 3 === 2 || it === 9) this.collideParticles(L, cl);
      }
    }
    // pull the bodies along the taut path of the chain (string-pulled through the points where it wraps geometry)
    for (const L of this.links) {
      let y0 = Infinity, y1 = -Infinity; const p = L.p;
      for (let i = 0; i <= L.n; i++) { const y = p[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const nr = L.near || (L.near = []); nr.length = 0;
      for (const q of this.query(y0 - 1, y1 + 1)) if (q.solid) nr.push(q);
    }
    for (let iter = 0; iter < 3; iter++) {
      for (const L of this.links) {
        const a = L.a, b = L.b, n = L.n, p = L.p;
        const ax = a.pos.x, ay = a.pos.y + a.waist, az = a.pos.z, bx = b.pos.x, by = b.pos.y + b.waist, bz = b.pos.z;
        const straight = Math.hypot(bx - ax, by - ay, bz - az);
        // a remote climber that is wildly out of reach is stale network state (regroup, unstuck, lag spike): never yank on it
        if ((!a.local || !b.local) && straight > L.len * 2 + 1) { if (iter === 0) { L.reset(); L.contact.fill(0); L.tension = 0; } L.pathLen = straight; continue; }
        const tp = this.taut(L, ax, ay, az, bx, by, bz);
        let len = tp.len;
        if (!isFinite(len) || (len > L.len * 1.9 + 0.5 && straight < L.len * 1.2)) { L.reset(); L.contact.fill(0); len = straight; tp.dA = null; tp.dB = null; }
        L.pathLen = len;
        const excess = len - L.len;
        if (iter === 0) L.tension = Math.max(0, excess);
        if (excess <= 0.0005) continue;
        const dA = tp.dA || this.unit(bx - ax, by - ay, bz - az, this._uA || (this._uA = [0, 0, 0])), dB = tp.dB || this.unit(ax - bx, ay - by, az - bz, this._uB || (this._uB = [0, 0, 0]));
        // static friction: someone planted and standing still does not budge for a single hanging friend
        const WA = this.planted(a) ? 0 : a.weight(), WB = this.planted(b) ? 0 : b.weight(), S = WA + WB;
        if (S <= 0) continue;
        const ex = Math.min(excess, 0.6);
        // remote climbers get their share too (a prediction: their own client is the authority and the
        // network blend pulls them back), so the local end never ends up tied to a frozen post between updates
        if (a.local || C.PREDICT) { a.pos.x += dA[0] * ex * WA / S; if (a.local || !a.remoteGround) a.pos.y += dA[1] * ex * WA / S; a.pos.z += dA[2] * ex * WA / S; }
        if (b.local || C.PREDICT) { b.pos.x += dB[0] * ex * WB / S; if (b.local || !b.remoteGround) b.pos.y += dB[1] * ex * WB / S; b.pos.z += dB[2] * ex * WB / S; }
        const sep = -(a.vel.x * dA[0] + a.vel.y * dA[1] + a.vel.z * dA[2]) - (b.vel.x * dB[0] + b.vel.y * dB[1] + b.vel.z * dB[2]);
        if (sep > 0) {
          if (iter === 0 && !L.wasTaut && sep > 3) this.events.push({ type: 'clank', L, s: sep });
          if (a.local) { const k = sep * WA / S; a.vel.x += dA[0] * k; a.vel.y += dA[1] * k; a.vel.z += dA[2] * k; if (dA[1] > 0.3 && a.vel.y > 0) a.jumping = false; }
          if (b.local) { const k = sep * WB / S; b.vel.x += dB[0] * k; b.vel.y += dB[1] * k; b.vel.z += dB[2] * k; if (dB[1] > 0.3 && b.vel.y > 0) b.jumping = false; }
        }
        // being hauled up by someone above: lets the climber scramble over the lip
        if (dA[1] > 0.55 && a.local && (!a.grounded || a.kind === 'ball') && WA > 0.5) a.haulT = 0.2;
        if (dB[1] > 0.55 && b.local && (!b.grounded || b.kind === 'ball') && WB > 0.5) b.haulT = 0.2;
        p[0] = a.pos.x; p[1] = a.pos.y + a.waist; p[2] = a.pos.z;
        const e = n * 3; p[e] = b.pos.x; p[e + 1] = b.pos.y + b.waist; p[e + 2] = b.pos.z;
      }
    }
    for (const L of this.links) L.wasTaut = L.tension > 0.02;
    // a climber hanging on a taut chain slowly stops swinging (air drag + flailing)
    const damp = Math.exp(-C.SWING_DAMP * dt);
    for (const b of this.bodies) {
      if (!b.local || b.grounded || b.grp < 0) continue;
      for (const L of this.links) if ((L.a === b || L.b === b) && L.pathLen > L.len * 0.97) { b.vel.x *= damp; b.vel.z *= damp; break; }
    }
  }

  planted(b) { return b.local && b.kind === 'player' && b.grounded && (b.load || 0) <= 1 && Math.hypot(b.input.mx, b.input.mz) < 0.05 && b.mantleT <= 0; }

  unit(x, y, z, o) { const d = Math.sqrt(x * x + y * y + z * z) || 1; o = o || [0, 0, 0]; o[0] = x / d; o[1] = y / d; o[2] = z / d; return o; }

  // shortest path from A to B that respects the chain's wrap points (contact particles)
  taut(L, ax, ay, az, bx, by, bz) {
    const P = this.tpts || (this.tpts = []); P.length = 0;
    P.push(ax, ay, az);
    const p = L.p;
    for (let i = 1; i < L.n; i++) P.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    P.push(bx, by, bz);
    const m = P.length / 3;
    let i = 0, len = 0, first = m - 1, prevLast = 0;
    if (this.los(P, 0, m - 1, L.near)) i = m - 1, len = Math.hypot(bx - ax, by - ay, bz - az);
    while (i < m - 1) {
      let j = m - 1;
      while (j > i + 1 && !this.los(P, i, j, L.near)) j--;
      len += Math.hypot(P[j * 3] - P[i * 3], P[j * 3 + 1] - P[i * 3 + 1], P[j * 3 + 2] - P[i * 3 + 2]);
      if (i === 0) first = j;
      prevLast = i; i = j;
    }
    const out = this.tout || (this.tout = { bA: [0, 0, 0], bB: [0, 0, 0] });
    out.len = len;
    out.dA = this.unit(P[first * 3] - ax, P[first * 3 + 1] - ay, P[first * 3 + 2] - az, out.bA);
    out.dB = this.unit(P[prevLast * 3] - bx, P[prevLast * 3 + 1] - by, P[prevLast * 3 + 2] - bz, out.bB);
    return out;
  }

  // line of sight between two candidate points (boxes shrunk a little so grazing contacts do not block)
  los(P, i, j, list) {
    const x0 = P[i * 3], y0 = P[i * 3 + 1], z0 = P[i * 3 + 2], x1 = P[j * 3], y1 = P[j * 3 + 1], z1 = P[j * 3 + 2];
    const sh = 0.03;
    for (const q of list) {
      if (!q.solid) continue;
      let lx0, lz0, lx1, lz1, ex, ez;
      const wx0 = x0 - q.x, wz0 = z0 - q.z, wx1 = x1 - q.x, wz1 = z1 - q.z;
      if (q.kind === 'box') { lx0 = wx0 * q.cos - wz0 * q.sin; lz0 = wx0 * q.sin + wz0 * q.cos; lx1 = wx1 * q.cos - wz1 * q.sin; lz1 = wx1 * q.sin + wz1 * q.cos; ex = q.hx - sh; ez = q.hz - sh; }
      else { lx0 = wx0; lz0 = wz0; lx1 = wx1; lz1 = wz1; ex = ez = q.r * 0.82; }
      const ly0 = y0 - q.y, ly1 = y1 - q.y, ey = q.hy - sh;
      if (ex <= 0 || ey <= 0 || ez <= 0) continue;
      const r0 = slab(lx0, lx1, ex, 0, 1); if (r0 < 0) continue;
      const r1 = slab(ly0, ly1, ey, SL[0], SL[1]); if (r1 < 0) continue;
      const r2 = slab(lz0, lz1, ez, SL[0], SL[1]); if (r2 < 0) continue;
      return false;
    }
    return true;
  }

  collideParticles(L, list) {
    const p = L.p, o = L.o, n = L.n, r = 0.07;
    for (let i = 1; i < n; i++) {
      const k = i * 3;
      if (p[k + 1] < r) { p[k + 1] = r; o[k] += (p[k] - o[k]) * 0.5; o[k + 2] += (p[k + 2] - o[k + 2]) * 0.5; }
      for (const q of list) {
        if (!q.solid) continue;
        const ly = p[k + 1] - q.y; if (Math.abs(ly) >= q.hy + r) continue;
        if (q.kind === 'box') {
          const wx = p[k] - q.x, wz = p[k + 2] - q.z;
          const lx = wx * q.cos - wz * q.sin, lz = wx * q.sin + wz * q.cos;
          if (Math.abs(lx) >= q.hx + r || Math.abs(lz) >= q.hz + r) continue;
          const pxp = q.hx + r - lx, pxn = q.hx + r + lx, pyp = q.hy + r - ly, pyn = q.hy + r + ly, pzp = q.hz + r - lz, pzn = q.hz + r + lz;
          let m = pyp, ax = 1;
          if (pxp < m) { m = pxp; ax = 2; } if (pxn < m) { m = pxn; ax = 3; } if (pzp < m) { m = pzp; ax = 4; } if (pzn < m) { m = pzn; ax = 5; } if (pyn < m) { m = pyn; ax = 6; }
          if (ax === 1) p[k + 1] += m; else if (ax === 6) p[k + 1] -= m;
          else {
            const lnx = ax === 2 ? 1 : ax === 3 ? -1 : 0, lnz = ax === 4 ? 1 : ax === 5 ? -1 : 0;
            p[k] += (lnx * q.cos + lnz * q.sin) * m; p[k + 2] += (-lnx * q.sin + lnz * q.cos) * m;
          }
          // friction
          L.contact[i] = 1;
          o[k] += (p[k] - o[k]) * 0.4; o[k + 2] += (p[k + 2] - o[k + 2]) * 0.4;
          if (q.moving) { p[k] += q.dx * 0.5; p[k + 2] += q.dz * 0.5; }
        } else {
          const dx = p[k] - q.x, dz = p[k + 2] - q.z, d = Math.hypot(dx, dz);
          if (d >= q.r + r) continue;
          const side = q.r + r - d, up = q.hy + r - ly, down = q.hy + r + ly;
          if (up <= side && up <= down) p[k + 1] += up;
          else if (down < side) p[k + 1] -= down;
          else { const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0; p[k] += nx * side; p[k + 2] += nz * side; }
          L.contact[i] = 1;
          o[k] += (p[k] - o[k]) * 0.4; o[k + 2] += (p[k + 2] - o[k + 2]) * 0.4;
        }
      }
      // spire
      const dsx = p[k], dsz = p[k + 2], ds = Math.hypot(dsx, dsz);
      if (ds < 4.5 + r && ds > 1e-6) { p[k] = dsx / ds * (4.5 + r); p[k + 2] = dsz / ds * (4.5 + r); L.contact[i] = 1; }
    }
  }
}
