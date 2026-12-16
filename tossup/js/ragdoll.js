// A Dumpling: a wobbly active ragdoll made of 7 particles.
import { Particle, G, TICK, rand } from './physics.js';

export const HIP = 0.8;
export const HEAD = 0, CHEST = 1, PELVIS = 2, LH = 3, RH = 4, LF = 5, RF = 6;
const LAYOUT = [ // y offset, side offset, radius, mass
  [1.78, 0, 0.31, 3], [1.28, 0, 0.36, 5], [0.80, 0, 0.32, 5],
  [1.05, -0.45, 0.15, 0.8], [1.05, 0.45, 0.15, 0.8], [0.15, -0.2, 0.15, 1.2], [0.15, 0.2, 0.15, 1.2]];

const v3 = () => [0, 0, 0];
const ZERO = [0, 0, 0];
const VA = v3(), VB = v3(), VC = v3(), VD = v3();
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

export class Prop {
  constructor(world, def) {
    this.kind = def.kind || 'ball'; this.r = def.r || 0.4; this.color = def.color;
    this.part = world.addPart(new Particle(def.p[0], def.p[1], def.p[2], this.r, def.mass || 2));
    this.part.body = this; this.part.fricMul = 0.6;
    this.thrower = null; this.flyT = 0; this.alive = true; this.home = def.p.slice();
    this.isProp = true;
  }
}

export class Dude {
  constructor(world, seat, pos, yaw, look) {
    this.world = world; this.seat = seat; this.look = look; this.name = look.name || ('P' + (seat + 1));
    this.pt = LAYOUT.map(([y, s, r, m], i) => {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const p = new Particle(pos[0] + c * s, pos[1] + y, pos[2] - sn * s, r, m);
      p.body = this; p.idx = i; return world.addPart(p);
    });
    const [H, C, P, L, R, LFp, RFp] = this.pt;
    world.addCon(H, C, 0.48, 0.48); world.addCon(C, P, 0.48, 0.5);
    world.addCon(H, P, 0.8, 1.0, 0.5);
    world.addCon(C, L, 0.22, 0.8); world.addCon(C, R, 0.22, 0.8);
    world.addCon(L, R, 0.2, 9, 0.5);
    world.addCon(P, LFp, 0.35, 0.68); world.addCon(P, RFp, 0.35, 0.68);
    world.addCon(LFp, RFp, 0.22, 9, 0.5);
    world.addCon(C, LFp, 0.6, 9, 0.3); world.addCon(C, RFp, 0.6, 9, 0.3);
    this.yaw = yaw; this.alive = true; this.place = 0;
    this.stun = 0; this.koT = 0; this.tumbleT = 0; this.grace = 0; this.lastStunT = -9;
    this.inp = { mx: 0, mz: 0, jump: false, punch: false, grab: false };
    this.prev = { jump: false, punch: false, grab: false };
    this.hands = [null, null];
    this.joints = [null, null];
    this.lift = false; this.liftT = 0; this.grip = 100; this.gripHitT = -9; this.hangT = 0;
    this.worldCD = 0; this.punchT = 0; this.punchHand = 0; this.punchCD = 0; this.punchHits = new Set();
    this.jumpT = 0; this.climbT = 0; this.phase = 0;
    this.jumpBuf = 0; this.punchBuf = 0; this.coyote = 0; // input forgiveness timers
    this.grounded = false; this.gy = 0; this.gvel = v3(); this.airT = 0; this.wedgeT = 0;
    this.lastHitBy = null; this.lastHitT = -99; this.heldBy = []; this.liftedBy = null;
    this.noGrab = null; this.impactCD = 0; this.speed = 0; this.isBot = false;
  }
  get pos() { return this.pt[PELVIS]; }
  holdingBodies() {
    const out = [];
    for (const h of this.hands) if (h && h.kind !== 'w' && !out.includes(h.body)) out.push(h.body);
    return out;
  }
  hangingWorld() { return !!(this.hands[0] && this.hands[0].kind === 'w') || !!(this.hands[1] && this.hands[1].kind === 'w'); }

