// Camouflage model + bot brains (hider bots that paint and pose, seeker bots that sweep and get suspicious).
import * as THREE from './three.module.min.js';
import { swatchSim } from './world.js';
import { PANEL_W, POSES, Blok } from './blok.js';
import { rgbToLab, hexRgb } from './textures.js';

const _p = new THREE.Vector3();
const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const SKILL = {
  chill: { name: 'Chill', cand: 5, sloppy: 0.3, rate: 0.7, fov: 0.75, react: 0.9, thresh: 0.8, range: 14 },
  sharp: { name: 'Sharp', cand: 14, sloppy: 0.1, rate: 1.0, fov: 0.95, react: 0.55, thresh: 0.88, range: 18 },
  hawk: { name: 'Hawk-eyed', cand: 30, sloppy: 0, rate: 1.4, fov: 1.1, react: 0.35, thresh: 0.94, range: 22 },
};

export function skySwatch(hex) { const [r, g, b] = hexRgb(hex); return { key: 'sky', lab: rgbToLab(r, g, b), contrast: 0, name: 'Sky' }; }

// The surface each panel is pressed against (wall, crate, van...). Seen from the side, a panel painted like the thing
// it touches reads as a bump on that surface, not as a robot. Cached while the body holds still.
const CDIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function contacts(world, blok) {
  const r = blok.root, key = (r.position.x * 20 | 0) + ',' + (r.position.y * 20 | 0) + ',' + (r.position.z * 20 | 0) + ',' + (r.rotation.y * 50 | 0) + ',' + blok.pose + ',' + (blok.walkAmt > 0.2 ? 1 : 0) + ',' + (blok.pp[0] * 20 | 0) + ',' + (blok.pp[6] * 10 | 0) + ',' + (blok.pp[2] * 10 | 0);
  if (blok._ck === key && blok._world === world) return blok._cs;
  const out = [];
  for (let i = 0; i < 7; i++) {
    blok.panelPos(i, _p); let best = null;
    for (const [dx, dz] of CDIRS) { const h = world.raycast(_p.x, _p.y, _p.z, dx, 0, dz, 0.6); if (h && (!best || h.t < best.t)) best = h; }
    out.push(best ? world.swAt(best) : null);
  }
  blok._ck = key; blok._cs = out; blok._world = world;
  return out;
}
// How well does this body blend in, seen from (vx,vy,vz)? score 0..1, vis = visible fraction of the body
export function camoView(world, sky, blok, panels, vx, vy, vz) {
  let tot = 0, vis = 0, sum = 0;
  const cs = contacts(world, blok);
  for (let i = 0; i < 7; i++) {
    blok.panelPos(i, _p);
    let dx = _p.x - vx, dy = _p.y - vy, dz = _p.z - vz; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
    tot += PANEL_W[i];
    if (world.raycast(vx, vy, vz, dx, dy, dz, d - 0.3)) continue;
    vis += PANEL_W[i];
    const bg = world.raycast(_p.x, _p.y, _p.z, dx, dy, dz, 45);
    const ps = world.swatches[panels[i]] || world.swatches[0];
    const bs = bg ? world.swAt(bg) : sky;
    let s = swatchSim(ps, bs);
    // parallax: the further the surface is behind the panel, the more a pattern slides out of line (strong for busy patterns)
    const depth = bg ? bg.t : 45;
    s *= 1 - Math.min(1, Math.max(0, (depth - 0.2) / 2.2)) * (0.2 + 0.6 * (bs.contrast || 0));
    if (cs[i]) s = Math.max(s, 0.8 * swatchSim(ps, cs[i]));
    sum += PANEL_W[i] * s;
  }
  return { score: vis > 0 ? sum / vis : 1, vis: tot ? vis / tot : 0 };
}
// camouflage rating: average over 8 viewpoints around the body
export function camoRating(world, sky, blok, panels, x, y, z) {
  let sw = 0, ss = 0;
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2;
    for (const r of [4.5, 3]) {
      const vx = x + Math.cos(a) * r, vz = z + Math.sin(a) * r;
      if (!world.freeAt(vx, y, vz, 0.2, 1.6)) continue;
      const c = camoView(world, sky, blok, panels, vx, y + 1.5, vz);
      if (c.vis > 0.05) { sw += c.vis; ss += c.score * c.vis; }
      break;
    }
  }
  return sw > 0 ? ss / sw : 1;
}

