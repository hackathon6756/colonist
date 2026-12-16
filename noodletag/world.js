// Noodle Tag world: data-driven arenas, character physics, hazards, nav graph.
import * as THREE from './three.min.js';

export const R = 0.42, H = 1.75, STEP = 0.45;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function wave(kind, u) {
  u = u - Math.floor(u);
  switch (kind) {
    case 'tri': return u < 0.5 ? 4 * u - 1 : 3 - 4 * u;
    case 'piston': if (u < 0.07) return 1 - Math.pow(1 - u / 0.07, 3); if (u < 0.3) return 1; if (u < 0.7) return 1 - (u - 0.3) / 0.4; return 0;
    case 'sink': if (u < 0.62) return 0; if (u < 0.72) return (u - 0.62) / 0.1; if (u < 0.88) return 1; return 1 - (u - 0.88) / 0.12;
    case 'pop': if (u < 0.8) return 0; if (u < 0.84) return (u - 0.8) / 0.04; if (u < 0.92) return 1; return 1 - (u - 0.92) / 0.08;
    case 'smooth': return 0.5 - 0.5 * Math.cos(TAU * u);
    default: return Math.sin(TAU * u);
  }
}
// returns 0..1 how close a hazard is to triggering (for warnings)
function warnLevel(kind, u) {
  u = u - Math.floor(u);
  if (kind === 'sink') return u > 0.45 && u < 0.62 ? (u - 0.45) / 0.17 : 0;
  if (kind === 'piston') return u > 0.85 ? (u - 0.85) / 0.15 : 0;
  if (kind === 'pop') return u > 0.66 && u < 0.8 ? (u - 0.66) / 0.14 : 0;
  return 0;
}

// cheap deterministic hash noise
function hash(n) { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); }

