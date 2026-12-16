// Lamp Shady bots. Brains write to P.inp; main.js applies inputs in the fixed-step simulation, so bots obey
// exactly the same movement, collision, copy and zap rules as people.
const TAU = Math.PI * 2;
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const SKILL = [{ k: 0.55, rotNoise: 0.55, react: 0.5, taunt: 0.004, dup: 0.6 }, { k: 0.85, rotNoise: 0.18, react: 0.3, taunt: 0.007, dup: 1.0 }, { k: 1.15, rotNoise: 0.03, react: 0.18, taunt: 0.01, dup: 1.4 }];

// ------------------------------------------------------------ navigation grid + A*
const navCache = new WeakMap();
export function getNav(world, tall) {
  let c = navCache.get(world); if (!c) navCache.set(world, c = {});
  const k = tall ? 'tall' : 'low';
  if (!c[k]) c[k] = new Nav(world, tall ? 1.75 : 0.5, tall ? 0.27 : 0.26, tall ? 0 : 0.62);
  return c[k];
}
class Nav {
  constructor(world, hTop, r, climb = 0) {
    this.w = world; this.cs = 0.25; const [x0, z0, x1, z1] = world.bounds;
    this.x0 = x0; this.z0 = z0; this.nx = Math.ceil((x1 - x0) / this.cs); this.nz = Math.ceil((z1 - z0) / this.cs);
    this.blk = new Uint8Array(this.nx * this.nz); const tmp = [];
    for (let i = 0; i < this.nx; i++) for (let j = 0; j < this.nz; j++) {
      const x = x0 + (i + 0.5) * this.cs, z = z0 + (j + 0.5) * this.cs;
      world.colsNear(x - r, z - r, x + r, z + r, tmp);
      let b = 0;
      for (const ci of tmp) { const c = world.cols[ci]; if (x + r <= c[0] || x - r >= c[3] || z + r <= c[2] || z - r >= c[5]) continue; if (c[1] < hTop && c[4] > 0.12 && !(c[4] <= climb && c[7] >= 0)) { b = 1; break; } }
      this.blk[i * this.nz + j] = b;
    }
    // connected regions (4-neighbour), so plans never target a spot the bot cannot walk to
    const N = this.nx * this.nz, nz = this.nz; this.comp = new Int32Array(N).fill(-1); let id = 0; const q = new Int32Array(N);
    for (let s = 0; s < N; s++) {
      if (this.blk[s] || this.comp[s] >= 0) continue;
      let h = 0, t = 0; q[t++] = s; this.comp[s] = id;
      while (h < t) { const c = q[h++], ci = Math.floor(c / nz), cj = c % nz;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= this.nx || nj >= nz) continue; const n = ni * nz + nj; if (this.blk[n] || this.comp[n] >= 0) continue; this.comp[n] = id; q[t++] = n; } }
      id++;
    }
  }
  // region id of the closest free cell (-1 if none nearby)
  region(x, z, maxR = 4) { const c = this.nearestFree(x, z, maxR); return c ? this.comp[c[0] * this.nz + c[1]] : -1; }
  cell(x, z) { return [Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.x0) / this.cs))), Math.max(0, Math.min(this.nz - 1, Math.floor((z - this.z0) / this.cs)))]; }
  center(i, j) { return [this.x0 + (i + 0.5) * this.cs, this.z0 + (j + 0.5) * this.cs]; }
  free(i, j) { return i >= 0 && j >= 0 && i < this.nx && j < this.nz && !this.blk[i * this.nz + j]; }
  nearestFree(x, z, maxR = 12) {
    const [ci, cj] = this.cell(x, z); if (this.free(ci, cj)) return [ci, cj];
    for (let r = 1; r < maxR; r++) {
      let best = null, bd = 1e9;
      for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        if (this.free(ci + di, cj + dj)) { const [cx, cz] = this.center(ci + di, cj + dj); const d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; best = [ci + di, cj + dj]; } }
      }
      if (best) return best;
    }
    return null;
  }
  los(i0, j0, i1, j1) {
    const n = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0)) * 2 + 1;
    for (let k = 0; k <= n; k++) { const t = k / n; const i = Math.round(i0 + (i1 - i0) * t), j = Math.round(j0 + (j1 - j0) * t); if (!this.free(i, j)) return false; }
    return true;
  }
  find(sx, sz, tx, tz) {
    const s = this.nearestFree(sx, sz, 6), t = this.nearestFree(tx, tz, 10); if (!s || !t) return null;
    const N = this.nx * this.nz, nz = this.nz;
    const g = this._g || (this._g = new Float32Array(N)), came = this._c || (this._c = new Int32Array(N)), st = this._st || (this._st = new Uint32Array(N));
    this._stamp = (this._stamp || 0) + 2; const OPEN = this._stamp, CLOSED = this._stamp + 1;
    const si = s[0] * nz + s[1], ti = t[0] * nz + t[1];
    const heap = new Heap(); heap.push(0, si); g[si] = 0; came[si] = -1; st[si] = OPEN;
    const h = (i) => { const a = Math.abs(Math.floor(i / nz) - t[0]), b = Math.abs(i % nz - t[1]); return (a + b) + (Math.SQRT2 - 2) * Math.min(a, b); };
    let found = false, iter = 0;
    while (heap.n && iter++ < 60000) {
      const cur = heap.pop();
      if (st[cur] === CLOSED) continue; st[cur] = CLOSED;
      if (cur === ti) { found = true; break; }
      const ci = Math.floor(cur / nz), cj = cur % nz;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue; const ni = ci + di, nj = cj + dj; if (!this.free(ni, nj)) continue;
        if (di && dj && (!this.free(ci + di, cj) || !this.free(ci, cj + dj))) continue;
        const n = ni * nz + nj; if (st[n] === CLOSED) continue;
        const ng = g[cur] + (di && dj ? Math.SQRT2 : 1);
        if (st[n] !== OPEN || ng < g[n]) { g[n] = ng; came[n] = cur; st[n] = OPEN; heap.push(ng + h(n), n); }
      }
    }
    if (!found) return null;
    const cells = []; for (let c = ti; c !== -1; c = came[c]) cells.push([Math.floor(c / nz), c % nz]); cells.reverse();
    // string pulling
    const out = []; let a = 0;
    while (a < cells.length - 1) { let b = cells.length - 1; while (b > a + 1 && !this.los(cells[a][0], cells[a][1], cells[b][0], cells[b][1])) b--; out.push(this.center(cells[b][0], cells[b][1])); a = b; }
    if (!out.length) out.push(this.center(t[0], t[1]));
    return out;
  }
}

