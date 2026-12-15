// Builds borderline/data/world.js: provinces from clipped Voronoi around real cities inside Natural Earth 110m countries.
const fs = require('fs');
const topo = require('./x/world-atlas-2.0.2/package/countries-110m.json');
const tc = require('./x/topojson-client-3.1.0/package/dist/topojson-client.js');
const { Delaunay } = require('d3-delaunay');
const pc = require('./x/polygon-clipping-0.15.7/package/dist/polygon-clipping.umd.js');
const CITIES = require('./cities');
const OUT = process.argv[2];

const MERGE = { 'Puerto Rico': 'United States of America', 'Greenland': 'Denmark', 'Falkland Is.': 'United Kingdom', 'New Caledonia': 'France', 'N. Cyprus': 'Cyprus', 'Somaliland': 'Somalia' };
const DROP = new Set(['Antarctica', 'Fr. S. Antarctic Lands']);
const WRAP = new Set(['Russia', 'Fiji']);
const D2R = Math.PI / 180;
const proj = (lon, lat) => [lon, -1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * D2R)) / D2R];
const unproj = (x, y) => [x, (2.5 * Math.atan(Math.exp(-0.8 * y * D2R)) - 0.625 * Math.PI) / D2R];

const fc = tc.feature(topo, topo.objects.countries);
const byName = new Map();
for (const f of fc.features) {
  let n = f.properties.name; if (DROP.has(n)) continue; n = MERGE[n] || n;
  const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  const pp = polys.map(p => p.map(r => r.map(([lon, lat]) => { if (WRAP.has(n) && lon < -100) lon += 360; return proj(lon, Math.max(-85, Math.min(85, lat))); })));
  if (!byName.has(n)) byName.set(n, []);
  byName.get(n).push(...pp);
}
const names = [...byName.keys()].sort((a, b) => a.localeCompare(b));
const missing = names.filter(n => !CITIES[n]); if (missing.length) { console.error('Missing cities for', missing); process.exit(1); }
for (const k of Object.keys(CITIES)) if (!byName.has(k)) console.error('Unknown country in cities:', k);

