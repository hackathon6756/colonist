/* Borderline simulation engine. The host (or solo browser) runs this; everyone else mirrors state. */
(function () {
'use strict';
const WD = window.BL_WORLD;
const PROV = WD.P, CTRY = WD.C, NP = PROV.length, NC = CTRY.length;

// ---------- static helpers ----------
PROV.forEach((p, i) => { p.i = i; p.adj = p.nb.map(q => [q, 0]).concat(p.sea.map(q => [q, 1])); });
CTRY.forEach((c, i) => { c.i = i; c.provs = []; });
PROV.forEach(p => CTRY[p.c].provs.push(p.i));
function hop(a, b) { const A = PROV[a], B = PROV[b]; let dx = Math.abs(A.x - B.x); if (dx > 180) dx = 360 - dx; return Math.max(1.2, Math.hypot(dx, A.y - B.y)); }
const isSea = (a, b) => PROV[a].sea.includes(b);

const UT = {
  inf: { n: 'Infantry', atk: 4, def: 6, spd: 0.9, cost: 30, mp: 8, up: 0.12, days: 20, e: '🪖' },
  art: { n: 'Artillery', atk: 7, def: 3, spd: 0.7, cost: 45, mp: 6, up: 0.2, days: 30, e: '💥' },
  tank: { n: 'Tanks', atk: 9, def: 5, spd: 1.6, cost: 80, mp: 7, up: 0.35, days: 40, e: '🛡' },
};
const UTK = ['inf', 'art', 'tank'];
const BLD = {
  f: { n: 'Factory', cost: 100, days: 45, e: '🏭', d: '+30% money here' },
  b: { n: 'Barracks', cost: 70, days: 30, e: '⛺', d: '+40% manpower here' },
  k: { n: 'Fort', cost: 60, days: 30, e: '🧱', d: '+15% defense per level' },
};
const BMAX = 3, FMAX = 8;
const TECH = [
  { id: 'inf1', n: 'Better Boots', d: 'Infantry +20% attack and defense', c: 40, r: null, col: 0, row: 0 },
  { id: 'inf2', n: 'Trench Life', d: 'Infantry +25% defense', c: 90, r: 'inf1', col: 0, row: 1 },
  { id: 'med1', n: 'Field Medics', d: 'Divisions heal twice as fast', c: 70, r: 'inf1', col: 0, row: 2 },
  { id: 'art1', n: 'Bigger Guns', d: 'Artillery +25% attack, shrugs off forts', c: 50, r: null, col: 1, row: 0 },
  { id: 'fort1', n: 'Concrete Enjoyers', d: 'Forts 50% stronger and build twice as fast', c: 60, r: 'art1', col: 1, row: 1 },
  { id: 'arm1', n: 'Thicker Armor', d: 'Tanks +25% attack and defense', c: 60, r: null, col: 2, row: 0 },
  { id: 'arm2', n: 'Zoom Doctrine', d: 'Tanks +30% speed and +15% attack', c: 120, r: 'arm1', col: 2, row: 1 },
  { id: 'log1', n: 'Trucks, Finally', d: 'All divisions move 20% faster', c: 80, r: 'arm1', col: 2, row: 2 },
  { id: 'ind1', n: 'Assembly Lines', d: '+15% money', c: 50, r: null, col: 3, row: 0 },
  { id: 'ind2', n: 'Electric Boogaloo', d: '+20% money, factories 25% cheaper', c: 120, r: 'ind1', col: 3, row: 1 },
  { id: 'sci1', n: 'Nerd Grants', d: '+40% research', c: 45, r: 'ind1', col: 3, row: 2 },
  { id: 'man1', n: 'Propaganda Posters', d: '+25% manpower and +10 war support', c: 50, r: null, col: 4, row: 0 },
  { id: 'man2', n: 'Total Mobilization', d: '+30% manpower, recruits train 30% faster', c: 110, r: 'man1', col: 4, row: 1 },
];
const TI = {}; TECH.forEach((t, i) => TI[t.id] = i);
const TERR = {
  plains: { n: 'Plains', a: 1, tank: 1.1 }, forest: { n: 'Forest', a: 0.85, tank: 0.75 }, jungle: { n: 'Jungle', a: 0.72, tank: 0.6 },
  desert: { n: 'Desert', a: 0.95, tank: 1.1 }, mountain: { n: 'Mountains', a: 0.6, tank: 0.45 }, tundra: { n: 'Tundra', a: 0.8, tank: 0.8 },
};
const DIFF = [{ n: 'Chill', inc: 0.8, ratio: 2.1, grace: 240, army: 0.85 }, { n: 'Normal', inc: 1, ratio: 1.55, grace: 90, army: 1 }, { n: 'Sweaty', inc: 1.25, ratio: 1.25, grace: 30, army: 1.2 }];
const FAC_NAMES = ['The Group Chat', 'Axis of Snacks', 'Allies of Convenience', 'The Cool Table', 'Pact of Steel Wool', 'League of Extra Borders', 'The Big Brain Bloc', 'Treaty Gang', 'Coalition of the Willing-ish', 'The Sunday Brunch Accord', 'Union of Mild Concern', 'The Last Braincell Alliance'];
const WAR_WORDS = ['Kerfuffle', 'Spat', 'Beef', 'Squabble', 'Situation', 'Incident', 'Group Project', 'Disagreement', 'Showdown', 'Misunderstanding'];
const FAC_COLS = ['#ffcc33', '#4fd1c5', '#f56565', '#9f7aea', '#68d391', '#f6ad55', '#63b3ed', '#ed64a6', '#a0aec0', '#fbd38d', '#81e6d9', '#fc8181'];

const r1 = n => Math.round(n * 10) / 10;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const short = n => n === 'United States of America' ? 'USA' : n === 'United Kingdom' ? 'UK' : n === 'Dem. Rep. Congo' ? 'DR Congo' : n === 'Central African Rep.' ? 'CAR' : n === 'United Arab Emirates' ? 'UAE' : n === 'Bosnia and Herz.' ? 'Bosnia' : n;
const cname = i => short(CTRY[i].n);

// ---------- state ----------
let S = null;
let REL = null; // cached relations
const has = (c, id) => ((S.C[c].tk >> TI[id]) & 1) === 1;

function newGame(set, humans) {
  S = { v: 1, day: 0, spd: 1, pa: 0, set: Object.assign({ win: 'score', pct: 35, years: 2, diff: 1 }, set || {}), nid: 1, over: null, C: [], P: [], D: [], T: [], W: [], F: [], PR: [], B: [], ev: [] };
  for (let i = 0; i < NC; i++) {
    const c = CTRY[i];
    S.C.push({ m: 120 + c.tm * 50, mp: 15 + c.tp * 8, rp: 0, tk: 0, cap: c.cap, al: 1, mor: 100, fac: -1, ovl: -1, jt: -1, jd: 0, cl: {}, tru: {}, hum: null, nm: '', k: 0, l: 0, ag: Math.min(1, Math.random() * 0.7 + (c.tm >= 4 ? 0.35 : 0.1)), inc: 0, mpi: 0, rpi: 0 });
  }
  for (let i = 0; i < NP; i++) S.P.push({ o: PROV[i].c, c: PROV[i].c, f: 0, b: 0, k: 0, q: '', qd: 0 });
  for (let i = 0; i < NC; i++) {
    const c = CTRY[i], ps = c.provs; const cap = c.cap;
    if (c.tm >= 3) S.P[cap].f = c.tm >= 4 ? 2 : 1;
    if (c.tp >= 3) S.P[cap].b = 1;
    if (c.tm >= 4 && ps.length > 2) S.P[ps[1]].f = 1;
    let n = Math.min(30, Math.round((c.tm + c.tp) / 2 * Math.sqrt(ps.length) * 1.1) + 1);
    const border = ps.filter(p => PROV[p].adj.some(([q]) => PROV[q].c !== i));
    const spots = [cap, ...border.filter(p => p !== cap), ...ps.filter(p => p !== cap && !border.includes(p))];
    for (let k = 0; k < n; k++) {
      const r = k / n; const t = c.tm >= 4 ? (r < 0.15 ? 'tank' : r < 0.35 ? 'art' : 'inf') : (r < 0.15 ? 'art' : 'inf');
      const p = k < Math.ceil(n * 0.35) ? cap : spots[k % spots.length];
      S.D.push({ id: S.nid++, o: i, t, p, s: 100, pr: 0, path: [], eng: -1 });
    }
  }
  (humans || []).forEach(h => { if (h.c >= 0) { S.C[h.c].hum = h.pid; S.C[h.c].nm = h.name; S.C[h.c].m += 60; } });
  rel();
  return S;
}
function setState(s) { S = s; rel(); }

// ---------- relations ----------
function rel() {
  const war = new Set(); const side = new Map();
  for (const w of S.W) for (const a of w.a) for (const d of w.d) { war.add(a * 1000 + d); war.add(d * 1000 + a); }
  REL = { war };
}
const atWar = (a, b) => REL.war.has(a * 1000 + b);
function sameSide(a, b) { for (const w of S.W) { if ((w.a.includes(a) && w.a.includes(b)) || (w.d.includes(a) && w.d.includes(b))) return true; } return false; }
function allied(a, b) {
  if (a === b) return true; const A = S.C[a], B = S.C[b];
  if (A.fac >= 0 && A.fac === B.fac) return true;
  if (A.ovl === b || B.ovl === a || (A.ovl >= 0 && A.ovl === B.ovl)) return true;
  const ta = A.ovl >= 0 ? A.ovl : a, tb = B.ovl >= 0 ? B.ovl : b; // a puppet counts as part of its overlord's club
  if (ta !== a || tb !== b) { const fa = S.C[ta].fac; if (fa >= 0 && fa === S.C[tb].fac) return true; }
  return sameSide(a, b);
}
const canEnter = (o, p) => { const c = S.P[p].c; return c === o || allied(o, c) || atWar(o, c); };
const friendly = (o, p) => { const c = S.P[p].c; return c === o || allied(o, c); };
function enemiesOf(c) { const s = new Set(); for (const w of S.W) { if (w.a.includes(c)) w.d.forEach(x => s.add(x)); if (w.d.includes(c)) w.a.forEach(x => s.add(x)); } return [...s]; }
function inWar(c) { return S.W.some(w => w.a.includes(c) || w.d.includes(c)); }
function factionOf(c) { const f = S.C[c].fac; return f >= 0 ? S.F.find(x => x.id === f) : null; }

// ---------- stats ----------
function owned(c) { const r = []; for (let i = 0; i < NP; i++) if (S.P[i].o === c) r.push(i); return r; }
function controlled(c) { const r = []; for (let i = 0; i < NP; i++) if (S.P[i].c === c) r.push(i); return r; }
function divsOf(c) { return S.D.filter(d => d.o === c); }
function power(c) { let p = 0; for (const d of S.D) if (d.o === c) p += (UT[d.t].atk + UT[d.t].def) * d.s / 100; return p + 1; }
function sidePower(c) { // what you'd fight if you attacked c
  let p = power(c); const seen = new Set([c]);
  const f = factionOf(c); if (f) for (const m of f.m) if (!seen.has(m)) { seen.add(m); p += power(m) * 0.6; }
  const o = S.C[c].ovl; if (o >= 0 && !seen.has(o)) { seen.add(o); p += power(o) * 0.7; }
  return p;
}
function atkMul(d) { const c = d.o; let m = 1; if (d.t === 'inf' && has(c, 'inf1')) m *= 1.2; if (d.t === 'art' && has(c, 'art1')) m *= 1.25; if (d.t === 'tank') { if (has(c, 'arm1')) m *= 1.25; if (has(c, 'arm2')) m *= 1.15; } return m; }
function defMul(d) { const c = d.o; let m = 1; if (d.t === 'inf') { if (has(c, 'inf1')) m *= 1.2; if (has(c, 'inf2')) m *= 1.25; } if (d.t === 'tank' && has(c, 'arm1')) m *= 1.25; return m; }
function speed(d) { let s = UT[d.t].spd; if (d.t === 'tank' && has(d.o, 'arm2')) s *= 1.3; if (has(d.o, 'log1')) s *= 1.2; return s; }
const morMul = c => 0.55 + 0.45 * Math.max(0, S.C[c].mor) / 100;
function moneyMul(c) { let m = 1; if (has(c, 'ind1')) m *= 1.15; if (has(c, 'ind2')) m *= 1.2; if (!S.C[c].hum) m *= DIFF[S.set.diff].inc; return m; }
function mpMul(c) { let m = 1; if (has(c, 'man1')) m *= 1.25; if (has(c, 'man2')) m *= 1.3; if (!S.C[c].hum) m *= DIFF[S.set.diff].inc; return m; }
function bcost(c, b) { let k = BLD[b].cost; if (b === 'f' && has(c, 'ind2')) k *= 0.75; return Math.round(k); }
function bdays(c, b) { let d = BLD[b].days; if (b === 'k' && has(c, 'fort1')) d /= 2; return Math.round(d); }
function tdays(c, t) { let d = UT[t].days; if (has(c, 'man2')) d *= 0.7; return Math.round(d); }
function justDays(c, t) { return Math.min(160, Math.round(20 + 5 * owned(t).length + power(t) * 0.6)); }
// score: conquered land is worth way more than land you started with
function score(c) { const C = S.C[c]; let f = 0, n = 0; for (let i = 0; i < NP; i++) if (S.P[i].o === c) { n += PROV[i].c === c ? 6 : 15; f += S.P[i].f; } let t = 0; for (let k = 0; k < TECH.length; k++) if ((C.tk >> k) & 1) t++; return n + f * 5 + t * 15 + divsOf(c).length * 2 + Math.round(C.k); }
function ws(c, e) { // war score of c's side vs e's side, -1..1
  const A = new Set([c]), B = new Set([e]);
  for (const w of S.W) { if (w.a.includes(c) && w.d.includes(e)) { w.a.forEach(x => A.add(x)); w.d.forEach(x => B.add(x)); } else if (w.d.includes(c) && w.a.includes(e)) { w.d.forEach(x => A.add(x)); w.a.forEach(x => B.add(x)); } }
  let gain = 0, loss = 0, bt = 0, at = 0;
  for (let i = 0; i < NP; i++) { const p = S.P[i]; if (B.has(p.o)) { bt++; if (A.has(p.c)) gain++; } if (A.has(p.o)) { at++; if (B.has(p.c)) loss++; } }
  return Math.max(-1, Math.min(1, gain / Math.max(1, bt) - loss / Math.max(1, at)));
}
function warBetween(a, b) { return S.W.find(w => (w.a.includes(a) && w.d.includes(b)) || (w.d.includes(a) && w.a.includes(b))); }

// ---------- events ----------
function ev(k, o) { o.k = k; S.ev.push(o); if (S.ev.length > 200) S.ev.splice(0, S.ev.length - 200); }
function news(t, cs, big, v) { const o = { t, c: cs || [], big: big ? 1 : 0 }; if (v) o.v = v; ev('news', o); } // v: who this is bad news for

// ---------- pathfinding ----------
function heapPush(h, it) { h.push(it); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
function heapPop(h) { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; }
function findPath(o, from, to) {
  if (from === to) return [];
  if (!canEnter(o, to)) return null;
  const dist = new Float64Array(NP).fill(Infinity), prev = new Int32Array(NP).fill(-1);
  dist[from] = 0; const h = [[0, from]];
  while (h.length) {
    const [d, u] = heapPop(h); if (d > dist[u]) continue; if (u === to) break;
    for (const [v, sea] of PROV[u].adj) { if (!canEnter(o, v)) continue; const nd = d + hop(u, v) * (sea ? 1.7 : 1) * (atWar(o, S.P[v].c) ? 1.5 : 1); if (nd < dist[v]) { dist[v] = nd; prev[v] = u; heapPush(h, [nd, v]); } }
  }
  if (prev[to] < 0) return null;
  const path = []; for (let v = to; v !== from; v = prev[v]) path.unshift(v); return path;
}
// multi-source field toward targets; returns next-hop array
function field(o, targets) {
  const dist = new Float64Array(NP).fill(Infinity), nxt = new Int32Array(NP).fill(-1); const h = [];
  for (const t of targets) { dist[t] = 0; nxt[t] = t; heapPush(h, [0, t]); }
  while (h.length) {
    const [d, u] = heapPop(h); if (d > dist[u]) continue;
    if (!targets.includes(u) && !friendly(o, u)) continue; // expand only over friendly ground
    for (const [v, sea] of PROV[u].adj) { if (!friendly(o, v)) continue; const nd = d + hop(u, v) * (sea ? 1.7 : 1); if (nd < dist[v]) { dist[v] = nd; nxt[v] = u; heapPush(h, [nd, v]); } }
  }
  return { dist, nxt };
}
function followField(F, from) { const path = []; let u = from, g = 0; while (F.nxt[u] !== u && F.nxt[u] >= 0 && g++ < 200) { u = F.nxt[u]; path.push(u); } return F.nxt[u] === u ? path : null; }

// ---------- daily tick ----------
function tick() {
  if (!S || S.over) return;
  S.day++;
  const day = S.day;
  // economy
  const inc = new Float64Array(NC), mpi = new Float64Array(NC);
  for (let i = 0; i < NP; i++) {
    const p = S.P[i], pv = PROV[i]; const c = p.c; if (!S.C[c].al) continue;
    const occ = p.o !== c ? 0.5 : 1;
    inc[c] += pv.mny * (1 + 0.3 * p.f) * occ; mpi[c] += pv.mpw * (1 + 0.4 * p.b) * occ;
  }
  const up = new Float64Array(NC), cnt = new Float64Array(NC); for (const d of S.D) { up[d.o] += UT[d.t].up; cnt[d.o]++; }
  for (let c = 0; c < NC; c++) up[c] *= 1 + cnt[c] / 25; // big armies get pricey
  for (let c = 0; c < NC; c++) {
    const C = S.C[c]; if (!C.al) continue;
    let m = inc[c] * moneyMul(c) * (inWar(c) ? 1 : 1.05);
    C.inc = m - up[c]; C.gross = m; C.mpi = mpi[c] * mpMul(c);
    let rp = 0.3 + 0.07 * CTRY[c].tm * Math.sqrt(CTRY[c].provs.length); for (const i of CTRY[c].provs) if (S.P[i].c === c) rp += 0.06 * S.P[i].f;
    if (has(c, 'sci1')) rp *= 1.4; C.rpi = rp;
    C.m += C.inc; C.mp += C.mpi; C.rp += rp;
    if (C.ovl >= 0 && S.C[C.ovl].al) { const tax = Math.max(0, m * 0.25); C.m -= tax; S.C[C.ovl].m += tax; }
    const capOk = S.P[CTRY[c].cap].c === c || allied(c, S.P[CTRY[c].cap].c);
    C.mor = Math.min(has(c, 'man1') ? 110 : 100, C.mor + (inWar(c) ? (capOk ? 0.15 : 0) : 0.6));
    if (C.jt >= 0) { C.jd--; if (!S.C[C.jt].al || (allied(c, C.jt) && C.ovl !== C.jt) || atWar(c, C.jt)) { C.jt = -1; } else if (C.jd <= 0) { C.cl[C.jt] = day + 365; ev('claim', { c, t: C.jt }); news(`${cname(c)} finished justifying war on ${cname(C.jt)}. Uh oh.`, [c, C.jt], 0, [C.jt]); C.jt = -1; } }
  }
  // construction
  for (let i = 0; i < NP; i++) { const p = S.P[i]; if (p.q) { if (p.c !== p.o) { p.q = ''; continue; } if (--p.qd <= 0) { p[p.q] = Math.min(BMAX, p[p.q] + 1); ev('built', { c: p.o, p: i, b: p.q }); p.q = ''; } } }
  // training
  for (let k = S.T.length - 1; k >= 0; k--) {
    const t = S.T[k]; if (!S.C[t.o].al) { S.T.splice(k, 1); continue; }
    if (--t.d <= 0) {
      S.T.splice(k, 1); let p = t.p; if (S.P[p].c !== t.o) p = S.C[t.o].cap; if (S.P[p].c !== t.o) { const cs = controlled(t.o); if (!cs.length) continue; p = cs[0]; }
      S.D.push({ id: S.nid++, o: t.o, t: t.t, p, s: 100, pr: 0, path: [], eng: -1 }); ev('trained', { c: t.o, p, t: t.t });
    }
  }
  // attrition when broke
  for (const d of S.D) if (S.C[d.o].m < 0) d.s = Math.max(5, d.s - 0.5);
  // movement + battles
  const at = new Map(); for (const d of S.D) { if (!at.has(d.p)) at.set(d.p, []); at.get(d.p).push(d); }
  const hostileAt = (p, o) => (at.get(p) || []).some(e => atWar(e.o, o));
  const engaged = new Map();
  for (const d of S.D) {
    d.eng = -1;
    if (!d.path.length) { d.pr = 0; continue; }
    const nx = d.path[0];
    if (!canEnter(d.o, nx)) { d.path = []; d.pr = 0; ev('blocked', { c: d.o, id: d.id }); continue; }
    if (atWar(d.o, S.P[nx].c) || hostileAt(nx, d.o)) {
      if (hostileAt(nx, d.o)) { d.eng = nx; if (!engaged.has(nx)) engaged.set(nx, []); engaged.get(nx).push(d); continue; }
    }
    const len = hop(d.p, nx) * (isSea(d.p, nx) ? 1.7 : 1);
    d.pr += speed(d) / len;
    if (d.pr >= 1) {
      const from = d.p; d.p = nx; d.pr = 0; d.path.shift();
      const ai = at.get(from); if (ai) ai.splice(ai.indexOf(d), 1); if (!at.has(nx)) at.set(nx, []); at.get(nx).push(d);
      const pc = S.P[nx].c; if (pc !== d.o && atWar(d.o, pc)) capture(nx, d.o);
      if (!canEnter(d.o, nx)) { // freed land went back to a neutral owner: step back out
        d.p = from; d.path = []; const ni = at.get(nx); if (ni) ni.splice(ni.indexOf(d), 1); at.get(from) ? at.get(from).push(d) : at.set(from, [d]);
      }
    }
  }
  S.B = [];
  const inBattle = new Set();
  const dead = new Set();
  for (const [T, atk] of engaged) {
    const defs = (at.get(T) || []).filter(e => atk.some(a => atWar(a.o, e.o)));
    if (!defs.length) continue;
    const tr = TERR[PROV[T].t], fortLvl = S.P[T].k;
    let ap = 0, dp = 0;
    for (const a of atk) {
      let m = UT[a.t].atk * atkMul(a) * a.s / 100 * morMul(a.o) * (a.t === 'tank' ? tr.tank : tr.a);
      const fk = 0.13 * fortLvl * (has(S.P[T].c, 'fort1') ? 1.5 : 1) * (a.t === 'art' ? (has(a.o, 'art1') ? 0.3 : 0.5) : 1);
      m *= Math.max(0.3, 1 - fk); if (isSea(a.p, T)) m *= 0.6; if (PROV[T].cap && S.C[S.P[T].c] && S.C[S.P[T].c].cap === T) m *= 0.85;
      ap += m * rnd(0.85, 1.15); inBattle.add(a);
    }
    for (const e of defs) { dp += UT[e.t].def * defMul(e) * e.s / 100 * morMul(e.o) * rnd(0.85, 1.15); inBattle.add(e); }
    const K = 2.6;
    const dDmg = ap * K / defs.length, aDmg = dp * K / atk.length;
    for (const e of defs) { e.s -= dDmg * (e.t === 'tank' ? 0.85 : 1); }
    for (const a of atk) { a.s -= aDmg * (a.t === 'tank' ? 0.85 : 1); }
    S.B.push([T, atk[0].o, defs[0].o, atk.length, defs.length, Math.round(ap * 10) / 10, Math.round(dp * 10) / 10]);
    for (const e of defs) {
      if (e.s <= 0) { dead.add(e); S.C[e.o].l++; atk.forEach(a => S.C[a.o].k += 1 / atk.length); S.C[e.o].mor -= 1.5; ev('kill', { p: T, c: e.o, by: atk[0].o }); }
      else if (e.s < 22) {
        const opts = PROV[T].adj.map(x => x[0]).filter(q => friendly(e.o, q) && !hostileAt(q, e.o));
        if (opts.length) { const q = opts.sort((x, y) => (at.get(y) || []).length - (at.get(x) || []).length)[0]; const ai = at.get(T); ai.splice(ai.indexOf(e), 1); if (!at.has(q)) at.set(q, []); at.get(q).push(e); e.p = q; e.path = []; e.pr = 0; e.eng = -1; ev('retreat', { p: T, q, c: e.o }); }
        else if (e.s <= 3) { dead.add(e); S.C[e.o].l++; ev('kill', { p: T, c: e.o, by: atk[0].o }); }
      }
    }
    for (const a of atk) { if (a.s <= 0) { dead.add(a); S.C[a.o].l++; defs.forEach(e => S.C[e.o].k += 1 / defs.length); ev('kill', { p: a.p, c: a.o, by: defs[0].o }); } else if (a.s < 15) { a.path = []; a.pr = 0; a.eng = -1; ev('disengage', { c: a.o, id: a.id }); } }
  }
  if (dead.size) S.D = S.D.filter(d => !dead.has(d));
  // heal
  for (const d of S.D) { if (inBattle.has(d) || d.s >= 100) continue; if (friendly(d.o, d.p) && S.C[d.o].mp > 0) { const h = Math.min(100 - d.s, has(d.o, 'med1') ? 4 : 2); d.s += h; S.C[d.o].mp -= h * 0.02; } }
  // proposals expire
  for (let k = S.PR.length - 1; k >= 0; k--) { const pr = S.PR[k]; if (pr.e <= day) { S.PR.splice(k, 1); if (pr.k === 'dict') dictate(pr.f, pr.x.t, 'keep'); } }
  // AI
  const diff = DIFF[S.set.diff];
  for (let c = 0; c < NC; c++) {
    const C = S.C[c]; if (!C.al) continue;
    const ai = !C.hum || (AI_ABSENT && AI_ABSENT(C.hum));
    if (!ai) continue;
    if ((day + c) % 4 === 0) aiMil(c);
    if ((day + c) % 10 === 0) aiEco(c);
    if (!C.hum && (day + c) % 20 === 0) aiDip(c, diff);
  }
  // tidy up: no occupations between countries at peace, no troops parked where they may not stand
  normalize();
  // win check
  if (day % 5 === 0) checkWin();
}
let AI_ABSENT = null;

function capture(T, o) {
  const p = S.P[T]; const prev = p.c; const own = p.o;
  let nc = (own === o || (allied(o, own) && !atWar(o, own))) ? own : o;
  if (nc === o && own !== o && S.C[own].al && !atWar(o, own) && S.C[own].pend === undefined) nc = own; // liberated for a neutral owner
  if (nc === prev) return;
  p.c = nc; if (p.q) p.q = ''; if (p.k > 0) p.k--;
  ev('cap', { p: T, c: nc, o: prev, by: o });
  if (own !== nc && S.C[own].al) S.C[own].mor -= Math.min(8, 30 / owned(own).length + 1);
  if (S.C[prev].cap === T && prev === own) {
    S.C[prev].mor -= 35;
    news(`${cname(prev)}'s capital ${PROV[T].n} has fallen to ${cname(o)}!`, [prev, o], 1, [prev]); ev('capfall', { c: prev, p: T, by: o });
    const opts = CTRY[prev].provs.filter(i => S.P[i].c === prev && S.P[i].o === prev).concat(controlled(prev));
    if (opts.length) { opts.sort((a, b) => PROV[b].mny - PROV[a].mny); S.C[prev].cap = opts[0]; }
  }
  if (own === nc && CTRY[own].cap === T && S.C[own].cap !== T) { S.C[own].cap = T; news(`${cname(own)} liberated ${PROV[T].n}! The capital is back home.`, [own], 1); }
  checkCapit(own); if (prev !== own) checkCapit(prev);
}
function checkCapit(x) {
  const C = S.C[x]; if (!C.al || !inWar(x)) return;
  const own = owned(x); if (!own.length) return;
  let held = 0; for (const i of own) if (friendly(x, i)) held++;
  const capLost = !friendly(x, CTRY[x].cap) && S.P[CTRY[x].cap].o === x;
  const r = held / own.length;
  if (held === 0 || r <= 0.35 || (capLost && r <= 0.62) || C.mor <= -20) capitulate(x);
}
function capitulate(x) {
  const en = enemiesOf(x); if (!en.length) return;
  const cnt = new Map(); for (const i of owned(x)) { const c = S.P[i].c; if (en.includes(c)) cnt.set(c, (cnt.get(c) || 0) + 1); }
  let lead = en[0], best = -1; for (const e of en) { const v = (cnt.get(e) || 0) * 10 + power(e) / 100; if (v > best) { best = v; lead = e; } }
  news(`${cname(x)} has capitulated! ${cname(lead)} gets to write the terms.`, [x, lead], 1, [x]); ev('capit', { c: x, by: lead });
  // leave wars
  for (const w of S.W) { w.a = w.a.filter(c => c !== x); w.d = w.d.filter(c => c !== x); }
  S.D = S.D.filter(d => d.o !== x); S.T = S.T.filter(t => t.o !== x);
  S.C[x].pend = lead; S.C[x].mor = 40;
  endEmptyWars(); rel();
  if (S.C[lead].hum) S.PR.push({ id: S.nid++, k: 'dict', f: lead, t: lead, x: { t: x }, e: S.day + 40 });
  else { const n = owned(x).length; dictate(lead, x, S.C[x].hum ? 'puppet' : n <= 4 ? 'annex' : n <= 10 && Math.random() < 0.6 ? 'puppet' : 'keep'); } // humans get puppeted, not deleted, so they keep playing
}
function dictate(w, x, kind) {
  if (!S.C[x].al) return;
  delete S.C[x].pend;
  applyPeace(w, x, kind);
  if (S.C[x].al && !owned(x).length) kill(x, w); // nothing left to rule
  normalize();
}
function applyPeace(w, x, kind, quiet) {
  if (!S.C[w].al || !S.C[x].al) return;
  for (let i = 0; i < NP; i++) {
    const p = S.P[i];
    if (kind === 'annex' && p.o === x) { p.o = w; if (p.c === x || !atWar(w, p.c)) p.c = w; }
    else if (kind === 'keep' && p.o === x && (p.c === w || S.C[p.c].ovl === w)) p.o = p.c;
    else if (p.o === x && p.c === w) p.c = x;
    if (p.o === w && p.c === x) p.c = w;
  }
  S.C[w].tru[x] = S.day + 200; S.C[x].tru[w] = S.day + 200;
  const label = { annex: 'annexed', puppet: 'puppeted', keep: 'took a big bite out of', white: 'signed a white peace with' }[kind];
  if (!quiet) { news(`${cname(w)} ${label} ${cname(x)}.`, [w, x], kind !== 'white', kind !== 'white' ? [x] : null); ev('peace', { a: w, b: x, kind }); }
  if (kind === 'annex') kill(x, w);
  if (kind === 'puppet') { const ov = S.C[w].ovl >= 0 ? S.C[w].ovl : w; const X = S.C[x]; X.ovl = ov; leaveFaction(x, true); X.mor = 60; S.C.forEach(c => { if (c.ovl === x) c.ovl = ov; }); } // no puppet chains
}
function kill(x, by) {
  const X = S.C[x]; X.al = 0; leaveFaction(x, true);
  for (const w of S.W) { w.a = w.a.filter(c => c !== x); w.d = w.d.filter(c => c !== x); }
  S.D = S.D.filter(d => d.o !== x); S.T = S.T.filter(t => t.o !== x); S.PR = S.PR.filter(p => p.f !== x && p.t !== x);
  S.C.forEach(c => { if (c.ovl === x) c.ovl = -1; if (c.jt === x) c.jt = -1; });
  for (let i = 0; i < NP; i++) { if (S.P[i].o === x) S.P[i].o = by; if (S.P[i].c === x) S.P[i].c = by; }
  ev('dead', { c: x, by });
  endEmptyWars();
}
function endEmptyWars() {
  for (let k = S.W.length - 1; k >= 0; k--) { const w = S.W[k]; if (!w.a.length || !w.d.length) { S.W.splice(k, 1); news(`${w.n} is over. Everyone pretends it went great.`, [...w.a, ...w.d]); ev('warend', { id: w.id }); } }
  rel();
}
function normalize() {
  rel();
  for (let i = 0; i < NP; i++) { const p = S.P[i]; if (p.c !== p.o && !atWar(p.c, p.o) && S.C[p.o].pend === undefined) { if (!S.C[p.o].al) p.o = p.c; else p.c = p.o; } }
  // troops standing where they no longer belong go home
  for (const d of S.D) {
    if (canEnter(d.o, d.p)) { if (d.path.length && !canEnter(d.o, d.path[0])) { d.path = []; d.pr = 0; } continue; }
    const cs = controlled(d.o); if (!cs.length) continue;
    let best = cs[0], bd = 1e9; for (const q of cs) { const dd = hop(d.p, q); if (dd < bd) { bd = dd; best = q; } }
    d.p = best; d.path = []; d.pr = 0; d.eng = -1;
  }
}

// ---------- peace & war ----------
function declare(a, b) {
  const w = { id: S.nid++, n: `The ${cname(a)}-${cname(b)} ${pick(WAR_WORDS)}`, a: [a], d: [b], s: S.day };
  S.W.push(w);
  delete S.C[a].cl[b];
  const addDef = x => { if (x >= 0 && S.C[x].al && !w.d.includes(x) && !w.a.includes(x)) { w.d.push(x); } };
  const f = factionOf(b); if (f) f.m.forEach(addDef);
  addDef(S.C[b].ovl); S.C.forEach((c, i) => { if (c.ovl === b) addDef(i); });
  S.C.forEach((c, i) => { if (c.ovl === a && c.al && !w.d.includes(i) && !w.a.includes(i)) w.a.push(i); });
  rel();
  news(`${cname(a)} declared war on ${cname(b)}! ${w.d.length > 1 ? 'Their friends showed up too.' : ''}`, [a, ...w.d], 1, w.d.slice());
  ev('war', { a, b, id: w.id });
  // offensive call to arms
  const fa = factionOf(a);
  if (fa) for (const m of fa.m) {
    if (m === a || w.a.includes(m) || w.d.includes(m)) continue;
    if (S.C[m].hum) S.PR.push({ id: S.nid++, k: 'cta', f: a, t: m, x: { w: w.id }, e: S.day + 30 });
    else if (sidePower(b) < (power(a) + power(m)) * 1.2 && Math.random() < 0.75) joinWar(m, w, 'a');
  }
}
function joinWar(m, w, side) { if (!S.W.includes(w) || w.a.includes(m) || w.d.includes(m)) return; w[side].push(m); rel(); news(`${cname(m)} answered the call to arms in ${w.n}.`, [m, ...w.a, ...w.d]); ev('join', { c: m, id: w.id }); }
function makePeace(a, b, kind) { // a is the side getting its way
  const w = warBetween(a, b); if (!w) return;
  const lead = (w.a[0] === a && w.d[0] === b) || (w.d[0] === a && w.a[0] === b);
  if (lead) {
    const A = w.a.includes(a) ? w.a : w.d, B = w.a.includes(a) ? w.d : w.a;
    S.W.splice(S.W.indexOf(w), 1); rel();
    applyPeace(a, b, kind);
    for (const x of A) for (const y of B) if (!(x === a && y === b)) applyPeace(x, y, kind === 'keep' ? 'keep' : 'white', true);
    for (const x of [...A, ...B]) if (S.C[x].al && !owned(x).length) kill(x, a);
    news(`${w.n} is over.`, [...A, ...B]); ev('warend', { id: w.id });
  } else {
    // a side deal: the junior partner leaves the war, the other leader stays in it
    const isLead = x => w.a[0] === x || w.d[0] === x;
    const out = kind === 'annex' || kind === 'puppet' ? [a, b] : [isLead(b) && !isLead(a) ? a : b];
    w.a = w.a.filter(c => !out.includes(c)); w.d = w.d.filter(c => !out.includes(c)); rel();
    applyPeace(a, b, ['annex', 'puppet', 'keep'].includes(kind) ? kind : 'white');
    endEmptyWars();
  }
  normalize();
}
function aiAcceptPeace(ai, other, kind) {
  const s = ws(ai, other), C = S.C[ai];
  const capLost = !friendly(ai, CTRY[ai].cap);
  if (kind === 'white') return s <= 0.12 || C.mor < 35;
  if (kind === 'keep') return s <= -0.25 || C.mor < 20;
  if (kind === 'puppet') return s <= -0.5 || (capLost && s <= -0.3);
  if (kind === 'annex') return s <= -0.8 || (capLost && s <= -0.6 && owned(ai).length <= 6);
  return false;
}

// ---------- factions ----------
function leaveFaction(c, silent) {
  const f = factionOf(c); if (!f) return; f.m = f.m.filter(x => x !== c); S.C[c].fac = -1;
  if (!f.m.length) { S.F.splice(S.F.indexOf(f), 1); if (!silent) news(`${f.n} dissolved. It was nice while it lasted.`, [c]); }
  else if (f.l === c) { f.l = f.m[0]; }
  if (!silent) news(`${cname(c)} left ${f.n}.`, [c, ...f.m]);
}
function addToFaction(f, c) { if (S.C[c].fac >= 0) leaveFaction(c, true); f.m.push(c); S.C[c].fac = f.id; news(`${cname(c)} joined ${f.n}.`, [c, ...f.m]); ev('fjoin', { c, f: f.id }); rel(); }
function createFaction(c) {
  const used = new Set(S.F.map(f => f.n)); const n = FAC_NAMES.find(x => !used.has(x)) || `${cname(c)} and Friends`;
  const f = { id: S.nid++, n, l: c, m: [c], col: FAC_COLS[S.F.length % FAC_COLS.length] }; S.F.push(f); S.C[c].fac = f.id;
  news(`${cname(c)} founded ${n}.`, [c]); ev('fnew', { c, f: f.id }); return f;
}
function aiAcceptFaction(c, f) {
  if (S.C[c].fac >= 0 || S.C[c].ovl >= 0) return false;
  if (f.m.some(m => atWar(m, c) || S.C[m].jt === c || S.C[c].jt === m)) return false;
  const threatened = S.C.some((x, i) => x.jt === c || atWar(i, c));
  const lp = power(f.l), mp = power(c);
  return (lp > mp * 1.1 && (threatened || Math.random() < 0.35)) || (threatened && Math.random() < 0.7);
}

// ---------- commands ----------
function ownsCtl(c, p) { return S.P[p] && S.P[p].o === c && S.P[p].c === c; }
const CMD = {
  build(c, p, b) {
    if (!BLD[b]) return 'Unknown building';
    if (!ownsCtl(c, p)) return 'You can only build in provinces you own and hold';
    const P = S.P[p]; if (P.q) return 'Already building something here';
    if (P[b] >= BMAX) return 'Maxed out. It cannot get any more ' + BLD[b].n.toLowerCase();
    const k = bcost(c, b); if (S.C[c].m < k) return 'Not enough money';
    S.C[c].m -= k; P.q = b; P.qd = bdays(c, b); ev('build', { c, p, b }); return null;
  },
  recruit(c, t, p) {
    const u = UT[t]; if (!u) return 'Unknown unit';
    if (p == null || !ownsCtl(c, p)) p = S.C[c].cap; if (!ownsCtl(c, p)) { const cs = owned(c).filter(i => S.P[i].c === c); if (!cs.length) return 'No safe place to train troops'; p = cs[0]; }
    if (S.C[c].m < u.cost) return 'Not enough money'; if (S.C[c].mp < u.mp) return 'Not enough manpower';
    if (S.T.filter(x => x.o === c).length >= 12) return 'Training camps are full (12 max)';
    S.C[c].m -= u.cost; S.C[c].mp -= u.mp; S.T.push({ o: c, t, p, d: tdays(c, t), n: tdays(c, t) }); ev('recruit', { c, t, p }); return null;
  },
  move(c, ids, dest) {
    if (!(dest >= 0 && dest < NP)) return 'Bad destination';
    let ok = 0, bad = 0;
    const divs = S.D.filter(d => ids.includes(d.id) && d.o === c);
    for (const d of divs) {
      if (d.p === dest && !d.pr) { d.path = []; continue; }
      const path = findPath(c, d.p, dest);
      if (!path) { bad++; continue; }
      if (d.path[0] !== path[0]) d.pr = 0; d.path = path; ok++;
    }
    if (!ok && bad) return canEnter(c, dest) ? 'No route there. Try a closer province.' : 'You need to be at war (or allied) to go there';
    return null;
  },
  stop(c, ids) { for (const d of S.D) if (d.o === c && ids.includes(d.id)) { d.path = []; d.pr = 0; } return null; },
  disband(c, ids) { const before = S.D.length; S.D = S.D.filter(d => !(d.o === c && ids.includes(d.id))); const n = before - S.D.length; S.C[c].mp += n * 2; return null; },
  tech(c, id) {
    const t = TECH[TI[id]]; if (!t) return 'Unknown tech'; if (has(c, id)) return 'Already researched';
    if (t.r && !has(c, t.r)) return 'Research ' + TECH[TI[t.r]].n + ' first';
    if (S.C[c].rp < t.c) return 'Not enough research points';
    S.C[c].rp -= t.c; S.C[c].tk |= (1 << TI[id]); if (id === 'man1') S.C[c].mor += 10; ev('tech', { c, id }); return null;
  },
  justify(c, t) {
    const C = S.C[c];
    if (t === c || !S.C[t] || !S.C[t].al) return 'Nope';
    if (C.jt >= 0) return 'Already justifying on ' + cname(C.jt);
    if (allied(c, t) && C.ovl !== t) return 'You cannot justify on a friend';
    if (atWar(c, t)) return 'You are already at war with them';
    if ((C.tru[t] || 0) > S.day) return 'Truce until day ' + C.tru[t] + '. Patience.';
    if ((C.cl[t] || 0) > S.day) return 'You already have a claim';
    C.jt = t; C.jd = justDays(c, t); news(`${cname(c)} started justifying war on ${cname(t)}.`, [c, t], 0, [t]); ev('justify', { c, t }); return null;
  },
  unjustify(c) { S.C[c].jt = -1; return null; },
  declare(c, t) {
    if (!S.C[t] || !S.C[t].al || t === c) return 'Nope';
    if (atWar(c, t)) return 'Already at war';
    const indep = S.C[c].ovl === t; // a puppet may fight its overlord for independence
    if (allied(c, t) && !indep) return 'They are your friend';
    if (!((S.C[c].cl[t] || 0) > S.day)) return 'Justify a war first';
    if (indep) { S.C[c].ovl = -1; if (allied(c, t)) { S.C[c].ovl = t; return 'You are fighting on their side right now. Wait for that war to end.'; } news(`${cname(c)} is done paying tribute. Independence war!`, [c, t], 1, [t]); }
    declare(c, t); return null;
  },
  fcreate(c) { if (S.C[c].fac >= 0) return 'Already in a faction'; if (S.C[c].ovl >= 0) return 'Puppets cannot found factions'; createFaction(c); return null; },
  finvite(c, t) {
    const f = factionOf(c); if (!f) return 'Create a faction first'; if (f.l !== c) return 'Only the faction leader can invite';
    if (S.C[t].fac === f.id) return 'Already a member'; if (f.m.length >= FMAX) return 'Faction is full (' + FMAX + ' max)'; if (S.C[t].ovl >= 0) return 'They are someone else\'s puppet';
    if (f.m.some(m => atWar(m, t))) return 'They are at war with your faction';
    if (S.C[t].hum) { if (S.PR.some(p => p.k === 'fac' && p.t === t && p.f === c)) return 'Invite already sent'; S.PR.push({ id: S.nid++, k: 'fac', f: c, t, x: { f: f.id }, e: S.day + 30 }); ev('sent', { c, t }); return null; }
    if (aiAcceptFaction(t, f)) { addToFaction(f, t); return null; }
    ev('refused', { c, t, what: 'faction' }); return 'REFUSED';
  },
  fjoin(c, t) {
    const f = factionOf(t); if (!f) return 'They have no faction'; if (S.C[c].fac === f.id) return 'Already in'; if (f.m.length >= FMAX) return 'That faction is full';
    if (S.C[c].ovl >= 0) return 'Puppets cannot pick factions';
    if (f.m.some(m => atWar(m, c))) return 'You are at war with that faction';
    if (S.C[f.l].hum) { S.PR.push({ id: S.nid++, k: 'join', f: c, t: f.l, x: { f: f.id }, e: S.day + 30 }); ev('sent', { c, t: f.l }); return null; }
    const ok = !f.m.some(m => S.C[m].jt === c) && power(c) > 2 && Math.random() < 0.8;
    if (ok) { addToFaction(f, c); return null; }
    ev('refused', { c, t: f.l, what: 'join' }); return 'REFUSED';
  },
  fleave(c) { if (!factionOf(c)) return 'Not in a faction'; if (inWar(c)) return 'Cannot leave mid-war. Commitment issues later.'; leaveFaction(c); rel(); return null; },
  peace(c, t, kind) {
    if (!['white', 'keep', 'puppet', 'annex'].includes(kind)) return 'Bad deal';
    if (!atWar(c, t)) return 'You are not at war with them';
    if (S.C[t].hum) { if (S.PR.some(p => p.k === 'peace' && p.f === c && p.t === t)) return 'Offer already sent'; S.PR.push({ id: S.nid++, k: 'peace', f: c, t, x: { kind }, e: S.day + 20 }); ev('sent', { c, t }); return null; }
    if (aiAcceptPeace(t, c, kind)) { makePeace(c, t, kind); return null; }
    ev('refused', { c, t, what: 'peace' }); return 'REFUSED';
  },
  resp(c, id, yes, opt) {
    const pr = S.PR.find(p => p.id === id); if (!pr || pr.t !== c) return 'That offer expired';
    S.PR.splice(S.PR.indexOf(pr), 1);
    if (pr.k === 'dict') { dictate(c, pr.x.t, ['annex', 'puppet', 'keep', 'white'].includes(opt) ? opt : 'keep'); return null; }
    if (!yes) { ev('declined', { c, t: pr.f, k: pr.k }); news(`${cname(c)} said no thanks to ${cname(pr.f)}.`, [c, pr.f]); return null; }
    if (pr.k === 'peace') { if (atWar(c, pr.f)) makePeace(pr.f, c, pr.x.kind); }
    else if (pr.k === 'fac' || pr.k === 'join') {
      const f = S.F.find(x => x.id === pr.x.f); const who = pr.k === 'fac' ? c : pr.f;
      if (!f || (pr.k === 'join' && f.l !== c)) return 'That faction is gone';
      if (f.m.length >= FMAX) return 'That faction is full';
      if (S.C[who].ovl >= 0) return 'Puppets cannot pick factions';
      if (f.m.some(m => atWar(m, who))) return 'Cannot join while at war with a member';
      addToFaction(f, who);
    }
    else if (pr.k === 'cta') { const w = S.W.find(x => x.id === pr.x.w); if (w) joinWar(c, w, w.a.includes(pr.f) ? 'a' : 'd'); }
    return null;
  },
};
function command(c, name, args) {
  if (!S || S.over && name !== 'resp') return 'Game over';
  if (!CMD[name] || !S.C[c] || !S.C[c].al) return 'Not allowed';
  const r = CMD[name](c, ...(args || []));
  return r;
}

// ---------- AI ----------
function aiEco(c) {
  const C = S.C[c];
  // research
  const opts = TECH.filter(t => !has(c, t.id) && (!t.r || has(c, t.r)) && C.rp >= t.c).sort((a, b) => a.c - b.c);
  if (opts.length) CMD.tech(c, opts[0].id);
  const mine = owned(c).filter(i => S.P[i].c === c);
  if (!mine.length) return;
  const war = inWar(c);
  const nd = S.D.filter(d => d.o === c).length + S.T.filter(t => t.o === c).length;
  const want = Math.round((3 + 2.2 * Math.sqrt(owned(c).length) * (CTRY[c].tm + CTRY[c].tp) / 4) * (war ? 1.4 : 1) * DIFF[S.set.diff].army + (C.jt >= 0 ? 2 : 0) + Math.max(0, C.m - 200) / 70);
  // recruit, but keep upkeep under ~60% of income
  const upk = S.D.filter(d => d.o === c).reduce((s, d) => s + UT[d.t].up, 0) * (1 + nd / 25);
  const upCap = 0.6 + Math.min(0.7, Math.max(0, C.m - 300) / 3000); // a fat bank lets the AI run a bigger army instead of hoarding
  for (let g = 0; g < 4 && nd + g < want && upk + g * 0.3 < (C.gross || 1) * upCap; g++) {
    const r = Math.random(); const t = r < 0.2 && C.m > 140 && CTRY[c].tm >= 3 ? 'tank' : r < 0.45 ? 'art' : 'inf';
    if (C.inc < UT[t].up + 0.1 && nd > 3) break;
    let p = C.cap; if (war) { const front = mine.filter(i => PROV[i].adj.some(([q]) => atWar(c, S.P[q].c))); if (front.length) p = pick(front); }
    if (CMD.recruit(c, t, p)) break;
  }
  // build
  for (let g = 0; g < 3 && (C.m > 160 || (C.m > 110 && nd >= want)); g++) {
    let b = 'f';
    if (C.mp < 12 && Math.random() < 0.7) b = 'b';
    const threat = mine.filter(i => PROV[i].adj.some(([q]) => { const o = S.P[q].c; return o !== c && (atWar(c, o) || S.C[o].jt === c); }));
    if (threat.length && Math.random() < 0.5) b = 'k';
    const cand = (b === 'k' ? threat : mine).filter(i => !S.P[i].q && S.P[i][b] < BMAX);
    if (!cand.length) break;
    cand.sort((x, y) => (b === 'b' ? PROV[y].mpw - PROV[x].mpw : b === 'f' ? PROV[y].mny / (1 + S.P[y].f) - PROV[x].mny / (1 + S.P[x].f) : (S.P[x].k - S.P[y].k) || (PROV[y].cap - PROV[x].cap)));
    if (CMD.build(c, cand[0], b)) break;
  }
}
function aiMil(c) {
  const my = S.D.filter(d => d.o === c);
  if (!my.length) return;
  const en = enemiesOf(c);
  const idle = my.filter(d => !d.path.length && d.s > 45);
  if (!idle.length) return;
  const defAt = new Map(); for (const d of S.D) if (d.o !== c && atWar(c, d.o)) defAt.set(d.p, (defAt.get(d.p) || 0) + (UT[d.t].def * d.s / 100));
  if (en.length) {
    // frontline enemy provinces adjacent to friendly ground
    const tg = [];
    for (let i = 0; i < NP; i++) { const ctl = S.P[i].c; if (!atWar(c, ctl)) continue; if (!PROV[i].adj.some(([q]) => friendly(c, q))) continue; tg.push(i); }
    if (!tg.length) {
      // no front: move toward enemy territory via allies (march)
      return;
    }
    const scoreT = i => (defAt.get(i) || 0) * 1.2 - (S.C[S.P[i].c].cap === i ? 8 : 0) - (S.P[i].o === c ? 6 : 0) + S.P[i].k * 3 + Math.random() * 4;
    tg.sort((a, b) => scoreT(a) - scoreT(b));
    const idlePow = idle.reduce((s, d) => s + UT[d.t].atk * atkMul(d) * d.s / 100, 0);
    const winnable = tg.filter(i => (defAt.get(i) || 0) < idlePow * (S.set.diff === 2 ? 0.75 : 0.6));
    if (!winnable.length) return;
    const goals = winnable.slice(0, Math.max(2, Math.min(5, Math.ceil(idle.length / 3))));
    const F = field(c, goals);
    // keep a garrison in the capital if threatened
    const cap = S.C[c].cap; const capThreat = PROV[cap] && PROV[cap].adj.some(([q]) => atWar(c, S.P[q].c));
    let garrison = capThreat ? my.filter(d => d.p === cap && !d.path.length).length : 99;
    for (const d of idle) {
      if (d.p === cap && garrison <= 1 && capThreat) { garrison++; continue; }
      if (F.dist[d.p] === Infinity) continue;
      const path = followField(F, d.p); if (path && path.length) { d.path = path; d.pr = 0; if (d.p === cap) garrison--; }
    }
  } else if ((S.day + c) % 24 < 4) {
    // peacetime: shuffle toward borders with threats or the target we are justifying on
    const C = S.C[c]; const mine = controlled(c);
    const border = mine.filter(i => PROV[i].adj.some(([q]) => { const o = S.P[q].c; return o !== c && !allied(c, o); }));
    if (!border.length) return;
    const hot = border.filter(i => PROV[i].adj.some(([q]) => { const o = S.P[q].c; return o === C.jt || S.C[o].jt === c || (C.cl[o] || 0) > S.day; }));
    const goals = hot.length ? hot : border;
    for (const d of idle) {
      if (Math.random() < 0.5) continue;
      if (goals.includes(d.p) && Math.random() < 0.7) continue;
      const g = pick(goals); const path = findPath(c, d.p, g); if (path) { d.path = path; d.pr = 0; }
    }
  }
}
function neighbours(c) { const s = new Set(); for (let i = 0; i < NP; i++) if (S.P[i].c === c) for (const [q] of PROV[i].adj) { const o = S.P[q].c; if (o !== c) s.add(o); } return [...s]; }
function aiDip(c, diff) {
  const C = S.C[c];
  // peace
  for (const w of S.W.slice()) {
    if (!(w.a[0] === c || w.d[0] === c)) continue;
    const e = w.a[0] === c ? w.d[0] : w.a[0]; const s = ws(c, e);
    if (s < -0.35 || C.mor < 25 || (S.day - w.s > 300 && Math.abs(s) < 0.12)) {
      if (S.C[e].hum) { if (!S.PR.some(p => p.f === c && p.t === e && p.k === 'peace')) S.PR.push({ id: S.nid++, k: 'peace', f: c, t: e, x: { kind: 'white' }, e: S.day + 20 }); }
      else if (aiAcceptPeace(e, c, 'white')) makePeace(e, c, 'white');
    } else if (s > 0.55 && !S.C[e].hum && aiAcceptPeace(e, c, 'keep')) makePeace(c, e, 'keep');
  }
  // factions
  if (C.fac < 0 && C.ovl < 0) {
    if (CTRY[c].tm >= 4 && Math.random() < 0.12 && S.F.length < 8) createFaction(c);
    else if (S.C.some(x => x.jt === c) && Math.random() < 0.6) {
      const opts = S.F.filter(f => f.m.length < FMAX && !S.C[f.l].hum && f.m.every(m => S.C[m].jt !== c && !atWar(m, c)) && neighbours(c).some(n => f.m.includes(n) || power(f.l) > 40));
      if (opts.length) { const f = opts.sort((a, b) => power(b.l) - power(a.l))[0]; if (Math.random() < 0.7) addToFaction(f, c); }
    }
  } else if (C.fac >= 0) {
    const f = factionOf(c); if (f && f.l === c && Math.random() < 0.2 && f.m.length < 6) {
      const ns = neighbours(c).filter(n => S.C[n].al && S.C[n].fac < 0 && S.C[n].ovl < 0 && !S.C[n].hum && !atWar(c, n) && C.jt !== n);
      if (ns.length) { const t = pick(ns); if (aiAcceptFaction(t, f)) addToFaction(f, t); }
    }
  }
  if (C.ovl >= 0) return; // puppets do not start wars
  // declare on claims
  for (const k of Object.keys(C.cl)) { const t = +k; if (C.cl[t] < S.day || !S.C[t].al) { delete C.cl[t]; continue; } if (!atWar(c, t) && !allied(c, t) && power(c) > sidePower(t) * diff.ratio * 0.8) { declare(c, t); return; } }
  // justify on the weak
  if (C.jt < 0 && S.W.filter(w => w.a.includes(c) || w.d.includes(c)).length === 0 && S.day > 15 && Math.random() < 0.15 + 0.45 * C.ag) {
    const my = power(c);
    const cand = neighbours(c).filter(t => S.C[t].al && !allied(c, t) && (C.tru[t] || 0) <= S.day && !(S.C[t].hum && S.day < diff.grace) && !atWar(c, t));
    let best = -1, br = 0;
    for (const t of cand) { const r = my / sidePower(t) * (S.C[t].hum ? 0.9 : 1) * rnd(0.85, 1.15); if (r > br) { br = r; best = t; } }
    if (best >= 0 && br >= diff.ratio) CMD.justify(c, best);
  }
}

function checkWin() {
  if (S.over) return;
  const set = S.set; const hum = S.C.map((c, i) => i).filter(i => S.C[i].hum);
  if (hum.length && hum.every(i => !S.C[i].al)) { const best = rank()[0]; S.over = { w: best, why: 'Every human got wiped off the map. The bots are writing the history books.' }; ev('over', {}); return; }
  if (set.win === 'pct') {
    for (let c = 0; c < NC; c++) { if (!S.C[c].al) continue; let n = 0; for (let i = 0; i < NP; i++) { const o = S.P[i].o; if (o === c || S.C[o].ovl === c) n++; } if (n / NP * 100 >= set.pct) { S.over = { w: c, why: `${cname(c)} holds ${Math.round(n / NP * 100)}% of the world. Somebody stop them. Oh wait, it is over.` }; ev('over', {}); return; } }
    if (S.day >= 365 * 10) { S.over = { w: rank()[0], why: 'Ten years and nobody conquered enough. Highest score wins.' }; ev('over', {}); }
  } else if (S.day >= set.years * 365) { const r = rank(); S.over = { w: r[0], why: `Time is up after ${set.years} year${set.years > 1 ? 's' : ''}. Highest score takes it.` }; ev('over', {}); }
}
function rank() { return S.C.map((c, i) => i).filter(i => S.C[i].al).sort((a, b) => score(b) - score(a)); }

// ---------- serialization (compact for the wire) ----------
const encP = p => [p.o, p.c, p.f, p.b, p.k, p.q, p.qd];
const decP = a => ({ o: a[0], c: a[1], f: a[2], b: a[3], k: a[4], q: a[5], qd: a[6] });
const encD = d => [d.id, d.o, UTK.indexOf(d.t), d.p, Math.round(d.s * 10) / 10, Math.round(d.pr * 1000) / 1000, d.eng, d.path];
const decD = a => ({ id: a[0], o: a[1], t: UTK[a[2]], p: a[3], s: a[4], pr: a[5], eng: a[6], path: a[7] });
const encC = c => { const o = Object.assign({}, c); o.m = r1(c.m); o.mp = r1(c.mp); o.rp = r1(c.rp); o.mor = r1(c.mor); o.k = r1(c.k); o.inc = Math.round(c.inc * 100) / 100; o.mpi = Math.round(c.mpi * 100) / 100; o.rpi = Math.round(c.rpi * 100) / 100; o.ag = Math.round(c.ag * 100) / 100; return o; };
function encode() { return { v: 1, day: S.day, spd: S.spd, pa: S.pa, set: S.set, nid: S.nid, over: S.over, C: S.C.map(encC), P: S.P.map(encP), D: S.D.map(encD), T: S.T, W: S.W, F: S.F, PR: S.PR, B: S.B }; }
function decode(o) { return { v: 1, day: o.day, spd: o.spd, pa: o.pa, set: o.set, nid: o.nid, over: o.over, C: o.C, P: o.P.map(decP), D: o.D.map(decD), T: o.T, W: o.W, F: o.F, PR: o.PR, B: o.B || [], ev: [] }; }
// delta tracking (host side)
function makeTracker() { return { P: [], C: [], D: new Map(), misc: '' }; }
function delta(tr, full) {
  const out = { day: S.day, spd: S.spd, pa: S.pa, nid: S.nid, over: S.over, B: S.B };
  const P = []; S.P.forEach((p, i) => { const a = encP(p), k = a.join(','); if (full || tr.P[i] !== k) { tr.P[i] = k; P.push([i, a]); } }); if (P.length) out.P = P;
  const C = []; S.C.forEach((c, i) => { const e = encC(c), k = JSON.stringify(e); if (full || tr.C[i] !== k) { tr.C[i] = k; C.push([i, e]); } }); if (C.length) out.C = C;
  const D = [], seen = new Set(); for (const d of S.D) { const a = encD(d), k = JSON.stringify(a); seen.add(d.id); if (full || tr.D.get(d.id) !== k) { tr.D.set(d.id, k); D.push(a); } }
  const X = []; for (const id of tr.D.keys()) if (!seen.has(id)) { X.push(id); tr.D.delete(id); }
  if (D.length) out.D = D; if (X.length) out.X = X;
  const misc = JSON.stringify([S.T, S.W, S.F, S.PR, S.set]); if (full || misc !== tr.misc) { tr.misc = misc; out.T = S.T; out.W = S.W; out.F = S.F; out.PR = S.PR; out.set = S.set; }
  return out;
}
function applyDelta(s, d) {
  s.day = d.day; s.spd = d.spd; s.pa = d.pa; s.nid = d.nid; s.over = d.over; s.B = d.B || [];
  if (d.P) for (const [i, a] of d.P) s.P[i] = decP(a);
  if (d.C) for (const [i, c] of d.C) s.C[i] = c;
  if (d.D || d.X) { const m = new Map(s.D.map(x => [x.id, x])); if (d.X) for (const id of d.X) m.delete(id); if (d.D) for (const a of d.D) { const nd = decD(a), od = m.get(nd.id); if (od) Object.assign(od, nd); else m.set(nd.id, nd); } s.D = [...m.values()]; }
  if (d.T) { s.T = d.T; s.W = d.W; s.F = d.F; s.PR = d.PR; s.set = d.set; }
}

window.BL = {
  PROV, CTRY, NP, NC, UT, UTK, BLD, BMAX, FMAX, TECH, TI, TERR, DIFF, hop, cname, short,
  get S() { return S; }, newGame, setState, tick, command, rel,
  atWar, allied, friendly, canEnter, enemiesOf, inWar, factionOf, owned, controlled, power, sidePower, score, ws, rank, justDays, bcost, bdays, tdays, has, findPath, warBetween, aiAcceptPeace, neighbours,
  encode, decode, makeTracker, delta, applyDelta, setAbsent(f) { AI_ABSENT = f; },
};
})();