// binary min-heap of (priority, value)
class Heap {
  constructor() { this.p = new Float64Array(1024); this.v = new Int32Array(1024); this.n = 0; }
  push(pr, val) {
    if (this.n >= this.p.length) { const p = new Float64Array(this.n * 2), v = new Int32Array(this.n * 2); p.set(this.p); v.set(this.v); this.p = p; this.v = v; }
    let i = this.n++; while (i > 0) { const pa = (i - 1) >> 1; if (this.p[pa] <= pr) break; this.p[i] = this.p[pa]; this.v[i] = this.v[pa]; i = pa; }
    this.p[i] = pr; this.v[i] = val;
  }
  pop() {
    const top = this.v[0], n = --this.n; if (n <= 0) return top;
    const pr = this.p[n], val = this.v[n]; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && this.p[c + 1] < this.p[c]) c++; if (this.p[c] >= pr) break; this.p[i] = this.p[c]; this.v[i] = this.v[c]; i = c; }
    this.p[i] = pr; this.v[i] = val; return top;
  }
}

// ------------------------------------------------------------ shared steering
class Brain {
  constructor(api, P) { this.api = api; this.P = P; this.path = null; this.pi = 0; this.stuckT = 0; this.lastX = P.body.x; this.lastZ = P.body.z; this.t = 0; this.goal = null; this.repathT = 0; }
  get sk() { return SKILL[this.api.skill()] || SKILL[1]; }
  nav() { return getNav(this.api.world(), this.tall()); }
  tall() { return false; }
  goTo(x, z) { this.goal = [x, z]; this.path = this.nav().find(this.P.body.x, this.P.body.z, x, z); this.pi = 0; this.repathT = 3 + Math.random(); return !!this.path; }
  // follow path; returns distance to goal
  steer(dt, fast = 1) {
    const P = this.P, inp = P.inp; inp.f = 0;
    if (!this.goal) return 0;
    const dg = Math.hypot(this.goal[0] - P.body.x, this.goal[1] - P.body.z);
    if (!this.path) { // no route: head straight for it and hop over things
      const want = Math.atan2(this.goal[0] - P.body.x, this.goal[1] - P.body.z); inp.face = want; inp.f = Math.abs(angDiff(P.yaw, want)) < 0.7 ? fast : 0;
      this.stuckT += dt; if (this.stuckT > 0.8) { if (Math.hypot(P.body.x - this.lastX, P.body.z - this.lastZ) < 0.15) this.unstick(); this.stuckT = 0; this.lastX = P.body.x; this.lastZ = P.body.z; }
      this.repathT -= dt; if (this.repathT <= 0) this.goTo(this.goal[0], this.goal[1]);
      return dg;
    }
    if (this.pi >= this.path.length) return dg;
    let [wx, wz] = this.path[this.pi];
    if (Math.hypot(wx - P.body.x, wz - P.body.z) < 0.3) { this.pi++; if (this.pi >= this.path.length) return dg; [wx, wz] = this.path[this.pi]; }
    const want = Math.atan2(wx - P.body.x, wz - P.body.z);
    inp.face = want; const off = Math.abs(angDiff(P.yaw, want));
    inp.f = off < 0.5 ? fast : off < 1.2 ? 0.4 : 0;
    // stuck handling
    this.stuckT += dt;
    if (this.stuckT > 0.8) {
      const moved = Math.hypot(P.body.x - this.lastX, P.body.z - this.lastZ);
      if (moved < 0.15 && inp.f > 0) { this.unstick(); }
      this.stuckT = 0; this.lastX = P.body.x; this.lastZ = P.body.z;
    }
    this.repathT -= dt; if (this.repathT <= 0 && this.goal) this.goTo(this.goal[0], this.goal[1]);
    return dg;
  }
  unstick() { this.P.inp.jump = this.P.role === 'H'; this.P.yaw += (Math.random() - 0.5) * 1.2; this.nStuck = (this.nStuck || 0) + 1; if (this.goal && this.nStuck % 2 === 0) this.goTo(this.goal[0], this.goal[1]); }
  dist2(x, z) { return (x - this.P.body.x) ** 2 + (z - this.P.body.z) ** 2; }
}

