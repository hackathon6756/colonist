// Slipstream track system: modular pieces placed by a "turtle" on a grid.
// Pure math, no three.js, so it also runs in Node for validation.

export const C = 24;        // cell size (m)
export const H = 6;         // height of one level (m)
export const HW = 7;        // road half width (m)
export const WALL_H = 1.15; // barrier height
export const THICK = 0.9;   // slab thickness

const sm = t => t * t * (3 - 2 * t);
const PI = Math.PI;

// ---------- piece catalogue ----------
// path(t) returns local [x(left), y(up), z(forward)], entry at origin heading +z.
// up(t, tan) returns an up hint. exit = {l, f, dl, turn}. cells = [[l, f, lvlMin, lvlMax]]
const flat = () => [0, 1, 0];
const straightPath = t => [0, 0, C * t];
function arc(R, sign) { return t => { const a = t * PI / 2; return [sign * (R - R * Math.cos(a)), 0, R * Math.sin(a)]; }; }
function bankUp(sign, maxB) {
  return (t, tan) => {
    const b = maxB * Math.sin(PI * t);
    // left vector = up x tan
    const lx = tan[2], lz = -tan[0];
    const ll = Math.hypot(lx, lz) || 1;
    return [Math.sin(b) * sign * lx / ll, Math.cos(b), Math.sin(b) * sign * lz / ll];
  };
}
const LOOP_R = 11;
const loopWk = t => 1 + 0.28 * (t < 0.2 ? sm(t / 0.2) : t > 0.8 ? sm((1 - t) / 0.2) : 1);
function loopPath(side) { // side = -1 shifts right, +1 shifts left
  return t => {
    if (t < 0.2) return [0, 0, C * (t / 0.2)];
    if (t > 0.8) return [side * C, 0, C + C * ((t - 0.8) / 0.2)];
    const u = (t - 0.2) / 0.6, a = u * 2 * PI;
    return [side * C * sm(u), LOOP_R * (1 - Math.cos(a)), C + LOOP_R * Math.sin(a)];
  };
}
function loopUp(side) {
  const P = loopPath(side);
  return (t) => {
    if (t < 0.2 || t > 0.8) return [0, 1, 0];
    const u = (t - 0.2) / 0.6, a = u * 2 * PI;
    return [0, Math.cos(a), -Math.sin(a)]; // toward loop center
  };
}