export class World {
  constructor(map) {
    this.map = map;
    this.g = map.gravity || 24;
    this.killY = map.killY ?? -8;
    this.lavaY = map.mech && map.mech.lava ? map.mech.lava.y : null;
    this.prims = []; this.solids = []; this.anims = [];
    map.prims.forEach(p => this.addPrim(Object.assign({}, p)));
    this.t = 0;
    this.update(0, 0);
    this.update(0, 0);
  }
  addPrim(p, parent) {
    p.y = p.y || 0; p.ry = p.ry || 0;
    p.cx = p.x; p.cy = p.y; p.cz = p.z; p.cry = p.ry;
    p.px = p.x; p.py = p.y; p.pz = p.z; p.pry = p.ry;
    p.vx = p.vy = p.vz = 0; p.wy = 0; p.warn = 0;
    if (p.t === 'box' || p.t === 'ramp') { p.hw = p.w / 2; p.hd = p.d / 2; p.br = Math.hypot(p.hw, p.hd); }
    else if (p.t === 'cyl') p.br = p.r;
    p.solid = !p.deco && (p.t === 'box' || p.t === 'ramp' || p.t === 'cyl');
    p.id = this.prims.length; this.prims.push(p);
    if (p.solid) this.solids.push(p);
    if (p.anim) this.anims.push(p);
    return p;
  }
  // ---------- time ----------
  update(t, dt) {
    this.t = t;
    for (const p of this.anims) {
      p.px = p.cx; p.py = p.cy; p.pz = p.cz; p.pry = p.cry;
      const a = p.anim; let x = p.x, y = p.y, z = p.z, ry = p.ry;
      const u = t / (a.per || 1) + (a.ph || 0);
      if (a.move) { const w = wave(a.wave, u); x += a.move[0] * w; y += a.move[1] * w; z += a.move[2] * w; p.warn = warnLevel(a.wave, u); }
      if (a.spin) ry += a.spin * t;
      if (a.rock) ry += a.rock * Math.sin(TAU * u);
      if (a.orbit) {
        const ang = TAU * u; x += a.orbit[0] * Math.cos(ang); z += a.orbit[1] * Math.sin(ang);
        if (a.face) ry = Math.atan2(-a.orbit[0] * Math.sin(ang), a.orbit[1] * Math.cos(ang)) + (a.face === 2 ? Math.PI / 2 : 0);
      }
      if (a.path) {
        if (!a._len) { a._seg = []; let L = 0; for (let i = 0; i < a.path.length; i++) { const A = a.path[i], B = a.path[(i + 1) % a.path.length]; const l = Math.hypot(B[0] - A[0], B[1] - A[1]); a._seg.push(l); L += l; } a._len = L; }
        let d = (u - Math.floor(u)) * a._len, i = 0;
        while (d > a._seg[i]) { d -= a._seg[i]; i++; }
        const A = a.path[i], B = a.path[(i + 1) % a.path.length], f = d / a._seg[i];
        x = A[0] + (B[0] - A[0]) * f; z = A[1] + (B[1] - A[1]) * f;
        ry = Math.atan2(B[0] - A[0], B[1] - A[1]);
      }
      p.cx = x; p.cy = y; p.cz = z; p.cry = ry;
      if (dt > 0) {
        let dry = ry - p.pry; dry = Math.atan2(Math.sin(dry), Math.cos(dry));
        const dx = x - p.px, dy = y - p.py, dz = z - p.pz;
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 3) { p.vx = p.vy = p.vz = 0; p.wy = 0; p.jump = true; }
        else { p.vx = dx / dt; p.vy = dy / dt; p.vz = dz / dt; p.wy = dry / dt; p.jump = false; }
      } else { p.vx = p.vy = p.vz = 0; p.wy = 0; p.jump = true; }
    }
  }
  // ---------- geometry queries ----------
  local(p, x, z, usePrev) {
    const cx = usePrev ? p.px : p.cx, cz = usePrev ? p.pz : p.cz, ry = usePrev ? p.pry : p.cry;
    const dx = x - cx, dz = z - cz; const c = Math.cos(ry), s = Math.sin(ry);
    return [dx * c - dz * s, dx * s + dz * c];
  }
  toWorld(p, lx, lz) { const c = Math.cos(p.cry), s = Math.sin(p.cry); return [p.cx + lx * c + lz * s, p.cz - lx * s + lz * c]; }
  topAt(p, lx, lz) {
    if (p.t === 'ramp') return p.cy + p.h * (clamp(lz, -p.hd, p.hd) + p.hd) / (2 * p.hd);
    return p.cy + p.h;
  }
  // ground height at a point (for spawns, nav, effects)
  groundAt(x, z, maxY = 1e9, r = 0) {
    let best = -1e9, bp = null;
    for (const p of this.solids) {
      const dx = x - p.cx, dz = z - p.cz; if (dx * dx + dz * dz > (p.br + r + 0.01) ** 2) continue;
      const [lx, lz] = this.local(p, x, z);
      let inside;
      if (p.t === 'cyl') inside = Math.hypot(lx, lz) <= p.r + r; else inside = Math.abs(lx) <= p.hw + r && Math.abs(lz) <= p.hd + r;
      if (!inside) continue;
      const top = this.topAt(p, lx, lz);
      if (top <= maxY && top > best) { best = top; bp = p; }
    }
    return [best, bp];
  }
  // carry a point riding an animated prim from prev to current transform
  carry(p, ch) {
    if (p.jump) return;
    const [lx, lz] = this.local(p, ch.x, ch.z, true);
    const c = Math.cos(p.cry), s = Math.sin(p.cry);
    const nx = p.cx + lx * c + lz * s, nz = p.cz - lx * s + lz * c;
    ch.x = nx; ch.z = nz; ch.y += p.cy - p.py;
    let dry = p.cry - p.pry; dry = Math.atan2(Math.sin(dry), Math.cos(dry));
    ch.face += dry;
  }
  // ---------- mechanics ----------
  wind(t) {
    const w = this.map.mech && this.map.mech.wind; if (!w) return null;
    const per = w.every, k = Math.floor(t / per), u = t - k * per;
    const ang = (w.dir != null ? w.dir : 0) + (w.spin ? hash(k + 3) * TAU : 0);
    let s = 0, warn = 0;
    if (u > per - w.len) { const g = (u - (per - w.len)) / w.len; s = Math.sin(Math.PI * Math.min(1, g * 1.4)) * w.str; }
    else if (u > per - w.len - 1.3) warn = 1;
    const nang = (w.dir != null ? w.dir : 0) + (w.spin ? hash(k + 3) * TAU : 0);
    return { ax: Math.sin(ang) * s, az: Math.cos(ang) * s, s, warn, ang: nang };
  }
  rockAngle(t) { const r = this.map.mech && this.map.mech.rock; if (!r) return 0; return r.amp * Math.sin(TAU * t / r.per); }
  // cannonballs: deterministic from time
  balls(t) {
    const cs = this.map.mech && this.map.mech.cannons; if (!cs) return [];
    const out = [];
    cs.forEach((c, i) => {
      const sp = c.speed || 15, life = c.range / sp;
      const k = Math.floor((t - c.off) / c.every), ft = c.off + k * c.every, age = t - ft;
      const L = Math.hypot(c.dir[0], c.dir[1]), dx = c.dir[0] / L, dz = c.dir[1] / L;
      if (k >= 0 && age >= 0 && age < life) out.push({ i, x: c.x + dx * sp * age, y: (c.y || 0.9), z: c.z + dz * sp * age, dx, dz, sp, r: 0.55, age });
      const nxt = ft + c.every - t; c._warn = nxt < 1.2 ? 1 - nxt / 1.2 : 0; c._fired = age < 0.25 && age >= 0 && k >= 0;
    });
    return out;
  }
  // ---------- character physics ----------
  // ch: {x,y,z,vx,vy,vz,face,onGround,gPrim,...}; inp: {mx, mz, speed}
  stepChar(ch, inp, dt, t) {
    const m = this.map, mech = m.mech || {};
    let gp = ch.onGround ? ch.gPrim : null;
    if (gp && gp.anim) this.carry(gp, ch);
    const surf = gp ? gp.surf : null;
    let maxS = inp.speed, acc = ch.onGround ? 46 : 16, fric = ch.onGround ? 30 : 0.6;
    if (surf === 'ice') { acc = 7; fric = 0.9; maxS *= 1.15; }
    else if (surf === 'sand') { maxS *= 0.55; }
    else if (surf === 'snow') { maxS *= 0.82; }
    else if (surf === 'foam') { maxS *= 0.5; acc = 20; }
    if (ch.noControl) { acc = ch.onGround ? 0 : 0; }
    // surface velocity (conveyors)
    let svx = 0, svz = 0;
    if (gp && gp.conv) { const c = Math.cos(gp.cry), s = Math.sin(gp.cry); svx = gp.conv[0] * c + gp.conv[1] * s; svz = -gp.conv[0] * s + gp.conv[1] * c; }
    const w = this.wind(t);
    if (w && w.s) { svx += w.ax; svz += w.az; }
    if (mech.rock && ch.onGround) svz += Math.sin(this.rockAngle(t)) * 34;
    const tvx = inp.mx * maxS + svx, tvz = inp.mz * maxS + svz;
    const hasIn = (inp.mx || inp.mz) && !ch.noControl;
    if (ch.onGround) {
      // relative to surface
      let rvx = ch.vx - svx, rvz = ch.vz - svz;
      if (hasIn) {
        let dx = tvx - ch.vx, dz = tvz - ch.vz; const d = Math.hypot(dx, dz), a = acc * dt;
        if (d > a) { dx *= a / d; dz *= a / d; } ch.vx += dx; ch.vz += dz;
        // keep sliding feel on ice
      } else {
        const sp = Math.hypot(rvx, rvz), f = fric * dt * (ch.noControl ? 0.6 : 1);
        const ns = Math.max(0, sp - f); if (sp > 0) { rvx *= ns / sp; rvz *= ns / sp; }
        ch.vx = rvx + svx; ch.vz = rvz + svz;
      }
    } else if (hasIn) {
      let dx = tvx - ch.vx, dz = tvz - ch.vz; const d = Math.hypot(dx, dz), a = acc * dt;
      if (d > a) { dx *= a / d; dz *= a / d; }
      // air control never slows a fast launch much
      ch.vx += dx; ch.vz += dz;
    }
    // external forces
    if (w && w.s && !ch.onGround) { ch.vx += w.ax * 2.5 * dt; ch.vz += w.az * 2.5 * dt; }
    if (w && w.s && ch.onGround && !hasIn) { ch.vx += (w.ax - ch.vx) * Math.min(1, 6 * dt); ch.vz += (w.az - ch.vz) * Math.min(1, 6 * dt); }

    ch.vy -= this.g * dt; if (ch.vy < -26) ch.vy = -26;
    ch.x += ch.vx * dt; ch.y += ch.vy * dt; ch.z += ch.vz * dt;
    // collide
    const wasGround = ch.onGround; ch.onGround = false; ch.hitKnock = null;
    let ground = -1e9, gPrim = null;
    for (let it = 0; it < 2; it++) {
      ground = -1e9; gPrim = null;
      for (const p of this.solids) {
        const dx = ch.x - p.cx, dz = ch.z - p.cz, rr = p.br + R;
        if (dx * dx + dz * dz > rr * rr) continue;
        const bottom = p.cy; if (ch.y + H <= bottom) continue;
        const [lx, lz] = this.local(p, ch.x, ch.z);
        let ox, oz, d2, inside, top, cyl = p.t === 'cyl';
        if (cyl) { const d = Math.hypot(lx, lz); if (d >= p.r + R) continue; inside = d <= p.r + R * 0.5; top = p.cy + p.h; d2 = d > p.r ? (d - p.r) ** 2 : 0; }
        else {
          const cx = clamp(lx, -p.hw, p.hw), cz = clamp(lz, -p.hd, p.hd); ox = lx - cx; oz = lz - cz; d2 = ox * ox + oz * oz;
          if (d2 >= R * R) continue;
          inside = Math.abs(lx) <= p.hw + R * 0.5 && Math.abs(lz) <= p.hd + R * 0.5; top = this.topAt(p, lx, lz);
        }
        if (ch.y >= top - STEP && !(p.t === 'ramp' && false)) {
          if (inside && top > ground) { ground = top; gPrim = p; }
          continue;
        }
        // ceiling bump
        if (ch.y < bottom && ch.vy > 0 && ch.y + H - bottom < 0.6 && (cyl ? Math.hypot(lx, lz) < p.r : (Math.abs(lx) < p.hw && Math.abs(lz) < p.hd))) { ch.y = bottom - H; ch.vy = 0; continue; }
        if (ch.y < bottom && ch.y + H - bottom < 0.25) continue;
        // wall push (local)
        let nx, nz, push;
        if (cyl) { const d = Math.hypot(lx, lz) || 1e-6; nx = lx / d; nz = lz / d; push = p.r + R - d; }
        else if (d2 > 1e-9) { const d = Math.sqrt(d2); nx = ox / d; nz = oz / d; push = R - d; }
        else { const px = p.hw - Math.abs(lx), pz = p.hd - Math.abs(lz); if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; push = px + R; } else { nx = 0; nz = Math.sign(lz) || 1; push = pz + R; } }
        const c = Math.cos(p.cry), s = Math.sin(p.cry);
        const wx = nx * c + nz * s, wz = -nx * s + nz * c;
        ch.x += wx * push; ch.z += wz * push;
        // velocity of the prim at contact (linear + spin)
        let pvx = p.vx, pvz = p.vz;
        if (p.wy) { const rx = ch.x - p.cx, rz = ch.z - p.cz; pvx += p.wy * rz; pvz += -p.wy * rx; }
        const rvx = ch.vx - pvx, rvz = ch.vz - pvz, vn = rvx * wx + rvz * wz;
        if (vn < 0) {
          const e = p.bwall ? 1.0 : 0; ch.vx -= (1 + e) * vn * wx; ch.vz -= (1 + e) * vn * wz;
          if (p.bwall && -vn > 2) ch.hitKnock = { x: wx * p.bwall * 0.5, y: 3, z: wz * p.bwall * 0.5, flop: 0, bump: true };
        }
        const pn = pvx * wx + pvz * wz;
        if (p.bump) ch.hitKnock = { x: wx * p.bump, y: 3.5, z: wz * p.bump, flop: p.bumpFlop || 0, bump: true, prim: p.id };
        else if (p.knock && (pn > 0.8 || p.knockAny)) ch.hitKnock = { x: wx * p.knock, y: Math.min(9, p.knock * 0.55), z: wz * p.knock, flop: 0.9, prim: p.id };
      }
    }
    if (gPrim && ch.y <= ground + 0.02 && ch.vy <= 0.5) {
      ch.land = ch.onGroundPrev === false ? -ch.vy : 0;
      ch.y = ground; if (ch.vy < 0) ch.vy = 0; ch.onGround = true; ch.gPrim = gPrim;
    } else if (gPrim && wasGround && ch.vy <= 0.5 && ch.y - ground < 0.4 && ch.y > ground) {
      ch.y = ground; ch.vy = 0; ch.onGround = true; ch.gPrim = gPrim; ch.land = 0;
    } else { ch.gPrim = null; ch.land = 0; }
    // inherit platform vertical motion when leaving
    if (ch.onGround && gPrim) {
      if (gPrim.bounce) { ch.vy = gPrim.bounce; ch.onGround = false; ch.bounced = gPrim.bounce; }
      if (gPrim.pad && (!gPrim.anim || gPrim.anim.wave !== 'pop' || this.padOn(gPrim, t))) {
        const c = Math.cos(gPrim.cry), s = Math.sin(gPrim.cry), P = gPrim.pad;
        ch.vx = P[0] * c + P[2] * s; ch.vz = -P[0] * s + P[2] * c; ch.vy = P[1]; ch.onGround = false; ch.bounced = P[1]; ch.padded = 0.9;
      }
      if (gPrim.kill) ch.dead = 'lava';
    }
    ch.onGroundPrev = ch.onGround;
    // portals
    if (mech.portals && !(ch.portalCd > 0)) {
      for (const pr of mech.portals) {
        for (let k = 0; k < 2; k++) {
          const A = pr[k], B = pr[1 - k];
          if (Math.hypot(ch.x - A[0], ch.z - A[2]) < 0.8 && Math.abs(ch.y - A[1]) < 1) {
            const sp = Math.max(4, Math.hypot(ch.vx, ch.vz)); const ex = B[3] || 0;
            ch.x = B[0] + Math.sin(ex) * 1.3; ch.z = B[2] + Math.cos(ex) * 1.3; ch.y = B[1] + 0.05;
            ch.vx = Math.sin(ex) * sp; ch.vz = Math.cos(ex) * sp; ch.face = ex; ch.portalCd = 1.0; ch.teleported = [A, B]; k = 2; break;
          }
        }
        if (ch.teleported) break;
      }
    }
    // hazards
    if (mech.cannons) for (const b of this.balls(t)) {
      if (Math.hypot(ch.x - b.x, ch.z - b.z) < b.r + R && ch.y < b.y + 0.6 && ch.y + H > b.y - 0.6) ch.hitKnock = { x: b.dx * 8.5, y: 4.2, z: b.dz * 8.5, flop: 1.1, ball: b.i };
    }
    if (this.lavaY != null && ch.y < this.lavaY + 0.05) ch.dead = 'lava';
    if (ch.y < this.killY) ch.dead = 'fall';
    // embedded safety: if center is deep inside a solid, pop on top
    for (const p of this.solids) {
      if (p.cy > ch.y + 1 || p.cy + (p.h || 0) < ch.y + 0.2) continue;
      const dx = ch.x - p.cx, dz = ch.z - p.cz; if (dx * dx + dz * dz > p.br * p.br) continue;
      const [lx, lz] = this.local(p, ch.x, ch.z);
      const deep = p.t === 'cyl' ? Math.hypot(lx, lz) < p.r - 0.15 : (Math.abs(lx) < p.hw - 0.15 && Math.abs(lz) < p.hd - 0.15);
      if (deep) { const top = this.topAt(p, lx, lz); if (top - ch.y > STEP) { ch.embed = (ch.embed || 0) + dt; if (ch.embed > 0.25) { ch.y = top + 0.05; ch.vy = 0; ch.embed = 0; } } }
    }
  }
  padOn(p, t) { const a = p.anim; const u = t / a.per + (a.ph || 0); const w = wave('pop', u); return w > 0.5 && p.vy > 0; }

  // ---------- nav ----------
  buildNav() {
    const m = this.map, [x0, z0, x1, z1] = m.bounds, cs = m.cell || 1;
    const nx = Math.ceil((x1 - x0) / cs), nz = Math.ceil((z1 - z0) / cs);
    const cells = new Array(nx * nz); const nodes = [];
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const x = x0 + (ix + 0.5) * cs, z = z0 + (iz + 0.5) * cs; const list = [];
      const tops = [];
      for (const p of this.solids) {
        if (p.noNav) continue;
        const dx = x - p.cx, dz = z - p.cz; if (dx * dx + dz * dz > p.br * p.br + 0.01) continue;
        const [lx, lz] = this.local(p, x, z);
        const ins = p.t === 'cyl' ? Math.hypot(lx, lz) < p.r - 0.12 : (Math.abs(lx) < p.hw - 0.12 && Math.abs(lz) < p.hd - 0.12);
        if (!ins) continue;
        tops.push({ y: this.topAt(p, lx, lz), p });
      }
      tops.sort((a, b) => b.y - a.y);
      let lastY = 1e9;
      for (const tp of tops) {
        if (lastY - tp.y < 0.3) continue;
        lastY = tp.y;
        if (tp.p.kill || tp.p.bounce && tp.p.noStand) continue;
        if (tp.y < this.killY + 0.5) continue;
        if (this.lavaY != null && tp.y < this.lavaY + 0.2 && !tp.p.anim) continue;
        if (!this.clearAt(x, z, tp.y, tp.p)) continue;
        const n = { i: nodes.length, x, y: tp.y, z, ix, iz, p: tp.p, dyn: !!tp.p.anim, e: [] };
        nodes.push(n); list.push(n);
      }
      cells[iz * nx + ix] = list;
    }
    const nav = { nodes, cells, nx, nz, x0, z0, cs };
    const near = (a, b, cx, cz) => { const L = cells[cz * nx + cx]; return L || []; };
    for (const n of nodes) {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const cx = n.ix + dx, cz = n.iz + dz; if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) continue;
        for (const m2 of near(n, null, cx, cz)) {
          const dh = m2.y - n.y;
          let ok = dh <= 0.44 || (n.p === m2.p && n.p.t === 'ramp') || ((n.dyn || m2.dyn) && dh < 1.2);
          if (dh < -7) ok = false;
          if (!ok) continue;
          {
            const mx = (n.x + m2.x) / 2, mz = (n.z + m2.z) / 2; const my = Math.max(n.y, m2.y);
            const [gy] = this.groundAt(mx, mz, my + STEP); if (gy < Math.min(n.y, m2.y) - 0.5 && dh > -0.5) continue;
            if (!this.clearAt(mx, mz, Math.max(gy, Math.min(n.y, m2.y)), null, dx && dz ? 0.36 : 0.3)) continue;
            if (dh < -0.5 && !this.clearAt(mx, mz, n.y, null, dx && dz ? 0.36 : 0.3)) continue;
          }
          const cost = Math.hypot(dx, dz) * cs * (m2.dyn ? 1.6 : 1) * (m2.p.surf === 'sand' || m2.p.surf === 'foam' ? 1.6 : 1) * (m2.p.knock ? 3 : 1) + (dh < -0.5 ? 0.5 : 0);
          n.e.push({ to: m2.i, c: cost });
        }
      }
    }
    for (const L of (m.links || [])) {
      const a = this.nearestNode(nav, L.a[0], L.a[1], L.a[2]), b = this.nearestNode(nav, L.b[0], L.b[1], L.b[2]);
      if (!a || !b) { console.warn('bad link', m.id, L); continue; }
      a.e.push({ to: b.i, c: Math.hypot(a.x - b.x, a.z - b.z) * (L.cost || 1) + 1, k: L.k || 'walk', tx: L.b[0], tz: L.b[2] });
      if (L.two) b.e.push({ to: a.i, c: Math.hypot(a.x - b.x, a.z - b.z) * (L.cost || 1) + 1, k: L.k || 'walk', tx: L.a[0], tz: L.a[2] });
    }
    for (const pr of (m.mech && m.mech.portals) || []) {
      const a = this.nearestNode(nav, pr[0][0], pr[0][1], pr[0][2]), b = this.nearestNode(nav, pr[1][0], pr[1][1], pr[1][2]);
      if (a && b) { a.e.push({ to: b.i, c: 2, k: 'portal', tx: pr[0][0], tz: pr[0][2] }); b.e.push({ to: a.i, c: 2, k: 'portal', tx: pr[1][0], tz: pr[1][2] }); }
    }
    this.nav = nav;
    return nav;
  }
  hasNode(nav, ix, iz, y1, y2) {
    if (ix < 0 || iz < 0 || ix >= nav.nx || iz >= nav.nz) return false;
    const L = nav.cells[iz * nav.nx + ix]; if (!L) return false;
    return L.some(n => n.y > Math.min(y1, y2) - 0.5 && n.y < Math.max(y1, y2) + 0.5);
  }
  clearAt(x, z, y, self, rad = R * 0.9) {
    for (const p of this.solids) {
      if (p === self) continue;
      const dx = x - p.cx, dz = z - p.cz, rr = p.br + rad; if (dx * dx + dz * dz > rr * rr) continue;
      if (p.cy >= y + H - 0.1) continue;
      const [lx, lz] = this.local(p, x, z);
      let ov;
      if (p.t === 'cyl') ov = Math.hypot(lx, lz) < p.r + rad;
      else { const cx = clamp(lx, -p.hw, p.hw), cz = clamp(lz, -p.hd, p.hd); ov = (lx - cx) ** 2 + (lz - cz) ** 2 < rad * rad; }
      if (!ov) continue;
      const top = this.topAt(p, lx, lz);
      if (top > y + STEP && !p.anim) return false;
      if (top > y + STEP && p.anim && !p.knock) return false;
    }
    return true;
  }
  nearestNode(nav, x, y, z) {
    nav = nav || this.nav;
    const ix = Math.floor((x - nav.x0) / nav.cs), iz = Math.floor((z - nav.z0) / nav.cs);
    let best = null, bd = 1e9;
    for (let r = 0; r <= 4 && (!best || r <= 1); r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const cx = ix + dx, cz = iz + dz; if (cx < 0 || cz < 0 || cx >= nav.nx || cz >= nav.nz) continue;
        for (const n of nav.cells[cz * nav.nx + cx]) {
          const dy = y == null ? 0 : (n.y - y);
          const d = Math.hypot(n.x - x, n.z - z) + (dy > 0.6 ? dy * 4 : Math.abs(dy) * 0.8);
          if (d < bd) { bd = d; best = n; }
        }
      }
    }
    return best;
  }
  // A* with optional extra cost
  path(a, b, extra) {
    const nav = this.nav, N = nav.nodes;
    if (!a || !b) return null; if (a === b) return [a];
    const g = new Map(), from = new Map(), how = new Map();
    const heap = [[0, a.i]]; g.set(a.i, 0);
    const hd = n => Math.hypot(n.x - b.x, n.z - b.z);
    let pops = 0;
    while (heap.length) {
      const [f, i] = hpop(heap); if (++pops > 6000) break;
      if (i === b.i) {
        const out = [b]; let c = b.i; while (from.has(c)) { const pr = from.get(c); out.push(Object.assign({}, N[pr], { link: how.get(c) })); c = pr; }
        out.reverse(); // nodes with .link meaning edge from this node to the next
        return out;
      }
      const n = N[i], gi = g.get(i);
      for (const e of n.e) {
        const tp = N[e.to].p, sinking = tp.anim && tp.anim.wave === 'sink' && (tp.warn > 0 || tp.cy < tp.y - 0.1);
        const ng = gi + e.c + (sinking ? 25 : 0) + (extra ? extra(N[e.to]) : 0);
        if (ng < (g.has(e.to) ? g.get(e.to) : 1e18)) { g.set(e.to, ng); from.set(e.to, i); how.set(e.to, e); hpush(heap, [ng + hd(N[e.to]), e.to]); }
      }
    }
    return null;
  }
}
function hpush(h, v) { h.push(v); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
function hpop(h) { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; }

// ======================= visuals =======================
const texCache = {};
function canvasTex(kind) {
  if (texCache[kind]) return texCache[kind];
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const fill = (col) => { g.fillStyle = col; g.fillRect(0, 0, 128, 128); };
  switch (kind) {
    case 'stripes': fill('#fff'); g.fillStyle = '#9a9a9a'; for (let i = -128; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 + 128, 128); g.lineTo(i + 128, 128); g.fill(); } break;
    case 'belt': fill('#fff'); g.fillStyle = '#777'; for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 10); g.fillStyle = '#ccc'; for (let y = 16; y < 128; y += 32) { g.beginPath(); g.moveTo(40, y + 10); g.lineTo(64, y - 4); g.lineTo(88, y + 10); g.lineTo(80, y + 12); g.lineTo(64, y + 4); g.lineTo(48, y + 12); g.fill(); } break;
    case 'checker': fill('#fff'); g.fillStyle = '#bbb'; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2) g.fillRect(x * 32, y * 32, 32, 32); break;
    case 'tiles': fill('#fff'); g.strokeStyle = '#c9c9c9'; g.lineWidth = 4; for (let i = 0; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } break;
    case 'planks': fill('#fff'); g.fillStyle = '#d8d8d8'; for (let y = 0; y < 128; y += 32) { g.fillRect(0, y, 128, 2); g.fillRect(((y / 32) % 2) * 64 + 20, y, 2, 32); } for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(Math.random() * 128, Math.random() * 128, 18, 2); } break;
    case 'grass': fill('#fff'); for (let i = 0; i < 700; i++) { const v = 200 + Math.random() * 55 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 5); } break;
    case 'noise': fill('#fff'); for (let i = 0; i < 900; i++) { const v = 205 + Math.random() * 50 | 0; g.fillStyle = `rgb(${v},${v},${v})`; const s = 2 + Math.random() * 5; g.fillRect(Math.random() * 128, Math.random() * 128, s, s); } break;
    case 'bricks': fill('#fff'); g.fillStyle = '#cfcfcf'; for (let y = 0; y < 128; y += 16) { g.fillRect(0, y, 128, 3); for (let x = ((y / 16) % 2) * 16; x < 128; x += 32) g.fillRect(x, y, 3, 16); } break;
    case 'hedge': fill('#fff'); for (let i = 0; i < 500; i++) { const v = 170 + Math.random() * 85 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 4, 0, 7); g.fill(); } break;
    case 'dots': fill('#fff'); g.fillStyle = '#d0d0d0'; for (let y = 8; y < 128; y += 32) for (let x = 8; x < 128; x += 32) { g.beginPath(); g.arc(x + (y % 64 ? 16 : 0), y, 7, 0, 7); g.fill(); } break;
    case 'lava': {
      // seamless: every blob is drawn at all 9 wrap offsets so tiles never show seams
      fill('#ff5a00');
      const blob = (x, y, r, col) => { for (const ox of [-128, 0, 128]) for (const oy of [-128, 0, 128]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(255,90,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x + ox, y + oy, r, 0, 7); g.fill(); } };
      for (let i = 0; i < 9; i++) blob(Math.random() * 128, Math.random() * 128, 18 + Math.random() * 22, 'rgba(255,200,40,.9)');
      for (let i = 0; i < 12; i++) blob(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 12, 'rgba(120,10,0,.55)');
      break;
    }
    case 'water': fill('#fff'); g.strokeStyle = 'rgba(160,160,160,.7)'; g.lineWidth = 3; for (let y = 10; y < 128; y += 22) { g.beginPath(); for (let x = 0; x <= 128; x += 8) g.lineTo(x, y + Math.sin(x / 10 + y) * 4); g.stroke(); } break;
    default: fill('#fff');
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache[kind] = t; return t;
}
export { canvasTex };