// ------------------------------------------------------------ hider brain
export class HiderBrain extends Brain {
  constructor(api, P) { super(api, P); this.state = 'plan'; this.fails = 0; this.plan = null; this.jumpCd = 0; this.wait = Math.random() * 1.5; }
  tall() { const s = this.P.form && this.api.sizeOf(this.P); return !!(s && s.h > 0.5); }
  update(dt) {
    const P = this.P, api = this.api, inp = P.inp;
    inp.f = 0; inp.face = null;
    if (!P.alive || P.role !== 'H') return;
    const ph = api.phase(); if (ph !== 'hide' && ph !== 'seek') return;
    this.t += dt; this.jumpCd -= dt;
    if (this.wait > 0) { this.wait -= dt; return; }
    if (P.joltT > 0 && this.state !== 'flee') { this.state = 'flee'; this.fleeT = 0; this.pickFlee(); }
    // out of time: take whatever disguise is closest and freeze, rather than be caught as goo
    if (((ph === 'hide' && api.hideLeft() < 5) || (ph === 'seek' && !P.form && P.joltT <= 0)) && this.state !== 'hidden' && this.state !== 'panic' && this.state !== 'settle') { this.state = 'panic'; this.panicT = 0; this.panicTarget = null; }
    // progress watchdog: no real progress toward the current target for 3 s means this plan is a dud
    if (this.state === 'toCopy' || this.state === 'toSpot' || this.state === 'approach') {
      const tg = this.state === 'toCopy' ? api.world().propCenter(this.plan.src) : this.plan.spot;
      const d = tg ? Math.hypot(tg[0] - P.body.x, tg[2] - P.body.z) : 0;
      if (this.wdState !== this.state || d < this.bestD - 0.25) { this.wdState = this.state; this.bestD = d; this.progT = 0; }
      else if ((this.progT += dt) > 3) { this.wdState = null; this.fails++; this.state = 'plan'; this.t = 0; if (this.plan) this.plan.spot = null; P.spot = null; return; }
    }
    switch (this.state) {
      case 'panic': {
        this.panicT += dt;
        if (P.form) { // freeze in place, copy the closest twin's angle
          const w = api.world(), near = w.propsNear(P.body.x, P.body.z, 3, []); let bd = 9, ry = null;
          for (const i of near) { const A = w.props[i]; if (A.id !== P.form.id) continue; const d = Math.hypot(A.x - P.body.x, A.z - P.body.z); if (d < bd) { bd = d; ry = A.ry; } }
          if (ry != null) P.propRy = ry + (Math.random() - 0.5) * this.sk.rotNoise;
          if (!P.locked) inp.lock = true; this.state = 'hidden'; this.t = 0; this.plan = this.plan || { id: P.form.id, spot: [P.body.x, P.body.y, P.body.z], ry: P.propRy };
          break;
        }
        if (this.panicTarget == null || this.panicT > 2.5) { // nearest copyable prop we can reach
          this.panicT = 0; const w = api.world(), nav = this.nav(), reg = nav.region(P.body.x, P.body.z, 6), near = w.propsNear(P.body.x, P.body.z, 7, []);
          let best = -1, bd = 1e9; for (const i of near) { if (i === this.badPanic) continue; const c = w.propCenter(i); const d = Math.hypot(c[0] - P.body.x, c[2] - P.body.z) + Math.max(0, c[1] - 0.8) * 3; if (d < bd && nav.region(c[0], c[2], 6) === reg) { bd = d; best = i; } }
          if (this.panicTarget != null && this.panicTarget === best) this.badPanic = best;
          this.panicTarget = best; if (best >= 0) { const c = w.propCenter(best); this.goTo(c[0], c[2]); }
        }
        if (this.panicTarget >= 0) {
          const c = api.world().propCenter(this.panicTarget), d = Math.hypot(c[0] - P.body.x, c[2] - P.body.z);
          if (d < 2.0) { inp.face = Math.atan2(c[0] - P.body.x, c[2] - P.body.z); inp.copy = this.panicTarget; }
          else this.steer(dt);
        }
        break;
      }
      case 'plan': {
        this.plan = this.makePlan(this.fails > 2);
        if (!this.plan) { this.fails++; this.wait = 0.4; return; }
        const p = this.plan; P.spot = p.spot; this.wdState = null; P.plan = { id: p.id };
        if (P.form && P.form.id === p.id && P.form.v === p.v) { this.state = 'toSpot'; this.goSpot(); }
        else { this.state = 'toCopy'; const c = api.world().propCenter(p.src); this.goTo(c[0], c[2]); }
        break;
      }
      case 'toCopy': {
        const c = api.world().propCenter(this.plan.src);
        const d = Math.hypot(c[0] - P.body.x, c[2] - P.body.z);
        if (d < 2.2) { inp.face = Math.atan2(c[0] - P.body.x, c[2] - P.body.z); inp.copy = this.plan.src; this.state = 'copied'; this.wait = 0.25; break; }
        this.steer(dt);
        if (this.t > 25) { this.state = 'plan'; this.t = 0; this.fails++; }
        break;
      }
      case 'copied': {
        if (P.form && P.form.id === this.plan.id) { this.state = 'toSpot'; this.goSpot(); }
        else { this.state = 'plan'; this.fails++; }
        break;
      }
      case 'toSpot': {
        const s = this.plan.spot;
        const dh = Math.hypot(s[0] - P.body.x, s[2] - P.body.z);
        if (P.locked) { inp.lock = true; break; }
        if (dh < (s[1] > 0.05 ? 1.1 : 0.6) || !this.path || this.pi >= (this.path ? this.path.length : 0)) { this.state = 'approach'; this.appT = 0; break; }
        this.steer(dt);
        if (this.t > 30) { this.state = 'plan'; this.t = 0; this.fails++; }
        break;
      }
      case 'approach': {
        const s = this.plan.spot; this.appT += dt;
        const dx = s[0] - P.body.x, dz = s[2] - P.body.z, dh = Math.hypot(dx, dz);
        inp.face = Math.atan2(dx, dz);
        const off = Math.abs(angDiff(P.yaw, inp.face));
        if (dh > 0.08) inp.f = off < 0.6 ? Math.min(1, 0.25 + dh * 1.2) : 0;
        if (s[1] > P.body.y + 0.05 && dh < 1.0 && P.body.ground && this.jumpCd <= 0 && off < 0.5) { inp.jump = true; inp.f = 1; this.jumpCd = 0.9; }
        if (dh <= 0.1 && Math.abs(P.body.y - s[1]) < 0.06) { this.state = 'settle'; inp.f = 0; break; }
        if (dh <= 0.1 && P.body.y > s[1] + 0.06 && P.body.ground) { this.state = 'settle'; break; } // close enough, sitting on something else
        if (this.appT > 7) { this.plan.spot = null; this.state = 'plan'; this.fails++; this.t = 0; }
        break;
      }
      case 'settle': {
        P.propRy = this.plan.ry + (Math.random() - 0.5) * this.sk.rotNoise;
        inp.f = 0; if (!P.locked) inp.lock = true;
        this.state = 'hidden'; this.fails = 0; this.t = 0;
        break;
      }
      case 'hidden': {
        if (!P.locked && P.joltT <= 0) inp.lock = true;
        if (ph === 'seek' && P.tauntCd <= 0) {
          const near = api.players().some(o => o.role === 'S' && o.alive && Math.hypot(o.body.x - P.body.x, o.body.z - P.body.z) < 7);
          if (!near && Math.random() < this.sk.taunt * (1 + (1 - api.timeFrac()) * 2)) inp.taunt = true;
        }
        break;
      }
      case 'flee': {
        this.fleeT += dt;
        if (P.locked) inp.lock = true;
        this.steer(dt);
        if (this.fleeT > 3.5 || !this.path || this.pi >= this.path.length) { this.state = 'plan'; this.t = 0; }
        break;
      }
    }
  }
  pickFlee() {
    const api = this.api, P = this.P, w = api.world();
    let best = null, bs = -1e9;
    for (let k = 0; k < 12; k++) {
      const r = w.rooms[Math.floor(Math.random() * w.rooms.length)];
      const x = r.x0 + 0.8 + Math.random() * (r.x1 - r.x0 - 1.6), z = r.z0 + 0.8 + Math.random() * (r.z1 - r.z0 - 1.6);
      let s = 0; for (const o of api.players()) if (o.role === 'S' && o.alive) s += Math.min(8, Math.hypot(o.body.x - x, o.body.z - z));
      s -= Math.hypot(x - P.body.x, z - P.body.z) * 0.2;
      if (s > bs) { bs = s; best = [x, z]; }
    }
    if (best) this.goTo(best[0], best[1]);
  }
  goSpot() { const s = this.plan.spot; this.goTo(s[0], s[2]); }
  // pick a prop type with twins nearby and a free spot next to one of them
  makePlan(floorOnly) {
    const api = this.api, w = api.world(), P = this.P, sk = this.sk;
    const cand = w.cand; if (!cand.length) return null;
    const S = api.spawnS(); const others = api.players().filter(o => o !== P && o.role === 'H' && o.alive);
    const near = [];
    let best = null, bs = -1e9;
    const myReg = this.nav().region(P.body.x, P.body.z, 6);
    for (let k = 0; k < 70; k++) {
      const ai = cand[Math.floor(Math.random() * cand.length)], A = w.props[ai], inf = w.infos[ai];
      if (this.nav().region(A.x, A.z, 6) !== myReg) continue; // cannot walk there
      const sz = api.sizeInfo(inf);
      if (A.y > sz.jumpReach - 0.05) continue;
      if (floorOnly && A.y > 0.05) continue;
      if (inf.size === 'large' && Math.random() < 0.7) continue;
      w.propsNear(A.x, A.z, 3, near);
      let dup = 0; for (const j of near) { const B = w.props[j]; if (j !== ai && B.id === A.id && B.v === A.v && Math.abs(B.y - A.y) < 0.4 && Math.hypot(B.x - A.x, B.z - A.z) < 3) dup++; }
      if (dup < 1) continue;
      let s = Math.min(dup, 6) * sk.dup + Math.random() * 1.2 + Math.min(10, Math.hypot(A.x - S[0], A.z - S[1])) * 0.08;
      for (const o of others) {
        const sp = o.spot || [o.body.x, 0, o.body.z]; const dd = Math.hypot(sp[0] - A.x, sp[2] - A.z);
        if (dd < 4) s -= 2.5 * (1 - dd / 4) + 0.5;
        if ((o.plan || o.form) && (o.form ? o.form.id : o.plan.id) === A.id) s -= 2.5;
      }
      if (api.roomCrowd) s -= api.roomCrowd(A.x, A.z, P) * 1.4;
      s -= Math.hypot(A.x - P.body.x, A.z - P.body.z) * 0.03;
      if (P.form && P.form.id === A.id && P.form.v === A.v) s += 1.5;
      if (s <= bs) continue;
      const spot = this.findSpot(ai);
      if (!spot) continue;
      bs = s; best = { src: ai, id: A.id, v: A.v, ry: A.ry, spot };
    }
    return best;
  }
  findSpot(ai) {
    const api = this.api, w = api.world(), A = w.props[ai], inf = w.infos[ai];
    const c = Math.cos(A.ry), s = Math.sin(A.ry), gap = 0.05;
    const tries = [];
    for (const k of [1, -1, 2, -2]) tries.push([k * (inf.w + gap), 0]);
    for (const k of [1, -1]) tries.push([0, k * (inf.d + gap)]);
    for (let n = 0; n < 10; n++) { const a = Math.random() * TAU, r = 0.35 + Math.random() * 1.0; tries.push([Math.cos(a) * r, Math.sin(a) * r, true]); }
    const body = { x: 0, y: A.y, z: 0, hx: 0, hz: 0, h: inf.h };
    const near = [];
    for (const [lx, lz, world] of tries) {
      const x = world ? A.x + lx : A.x + lx * c + lz * s, z = world ? A.z + lz : A.z - lx * s + lz * c;
      const [hx, hz] = api.halfExt(inf, A.ry);
      body.x = x; body.z = z; body.hx = hx; body.hz = hz; body.y = A.y + 0.005;
      if (w.overlaps(body)) continue;
      // supported?
      if (A.y > 0.05 && !api.supported(x, z, A.y, hx * 0.5, hz * 0.5)) continue;
      // not intersecting other props (tiny ones are not colliders)
      w.propsNear(x, z, 1.2, near); let bad = false;
      for (const j of near) { const B = w.props[j], bi = w.infos[j]; if (Math.abs(B.y - A.y) > 0.3) continue; const r2 = Math.max(bi.w, bi.d) * 0.5; if (Math.hypot(B.x - x, B.z - z) < Math.max(hx, hz) + r2 * 0.8) { bad = true; break; } }
      if (bad) continue;
      for (const o of api.players()) if (o !== this.P && o.role === 'H' && Math.hypot(o.body.x - x, o.body.z - z) < 0.5) bad = true;
      for (const r of api.reserved(this.P)) if (Math.hypot(r[0] - x, r[2] - z) < 0.6 && Math.abs(r[1] - A.y) < 0.4) bad = true;
      if (bad) continue;
      // reachable (same walkable region as the prop we copy from, for the nav this shape uses)
      const fn = getNav(w, inf.h > 0.5), sr = fn.region(A.x, A.z, 6);
      if (sr < 0 || fn.region(x, z, 5) !== sr) continue;
      return [x, A.y, z];
    }
    return null;
  }
}