export const PIECES = {
  A: { name: 'Start', path: straightPath, n: 4, exit: { l: 0, f: 1, dl: 0, turn: 0 }, cells: [[0, 0, 0, 0]] },
  S: { name: 'Straight', path: straightPath, n: 4, exit: { l: 0, f: 1, dl: 0, turn: 0 }, cells: [[0, 0, 0, 0]] },
  B: { name: 'Boost pad', path: straightPath, n: 4, exit: { l: 0, f: 1, dl: 0, turn: 0 }, cells: [[0, 0, 0, 0]] },
  C: { name: 'Checkpoint', path: straightPath, n: 4, exit: { l: 0, f: 1, dl: 0, turn: 0 }, cells: [[0, 0, 0, 0]] },
  F: { name: 'Finish', path: straightPath, n: 4, exit: { l: 0, f: 1, dl: 0, turn: 0 }, cells: [[0, 0, 0, 0]] },
  G: { name: 'Gap', path: straightPath, n: 2, gap: true, exit: { l: 0, f: 1, dl: 0, turn: 0 }, cells: [[0, 0, 0, 1]] },
  K: { name: 'Kicker', path: t => [0, t < 0.45 ? 0 : 1.7 * ((t - 0.45) / 0.55) ** 2, C * t], n: 12, exit: { l: 0, f: 1, dl: 0, turn: 0 }, cells: [[0, 0, 0, 1]] },
  U: { name: 'Ramp up', path: t => [0, H * sm(t), C * t], n: 12, exit: { l: 0, f: 1, dl: 1, turn: 0 }, cells: [[0, 0, 0, 1]] },
  D: { name: 'Ramp down', path: t => [0, -H * sm(t), C * t], n: 12, exit: { l: 0, f: 1, dl: -1, turn: 0 }, cells: [[0, 0, -1, 0]] },
  L: { name: 'Sharp left', path: arc(C / 2, 1), n: 12, curb: true, exit: { l: 1, f: 0, dl: 0, turn: 1 }, cells: [[0, 0, 0, 0]] },
  R: { name: 'Sharp right', path: arc(C / 2, -1), n: 12, curb: true, exit: { l: -1, f: 0, dl: 0, turn: -1 }, cells: [[0, 0, 0, 0]] },
  l: { name: 'Wide left', path: arc(C * 1.5, 1), n: 24, exit: { l: 2, f: 1, dl: 0, turn: 1 }, cells: [[0, 0, 0, 0], [0, 1, 0, 0], [1, 1, 0, 0], [1, 0, 0, 0]] },
  r: { name: 'Wide right', path: arc(C * 1.5, -1), n: 24, exit: { l: -2, f: 1, dl: 0, turn: -1 }, cells: [[0, 0, 0, 0], [0, 1, 0, 0], [-1, 1, 0, 0], [-1, 0, 0, 0]] },
  Q: { name: 'Banked left', path: arc(C * 1.5, 1), up: bankUp(1, 0.42), n: 24, bank: true, exit: { l: 2, f: 1, dl: 0, turn: 1 }, cells: [[0, 0, 0, 0], [0, 1, 0, 0], [1, 1, 0, 0], [1, 0, 0, 0]] },
  E: { name: 'Banked right', path: arc(C * 1.5, -1), up: bankUp(-1, 0.42), n: 24, bank: true, exit: { l: -2, f: 1, dl: 0, turn: -1 }, cells: [[0, 0, 0, 0], [0, 1, 0, 0], [-1, 1, 0, 0], [-1, 0, 0, 0]] },
  O: { name: 'Loop (shift right)', path: loopPath(-1), up: loopUp(-1), wk: loopWk, n: 80, loop: true, noWalls: true, exit: { l: -1, f: 2, dl: 0, turn: 0 }, cells: [[0, 0, 0, 3], [0, 1, 0, 3], [-1, 0, 0, 3], [-1, 1, 0, 3]] },
  P: { name: 'Loop (shift left)', path: loopPath(1), up: loopUp(1), wk: loopWk, n: 80, loop: true, noWalls: true, exit: { l: 1, f: 2, dl: 0, turn: 0 }, cells: [[0, 0, 0, 3], [0, 1, 0, 3], [1, 0, 0, 3], [1, 1, 0, 3]] },
};
export const PIECE_ORDER = ['S', 'B', 'C', 'L', 'R', 'l', 'r', 'Q', 'E', 'U', 'D', 'K', 'G', 'O', 'P', 'F'];
// advisory speeds for the autopilot (m/s)
const ADVISE = { L: 27, R: 27, l: 41, r: 41, Q: 46, E: 46, O: 99, P: 99 };

// ---------- themes ----------
export const THEMES = [
  { name: 'Daybreak', skyTop: '#2a6fdb', skyMid: '#7fc4ff', skyBot: '#ffe2b8', fog: '#bfe0ff', sun: '#fff3d6', road: '#323648', accent: '#ff3d8b', accent2: '#2de2e6', wall: '#f3f1ff', cloud: '#ffffff' },
  { name: 'Sunset', skyTop: '#3b1d6e', skyMid: '#e0567a', skyBot: '#ffb36b', fog: '#f0a08a', sun: '#ffd27a', road: '#2c2840', accent: '#ffd23f', accent2: '#ff4fd8', wall: '#fff0e6', cloud: '#ffd7c4' },
  { name: 'Neon Night', skyTop: '#05051a', skyMid: '#1b1150', skyBot: '#5a1f7a', fog: '#2a1650', sun: '#b8a8ff', road: '#1d1c2e', accent: '#39ff9c', accent2: '#ff2bd6', wall: '#c9c4ff', cloud: '#5b4a9a' },
  { name: 'Mint', skyTop: '#0e8f8a', skyMid: '#7fe3cf', skyBot: '#f6ffe0', fog: '#c8f3e6', sun: '#ffffff', road: '#2f3a44', accent: '#ff7a3d', accent2: '#3d7aff', wall: '#ffffff', cloud: '#f2fffb' },
  { name: 'Aurora', skyTop: '#071c33', skyMid: '#1d6b6b', skyBot: '#9be8a8', fog: '#3f8a83', sun: '#e8fff0', road: '#22283a', accent: '#a3ff3d', accent2: '#7a5cff', wall: '#e6fff4', cloud: '#a7d8d0' },
];