const ringArea = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a / 2; };
const polyArea = p => Math.abs(ringArea(p[0])) - p.slice(1).reduce((s, h) => s + Math.abs(ringArea(h)), 0);
const inRing = (pt, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) c = !c; } return c; };
const inPoly = (pt, p) => inRing(pt, p[0]) && !p.slice(1).some(h => inRing(pt, h));
const inMP = (pt, mp) => mp.some(p => inPoly(pt, p));
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); const x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1]; return Math.sqrt(x * x + y * y); };
function pole(mp) {
  // best interior point of the largest part
  let big = mp.reduce((b, p) => polyArea(p) > polyArea(b) ? p : b, mp[0]);
  const xs = big[0].map(c => c[0]), ys = big[0].map(c => c[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let best = null, bd = -1;
  for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) {
    const pt = [x0 + (x1 - x0) * i / 24, y0 + (y1 - y0) * j / 24]; if (!inPoly(pt, big)) continue;
    let d = 1e9; for (const r of big) for (let k = 0, l = r.length - 1; k < r.length; l = k++) d = Math.min(d, segDist(pt, r[l], r[k]));
    if (d > bd) { bd = d; best = pt; }
  }
  return best || big[0][0];
}

// ---- provinces
const P = []; const C = [];
names.forEach((n, ci) => {
  const mp = byName.get(n); const cities = CITIES[n];
  const seeds = cities.map(([nm, lat, lon]) => ({ nm, xy: proj(WRAP.has(n) && lon < -100 ? lon + 360 : lon, lat) }));
  let parts;
  if (seeds.length === 1) parts = [mp];
  else {
    const xs = mp.flatMap(p => p[0].map(c => c[0])), ys = mp.flatMap(p => p[0].map(c => c[1]));
    const bb = [Math.min(...xs) - 20, Math.min(...ys) - 20, Math.max(...xs) + 20, Math.max(...ys) + 20];
    const vor = Delaunay.from(seeds.map(s => s.xy)).voronoi(bb);
    parts = seeds.map((s, i) => { const cell = vor.cellPolygon(i); try { return pc.intersection(mp, [cell]); } catch (e) { console.error('clip fail', n, s.nm, e.message); return []; } });
  }
  const capIdx = P.length;
  seeds.forEach((s, i) => {
    const g = parts[i]; if (!g || !g.length) { console.error('EMPTY province', n, s.nm); return; }
    const area = g.reduce((a, p) => a + polyArea(p), 0);
    for (const p of g) { const a = polyArea(p); const cx = p[0].reduce((s, c) => s + c[0], 0) / p[0].length, cy = p[0].reduce((s, c) => s + c[1], 0) / p[0].length; const d = Math.hypot(cx - s.xy[0], cy - s.xy[1]); if (d > 22 && a > 4) console.error('REMOTE part', n, s.nm, 'area', a.toFixed(1), 'at', unproj(cx, cy).map(v => v.toFixed(1)).join(',')); }
    const anchor = inMP(s.xy, g) ? s.xy : pole(g);
    P.push({ n: s.nm, c: ci, g, area, anchor, cap: P.length === capIdx });
  });
  C.push({ n, cap: capIdx });
});
console.error('provinces', P.length, 'countries', C.length);

// ---- edge labels (shared borders)
const CELL = 2; const grid = new Map(); const key = (i, j) => i * 100003 + j;
P.forEach((p, pi) => p.g.forEach((poly, gi) => poly.forEach((r, ri) => { for (let k = 0; k < r.length - 1; k++) { const a = r[k], b = r[k + 1]; const i0 = Math.floor(Math.min(a[0], b[0]) / CELL), i1 = Math.floor(Math.max(a[0], b[0]) / CELL), j0 = Math.floor(Math.min(a[1], b[1]) / CELL), j1 = Math.floor(Math.max(a[1], b[1]) / CELL); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const kk = key(i, j); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push([pi, a, b]); } } })));
const nb = P.map(() => new Map());
P.forEach((p, pi) => { p.lab = p.g.map(poly => poly.map(r => { const L = []; for (let k = 0; k < r.length - 1; k++) { const a = r[k], b = r[k + 1]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let hit = -1; for (const [qi, c, d] of grid.get(key(Math.floor(m[0] / CELL), Math.floor(m[1] / CELL))) || []) { if (qi === pi) continue; if (segDist(m, c, d) < 1e-5) { hit = qi; break; } } if (hit >= 0) nb[pi].set(hit, (nb[pi].get(hit) || 0) + Math.hypot(b[0] - a[0], b[1] - a[1])); L.push(hit); } return L; })); });