// ------------------------------------------------------------ seeker brain
export class SeekerBrain extends Brain {
  constructor(api, P) { super(api, P); this.sus = new Map(); this.state = 'patrol'; this.percT = 0; this.lookT = 0; this.lead = null; this.visited = new Map(); this.target = null; this.engT = 0; this.paranoia = 0.6 + Math.random() * 0.8; }
  tall() { return true; }
  hear(x, z, by) {
    const P = this.P; const d = Math.hypot(x - P.body.x, z - P.body.z); if (d > 22) return;
    // saw the music notes pop out of it: that is a strong clue, not just a direction
    const T = by && this.api.players().find(o => o.id === by);
    if (T && T.role === 'H' && T.alive && d < 11) {
      const ex = P.body.x, ey = P.body.y + 1.5, ez = P.body.z, c = this.api.refCenter('p:' + T.id), d3 = Math.hypot(c[0] - ex, c[1] - ey, c[2] - ez);
      const a = Math.abs(angDiff(P.yaw, Math.atan2(c[0] - ex, c[2] - ez)));
      if (a < 1.2 && this.api.world().rayWalls(ex, ey, ez, (c[0] - ex) / d3, (c[1] - ey) / d3, (c[2] - ez) / d3, d3) >= d3 - 0.2) this.bump('p:' + T.id, (0.5 + 0.35 * this.sk.k) * (1.2 - d / 14));
    }
    const err = (1.8 - this.api.skill() * 0.6) * Math.min(1, d / 8);
    this.lead = { x: x + (Math.random() - 0.5) * 2 * err, z: z + (Math.random() - 0.5) * 2 * err, t: 0 };
    if (this.state !== 'engage') { this.state = 'lead'; this.goTo(this.lead.x, this.lead.z); }
  }
  onResult(ref, res) {
    if (res === 'miss') this.sus.set(ref, -6);
    else if (res === 'hit') this.sus.set(ref, 3);
    else if (res === 'tag') { this.sus.delete(ref); this.target = null; this.state = 'patrol'; this.goal = null; }
  }
  update(dt) {
    const P = this.P, api = this.api, inp = P.inp, w = api.world();
    inp.f = 0; inp.face = null; inp.sprint = false;
    if (!P.alive || P.role !== 'S' || api.phase() !== 'seek') return;
    if (P.heat > 0) return;
    this.t += dt; this.percT -= dt;
    if (this.percT <= 0) { this.percT = 0.25; this.perceive(); }
    // pick best target
    let best = null, bv = P.battery < 30 ? 1.05 : 0.62;
    for (const [k, v] of this.sus) if (v > bv) { if (k[0] === 'p') { const o = api.players().find(q => 'p:' + q.id === k); if (!o || o.role !== 'H' || !o.alive) { this.sus.delete(k); continue; } } const c = api.refCenter(k); if (!c) { this.sus.delete(k); continue; } if (Math.hypot(c[0] - P.body.x, c[2] - P.body.z) < 9) { bv = v; best = k; } }
    if (best) { if (this.target !== best) { this.target = best; this.engT = 0; this.reactT = this.sk.react; } this.state = 'engage'; }
    if (this.state === 'engage') {
      const c = this.target && api.refCenter(this.target);
      const tp = this.target && this.target[0] === 'p' ? api.players().find(o => 'p:' + o.id === this.target) : null;
      if (!c || (this.target[0] === 'p' && !(tp && tp.role === 'H' && tp.alive))) { if (this.target) this.sus.delete(this.target); this.state = 'patrol'; this.target = null; this.goal = null; return; }
      this.engT += dt;
      const dx = c[0] - P.body.x, dz = c[2] - P.body.z, d = Math.hypot(dx, dz);
      const ex = P.body.x, ey = P.body.y + 1.5, ez = P.body.z, d3 = Math.hypot(c[0] - ex, c[1] - ey, c[2] - ez);
      const clear = d3 < 0.5 || w.rayWalls(ex, ey, ez, (c[0] - ex) / d3, (c[1] - ey) / d3, (c[2] - ez) / d3, d3, true) >= d3 - 0.45;
      if (d > 2.4 || (!clear && this.closeT > 1.2)) { if (!this.goal || Math.hypot(this.goal[0] - c[0], this.goal[1] - c[2]) > 0.8) this.goTo(c[0], c[2]); this.steer(dt, 1); inp.sprint = d > 5 && this.target[0] === 'p'; }
      else { inp.face = Math.atan2(dx, dz); if (d < 0.9) inp.f = -0.5; }
      if (d < 3.4) {
        this.closeT = (this.closeT || 0) + dt;
        const off = Math.abs(angDiff(P.yaw, Math.atan2(dx, dz)));
        this.reactT -= dt;
        if (clear && off < 0.3 && this.reactT <= 0 && P.zapCd <= 0) { inp.zap = this.target; this.reactT = this.sk.react + 0.25; this.closeT = 0; }
      } else this.closeT = 0;
      if (this.engT > 9) { this.sus.set(this.target, (this.sus.get(this.target) || 0) * 0.3); this.target = null; this.state = 'patrol'; }
      return;
    }
    if (this.state === 'lead' && this.lead) {
      const d = this.steer(dt, 1); inp.sprint = d > 6;
      this.lead.t += dt;
      if (d < 1.2 || this.lead.t > 10 || !this.path) {
        // poke around: everything near the lead feels suspicious now
        const near = w.propsNear(this.lead.x, this.lead.z, 2.2, []);
        for (const i of near) { const c = w.propCenter(i); if (Math.hypot(c[0] - this.lead.x, c[2] - this.lead.z) < 2.2) this.bump('o:' + i, 0.12 + Math.random() * 0.35 * this.paranoia); }
        for (const o of api.players()) if (o.role === 'H' && o.alive && Math.hypot(o.body.x - this.lead.x, o.body.z - this.lead.z) < 2.2) this.bump('p:' + o.id, 0.45 * this.sk.k);
        this.lead = null; this.state = 'look'; this.lookT = 1.5;
      }
      return;
    }
    if (this.state === 'look') { this.lookT -= dt; inp.face = P.yaw + 1.6; if (this.lookT <= 0) this.state = 'patrol'; return; }
    // patrol rooms
    if (!this.goal || this.steer(dt, 0.85) < 0.8 || !this.path) {
      if (this.goal && this.path) { this.state = 'look'; this.lookT = 1.2 + Math.random(); this.goal = null; return; }
      const rooms = w.rooms; let r = null, rs = -1e9;
      for (const rm of rooms) { const s = Math.random() * 3 - (this.visited.get(rm.name) || 0) - Math.hypot((rm.x0 + rm.x1) / 2 - P.body.x, (rm.z0 + rm.z1) / 2 - P.body.z) * 0.08; if (s > rs) { rs = s; r = rm; } }
      this.visited.set(r.name, (this.visited.get(r.name) || 0) + 2); for (const [k, v] of this.visited) this.visited.set(k, v * 0.7);
      this.goTo(r.x0 + 0.8 + Math.random() * (r.x1 - r.x0 - 1.6), r.z0 + 0.8 + Math.random() * (r.z1 - r.z0 - 1.6));
    }
  }
  bump(k, v) { const o = this.sus.get(k) || 0; if (o < -1) return; this.sus.set(k, o + v); }
  perceive() {
    const P = this.P, api = this.api, w = api.world(), sk = this.sk;
    for (const [k, v] of this.sus) { if (v > 0) this.sus.set(k, v * 0.96); else if (v < 0) this.sus.set(k, Math.min(0, v + 0.05)); }
    const ex = P.body.x, ey = P.body.y + 1.5, ez = P.body.z;
    const vis = (x, y, z, d) => {
      if (d > 8) return false;
      const a = Math.abs(angDiff(P.yaw, Math.atan2(x - ex, z - ez)));
      if (a > 1.1 && d > 2.2) return false;
      return w.rayWalls(ex, ey, ez, (x - ex) / d, (y - ey) / d, (z - ez) / d, d) >= d - 0.15;
    };
    for (const o of api.players()) {
      if (o.role !== 'H' || !o.alive) continue;
      const c = api.refCenter('p:' + o.id); const d = Math.hypot(c[0] - ex, c[1] - ey, c[2] - ez);
      if (!vis(c[0], c[1], c[2], d)) continue;
      const fall = Math.max(0.3, Math.min(1.2, 1.3 - d / 8));
      let v = 0;
      if (o.speed > 0.4) v += 1.2;
      if (!o.form) v += 1.0;
      if (o.joltT > 0) v += 2;
      if (o.form && !o.locked && o.speed <= 0.4) v += 0.12 * sk.k;
      if (o.form && d < 5) v += 0.032 * sk.k; // a hunch: something about this one is off
      if (o.form) {
        const tw = api.twinInfo(o);
        if (!tw.has) v += 0.09 * sk.k; else if (tw.rot > 0.35) v += 0.05 * sk.k;
        if (tw.float) v += 0.15 * sk.k;
      }
      this.bump('p:' + o.id, v * fall * (0.6 + 0.6 * Math.random()));
    }
    // ordinary props: a pinch of paranoia, so bots sometimes zap the real thing
    const near = w.propsNear(ex, ez, 6, []);
    const hunch = Math.random() < 0.016 * this.paranoia * (2 - api.timeFrac()) * (1.4 - sk.k * 0.4) && P.battery > 35;
    for (let n = 0; n < 12 && near.length; n++) {
      const i = near[Math.floor(Math.random() * near.length)]; const c = w.propCenter(i); const d = Math.hypot(c[0] - ex, c[1] - ey, c[2] - ez);
      if (!vis(c[0], c[1], c[2], d)) continue;
      this.bump('o:' + i, Math.random() * 0.03 * this.paranoia + (hunch && n < 1 && d < 5 ? 0.7 : 0));
    }
  }
}