  sense(world) {
    const P = this.pt[PELVIS];
    this.grounded = false;
    if (this.jumpT > 0) return;
    const hit = world.raycast(P.x, P.y, P.z, 0, -1, 0, HIP + 0.5);
    if (hit && hit.ny > 0.5) {
      this.grounded = true; this.gy = hit.y; this.gshape = hit.shape; this.gsupport = 1;
      hit.shape.surfVel(hit.x, hit.y, hit.z, this.gvel);
      return;
    }
    for (const f of [this.pt[LF], this.pt[RF]]) {
      if (f.cAge <= 3 && f.cn > 0.5 && P.y - f.y < HIP + 0.3) {
        this.grounded = true; this.gy = f.y - f.r; this.gshape = f.cs; this.gsupport = 0.55;
        this.gvel[0] = f.cvel[0]; this.gvel[1] = f.cvel[1]; this.gvel[2] = f.cvel[2];
        return;
      }
    }
  }

  resetForces() { for (const p of this.pt) { p.ax = 0; p.ay = 0; p.az = 0; p.grav = 1; } }
  control(g) {
    const pts = this.pt;
    if (!this.alive) return;
    const dt = TICK, inp = this.inp, prev = this.prev;
    const pJump = inp.jump && !prev.jump, pPunch = inp.punch && !prev.punch, pGrab = inp.grab && !prev.grab;
    prev.jump = inp.jump; prev.punch = inp.punch; prev.grab = inp.grab;
    const [H, C, P, L, R, LFp, RFp] = pts;

    // timers
    // buffered presses: a jump pressed just before landing, or a punch pressed during the
    // previous swing, still happens instead of being silently eaten
    if (pJump) this.jumpBuf = 0.13; else this.jumpBuf -= dt;
    if (pPunch) this.punchBuf = 0.16; else this.punchBuf -= dt;
    if (this.grounded) this.coyote = 0.1; else this.coyote -= dt;
    this.punchT -= dt; this.punchCD -= dt; this.jumpT -= dt; this.worldCD -= dt; this.impactCD -= dt;
    if (this.tumbleT > 0) { this.tumbleT -= dt; if (this.grounded && this.tumbleT < 0.35) this.tumbleT -= dt * 2; }
    if (this.koT > 0) {
      this.koT -= dt;
      if (this.koT <= 0) { this.stun = 0; this.grace = 1.2; g.event('wake', this); }
    }
    if (this.grace > 0) this.grace -= dt;
    if (g.t - this.lastStunT > 1.8) this.stun = Math.max(0, this.stun - 10 * dt);
    if (this.noGrab && g.t > this.noGrab.until) this.noGrab = null;

    // let go of world grips whose shape vanished (crumbled tile) or teleported (chair wrapping round)
    for (let i = 0; i < 2; i++) { const h = this.hands[i]; if (h && h.kind === 'w' && (h.shape.jumped || !h.shape.active)) { this.release(i, g); this.worldCD = 0.3; } }
    const ko = this.koT > 0;
    const lifted = !!this.liftedBy;
    const upright = !ko && this.tumbleT <= 0 && !lifted;
    const vP = P.vel(VA), vC = C.vel(VB);

    // wind (gusts) pushes the whole body
    if (g.wind[0] || g.wind[2]) {
      const wf = this.grounded ? 0.75 : 1;
      for (const p of pts) { p.ax += g.wind[0] * wf; p.az += g.wind[2] * wf; }
    }

    // struggle out of someone's grip
    if (this.heldBy.length && !ko && (pPunch || pJump || pGrab)) {
      for (const h of this.heldBy) { h.grip -= 15; h.gripHitT = g.t; }
      this.jumpBuf = this.punchBuf = 0;
      for (const p of [H, C, P]) p.addVel((rand() - 0.5) * 2.5, 1.2, (rand() - 0.5) * 2.5);
    }
    if (g.t - this.gripHitT > 0.5) this.grip = Math.min(100, this.grip + 24 * dt);
    if (this.grip <= 0) { this.grip = 100; this.releaseAll(g, false, 1.0); g.event('slip', this); }

    if (ko) { if (this.hands[0] || this.hands[1]) this.releaseAll(g, false, 0); return; }
    if (lifted) {
      // dangle above the lifter, nearly weightless
      for (const p of pts) p.grav = 0.15;
    }

    // facing
    const mx = inp.mx, mz = inp.mz, mlen = Math.hypot(mx, mz);
    if (mlen > 0.15 && !this.hangingWorld()) {
      const ty = Math.atan2(mx, mz);
      let d = ty - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      const rate = 11 * dt;
      this.yaw += clamp(d, -rate, rate);
    }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); // forward
    const sx = fz, sz = -fx;                                  // side (right)