// ---------- codes ----------
// code: SL1.<theme>.<laps>.<name b64url>.<pieces>
// pieces: letters, optional '_' (no walls), optional count digits (repeat)
export function b64e(s) { return (typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export function b64d(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return typeof atob === 'function' ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, 'base64').toString('utf8'); }

export function parsePieces(str) {
  const out = []; let i = 0;
  str = str.replace(/\s+/g, '');
  while (i < str.length) {
    const ch = str[i++];
    if (!PIECES[ch]) throw new Error('Unknown piece "' + ch + '"');
    let nw = false;
    if (str[i] === '_') { nw = true; i++; }
    let num = '';
    while (i < str.length && /[0-9]/.test(str[i])) num += str[i++];
    const n = num ? Math.min(40, parseInt(num, 10)) : 1;
    for (let k = 0; k < n; k++) out.push({ t: ch, nw });
  }
  return out;
}
export function piecesToString(list) {
  let s = '', i = 0;
  while (i < list.length) {
    const p = list[i]; let n = 1;
    while (i + n < list.length && list[i + n].t === p.t && !!list[i + n].nw === !!p.nw) n++;
    s += p.t + (p.nw ? '_' : '') + (n > 1 ? n : '');
    i += n;
  }
  return s;
}
export function encodeTrack(t) {
  return ['SL1', t.theme | 0, t.laps | 0, b64e(t.name || 'Untitled'), piecesToString(t.pieces)].join('.');
}
export function decodeTrack(code) {
  code = (code || '').trim();
  const parts = code.split('.');
  if (parts.length !== 5 || parts[0] !== 'SL1') throw new Error('That is not a Slipstream track code');
  let name = 'Custom track';
  try { name = b64d(parts[3]).slice(0, 40) || name; } catch (e) { }
  const pieces = parsePieces(parts[4]);
  if (pieces.length > 400) throw new Error('Track is too long');
  return { name, theme: Math.max(0, Math.min(THEMES.length - 1, parseInt(parts[1], 10) || 0)), laps: Math.max(1, Math.min(9, parseInt(parts[2], 10) || 1)), pieces, code };
}

// ---------- vector helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const Z3 = [0, 0, 0];
const DIRS = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]];

function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------- layout (turtle walk) ----------
export function layout(pieces) {
  let cx = 0, cz = 0, lvl = 0, d = 0;
  const placed = [], occ = new Map(), errors = [];
  pieces.forEach((pc, idx) => {
    const def = PIECES[pc.t];
    const fwd = DIRS[d], left = DIRS[(d + 1) % 4];
    const entry = [cx * C - fwd[0] * C / 2, lvl * H, cz * C - fwd[2] * C / 2];
    placed.push({ ...pc, def, cx, cz, lvl, d, fwd, left, entry, idx });
    for (const [l, f, a, b] of def.cells) {
      const gx = cx + fwd[0] * f + left[0] * l, gz = cz + fwd[2] * f + left[2] * l;
      for (let y = lvl + a; y <= lvl + b; y++) {
        const k = gx + ',' + gz + ',' + y;
        if (occ.has(k) && occ.get(k) !== idx && !(idx === pieces.length - 1 && occ.get(k) === 0 && false)) errors.push({ idx, other: occ.get(k) });
        else occ.set(k, idx);
      }
    }
    const e = def.exit;
    cx += fwd[0] * e.f + left[0] * e.l; cz += fwd[2] * e.f + left[2] * e.l;
    lvl += e.dl; d = (d + e.turn + 4) % 4;
  });
  const closed = pieces.length > 2 && cx === 0 && cz === 0 && lvl === 0 && d === 0;
  return { placed, errors, closed, end: { cx, cz, lvl, d }, occ };
}