// candidate hiding spots: backs to tall walls, next to low objects, flat on patterned floors
// patrol points for seeker bots: open floor every ~3.5 m (they sweep rooms, they do not know the hiding spots)
export function findWaypoints(world) {
  const out = [], step = 7;
  for (const c of world.freeCells) { const i = c % world.nw, j = (c / world.nw) | 0; if (i % step || j % step) continue; const [x, z] = world.cellPos(c); out.push({ x, z }); }
  return out;
}
export function findSpots(world, R) {
  const spots = [], seen = new Set();
  const cells = world.freeCells;
  for (const c of cells) {
    const ci = c % world.nw, cj = (c / world.nw) | 0; if (ci % 2 || cj % 2) continue;
    const [x, z] = world.cellPos(c);
    const gy = world.groundAt(x, z, 0.3, 0.5);
    for (const [dx, dz] of DIRS4) {
      for (const [hy, kind] of [[1.2, 'tall'], [0.45, 'low']]) {
        const hit = world.raycast(x, gy + hy, z, dx, 0, dz, 1.1);
        if (!hit) continue;
        const b = hit.b, top = b.y1 - gy;
        let pose, back;
        if (kind === 'tall' && top >= 1.55) { pose = R() < 0.75 ? 2 : (R() < 0.5 ? 0 : 4); back = 0.3; }
        else if (kind === 'low' && top >= 0.55 && top <= 1.3) { pose = 1; back = 0.38; }
        else continue;
        const px = x + dx * (hit.t - back), pz = z + dz * (hit.t - back);
        const key = Math.round(px * 2) + ',' + Math.round(pz * 2) + ',' + pose;
        if (seen.has(key)) continue; seen.add(key);
        if (!world.freeAt(px, gy, pz, 0.28, POSES[pose].h)) continue;
        if (world.cellOf(px, pz) < 0 || !world.reach[world.nearestFree(world.cellOf(px, pz))]) continue;
        spots.push({ x: px, y: gy, z: pz, yaw: Math.atan2(-dx, -dz), pose });
        break;
      }
    }
    // patterned floor: lie flat
    // patterned floor next to furniture (not the middle of an open aisle): lie flat along it
    if (R() < 0.18) {
      const fl = world.raycast(x, gy + 0.5, z, 0, -1, 0, 1);
      const sw = fl && world.swAt(fl);
      let nearK = -1; for (let k = 0; k < 4; k++) { const h = world.raycast(x, gy + 0.3, z, DIRS4[k][0], 0, DIRS4[k][1], 1.1); if (h) { nearK = k; break; } }
      if (sw && sw.contrast > 0.22 && nearK >= 0 && world.freeAt(x, gy, z, 0.5, 0.5)) spots.push({ x, y: gy, z, yaw: Math.atan2(DIRS4[nearK][0], DIRS4[nearK][1]) + (R() < 0.5 ? Math.PI / 2 : -Math.PI / 2), pose: 5 });
    }
  }
  return spots;
}