    const holding = this.holdingBodies();
    const hanging = this.hangingWorld();
    const st = clamp(1 - this.stun / 170, 0.45, 1);

    // ---- grab / lift / throw input ----
    if (!inp.grab && (this.hands[0] || this.hands[1])) {
      this.releaseAll(g, true, 0.45);
    }
    if (holding.length && pJump && !this.lift) { this.lift = true; this.liftT = 0; this.jumpBuf = 0; g.event('lift', this); }
    if (this.lift) this.liftT += dt;
    if (!holding.length) this.lift = false;
    for (const b of holding) if (b.isDude) b.liftedBy = this.lift && this.liftT > 0.15 ? this : (b.liftedBy === this ? null : b.liftedBy);

    // climbing
    if (this.climbT > 0) {
      this.climbT -= dt;
      if (this.climbT <= 0) { for (let i = 0; i < 2; i++) if (this.hands[i] && this.hands[i].kind === 'w') this.release(i, g); this.worldCD = 0.55; }
    }
    if (hanging && pJump && this.climbT <= 0) {
      this.jumpBuf = 0;
      let gx = 0, gyy = 0, gz = 0, n = 0;
      for (const hp of [L, R]) if (hp.pinned) { gx += hp.x; gyy += hp.y; gz += hp.z; n++; }
      gx /= n; gyy /= n; gz /= n;
      if (gyy > P.y - 0.3) {
        const dx = gx - P.x, dz = gz - P.z, dl = Math.hypot(dx, dz) || 1;
        for (const p of pts) if (!p.pinned) p.setVel(dx / dl * 2.6, 8.2, dz / dl * 2.6);
        this.climbT = 0.2; this.hangT = 0; g.event('climb', this);
      } else {
        for (let i = 0; i < 2; i++) if (this.hands[i] && this.hands[i].kind === 'w') this.release(i, g);
        this.worldCD = 0.4;
      }
    }
    if (hanging && !this.grounded) {
      this.hangT += dt;
      if (this.hangT > 6.5) { for (let i = 0; i < 2; i++) if (this.hands[i] && this.hands[i].kind === 'w') this.release(i, g); this.worldCD = 1.2; g.event('slip', this); }
    } else if (this.grounded) this.hangT = Math.max(0, this.hangT - dt * 2);

    // wedged between two things with no floor: let them scramble out with a jump
    // (pelvis has barely moved for a while, touching something, but no floor under it)
    if (!this.grounded && !hanging && !this.heldBy.length && upright && pts.some(p => p.cAge <= 3)) {
      const W = this.wAnchor;
      if (!W || Math.hypot(P.x - W[0], P.y - W[1], P.z - W[2]) > 0.4) { this.wAnchor = [P.x, P.y, P.z]; this.wedgeT = 0; }
      else this.wedgeT += dt;
    } else { this.wedgeT = 0; this.wAnchor = null; }
    // jump
    const canGround = this.grounded || (this.coyote > 0 && this.jumpT < -0.1);
    if (this.jumpBuf > 0 && upright && (canGround || this.wedgeT > 0.6) && !holding.length && !hanging && this.jumpT < -0.1) {
      const gv = this.grounded ? this.gvel : ZERO;
      this.wedgeT = 0; this.jumpBuf = 0; this.coyote = 0;
      for (const p of pts) { const v = p.vel(VC); p.setVel(v[0] * 0.8 + gv[0] * 0.2, 7.9 + Math.max(0, gv[1]), v[2] * 0.8 + gv[2] * 0.2); }
      this.jumpT = 0.28; this.grounded = false; g.event('jump', this);
    }

    // punch
    if (this.punchBuf > 0 && upright && this.punchCD <= 0) {
      let hi = this.punchHand ^ 1;
      if (this.hands[hi]) hi ^= 1;
      if (!this.hands[hi]) {
        this.punchBuf = 0;
        this.punchHand = hi; this.punchT = 0.22; this.punchCD = 0.27; this.punchHits.clear();
        const hp = pts[LH + hi];
        hp.setVel(vC[0] + fx * 11, vC[1] + 1.5, vC[2] + fz * 11);
        for (const p of [C, H]) p.addVel(fx * 1.2, 0, fz * 1.2);
        g.event('swing', this);
      }
    }