export function validate(pieces) {
  const msgs = [];
  if (!pieces.length || pieces[0].t !== 'A') msgs.push('Track must begin with a Start piece');
  const lay = layout(pieces);
  const fIdx = pieces.findIndex(p => p.t === 'F');
  if (fIdx >= 0 && fIdx !== pieces.length - 1) msgs.push('Finish must be the last piece');
  if (fIdx < 0 && !lay.closed) msgs.push('Add a Finish, or loop the road back into the Start for a circuit');
  if (lay.closed && fIdx >= 0) msgs.push('A circuit cannot also have a Finish piece');
  if (lay.errors.length) msgs.push('Pieces ' + [...new Set(lay.errors.map(e => e.idx + 1))].slice(0, 4).join(', ') + ' overlap other road');
  if (pieces.length && pieces[pieces.length - 1].t === 'G') msgs.push('Track cannot end on a gap');
  return { ok: msgs.length === 0, msgs, closed: lay.closed && fIdx < 0, lay };
}

// ---------- build ----------
export function buildTrack(track, opts = {}) {
  const pieces = track.pieces;
  const val = validate(pieces);
  const lay = val.lay;
  const theme = THEMES[track.theme || 0];
  const col = {
    road: hexRgb(theme.road), road2: mix(hexRgb(theme.road), [1, 1, 1], 0.06), under: mix(hexRgb(theme.road), [0, 0, 0], 0.45),
    acc: hexRgb(theme.accent), acc2: hexRgb(theme.accent2), wall: hexRgb(theme.wall), white: [0.96, 0.96, 0.98], black: [0.07, 0.07, 0.1],
    boost: [0.1, 0.95, 1], kick: [1, 0.55, 0.1], cp: [1, 0.86, 0.15], start: [0.25, 1, 0.45], fin: [1, 0.25, 0.6],
  };
  const lit = { p: [], c: [] }, glow = { p: [], c: [] };
  const tris = []; // x0,y0,z0, x1.., x2.., n0(3), n1(3), n2(3)
  const walls = []; // ax,ay,az,bx,by,bz,nx,nz,h
  const gates = [], boosts = [], samples = [];
  let minY = 0, maxY = 0, sAcc = 0;
  let spawn = null, startLine = null, finishLine = null;

  function tri(buf, a, b, c, color, nh) {
    let n = cross(sub(b, a), sub(c, a));
    if (nh && dot(n, nh) < 0) { const t = b; b = c; c = t; }
    buf.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k++) buf.c.push(color[0], color[1], color[2]);
  }
  function quad(buf, a, b, c, d, color, nh) { tri(buf, a, b, c, color, nh); tri(buf, a, c, d, color, nh); }
  function box(buf, center, ax, ay, az, sx, sy, sz, color) {
    const P = (i, j, k) => add(add(add(center, mul(ax, i * sx)), mul(ay, j * sy)), mul(az, k * sz));
    const faces = [[ax, 1], [ax, -1], [ay, 1], [ay, -1], [az, 1], [az, -1]];
    for (const [axis, s] of faces) {
      let pts;
      if (axis === ax) pts = [P(s, -1, -1), P(s, 1, -1), P(s, 1, 1), P(s, -1, 1)];
      else if (axis === ay) pts = [P(-1, s, -1), P(1, s, -1), P(1, s, 1), P(-1, s, 1)];
      else pts = [P(-1, -1, s), P(1, -1, s), P(1, 1, s), P(-1, 1, s)];
      quad(buf, pts[0], pts[1], pts[2], pts[3], color, mul(axis, s));
    }
  }

  let gateIdx = 0;
  // sprint tracks get two cosmetic run-off pieces after the finish so you can brake
  const isSprint = pieces.length && pieces[pieces.length - 1].t === 'F';
  const geoLay = isSprint ? layout([...pieces, { t: 'S', runoff: true }, { t: 'S', runoff: true }]) : lay;
  geoLay.placed.forEach((pl, pi) => {
    const def = pl.def, fwd = pl.fwd, left = pl.left, up0 = [0, 1, 0];
    const toW = v => [pl.entry[0] + left[0] * v[0] + fwd[0] * v[2], pl.entry[1] + v[1], pl.entry[2] + left[2] * v[0] + fwd[2] * v[2]];
    const dirW = v => [left[0] * v[0] + fwd[0] * v[2], v[1], left[2] * v[0] + fwd[2] * v[2]];
    const n = def.n;
    // samples of this piece
    const S = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, e = 1e-3;
      const p = def.path(t);
      const pa = def.path(Math.max(0, t - e)), pb = def.path(Math.min(1, t + e));
      const tanL = norm(sub(pb, pa));
      const upL = def.up ? def.up(t, tanL) : up0;
      const P = toW(p), T = norm(dirW(tanL)), U = norm(dirW(upL));
      const Rt = norm(cross(T, U)); const N = norm(cross(Rt, T));
      S.push({ P, T, R: Rt, N, t, wk: def.wk ? def.wk(t) : 1 });
      minY = Math.min(minY, P[1]); maxY = Math.max(maxY, P[1]);
    }
    // centerline samples & arc length
    if (!pl.runoff) for (let i = 0; i <= n; i++) {
      if (i === 0 && pi > 0) continue;
      if (i > 0) sAcc += Math.hypot(...sub(S[i].P, S[i - 1].P));
      samples.push({ p: S[i].P, f: S[i].T, u: S[i].N, s: sAcc, piece: pi, adv: ADVISE[pl.t] || 99, gap: !!def.gap });
    }
    if (def.gap) return;
    const walled = !pl.nw && !def.noWalls;
    const at = (i, w, h) => add(add(S[i].P, mul(S[i].R, w * S[i].wk)), mul(S[i].N, h));
    const roadC = pi % 2 ? col.road : col.road2;
    const stripeW = 0.7;
    for (let i = 0; i < n; i++) {
      const j = i + 1, nh = S[i].N;
      const wl = walled || (def.loop && !pl.nw && (S[j].t <= 0.2001 || S[i].t >= 0.7999));
      // road top in strips
      const curbOn = def.curb || def.bank;
      const sc = curbOn ? ((i % 2) ? col.white : col.acc) : col.acc2;
      const strips = [[-HW, -HW + stripeW, sc], [-HW + stripeW, HW - stripeW, roadC], [HW - stripeW, HW, sc]];
      for (const [w0, w1, c] of strips) quad(lit, at(i, w0, 0), at(i, w1, 0), at(j, w1, 0), at(j, w0, 0), c, nh);
      // lane dashes on long straights
      if (!def.curb && !def.loop && (i % 2 === 0) && def.n <= 4) quad(lit, at(i, -0.15, 0.01), at(i, 0.15, 0.01), at(j, 0.15, 0.01), at(j, -0.15, 0.01), [0.85, 0.85, 0.9], nh);
      // collision tris (slightly wider than paint)
      const cw = HW + 0.25;
      const a = at(i, -cw, 0), b = at(i, cw, 0), c2 = at(j, cw, 0), d2 = at(j, -cw, 0);
      const inG = k => def.loop && S[k].t > 0.199 && S[k].t < 0.801;
      // along-road direction of the ribbon at lateral offset w (so off-centre cars follow their own lane)
      const edgeT = (k, w) => norm(sub(at(Math.min(n, k + 1), w, 0), at(Math.max(0, k - 1), w, 0)));
      const pushT = (x, y, z, nx, ny, nz, tx, ty, tz) => { tris.push(...x, ...y, ...z, ...nx, ...ny, ...nz, ...tx, ...ty, ...tz); };
      // orient so that normal matches N
      const fn = cross(sub(b, a), sub(c2, a));
      const ga = inG(i) ? edgeT(i, -cw) : Z3, gb = inG(i) ? edgeT(i, cw) : Z3, gc = inG(j) ? edgeT(j, cw) : Z3, gd = inG(j) ? edgeT(j, -cw) : Z3;
      if (dot(fn, nh) >= 0) { pushT(a, b, c2, S[i].N, S[i].N, S[j].N, ga, gb, gc); pushT(a, c2, d2, S[i].N, S[j].N, S[j].N, ga, gc, gd); }
      else { pushT(a, c2, b, S[i].N, S[j].N, S[i].N, ga, gc, gb); pushT(a, d2, c2, S[i].N, S[j].N, S[j].N, ga, gd, gc); }
      // underside & skirts
      const ow = wl ? HW + 0.55 : HW;
      for (const s of [-1, 1]) {
        quad(lit, at(i, s * ow, 0), at(j, s * ow, 0), at(j, s * ow, -THICK), at(i, s * ow, -THICK), col.under, mul(S[i].R, s));
      }
      quad(lit, at(i, -ow, -THICK), at(i, ow, -THICK), at(j, ow, -THICK), at(j, -ow, -THICK), col.under, mul(nh, -1));
      if (wl) {
        for (const s of [-1, 1]) {
          const wi = s * HW, wo = s * (HW + 0.55);
          const wc = ((i >> 1) % 2) ? col.wall : mix(col.wall, col.black, 0.14);
          quad(lit, at(i, wi, 0), at(j, wi, 0), at(j, wi, WALL_H), at(i, wi, WALL_H), wc, mul(S[i].R, -s));
          quad(lit, at(i, wo, 0), at(j, wo, 0), at(j, wo, WALL_H), at(i, wo, WALL_H), mul(wc, 0.8), mul(S[i].R, s));
          quad(lit, at(i, wi, WALL_H), at(j, wi, WALL_H), at(j, wo, WALL_H), at(i, wo, WALL_H), col.wall, nh);
          quad(glow, at(i, wi + s * 0.1, WALL_H + 0.02), at(j, wi + s * 0.1, WALL_H + 0.02), at(j, wi + s * 0.32, WALL_H + 0.02), at(i, wi + s * 0.32, WALL_H + 0.02), col.acc2, nh);
          const A2 = at(i, wi, 0), B2 = at(j, wi, 0);
          // inward 2D normal
          let nx = -S[i].R[0] * s, nz = -S[i].R[2] * s; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
          walls.push([A2[0], A2[1], A2[2], B2[0], B2[1], B2[2], nx, nz, WALL_H + 0.4]);
        }
      }
    }
    const mid = Math.floor(n / 2);
    const frameAt = t => {
      const p = def.path(t), pb = def.path(Math.min(1, t + 1e-3)), pa = def.path(Math.max(0, t - 1e-3));
      const T = norm(dirW(norm(sub(pb, pa)))); const P = toW(p); const R = norm(cross(T, up0));
      return { P, T, R, U: up0 };
    };
    function gateMesh(fr, color, kind) {
      const { P, T, R } = fr, U = up0, hgt = 6.5, ww = HW + 1.1;
      for (const s of [-1, 1]) box(lit, add(add(P, mul(R, s * ww)), mul(U, hgt / 2)), R, U, T, 0.45, hgt / 2, 0.45, mix(color, [0.15, 0.15, 0.2], 0.55));
      box(lit, add(P, mul(U, hgt)), R, U, T, ww + 0.45, 0.45, 0.45, mix(color, [0.15, 0.15, 0.2], 0.55));
      // neon bars
      for (const s of [-1, 1]) quad(glow, add(add(P, mul(R, s * (ww - 0.46))), mul(U, 0.2)), add(add(P, mul(R, s * (ww - 0.46))), mul(U, hgt - 0.46)), add(add(add(P, mul(R, s * (ww - 0.46))), mul(U, hgt - 0.46)), mul(T, 0.3)), add(add(add(P, mul(R, s * (ww - 0.46))), mul(U, 0.2)), mul(T, 0.3)), color, mul(R, -s));
      quad(glow, add(add(P, mul(R, -ww)), mul(U, hgt - 0.46)), add(add(P, mul(R, ww)), mul(U, hgt - 0.46)), add(add(add(P, mul(R, ww)), mul(U, hgt - 0.46)), mul(T, 0.3)), add(add(add(P, mul(R, -ww)), mul(U, hgt - 0.46)), mul(T, 0.3)), color, mul(U, -1));
      if (kind !== 'cp') {
        // checkered line
        for (let row = 0; row < 2; row++) for (let k = -7; k < 7; k++) {
          const c = ((k + row) & 1) ? col.white : col.black;
          const o = mul(T, row * 1 - 1), a0 = add(add(P, mul(R, k)), add(o, mul(U, 0.03)));
          quad(lit, a0, add(a0, R), add(add(a0, R), T), add(a0, T), c, U);
        }
      }
    }
    if (pl.t === 'A') {
      const fr = frameAt(2 / C);
      startLine = { ...fr, s: samples[0] ? 2 : 0 };
      gateMesh(fr, col.start, 'start');
      const sp = frameAt(8 / C);
      spawn = { p: sp.P, f: sp.T, u: up0 };
    }
    if (pl.t === 'C' || pl.t === 'F') {
      const fr = frameAt(0.5);
      const g = { p: fr.P, f: fr.T, r: fr.R, u: up0, kind: pl.t === 'F' ? 'finish' : 'cp', piece: pi, s: 0 };
      gates.push(g);
      gateMesh(fr, pl.t === 'F' ? col.fin : col.cp, g.kind);
    }
    if (pl.t === 'B') {
      const fr = frameAt(0.5);
      boosts.push({ p: fr.P, f: fr.T, r: fr.R, u: up0, hl: C * 0.32, hw: 5.5 });
      // pad
      const a0 = add(add(fr.P, mul(fr.T, -C * 0.32)), mul(up0, 0.02));
      quad(lit, add(a0, mul(fr.R, -5.5)), add(a0, mul(fr.R, 5.5)), add(add(a0, mul(fr.R, 5.5)), mul(fr.T, C * 0.64)), add(add(a0, mul(fr.R, -5.5)), mul(fr.T, C * 0.64)), mix(col.boost, col.black, 0.55), up0);
      for (let k = 0; k < 4; k++) {
        const z0 = -C * 0.28 + k * 3.8, base = add(add(fr.P, mul(fr.T, z0)), mul(up0, 0.05));
        for (const s of [-1, 1]) {
          const o1 = add(base, mul(fr.R, s * 4)), o2 = add(base, mul(fr.T, 2.4));
          quad(glow, o1, o2, add(o2, mul(fr.T, 1.1)), add(o1, mul(fr.T, 1.1)), col.boost, up0);
        }
      }
    }
    if (pl.t === 'K') {
      for (let k = 0; k < 3; k++) {
        const i = Math.round(n * (0.55 + k * 0.14));
        const base = add(S[i].P, mul(S[i].N, 0.05));
        for (const s of [-1, 1]) {
          const o1 = add(base, mul(S[i].R, s * 3.5)), o2 = add(base, mul(S[i].T, 2));
          quad(glow, o1, o2, add(o2, mul(S[i].T, 0.9)), add(o1, mul(S[i].T, 0.9)), col.kick, S[i].N);
        }
      }
      // lip stripe
      quad(glow, at(n - 1, -HW, 0.03), at(n - 1, HW, 0.03), at(n, HW, 0.03), at(n, -HW, 0.03), col.kick, S[n].N);
    }
    if (def.loop) {
      // neon edge lines along loop
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) quad(glow, at(i, s * (HW - 0.1), 0.03), at(i + 1, s * (HW - 0.1), 0.03), at(i + 1, s * (HW - 0.6), 0.03), at(i, s * (HW - 0.6), 0.03), col.acc, S[i].N);
    }
  });
  // assign gate s values by nearest sample on matching piece
  const nearestS = (p, piece) => {
    let best = 1e9, s = 0;
    for (const sm2 of samples) { if (piece != null && sm2.piece !== piece) continue; const d = Math.hypot(...sub(sm2.p, p)); if (d < best) { best = d; s = sm2.s; } }
    return s;
  };
  for (const g of gates) g.s = nearestS(g.p, g.piece);
  if (startLine) startLine.s = nearestS(startLine.P, 0);
  const closed = val.closed;
  const total = sAcc;
  // gate sequence per lap: cps then finish line
  const cps = gates.filter(g => g.kind === 'cp');
  // a circuit with no checkpoints would let you reverse over the line and "finish" a lap in two seconds:
  // give it an invisible halfway checkpoint so a lap always means a lap
  if (closed && !cps.length && samples.length > 4) {
    let bi = -1, bd = 1e18;
    samples.forEach((sm2, i) => {
      if (sm2.gap || Math.abs(sm2.f[1]) > 0.5 || sm2.u[1] < 0.8) return;
      const d = Math.abs(sm2.s - total / 2); if (d < bd) { bd = d; bi = i; }
    });
    if (bi >= 0) {
      const sm2 = samples[bi], f = norm([sm2.f[0], 0, sm2.f[2]]);
      cps.push({ p: sm2.p.slice(), f, r: norm(cross(f, [0, 1, 0])), u: [0, 1, 0], kind: 'cp', hidden: true, piece: sm2.piece, s: sm2.s });
    }
  }
  let seq;
  if (closed) {
    const lapGate = { p: startLine.P, f: startLine.T, r: startLine.R, u: [0, 1, 0], kind: 'lap', s: total + startLine.s, piece: 0 };
    seq = [...cps, lapGate];
  } else {
    seq = [...cps, ...gates.filter(g => g.kind === 'finish')];
  }
  return {
    name: track.name, theme, themeIndex: track.theme || 0, closed, laps: closed ? Math.max(1, track.laps || 1) : 1,
    valid: val.ok, msgs: val.msgs, lay,
    lit, glow, tris: new Float32Array(tris), walls, gates: seq, boosts, samples, length: total, spawn: spawn || { p: [0, 0, 4], f: [0, 0, 1], u: [0, 1, 0] },
    startLine, minY, maxY, pieceCount: pieces.length,
  };
}

