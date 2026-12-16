// Match / round logic. The host (or local game) runs this; online clients only render snapshots.
import { World, TICK, G, rand, seedRand } from './physics.js';
import { Dude, Prop, HEAD, CHEST, PELVIS } from './ragdoll.js';
import { MAPS, buildMap, updateHazards } from './maps.js';
import { Bot } from './bots.js';

const OUT_TEXT = {
  rooftop: 'off the roof', freight: 'into the harbor', lighthouse: 'into the storm', pizza: 'off the counter',
  pier: 'into the tide', gears: 'off the gears', island: 'off the island', skilift: 'into the valley', balloons: 'out of the sky',
};
const VERBS = ['tossed', 'yeeted', 'launched', 'evicted', 'deleted', 'returned to sender', 'served', 'ejected'];

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export class Game {
  // seats: [{name, look, kind: 'local'|'bot'|'remote', botLevel}]
  constructor({ seats, map = -1, winsToWin = 3, botLevel = 1, seed }) {
    seedRand(seed ?? Math.floor(Math.random() * 4294967296));
    this.seats = seats; this.mapChoice = map; this.winsToWin = winsToWin;
    this.wins = seats.map(() => 0); this.round = 0;
    this.events = []; this.feed = [];
    this.bots = seats.map(s => s.kind === 'bot' ? new Bot(s.botLevel ?? botLevel) : null);
    this.inputs = seats.map(() => ({ mx: 0, mz: 0, jump: false, punch: false, grab: false }));
    // button presses latched until a physics tick has seen them, so a quick tap between two ticks still counts
    this.latch = seats.map(() => ({ jump: false, punch: false, grab: false }));
    this._inp = { mx: 0, mz: 0, jump: false, punch: false, grab: false };
    this.lastMaps = [];
    this.phase = 'none'; this.phaseT = 0; this.t = 0; this.clock = 0;
    this.throwMul = 1; this.stunMul = 1; this.sudden = false; this.timeScale = 1; this.slowT = 0;
    this.matchWinner = -1; this.roundWinner = -1; this.slowDone = false;
    this.startRound();
  }
  pickMap() {
    if (this.mapChoice >= 0) return this.mapChoice;
    const pool = MAPS.map((_, i) => i).filter(i => !this.lastMaps.includes(i));
    const m = pool[Math.floor(rand() * pool.length)];
    this.lastMaps.push(m); if (this.lastMaps.length > 4) this.lastMaps.shift();
    return m;
  }
  startRound() {
    this.round++;
    this.mapIdx = this.pickMap();
    this.map = buildMap(this.mapIdx);
    const w = this.world = new World();
    for (const s of this.map.shapes) w.addShape(s);
    this.t = 0; this.map.setTime(0, true);
    const spawns = shuffle(this.map.spawns.slice());
    this.dudes = this.seats.map((s, i) => {
      const sp = spawns[i % spawns.length];
      const off = i >= spawns.length ? 0.8 : 0;
      const yaw = Math.atan2(-sp[0], -sp[2]) + (rand() - 0.5) * 0.6;
      const d = new Dude(w, i, [sp[0] + off, sp[1] + 0.05, sp[2] + off], yaw, s.look);
      d.isBot = s.kind === 'bot';
      return d;
    });
    this.props = this.map.props.map(p => new Prop(w, p));
    w.onImpact = (p, sp, s) => this.onImpact(p, sp, s);
    w.onBump = (a, b, sp) => this.onBump(a, b, sp);
    this.phase = 'count'; this.phaseT = 3.2; this.endT = 0; this.lastOut = null;
    this.throwMul = 1; this.stunMul = 1; this.sudden = false; this.roundWinner = -1; this.slowDone = false;
    this.windState = null; this.wind = [0, 0, 0];
    for (const b of this.bots) if (b) { b.target = null; b.holdT = 0; }
    this.event('round');
  }
  event(type, a, b, pos) {
    const e = { type, a: a ? a.seat ?? -1 : -1, b: b && b.seat !== undefined ? b.seat : -1 };
    let p = pos;
    if (!p && a && a.pt) { const q = a.pt[CHEST]; p = [q.x, q.y, q.z]; }
    if (p) e.p = [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, Math.round(p[2] * 100) / 100];
    this.events.push(e);
    return e;
  }
  dangerY() { const w = this.map.water ? this.map.water(this.t) : -1e9; return Math.max(w, this.map.killY); }
  centerDir(P) { const dx = -P.x, dz = -P.z, d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d]; }
  highSpot(P, minY) {
    let best = null, bd = 1e9;
    for (const s of this.map.shapes) {
      if (!s.solid || s.anim || s.type !== 'box' || s.h[0] < 0.5 || s.h[2] < 0.5) continue;
      const top = s.p[1] + s.h[1];
      if (top < minY) continue;
      const d = Math.hypot(s.p[0] - P.x, s.p[2] - P.z) + top * 0.3;
      if (d < bd) { bd = d; best = [s.p[0], top, s.p[2]]; }
    }
    return best;
  }
  aliveCount() { return this.dudes.filter(d => d.alive).length; }

  // advance by real dt seconds
  update(dt) {
    if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.timeScale = 1; }
    this.clock += dt * this.timeScale;
    let n = 0;
    const max = this.maxTicks || 8;
    while (this.clock >= TICK - 1e-6 && n < max) { this.clock = Math.max(0, this.clock - TICK); this.savePrev(); this.tick(); n++; }
    if (n >= max) this.clock = 0;
  }
  setInput(seat, inp) {
    const t = this.inputs[seat], l = this.latch[seat];
    // latch only the press edge: holding a button must not keep it "on" for an extra tick after release
    if (inp.jump && !t.jump) l.jump = true; if (inp.punch && !t.punch) l.punch = true; if (inp.grab && !t.grab) l.grab = true;
    t.mx = inp.mx; t.mz = inp.mz; t.jump = !!inp.jump; t.punch = !!inp.punch; t.grab = !!inp.grab;
  }
  savePrev() {
    for (const p of this.world.parts) { p.px = p.x; p.py = p.y; p.pz = p.z; }
  }
  // render view straight from the simulation, blended between the last two ticks (smooth at any refresh rate)
  interpView(alpha) {
    const a = Math.max(0, Math.min(1, alpha)), v = this._view || (this._view = { d: [], p: [] });
    v.t = this.t + (a - 1) * TICK * (this.phase === 'count' ? 0 : 1); v.ct = this.ct; v.m = this.mapIdx; v.r = this.round;
    v.tl = this.map.tileState();
    v.ws = this.windState ? [this.windState.state, this.windState.dir[0], this.windState.dir[1]] : 0;
    v.d.length = this.dudes.length;
    this.dudes.forEach((d, i) => {
      const o = v.d[i] || (v.d[i] = { pts: new Float32Array(21) });
      o.alive = d.alive; o.f = (d.koT > 0 ? 1 : 0) | (d.inp.grab ? 2 : 0) | (d.lift ? 4 : 0) | (d.tumbleT > 0 ? 8 : 0) | (d.punchT > 0 ? 16 : 0) | (d.heldBy.length ? 32 : 0);
      o.yaw = d.yaw; o.stun = d.stun;
      if (d.alive) for (let k = 0; k < 7; k++) { const p = d.pt[k]; o.pts[k * 3] = p.px + (p.x - p.px) * a; o.pts[k * 3 + 1] = p.py + (p.y - p.py) * a; o.pts[k * 3 + 2] = p.pz + (p.z - p.pz) * a; }
    });
    v.p.length = this.props.length;
    this.props.forEach((pr, i) => {
      if (!pr.alive) { v.p[i] = 0; return; }
      const q = pr.part, o = v.p[i] || (v.p[i] = [0, 0, 0]);
      o[0] = q.px + (q.x - q.px) * a; o[1] = q.py + (q.y - q.py) * a; o[2] = q.pz + (q.z - q.pz) * a;
    });
    return v;
  }

  tick() {
    this.ct = (this.ct || 0) + TICK;
    const ph = this.phase;
    if (ph === 'count') {
      this.phaseT -= TICK;
      if (this.phaseT <= 0) { this.phase = 'play'; this.event('go'); }
    }
    const playing = this.phase === 'play' || this.phase === 'end' || this.phase === 'match';
    if (playing) this.t += TICK;
    this.map.setTime(this.t);
    // hazards: wind, tiles, hatches
    this.windState = this.map.wind && this.phase === 'play' ? this.map.wind(this.t) : null;
    const ws = this.windState;
    this.wind[0] = ws && ws.state === 2 ? ws.dir[0] * ws.f : 0; this.wind[2] = ws && ws.state === 2 ? ws.dir[1] * ws.f : 0;
    if (ws && ws.state && (!this._ws || this._ws.state !== ws.state)) this.event(ws.state === 1 ? 'windwarn' : 'wind');
    this._ws = ws;
    if (this.phase === 'play') updateHazards(this.map, this);
    // inputs
    for (const d of this.dudes) {
      const i = d.seat;
      let inp = this.inputs[i];
      if (this.bots[i]) inp = this.bots[i].update(this, d);
      else {
        const l = this.latch[i], e = this._inp;
        e.mx = inp.mx; e.mz = inp.mz; e.jump = inp.jump || l.jump; e.punch = inp.punch || l.punch; e.grab = inp.grab || l.grab;
        l.jump = l.punch = l.grab = false;
        inp = e;
      }
      if (this.phase === 'count') { d.inp.mx = d.inp.mz = 0; d.inp.jump = d.inp.punch = false; d.inp.grab = false; }
      else { const o = d.inp; o.mx = inp.mx; o.mz = inp.mz; o.jump = inp.jump; o.punch = inp.punch; o.grab = inp.grab; }
    }
    for (const d of this.dudes) if (d.alive) d.sense(this.world);
    for (const d of this.dudes) d.resetForces();
    for (const d of this.dudes) d.control(this);
    for (const p of this.props) { p.part.ax = p.part.ay = p.part.az = 0; p.part.grav = 1; if (p.flyT > 0) p.flyT -= TICK; }
    // lifted props float a bit (handled in control), wind on props
    this.world.step();
    for (const d of this.dudes) d.post(this);
    // sudden toss
    if (this.phase === 'play' && !this.sudden && this.t > 75) { this.sudden = true; this.throwMul = 1.4; this.stunMul = 1.7; this.event('sudden'); }
    // eliminations
    const danger = this.dangerY();
    for (const d of this.dudes) {
      if (!d.alive) continue;
      const P = d.pt[PELVIS], C = d.pt[CHEST];
      let out = P.y < danger + (this.map.water ? 0.1 : 0) || Math.abs(P.x) > 70 || Math.abs(P.z) > 70;
      let how = this.map.water && P.y < this.map.water(this.t) + 0.1 ? 'splash' : 'fall';
      if (!out) for (const k of this.map.kills) if (k.contains(P.x, P.y, P.z) || k.contains(C.x, C.y, C.z)) { out = true; how = 'burn'; }
      if (out) this.eliminate(d, how);
    }
    for (const p of this.props) {
      const q = p.part;
      if (!p.alive) { p.respawn -= TICK; if (p.respawn <= 0) { p.alive = true; q.active = true; q.place(p.home[0], p.home[1] + 2, p.home[2]); } continue; }
      let out = q.y < danger;
      for (const k of this.map.kills) if (k.contains(q.x, q.y, q.z)) out = true;
      if (out) {
        p.alive = false; q.active = false; p.respawn = 4;
        for (const d of this.dudes) for (let i = 0; i < 2; i++) if (d.hands[i] && d.hands[i].body === p) d.release(i, this);
        this.event('splashp', null, null, [q.x, Math.max(q.y, danger), q.z]);
      }
    }
    this.checkDoom();
    // round flow
    if (this.phase === 'play') {
      const alive = this.aliveCount();
      if (alive <= 1 || this.t > 150) {
        this.endT += TICK;
        if (this.endT > 1.1 || this.t > 150) this.endRound();
      }
    } else if (this.phase === 'end') {
      this.phaseT -= TICK;
      if (this.phaseT <= 0) this.startRound();
    } else if (this.phase === 'match') {
      this.phaseT -= TICK;
    }
  }
  checkDoom() {
    if (this.phase !== 'play' || this.slowDone) return;
    const alive = this.dudes.filter(d => d.alive);
    if (alive.length !== 2) return;
    for (const d of alive) {
      if (d.grounded || d.hangingWorld() || d.heldBy.length) continue;
      const P = d.pt[PELVIS];
      const v = P.vel([0, 0, 0]);
      if (v[1] > 2) continue;
      const hit = this.world.raycast(P.x, P.y, P.z, v[0] * 0.15, -1, v[2] * 0.15, 30);
      if (!hit || hit.y < this.dangerY()) {
        const other = alive.find(o => o !== d);
        const matchPoint = this.wins[other.seat] + 1 >= this.winsToWin;
        this.slowDone = true;
        this.timeScale = matchPoint ? 0.25 : 0.5; this.slowT = matchPoint ? 1.6 : 0.7;
        this.event('slowmo', d, other);
        return;
      }
    }
  }
  eliminate(d, how) {
    d.alive = false; this.lastOut = d;
    const order = this.dudes.filter(x => !x.alive).length;
    d.place = this.dudes.length - order + 1;
    for (let i = 0; i < 2; i++) d.release(i, this);
    for (const o of this.dudes) for (let i = 0; i < 2; i++) if (o.hands[i] && o.hands[i].body === d) o.release(i, this);
    d.heldBy = []; d.liftedBy = null;
    const P = d.pt[PELVIS];
    const pos = [P.x, Math.max(P.y, this.dangerY()), P.z];
    for (const p of d.pt) { p.active = false; p.pinned = null; }
    const by = d.lastHitBy && this.t - d.lastHitT < 7 && d.lastHitBy !== d ? d.lastHitBy : null;
    const where = how === 'burn' ? 'into the oven' : OUT_TEXT[MAPS[this.mapIdx].id];
    let msg;
    if (by) msg = `${by.name} ${VERBS[Math.floor(rand() * VERBS.length)]} ${d.name} ${where}`;
    else msg = [`${d.name} took the scenic route ${where}`, `${d.name} left ${where}. Bold choice.`, `${d.name} tripped ${where}`, `${d.name} rage quit ${where}`][Math.floor(rand() * 4)];
    this.feed.push({ msg, t: performance.now() });
    const e = this.event('out', d, by, pos); e.how = how; e.msg = msg;
  }
  endRound() {
    const alive = this.dudes.filter(d => d.alive);
    let w = -1;
    if (alive.length === 1) w = alive[0].seat;
    else if (alive.length === 0 && this.lastOut) w = this.lastOut.seat; // fell slower, still counts
    if (w >= 0) this.wins[w]++;
    this.roundWinner = w;
    const done = w >= 0 && this.wins[w] >= this.winsToWin;
    this.phase = done ? 'match' : 'end'; this.phaseT = done ? 9999 : 4.2;
    if (done) this.matchWinner = w;
    const e = this.event(done ? 'match' : 'roundend'); e.w = w;
  }
  punchHit(att, vic, part, fx, fz) {
    const head = part.idx === HEAD;
    const dmg = head ? 29 : 17;
    const k = head ? 7 : 5.5;
    part.addVel(fx * k, 1.8, fz * k);
    for (const p of vic.pt) if (p !== part) p.addVel(fx * 1.6, 0.4, fz * 1.6);
    if (vic.hangingWorld() && rand() < 0.55) { for (let i = 0; i < 2; i++) if (vic.hands[i] && vic.hands[i].kind === 'w') vic.release(i, this); vic.worldCD = 0.5; }
    if (vic.holdingBodies().length) { vic.grip -= 30; vic.gripHitT = this.t; }
    vic.addStun(this, dmg, att);
    const e = this.event('hit', att, vic, [part.x, part.y, part.z]); e.s = head ? 2 : 1;
  }
  onImpact(p, sp, s) {
    const b = p.body;
    if (!b) return;
    if (b.isDude) {
      if (!b.alive || p.idx > 2 || b.impactCD > 0) return;
      b.impactCD = 0.3;
      if (sp > 11) b.addStun(this, Math.min(45, (sp - 11) * 6), null);
      const e = this.event('thud', b, null, [p.x, p.y, p.z]); e.s = Math.min(3, sp / 8);
    } else if (sp > 10) { const e = this.event('thudp', null, null, [p.x, p.y, p.z]); e.s = 1; }
  }
  onBump(a, b, sp) {
    const A = a.body, B = b.body;
    if (!A || !B) return;
    if (A.isDude && B.isDude) {
      if (sp < 9 || A.impactCD > 0 || B.impactCD > 0) return;
      // ignore punch hands (handled by punchHit)
      if (a.idx >= 3 && a.idx <= 4 || b.idx >= 3 && b.idx <= 4) return;
      A.impactCD = B.impactCD = 0.35;
      const amt = Math.min(40, (sp - 9) * 5);
      A.addStun(this, amt, B.tumbleT > 0 ? B.lastHitBy : B); B.addStun(this, amt, A.tumbleT > 0 ? A.lastHitBy : A);
      const e = this.event('bonk', A, B, [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2]); e.s = Math.min(3, sp / 8);
    } else {
      const pr = A.isProp ? A : B.isProp ? B : null, du = A.isDude ? A : B.isDude ? B : null;
      if (!pr || !du || pr.flyT <= 0 || sp < 6 || du.impactCD > 0 || pr.thrower === du) return;
      du.impactCD = 0.4;
      du.addStun(this, 32, pr.thrower);
      const e = this.event('bonk', du, null, [pr.part.x, pr.part.y, pr.part.z]); e.s = 2;
    }
  }
  // Rebuild a running round from a network snapshot (used when the host leaves and another player
  // takes over). Positions come from the snapshot, velocities from the one before it; grips are dropped.
  restore(s, ps) {
    const keep = this.mapChoice;
    this.mapChoice = s.m; this.round = s.r - 1;
    this.startRound();
    this.mapChoice = keep; this.lastMaps = [s.m];
    this.wins = s.w.slice(); this.phase = s.ph; this.phaseT = s.pt; this.t = s.t; this.ct = s.ct; this.clock = 0;
    this.sudden = !!s.sd; if (this.sudden) { this.throwMul = 1.4; this.stunMul = 1.7; }
    this.roundWinner = s.rw; this.matchWinner = s.mw; this.slowDone = true;
    this.map.setTime(this.t, true);
    if (s.tl) { this.map.applyTiles(s.tl); for (const sh of this.map.tiles) sh.data.timer = sh.data.st === 1 ? 0.5 : sh.data.st === 2 ? 6 : 0; }
    const dt = ps && ps.r === s.r && ps.m === s.m ? s.ct - ps.ct : 0;
    const cl = v => Math.max(-25, Math.min(25, v));
    let dead = 0;
    this.dudes.forEach((d, i) => {
      const a = s.d[i]; if (!a) return;
      if (!a[0]) { d.alive = false; d.place = this.dudes.length - dead++; for (const p of d.pt) { p.active = false; p.pinned = null; } return; }
      d.yaw = a[2] / 100; d.stun = a[3]; if (a[1] & 1) d.koT = 1.2;
      const b = dt > 0.001 && ps.d[i] && ps.d[i][0] ? ps.d[i] : null;
      d.pt.forEach((p, k) => {
        const x = a[4 + k * 3] / 100, y = a[5 + k * 3] / 100, z = a[6 + k * 3] / 100;
        p.place(x, y, z);
        if (b) p.setVel(cl((x - b[4 + k * 3] / 100) / dt), cl((y - b[5 + k * 3] / 100) / dt), cl((z - b[6 + k * 3] / 100) / dt));
      });
    });
    this.props.forEach((pr, i) => {
      const q = s.p[i];
      if (!q) { pr.alive = false; pr.part.active = false; pr.respawn = 2; return; }
      pr.part.place(q[0] / 100, q[1] / 100, q[2] / 100);
    });
    this.events = [];
  }
  drainEvents() { const e = this.events; this.events = []; return e; }

  // compact state for rendering and network
  snapshot() {
    const q = v => Math.round(v * 100);
    return {
      t: Math.round(this.t * 1000) / 1000, ct: Math.round(this.ct * 1000) / 1000, m: this.mapIdx, ph: this.phase, pt: Math.round(this.phaseT * 10) / 10,
      r: this.round, w: this.wins.slice(), sd: this.sudden ? 1 : 0, rw: this.roundWinner, mw: this.matchWinner,
      ws: this.windState ? [this.windState.state, Math.round(this.windState.dir[0] * 100) / 100, Math.round(this.windState.dir[1] * 100) / 100] : 0,
      d: this.dudes.map(d => {
        const a = [d.alive ? 1 : 0, (d.koT > 0 ? 1 : 0) | (d.inp.grab ? 2 : 0) | (d.lift ? 4 : 0) | (d.tumbleT > 0 ? 8 : 0) | (d.punchT > 0 ? 16 : 0) | (d.heldBy.length ? 32 : 0), Math.round(d.yaw * 100), Math.round(d.stun)];
        if (d.alive) for (const p of d.pt) a.push(q(p.x), q(p.y), q(p.z));
        return a;
      }),
      p: this.props.map(p => p.alive ? [q(p.part.x), q(p.part.y), q(p.part.z)] : 0),
      tl: this.map.tileState(),
    };
  }
}