function scaleBoxUV(geo, w, h, d, ts) {
  const uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / ts, uv.getY(i) * dims[f][1] / ts); }
}
function wedgeGeo(w, h, d) {
  const hw = w / 2, hd = d / 2; const P = [];
  const quad = (a, b, c, e) => P.push(...a, ...b, ...c, ...a, ...c, ...e);
  const A = [-hw, 0, -hd], B = [hw, 0, -hd], C = [hw, 0, hd], D = [-hw, 0, hd], E = [-hw, h, hd], F = [hw, h, hd];
  quad(A, D, F, B); // wrong winding fixed below by computeVertexNormals + double check
  P.length = 0;
  quad(A, E, F, B);       // top slope
  quad(D, C, F, E);       // back
  quad(A, B, C, D);       // bottom
  P.push(...A, ...D, ...E); // left side
  P.push(...B, ...F, ...C); // right side
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  // planar uv
  const uv = []; for (let i = 0; i < P.length; i += 3) { uv.push((P[i] + P[i + 1] * 0.0) / 2, (P[i + 2] + P[i + 1]) / 2); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}

const matCache = new Map();
export function mat(col, o = {}) {
  const key = col + '|' + (o.tex || '') + '|' + (o.em || '') + '|' + (o.op || 1) + '|' + (o.flat ? 1 : 0) + '|' + (o.basic ? 1 : 0);
  if (!o.unique && matCache.has(key)) return matCache.get(key);
  const P = { color: new THREE.Color(col) };
  if (o.tex) P.map = o.texObj || canvasTex(o.tex);
  if (o.em) { P.emissive = new THREE.Color(o.em); P.emissiveIntensity = o.emi || 1; }
  if (o.op && o.op < 1) { P.transparent = true; P.opacity = o.op; P.depthWrite = false; }
  if (o.flat) P.flatShading = true;
  const m = o.basic ? new THREE.MeshBasicMaterial(P) : new THREE.MeshLambertMaterial(P);
  if (!o.unique) matCache.set(key, m);
  return m;
}

function primGeo(p) {
  let g;
  const ts = p.ts || 2;
  switch (p.t) {
    case 'box': case 'dbox': {
      const h = p.vh ?? p.h; // visual height may be lower than the collider (fences)
      g = new THREE.BoxGeometry(p.w, h, p.d); if (p.tex) scaleBoxUV(g, p.w, h, p.d, ts); g.translate(0, h / 2, 0); break;
    }
    case 'ramp': g = wedgeGeo(p.w, p.h, p.d); if (p.tex) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 / ts, uv.getY(i) * 2 / ts); } break;
    case 'cyl': case 'dcyl': g = new THREE.CylinderGeometry(p.rt ?? p.r, p.r, p.h, p.seg || (p.r > 2 ? 40 : 20)); if (p.tex) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * p.r * 6 / ts, uv.getY(i) * p.h / ts); } g.translate(0, p.h / 2, 0); break;
    case 'sph': g = new THREE.SphereGeometry(p.r, p.seg || 16, Math.max(8, (p.seg || 16) * 0.66 | 0)); if (p.sy) g.scale(1, p.sy, 1); break;
    case 'cone': g = new THREE.ConeGeometry(p.r, p.h, p.seg || 14); g.translate(0, p.h / 2, 0); break;
    case 'torus': g = new THREE.TorusGeometry(p.r, p.tube || 0.15, 10, 28, p.arc || TAU); break;
    case 'ico': g = new THREE.IcosahedronGeometry(p.r, p.det || 0); if (p.sy) g.scale(1, p.sy, 1); break;
    case 'plane': g = new THREE.PlaneGeometry(p.w, p.d, p.segs || 1, p.segs || 1); g.rotateX(-Math.PI / 2); if (p.tex) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * p.w / ts, uv.getY(i) * p.d / ts); } break;
  }
  return g;
}