// ---- sea links
const RK = 6371; const hav = (a, b) => { const dl = (b[1] - a[1]) * D2R, dn = (b[0] - a[0]) * D2R; const h = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * D2R) * Math.cos(b[1] * D2R) * Math.sin(dn / 2) ** 2; return 2 * RK * Math.asin(Math.min(1, Math.sqrt(h))); };
P.forEach((p, pi) => { const pts = []; p.g.forEach((poly, gi) => poly.forEach((r, ri) => { for (let k = 0; k < r.length - 1; k++) if (p.lab[gi][ri][k] < 0) pts.push(unproj(r[k][0], r[k][1])); })); p.coast = pts; const lls = pts.length ? pts : [unproj(...p.anchor)]; p.bb = [Math.min(...lls.map(q => q[0])), Math.min(...lls.map(q => q[1])), Math.max(...lls.map(q => q[0])), Math.max(...lls.map(q => q[1]))]; });
const minD = (p, q) => { let d = 1e9; const A = p.coast.length > 60 ? p.coast.filter((_, i) => i % 2 === 0) : p.coast; for (const a of A) for (const b of q.coast) { const dd = hav(a, b); if (dd < d) d = dd; } return d; };
const sea = P.map(() => new Set());
const landN = P.map((p, i) => new Set([...nb[i].keys()]));
for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
  const a = P[i], b = P[j]; if (!a.coast.length || !b.coast.length || landN[i].has(j)) continue;
  const lonGap = Math.max(0, Math.max(a.bb[0], b.bb[0]) - Math.min(a.bb[2], b.bb[2])), latGap = Math.max(0, Math.max(a.bb[1], b.bb[1]) - Math.min(a.bb[3], b.bb[3]));
  if (latGap > 5 || (lonGap > 8 && lonGap < 352)) continue;
  if (minD(a, b) < 420) { sea[i].add(j); sea[j].add(i); }
}
// connectivity
const par = P.map((_, i) => i); const find = i => par[i] === i ? i : (par[i] = find(par[i]));
P.forEach((_, i) => { for (const j of landN[i]) par[find(i)] = find(j); for (const j of sea[i]) par[find(i)] = find(j); });
for (;;) {
  const comps = new Map(); P.forEach((_, i) => { const r = find(i); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(i); });
  if (comps.size <= 1) break;
  const list = [...comps.values()].sort((a, b) => a.length - b.length); const small = list[0];
  let best = null, bd = 1e9;
  for (const i of small) for (let j = 0; j < P.length; j++) { if (find(j) === find(i) || !P[j].coast.length || !P[i].coast.length) continue; const d = hav(unproj(...P[i].anchor), unproj(...P[j].anchor)); if (d < bd) { bd = d; best = [i, j]; } }
  const [i, j] = best; sea[i].add(j); sea[j].add(i); par[find(i)] = find(j); console.error('bridge', P[i].n, '<->', P[j].n, Math.round(bd) + 'km');
}

