// Toss Up arenas. Every map is a list of shapes (some animated), spawn points, props and a hazard.
import { Shape, rotY, rotX, rotZ, mul3, I3, TICK } from './physics.js';

const TAU = Math.PI * 2;
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

class Builder {
  constructor() { this.shapes = []; this.kills = []; this.spawns = []; this.props = []; this.tiles = []; }
  add(o) { const s = new Shape(o); this.shapes.push(s); return s; }
  box(x, y, z, w, h, d, kind, o = {}) { return this.add({ ...o, type: 'box', p: [x, y, z], h: [w / 2, h / 2, d / 2], kind }); }
  cyl(x, y, z, r, h, kind, o = {}) { return this.add({ ...o, type: 'cyl', p: [x, y, z], h: [r, h / 2, r], kind }); }
  kill(x, y, z, w, h, d, o = {}) { const s = new Shape({ ...o, type: 'box', p: [x, y, z], h: [w / 2, h / 2, d / 2], kind: o.kind || 'fire', solid: false, kill: true }); this.kills.push(s); this.shapes.push(s); return s; }
  spawn(x, y, z) { this.spawns.push([x, y, z]); }
  prop(x, y, z, kind, r, color, mass) { this.props.push({ p: [x, y, z], kind, r, color, mass }); }
}