    // ---- locomotion ----
    const gv = this.grounded ? this.gvel : ZERO;
    const rx = vP[0] - gv[0], rz = vP[2] - gv[2];
    const rel = Math.hypot(rx, rz);
    this.speed = rel;
    if (upright) {
      let spd = 6.2 * (1 - this.stun / 320);
      if (holding.length) spd = this.lift ? 3.8 : 4.6;
      const dx = mx * spd, dz = mz * spd;
      if (this.grounded) {
        // a touch snappier than before (was 13 / 75): starts and stops read as intentional, still wobbly
        let ax = (dx - rx) * 15, az = (dz - rz) * 15;
        const al = Math.hypot(ax, az), lim = 85;
        if (al > lim) { ax *= lim / al; az *= lim / al; }
        for (const p of [H, C, P]) { p.ax += ax; p.az += az; }
        // support
        const sup = this.gsupport;
        const ay = clamp(85 * (this.gy + HIP - P.y) - 11 * (vP[1] - gv[1]), -18, 55) * sup;
        P.ay += ay + G * sup; C.ay += G * sup; H.ay += G * sup;
      } else if (mlen > 0.1) {
        let ax = (dx - rx) * 3.2, az = (dz - rz) * 3.2;
        const al = Math.hypot(ax, az), lim = 14;
        if (al > lim) { ax *= lim / al; az *= lim / al; }
        for (const p of [H, C, P]) { p.ax += ax; p.az += az; }
      }
      // posture springs
      const lean = 0.06 * Math.min(rel / 6, 1) + (this.punchT > 0.1 ? 0.12 : 0) - (this.lift ? 0.1 : 0) + (this.reachLow ? 0.32 : 0);
      const wob = (1 - st) * 0.25;
      const sw = Math.sin(g.t * 5.3 + this.seat) * wob, sw2 = Math.cos(g.t * 4.1 + this.seat * 2) * wob;
      const kC = 300 * st, cC = 20, kH = 230 * st, cH = 15;
      let tx = P.x + fx * lean + sw - C.x, ty = P.y + 0.49 - C.y, tz = P.z + fz * lean + sw2 - C.z;
      let ax = tx * kC - (vC[0] - vP[0]) * cC, ay = ty * kC - (vC[1] - vP[1]) * cC, az = tz * kC - (vC[2] - vP[2]) * cC;
      C.ax += ax; C.ay += ay; C.az += az;
      const rf = this.grounded ? 0.3 : 0.7;
      P.ax -= ax * rf; P.ay -= ay * rf * 0.5; P.az -= az * rf;
      const vH = H.vel(VC);
      tx = C.x + fx * 0.04 - H.x; ty = C.y + 0.48 - H.y; tz = C.z + fz * 0.04 - H.z;
      ax = tx * kH - (vH[0] - vC[0]) * cH; ay = ty * kH - (vH[1] - vC[1]) * cH; az = tz * kH - (vH[2] - vC[2]) * cH;
      H.ax += ax; H.ay += ay; H.az += az;
      C.ax -= ax * 0.3; C.az -= az * 0.3;

      // feet
      if (this.grounded) this.phase += rel * dt * 2.9;
      const mdx = rel > 0.4 ? rx / rel : fx, mdz = rel > 0.4 ? rz / rel : fz;
      const msx = mdz, msz = -mdx;
      const stride = Math.min(rel / 6, 1) * 0.38, lift = Math.min(rel / 2, 1) * 0.26;
      for (let i = 0; i < 2; i++) {
        const F = pts[LF + i], s = i ? 1 : -1, ph = this.phase + i * Math.PI;
        const vF = F.vel(VD);
        let gx, gyy, gz, k, c;
        if (this.grounded) {
          gx = P.x + msx * s * 0.21 + mdx * Math.sin(ph) * stride; gz = P.z + msz * s * 0.21 + mdz * Math.sin(ph) * stride;
          gyy = this.gy + F.r + Math.max(0, Math.cos(ph)) * lift;
          k = 300; c = 24;
          F.ax += (gx - F.x) * k - (vF[0] - gv[0]) * c; F.ay += (gyy - F.y) * k - (vF[1] - gv[1]) * c + G; F.az += (gz - F.z) * k - (vF[2] - gv[2]) * c;
        } else {
          gx = P.x + sx * s * 0.21 + fx * 0.08; gz = P.z + sz * s * 0.21 + fz * 0.08; gyy = P.y - 0.6;
          k = 90; c = 10;
          F.ax += (gx - F.x) * k - (vF[0] - vP[0]) * c; F.ay += (gyy - F.y) * k - (vF[1] - vP[1]) * c + G * 0.8; F.az += (gz - F.z) * k - (vF[2] - vP[2]) * c;
        }
      }
    }