// ---------- built-in tracks ----------
export const BUILTIN = [
  { id: 'cloud9', name: 'Cloud Nine', diff: 'Easy', theme: 0, laps: 3, blurb: 'Big sweepers and a little hop. Training wheels, but fast ones.', p: 'ASBS2lSUCDSlS2CS2lS2BS2l', medals: [47500, 53200, 61800] },
  { id: 'paper', name: 'Paper Plane', diff: 'Easy', theme: 3, laps: 1, blurb: 'Your first jump. Try to land it like you meant it.', p: 'AS2BS2lS2CSUS2DS2rSKG2S2CS2QS3BS2rS2CS2lS3F', medals: [27100, 30400, 35200] },
  { id: 'sunset', name: 'Sunset Strip', diff: 'Medium', theme: 1, laps: 1, blurb: 'Golden hour, two gaps and a hairpin with opinions.', p: 'AS2BS2rSCSKG2S3LS2US3DSCS2ES2BS2RS2CSQS3USKG2S2DS2rS3F', medals: [33600, 37600, 43700] },
  { id: 'mint', name: 'Mint Condition', diff: 'Medium', theme: 3, laps: 3, blurb: 'Chicanes and banked bowls. Smooth hands win.', p: 'AS2RLSCSQSCSQS2RLSBS2QS3Q', medals: [55000, 61600, 71500] },
  { id: 'knot', name: 'Neon Knot', diff: 'Hard', theme: 2, laps: 2, blurb: 'Figure eight, two loops, one bridge over your own tire marks.', p: 'ASBOCSrSrSRUSCSDSlS2BOSlSlS2', medals: [45600, 51100, 59300] },
  { id: 'aurora', name: 'Aurora Gauntlet', diff: 'Expert', theme: 4, laps: 1, blurb: 'Wall-free ledges, four jumps and a loop. Bring snacks.', p: 'ASBSKG2S2CS_2L_S_R_S_2BOS2CSUS2KGS2DSrS2ESCS_L_R_S_4KG2S3lSCS_3RSBSUSKG2S2DS2F', medals: [40800, 45700, 53000] },
];