// merge already-transformed geometries (position/normal/uv, indexed or not) into one indexed geometry
export function mergeGeos(geos, extra) {
  let nv = 0, ni = 0;
  for (const g of geos) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = extra === 'color' ? new Float32Array(nv * 3) : null;
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const g of geos) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count;
    for (let i = 0; i < n; i++) {
      pos[(vo + i) * 3] = P.getX(i); pos[(vo + i) * 3 + 1] = P.getY(i); pos[(vo + i) * 3 + 2] = P.getZ(i);
      if (N) { nor[(vo + i) * 3] = N.getX(i); nor[(vo + i) * 3 + 1] = N.getY(i); nor[(vo + i) * 3 + 2] = N.getZ(i); }
      if (U) { uv[(vo + i) * 2] = U.getX(i); uv[(vo + i) * 2 + 1] = U.getY(i); }
      if (col) { const c = g.userData.col || [1, 1, 1]; col[(vo + i) * 3] = c[0]; col[(vo + i) * 3 + 1] = c[1]; col[(vo + i) * 3 + 2] = c[2]; }
    }
    if (g.index) { const I = g.index; for (let i = 0; i < I.count; i++) idx[io++] = I.getX(i) + vo; }
    else for (let i = 0; i < n; i++) idx[io++] = vo + i;
    vo += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1)); out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