    // reach assist: with Grab held, arms go for the nearest body or prop in front of us (even one lying on the floor)
    let reach = null, ledge = null;
    if (inp.grab && upright && !holding.length && !hanging && this.grounded) reach = this.findReach(g, C, fx, fz);
    // ledge assist: falling with Grab held, arms go for the nearest edge within reach
    if (inp.grab && !this.grounded && !holding.length && this.worldCD <= 0 && this.koT <= 0 && !lifted && !this.heldBy.length) {
      ledge = this.findLedge(g, C);
      if (ledge && !hanging) {
        // swing the body toward it a little (edges are meant to be sticky)
        const dx = ledge[0] - C.x, dz = ledge[2] - C.z, dl = Math.hypot(dx, dz);
        if (dl > 0.35) { const a = (this.tumbleT > 0 ? 10 : 20) / dl; for (const p of [H, C, P]) { p.ax += dx * a; p.az += dz * a; } }
      }
    }
    this.reachLow = reach && reach.y < C.y - 0.45 ? 1 : 0;
    // hands (also while tumbling we let them flail; no forces)
    if (upright || hanging) {
      const speedN = Math.min(rel / 6, 1);
      for (let i = 0; i < 2; i++) {
        const hp = pts[LH + i], s = i ? 1 : -1, att = this.hands[i];
        if (att && att.kind === 'w') continue;
        let tx, ty, tz, k;
        if (this.punchT > 0.1 && this.punchHand === i && !att) {
          tx = C.x + fx * 1.05 + sx * s * 0.08; ty = C.y + 0.12; tz = C.z + fz * 1.05 + sz * s * 0.08; k = 900;
        } else if (att) {
          if (this.lift) { tx = C.x + fx * 0.12 + sx * s * 0.2; ty = C.y + 1.0; tz = C.z + fz * 0.12 + sz * s * 0.2; k = 340; }
          else { tx = C.x + fx * 0.6 + sx * s * 0.2; ty = C.y + 0.05; tz = C.z + fz * 0.6 + sz * s * 0.2; k = 120; }
        } else if (inp.grab) {
          const rt = reach;
          if (ledge) { tx = ledge[0] + sx * s * 0.22; ty = ledge[1] + 0.05; tz = ledge[2] + sz * s * 0.22; k = 300; }
          else if (rt) { tx = rt.x + sx * s * 0.14; ty = rt.y + 0.05; tz = rt.z + sz * s * 0.14; k = 240; }
          else if (this.grounded) { tx = C.x + fx * 0.74 + sx * s * 0.2; ty = C.y + 0.12; tz = C.z + fz * 0.74 + sz * s * 0.2; }
          else { tx = C.x + fx * 0.3 + sx * s * 0.3; ty = C.y + 0.62; tz = C.z + fz * 0.3 + sz * s * 0.3; }
          if (!rt && !ledge) k = 190;
        } else {
          const swing = -Math.sin(this.phase + (i ? Math.PI : 0)) * 0.22 * speedN;
          tx = C.x + sx * s * 0.44 + fx * (0.08 + swing); ty = C.y - 0.32; tz = C.z + sz * s * 0.44 + fz * (0.08 + swing); k = 45;
        }
        const vh = hp.vel(VD), c = 2 * Math.sqrt(k) * 0.6;
        hp.ax += (tx - hp.x) * k - (vh[0] - vC[0]) * c;
        hp.ay += (ty - hp.y) * k - (vh[1] - vC[1]) * c + G * 0.9;
        hp.az += (tz - hp.z) * k - (vh[2] - vC[2]) * c;
      }
    }
    // while lifting, our grip owns the victim: they follow our hands, not the other way round
    for (const j of this.joints) if (j) { if (this.lift) { j.wa = j.a.im * 0.08; j.wb = j.b.im; } else { j.wa = j.a.im; j.wb = j.b.im * 0.6; } }
    // carry the lifted victim overhead
    if (this.lift && this.liftT > 0.1) {
      for (const b of holding) {
        const q = b.isDude ? b.pt[PELVIS] : b.part;
        if (b.isDude) { for (const o of b.pt) if (!o.ignore) o.ignore = this; } else if (!q.ignore) q.ignore = this;
        const v = q.vel(VD);
        const tx = H.x + fx * 0.3 - q.x, ty = H.y + 0.95 - q.y, tz = H.z + fz * 0.3 - q.z;
        const kk = Math.min(1, this.liftT * 3);
        q.ax += (tx * 95 - (v[0] - vC[0]) * 10) * kk; q.ay += (ty * 95 - (v[1] - vC[1]) * 10) * kk + (b.isDude ? 0 : G * 0.8); q.az += (tz * 95 - (v[2] - vC[2]) * 10) * kk;
      }
    }
  }

  // after physics: punches landing, grabbing things
  post(g) {
    if (!this.alive) return;
    const pts = this.pt, C = pts[CHEST];
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    // punch hits
    if (this.punchT > 0.05) {
      const hp = pts[LH + this.punchHand], vh = hp.vel(VA), vc = C.vel(VB);
      const rs = Math.hypot(vh[0] - vc[0], vh[1] - vc[1], vh[2] - vc[2]);
      if (rs > 3) for (const o of g.dudes) {
        if (o === this || !o.alive || this.punchHits.has(o)) continue;
        for (const q of o.pt) {
          const d = Math.hypot(q.x - hp.x, q.y - hp.y, q.z - hp.z);
          if (d < hp.r + q.r + 0.07) { this.punchHits.add(o); g.punchHit(this, o, q, fx, fz); break; }
        }
      }
    }
    // grab
    if (this.inp.grab && this.koT <= 0) {
      for (let i = 0; i < 2; i++) {
        if (this.hands[i]) continue;
        if (this.punchT > 0 && this.punchHand === i) continue;
        const hp = pts[LH + i];
        let done = false;
        // other dumplings
        for (const o of g.dudes) {
          if (o === this || !o.alive || done) continue;
          if (this.noGrab && this.noGrab.body === o) continue;
          for (const q of o.pt) {
            const d = Math.hypot(q.x - hp.x, q.y - hp.y, q.z - hp.z);
            if (d < hp.r + q.r + 0.1) { this.attachBody(i, o, q, g); done = true; break; }
          }
        }
        if (done) continue;
        for (const pr of g.props) {
          if (!pr.alive || (this.noGrab && this.noGrab.body === pr)) continue;
          const q = pr.part, d = Math.hypot(q.x - hp.x, q.y - hp.y, q.z - hp.z);
          if (d < hp.r + q.r + 0.1) { this.attachBody(i, pr, q, g); done = true; break; }
        }
        if (done) continue;
        // world
        if (this.worldCD <= 0 && hp.cs && hp.cAge <= 3 && hp.cs.grab && hp.cs.active && (!this.grounded || (hp.cn < 0.5 && hp.y > this.gy + 0.55))) {
          const l = hp.cs.toLocal(hp.x, hp.y, hp.z, [0, 0, 0]);
          hp.pinned = { shape: hp.cs, l };
          this.hands[i] = { kind: 'w', shape: hp.cs };
          g.event('grabw', this);
        }
      }
    }
    // refresh who holds whom
  }

  findLedge(g, C) {
    let best = null, bd = 1.7;
    const ox = C.x, oy = C.y + 0.35, oz = C.z, o = [0, 0, 0];
    for (const s of this.world.shapes) {
      if (!s.solid || !s.active || !s.grab) continue;
      const dx = s.p[0] - ox, dy = s.p[1] - oy, dz = s.p[2] - oz, rr = s.br + 1.7;
      if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
      s.closest(ox, oy, oz, o);
      const d = Math.hypot(o[0] - ox, o[1] - oy, o[2] - oz);
      if (d < bd) { bd = d; best = [o[0], o[1], o[2]]; }
    }
    return best;
  }
  findReach(g, C, fx, fz) {
    let best = null, bs = 1e9;
    const consider = (q, w) => {
      const dx = q.x - C.x, dz = q.z - C.z, dy = q.y - C.y, hd = Math.hypot(dx, dz);
      if (hd > 1.55 || dy < -1.45 || dy > 1.0) return;
      const ahead = hd > 0.05 ? (dx * fx + dz * fz) / hd : 1;
      if (ahead < 0.25) return;
      const sc = hd + Math.abs(dy) * 0.35 - ahead * 0.3 + w;
      if (sc < bs) { bs = sc; best = q; }
    };
    for (const o of g.dudes) {
      if (o === this || !o.alive || (this.noGrab && this.noGrab.body === o)) continue;
      consider(o.pt[CHEST], 0); consider(o.pt[PELVIS], 0.05); consider(o.pt[HEAD], 0.12);
    }
    for (const pr of g.props) if (pr.alive && !(this.noGrab && this.noGrab.body === pr)) consider(pr.part, 0.1);
    return best;
  }

  attachBody(i, body, q, g) {
    const hp = this.pt[LH + i];
    const j = { a: hp, b: q, len: hp.r + q.r * 0.55, wa: hp.im, wb: q.im * (body.isDude && body.koT > 0 ? 0.9 : 0.6) };
    this.world.joints.push(j);
    this.joints[i] = j;
    this.hands[i] = { kind: body.isDude ? 'd' : 'p', body, part: q };
    hp.ignore = body;
    if (body.isDude) { if (!body.heldBy.includes(this)) body.heldBy.push(this); }
    g.event('grab', this, body);
  }
  release(i, g) {
    const att = this.hands[i]; if (!att) return;
    const hp = this.pt[LH + i];
    if (att.kind === 'w') hp.pinned = null;
    else {
      const j = this.joints[i];
      const k = this.world.joints.indexOf(j); if (k >= 0) this.world.joints.splice(k, 1);
      hp.ignore = null;
    }
    this.hands[i] = null; this.joints[i] = null;
    if (att.kind !== 'w' && !this.hands.some(h => h && h.body === att.body)) {
      const parts = att.body.isDude ? att.body.pt : [att.body.part];
      for (const o of parts) if (o.ignore === this) o.ignore = null;
    }
    if (att.kind === 'd') {
      const still = this.hands.some(h => h && h.body === att.body);
      if (!still) { const k = att.body.heldBy.indexOf(this); if (k >= 0) att.body.heldBy.splice(k, 1); if (att.body.liftedBy === this) att.body.liftedBy = null; }
    }
  }
  // throwIt: toss whatever we hold
  releaseAll(g, throwIt, cd) {
    const bodies = this.holdingBodies();
    const lifted = this.lift && this.liftT > 0.2;
    for (let i = 0; i < 2; i++) this.release(i, g);
    this.lift = false;
    if (!bodies.length) return;
    if (cd) this.noGrab = { body: bodies[0], until: g.t + cd };
    if (!throwIt) return;
    let dx = Math.sin(this.yaw), dz = Math.cos(this.yaw);
    const ml = Math.hypot(this.inp.mx, this.inp.mz);
    if (ml > 0.3) { dx = this.inp.mx / ml; dz = this.inp.mz / ml; }
    const vP = this.pt[PELVIS].vel(VA);
    const pow = g.throwMul;
    const hs = (lifted ? 9.6 : 5.6) * pow, vs = (lifted ? 5.2 : 3.6) * (0.85 + pow * 0.15);
    for (const b of bodies) {
      const parts = b.isDude ? b.pt : [b.part];
      for (const p of parts) p.setVel(dx * hs + vP[0] * 0.5 + (rand() - 0.5), vs + rand() * 0.8, dz * hs + vP[2] * 0.5 + (rand() - 0.5));
      if (b.isDude) { b.tumbleT = lifted ? 1.1 : 0.55; b.lastHitBy = this; b.lastHitT = g.t; b.liftedBy = null; }
      else { b.thrower = this; b.flyT = 1.6; }
    }
    g.event(lifted ? 'yeet' : 'toss', this, bodies[0]);
  }
  addStun(g, amt, by) {
    if (!this.alive || this.koT > 0) return;
    if (this.grace > 0) amt *= 0.4;
    this.stun += amt * g.stunMul; this.lastStunT = g.t;
    if (by) { this.lastHitBy = by; this.lastHitT = g.t; }
    if (this.stun >= 100) {
      this.koT = 3.1 + rand() * 0.6; this.stun = 0; this.lift = false;
      this.releaseAll(g, false, 0);
      g.event('ko', this);
    }
  }
}
Dude.prototype.isDude = true;