// ---- terrain & value
const MTN = new Set(['La Paz', 'Quito', 'Cusco', 'Bogota', 'Santiago', 'Mendoza', 'Denver', 'Salt Lake City', 'Billings', 'Tbilisi', 'Yerevan', 'Addis Ababa', 'Gondar', 'Kabul', 'Herat', 'Bern', 'Vienna', 'Kathmandu', 'Thimphu', 'Bishkek', 'Dushanbe', 'Erzurum', 'Sarajevo', 'Podgorica', 'Pristina', 'Skopje', 'Tirana', 'Bergen', 'Maseru', 'Lhasa', 'Golmud', 'Srinagar', 'Kashgar', 'Kunming', 'Mexico City', 'Tehran', 'Tabriz', 'Islamabad', 'Quetta', 'Sanaa', 'Whitehorse', 'Kandahar', 'Khovd', 'Almaty', 'Chengdu', 'Lanzhou', 'Ljubljana', 'Milan', 'Vancouver', 'Cluj', 'Mbabane', 'Kigali', 'Gitega', 'Asmara', 'Nairobi']);
function terrain(nm, lon, lat) {
  if (MTN.has(nm)) return 'mountain';
  if (lat > 63 || lat < -48) return 'tundra';
  const box = (a, b, c, d) => lat >= a && lat <= b && lon >= c && lon <= d;
  if (box(15, 33, -17, 34) || box(14, 32, 35, 57) || box(25, 34, 54, 64) || box(37, 46, 52, 66) || box(36, 46, 76, 112) || box(-32, -19, 117, 142) || box(-29, -19, 14, 25) || box(30, 37, -118, -106) || box(-27, -18, -71, -68)) return 'desert';
  if (box(-13, 9, -80, -35) || box(-8, 6, 8, 31) || box(-11, 8, 95, 156) || box(5, 12, 96, 110)) return 'jungle';
  if (lat > 52 || box(45, 52, -95, -60) || box(42, 50, 125, 140)) return 'forest';
  return 'plains';
}
const TIER = { 'United States of America': [5, 4], 'Germany': [5, 4], 'United Kingdom': [5, 3], 'France': [4, 3], 'Italy': [4, 3], 'Japan': [5, 3], 'Russia': [4, 5], 'China': [2, 5], 'India': [2, 5], 'Canada': [4, 2], 'Australia': [4, 2], 'Brazil': [3, 3], 'Spain': [3, 3], 'Poland': [3, 3], 'Turkey': [3, 3], 'Mexico': [3, 3], 'Argentina': [3, 2], 'Netherlands': [4, 2], 'Belgium': [4, 2], 'Sweden': [4, 2], 'Switzerland': [5, 1], 'Iran': [2, 3], 'Indonesia': [2, 4], 'Egypt': [2, 3], 'South Africa': [3, 2], 'Saudi Arabia': [3, 2], 'South Korea': [4, 3], 'Ukraine': [2, 3], 'Pakistan': [2, 4], 'Nigeria': [2, 3], 'Norway': [4, 1], 'Denmark': [4, 1], 'Austria': [4, 1], 'Czechia': [3, 2], 'Romania': [2, 2], 'Hungary': [3, 2], 'Finland': [3, 1], 'Taiwan': [4, 2], 'Israel': [4, 1], 'United Arab Emirates': [4, 1], 'Qatar': [4, 1], 'Kuwait': [3, 1], 'Luxembourg': [4, 1], 'Ireland': [4, 1], 'New Zealand': [4, 1], 'Portugal': [3, 2], 'Greece': [3, 2], 'Vietnam': [2, 3], 'Thailand': [2, 3], 'Philippines': [2, 3], 'Ethiopia': [1, 3], 'Bangladesh': [1, 4], 'Kazakhstan': [2, 2], 'Mongolia': [1, 1], 'Chile': [3, 2], 'Colombia': [2, 2], 'Venezuela': [2, 2], 'Peru': [2, 2], 'Malaysia': [3, 2], 'North Korea': [1, 3], 'Algeria': [2, 2], 'Iraq': [2, 2], 'Morocco': [2, 2], 'Iceland': [3, 1] };
function region(lon, lat) { if (lon < -30) return 'am'; if (lat > 35 && lon < 45) return 'eu'; if (lat < 35 && lat > -36 && lon < 52 && !(lat > 12 && lon > 34)) return 'af'; if (lon > 110 && lat < -10) return 'oc'; return 'as'; }
const DEF = { am: [2, 2], eu: [3, 2], af: [1, 2], oc: [3, 1], as: [2, 2] };
const W = { plains: 1, forest: 0.85, jungle: 0.6, desert: 0.45, mountain: 0.75, tundra: 0.35 };
P.forEach(p => { const [lon, lat] = unproj(...p.anchor); p.lon = lon > 180 ? lon - 360 : lon; p.lat = lat; p.t = terrain(p.n, p.lon, lat); p.w = W[p.t] * (p.cap ? 1.7 : 1); });
C.forEach((c, ci) => {
  const ps = P.filter(p => p.c === ci); const cp = P[c.cap];
  c.tier = TIER[c.n] || DEF[region(cp.lon, cp.lat)];
  const sw = ps.reduce((s, p) => s + p.w, 0), sq = Math.sqrt(ps.length);
  const money = c.tier[0] * 0.5 * sq, mp = c.tier[1] * 0.16 * sq;
  ps.forEach(p => { p.mny = +(money * p.w / sw).toFixed(3); p.mpw = +(mp * p.w / sw).toFixed(3); });
});