let probe = null;
function getProbe() { if (!probe) probe = new Blok(); return probe; }
// figure out the best paint for each panel at a spot, and how good that would be
export function planSpot(world, sky, spot, sloppy = 0, R = Math.random) {
  const pb = getProbe();
  pb.pose = spot.pose; pb.root.position.set(spot.x, spot.y, spot.z); pb.root.rotation.set(0, spot.yaw, 0); pb.snap(); pb.root.updateMatrixWorld(true);
  const fx = Math.sin(spot.yaw), fz = Math.cos(spot.yaw);
  const views = [];
  const angs = spot.pose === 5 ? [0, 1.57, 3.14, -1.57] : [-1.1, -0.55, 0, 0.55, 1.1];
  for (const a of angs) { const c = Math.cos(a), s = Math.sin(a); views.push([spot.x + (fx * c - fz * s) * 5, spot.y + 1.5, spot.z + (fx * s + fz * c) * 5]); }
  const plan = [];
  for (let i = 0; i < 7; i++) {
    pb.panelPos(i, _p); const tally = new Map(); let near = null;
    for (const [vx, vy, vz] of views) {
      let dx = _p.x - vx, dy = _p.y - vy, dz = _p.z - vz; const d = Math.hypot(dx, dy, dz); dx /= d; dy /= d; dz /= d;
      const bg = world.raycast(_p.x, _p.y, _p.z, dx, dy, dz, 45);
      if (!bg) continue;
      const id = bg.b.f[bg.face]; const w = bg.t < 2.5 ? 1 : 0.25;
      tally.set(id, (tally.get(id) || 0) + w);
      if (bg.t < 2.5 && !near) near = id;
    }
    let best = near || 0, bw = -1; for (const [id, w] of tally) if (w > bw) { bw = w; best = id; }
    if (R() < sloppy) { const keys = [...tally.keys()]; best = keys[Math.floor(R() * keys.length)] || 0; if (R() < 0.3) best = 0; }
    plan.push(best);
  }
  return { plan, score: camoRating(world, sky, pb, plan, spot.x, spot.y, spot.z) };
}