export const MAPS = [
  {
    id: 'rooftop', name: 'Rooftop Rumble', hazard: 'Sliding sign and a window-washer bridge',
    blurb: 'Two roofs, one wobbly bridge, zero building permits.',
    sky: ['#2b1d4f', '#ff8a5c'], fog: ['#6b3d63', 30, 90], sun: ['#ffd0a0', 1.6, [-8, 14, 10]], amb: ['#9a8cff', '#3a2030', 1.1],
    cam: { pitch: 0.84, dist: 12 }, killY: -9,
    build(b) {
      b.box(-6, -0.5, 0, 10, 1, 12, 'roof');
      b.box(-8.5, 0.25, -5.9, 5, 0.5, 0.25, 'brick');
      b.box(-10.9, 0.25, -3, 0.25, 0.5, 6, 'brick');
      b.box(-8.4, 0.6, 2.6, 1.6, 1.2, 1.6, 'ac');
      b.box(-3.6, 0.6, -3.2, 1.6, 1.2, 1.6, 'ac');
      b.cyl(-9.5, 1.4, -4, 0.9, 2.8, 'tank');
      b.box(7, 0, 0, 8, 1, 12, 'roof2');
      b.box(10.3, 1.0, -4.5, 1.2, 1, 2.4, 'ac');
      b.box(1, -0.15, 0, 3.7, 0.3, 3, 'gondola', { anim: (t, s) => { s.p[2] = 7 * Math.sin(t * TAU / 11); } });
      b.box(7, 1.0, 0, 7.4, 1.0, 0.4, 'sign', { anim: (t, s) => { s.p[2] = 5.3 * Math.sin(t * TAU / 9 + 1.2); } });
      [[-8, 0, -1], [-4, 0, 1.5], [-6, 0, 4.2], [-2.5, 0, -4.5], [-9.4, 0, 0.8], [5, 0.5, -2.5], [9, 0.5, 2.5], [5.5, 0.5, 4.5]].forEach(p => b.spawn(...p));
      b.prop(-5.5, 1, -0.5, 'ball', 0.36, '#e8742a', 1.5); b.prop(8.5, 1.5, -2, 'ball', 0.36, '#e8742a', 1.5);
    }
  },
  {
    id: 'freight', name: 'Freight Shift', hazard: 'Shipping containers that will not sit still',
    blurb: 'The cargo moves. So do you. Into the harbor, mostly.',
    sky: ['#5aa7d8', '#d9f0ff'], fog: ['#a9d4ee', 35, 110], sun: ['#fff4dc', 1.7, [10, 16, 6]], amb: ['#cfe8ff', '#41506a', 1.0],
    cam: { pitch: 0.87, dist: 12 }, killY: -3.4, water: () => -3.8,
    build(b) {
      b.box(0, -1.3, 0, 6, 2.6, 2.5, 'container', { color: '#c8432f' });
      b.box(0, -1.3, 2.62, 6, 2.6, 2.5, 'container', { color: '#2f6fc8', anim: (t, s) => { s.p[0] = 4.2 * Math.sin(t * TAU / 10); } });
      b.box(0, -1.3, -2.62, 6, 2.6, 2.5, 'container', { color: '#2f9e6b', anim: (t, s) => { s.p[0] = -4.2 * Math.sin(t * TAU / 10 + 0.9); } });
      b.box(7.6, -1.3, 0, 2.5, 2.6, 6, 'container', { color: '#e0a030', anim: (t, s) => { s.p[2] = 3.6 * Math.sin(t * TAU / 12); } });
      b.box(-7.6, -1.3, 0, 2.5, 2.6, 6, 'container', { color: '#8a4fc8', anim: (t, s) => { s.p[2] = -3.6 * Math.sin(t * TAU / 12 + 1.5); s.p[1] = -1.6 + 1.1 * Math.sin(t * TAU / 7); } });
      [[-1.8, 0, 0], [1.8, 0, 0], [-1.5, 0, 2.6], [1.5, 0, 2.6], [7.6, 0, 1.4], [-7.6, -0.2, -3.6], [-3.3, 0, -2.6], [7.6, 0, -1.4]].forEach(p => b.spawn(...p));
      b.prop(-0.5, 1, 0, 'barrel', 0.42, '#3b7dd8', 2.5); b.prop(7.6, 1, 1.5, 'buoy', 0.4, '#ff5a3c', 1.5);
    }
  },
  {
    id: 'lighthouse', name: 'Gale Point', hazard: 'Storm gusts that shove everyone sideways',
    blurb: 'A lighthouse balcony in a storm. Hold the railing. Or a friend. Or nothing.',
    sky: ['#1b2836', '#4a6175'], fog: ['#2c3c4c', 25, 80], sun: ['#cfe0ff', 1.2, [-6, 18, 8]], amb: ['#8fa8c8', '#1a2430', 1.2],
    cam: { pitch: 0.90, dist: 13 }, killY: -9, rain: true,
    wind(t) {
      const cyc = Math.floor(t / 10), ph = t - cyc * 10;
      if (t < 6) return null;
      const a = hash(cyc) * TAU, dir = [Math.cos(a), Math.sin(a)];
      if (ph >= 6 && ph < 7.6) return { state: 1, dir, f: 0 };
      if (ph >= 7.6) return { state: 2, dir, f: 17 };
      return null;
    },
    build(b) {
      b.cyl(0, 1.5, 0, 2.6, 3, 'lamproom', { grab: true });
      const N = 16, ro = 6.7, w = 2 * ro * Math.tan(Math.PI / N) + 0.05;
      const gaps = new Set([2, 7, 11, 14]);
      for (let i = 0; i < N; i++) {
        const a = (i + 0.5) * TAU / N, c = Math.cos(a), s = Math.sin(a);
        b.add({ type: 'box', p: [4.6 * c, -0.2, 4.6 * s], h: [2.1, 0.2, w / 2], m: rotY(-a), kind: 'deck' });
        const pa = i * TAU / N;
        b.add({ type: 'box', p: [6.5 * Math.cos(pa), 0.55, 6.5 * Math.sin(pa)], h: [0.08, 0.55, 0.08], m: rotY(-pa), kind: 'rail' });
        if (!gaps.has(i)) b.add({ type: 'box', p: [6.5 * c, 1.08, 6.5 * s], h: [0.07, 0.07, w / 2], m: rotY(-a), kind: 'rail' });
      }
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.2; b.spawn(4.6 * Math.cos(a), 0, 4.6 * Math.sin(a)); }
      b.prop(4.5, 1, 1.5, 'buoy', 0.4, '#ff5a3c', 1.5); b.prop(-4.5, 1, -1.5, 'buoy', 0.4, '#ffffff', 1.5);
    }
  },
  {
    id: 'pizza', name: 'Pizza Panic', hazard: 'Conveyor belts straight into a very hot oven',
    blurb: 'You are the topping now. Fight the belt or get baked.',
    sky: ['#f7d9b0', '#f3efe6'], fog: ['#efe2cc', 40, 110], sun: ['#fff1d6', 1.5, [-6, 16, 10]], amb: ['#fff3e0', '#6a4a3a', 1.1],
    cam: { pitch: 0.87, dist: 12, x: 0 }, killY: -8,
    build(b) {
      b.box(-1.25, -0.5, 0, 17.5, 1, 11, 'counter');
      b.box(1, -0.02, -3, 14, 0.16, 2.4, 'belt', { belt: [2.3, 0, 0] });
      b.box(1, -0.02, 3, 14, 0.16, 2.4, 'belt', { belt: [2.3, 0, 0] });
      b.box(10.5, -0.5, 0, 6, 1, 11, 'ovenfloor');
      b.box(10.5, 3.4, 0, 6, 1, 11, 'oven');
      b.box(10.5, 1.4, -5.75, 6, 3, 0.5, 'oven'); b.box(10.5, 1.4, 5.75, 6, 3, 0.5, 'oven');
      b.box(13.3, 1.4, 0, 0.5, 3, 11, 'oven');
      b.box(7.8, 2.4, 0, 0.6, 1.0, 11.5, 'oven');
      b.kill(10.7, 1.2, 0, 4.6, 2.4, 11, { kind: 'fire' });
      b.add({ type: 'cyl', p: [-2, 1.5, 0], h: [0.55, 4.9, 0.55], m: rotX(Math.PI / 2), kind: 'pin', anim: (t, s) => { s.p[0] = -2.2 + 5.4 * Math.sin(t * TAU / 9.5 + 0.4); } });
      b.cyl(-7.4, 0.9, -3.7, 0.8, 1.8, 'can');
      b.box(-7.8, 0.5, 3.6, 1.8, 1, 1.4, 'flour');
      b.cyl(-4.6, 0.75, 0.2, 0.36, 1.5, 'shaker');
      [[-8.5, 0, 0], [-5.5, 0, -3], [-5.5, 0, 3], [-2, 0, 0.3], [1.5, 0, -3], [1.5, 0, 3], [-8.8, 0, -1.8], [-3, 0, 4.4]].forEach(p => b.spawn(...p));
      b.prop(-6, 1, 1.4, 'meatball', 0.38, '#7a3b22', 2); b.prop(-1, 1, -1.2, 'meatball', 0.38, '#7a3b22', 2); b.prop(-3, 1, 2.5, 'ball', 0.34, '#f2f0e8', 1.2);
    }
  },
  {
    id: 'pier', name: 'Pier Pressure', hazard: 'The tide keeps rising. Get high or get wet.',
    blurb: 'The ocean is coming. Your friends are also coming. Pick a crate.',
    sky: ['#4e9bd6', '#ffe1b8'], fog: ['#bfd9ea', 35, 100], sun: ['#fff0d0', 1.7, [8, 15, 10]], amb: ['#d8ecff', '#3d5060', 1.0],
    cam: { pitch: 0.87, dist: 12 }, water: t => -2.6 + Math.min(5.6, Math.max(0, t - 9) * 0.05),
    killY: -12,
    build(b) {
      b.box(-7.3, -0.2, 0, 7.4, 0.4, 4.4, 'plank');
      b.box(0, -0.2, 0, 4.6, 0.4, 4.4, 'plank');
      b.box(7.3, -0.2, 0, 7.4, 0.4, 4.4, 'plank');
      b.box(9.2, -0.2, 0, 3.6, 0.4, 12, 'plank');
      b.box(-6, -0.2, 4.6, 2.6, 0.4, 4.8, 'plank');
      b.box(-8.2, 0.6, -1.3, 1.2, 1.2, 1.2, 'crate'); b.box(-8.2, 1.8, -1.3, 1.2, 1.2, 1.2, 'crate'); b.box(-7.0, 0.6, -1.3, 1.2, 1.2, 1.2, 'crate');
      b.box(1.7, 0.6, 1.5, 1.2, 1.2, 1.2, 'crate'); b.box(1.7, 1.8, 0.3, 1.2, 1.2, 1.2, 'crate');
      b.box(0, 2.8, -0.6, 2.4, 0.4, 2.4, 'plank');
      for (const [x, z] of [[-1, -1.6], [1, -1.6], [-1, 0.4], [1, 0.4]]) b.box(x, 1.3, z, 0.2, 2.6, 0.2, 'post');
      b.box(9.6, 0.6, -4.6, 1.2, 1.2, 1.2, 'crate'); b.box(9.6, 1.8, -4.6, 1.2, 1.2, 1.2, 'crate'); b.box(9.6, 3.0, -4.6, 1.2, 1.2, 1.2, 'crate'); b.box(9.6, 0.6, -3.4, 1.2, 1.2, 1.2, 'crate');
      b.box(9.6, 0.6, 4.4, 1.2, 1.2, 1.2, 'crate');
      b.box(-6, 0.6, 6.2, 1.2, 1.2, 1.2, 'crate');
      [[-9.5, 0, 0.6], [-5.5, 0, 0.8], [-1.5, 0, 1.4], [4.5, 0, 0.5], [6.5, 0, -1], [9.2, 0, 2.5], [-6, 0, 4.2], [9.2, 0, -2]].forEach(p => b.spawn(...p));
      b.prop(-4, 1, -1, 'buoy', 0.4, '#ff5a3c', 1.5); b.prop(5, 1, 1, 'duck', 0.38, '#ffd23c', 1.2);
    }
  },
  {
    id: 'gears', name: 'Gear Grinder', hazard: 'Spinning gears and sweeper arms',
    blurb: 'Two giant gears, two sweeper arms, one deeply unsafe workplace.',
    sky: ['#1d1a1f', '#5a3a24'], fog: ['#3a2a20', 30, 85], sun: ['#ffc890', 1.5, [6, 16, 8]], amb: ['#ffcf9a', '#201814', 1.1],
    cam: { pitch: 0.92, dist: 13 }, killY: -10,
    build(b) {
      const gear = (cx, cy, R, w, teeth, sweep) => {
        b.add({ type: 'cyl', p: [cx, cy - 0.5, 0], h: [R, 0.5, R], kind: 'gear', anim: (t, s) => { s.m = rotY(-w * t); } });
        for (let i = 0; i < teeth; i++) {
          const a0 = i * TAU / teeth;
          b.add({ type: 'box', p: [cx + R, cy - 0.5, 0], h: [0.3, 0.45, 0.45], kind: 'tooth', anim: (t, s) => { const a = a0 + w * t; s.p[0] = cx + (R + 0.25) * Math.cos(a); s.p[2] = (R + 0.25) * Math.sin(a); s.m = rotY(-a); } });
        }
        b.cyl(cx, cy + 0.6, 0, 0.7, 1.2, 'axle');
        b.add({ type: 'box', p: [cx, cy + 0.95, 0], h: [(R - 1.1) / 2, 0.18, 0.2], kind: 'sweeper', anim: (t, s) => { const a = sweep * t; const rr = 0.8 + (R - 1.1) / 2; s.p[0] = cx + rr * Math.cos(a); s.p[2] = rr * Math.sin(a); s.m = rotY(-a); } });
      };
      gear(-5.1, 0, 5, 0.3, 16, 0.95);
      gear(5.1, 0.5, 4.2, -0.3 * 5 / 4.2, 13, -1.1);
      [[-5.1, 0, 3], [-5.1, 0, -3], [-8, 0, 0], [-2.4, 0, 1.2], [5.1, 0.5, 2.6], [5.1, 0.5, -2.6], [7.6, 0.5, 0], [2.6, 0.5, -0.8]].forEach(p => b.spawn(...p));
      b.prop(-5.1, 1, 1.6, 'barrel', 0.42, '#d8a03b', 2.5);
    }
  },
  {
    id: 'island', name: 'Crumble Isle', hazard: 'Tiles crack and drop if you stand still',
    blurb: 'A very small island that is falling apart faster than your group chat.',
    sky: ['#79c7ff', '#e8f7ff'], fog: ['#c8e8ff', 30, 100], sun: ['#fff6dd', 1.7, [8, 16, 6]], amb: ['#e0f4ff', '#4a6a50', 1.1],
    cam: { pitch: 0.94, dist: 11 }, killY: -10,
    build(b) {
      const d = 2.15;
      for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) {
        if (Math.abs(q + r) > 2) continue;
        const x = d * (q + r / 2), z = d * r * Math.sqrt(3) / 2;
        const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
        const y = (ring === 2 && (q * 7 + r * 3 + 20) % 4 === 0) ? 0.5 : 0;
        const s = b.cyl(x, y - 0.45, z, 1.24, 0.9, 'tile', { data: { ring } });
        if (ring > 0) { s.data.crumble = true; b.tiles.push(s); }
      }
      b.cyl(0.3, 0.9, -0.2, 0.26, 1.8, 'trunk');
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.5; b.spawn(2.6 * Math.cos(a), 0.6, 2.6 * Math.sin(a)); }
      b.spawn(-3.2, 0.6, 3); b.spawn(3.2, 0.6, -3);
      b.prop(-1.8, 1, 0.6, 'coconut', 0.32, '#6b4a2a', 1.5);
    }
  },
  {
    id: 'skilift', name: 'Lift Off', hazard: 'A skinny bridge, swinging chairs, a long way down',
    blurb: 'Two ski stations, a chairlift, and a valley full of regret.',
    sky: ['#8cc6f0', '#f4fbff'], fog: ['#dceefa', 35, 110], sun: ['#ffffff', 1.6, [-8, 16, 8]], amb: ['#eaf6ff', '#5a6a80', 1.15],
    cam: { pitch: 0.87, dist: 13 }, killY: -10, snow: true, botAvoidMoving: true,
    build(b) {
      for (const sx of [-1, 1]) {
        const cx = sx * 9;
        b.box(cx, -0.3, 0, 8, 0.6, 6, 'snowdeck');
        b.box(cx + sx * 3.3, 0.8, -2.2, 1.2, 1.6, 1.4, 'hut');
      }
      b.box(0, -0.15, 0, 10.6, 0.3, 1.7, 'bridge');
      b.box(0, 0.45, 0.8, 10.6, 0.08, 0.08, 'rope', { solid: true }); b.box(0, 0.45, -0.8, 10.6, 0.08, 0.08, 'rope');
      const L = 34, speed = 2.0;
      for (const dir of [1, -1]) {
        const z = dir * 4.1;
        for (let i = 0; i < 5; i++) {
          const off = i * L / 5;
          const pose = (t, s, part) => {
            let u = ((t * speed + off) % L + L) % L; // 0..L
            const x = dir * (u - L / 2);
            const ax = Math.abs(x);
            const sag = ax < 5 ? -1.4 * (1 - (x / 5) ** 2) : 0;
            const sw = 0.12 * Math.sin(t * 1.7 + i * 1.3 + dir);
            const tip = ax > 14 && x * dir > 0 ? Math.min(1.3, (ax - 14) * 0.9) * dir : 0;
            const m = mul3(rotX(sw), rotZ(-tip));
            const piv = [x, 3.0 + sag, z];
            const lo = part === 0 ? [0, -3.1, 0] : [0, -2.55, dir * 0.78];
            s.m = m;
            s.p[0] = piv[0] + m[0] * lo[0] + m[1] * lo[1] + m[2] * lo[2];
            s.p[1] = piv[1] + m[3] * lo[0] + m[4] * lo[1] + m[5] * lo[2];
            s.p[2] = piv[2] + m[6] * lo[0] + m[7] * lo[1] + m[8] * lo[2];
          };
          b.box(0, 0, z, 1.9, 0.22, 1.7, 'chair', { anim: (t, s) => pose(t, s, 0), data: { chair: true } });
          b.box(0, 0, z, 1.9, 0.9, 0.14, 'chairback', { anim: (t, s) => pose(t, s, 1) });
        }
      }
      [[-11, 0, 0.5], [-7, 0, -2], [-7, 0, 2], [-10, 0, -2.2], [11, 0, -0.5], [7, 0, 2], [7, 0, -2], [10, 0, 2.2]].forEach(p => b.spawn(...p));
      b.prop(-9.5, 1, 0.3, 'snowball', 0.36, '#f4f8ff', 1.2); b.prop(9.5, 1, -0.3, 'snowball', 0.36, '#f4f8ff', 1.2);
    }
  },
  {
    id: 'balloons', name: 'Hot Air Hustle', hazard: 'Bobbing baskets and launch hatches',
    blurb: 'Three balloon baskets, tiny gaps, zero parachutes.',
    sky: ['#ff9bb0', '#ffe7c2'], fog: ['#ffd9c8', 40, 120], sun: ['#fff0dc', 1.6, [8, 16, 10]], amb: ['#ffe8f0', '#6a5070', 1.1],
    cam: { pitch: 0.90, dist: 12 }, killY: -12,
    build(b) {
      const C = this.basketCenters;
      C.forEach(([cx, cz], i) => {
        const bob = t => 0.3 * Math.sin(t * TAU / 7 + i * 2.1);
        const mk = (dx, dy, dz, w, h, d, kind) => b.box(cx + dx, dy, cz + dz, w, h, d, kind, { anim: (t, s) => { s.p[1] = dy + bob(t); } });
        mk(0, -0.15, 0, 3.8, 0.3, 3.8, 'basket');
        mk(0, 0.35, 1.8, 3.8, 0.7, 0.2, 'wicker'); mk(0, 0.35, -1.8, 3.8, 0.7, 0.2, 'wicker');
        for (const sx of [-1, 1]) {
          const inner = (cx === 0) || Math.sign(cx) !== sx;
          if (inner) { mk(sx * 1.8, 0.35, -1.25, 0.2, 0.7, 1.3, 'wicker'); mk(sx * 1.8, 0.35, 1.25, 0.2, 0.7, 1.3, 'wicker'); }
          else mk(sx * 1.8, 0.35, 0, 0.2, 0.7, 3.4, 'wicker');
        }
        b.spawn(cx - 0.8, 0.3, cz - 0.7); b.spawn(cx + 0.8, 0.3, cz + 0.7);
      });
      b.spawn(-4.95, 0.3, 0.9); b.spawn(4.95, 0.3, -0.9);
      b.prop(-4.95, 1.2, -1.0, 'sandbag', 0.34, '#b89a6a', 2); b.prop(4.95, 1.2, 1.0, 'sandbag', 0.34, '#b89a6a', 2);
    },
    hatch(t, i) { // launch hatch state per basket: 0 idle, 1 warn, 2 fire
      const p = ((t + i * 1.7) % 6.5);
      if (t < 4) return 0;
      return p > 5.9 ? 2 : p > 4.6 ? 1 : 0;
    },
    basketCenters: [[-4.95, 0], [0, 0], [4.95, 0]], // gaps wide enough to fall through, so nobody gets wedged
  },
];