// ---- colors
const FIX = { 'Germany': '#7d8a99', 'United Kingdom': '#d8545c', 'France': '#4a7fd6', 'United States of America': '#5b8fb3', 'Russia': '#b44a4a', 'Japan': '#f0e1c8', 'Italy': '#5fa35f', 'China': '#e2c34a', 'India': '#e59a4b', 'Brazil': '#5fbf7a', 'Canada': '#c96a6a', 'Australia': '#6aa6c9', 'Turkey': '#a6855a', 'Poland': '#d98aa0', 'Spain': '#e6b84a' };
const PAL = ['#8fbf6a', '#d9a35c', '#6fb3b8', '#c48ec7', '#e0cf6a', '#8f9fd9', '#d98a6a', '#7fc9a0', '#b8a07a', '#a3c45c', '#d97a9a', '#6a9fd9', '#c9b38f', '#9f7ac9', '#e3a37f', '#5fae8f', '#c2c25a', '#b0748c', '#7aa8a8', '#d6b06a', '#8c9f6a', '#a68fd0', '#cf8f5f', '#6cc2c2'];
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const cd = (a, b) => { const x = hex(a), y = hex(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const cAdj = C.map(() => new Set());
P.forEach((p, i) => { for (const j of [...landN[i], ...sea[i]]) if (P[j].c !== p.c) cAdj[p.c].add(P[j].c); });
const order = C.map((_, i) => i).sort((a, b) => cAdj[b].size - cAdj[a].size);
C.forEach(c => { if (FIX[c.n]) c.col = FIX[c.n]; });
let rot = 0;
for (const ci of order) { if (C[ci].col) continue; let best = null, bs = -1; for (let k = 0; k < PAL.length; k++) { const col = PAL[(k + rot) % PAL.length]; let s = 1e9; for (const j of cAdj[ci]) if (C[j].col) s = Math.min(s, cd(col, C[j].col)); if (s > bs + 1) { bs = s; best = col; } } C[ci].col = best; rot += 7; }

// ---- emit
const S = 20; // 0.05 units
const outP = P.map(p => {
  const rings = [], labs = [];
  p.g.forEach((poly, gi) => poly.forEach((r, ri) => {
    const fl = [], lb = []; let px = null, py = null;
    for (let k = 0; k < r.length - 1; k++) { const x = Math.round(r[k][0] * S), y = Math.round(r[k][1] * S); if (x === px && y === py) continue; fl.push(x, y); lb.push(p.lab[gi][ri][k]); px = x; py = y; }
    if (fl.length >= 6) { rings.push(fl); labs.push(lb); }
  }));
  const L = [...landN[P.indexOf(p)]];
  return { n: p.n, c: p.c, x: +p.anchor[0].toFixed(2), y: +p.anchor[1].toFixed(2), lon: +p.lon.toFixed(2), lat: +p.lat.toFixed(2), t: p.t, cap: p.cap ? 1 : 0, mny: p.mny, mpw: p.mpw, ar: +p.area.toFixed(1), nb: L, sea: [...sea[P.indexOf(p)]], r: rings, e: labs };
});
const outC = C.map(c => ({ n: c.n, col: c.col, cap: c.cap, tm: c.tier[0], tp: c.tier[1] }));
const xs = P.flatMap(p => p.g.flatMap(poly => poly[0].map(q => q[0]))), ys = P.flatMap(p => p.g.flatMap(poly => poly[0].map(q => q[1])));
const js = '/* Borderline world data. Generated from Natural Earth 110m (public domain) via world-atlas; provinces are Voronoi cells around real cities. */\nwindow.BL_WORLD=' + JSON.stringify({ S, bb: [Math.floor(Math.min(...xs)), Math.floor(Math.min(...ys)), Math.ceil(Math.max(...xs)), Math.ceil(Math.max(...ys))], C: outC, P: outP }) + ';\n';
fs.writeFileSync(OUT, js);
console.error('wrote', OUT, (js.length / 1024).toFixed(0) + 'KB', 'land links', P.reduce((s, p, i) => s + landN[i].size, 0) / 2, 'sea links', P.reduce((s, p, i) => s + sea[i].size, 0) / 2);
const terr = {}; P.forEach(p => terr[p.t] = (terr[p.t] || 0) + 1); console.error(terr);
