// Race logic shared by the game and Node tests: car + gates + laps + respawn.
import { DT, CAR, newCar, placeCar, stepCar, crossedGate, nearestSample } from './physics.js';

export class Runner {
  constructor(track, world) {
    this.track = track; this.world = world;
    this.car = newCar(track.spawn);
    this.reset();
  }
  reset() {
    placeCar(this.car, this.track.spawn);
    this.tick = 0;          // race ticks since GO
    this.gate = 0;          // gates passed in total
    this.splits = [];       // ms at each gate
    this.finished = false; this.finishMs = 0;
    this.respawnPose = { p: this.track.spawn.p, f: this.track.spawn.f, u: this.track.spawn.u };
    this.sIdx = nearestSample(this.track, this.car.p, null);
    this.respawns = 0;
  }
  get perLap() { return this.track.gates.length; }
  get totalGates() { return this.perLap * this.track.laps; }
  get lap() { return Math.min(this.track.laps, Math.floor(this.gate / this.perLap) + 1); }
  get ms() { return Math.round(this.tick * DT * 1000); }
  nextGate() { return this.track.gates[this.gate % this.perLap]; }
  respawn() {
    placeCar(this.car, this.respawnPose);
    // like the genre: you come back rolling at the speed you carried through the checkpoint
    const sp = this.respawnPose.speed || 0, f = this.respawnPose.f;
    if (sp > 0) { this.car.v = [f[0] * sp, f[1] * sp, f[2] * sp]; this.car.vf = sp; this.car.speed = sp; }
    this.sIdx = nearestSample(this.track, this.car.p, null);
    this.respawns++;
  }
  // frozen = true before GO (car can't move)
  step(inp, frozen) {
    const ev = {};
    if (this.finished) { inp = { thr: false, brk: true, steer: 0 }; }
    if (frozen) { inp = { thr: false, brk: true, steer: 0 }; }
    const a = this.car.p.slice();
    stepCar(this.car, inp, this.world, ev);
    if (this.finished) { const k = Math.exp(-1.6 * DT); this.car.v = this.car.v.map(x => x * k); }
    if (!frozen && !this.finished) this.tick++;
    if (this.car.fallen) { this.car.fallen = false; this.respawn(); ev.respawn = 1; return ev; }
    if (!frozen && !this.finished && this.track.gates.length) {
      const g = this.nextGate();
      if (crossedGate(a, this.car.p, g)) {
        this.gate++;
        this.splits.push(this.ms);
        ev.gate = { idx: this.gate, kind: g.kind, ms: this.ms };
        const c = this.car, vf = c.v[0] * g.f[0] + c.v[1] * g.f[1] + c.v[2] * g.f[2];
        this.respawnPose = { p: g.p.map((x, i) => x + g.f[i] * 2), f: g.f, u: g.u, speed: Math.min(CAR.maxV, Math.max(0, vf)) };
        if (this.gate >= this.totalGates) { this.finished = true; this.finishMs = this.ms; ev.finish = this.ms; }
        else if (g.kind === 'lap') ev.lap = this.lap;
      }
    }
    this.sIdx = nearestSample(this.track, this.car.p, this.sIdx);
    return ev;
  }
  // distance (m) along the path to the next gate, for ranking
  distToGate() {
    if (this.finished) return 0;
    const g = this.nextGate(); const S = this.track.samples;
    const s = S[this.sIdx].s; let d = g.s - s;
    if (this.track.closed) { const L = this.track.length; d = ((d % L) + L) % L; }
    return Math.max(0, d);
  }
  progress01() {
    const tg = this.totalGates; if (!tg) return 0;
    if (this.finished) return 1;
    const L = this.track.length;
    const lapIdx = Math.floor(this.gate / this.perLap);
    let s = this.track.samples[this.sIdx].s;
    if (this.track.closed) {
      const s0 = this.track.startLine ? this.track.startLine.s : 0;
      s = ((s - s0) % L + L) % L;
      if (this.gate % this.perLap === 0 && s > L * 0.8 && this.gate === 0) s = 0;
    }
    return Math.min(0.999, (lapIdx * L + s) / (L * this.track.laps));
  }
}