// ------------------------------------------------------------------ movement helper
function steer(G, body, dt, speedMul = 1) {
  const br = body.brain; const path = br.nav;
  if (!path || !path.length) { body.inp.x = 0; body.inp.z = 0; return true; }
  const [tx, tz] = path[0]; const dx = tx - body.p.x, dz = tz - body.p.z, d = Math.hypot(dx, dz);
  if (d < (path.length === 1 ? 0.25 : 0.45)) { path.shift(); if (!path.length) { body.inp.x = 0; body.inp.z = 0; return true; } return false; }
  body.inp.x = dx / d * speedMul; body.inp.z = dz / d * speedMul;
  // stuck?
  br.stuckT = (br.stuckT || 0) + dt;
  const moved = Math.hypot(body.p.x - (br.lx ?? body.p.x), body.p.z - (br.lz ?? body.p.z));
  if (br.stuckT > 0.8) { if (moved < 0.25) { body.inp.jump = true; br.stuck = (br.stuck || 0) + 1; if (br.stuck > 3) { br.nav = null; br.stuck = 0; } } else br.stuck = 0; br.stuckT = 0; br.lx = body.p.x; br.lz = body.p.z; }
  return false;
}
function goTo(G, body, x, z) { const p = G.world.path(body.p.x, body.p.z, x, z); body.brain.nav = p; body.brain.stuckT = 0; body.brain.lx = body.p.x; body.brain.lz = body.p.z; return !!p; }
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// ------------------------------------------------------------------ hider bot
export class HiderBrain {
  constructor(G, body, skill) { this.G = G; this.body = body; this.sk = SKILL[skill] || SKILL.sharp; this.state = 'plan'; this.t = 0.2 + Math.random() * 1.5; this.R = Math.random; this.tauntT = 20 + Math.random() * 30; }
  update(dt) {
    const G = this.G, b = this.body; b.inp.x = 0; b.inp.z = 0; b.inp.jump = false; b.inp.sneak = false;
    if (b.caught) return;
    this.t -= dt;
    if (G.phase === 'hide' || (G.phase === 'seek' && this.state !== 'still')) {
      if (this.state === 'plan') { if (this.t <= 0) this.plan(); return; }
      if (this.state === 'walk') {
        b.pose = 0;
        if (steer(G, b, dt, G.phase === 'seek' ? 0.45 : 1)) { this.state = 'turn'; this.t = 0.3; }
        if (G.phase === 'seek') b.inp.sneak = true;
        if (!this.nav && this.state === 'walk') { this.state = 'plan'; }
        return;
      }
      if (this.state === 'turn') {
        b.yawTarget = this.spot.yaw; b.inp.face = true;
        // final nudge onto the exact spot
        const dx = this.spot.x - b.p.x, dz = this.spot.z - b.p.z, d = Math.hypot(dx, dz);
        if (d > 0.06 && d < 1.2) { b.inp.x = dx / d * Math.min(1, d * 3) * 0.5; b.inp.z = dz / d * Math.min(1, d * 3) * 0.5; }
        if (this.t <= 0 && Math.abs(angDiff(b.yaw, this.spot.yaw)) < 0.05) { this.state = 'paint'; this.pi = 0; this.t = 0.35; }
        return;
      }
      if (this.state === 'paint') {
        b.yawTarget = this.spot.yaw; b.inp.face = true;
        if (this.t > 0) return;
        const order = [1, 0, 5, 6, 3, 4, 2];
        while (this.pi < 7 && b.panels[order[this.pi]] === this.plan_[order[this.pi]]) this.pi++;
        if (this.pi >= 7 || (G.phase === 'hide' && G.phaseLeft() < 1.2)) { this.state = 'pose'; return; }
        const i = order[this.pi++];
        if (!G.paintPanel(b, i, this.plan_[i])) { this.state = 'pose'; return; }
        this.t = 0.75 + Math.random() * 0.3;
        return;
      }
      if (this.state === 'pose') { b.yawTarget = this.spot.yaw; b.inp.face = true; G.setPose(b, this.spot.pose); this.state = 'still'; return; }
    }
    if (this.state === 'still') {
      b.yawTarget = this.spot ? this.spot.yaw : b.yaw; b.inp.face = true;
      if (G.phase === 'seek') {
        this.tauntT -= dt;
        if (this.tauntT <= 0) { this.tauntT = 35 + Math.random() * 40; const near = G.seekersNear(b.p.x, b.p.z, 13); if (!near) G.taunt(b); }
      }
    }
  }
  plan() {
    const G = this.G, b = this.body, sk = this.sk;
    const spots = G.spots; if (!spots.length) { this.state = 'still'; return; }
    const taken = G.takenSpots;
    let best = null, bs = -1e9;
    const maxD = Math.max(6, (G.phase === 'hide' ? G.phaseLeft() - 10 : 8) * 3.2);
    for (let k = 0; k < sk.cand * 3 && k < 200; k++) {
      const s = spots[Math.floor(Math.random() * spots.length)];
      const d = Math.hypot(s.x - b.p.x, s.z - b.p.z); if (d > maxD) continue;
      if (taken.some(t => Math.hypot(t.x - s.x, t.z - s.z) < 2.5)) continue;
      if (Math.hypot(s.x - G.world.B.seekerSpawn[0], s.z - G.world.B.seekerSpawn[1]) < 5) continue;
      const pl = planSpot(G.world, G.sky, s, sk.sloppy);
      let sc = pl.score + Math.random() * 0.12 - d * 0.004;
      // avoid spots in plain view of where the seekers open their eyes
      const ss = G.world.B.seekerSpawn, ex = ss[0], ez = ss[1], ey = 1.45, tx = s.x - ex, ty = s.y + 0.8 - ey, tz = s.z - ez, td = Math.hypot(tx, ty, tz);
      if (td < 16 && !G.world.raycast(ex, ey, ez, tx / td, ty / td, tz / td, td - 0.5)) sc -= 0.12 * (1 - td / 16) + 0.04;
      // spread out: a row of robots along one wall gives everyone away
      for (const t of taken) { const dd = Math.hypot(t.x - s.x, t.z - s.z); if (dd < 7) sc -= 0.1 * (1 - dd / 7); }
      if (sc > bs) { bs = sc; best = { s, pl }; }
      if (k >= sk.cand) break;
    }
    if (!best) { const s = spots[Math.floor(Math.random() * spots.length)]; best = { s, pl: planSpot(G.world, G.sky, s, 0.5) }; }
    this.spot = best.s; this.plan_ = best.pl.plan; taken.push(this.spot);
    if (!goTo(G, b, this.spot.x, this.spot.z)) { this.spot = { x: b.p.x, y: b.p.y, z: b.p.z, yaw: b.yaw, pose: 1 }; this.plan_ = planSpot(G.world, G.sky, this.spot, 0.3).plan; this.state = 'turn'; this.t = 0.2; return; }
    this.state = 'walk';
  }
}