export function buildMap(idx) {
  const def = MAPS[idx];
  const b = new Builder();
  def.build(b);
  const inst = {
    def, idx, shapes: b.shapes, kills: b.kills, spawns: b.spawns, props: b.props, tiles: b.tiles,
    killY: def.killY ?? -10,
    water: def.water || null,
    wind: def.wind || null,
    setTime(t, snap) { for (const s of b.shapes) if (s.anim) (snap ? s.snapTime(t) : s.setTime(t)); },
    tileState() { return b.tiles.map(s => s.data.st || 0).join(''); },
    applyTiles(str) { if (!str) return; b.tiles.forEach((s, i) => { const v = +str[i] || 0; s.data.st = v; s.active = v < 2; }); },
  };
  for (const s of b.tiles) {
    s.data.load = 0; s.data.st = 0; s.data.timer = 0;
    s.onTouch = p => { if (p.body && p.body.isDude) s.data.touched = true; };
  }
  return inst;
}

// host-side per tick special hazards
export function updateHazards(map, g) {
  const def = map.def;
  for (const s of map.tiles) {
    const d = s.data;
    if (d.st === 0) {
      if (d.touched) d.load += TICK; else d.load = Math.max(0, d.load - TICK * 0.25);
      if (d.load > 1.5) { d.st = 1; d.timer = 0.9; g.event('crack', null, null, s.p); }
    } else if (d.st === 1) {
      d.timer -= TICK;
      if (d.timer <= 0) { d.st = 2; d.timer = 10; s.active = false; g.event('crumble', null, null, s.p); }
    } else {
      d.timer -= TICK;
      if (d.timer <= 0) {
        // only regrow when nobody stands inside it
        let blocked = false;
        for (const du of g.dudes) if (du.alive && du.pt.some(p => s.contains(p.x, p.y, p.z, 0.3))) blocked = true;
        if (!blocked) { d.st = 0; d.load = 0; s.active = true; } else d.timer = 0.5;
      }
    }
    d.touched = false;
  }
  if (def.hatch) {
    def.basketCenters.forEach(([cx, cz], i) => {
      const st = def.hatch(g.t, i), prev = def.hatch(g.t - TICK, i);
      if (st === 2 && prev !== 2) {
        const y = 0.3 * Math.sin(g.t * TAU / 7 + i * 2.1);
        g.event('hatch', null, null, [cx, y, cz]);
        for (const du of g.dudes) {
          if (!du.alive) continue;
          const P = du.pt[2];
          if (Math.hypot(P.x - cx, P.z - cz) < 1.05 && P.y > y - 0.2 && P.y < y + 2.5) {
            for (const p of du.pt) p.setVel((P.x - cx) * 2 + (Math.random() - 0.5) * 2, 12 + Math.random(), (P.z - cz) * 2 + (Math.random() - 0.5) * 2);
            du.tumbleT = 0.9; du.addStun(g, 18, null);
          }
        }
        for (const pr of g.props) { const q = pr.part; if (Math.hypot(q.x - cx, q.z - cz) < 1.05 && q.y < y + 2) q.setVel(0, 12, 0); }
      }
    });
  }
}