// Build all map meshes. Returns {group, tick(t, world)}
export function buildVisuals(world, opts = {}) {
  const group = new THREE.Group(); const animated = []; const scroll = []; const pulses = []; const occluders = [];
  const shadows = opts.shadows !== false;
  const mk = (p) => {
    const g = primGeo(p); if (!g) return null;
    let m;
    const occ = p.occ || (opts.occlude && p.solid && (p.cy + (p.vh ?? p.h ?? 0)) > (p.occH || 2.2) && !p.noOcc);
    if (p.conv || p.unique || occ || p.pulse) {
      let texObj; if (p.conv) { texObj = canvasTex(p.tex || 'belt').clone(); texObj.needsUpdate = true; }
      m = mat(p.c || '#ccc', { tex: p.tex || (p.conv ? 'belt' : null), texObj, em: p.em, emi: p.emi, op: p.op, flat: p.flat, basic: p.basic, unique: true });
      if (p.conv) scroll.push({ tex: texObj, p });
    } else m = mat(p.c || '#ccc', { tex: p.tex, em: p.em, emi: p.emi, op: p.op, flat: p.flat, basic: p.basic });
    const mesh = new THREE.Mesh(g, m);
    if (shadows && !p.noShadow && !p.basic) { mesh.castShadow = !p.noCast && !(p.op < 1); mesh.receiveShadow = true; }
    if (p.rx) mesh.rotation.x = p.rx; if (p.rz) mesh.rotation.z = p.rz;
    if (occ) { m.transparent = true; mesh.userData.occ = true; occluders.push(mesh); mesh.userData.fade = 1; }
    if (p.pulse) pulses.push({ mesh, p, base: new THREE.Color(p.em || '#000') });
    return mesh;
  };
  // Static pieces get baked into one merged mesh per material (draw calls drop from ~70 to ~15 per map).
  const merge = opts.merge !== false; const bins = new Map(); const keep = new Set();
  for (const p of world.prims) {
    const holder = new THREE.Group();
    holder.position.set(p.cx, p.t === 'sph' || p.t === 'torus' || p.t === 'ico' ? p.y : p.cy, p.cz); holder.rotation.y = p.cry;
    const mesh = mk(p); if (mesh) holder.add(mesh);
    if (p.kids) for (const k of p.kids) {
      const kk = Object.assign({ x: 0, y: 0, z: 0 }, k); const km = mk(kk); if (!km) continue;
      km.position.set(kk.x, kk.y, kk.z); if (kk.ry) km.rotation.y = kk.ry; if (kk.rx) km.rotation.x = kk.rx; if (kk.rz) km.rotation.z = kk.rz;
      if (kk.spinX) animated.push({ kid: km, spinX: kk.spinX }); if (kk.spinY) animated.push({ kid: km, spinY: kk.spinY }); if (kk.spinZ) animated.push({ kid: km, spinZ: kk.spinZ });
      if (kk.spinX || kk.spinY || kk.spinZ || kk.conv || kk.pulse || kk.unique) keep.add(km);
      holder.add(km);
    }
    if (p.hidden && mesh) mesh.visible = false;
    if (p.conv || p.pulse || p.unique) keep.add(mesh);
    group.add(holder); p.obj = holder;
    if (p.anim) { animated.push({ p, holder, mesh }); continue; }
    if (!merge) continue;
    holder.updateMatrixWorld(true);
    for (const m of holder.children.slice()) {
      if (!m.isMesh || !m.visible || keep.has(m) || m.userData.occ || m.material.transparent) continue;
      const key = m.material.uuid + (m.castShadow ? 'c' : '') + (m.receiveShadow ? 'r' : '');
      let b = bins.get(key); if (!b) bins.set(key, b = { mat: m.material, cast: m.castShadow, recv: m.receiveShadow, geos: [] });
      const g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld); b.geos.push(g); m.geometry.dispose(); holder.remove(m);
    }
    if (!holder.children.length) group.remove(holder);
  }
  for (const b of bins.values()) {
    const mm = new THREE.Mesh(mergeGeos(b.geos), b.mat); mm.castShadow = b.cast; mm.receiveShadow = b.recv; mm.userData.merged = true; group.add(mm);
    for (const g of b.geos) g.dispose();
  }
  // mechanics visuals
  const mech = world.map.mech || {};
  const extra = { balls: [], cannons: [], portals: [], lava: null, sea: null, wind: null };
  if (mech.cannons) {
    const bm = mat('#222', {}); const bg = new THREE.SphereGeometry(0.5, 14, 10);
    for (let i = 0; i < mech.cannons.length; i++) { const b = new THREE.Mesh(bg, bm); b.castShadow = true; b.visible = false; group.add(b); extra.balls.push(b); }
    mech.cannons.forEach(c => {
      const L = Math.hypot(c.dir[0], c.dir[1]); const ang = Math.atan2(c.dir[0] / L, c.dir[1] / L);
      const cg = new THREE.Group(); cg.position.set(c.x, c.base ?? 0, c.z); cg.rotation.y = ang;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 1.8, 16), mat('#30343a')); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, (c.y || 0.9) - (c.base ?? 0), -0.2); barrel.castShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.09, 8, 18), mat('#c9a227')); ring.position.set(0, barrel.position.y, 0.7);
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 1.4), mat('#7a4a26')); carriage.position.set(0, 0.3, -0.4); carriage.castShadow = true;
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), mat('#ff5a1f', { basic: true, unique: true, op: 0.99 })); glow.position.set(0, barrel.position.y, 0.71);
      // telegraph lane on ground
      const lane = new THREE.Mesh(new THREE.PlaneGeometry(1.1, c.range), mat('#ff3b30', { basic: true, unique: true, op: 0.0 })); lane.rotation.x = -Math.PI / 2; lane.position.set(0, (c.laneY ?? 0.03) - (c.base ?? 0), c.range / 2 + 0.6);
      cg.add(barrel, ring, carriage, glow, lane); group.add(cg); extra.cannons.push({ c, glow, lane, barrel });
    });
  }
  if (mech.portals) mech.portals.forEach((pr, k) => {
    const col = pr[2] || ['#9b5cff', '#00d0ff', '#ff4fa3'][k % 3];
    for (const end of [pr[0], pr[1]]) {
      const pg = new THREE.Group(); pg.position.set(end[0], end[1], end[2]); pg.rotation.y = end[3] || 0;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 10, 24, Math.PI), mat(col, { em: col, emi: 0.6 })); arch.position.y = 1.0; arch.castShadow = true;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24, 0, Math.PI), mat(col, { basic: true, op: 0.45, unique: true })); disc.position.y = 1.0;
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.95, 0.06, 24), mat(col, { em: col, emi: 0.8 })); pad.position.y = 0.03;
      const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.0, 8), mat(col)); legL.position.set(-1.05, 0.5, 0);
      const legR = legL.clone(); legR.position.x = 1.05;
      pg.add(arch, disc, pad, legL, legR); group.add(pg); extra.portals.push({ disc, arch });
    }
  });
  if (mech.lava) {
    const [x0, z0, x1, z1] = world.map.bounds; const w = x1 - x0 + 60, d = z1 - z0 + 60;
    const tex = canvasTex('lava').clone(); tex.needsUpdate = true; tex.repeat.set(w / 8, d / 8);
    const lm = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: tex, color: '#ffffff' }));
    lm.rotation.x = -Math.PI / 2; lm.position.set((x0 + x1) / 2, mech.lava.y, (z0 + z1) / 2); group.add(lm); extra.lava = { mesh: lm, tex };
  }
  if (mech.sea) {
    const tex = canvasTex('water').clone(); tex.needsUpdate = true; tex.repeat.set(30, 30);
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshLambertMaterial({ color: mech.sea.c || '#2b7bb9', map: tex }));
    sm.rotation.x = -Math.PI / 2; sm.position.y = mech.sea.y; sm.receiveShadow = true; extra.sea = { mesh: sm, tex, y: mech.sea.y };
    opts.outer ? opts.outer.add(sm) : group.add(sm);
  }
  const tick = (t, dt) => {
    for (const a of animated) {
      if (a.kid) { if (a.spinX) a.kid.rotation.x += a.spinX * dt; if (a.spinY) a.kid.rotation.y += a.spinY * dt; if (a.spinZ) a.kid.rotation.z += a.spinZ * dt; continue; }
      const p = a.p; a.holder.position.set(p.cx, p.t === 'sph' || p.t === 'torus' || p.t === 'ico' ? p.y + (p.cy - p.y) : p.cy, p.cz); a.holder.rotation.y = p.cry;
      if (p.warn > 0) { a.holder.position.x += (Math.random() - 0.5) * 0.12 * p.warn; a.holder.position.z += (Math.random() - 0.5) * 0.12 * p.warn; }
      if (a.mesh && a.mesh.material.emissive && (p.warnGlow)) { a.mesh.material.emissive.setRGB(p.warn * 0.8, p.warn * 0.15, 0); }
    }
    for (const s of scroll) { const sp = s.p.conv; s.tex.offset.x -= sp[0] * dt / (s.p.ts || 2); s.tex.offset.y += sp[1] * dt / (s.p.ts || 2); }
    for (const pl of pulses) { const k = 0.55 + 0.45 * Math.sin(t * (pl.p.pulse || 3) + pl.p.x * 0.7 + pl.p.z * 0.4); pl.mesh.material.emissiveIntensity = k * (pl.p.emi || 1); }
    if (extra.lava) { extra.lava.tex.offset.x = t * 0.03; extra.lava.tex.offset.y = Math.sin(t * 0.4) * 0.05; }
    if (extra.sea) { extra.sea.tex.offset.x = t * 0.02; extra.sea.tex.offset.y = t * 0.015; extra.sea.mesh.position.y = extra.sea.y + Math.sin(t * 0.8) * 0.15; }
    if (extra.cannons.length) {
      const balls = world.balls(t); extra.balls.forEach(b => b.visible = false);
      balls.forEach((b, k) => { const m = extra.balls[k]; m.visible = true; m.position.set(b.x, b.y, b.z); });
      for (const c of extra.cannons) {
        const w = c.c._warn || 0; c.glow.material.opacity = 0.2 + w * 0.8; c.lane.material.opacity = w * 0.35 * (0.6 + 0.4 * Math.sin(t * 30));
        c.barrel.position.z = -0.2 - (c.c._fired ? 0.35 : 0);
      }
    }
    for (const p of extra.portals) { p.disc.material.opacity = 0.35 + 0.2 * Math.sin(t * 5); p.arch.rotation.z = Math.sin(t * 2) * 0.03; }
  };
  return { group, tick, occluders, extra };
}

export function skyTexture(map) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 256; const g = c.getContext('2d');
  const s = map.sky; const gr = g.createLinearGradient(0, 0, 0, 256);
  s.forEach((col, i) => gr.addColorStop(i / (s.length - 1), col)); g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