// ------------------------------------------------------------------ seeker bot
export class SeekerBrain {
  constructor(G, body, skill) {
    this.G = G; this.body = body; this.sk = SKILL[skill] || SKILL.sharp; this.state = 'wait'; this.t = 0; this.susp = new Map(); this.visited = new Map();
    this.scanT = 0; this.percT = 0; this.gaze = body.yaw; this.target = null; this.aimT = 0; this.fakeT = 25 + Math.random() * 40;
  }
  update(dt) {
    const G = this.G, b = this.body; b.inp.x = 0; b.inp.z = 0; b.inp.jump = false; b.inp.sneak = false; b.inp.face = false;
    if (G.phase !== 'seek') { this.state = 'wait'; this.path = null; return; }
    if (this.state === 'wait') { this.state = 'pick'; }
    this.t -= dt; this.scanT += dt; this.percT -= dt;
    if (this.percT <= 0) { this.percT = 0.12; this.perceive(0.12); }
    // hunting a suspect
    if (this.target) {
      const h = G.bodies.get(this.target);
      if (!h || h.caught) { this.target = null; this.state = 'pick'; }
      else {
        const dx = h.p.x - b.p.x, dz = h.p.z - b.p.z, d = Math.hypot(dx, dz);
        const want = Math.atan2(dx, dz);
        this.gaze += angDiff(this.gaze, want) * Math.min(1, dt * 6);
        const s = this.susp.get(this.target) || 0;
        if (s >= 1 && d < 13 && G.losTo(b, h)) {
          b.inp.face = true; b.yawTarget = want;
          this.aimT += dt;
          if (this.aimT > this.sk.react && Math.abs(angDiff(b.yaw, want)) < 0.12 && b.spotCd <= 0) { G.botSpot(b, h); this.aimT = 0; this.susp.set(this.target, 0); this.target = null; this.state = 'pick'; }
          return;
        }
        this.aimT = 0;
        if (!this.nav || (this.repathT = (this.repathT || 0) - dt) < 0) { this.repathT = 1.2; goTo(G, b, h.p.x, h.p.z); }
        if (d > 3.5) steer(G, b, dt, 0.8); else { b.inp.face = true; b.yawTarget = want; }
        if (s < 0.25) { this.target = null; this.state = 'pick'; }
        return;
      }
    }
    if (this.state === 'pick') {
      // go somewhere we have not looked lately: hiding-spot-ish places, a noise, or fresh footprints
      const now = G.time;
      let tgt = null;
      const noise = G.noises.filter(n => now - n.t < 6 && Math.hypot(n.x - b.p.x, n.z - b.p.z) < 26).pop();
      if (noise && Math.random() < 0.85) tgt = [noise.x + (Math.random() - 0.5) * 3, noise.z + (Math.random() - 0.5) * 3];
      // fresh footprints nearby: follow the trail to its newest print
      const fp = !tgt && G.footprints.filter(f => now - f.t < 7 && Math.hypot(f.x - b.p.x, f.z - b.p.z) < 12).pop();
      if (fp && Math.random() < 0.7) tgt = [fp.x, fp.z];
      if (!tgt) {
        let bs = -1e9;
        const wps = G.waypoints && G.waypoints.length ? G.waypoints : G.spots;
        for (let k = 0; k < 24; k++) {
          const s = wps[Math.floor(Math.random() * wps.length)] || { x: 0, z: 0 };
          const key = Math.round(s.x / 4) + ',' + Math.round(s.z / 4);
          const age = now - (this.visited.get(key) ?? -999);
          const d = Math.hypot(s.x - b.p.x, s.z - b.p.z);
          const sc = Math.min(age, 90) / 90 - d * 0.02 + Math.random() * 0.3 - (G.claimed.get(key) && G.claimed.get(key) !== b.id ? 0.35 : 0);
          if (sc > bs) { bs = sc; tgt = [s.x, s.z]; this.tkey = key; }
        }
      }
      if (tgt && goTo(G, b, tgt[0], tgt[1])) { this.state = 'walk'; if (this.tkey) G.claimed.set(this.tkey, b.id); }
      else { this.state = 'look'; this.t = 1.5; }
      return;
    }
    if (this.state === 'walk') {
      const done = steer(G, b, dt, 0.85);
      const mv = Math.atan2(b.inp.x, b.inp.z);
      if (b.inp.x || b.inp.z) this.gaze = mv + Math.sin(this.scanT * 1.4) * 0.9;
      // fresh footprints in view pull us along
      if (done || !this.nav) { this.state = 'look'; this.t = 1.6 + Math.random() * 1.4; this.lookBase = this.gaze; if (this.tkey) this.visited.set(this.tkey, G.time); }
      // occasionally the bot thinks a lamp is a person
      this.fakeT -= dt;
      if (this.fakeT <= 0) { this.fakeT = 30 + Math.random() * 50; if (Math.random() < 0.5 && b.spotCd <= 0) G.botSpot(b, null); }
      return;
    }
    if (this.state === 'look') {
      this.gaze = this.lookBase + Math.sin((1.6 - this.t) * 2.2) * 1.6;
      b.inp.face = true; b.yawTarget = this.gaze;
      if (this.t <= 0) this.state = 'pick';
    }
  }
  perceive(dt) {
    const G = this.G, b = this.body, sk = this.sk;
    const ex = b.p.x, ey = b.p.y + 1.45, ez = b.p.z;
    const gaze = this.gaze, half = sk.fov;
    let bestId = null, bestS = 0;
    for (const h of G.bodies.values()) {
      if (h.role !== 'hider' || h.caught || !h.blok.root.visible) continue;
      const dx = h.p.x - ex, dz = h.p.z - ez, d = Math.hypot(dx, dz);
      let s = this.susp.get(h.id) || 0;
      const inView = d < sk.range + 8 && Math.abs(angDiff(gaze, Math.atan2(dx, dz))) < half;
      if (inView) {
        const c = camoView(G.world, G.sky, h.blok, h.panels, ex, ey, ez);
        if (c.vis > 0.05) {
          // only camouflage worse than the bot's eye can resolve counts; distance blurs everything
          let v = Math.max(0, Math.min(1, (sk.thresh - c.score) / 0.55)) * Math.min(1, c.vis * 1.4);
          const f = Math.pow(Math.max(0.04, Math.min(1, 1 - (d - 2) / sk.range)), 1.4);
          if (h.speed > 0.4) v += h.sneak ? 0.3 : 0.9;
          if (h.eyesOn > 0) v += 0.05;
          if (d < 1.4) v = Math.max(v, 0.4);
          s += v * f * dt * 1.6 * sk.rate;
        } else s -= dt * 0.12;
      } else s -= dt * 0.08;
      s = Math.max(0, Math.min(1.4, s));
      this.susp.set(h.id, s);
      if (s > bestS) { bestS = s; bestId = h.id; }
    }
    if (bestId && bestS > 0.5 && this.target !== bestId) { this.target = bestId; this.nav = null; this.state = 'hunt'; }
  }
}
