// Bot brains: approach, punch, grab, drag to an edge, lift, yeet. Avoid falling off themselves (mostly).
import { TICK } from './physics.js';
import { PELVIS } from './ragdoll.js';

const LEVELS = [
  { react: 0.42, punchRate: 1.6, grabPref: 0.25, mash: 2.6, aim: 0.6, jumpGap: 0.2, slow: 0.75 },
  { react: 0.2, punchRate: 3.4, grabPref: 0.5, mash: 6, aim: 0.8, jumpGap: 0.5 },
  { react: 0.1, punchRate: 4.5, grabPref: 0.62, mash: 9, aim: 1, jumpGap: 0.8 },
];
const DIRS = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]);

export class Bot {
  constructor(level = 1) {
    this.L = LEVELS[Math.max(0, Math.min(2, level))];
    this.inp = { mx: 0, mz: 0, jump: false, punch: false, grab: false };
    this.think = 0; this.target = null; this.retarget = 0; this.punchT = 0;
    this.grabT = 0; this.holdT = 0; this.stuckT = 0; this.grabCool = 0; this.mashT = 0; this.jumpHold = 0;
    this.edge = null; this.edgeT = 0; this.wander = Math.random() * 6.28;
  }
  // ground probe: returns height of safe ground under (x,z) or null
  probe(g, x, z, y0, me) {
    const hit = g.world.raycast(x, y0 + 1.6, z, 0, -1, 0, 5.5);
    if (!hit || hit.ny < 0.5) return null;
    if (g.map.def.botAvoidMoving && hit.shape.anim && (!me || hit.shape !== me.gshape)) return null;
    if (hit.y < g.dangerY() + 0.4) return null;
    for (const k of g.map.kills) if (k.contains(x, hit.y + 0.9, z, 0.6)) return null;
    if (hit.shape.data && hit.shape.data.st === 1) return null;
    return hit.y;
  }
  safeDir(g, P, dx, dz, dist = 1.2, me) {
    const base = Math.atan2(dz, dx);
    for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3]) {
      const a = base + off, cx = Math.cos(a), cz = Math.sin(a);
      const y1 = this.probe(g, P.x + cx * dist * 0.5, P.z + cz * dist * 0.5, P.y, me);
      if (y1 === null) continue;
      const y = this.probe(g, P.x + cx * dist, P.z + cz * dist, P.y, me);
      if (y !== null && y < P.y + 0.9) return [cx, cz];
    }
    return null;
  }
  // nearest edge direction and its distance
  findEdge(g, P) {
    let best = null;
    for (const [dx, dz] of DIRS) {
      let d = 0.7;
      for (; d <= 5; d += 0.6) if (this.probe(g, P.x + dx * d, P.z + dz * d, P.y) === null) break;
      if (!best || d < best.d) best = { dx, dz, d };
    }
    return best;
  }
  update(g, me) {
    const inp = this.inp, L = this.L;
    if (!me.alive) { inp.mx = inp.mz = 0; inp.jump = inp.punch = inp.grab = false; return inp; }
    const P = me.pt[PELVIS];
    this.think -= TICK; this.punchT -= TICK; this.grabCool -= TICK; this.retarget -= TICK; this.edgeT -= TICK;
    if (this.jumpHold > 0) { this.jumpHold -= TICK; if (this.jumpHold <= 0) inp.jump = false; }
    if (me.koT > 0) { inp.mx = inp.mz = 0; inp.jump = inp.punch = inp.grab = false; return inp; }

    // watchdog: if we have not really moved for a while, flail out of whatever corner we are in
    this.wdT = (this.wdT || 0) + TICK;
    if (!this.wd || Math.hypot(P.x - this.wd[0], P.y - this.wd[1], P.z - this.wd[2]) > 0.8) { this.wd = [P.x, P.y, P.z]; this.wdT = 0; }
    if (this.unstuckT > 0) {
      this.unstuckT -= TICK;
      const t = this.target && this.target.alive ? this.target.pt[PELVIS] : null;
      let dx = t ? t.x - P.x : -P.x, dz = t ? t.z - P.z : -P.z; const dl = Math.hypot(dx, dz) || 1;
      inp.mx = dx / dl; inp.mz = dz / dl; inp.punch = false; inp.grab = false;
      inp.jump = (this.unstuckT % 0.5) < 0.12;
      if (this.unstuckT <= 0) { this.wdT = 0; inp.jump = false; }
      return inp;
    }
    if (this.wdT > 5 && !me.holdingBodies().length && !me.heldBy.length && g.phase === 'play') { this.unstuckT = 1.2; this.wdT = 0; this.wd = null; }

    // being held: wriggle free
    if (me.heldBy.length) {
      this.mashT -= TICK;
      if (this.mashT <= 0) { inp.punch = !inp.punch; this.mashT = 1 / L.mash / 2; }
      const h = me.heldBy[0].pt[PELVIS];
      const dx = P.x - h.x, dz = P.z - h.z, dl = Math.hypot(dx, dz) || 1;
      inp.mx = dx / dl; inp.mz = dz / dl; inp.grab = false;
      return inp;
    }
    // hanging on a ledge: climb
    if (me.hangingWorld()) {
      inp.grab = true;
      let gx = 0, gz = 0, n = 0;
      for (const hp of [me.pt[3], me.pt[4]]) if (hp.pinned) { gx += hp.x; gz += hp.z; n++; }
      if (n) { const dx = gx / n - P.x, dz = gz / n - P.z, dl = Math.hypot(dx, dz) || 1; inp.mx = dx / dl; inp.mz = dz / dl; }
      if (this.think <= 0) { inp.jump = !inp.jump; this.think = 0.25 + Math.random() * 0.3; }
      return inp;
    }
    // falling with nothing below: reach for anything
    if (!me.grounded) {
      const below = g.world.raycast(P.x, P.y, P.z, 0, -1, 0, 6);
      if (!below || below.y < g.dangerY()) {
        inp.grab = true; inp.punch = false; const c = g.centerDir(P); inp.mx = c[0]; inp.mz = c[1];
        if (me.wedgeT > 0.7) { inp.grab = false; inp.jump = true; this.jumpHold = 0.12; }
        return inp;
      }
    }
    if (this.think > 0) {
      // every tick: do not stroll off a ledge between decisions
      if (me.grounded && (inp.mx || inp.mz) && !me.holdingBodies().length) {
        const ml = Math.hypot(inp.mx, inp.mz) || 1;
        if (this.probe(g, P.x + inp.mx / ml * 0.75, P.z + inp.mz / ml * 0.75, P.y, me) === null) { inp.mx = 0; inp.mz = 0; this.think = 0; }
      }
      return inp;
    }
    this.think = L.react * (0.6 + Math.random() * 0.8);

    const holding = me.holdingBodies();
    const holdDude = holding.find(b => b.isDude);
    // ----- holding someone: walk to an edge, lift, toss -----
    if (holding.length) {
      this.holdT += this.think;
      if (this.edgeT <= 0 || !this.edge) { this.edge = this.findEdge(g, P); this.edgeT = 0.5; }
      const e = this.edge;
      inp.grab = true; inp.punch = false;
      if (!holdDude && this.holdT > 0.8) { // props: just chuck it at someone
        const t = this.pickTarget(g, me);
        if (t) { const dx = t.pt[PELVIS].x - P.x, dz = t.pt[PELVIS].z - P.z, dl = Math.hypot(dx, dz) || 1; inp.mx = dx / dl; inp.mz = dz / dl; }
        if (this.holdT > 1.3) { inp.grab = false; this.holdT = 0; this.grabCool = 0.8; }
        return inp;
      }
      if (e && (e.d < 3.4 || this.holdT > 1.0) && !me.lift && this.holdT > (L.slow ? 0.7 : 0)) { inp.jump = true; this.jumpHold = 0.12; }
      if (e) {
        const facing = Math.cos(me.yaw - Math.atan2(e.dx, e.dz));
        if (e.d > 2.2) { inp.mx = e.dx; inp.mz = e.dz; }
        else { inp.mx = e.dx * 0.35; inp.mz = e.dz * 0.35; }
        if (me.lift && me.liftT > 0.4 && facing > 0.85 && (e.d < 2.9 || this.holdT > 2.2)) { inp.grab = false; this.holdT = 0; this.grabCool = 0.6; this.edgeT = 0; }
      }
      if (this.holdT > 4.5) { inp.grab = false; this.holdT = 0; this.grabCool = 0.8; }
      return inp;
    }
    this.holdT = 0;

    // ----- hazards: high ground when the tide rises, brace for gusts -----
    const danger = g.dangerY();
    if (g.map.water && danger > P.y - 1.6) {
      const spot = g.highSpot(P, danger + 1.2);
      if (spot) return this.goTo(g, me, spot[0], spot[1], spot[2]);
    }
    if (g.windState && g.windState.state > 0) {
      inp.grab = true; inp.punch = false;
      const w = g.windState.dir; inp.mx = -w[0] * 0.8; inp.mz = -w[1] * 0.8;
      const sd = this.safeDir(g, P, inp.mx, inp.mz, 0.9);
      if (sd) { inp.mx = sd[0] * 0.8; inp.mz = sd[1] * 0.8; }
      return inp;
    }

    // ----- hunt -----
    if (this.retarget <= 0 || !this.target || !this.target.alive) { this.target = this.pickTarget(g, me); this.retarget = 1.2 + Math.random(); }
    const t = this.target;
    if (!t) { inp.mx = inp.mz = 0; inp.grab = false; return inp; }
    const T = t.pt[PELVIS];
    const dx = T.x - P.x, dz = T.z - P.z, dist = Math.hypot(dx, dz);
    if (dist > 1.25) {
      inp.punch = false;
      if (this.grabT > 0) { this.grabT += this.think; if (this.grabT > 1.4) { inp.grab = false; this.grabT = 0; this.grabCool = 0.7; } }
      else inp.grab = false;
      return this.goTo(g, me, T.x, T.y, T.z, dist);
    }
    // close: punch or grab
    const nx = dx / (dist || 1), nz = dz / (dist || 1);
    inp.mx = nx * 0.5; inp.mz = nz * 0.5;
    const facing = Math.cos(me.yaw - Math.atan2(nx, nz));
    const wantGrab = t.koT > 0 || t.stun > 55 || this.grabT > 0 || (Math.random() < L.grabPref * 0.35);
    if (wantGrab && this.grabCool <= 0) {
      inp.grab = true; inp.punch = false; this.grabT += this.think;
      inp.mx = nx * 0.9; inp.mz = nz * 0.9;
      if (this.grabT > 1.4) { inp.grab = false; this.grabT = 0; this.grabCool = 0.8; }
    } else {
      inp.grab = false; this.grabT = 0;
      if (facing > 0.6 && this.punchT <= 0) { inp.punch = !inp.punch; if (inp.punch) this.punchT = 1 / L.punchRate; }
      else inp.punch = false;
    }
    return inp;
  }
  goTo(g, me, x, y, z, dist) {
    const inp = this.inp, P = me.pt[PELVIS];
    const dx = x - P.x, dz = z - P.z, dl = dist ?? Math.hypot(dx, dz);
    if (dl < 0.4) { inp.mx = inp.mz = 0; return inp; }
    const ux = dx / dl, uz = dz / dl;
    let dir = this.safeDir(g, P, ux, uz, 1.2, me);
    const straight = dir && Math.abs(dir[0] - ux) + Math.abs(dir[1] - uz) < 0.05;
    if (!straight && dl > 1.6) {
      // a gap straight ahead: jump it if the far side is ground at a similar height,
      // even when a detour exists (otherwise bots pace along basket walls forever)
      let far = null;
      for (const fd of [1.8, 2.5, 3.2]) { far = this.probe(g, P.x + ux * fd, P.z + uz * fd, P.y, me); if (far !== null) break; }
      if (far !== null && far < P.y + 0.5) {
        this.gapT = (this.gapT || 0) + this.L.react;
        if (me.grounded && (!dir ? (Math.random() < this.L.jumpGap || this.gapT > 1.2) : this.gapT > 2.2 + 1.5 * (1 - this.L.jumpGap))) {
          this.gapT = 0;
          inp.mx = ux; inp.mz = uz; inp.jump = true; this.jumpHold = 0.15; inp.grab = true;
          return inp;
        }
      }
    } else this.gapT = 0;
    if (!dir) { const c = g.centerDir(P); dir = this.safeDir(g, P, c[0], c[1], 1.2, me) || [0, 0]; }
    inp.mx = dir[0] * (this.L.slow || 1); inp.mz = dir[1] * (this.L.slow || 1);
    // stuck or target above us: hop and grab
    if (me.speed < 0.6) this.stuckT += this.L.react; else this.stuckT = 0;
    if ((this.stuckT > 0.8 || y > P.y + 0.9) && me.grounded && dl < 4) { inp.jump = true; this.jumpHold = 0.15; inp.grab = y > P.y + 0.9; this.stuckT = 0; }
    else if (!me.grounded && y > P.y + 0.5) inp.grab = true;
    else if (me.grounded && inp.grab && this.grabT <= 0) inp.grab = false;
    return inp;
  }
  pickTarget(g, me) {
    let best = null, bs = 1e9;
    const P = me.pt[PELVIS];
    for (const o of g.dudes) {
      if (o === me || !o.alive) continue;
      const Q = o.pt[PELVIS];
      let s = Math.hypot(Q.x - P.x, Q.z - P.z) + Math.abs(Q.y - P.y) * 2;
      if (o.koT > 0) s -= 4;
      if (o.hangingWorld()) s -= 2;
      if (o.isBot) s += 1.5; // slightly prefer humans, they are funnier to toss
      // a gap between us makes them a worse target
      const dd = Math.hypot(Q.x - P.x, Q.z - P.z);
      if (dd > 2) for (let k = 1; k < 4; k++) { const f = k / 4; if (this.probe(g, P.x + (Q.x - P.x) * f, P.z + (Q.z - P.z) * f, Math.max(P.y, Q.y), me) === null) { s += 7; break; } }
      s += Math.random() * 2;
      if (s < bs) { bs = s; best = o; }
    }
    return best;
  }
}
