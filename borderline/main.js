/* Borderline client: map rendering, input, UI, audio, solo + online play. */
(function () {
'use strict';
const BL = window.BL, WD = window.BL_WORLD;
const { PROV, CTRY, NP, NC, UT, UTK, BLD, BMAX, TECH, TERR, DIFF } = BL;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = n => { n = Math.round(n); return Math.abs(n) >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(n); };
const sgn = n => (n >= 0 ? '+' : '') + (Math.abs(n) < 10 ? n.toFixed(1) : Math.round(n));
const cn = i => BL.cname(i);
const flag = (i, big) => `<span class="flag${big ? ' big' : ''}" style="background:${CTRY[i].col}"></span>`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dateOf = d => { const t = new Date(Date.UTC(1936, 0, 1) + d * 864e5); return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}, ${t.getUTCFullYear()}`; };
const DPS = [0, 1, 2, 4];

let PID = localStorage.getItem('bl_pid'); if (!PID) { PID = 'p' + Math.random().toString(36).slice(2, 11); localStorage.setItem('bl_pid', PID); }
let NAME = localStorage.getItem('bl_name') || '';
let MUTE = localStorage.getItem('bl_mute') === '1';

let MODE = null;      // null | 'solo' | 'online'
let PHASE = 'menu';   // menu | pick | lobby | play | over
let HOST = false;     // runs the simulation
let S = null;         // game state (BL.S)
let ME = -1;          // my country
let TAB = 'eco', MAPMODE = 0, selProv = -1, viewC = -1, pickC = -1;
const SEL = new Set();

// =============== audio ===============
const SFX = (() => {
  let ac = null, master = null, gest = false; // browsers only allow audio after a tap or key press
  ['pointerdown', 'keydown', 'touchend'].forEach(t => window.addEventListener(t, () => { gest = true; }, { capture: true, passive: true }));
  const ok = () => { if (MUTE || !gest) return false; if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination); } catch (e) { return false; } } if (ac.state === 'suspended') ac.resume(); return true; };
  function tone(f, d, type, vol, when, slide) { if (!ok()) return; const t = ac.currentTime + (when || 0); const o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(master); o.start(t); o.stop(t + d + 0.05); }
  function noise(d, vol, freq, when, q) { if (!ok()) return; const t = ac.currentTime + (when || 0); const len = Math.floor(ac.sampleRate * d); const b = ac.createBuffer(1, len, ac.sampleRate); const x = b.getChannelData(0); for (let i = 0; i < len; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2); const s = ac.createBufferSource(); s.buffer = b; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq || 800; f.Q.value = q || 0.7; const g = ac.createGain(); g.gain.value = vol || 0.3; s.connect(f); f.connect(g); g.connect(master); s.start(t); }
  let lastBoom = 0;
  return {
    unlock() { ok(); },
    click() { tone(660, 0.05, 'square', 0.05); },
    select() { tone(520, 0.06, 'triangle', 0.12); tone(780, 0.06, 'triangle', 0.08, 0.04); },
    order() { tone(440, 0.07, 'square', 0.07); tone(660, 0.09, 'square', 0.07, 0.07); },
    build() { tone(1200, 0.08, 'square', 0.06); tone(1800, 0.12, 'triangle', 0.08, 0.05); noise(0.05, 0.15, 4000); },
    done() { [523, 659, 784].forEach((f, i) => tone(f, 0.16, 'triangle', 0.12, i * 0.07)); },
    recruit() { noise(0.12, 0.5, 300); noise(0.12, 0.4, 300, 0.14); tone(110, 0.2, 'sine', 0.25, 0, 60); },
    boom() { const n = performance.now(); if (n - lastBoom < 220) return; lastBoom = n; noise(0.35, 0.45, 260 + Math.random() * 200); tone(70, 0.3, 'sine', 0.3, 0, 35); },
    capture() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.18, 'square', 0.06, i * 0.06)); },
    lost() { [440, 370, 311].forEach((f, i) => tone(f, 0.25, 'sawtooth', 0.06, i * 0.12)); },
    war() { [[220, 277, 330], [196, 247, 294]].forEach((ch, k) => ch.forEach(f => tone(f, 0.55, 'sawtooth', 0.07, k * 0.45))); noise(0.6, 0.5, 180, 0); noise(0.6, 0.5, 180, 0.45); },
    tech() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.22, 'sine', 0.12, i * 0.08)); },
    bad() { tone(180, 0.16, 'sawtooth', 0.09, 0, 120); },
    alarm() { tone(880, 0.15, 'square', 0.06); tone(660, 0.15, 'square', 0.06, 0.17); tone(880, 0.15, 'square', 0.06, 0.34); },
    win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.13, i * 0.13)); },
    lose() { [392, 349, 330, 262].forEach((f, i) => tone(f, 0.45, 'sawtooth', 0.07, i * 0.22)); },
    peace() { [523, 659, 784].forEach((f, i) => tone(f, 0.5, 'sine', 0.1, i * 0.15)); },
  };
})();

// =============== map geometry ===============
const SC = WD.S;
const PP = [], PB = [], SEGS = [];
PROV.forEach((p, i) => {
  const path = new Path2D(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const segs = [];
  p.r.forEach((r, ri) => {
    const lab = p.e[ri]; const n = r.length / 2;
    for (let k = 0; k < n; k++) { const x = r[2 * k] / SC, y = r[2 * k + 1] / SC; if (k === 0) path.moveTo(x, y); else path.lineTo(x, y); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); const k2 = (k + 1) % n; segs.push([x, y, r[2 * k2] / SC, r[2 * k2 + 1] / SC, lab[k]]); }
    path.closePath();
  });
  PP.push(path); PB.push([x0, y0, x1, y1]); SEGS.push(segs);
});
const provLines = new Path2D(), coastLines = new Path2D();
SEGS.forEach(ss => ss.forEach(([a, b, c, d, l]) => { const P = l >= 0 ? provLines : coastLines; P.moveTo(a, b); P.lineTo(c, d); }));
const WBB = WD.bb; // world bbox
let ownerLines = new Path2D(), ctrlKey = '', labels = [];
let oldBorders = null, landGlow = null;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const shade = (h, f) => { const c = rgb(h).map(v => clamp(Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)), 0, 255)); return `rgb(${c[0]},${c[1]},${c[2]})`; };
const PSH = PROV.map((p, i) => ((i * 7919) % 9 - 4) * 0.022);
const fillCache = new Map(); const fillOf = (col, i) => { const k = col + i; let v = fillCache.get(k); if (!v) { v = shade(col, PSH[i]); fillCache.set(k, v); } return v; };
const TCOL = { plains: '#9cc276', forest: '#4f8f55', jungle: '#2f7a45', desert: '#e0c98a', mountain: '#9a8a7a', tundra: '#d8e2ea' };

function loadTopo() {
  fetch('vendor/countries-110m.json').then(r => r.json()).then(topo => {
    if (!window.topojson) return;
    const D2R = Math.PI / 180; const proj = (lon, lat) => [lon, -1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * clamp(lat, -85, 85) * D2R)) / D2R];
    const mesh = topojson.mesh(topo, topo.objects.countries, (a, b) => a !== b && a.properties.name !== 'Antarctica');
    const ob = new Path2D(); for (const line of mesh.coordinates) line.forEach(([lon, lat], k) => { const [x, y] = proj(lon, lat); if (k) ob.lineTo(x, y); else ob.moveTo(x, y); });
    oldBorders = ob;
    const fc = topojson.feature(topo, topo.objects.countries); const lg = new Path2D();
    for (const f of fc.features) {
      const n = f.properties.name; if (n === 'Antarctica' || n === 'Fr. S. Antarctic Lands') continue; const wrap = n === 'Russia' || n === 'Fiji';
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const p of polys) { const r = p[0]; r.forEach(([lon, lat], k) => { if (wrap && lon < -100) lon += 360; const [x, y] = proj(lon, lat); if (k) lg.lineTo(x, y); else lg.moveTo(x, y); }); lg.closePath(); }
    }
    landGlow = lg;
  }).catch(e => console.warn('topojson load skipped', e));
}

let ownKey = '', bldKey = '';
function rebuildOwners() {
  bldKey = S.P.map(p => '' + p.f + p.b + p.k + (p.q ? 1 : 0)).join('') + S.C.map(c => c.cap).join();
  const key = S.P.map(p => p.o === p.c ? p.c : p.c + '/' + p.o).join(','); if (key === ctrlKey) return; ctrlKey = key; ownKey = key;
  const ol = new Path2D();
  SEGS.forEach((ss, i) => { const ci = S.P[i].c; for (const [a, b, c, d, l] of ss) if (l >= 0 && S.P[l].c !== ci) { ol.moveTo(a, b); ol.lineTo(c, d); } });
  ownerLines = ol;
  // labels: biggest connected blob per controller
  const seen = new Uint8Array(NP); const best = new Map();
  for (let i = 0; i < NP; i++) {
    if (seen[i]) continue; const c = S.P[i].c; const q = [i]; seen[i] = 1; let ar = 0, sx = 0, sy = 0, x0 = 1e9, x1 = -1e9; const memb = [];
    while (q.length) { const u = q.pop(); memb.push(u); const a = Math.max(0.5, PROV[u].ar); ar += a; sx += PROV[u].x * a; sy += PROV[u].y * a; x0 = Math.min(x0, PB[u][0]); x1 = Math.max(x1, PB[u][2]); for (const v of PROV[u].nb) if (!seen[v] && S.P[v].c === c) { seen[v] = 1; q.push(v); } }
    const b = best.get(c); if (!b || ar > b.ar) best.set(c, { c, ar, x: sx / ar, y: sy / ar, w: x1 - x0 });
  }
  labels = [...best.values()].map(l => Object.assign(l, { t: cn(l.c).toUpperCase() })).sort((a, b) => b.ar - a.ar);
}

// =============== camera & canvas ===============
const cv = $('map'), ctx = cv.getContext('2d');
const hit = document.createElement('canvas').getContext('2d');
let W = 0, H = 0, DPR = 1;
const cam = { x: 10, y: -25, z: 3 };
function resize() { DPR = Math.min(2, window.devicePixelRatio || 1); W = window.innerWidth; H = window.innerHeight; cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px'; clampCam(); }
const minZ = () => Math.max(Math.min(W / 370, H / 175), 0.8);
function clampCam() { cam.z = clamp(cam.z, minZ(), 60); cam.x = clamp(cam.x, WBB[0] + 10, WBB[2] - 10); cam.y = clamp(cam.y, WBB[1] + 10, WBB[3] - 5); }
const toW = (sx, sy) => [(sx - W / 2) / cam.z + cam.x, (sy - H / 2) / cam.z + cam.y];
const toS = (wx, wy) => [(wx - cam.x) * cam.z + W / 2, (wy - cam.y) * cam.z + H / 2];
function pickProv(sx, sy) {
  const [wx, wy] = toW(sx, sy);
  for (let i = 0; i < NP; i++) { const b = PB[i]; if (wx < b[0] || wx > b[2] || wy < b[1] || wy > b[3]) continue; if (hit.isPointInPath(PP[i], wx, wy, 'evenodd')) return i; }
  return -1;
}
let camAnim = null, camMoving = false, lastWheel = -1e9;
function homeZoom(c) { const ar = CTRY[c].provs.reduce((s, i) => s + PROV[i].ar, 0); return clamp(Math.min(W, H) / (Math.sqrt(ar) * 4.2 + 14), minZ(), 16); }
function viewCenter() { // middle of the part of the map not hidden behind panels
  const ov = $('ov'), side = ov.classList.contains('show') && ov.classList.contains('side');
  if (W < 760) { const sheet = side || $('left').classList.contains('open') || $('right').classList.contains('show'); return [W / 2, sheet ? (50 + H * 0.44) / 2 : H / 2]; }
  const l = side || $('left').style.display !== 'none' && PHASE !== 'menu' ? 340 : 0, r = $('right').classList.contains('show') ? 320 : 0;
  return [(l + W - r) / 2, (50 + H) / 2];
}
function flyTo(p, z) { const P = PROV[p]; const z1 = z || Math.max(cam.z, 7); const [vx, vy] = viewCenter(); camAnim = { x0: cam.x, y0: cam.y, z0: cam.z, x1: P.x - (vx - W / 2) / z1, y1: P.y - (vy - H / 2) / z1, z1, t: 0 }; }

// =============== effects ===============
const FX = [], FLOAT = [], RINGS = [];
let shakeT = 0, shakeM = 0;
function shake(m, t) { shakeM = Math.max(shakeM, m); shakeT = Math.max(shakeT, t || 0.5); }
function boomAt(p, big) { const P = PROV[p]; for (let k = 0; k < (big ? 10 : 4); k++) FX.push({ x: P.x + (Math.random() - 0.5) * 2.5, y: P.y + (Math.random() - 0.5) * 2, t: -Math.random() * 0.3, life: 0.6 + Math.random() * 0.5, r: 4 + Math.random() * (big ? 14 : 8) }); }
function floatAt(p, txt, col) { const P = PROV[p]; FLOAT.push({ x: P.x, y: P.y, txt, col: col || '#ffe08a', t: 0 }); }
function ringAt(p, col) { RINGS.push({ p, col, t: 0 }); }
function banner(t1, t2, col) { const b = $('banner'); b.innerHTML = `<div class="b1" style="color:${col || '#fff'}">${esc(t1)}</div>${t2 ? `<div class="b2">${esc(t2)}</div>` : ''}`; b.style.display = 'none'; void b.offsetWidth; b.style.display = 'block'; clearTimeout(banner.t); banner.at = performance.now(); banner.t = setTimeout(() => b.style.display = 'none', 2700); }
let toastT = null;
function toast(t, bad) { const e = $('toast'); e.textContent = t; e.className = 'show' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => e.className = '', 2600); if (bad) SFX.bad(); }
const NEWS = [];
function feed(t, cls) { const f = $('feed'); for (const o of f.children) if (o.dataset.t === t) { const n = (+o.dataset.n || 1) + 1; o.dataset.n = n; o.textContent = t + ' ×' + n; o.style.opacity = 1; return; } const d = document.createElement('div'); d.dataset.t = t; d.textContent = t; if (cls) d.className = cls; f.prepend(d); while (f.children.length > 4) f.lastChild.remove(); setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 700); }, 6500); }

// =============== rendering ===============
let hoverP = -1, lastT = performance.now(), STACKS = [], drag = null;
const SM = new Map();
const patCache = new Map();
function stripes(col) { let p = patCache.get(col); if (p) return p; const c = document.createElement('canvas'); c.width = c.height = 12; const x = c.getContext('2d'); x.strokeStyle = col; x.lineWidth = 4; x.beginPath(); for (let k = -12; k < 24; k += 8) { x.moveTo(k, 12); x.lineTo(k + 12, 0); } x.stroke(); p = bctx.createPattern(c, 'repeat'); patCache.set(col, p); return p; }
function provFill(i) {
  const p = S.P[i]; const c = p.c;
  if (MAPMODE === 2) return TCOL[PROV[i].t];
  if (MAPMODE === 1) { const C = S.C[c]; let f = C.fac >= 0 ? S.F.find(x => x.id === C.fac) : null; if (!f && C.ovl >= 0) { const O = S.C[C.ovl]; f = O.fac >= 0 ? S.F.find(x => x.id === O.fac) : null; if (!f) return shade(CTRY[C.ovl].col, 0.3); } return f ? shade(f.col, PSH[i] * 0.5 - 0.15) : (c === ME ? '#d9d2b6' : shade('#6c7a88', PSH[i])); }
  return fillOf(CTRY[c].col, i);
}
const base = document.createElement('canvas'), bctx = base.getContext('2d'); let baseKey = '';
function drawBase(z, px, vis) {
  if (base.width !== W * DPR || base.height !== H * DPR) { base.width = W * DPR; base.height = H * DPR; }
  const c = bctx; c.setTransform(DPR, 0, 0, DPR, 0, 0);
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0e2235'); g.addColorStop(1, '#0a1a2a'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.setTransform(z * DPR, 0, 0, z * DPR, (W / 2 - cam.x * z) * DPR, (H / 2 - cam.y * z) * DPR);
  c.strokeStyle = 'rgba(140,190,230,.07)'; c.lineWidth = px; c.beginPath();
  for (let lon = -180; lon <= 195; lon += 15) { c.moveTo(lon, WBB[1] - 10); c.lineTo(lon, WBB[3] + 10); }
  for (let lat = -60; lat <= 80; lat += 15) { const y = -1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * Math.PI / 180)) * 180 / Math.PI; c.moveTo(WBB[0] - 10, y); c.lineTo(WBB[2] + 10, y); }
  c.stroke();
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (landGlow && !camMoving) { c.strokeStyle = 'rgba(120,190,235,.10)'; c.lineWidth = 9 * px; c.stroke(landGlow); c.strokeStyle = 'rgba(150,210,245,.14)'; c.lineWidth = 4 * px; c.stroke(landGlow); }
  for (let i = 0; i < NP; i++) {
    if (!vis(i)) continue;
    c.fillStyle = provFill(i); c.fill(PP[i], 'evenodd');
    const p = S.P[i];
    if (p.c !== p.o && MAPMODE === 0) { const pat = stripes(shade(CTRY[p.o].col, -0.15)); pat.setTransform(new DOMMatrix().scale(px * 1.2)); c.fillStyle = pat; c.globalAlpha = 0.65; c.fill(PP[i], 'evenodd'); c.globalAlpha = 1; }
  }
  c.strokeStyle = 'rgba(15,25,35,.32)'; c.lineWidth = 0.8 * px; c.stroke(provLines);
  if (oldBorders && z > 2.2 && !camMoving) { c.setLineDash([3 * px, 3 * px]); c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = px; c.stroke(oldBorders); c.setLineDash([]); }
  c.strokeStyle = 'rgba(12,18,26,.9)'; c.lineWidth = Math.max(1.6, z * 0.12) * px; c.stroke(ownerLines);
  c.strokeStyle = 'rgba(8,16,26,.95)'; c.lineWidth = 1.3 * px; c.stroke(coastLines);
  // screen space: labels, capitals, buildings
  c.setTransform(DPR, 0, 0, DPR, 0, 0); c.textAlign = 'center'; c.textBaseline = 'middle';
  if (z > 3.2) {
    for (let i = 0; i < NP; i++) {
      if (!vis(i)) continue; const P = PROV[i], p = S.P[i]; const [x, y] = toS(P.x, P.y);
      const isCap = S.C[p.o] && S.C[p.o].cap === i;
      if (isCap) { c.font = `${Math.min(16, 6 + z)}px system-ui`; c.fillStyle = '#ffd34d'; c.fillText('★', x, y - 1); }
      else { c.fillStyle = 'rgba(20,25,30,.6)'; c.beginPath(); c.arc(x, y, 2, 0, 7); c.fill(); }
    }
  }
  const placed = [];
  for (const l of labels) {
    let fs = Math.sqrt(l.ar) * z * 0.3; const maxByW = l.w * z * 1.05 / (l.t.length * 0.68); fs = Math.min(fs, maxByW, 34);
    if (fs < 8.5) continue; const [x, y] = toS(l.x, l.y); if (x < -200 || x > W + 200 || y < -50 || y > H + 50) continue;
    const hw = l.t.length * fs * 0.36, hh = fs * 0.55; if (placed.some(q => Math.abs(q[0] - x) < q[2] + hw && Math.abs(q[1] - y) < q[3] + hh)) continue; placed.push([x, y, hw, hh]);
    c.font = `900 ${fs.toFixed(1)}px "Trebuchet MS",system-ui,sans-serif`; c.lineWidth = Math.max(2, fs / 6); c.strokeStyle = 'rgba(10,16,24,.55)'; c.strokeText(l.t, x, y); c.fillStyle = l.c === ME ? '#fff6dd' : 'rgba(255,255,255,.88)'; c.fillText(l.t, x, y);
  }
  if (z > 3.2) { // names and buildings go on top of the country labels
    for (let i = 0; i < NP; i++) {
      if (!vis(i)) continue; const P = PROV[i], p = S.P[i]; const [x, y] = toS(P.x, P.y);
      if (z > 11) { c.font = '700 11px "Trebuchet MS",system-ui'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.6)'; c.strokeText(P.n, x, y + 13); c.fillStyle = '#fff'; c.fillText(P.n, x, y + 13); }
      if ((p.o === ME && z > 5) || z > 18) { let t = ''; if (p.f) t += '🏭' + (p.f > 1 ? p.f : ''); if (p.b) t += '⛺' + (p.b > 1 ? p.b : ''); if (p.k) t += '🧱' + (p.k > 1 ? p.k : ''); if (p.q) t += '🚧'; if (t) { c.font = '10px system-ui'; c.fillStyle = '#fff'; c.fillText(t, x, y - 13); } }
    }
  }
}
function render(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  if (camAnim) { camAnim.t = Math.min(1, camAnim.t + dt * 2.2); const e = 1 - Math.pow(1 - camAnim.t, 3); cam.x = camAnim.x0 + (camAnim.x1 - camAnim.x0) * e; cam.y = camAnim.y0 + (camAnim.y1 - camAnim.y0) * e; cam.z = camAnim.z0 + (camAnim.z1 - camAnim.z0) * e; clampCam(); if (camAnim.t >= 1) camAnim = null; }
  const z = cam.z;
  let sx = 0, sy = 0; if (shakeT > 0) { shakeT -= dt; sx = (Math.random() - 0.5) * shakeM * 2; sy = (Math.random() - 0.5) * shakeM * 2; if (shakeT <= 0) shakeM = 0; }
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const bg = () => { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0e2235'); g.addColorStop(1, '#0a1a2a'); return g; };
  if (!S) { ctx.fillStyle = bg(); ctx.fillRect(0, 0, W, H); return; }
  const px = 1 / z;
  const [vx0, vy0] = toW(-40, -40), [vx1, vy1] = toW(W + 40, H + 40);
  const vis = i => { const b = PB[i]; return !(b[2] < vx0 || b[0] > vx1 || b[3] < vy0 || b[1] > vy1); };
  camMoving = !!(camAnim || pinch || (drag && drag.moved && (drag.kind === 'pan' || drag.kind === 'rclick'))) || now - lastWheel < 160; // skip the pricey glow while the camera moves
  const key = `${camMoving}${cam.x.toFixed(4)},${cam.y.toFixed(4)},${z.toFixed(5)},${W},${H},${DPR},${MAPMODE},${ME},${!!landGlow},${!!oldBorders},${ownKey},${bldKey},${MAPMODE === 1 ? S.C.map(c => c.fac + '.' + c.ovl).join() : ''}`;
  if (key !== baseKey) { baseKey = key; drawBase(z, px, vis); }
  if (sx || sy) { ctx.fillStyle = bg(); ctx.fillRect(0, 0, W, H); }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(base, sx * DPR, sy * DPR);
  const tx = (W / 2 - cam.x * z + sx) * DPR, ty = (H / 2 - cam.y * z + sy) * DPR;
  ctx.setTransform(z * DPR, 0, 0, z * DPR, tx, ty);
  const pulse = 0.5 + 0.5 * Math.sin(now / 180);
  for (const b of S.B) { if (!vis(b[0])) continue; ctx.fillStyle = `rgba(255,60,40,${0.12 + 0.2 * pulse})`; ctx.fill(PP[b[0]], 'evenodd'); }
  if (viewC >= 0 || pickC >= 0) { const c = pickC >= 0 ? pickC : viewC; ctx.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < NP; i++) if (S.P[i].c === c && vis(i)) ctx.fill(PP[i], 'evenodd'); }
  if (hoverP >= 0) { ctx.fillStyle = 'rgba(255,255,255,.13)'; ctx.fill(PP[hoverP], 'evenodd'); }
  if (selProv >= 0) { ctx.strokeStyle = '#ffb43a'; ctx.lineWidth = 3 * px; ctx.lineJoin = 'round'; ctx.stroke(PP[selProv]); }
  ctx.setTransform(DPR, 0, 0, DPR, sx * DPR, sy * DPR);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  drawDivisions(now, dt);
  // battles
  for (const b of S.B) {
    const P = PROV[b[0]]; const [x, y] = toS(P.x, P.y); if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
    const r = 11 + 3 * pulse; ctx.fillStyle = 'rgba(180,20,20,.85)'; ctx.beginPath(); ctx.arc(x + 16, y - 16, r, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.font = '13px system-ui'; ctx.fillStyle = '#fff'; ctx.fillText('⚔', x + 16, y - 15);
    const tot = b[5] + b[6] || 1; ctx.fillStyle = CTRY[b[2]].col; ctx.fillRect(x + 2, y - 2, 28, 4); ctx.fillStyle = CTRY[b[1]].col; ctx.fillRect(x + 2, y - 2, 28 * b[5] / tot, 4); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(x + 2, y - 2, 28, 4);
    if (Math.random() < dt * 3 && z > 1.5) boomAt(b[0], false);
  }
  // fx
  for (let k = FX.length - 1; k >= 0; k--) { const f = FX[k]; f.t += dt; if (f.t > f.life) { FX.splice(k, 1); continue; } if (f.t < 0) continue; const [x, y] = toS(f.x, f.y); const a = f.t / f.life; const r = f.r * (0.4 + a * 1.4); ctx.fillStyle = a < 0.25 ? `rgba(255,${200 - a * 400},60,${1 - a})` : `rgba(70,70,70,${0.6 * (1 - a)})`; ctx.beginPath(); ctx.arc(x, y - a * 8, r, 0, 7); ctx.fill(); }
  for (let k = RINGS.length - 1; k >= 0; k--) { const f = RINGS[k]; f.t += dt; if (f.t > 1) { RINGS.splice(k, 1); continue; } const P = PROV[f.p]; const [x, y] = toS(P.x, P.y); ctx.strokeStyle = f.col; ctx.globalAlpha = 1 - f.t; ctx.lineWidth = 4 * (1 - f.t) + 1; ctx.beginPath(); ctx.arc(x, y, 6 + f.t * 46, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
  ctx.font = '900 14px "Trebuchet MS",system-ui';
  for (let k = FLOAT.length - 1; k >= 0; k--) { const f = FLOAT[k]; f.t += dt; if (f.t > 1.6) { FLOAT.splice(k, 1); continue; } const [x, y] = toS(f.x, f.y); ctx.globalAlpha = Math.min(1, 2 * (1.6 - f.t)); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.strokeText(f.txt, x, y - 20 - f.t * 26); ctx.fillStyle = f.col; ctx.fillText(f.txt, x, y - 20 - f.t * 26); ctx.globalAlpha = 1; }
  // drag visuals
  if (drag && drag.kind === 'order' && drag.moved) { const [x0, y0] = drag.from; ctx.strokeStyle = '#ffb43a'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.lineDashOffset = -now / 30; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(drag.x, drag.y); ctx.stroke(); ctx.setLineDash([]); arrowHead(x0, y0, drag.x, drag.y, '#ffb43a'); }
  if (drag && drag.kind === 'box' && drag.moved) { ctx.strokeStyle = '#ffb43a'; ctx.fillStyle = 'rgba(255,180,58,.12)'; ctx.lineWidth = 1.5; const x = Math.min(drag.sx, drag.x), y = Math.min(drag.sy, drag.y), w = Math.abs(drag.x - drag.sx), h = Math.abs(drag.y - drag.sy); ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); }
}
function arrowHead(x0, y0, x1, y1, col) { const a = Math.atan2(y1 - y0, x1 - x0); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - 11 * Math.cos(a - 0.45), y1 - 11 * Math.sin(a - 0.45)); ctx.lineTo(x1 - 11 * Math.cos(a + 0.45), y1 - 11 * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill(); }
function wrapX(ax, bx) { if (bx - ax > 180) return bx - 360; if (ax - bx > 180) return bx + 360; return bx; }
function drawDivisions(now, dt) {
  const z = cam.z; const k = 1 - Math.exp(-dt * 7);
  const groups = new Map(); const live = new Set();
  for (const d of S.D) {
    live.add(d.id); const A = PROV[d.p]; let wx = A.x, wy = A.y, key;
    if (d.eng >= 0) { const B = PROV[d.eng]; const bx = wrapX(A.x, B.x); wx = A.x + (bx - A.x) * 0.3; wy = A.y + (B.y - A.y) * 0.3; key = d.o + 'e' + d.p + '>' + d.eng; }
    else if (d.path.length && d.pr > 0) { const B = PROV[d.path[0]]; const bx = wrapX(A.x, B.x); wx = A.x + (bx - A.x) * d.pr; wy = A.y + (B.y - A.y) * d.pr; key = d.o + 'm' + d.p + '>' + d.path[0]; }
    else key = d.o + 's' + d.p;
    let sm = SM.get(d.id); if (!sm || Math.abs(sm.x - wx) > 40) { sm = { x: wx, y: wy }; SM.set(d.id, sm); } else { sm.x += (wx - sm.x) * k; sm.y += (wy - sm.y) * k; }
    let g = groups.get(key); if (!g) { g = { key, o: d.o, p: d.p, st: key.includes('s'), ds: [], x: 0, y: 0 }; groups.set(key, g); } g.ds.push(d); g.x += sm.x; g.y += sm.y;
  }
  if (SM.size > live.size + 50) for (const id of SM.keys()) if (!live.has(id)) SM.delete(id);
  const s = clamp(0.62 + z * 0.045, 0.62, 1.05); const w = 30 * s, h = 18 * s;
  const byProv = new Map();
  for (const g of groups.values()) { g.x /= g.ds.length; g.y /= g.ds.length; if (g.st) { if (!byProv.has(g.p)) byProv.set(g.p, []); byProv.get(g.p).push(g); } }
  for (const arr of byProv.values()) if (arr.length > 1) { arr.sort((a, b) => (a.o === ME) - (b.o === ME)); arr.forEach((g, i) => g.off = (i - (arr.length - 1) / 2) * (w + 3)); }
  // my paths
  ctx.setLineDash([6, 5]); ctx.lineDashOffset = -now / 40; const drawn = new Set();
  for (const d of S.D) {
    if (d.o !== ME || !d.path.length) continue; const sel = SEL.has(d.id); if (!sel && z < 2) continue;
    const pk = d.path.join(',') + (sel ? 's' : ''); if (drawn.has(pk)) continue; drawn.add(pk);
    const sm = SM.get(d.id); let [x0, y0] = toS(sm.x, sm.y); ctx.strokeStyle = sel ? 'rgba(255,190,70,.95)' : 'rgba(255,255,255,.4)'; ctx.lineWidth = sel ? 2.5 : 1.5;
    ctx.beginPath(); ctx.moveTo(x0, y0); let px0 = x0, py0 = y0, lx = sm.x;
    for (const q of d.path) { const P = PROV[q]; const qx = wrapX(lx, P.x); lx = qx; const [x, y] = toS(qx, P.y); ctx.lineTo(x, y); px0 = x0; py0 = y0; x0 = x; y0 = y; }
    ctx.stroke(); ctx.setLineDash([]); arrowHead(px0, py0, x0, y0, sel ? '#ffbe46' : 'rgba(255,255,255,.5)'); ctx.setLineDash([6, 5]);
  }
  ctx.setLineDash([]);
  STACKS = [];
  const list = [...groups.values()].sort((a, b) => (a.o === ME) - (b.o === ME));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const g of list) {
    let [x, y] = toS(g.x, g.y); x += g.off || 0; y -= 2;
    if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
    const mine = g.o === ME, enemy = ME >= 0 && BL.atWar(ME, g.o), ally = ME >= 0 && !mine && BL.allied(ME, g.o);
    if (!mine && !enemy && !g.key.includes('e') && z < 10 && !(ally && z > 4.5)) continue;
    const cnt = { inf: 0, art: 0, tank: 0 }; let str = 0; for (const d of g.ds) { cnt[d.t]++; str += d.s; } str /= g.ds.length;
    const main = cnt.tank >= cnt.inf && cnt.tank >= cnt.art ? 'tank' : cnt.art > cnt.inf ? 'art' : 'inf';
    const sel = mine && g.ds.every(d => SEL.has(d.id));
    const x0 = x - w / 2, y0 = y - h / 2;
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(x0 + 1.5, y0 + 2, w, h);
    if (sel) { ctx.fillStyle = '#ffb43a'; ctx.fillRect(x0 - 3, y0 - 3, w + 6, h + 6); }
    ctx.fillStyle = shade(CTRY[g.o].col, -0.1); ctx.fillRect(x0, y0, w, h);
    ctx.lineWidth = mine ? 2 : 1.3; ctx.strokeStyle = mine ? '#fff' : enemy ? '#ff4040' : ally ? '#5be37f' : 'rgba(0,0,0,.7)'; ctx.strokeRect(x0, y0, w, h);
    // icon box
    const ix = x0 + 3 * s, iy = y0 + 3 * s, iw = 11 * s, ih = h - 6 * s;
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(ix, iy, iw, ih); ctx.strokeStyle = '#122'; ctx.lineWidth = 1; ctx.beginPath();
    if (main === 'inf') { ctx.moveTo(ix, iy); ctx.lineTo(ix + iw, iy + ih); ctx.moveTo(ix + iw, iy); ctx.lineTo(ix, iy + ih); ctx.stroke(); }
    else if (main === 'tank') { ctx.ellipse(ix + iw / 2, iy + ih / 2, iw * 0.36, ih * 0.3, 0, 0, 7); ctx.stroke(); }
    else { ctx.fillStyle = '#122'; ctx.arc(ix + iw / 2, iy + ih / 2, ih * 0.22, 0, 7); ctx.fill(); }
    ctx.font = `900 ${Math.round(12 * s)}px "Trebuchet MS",system-ui`; ctx.fillStyle = '#fff'; ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.strokeText(String(g.ds.length), x0 + w * 0.69, y + 0.5); ctx.fillText(String(g.ds.length), x0 + w * 0.69, y + 0.5);
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x0, y0 + h + 1, w, 3); ctx.fillStyle = str > 66 ? '#5be37f' : str > 33 ? '#ffc23a' : '#ff5050'; ctx.fillRect(x0, y0 + h + 1, w * str / 100, 3);
    if (g.key.includes('e')) { ctx.fillStyle = '#ff4040'; ctx.font = '11px system-ui'; ctx.fillText('💥', x0 + w + 6, y0); }
    STACKS.push({ x0: x0 - 3, y0: y0 - 3, x1: x0 + w + 3, y1: y0 + h + 6, g });
  }
}

// =============== input ===============
const ptrs = new Map(); let pinch = null;
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  SFX.unlock(); if (e.pointerType === 'mouse' || e.pointerType === 'touch') KB = false; cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  camAnim = null;
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; drag = null; return; }
  const st = stackAt(e.clientX, e.clientY);
  let kind = 'pan';
  if (e.button === 2) kind = 'rclick';
  else if (e.shiftKey && ME >= 0) kind = 'box';
  else if (st && st.g.o === ME && PHASE === 'play') kind = 'order';
  drag = { kind, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false, st, from: st ? [(st.x0 + st.x1) / 2, (st.y0 + st.y1) / 2] : null, shift: e.shiftKey };
});
cv.addEventListener('pointermove', e => {
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); zoomAt(pinch.cx, pinch.cy, pinch.z * d / pinch.d / cam.z); return; }
  if (!drag) { if (e.pointerType === 'mouse') { const p = pickProv(e.clientX, e.clientY); hoverP = p; const st = stackAt(e.clientX, e.clientY); cv.className = st && st.g.o === ME ? '' : SEL.size ? 'aim' : ''; cv.style.cursor = st && st.g.o === ME ? 'pointer' : ''; showHover(p, e.clientX, e.clientY); } return; }
  drag.x = e.clientX; drag.y = e.clientY;
  if (!drag.moved && Math.hypot(drag.x - drag.sx, drag.y - drag.sy) > 7) drag.moved = true;
  if (!drag.moved) return;
  if (drag.kind === 'pan' || drag.kind === 'rclick') { cv.className = 'drag'; cam.x = drag.cx - (drag.x - drag.sx) / cam.z; cam.y = drag.cy - (drag.y - drag.sy) / cam.z; clampCam(); }
  else if (drag.kind === 'order') hoverP = pickProv(drag.x, drag.y);
});
function endPtr(e) {
  ptrs.delete(e.pointerId); if (pinch) { if (ptrs.size < 2) pinch = null; drag = null; return; }
  const d = drag; drag = null; cv.className = SEL.size ? 'aim' : '';
  if (!d) return;
  if (d.kind === 'rclick' && !d.moved) { if (SEL.size && PHASE === 'play') { const p = pickProv(d.x, d.y); if (p >= 0) orderMove(p); } else clickAt(d.x, d.y, false); return; }
  if (!d.moved) { clickAt(d.x, d.y, d.shift); return; }
  if (d.kind === 'order') { const p = pickProv(d.x, d.y); if (p >= 0) { SEL.clear(); d.st.g.ds.forEach(x => SEL.add(x.id)); orderMove(p); } return; }
  if (d.kind === 'box') { const x0 = Math.min(d.sx, d.x), x1 = Math.max(d.sx, d.x), y0 = Math.min(d.sy, d.y), y1 = Math.max(d.sy, d.y); SEL.clear(); for (const s of STACKS) { const cx = (s.x0 + s.x1) / 2, cy = (s.y0 + s.y1) / 2; if (s.g.o === ME && cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) s.g.ds.forEach(x => SEL.add(x.id)); } if (SEL.size) SFX.select(); refreshUI(true); }
}
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('pointerleave', () => { if (!drag) { hoverP = -1; $('hint').style.display = 'none'; } });
cv.addEventListener('wheel', e => { e.preventDefault(); camAnim = null; lastWheel = performance.now(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0016)); }, { passive: false });
function zoomAt(sx, sy, f) { const [wx, wy] = toW(sx, sy); cam.z = clamp(cam.z * f, minZ(), 60); cam.x = wx - (sx - W / 2) / cam.z; cam.y = wy - (sy - H / 2) / cam.z; clampCam(); }
function stackAt(x, y) { for (let i = STACKS.length - 1; i >= 0; i--) { const s = STACKS[i]; if (x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1) return s; } return null; }
function showHover(p, x, y) {
  const h = $('hint'); if (p < 0 || !S || W < 760) { h.style.display = 'none'; return; }
  const P = PROV[p], s = S.P[p]; const own = s.o !== s.c ? ` (occupied, owned by ${cn(s.o)})` : '';
  h.textContent = `${P.n}, ${cn(s.c)}${own} · ${TERR[P.t].n}${SEL.size && PHASE === 'play' ? ' · click to send troops' : ''}`; h.style.display = 'block';
}
function clickAt(x, y, shift) {
  if (!S) return;
  const st = stackAt(x, y);
  if (PHASE === 'play' && st && st.g.o === ME) {
    if (shift) { const all = st.g.ds.every(d => SEL.has(d.id)); st.g.ds.forEach(d => all ? SEL.delete(d.id) : SEL.add(d.id)); }
    else { SEL.clear(); st.g.ds.forEach(d => SEL.add(d.id)); }
    SFX.select(); selProv = -1; if (W >= 760 || TAB === 'army') openTab('army'); refreshUI(true); return;
  }
  const p = pickProv(x, y);
  if (PHASE === 'pick' || (PHASE === 'lobby') || (PHASE === 'play' && ME < 0)) { if (p >= 0) { pickC = S.P[p].c; SFX.click(); onPick(pickC); } return; }
  if (PHASE !== 'play' && PHASE !== 'over') return;
  if (p < 0) { SEL.clear(); selProv = -1; viewC = -1; closeRight(); refreshUI(true); return; }
  if (SEL.size && ME >= 0 && PHASE === 'play') { orderMove(p); return; }
  SFX.click(); selProv = p;
  const c = S.P[p].c;
  if (c === ME || S.P[p].o === ME) { viewC = -1; closeRight(); openTab('eco'); }
  else { viewC = c; openRight(); }
  refreshUI(true);
}
function orderMove(p) {
  const ids = [...SEL]; if (!ids.length) return;
  if (!BL.canEnter(ME, p)) { const c = S.P[p].c; toast(`You are not at war with ${cn(c)}. Justify and declare first.`, true); selProv = p; viewC = c; openRight(); refreshUI(true); return; }
  cmd('move', ids, p).then(r => { if (!r) { SFX.order(); ringAt(p, '#ffb43a'); } });
}
// keyboard play: a crosshair in the middle of the visible map stands in for the pointer
let KB = false, kbIdx = -1;
function kbPoint() { return viewCenter(); }
function kbHover() { const [x, y] = kbPoint(); hoverP = pickProv(x, y); showHover(hoverP, x, y + 26); }
function drawReticle() {
  if (!KB || !S) return; const [x, y] = kbPoint();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.55)';
  ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = '#ffbe46'; ctx.beginPath(); ctx.arc(x, y, 13, 0, 7);
  for (const [a, b, c, d] of [[-21, 0, -7, 0], [7, 0, 21, 0], [0, -21, 0, -7], [0, 7, 0, 21]]) { ctx.moveTo(x + a, y + b); ctx.lineTo(x + c, y + d); }
  ctx.stroke();
}
function kbNextArmy(dir) {
  if (!S || ME < 0 || PHASE !== 'play') return;
  const ps = [...new Set(S.D.filter(d => d.o === ME).map(d => d.p))].sort((a, b) => a - b); if (!ps.length) { toast('You have no armies right now', true); return; }
  kbIdx = ((kbIdx + dir) % ps.length + ps.length) % ps.length; const p = ps[kbIdx];
  SEL.clear(); S.D.forEach(d => { if (d.o === ME && d.p === p) SEL.add(d.id); });
  KB = true; flyTo(p, Math.max(cam.z, 6)); SFX.select(); selProv = -1; if (W >= 760 || TAB === 'army') openTab('army'); refreshUI(true);
}
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
  const pan = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (pan && S) { e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); camAnim = null; KB = true; const st = (e.repeat ? 70 : 55) / cam.z; cam.x += pan[0] * st; cam.y += pan[1] * st; clampCam(); kbHover(); return; }
  if ((e.key === '+' || e.key === '=') && S) { const [x, y] = kbPoint(); KB = true; camAnim = null; zoomAt(x, y, 1.3); kbHover(); return; }
  if ((e.key === '-' || e.key === '_') && S) { const [x, y] = kbPoint(); KB = true; camAnim = null; zoomAt(x, y, 1 / 1.3); kbHover(); return; }
  if (e.key === 'Enter' && S && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') { e.preventDefault(); if (!KB) { KB = true; kbHover(); return; } const [x, y] = kbPoint(); const [wx, wy] = toW(x, y); SFX.unlock(); clickAt(x, y, e.shiftKey);
    // panels may open and shift the crosshair: keep it over the same spot of the map
    const [nx, ny] = kbPoint(); if (!camAnim && (nx !== x || ny !== y)) { cam.x = wx - (nx - W / 2) / cam.z; cam.y = wy - (ny - H / 2) / cam.z; clampCam(); }
    kbHover(); return; }
  if (e.key === 'Tab' && S && ME >= 0 && PHASE === 'play' && !$('ov').innerHTML) { e.preventDefault(); kbNextArmy(e.shiftKey ? -1 : 1); return; }
  if ((e.key === 'a' || e.key === 'A') && S && ME >= 0 && PHASE === 'play') { SEL.clear(); S.D.forEach(d => { if (d.o === ME) SEL.add(d.id); }); SFX.select(); KB = true; if (W >= 760 || TAB === 'army') openTab('army'); refreshUI(true); return; }
  if ((e.key === 'h' || e.key === 'H') && S && ME >= 0) { KB = true; flyTo(S.C[ME].cap, homeZoom(ME)); return; }
  if (e.code === 'Space') { e.preventDefault(); setSpeed(S && S.pa ? (S.spd || 1) : 0); }
  else if (e.key === '1' || e.key === '2' || e.key === '3') setSpeed(+e.key);
  else if (e.key === 'Escape') { SEL.clear(); selProv = -1; viewC = -1; closeRight(); closeOv(true); refreshUI(true); }
});
window.addEventListener('resize', () => { resize(); refreshUI(true); });

// =============== commands ===============
let rid = 0; const pendingRes = new Map();
function cmd(name, ...args) {
  if (!S || ME < 0) return Promise.resolve('No nation');
  if (HOST) { const r = BL.command(ME, name, args); afterCmd(r); drainEvents(); return Promise.resolve(r); }
  const id = ++rid; net.send('c', { pid: PID, n: name, a: args, r: id });
  return new Promise(res => { pendingRes.set(id, res); setTimeout(() => { if (pendingRes.has(id)) { pendingRes.delete(id); res(null); } }, 1500); });
}
function afterCmd(r) { if (!r) return; if (r === 'REFUSED') toast('They read your offer and said "lol no".', true); else toast(r, true); }
function setSpeed(n) {
  if (!S || PHASE !== 'play') return;
  if (MODE === 'online' && !HOST) { toast('The host controls the clock'); return; }
  if (n === 0) S.pa = 1; else { S.pa = 0; S.spd = n; }
  SFX.click(); refreshUI(true);
}

// =============== events ===============
function drainEvents() { if (!S || !S.ev.length) return; const evs = S.ev.splice(0); if (MODE === 'online' && HOST) net.queueEv(evs); evs.forEach(onEvent); }
const involves = (arr) => arr.includes(ME);
let lastKillFx = 0;
function onEvent(e) {
  if (!S) return;
  const mine = e.c === ME;
  switch (e.k) {
    case 'news': {
      const rel = e.c.includes(ME) || (ME >= 0 && e.c.some(c => S.C[c] && S.C[c].hum && c !== ME));
      NEWS.unshift({ t: e.t, d: S.day, me: e.c.includes(ME) }); if (NEWS.length > 40) NEWS.pop();
      if (rel || (e.big && cam.z < 4 && Math.random() < 0.5)) feed(e.t, e.v && e.v.includes(ME) ? 'bad' : e.c.includes(ME) ? 'big' : '');
      break;
    }
    case 'war': { const w = S.W.find(x => x.id === e.id); if (w && (w.a.includes(ME) || w.d.includes(ME))) { banner('WAR!', w.n, '#ff5a5a'); SFX.war(); shake(7, 0.7); } break; }
    case 'join': { const w = S.W.find(x => x.id === e.id); if (w && (w.a.includes(ME) || w.d.includes(ME)) && e.c !== ME) feed(`${cn(e.c)} joined ${w.n}.`, 'big'); break; }
    case 'cap': { const P = PROV[e.p]; ringAt(e.p, CTRY[e.c].col); if (e.by === ME || e.c === ME) { SFX.capture(); floatAt(e.p, 'Captured!', '#9dffb5'); } else if (e.o === ME) { SFX.lost(); floatAt(e.p, 'Lost ' + P.n, '#ff8a8a'); } break; }
    case 'capfall': if (e.c === ME) { banner('CAPITAL FALLEN', `${PROV[e.p].n} is gone. War support tanked.`, '#ff5a5a'); shake(10, 0.9); SFX.lose(); } else if (e.by === ME) { banner('CAPITAL TAKEN', `${PROV[e.p].n} is yours. Their morale is cooked.`, '#ffd34d'); shake(6, 0.6); SFX.win(); } break;
    case 'capit': if (e.c === ME) { banner('CAPITULATED', 'Your government folded like a lawn chair.', '#ff5a5a'); SFX.lose(); shake(10, 1); } else if (e.by === ME) { banner('THEY FOLDED', `${cn(e.c)} capitulated. Name your terms.`, '#ffd34d'); SFX.win(); shake(6, 0.6); } else if (S.C[e.by] && S.C[e.by].hum) feed(`${cn(e.c)} capitulated to ${cn(e.by)}.`, 'big'); break;
    case 'peace': if (e.a === ME || e.b === ME) { SFX.peace(); banner('PEACE', e.kind === 'white' ? 'Everyone goes home. Awkward.' : e.a === ME ? 'Terms accepted. Nice.' : 'You signed. It stings.', '#9dffb5'); } break;
    case 'tech': if (mine) { SFX.tech(); toast('Researched: ' + TECH.find(t => t.id === e.id).n); } break;
    case 'build': if (mine) { SFX.build(); floatAt(e.p, '-$' + BL.bcost(ME, e.b), '#ffd34d'); } break;
    case 'built': if (mine) { SFX.done(); floatAt(e.p, BLD[e.b].e + ' ' + BLD[e.b].n + ' done', '#9dffb5'); } break;
    case 'recruit': if (mine) { SFX.recruit(); floatAt(e.p, 'Training ' + UT[e.t].n, '#cfe6ff'); } break;
    case 'trained': if (mine) { SFX.done(); floatAt(e.p, UT[e.t].e + ' ' + UT[e.t].n + ' ready', '#9dffb5'); } break;
    case 'claim': if (mine) { toast(`Claim ready: you can declare war on ${cn(e.t)}`); SFX.alarm(); } else if (e.t === ME) { feed(`${cn(e.c)} can now declare war on you. Gulp.`, 'bad'); SFX.alarm(); } break;
    case 'justify': if (e.t === ME) feed(`${cn(e.c)} is justifying war on you. Maybe make some friends.`, 'bad'); break;
    case 'kill': { const P = PROV[e.p]; const [x, y] = toS(P.x, P.y); if (x > 0 && x < W && y > 0 && y < H && cam.z > 1.4 && performance.now() - lastKillFx > 80) { lastKillFx = performance.now(); boomAt(e.p, true); } if (e.c === ME || e.by === ME) { SFX.boom(); if (e.c === ME) shake(3, 0.25); } break; }
    case 'retreat': if (e.c === ME) feed(`Your troops retreated from ${PROV[e.p].n}.`, 'bad'); break;
    case 'blocked': if (mine) toast('A division stopped: the road is closed now', true); break;
    case 'disengage': break;
    case 'refused': if (mine) toast(`${cn(e.t)} said no.`, true); break;
    case 'declined': if (e.t === ME) toast(`${cn(e.c)} declined your offer.`, true); break;
    case 'sent': if (mine) toast(`Offer sent to ${cn(e.t)}.`); break;
    case 'fjoin': if (mine) { toast('You joined a faction!'); SFX.peace(); } break;
    case 'dead': if (e.c === ME) { banner('ANNEXED', 'Your nation is now a fun fact.', '#ff5a5a'); SFX.lose(); if (MODE === 'online') setTimeout(() => { if (S && !S.over && PHASE === 'play' && S.C.findIndex(c => c.hum === PID && c.al) < 0) showSpectate(); }, 3000); } break;
    case 'over': break;
  }
  dirty = true;
}

// =============== UI ===============
let dirty = true, lastUI = 0;
const lastHTML = new WeakMap();
function setHTML(el, h) { if (lastHTML.get(el) !== h) { lastHTML.set(el, h); el.innerHTML = h; } }
function refreshUI(force) { dirty = true; if (force) uiTick(performance.now(), true); }
function openTab(t) { TAB = t; const L = $('left'); if (W < 760) { closeRight(); L.classList.add('open'); } refreshUI(true); }
function openRight() { $('right').classList.add('show'); if (W < 760) $('left').classList.remove('open'); }
function closeRight() { $('right').classList.remove('show'); }
document.querySelectorAll('#tabs button,#mobnav button').forEach(b => b.onclick = () => {
  SFX.click(); const t = b.dataset.tab;
  if (t === 'map') { $('left').classList.remove('open'); closeRight(); TAB = TAB === 'map' ? 'eco' : TAB; refreshUI(true); return; }
  if (W < 760 && TAB === t && $('left').classList.contains('open')) { $('left').classList.remove('open'); refreshUI(true); return; }
  openTab(t);
});
$('speed').onclick = e => { const b = e.target.closest('[data-sp]'); if (b) setSpeed(+b.dataset.sp); };
$('bMute').onclick = () => { MUTE = !MUTE; localStorage.setItem('bl_mute', MUTE ? '1' : '0'); $('bMute').textContent = MUTE ? '🔇' : '🔊'; if (!MUTE) SFX.click(); };
$('bMute').textContent = MUTE ? '🔇' : '🔊';
$('bMode').onclick = () => { MAPMODE = (MAPMODE + 1) % 3; SFX.click(); toast(['Political map', 'Faction map: who is friends with whom', 'Terrain map: mountains hurt attackers'][MAPMODE]); };
$('bHelp').onclick = () => { SFX.click(); showHelp(); };
$('bMenu').onclick = () => { SFX.click(); showGameMenu(); };
$('me').onclick = () => { if (ME >= 0) { flyTo(S.C[ME].cap, Math.max(cam.z, 4)); openTab('eco'); } };

let uiHold = false, holdT = null;
document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('#left,#right,#selbar')) { uiHold = true; clearTimeout(holdT); holdT = setTimeout(() => uiHold = false, 1500); } }, true);
document.addEventListener('pointerup', () => { clearTimeout(holdT); holdT = setTimeout(() => { uiHold = false; dirty = true; }, 60); }, true);
function uiTick(now, force) {
  if (uiHold && !force) return;
  if (!force && now - lastUI < 220 && !dirty) return;
  if (!force && now - lastUI < 120) return;
  lastUI = now; dirty = false;
  if (!S) return;
  if (ctrlKey !== '' || PHASE !== 'menu') rebuildOwners();
  ME = S.C.findIndex(c => c.hum === PID && c.al);
  const C = ME >= 0 ? S.C[ME] : null;
  // top
  setHTML($('me'), C ? `${flag(ME)}<span>${esc(cn(ME))}</span>` : `<span style="color:var(--dim)">${PHASE === 'play' ? 'Spectating' : 'Borderline'}</span>`);
  const st = (id, v, sub, neg) => { const e = $(id); setHTML(e, e.innerHTML.split('<span>')[0] + `<span>${v}</span> <small class="${neg ? 'neg' : ''}">${sub}</small>`); };
  if (C) { st('sM', fmt(C.m), sgn(C.inc || 0) + '/d', (C.inc || 0) < 0); st('sP', fmt(C.mp) + 'k', sgn(C.mpi || 0)); st('sR', fmt(C.rp), sgn(C.rpi || 0)); setHTML($('sD').querySelector('span'), `${S.D.filter(d => d.o === ME).length} · ${Math.round(C.mor)}%`); }
  ['sM', 'sP', 'sR', 'sD'].forEach(id => $(id).style.display = C ? '' : 'none');
  setHTML($('date'), `${dateOf(S.day)}<small>Day ${S.day}${S.set.win === 'score' ? ' of ' + S.set.years * 365 : ''}</small>`);
  document.querySelectorAll('#speed .tb').forEach(b => { const n = +b.dataset.sp; b.classList.toggle('on', n === 0 ? !!S.pa : !S.pa && S.spd === n); b.disabled = MODE === 'online' && !HOST; });
  const inGame = PHASE === 'play' || PHASE === 'over';
  $('left').style.display = inGame && C ? '' : 'none';
  if (W < 760) $('mobnav').style.display = inGame && C ? 'flex' : 'none'; else $('mobnav').style.display = '';
  document.querySelectorAll('#tabs button,#mobnav button').forEach(b => b.classList.toggle('on', b.dataset.tab === TAB && (W >= 760 || $('left').classList.contains('open'))));
  const myPR = C ? S.PR.filter(p => p.t === ME) : [];
  document.querySelectorAll('[data-tab="dip"]').forEach(b => { const has = myPR.length > 0; if (!!b.querySelector('i') !== has) { if (has) b.insertAdjacentHTML('beforeend', '<i></i>'); else b.querySelector('i').remove(); } });
  if (inGame && C) setHTML($('lbody'), TAB === 'army' ? viewArmy() : TAB === 'tech' ? viewTech() : TAB === 'dip' ? viewDip() : viewEco());
  if ($('right').classList.contains('show')) setHTML($('right'), viewCountry(viewC));
  // selection bar
  for (const id of [...SEL]) { const d = S.D.find(x => x.id === id); if (!d || d.o !== ME) SEL.delete(id); }
  const sb = $('selbar');
  if (SEL.size && PHASE === 'play') { sb.classList.add('show'); const ds = S.D.filter(d => SEL.has(d.id)); const c = { inf: 0, art: 0, tank: 0 }; ds.forEach(d => c[d.t]++); setHTML(sb, `<span class="t">${ds.length} selected · ${UTK.filter(k => c[k]).map(k => UT[k].e + c[k]).join(' ')}</span><button class="btn ghost" data-a="half">Split</button><button class="btn ghost" data-a="stop">Stop</button><button class="btn ghost" data-a="desel">✕</button>`); $('feed').style.bottom = (W < 760 ? 118 : 70) + 'px'; }
  else { sb.classList.remove('show'); $('feed').style.bottom = ''; }
  if (inGame) checkProposals();
  if (S.over && PHASE === 'play') showOver();
}
function pips(n) { let s = '<span class="pips">'; for (let i = 0; i < BMAX; i++) s += `<i class="${i < n ? 'on' : ''}"></i>`; return s + '</span>'; }
function viewEco() {
  const C = S.C[ME]; let h = '';
  const mine = BL.owned(ME); const held = mine.filter(i => S.P[i].c === ME);
  h += `<div class="card"><div class="row" style="justify-content:space-between"><b>${flag(ME)} ${esc(cn(ME))}</b><span class="tag you">${C.fac >= 0 ? esc(BL.factionOf(ME).n) : C.ovl >= 0 ? 'Puppet of ' + esc(cn(C.ovl)) : 'Independent'}</span></div>
    <div class="kv"><span>Provinces</span><b>${held.length}/${mine.length}</b></div><div class="kv"><span>Money</span><b>${sgn(C.inc || 0)}/day</b></div><div class="kv"><span>Manpower</span><b>${sgn(C.mpi || 0)}k/day</b></div><div class="kv"><span>Score</span><b>${BL.score(ME)}</b></div>
    <div class="kv"><span>War support</span><b>${Math.round(C.mor)}%</b></div><div class="bar"><i style="width:${clamp(C.mor, 0, 100)}%;background:${C.mor > 60 ? 'var(--green)' : C.mor > 30 ? 'var(--amber)' : 'var(--red)'}"></i></div></div>`;
  const p = selProv >= 0 && S.P[selProv].o === ME ? selProv : -1;
  if (p >= 0) {
    const P = PROV[p], s = S.P[p]; const held = s.c === ME;
    h += `<div class="card"><h3>${S.C[ME].cap === p ? '★ ' : ''}${esc(P.n)}</h3><div class="muted">${TERR[P.t].n} · makes ${(P.mny * (1 + 0.3 * s.f)).toFixed(1)} money and ${(P.mpw * (1 + 0.4 * s.b)).toFixed(2)}k manpower a day</div>
      ${!held ? `<p class="muted" style="color:#ff9a9a">Occupied by ${esc(cn(s.c))}. Take it back first.</p>` : ''}
      <div class="kv"><span>🏭 Factories</span>${pips(s.f)}</div><div class="kv"><span>⛺ Barracks</span>${pips(s.b)}</div><div class="kv"><span>🧱 Forts</span>${pips(s.k)}</div>
      ${s.q ? `<div class="muted" style="margin-top:6px">🚧 Building ${BLD[s.q].n}: ${s.qd} days left</div><div class="bar"><i style="width:${100 - s.qd / BL.bdays(ME, s.q) * 100}%"></i></div>` : ''}
      <div class="bgrid">${['f', 'b', 'k'].map(b => { const k = BL.bcost(ME, b); const dis = !held || !!s.q || s[b] >= BMAX || C.m < k; return `<button class="btn" data-a="build" data-b="${b}" ${dis ? 'disabled' : ''} title="${BLD[b].d}"><b>${BLD[b].e}</b>${BLD[b].n}<small>$${k} · ${BL.bdays(ME, b)}d</small></button>`; }).join('')}</div>
      <div class="muted" style="margin-top:6px">Factories +30% money, barracks +40% manpower, forts make attackers miserable.</div></div>`;
  } else h += `<div class="card muted">👆 Click one of your provinces on the map to build factories, barracks and forts there.</div>`;
  h += `<h4>Your provinces</h4>`;
  h += held.sort((a, b) => PROV[b].mny - PROV[a].mny).slice(0, 30).map(i => { const s = S.P[i]; return `<div class="kv" style="cursor:pointer" data-a="goto" data-p="${i}"><span>${S.C[ME].cap === i ? '★ ' : ''}${esc(PROV[i].n)}</span><span>${s.f ? '🏭' + s.f : ''} ${s.b ? '⛺' + s.b : ''} ${s.k ? '🧱' + s.k : ''} ${s.q ? '🚧' : ''}</span></div>`; }).join('');
  return h;
}
function deployProv() { return selProv >= 0 && S.P[selProv].o === ME && S.P[selProv].c === ME ? selProv : S.C[ME].cap; }
function viewArmy() {
  const C = S.C[ME]; let h = '';
  const dp = deployProv();
  h += `<h4 style="margin-top:0">Recruit</h4><div class="muted" style="margin-bottom:6px">Deploying at <b style="color:#fff">${esc(PROV[dp].n)}</b>. Select a province of yours to change it.</div>`;
  for (const t of UTK) { const u = UT[t]; const dis = C.m < u.cost || C.mp < u.mp; h += `<div class="card unit"><div class="ic">${u.e}</div><div class="tx"><b>${u.n}</b><br>Atk ${u.atk} · Def ${u.def} · Speed ${u.spd}<br>$${u.cost} · ${u.mp}k men · ${BL.tdays(ME, t)} days</div><button class="btn amber" data-a="rec" data-t="${t}" ${dis ? 'disabled' : ''}>Train</button></div>`; }
  const tq = S.T.filter(x => x.o === ME);
  if (tq.length) { h += `<h4>Training (${tq.length}/12)</h4>`; h += tq.map(x => `<div class="kv"><span>${UT[x.t].e} ${UT[x.t].n} @ ${esc(PROV[x.p].n)}</span><b>${x.d}d</b></div><div class="bar"><i style="width:${100 - x.d / (x.n || 20) * 100}%"></i></div>`).join(''); }
  const my = S.D.filter(d => d.o === ME); const c = { inf: 0, art: 0, tank: 0 }; my.forEach(d => c[d.t]++);
  const idle = my.filter(d => !d.path.length).length;
  h += `<h4>Your army</h4><div class="card"><div class="kv"><span>Divisions</span><b>${my.length}</b></div><div class="kv"><span>${UT.inf.e} ${c.inf} · ${UT.art.e} ${c.art} · ${UT.tank.e} ${c.tank}</span><span class="muted">${idle} idle</span></div>
    <div class="row" style="margin-top:6px"><button class="btn ghost" data-a="selidle">Select idle</button><button class="btn ghost" data-a="selall">Select all</button></div></div>`;
  if (SEL.size) { const ds = my.filter(d => SEL.has(d.id)); const avg = ds.reduce((s, d) => s + d.s, 0) / Math.max(1, ds.length); h += `<div class="card"><b>${ds.length} selected</b> · avg strength ${Math.round(avg)}%<div class="muted">Click a province to march there (multi-hop pathing included). Right-click or drag from a stack works too.</div><div class="row" style="margin-top:6px"><button class="btn ghost" data-a="half">Split half</button><button class="btn ghost" data-a="stop">Stop</button><button class="btn red" data-a="disband">Disband</button></div></div>`; }
  else h += `<div class="muted">Tip: click your unit counters on the map to select. Shift-drag draws a selection box.</div>`;
  return h;
}
const BRANCH = ['🪖 Infantry', '💥 Artillery', '🛡 Armor', '🏭 Industry', '📣 Manpower'];
function viewTech() {
  const C = S.C[ME]; let h = `<div class="row" style="justify-content:space-between"><h3 style="margin:0">Research</h3><b>🔬 ${fmt(C.rp)} <small class="muted">${sgn(C.rpi || 0)}/day</small></b></div><div class="muted" style="margin:4px 0 6px">Nerds turn factories into research points. Spend them here; upgrades kick in instantly. Each row unlocks left to right.</div>`;
  BRANCH.forEach((bn, col) => {
    const ts = TECH.filter(t => t.col === col).sort((a, b) => a.row - b.row);
    h += `<h4>${bn}</h4><div class="tech">` + ts.map(t => {
      const done = BL.has(ME, t.id), lock = t.r && !BL.has(ME, t.r), can = !done && !lock && C.rp >= t.c;
      return `<div class="tnode ${done ? 'done' : lock ? 'lock' : can ? 'can' : ''}" data-a="tech" data-id="${t.id}" title="${esc(t.d)}"><b>${esc(t.n)}</b><span class="d">${esc(t.d)}</span><span class="c">${done ? '✓ Done' : (lock ? '🔒 ' : '🔬 ') + t.c}</span></div>`;
    }).join('') + `</div>`;
  });
  return h;
}
function warCard(w) {
  const mySide = w.a.includes(ME) ? w.a : w.d, them = w.a.includes(ME) ? w.d : w.a;
  const lead = them[0]; const s = BL.ws(ME, lead); const pct = Math.round((s + 1) * 50);
  return `<div class="card war"><b>${esc(w.n)}</b><div class="muted">Day ${S.day - w.s} of fighting</div>
    <div class="row" style="margin-top:4px">${mySide.map(c => chip(c)).join('')}</div><div class="muted" style="text-align:center">vs</div><div class="row">${them.map(c => chip(c)).join('')}</div>
    <div class="ws"><i style="width:${pct}%;background:var(--green)"></i><i style="width:${100 - pct}%;background:var(--red)"></i></div><div class="kv"><span>War score</span><b>${s > 0 ? '+' : ''}${Math.round(s * 100)}</b></div>
    <button class="btn wide" data-a="cty" data-c="${lead}">Negotiate with ${esc(cn(lead))}</button></div>`;
}
const chip = c => `<span class="chip" data-a="cty" data-c="${c}">${flag(c)}${esc(cn(c))}${S.C[c].hum ? ' 👤' : ''}</span>`;
function prLabel(p) {
  if (p.k === 'peace') return `${esc(cn(p.f))} offers peace: ${{ white: 'white peace', keep: 'they keep what they hold', puppet: 'you become their puppet', annex: 'they annex you' }[p.x.kind]}.`;
  if (p.k === 'fac') { const f = S.F.find(x => x.id === p.x.f); return `${esc(cn(p.f))} invites you to ${esc(f ? f.n : 'their faction')}.`; }
  if (p.k === 'join') return `${esc(cn(p.f))} wants to join your faction.`;
  if (p.k === 'cta') { const w = S.W.find(x => x.id === p.x.w); return `${esc(cn(p.f))} calls you to arms in ${esc(w ? w.n : 'their war')}.`; }
  if (p.k === 'dict') return `${esc(cn(p.x.t))} capitulated. Write the terms.`;
  return '';
}
function viewDip() {
  const C = S.C[ME]; let h = '';
  const myPR = S.PR.filter(p => p.t === ME);
  if (myPR.length) h += `<h4 style="margin-top:0">Waiting on you</h4>` + myPR.map(p => `<div class="card" style="border-color:var(--amber)">${prLabel(p)}<div class="row" style="margin-top:6px"><button class="btn amber" data-a="openpr" data-id="${p.id}">Decide</button><span class="muted">${p.e - S.day}d left</span></div></div>`).join('');
  const f = BL.factionOf(ME);
  h += `<h4>Faction</h4>`;
  if (f) h += `<div class="card" style="border-left:4px solid ${f.col}"><b>${esc(f.n)}</b> <span class="muted">${f.m.length}/${BL.FMAX}</span><div class="row" style="margin-top:4px">${f.m.map(chip).join('')}</div><div class="muted" style="margin-top:4px">${f.l === ME ? 'You lead. Invite countries from their panel. Members auto-defend each other.' : 'Led by ' + esc(cn(f.l)) + '. Members auto-defend each other.'}</div><button class="btn ghost wide" data-a="fleave">Leave faction</button></div>`;
  else h += `<div class="card"><div class="muted">No friends yet. A faction is a defensive pact: attack one member and the whole squad shows up.</div><button class="btn amber wide" data-a="fcreate" ${C.ovl >= 0 ? 'disabled' : ''}>Found a faction</button></div>`;
  h += `<h4>War goals</h4>`;
  if (C.jt >= 0) h += `<div class="card">Justifying war on ${chip(C.jt)}<div class="bar"><i style="width:${100 - C.jd / BL.justDays(ME, C.jt) * 100}%"></i></div><div class="kv"><span class="muted">${C.jd} days left</span><button class="btn ghost" data-a="unjustify">Cancel</button></div></div>`;
  const claims = Object.keys(C.cl).map(Number).filter(t => C.cl[t] > S.day && S.C[t].al);
  claims.forEach(t => h += `<div class="card row" style="justify-content:space-between">${chip(t)}<button class="btn red" data-a="declare" data-c="${t}">Declare war</button></div>`);
  if (C.jt < 0 && !claims.length) h += `<div class="muted">Click a country on the map, then hit Justify. Bigger targets take longer.</div>`;
  const wars = S.W.filter(w => w.a.includes(ME) || w.d.includes(ME));
  h += `<h4>Wars (${wars.length})</h4>` + (wars.length ? wars.map(warCard).join('') : '<div class="muted">At peace. Suspicious.</div>');
  const r = BL.rank().slice(0, 8); if (ME >= 0 && C.al && !r.includes(ME)) r.push(ME);
  h += `<h4>Leaderboard</h4><table class="rk">` + r.map((c, i) => `<tr class="${c === ME ? 'me' : ''}"><td>${i + 1}</td><td>${flag(c)} ${esc(cn(c))}${S.C[c].hum ? ' 👤 ' + esc(S.C[c].nm) : ''}</td><td style="text-align:right">${BL.score(c)}</td></tr>`).join('') + `</table>`;
  const humans = S.C.map((c, i) => i).filter(i => S.C[i].hum && i !== ME);
  if (humans.length) h += `<h4>Other players</h4><div>${humans.map(chip).join('')}</div>`;
  h += `<h4>World news</h4>` + NEWS.slice(0, 12).map(n => `<div class="muted" style="margin:3px 0;${n.me ? 'color:#ffe1a8' : ''}">${dateOf(n.d).replace(/, \d+$/, '')}: ${esc(n.t)}</div>`).join('');
  return h;
}
function viewCountry(c) {
  if (c < 0 || !S.C[c]) return '';
  const X = S.C[c], C = ME >= 0 ? S.C[ME] : null;
  const prov = BL.owned(c).length, divs = S.D.filter(d => d.o === c).length;
  const f = BL.factionOf(c);
  let rel = '<span class="tag">Neutral</span>';
  if (!X.al) rel = '<span class="tag">Gone</span>';
  else if (ME >= 0 && c === ME) rel = '<span class="tag you">You</span>';
  else if (ME >= 0 && BL.atWar(ME, c)) rel = '<span class="tag war">At war</span>';
  else if (ME >= 0 && BL.allied(ME, c)) rel = '<span class="tag ally">Friendly</span>';
  let h = `<div class="row" style="justify-content:space-between;align-items:flex-start"><div class="row">${flag(c, 1)}<div><h3 style="margin:0">${esc(cn(c))}</h3><div class="muted">${X.hum ? '👤 ' + esc(X.nm) : 'AI nation'}${X.ovl >= 0 ? ' · puppet of ' + esc(cn(X.ovl)) : ''}</div></div></div><button class="btn ghost" data-a="closer">✕</button></div>
    <div style="margin:8px 0">${rel} ${f ? `<span class="tag" style="background:${f.col};color:#111">${esc(f.n)}</span>` : ''}</div>
    <div class="kv"><span>Provinces</span><b>${prov}</b></div><div class="kv"><span>Divisions</span><b>${divs}</b></div><div class="kv"><span>Score</span><b>${BL.score(c)}</b></div><div class="kv"><span>War support</span><b>${Math.round(X.mor)}%</b></div>`;
  if (ME >= 0 && C && C.al && c !== ME && X.al) {
    const mp = BL.power(ME), tp = BL.sidePower(c); const r = mp / (mp + tp);
    h += `<div class="kv" style="margin-top:6px"><span>Army vs you (with friends)</span></div><div class="ws"><i style="width:${r * 100}%;background:var(--green)"></i><i style="width:${(1 - r) * 100}%;background:var(--red)"></i></div>`;
    h += `<h4>Actions</h4>`;
    const atWar = BL.atWar(ME, c), friend = BL.allied(ME, c);
    if (atWar) {
      const s = BL.ws(ME, c); h += `<div class="kv"><span>War score</span><b>${s > 0 ? '+' : ''}${Math.round(s * 100)}</b></div><div class="muted" style="margin-bottom:6px">Offer peace. ${X.hum ? 'They are human, so they decide.' : 'AI accepts when it is losing enough.'}</div>`;
      for (const [k, lab] of [['white', '🕊 White peace'], ['keep', '📜 Keep what we hold'], ['puppet', '🎎 Make them a puppet'], ['annex', '🍽 Annex them']]) { const ok = X.hum ? null : BL.aiAcceptPeace(c, ME, k); h += `<button class="btn wide ${ok ? 'green' : ''}" data-a="peace" data-c="${c}" data-k="${k}">${lab}${ok === null ? '' : `<small>${ok ? 'They would probably take it' : 'They would laugh at this'}</small>`}</button>`; }
    } else if (!friend || C.ovl === c) {
      const cl = (C.cl[c] || 0) > S.day, tru = (C.tru[c] || 0) > S.day;
      if (cl) h += `<button class="btn red wide" data-a="declare" data-c="${c}">⚔ Declare war</button><div class="muted">Claim expires day ${C.cl[c]}. ${f ? 'Heads up: ' + esc(f.n) + ' will defend them.' : ''}</div>`;
      else if (C.jt === c) h += `<div class="card">Justifying... ${C.jd} days left<div class="bar"><i style="width:${100 - C.jd / BL.justDays(ME, c) * 100}%"></i></div><button class="btn ghost wide" data-a="unjustify">Cancel</button></div>`;
      else h += `<button class="btn amber wide" data-a="justify" data-c="${c}" ${C.jt >= 0 || tru ? 'disabled' : ''}>📝 Justify war<small>${tru ? 'Truce until day ' + C.tru[c] : C.jt >= 0 ? 'Already justifying on ' + esc(cn(C.jt)) : BL.justDays(ME, c) + ' days, bigger targets take longer'}</small></button>`;
    }
    const mf = BL.factionOf(ME);
    if (!atWar) {
      if (mf && mf.l === ME && X.fac !== mf.id) h += `<button class="btn wide" data-a="finvite" data-c="${c}">🤝 Invite to ${esc(mf.n)}</button>`;
      if (f && X.fac !== C.fac && !mf) h += `<button class="btn wide" data-a="fjoin" data-c="${c}">🙋 Ask to join ${esc(f.n)}</button>`;
      if (!mf && !f && C.ovl < 0) h += `<button class="btn ghost wide" data-a="fcreate">Found a faction first, then invite them</button>`;
    }
  }
  return h;
}

// delegated clicks for panels
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
  const a = el.dataset.a; const C = +el.dataset.c;
  SFX.click();
  switch (a) {
    case 'build': if (selProv >= 0) cmd('build', selProv, el.dataset.b); break;
    case 'rec': cmd('recruit', el.dataset.t, deployProv()); break;
    case 'tech': { const t = TECH.find(x => x.id === el.dataset.id); if (BL.has(ME, t.id)) toast(t.n + ': ' + t.d); else cmd('tech', t.id); break; }
    case 'selidle': SEL.clear(); S.D.forEach(d => { if (d.o === ME && !d.path.length) SEL.add(d.id); }); SFX.select(); break;
    case 'selall': SEL.clear(); S.D.forEach(d => { if (d.o === ME) SEL.add(d.id); }); SFX.select(); break;
    case 'half': { const ids = [...SEL]; ids.slice(Math.ceil(ids.length / 2)).forEach(id => SEL.delete(id)); break; }
    case 'stop': cmd('stop', [...SEL]); break;
    case 'desel': SEL.clear(); break;
    case 'disband': if (confirm(`Disband ${SEL.size} division(s)? They go home and you get some manpower back.`)) { cmd('disband', [...SEL]); SEL.clear(); } break;
    case 'goto': { const p = +el.dataset.p; selProv = p; flyTo(p); break; }
    case 'cty': viewC = C; openRight(); { const cap = S.C[C].cap; if (cap >= 0) flyTo(cap, Math.max(cam.z, 3.5)); } break;
    case 'closer': viewC = -1; closeRight(); break;
    case 'justify': cmd('justify', C); break;
    case 'unjustify': cmd('unjustify'); break;
    case 'declare': cmd('declare', C); break;
    case 'fcreate': cmd('fcreate'); break;
    case 'finvite': cmd('finvite', C); break;
    case 'fjoin': cmd('fjoin', C); break;
    case 'fleave': cmd('fleave'); break;
    case 'peace': cmd('peace', C, el.dataset.k); break;
    case 'openpr': { const p = S.PR.find(x => x.id === +el.dataset.id); if (p) showProposal(p); break; }
  }
  setTimeout(() => refreshUI(true), 30);
});

// =============== overlays ===============
let ovKind = '';
function showOv(html, kind, side) { const o = $('ov'); o.innerHTML = html; o.className = 'show' + (side ? ' side' : ''); ovKind = kind || ''; }
function closeOv(soft) { if (soft && (ovKind === 'menu' || ovKind === 'lobby' || ovKind === 'pick' || ovKind === 'over' || ovKind === 'online')) return; $('ov').className = ''; $('ov').innerHTML = ''; ovKind = ''; }
const HELP = `<div class="how">
  <p><b>Borderline</b> is world war in pocket size. Grow your economy, raise an army, invent reasons to invade your neighbours, and try not to get invaded first.</p>
  <ul>
    <li><b>Money 💰 and manpower 👥</b> trickle in every day from provinces you hold. Build <b>factories</b> for money, <b>barracks</b> for manpower and <b>forts</b> for defense (Build tab, after clicking a province of yours).</li>
    <li><b>Recruit</b> infantry (tough on defense), artillery (hits hard, cracks forts) and tanks (fast, brutal on open ground, bad in mountains) in the Army tab.</li>
    <li><b>Move troops:</b> click your unit counter, then click a province. Right-click works too, or drag from a counter straight to the target. <kbd>Shift</kbd>+drag selects a box. Routes over many provinces are found for you.</li>
    <li><b>War:</b> click a country, hit <b>Justify</b> (bigger targets take longer), then <b>Declare</b>. Their faction friends will join, so check the odds bar.</li>
    <li><b>Battles</b> last a few days. Attack, defense, numbers, terrain, forts and war support all matter. Outnumber them. Mountains and jungles are a nightmare for attackers.</li>
    <li><b>Capitals:</b> taking one crushes morale. Countries capitulate when they lose their capital plus a big chunk, or most of their land. Then the winner writes the terms: annex, puppet, keep what you hold, or white peace. If the AI beats you, you become its puppet and pay tribute; once the truce ends, justify on your overlord to fight for independence.</li>
    <li><b>Diplomacy:</b> found a faction (a defensive pact) and invite friends, or ask to join one. Offer peace from the enemy's panel; the AI only accepts deals that match how badly it is losing.</li>
    <li><b>Research 🔬</b> unlocks permanent upgrades in the Tech tab.</li>
    <li><b>Win:</b> hold the target share of the world, or have the top score when time runs out (score = land, factories, tech, army, kills; land you conquer is worth more than land you started with).</li>
  </ul>
  <p><b>Controls:</b> drag to pan, wheel or pinch to zoom, <kbd>Space</kbd> pause, <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> speed, <kbd>Esc</kbd> deselect, 🗺 cycles political, faction and terrain maps.</p>
  <p><b>No mouse? No problem:</b> arrow keys pan the map under the gold crosshair, <kbd>+</kbd> <kbd>-</kbd> zoom, <kbd>Enter</kbd> clicks whatever is under the crosshair (pick a country, select an army, send selected troops there). <kbd>Tab</kbd> jumps to your next army and selects it, <kbd>A</kbd> selects every army, <kbd>H</kbd> flies home.</p>
  <p class="muted">Map: real borders from Natural Earth (public domain). Provinces are carved around real cities. History not included.</p></div>`;
function showHelp() { showOv(`<div class="box"><h2>How to play</h2>${HELP}<button class="btn amber wide" id="bOk">Got it</button></div>`, 'help'); $('bOk').onclick = () => { closeOv(); if (PHASE === 'menu') showMenu(); }; }
function showMenu() {
  PHASE = 'menu'; ME = -1; pickC = -1; viewC = -1; SEL.clear(); closeRight();
  if (!S || MODE) { MODE = null; HOST = true; BL.newGame({}, []); S = BL.S; S.pa = 1; ctrlKey = ''; }
  showOv(`<div class="box menu"><div class="logo">BORDERLINE</div><p class="tagline">The world is a group project. Nobody did the reading.</p>
    <button class="btn amber" id="mSolo">🎖 Solo vs AI</button><button class="btn" id="mOnline">🌐 Play online with friends</button><button class="btn ghost" id="mHow">❓ How to play</button>
    <p class="muted" style="text-align:center;margin-top:14px">169 real countries, 447 provinces, zero chill. Best on a computer, works on phones.</p></div>`, 'menu');
  $('mSolo').onclick = () => { SFX.click(); showPick(); };
  $('mOnline').onclick = () => { SFX.click(); showOnline(); };
  $('mHow').onclick = () => { SFX.click(); showHelp(); };
}
const SUGGEST = ['Germany', 'Poland', 'France', 'United Kingdom', 'Japan', 'Italy', 'Brazil', 'Turkey', 'Russia', 'United States of America', 'China', 'Australia'];
function countryCard(c) {
  if (c < 0) return '<div class="card muted">Click any country on the map, or tap a suggestion.</div>';
  const C = CTRY[c]; const nd = S.D.filter(d => d.o === c).length;
  const neigh = BL.neighbours(c).slice(0, 6);
  return `<div class="card"><div class="row">${flag(c, 1)}<div><b style="font-size:17px">${esc(cn(c))}</b><div class="muted">${C.provs.length} province${C.provs.length > 1 ? 's' : ''} · ${nd} divisions · economy ${'★'.repeat(C.tm)}${'☆'.repeat(5 - C.tm)}</div></div></div>
    <div class="muted" style="margin-top:6px">Neighbours: ${neigh.map(n => esc(cn(n))).join(', ') || 'just the ocean'}</div>
    <div class="muted">${C.provs.length <= 2 ? 'Tiny. Hard mode with extra steps.' : C.tm >= 4 ? 'Big economy. Everyone will be nervous.' : 'Room to grow, if you play it smart.'}</div></div>`;
}
let soloSet = { win: 'score', years: 2, pct: 35, diff: 1 };
try { Object.assign(soloSet, JSON.parse(localStorage.getItem('bl_set') || '{}')); } catch (e) { }
function setControls(set, en) {
  const seg = (k, opts) => `<div class="seg" data-k="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${set[k] == v ? 'on' : ''}" ${en ? '' : 'disabled'}>${l}</button>`).join('')}</div>`;
  return `<div class="field"><label>Win condition</label>${seg('win', [['score', 'Top score'], ['pct', 'World domination']])}</div>
    ${set.win === 'score' ? `<div class="field"><label>Game length</label>${seg('years', [[1, '1 year'], [2, '2 years'], [3, '3 years'], [5, '5 years']])}</div>` : `<div class="field"><label>Hold this much of the world</label>${seg('pct', [[20, '20%'], [35, '35%'], [50, '50%']])}</div>`}
    <div class="field"><label>AI difficulty</label>${seg('diff', [[0, 'Chill'], [1, 'Normal'], [2, 'Sweaty']])}</div>`;
}
function bindSeg(root, set, onChange) { root.querySelectorAll('.seg button').forEach(b => b.onclick = () => { const k = b.parentElement.dataset.k; const v = b.dataset.v; set[k] = isNaN(+v) ? v : +v; SFX.click(); onChange(); }); }
function showPick() {
  PHASE = 'pick'; MODE = null;
  const draw = () => {
    showOv(`<div class="box" style="max-width:360px"><h2>Pick your nation</h2>${countryCard(pickC)}
      <div class="picks">${SUGGEST.map(n => { const i = CTRY.findIndex(c => c.n === n); return `<span class="chip" data-pick="${i}">${flag(i)}${esc(cn(i))}</span>`; }).join('')}</div>
      <div class="field"><input id="q" placeholder="Search a country..." list="clist"><datalist id="clist">${CTRY.map(c => `<option value="${esc(c.n)}">`).join('')}</datalist></div>
      ${setControls(soloSet, true)}
      <div class="row" style="margin-top:12px"><button class="btn ghost" id="pBack">Back</button><button class="btn amber" id="pGo" style="flex:1" ${pickC < 0 ? 'disabled' : ''}>Start as ${pickC >= 0 ? esc(cn(pickC)) : '...'}</button></div></div>`, 'pick', true);
    document.querySelectorAll('[data-pick]').forEach(e => e.onclick = () => { pickC = +e.dataset.pick; SFX.click(); flyTo(CTRY[pickC].cap, 4); draw(); });
    $('q').onchange = () => { const i = CTRY.findIndex(c => c.n.toLowerCase() === $('q').value.toLowerCase() || cn(CTRY.indexOf(c)).toLowerCase() === $('q').value.toLowerCase()); if (i >= 0) { pickC = i; flyTo(CTRY[i].cap, 4); draw(); } };
    bindSeg($('ov'), soloSet, draw);
    $('pBack').onclick = () => { pickC = -1; showMenu(); };
    $('pGo').onclick = () => { localStorage.setItem('bl_set', JSON.stringify(soloSet)); startSolo(pickC); };
  };
  onPick = () => draw();
  draw();
}
let onPick = () => {};
function startSolo(c) {
  SFX.unlock(); closeOv(); MODE = 'solo'; HOST = true; BL.setAbsent(() => false);
  BL.newGame(soloSet, [{ pid: PID, name: NAME || 'You', c }]); S = BL.S; ctrlKey = ''; NEWS.length = 0; SEL.clear();
  pickC = -1; viewC = -1; selProv = -1; PHASE = 'play'; ME = c; overShown = false; S.spd = 1;
  flyTo(S.C[c].cap, homeZoom(c)); TAB = 'eco';
  banner(cn(c).toUpperCase(), 'Your move, commander.', CTRY[c].col); SFX.war();
  if (!localStorage.getItem('bl_seenhelp')) { localStorage.setItem('bl_seenhelp', '1'); setTimeout(() => { S.pa = 1; showOv(`<div class="box"><h2>Quick briefing</h2>${HELP}<button class="btn amber wide" id="bOk">Let's go</button></div>`, 'help'); $('bOk').onclick = () => { closeOv(); S.pa = 0; }; }, 600); }
  refreshUI(true);
}
function showGameMenu() {
  const online = MODE === 'online';
  showOv(`<div class="box menu"><h2>Menu</h2>${online ? `<div class="code">${esc(net.room)}</div><button class="btn" id="gCopy">📋 Copy invite link</button>` : ''}
    <button class="btn amber" id="gRes">Resume</button><button class="btn ghost" id="gHow">How to play</button><button class="btn red" id="gQuit">Quit to title</button></div>`, 'gmenu');
  $('gRes').onclick = () => closeOv();
  $('gHow').onclick = () => showHelp();
  if (online) $('gCopy').onclick = () => copyLink();
  $('gQuit').onclick = () => { if (PHASE === 'play' && !confirm('Leave this game?')) return; net.leave(); location.hash = ''; showMenu(); };
}
let overShown = false;
function showOver() {
  if (overShown) return; overShown = true; PHASE = 'over';
  const o = S.over; const r = BL.rank(); const won = o.w === ME;
  if (won) { SFX.win(); banner('VICTORY', 'History will be written by you. Badly.', '#ffd34d'); } else { SFX.lose(); }
  setTimeout(() => {
    showOv(`<div class="box"><h2>${won ? '🏆 You win!' : '🏁 Game over'}</h2><p>${flag(o.w)} <b>${esc(cn(o.w))}</b> takes it. ${esc(o.why)}</p>
      <table class="rk">${r.slice(0, 10).map((c, i) => `<tr class="${c === ME ? 'me' : ''}"><td>${i + 1}</td><td>${flag(c)} ${esc(cn(c))}${S.C[c].hum ? ' 👤 ' + esc(S.C[c].nm) : ''}</td><td style="text-align:right">${BL.score(c)}</td></tr>`).join('')}</table>
      ${ME >= 0 && !r.slice(0, 10).includes(ME) ? `<p class="muted">You finished #${r.indexOf(ME) + 1 || '(annexed)'}.</p>` : ''}
      ${S.C.filter(c => c.hum).length > 1 ? `<h4>Players</h4><table class="rk">${S.C.map((c, i) => i).filter(i => S.C[i].hum).sort((a, b) => (S.C[b].al ? BL.score(b) : -1) - (S.C[a].al ? BL.score(a) : -1)).map(c => `<tr class="${c === ME ? 'me' : ''}"><td>👤 ${esc(S.C[c].nm)}</td><td>${flag(c)} ${esc(cn(c))}</td><td style="text-align:right">${S.C[c].al ? '#' + (r.indexOf(c) + 1) + ' · ' + BL.score(c) : 'annexed'}</td></tr>`).join('')}</table>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn ghost" id="oStay">Look at the map</button><button class="btn amber" id="oMenu" style="flex:1">Back to title</button></div></div>`, 'over');
    $('oStay').onclick = () => closeOv(); $('oMenu').onclick = () => { net.leave(); location.hash = ''; showMenu(); };
  }, won ? 1400 : 300);
}
const shownPR = new Set();
function checkProposals() {
  if (ME < 0 || ovKind || performance.now() - (banner.at || -9e9) < 2300) return;
  const p = S.PR.find(x => x.t === ME && !shownPR.has(x.id)); if (!p) return;
  shownPR.add(p.id); showProposal(p); SFX.alarm();
}
function showProposal(p) {
  const opts = p.k === 'dict'
    ? `<div class="muted">They are out of the fight. How mean are you feeling?</div><button class="btn red wide" data-r="annex">🍽 Annex everything</button><button class="btn wide" data-r="puppet">🎎 Puppet (they pay you tribute)</button><button class="btn wide" data-r="keep">📜 Keep what we occupy</button><button class="btn ghost wide" data-r="white">🕊 White peace</button>`
    : `<div class="row" style="margin-top:10px"><button class="btn ghost" data-r="later">Later</button><button class="btn red" data-r="no">Decline</button><button class="btn green" data-r="yes" style="flex:1">Accept</button></div>`;
  const solo = MODE === 'solo'; if (solo && p.k === 'dict') S.pa = 1;
  showOv(`<div class="box"><h2>${{ peace: '🕊 Peace offer', fac: '🤝 Faction invite', join: '🙋 Membership request', cta: '📯 Call to arms', dict: '📜 Write the terms' }[p.k]}</h2><p>${prLabel(p)}</p>${opts}<p class="muted">Expires in ${p.e - S.day} days.</p></div>`, 'pr');
  $('ov').querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
    const r = b.dataset.r; SFX.click(); closeOv(); if (solo && p.k === 'dict') S.pa = 0;
    if (r === 'later') return;
    if (p.k === 'dict') cmd('resp', p.id, true, r); else cmd('resp', p.id, r === 'yes');
  });
}

// =============== online ===============
const SB_URL = 'https://iijzxvtigayqhxjznnsy.supabase.co', SB_KEY = 'sb_publishable_NrRXzNbGXrKUFtOi_ehByQ_axBcSxg0';
const net = (() => {
  let sb = null, chan = null, poll = null, hostChk = null, room = '', VER = 0, ROW = null;
  let subd = false, pres = new Set(), presSynced = false, hostGone = 0, joinedAt = 0, seq = 0, lastQ = -1, tracker = null, lastSend = 0, lastSave = 0, evq = [], parts = new Map(), lastNeed = 0, lastFull = 0, needQ = false, saving = false;
  async function client() {
    if (!sb) {
      if (!window.supabase) await new Promise((ok, no) => { const el = document.createElement('script'); el.src = '../hexhaven/supabase.js'; el.onload = ok; el.onerror = () => no(new Error('Could not load the online module')); document.head.appendChild(el); });
      sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });
    }
    return sb;
  }
  const get = async (r) => { const c = await client(); const { data, error } = await c.from('hex_games').select('state,version').eq('room', r).maybeSingle(); if (error) throw error; return data; };
  const getLite = async (r) => { const c = await client(); const { data, error } = await c.from('hex_games').select('version,host:state->>host,ph:state->>ph').eq('room', r).maybeSingle(); if (error) throw error; return data; };
  const create = async (r, st) => { const c = await client(); const { error } = await c.rpc('hex_create', { p_room: r, p_state: st }); if (error) throw error; };
  const commit = async (r, v, st) => { const c = await client(); const { data, error } = await c.rpc('hex_commit', { p_room: r, p_version: v, p_state: st }); if (error) throw error; return data; };
  async function rowAct(fn) {
    for (let i = 0; i < 6; i++) {
      const cur = await get(room); if (!cur) throw new Error('Room vanished');
      const st = cur.state; if (fn(st) === false) { applyRow(cur.state, cur.version); return false; }
      const v = await commit(room, cur.version, st);
      if (v) { applyRow(st, typeof v === 'number' ? v : cur.version + 1); return true; }
    }
    toast('The room is busy, try again', true); return false;
  }
  function send(event, payload) { if (chan && subd) chan.send({ type: 'broadcast', event, payload }).catch(() => {}); }
  function applyRow(st, v) {
    if (v < VER) return; VER = v; const prev = ROW; ROW = st;
    if (st.ph === 'lobby') { if (PHASE !== 'lobby') { PHASE = 'lobby'; } drawLobby(); return; }
    if (st.ph === 'play' || st.ph === 'over') {
      if (PHASE === 'lobby' || PHASE === 'menu' || PHASE === 'pick' || !S || MODE !== 'online' || PHASE === 'joining') startGame(st);
      else if (prev && prev.host !== st.host) hostChanged(st.host);
    }
  }
  function startGame(st) {
    closeOv(); PHASE = 'play'; overShown = false; NEWS.length = 0; SEL.clear(); ctrlKey = ''; viewC = -1; pickC = -1;
    if (st.snap) { BL.setState(BL.decode(st.snap)); S = BL.S; }
    HOST = st.host === PID;
    if (HOST) { if (st.ph === 'play' && S && S.day > 0) { pullUntil = performance.now() + 3000; pullDay = S.day; pullParts.clear(); setTimeout(() => send('pull', { pid: PID }), 300); setTimeout(() => send('pull', { pid: PID }), 1200); } becomeHost(false); } else { lastQ = -1; need(true); }
    ME = S ? S.C.findIndex(c => c.hum === PID && c.al) : -1;
    if (ME >= 0) { flyTo(S.C[ME].cap, homeZoom(ME)); banner(cn(ME).toUpperCase(), 'Online. Your friends are watching.', CTRY[ME].col); SFX.war(); }
    else showSpectate();
    refreshUI(true);
  }
  function becomeHost(announce) {
    HOST = true; tracker = BL.makeTracker(); seq = Math.max(seq, lastQ) + 1;
    BL.setAbsent(pid => presSynced && !pres.has(pid));
    fullSend(); if (announce) toast('Host left. You are now running the world.');
  }
  function hostChanged(h) {
    if (h === PID) { if (!HOST) becomeHost(true); }
    else if (HOST) { HOST = false; toast('Someone else is hosting now'); need(true); }
    else { const p = ROW && (ROW.pl || []).find(x => x.pid === h); if (p) toast(`Host left. ${p.name} is now running the world.`); need(true); }
    hostGone = 0;
  }
  function fullSend() {
    const now = performance.now(); if (now - lastFull < 1200) { needQ = true; return; } lastFull = now; needQ = false;
    tracker = BL.makeTracker(); BL.delta(tracker, true);
    const s = JSON.stringify({ q: seq, s: BL.encode() }); const id = Math.random().toString(36).slice(2, 8); const N = 40000; const n = Math.ceil(s.length / N);
    for (let i = 0; i < n; i++) send('f', { id, i, n, s: s.slice(i * N, (i + 1) * N) });
  }
  function need(force) { const now = performance.now(); if (!force && now - lastNeed < 2500) return; lastNeed = now; send('need', { pid: PID }); }
  function onFull(p) {
    if (HOST) return;
    let e = parts.get(p.id); if (!e) { e = { n: p.n, got: 0, a: [] }; parts.set(p.id, e); }
    if (!e.a[p.i]) { e.a[p.i] = p.s; e.got++; }
    if (e.got === e.n) { parts.delete(p.id); try { const o = JSON.parse(e.a.join('')); BL.setState(BL.decode(o.s)); S = BL.S; lastQ = o.q; ctrlKey = ''; if (PHASE === 'joining') PHASE = 'play'; refreshUI(true); } catch (err) { console.warn('bad full', err); } }
    if (parts.size > 6) parts.clear();
  }
  // a host that refreshed asks the table for the live world, peers answer with what they hold
  let pullUntil = 0, pullDay = 0; const pullParts = new Map();
  function onPull() {
    if (HOST || !S || lastQ < 0) return;
    const s = JSON.stringify({ day: S.day, s: BL.encode() }), id = Math.random().toString(36).slice(2, 8), N = 40000, n = Math.ceil(s.length / N);
    for (let i = 0; i < n; i++) send('pf', { id, i, n, s: s.slice(i * N, (i + 1) * N) });
  }
  function onPullFull(p) {
    if (!HOST || performance.now() > pullUntil) return;
    let e = pullParts.get(p.id); if (!e) { e = { n: p.n, got: 0, a: [] }; pullParts.set(p.id, e); }
    if (!e.a[p.i]) { e.a[p.i] = p.s; e.got++; }
    if (e.got < e.n) return;
    pullParts.delete(p.id);
    try { const o = JSON.parse(e.a.join('')); if (S && o.day >= pullDay) { pullUntil = 0; BL.setState(BL.decode(o.s)); S = BL.S; BL.setAbsent(pid => presSynced && !pres.has(pid)); ctrlKey = ''; ME = S.C.findIndex(c => c.hum === PID && c.al); lastFull = 0; fullSend(); refreshUI(true); } } catch (err) { console.warn('bad pull', err); }
  }
  function onDelta(d) {
    if (HOST || !S) return;
    // a gap means we missed packets; a step back means the host restarted its counter (refresh): either way ask for a full world
    if (lastQ < 0 || d.q !== lastQ + 1) { if (d.q !== lastQ) need(); return; }
    BL.applyDelta(S, d); BL.rel(); lastQ = d.q;
    if (d.ev) d.ev.forEach(onEvent);
    dirty = true;
  }
  function onCmd(p) {
    if (!HOST || !S) return;
    let r = null;
    if (p.n === 'claim') { const [c, name] = p.a; if (S.C[c] && S.C[c].al && !S.C[c].hum && !S.C.some(x => x.hum === p.pid && x.al)) { S.C.forEach(x => { if (x.hum === p.pid) x.hum = null; }); S.C[c].hum = p.pid; S.C[c].nm = String(name || 'Player').slice(0, 14); rowAct(st => { st.pl = (st.pl || []).filter(x => x.pid !== p.pid); st.pl.push({ pid: p.pid, name: S.C[c].nm, c }); st.snap = BL.encode(); }).catch(() => {}); } else r = 'Somebody already has that one'; }
    else { const c = S.C.findIndex(x => x.hum === p.pid && x.al); r = c < 0 ? 'You have no nation' : BL.command(c, p.n, p.a); }
    send('r', { pid: p.pid, r: p.r, e: r });
    drainEvents();
  }
  function onRes(p) { if (p.pid !== PID) return; const f = pendingRes.get(p.r); if (f) { pendingRes.delete(p.r); f(p.e); } afterCmd(p.e); }
  function pump(now) {
    if (!HOST || !chan || !S) return;
    if (needQ && now >= pullUntil) fullSend();
    if (now - lastSend > 250) {
      lastSend = now; const d = BL.delta(tracker, false); d.q = ++seq;
      if (evq.length) d.ev = evq.splice(0, 80);
      send('d', d);
    }
    if (now - lastSave > 10000 && !saving) { lastSave = now; save(); }
  }
  async function save() {
    if (!ROW || !S) return; saving = true;
    try {
      const st = Object.assign({}, ROW, { snap: BL.encode(), t: Date.now() }); if (S.over) st.ph = 'over';
      let v = await commit(room, VER, st);
      if (!v) { const cur = await getLite(room); if (cur && cur.host !== PID) { hostChanged(cur.host); return; } const full = await get(room); if (full) { ROW = Object.assign(full.state, { snap: st.snap }); VER = full.version; v = await commit(room, VER, Object.assign({}, ROW, { snap: st.snap, host: PID })); } }
      if (v) { VER = typeof v === 'number' ? v : VER + 1; ROW = st; }
    } catch (e) { console.warn('save failed', e); } finally { saving = false; }
  }
  function queueEv(evs) { for (const e of evs) { if (e.k === 'disengage') continue; evq.push(e); } if (evq.length > 300) evq.splice(0, evq.length - 300); }
  function onPresence() {
    const st = chan.presenceState(); pres = new Set(Object.keys(st)); presSynced = true;
    if (PHASE === 'lobby') drawLobby();
  }
  async function checkHost() {
    try {
      const lite = await getLite(room); if (!lite) return;
      if (lite.version > VER) { if (lite.ph === 'lobby' || (ROW && ROW.ph !== lite.ph) || PHASE === 'lobby') { const full = await get(room); if (full) applyRow(full.state, full.version); } else { const prevHost = ROW && ROW.host; VER = lite.version; if (ROW) { ROW.host = lite.host; ROW.ph = lite.ph; } if (prevHost !== lite.host) hostChanged(lite.host); } }
    } catch (e) { }
    if (ROW && ROW.ph === 'lobby' && presSynced && performance.now() - joinedAt > 6000 && !pres.has(ROW.host)) {
      if (!hostGone) hostGone = Date.now();
      if (Date.now() - hostGone > 7000) { const cand = ROW.pl.map(p => p.pid).find(p => pres.has(p)); if (cand === PID) { hostGone = 0; await rowAct(st => { if (st.ph !== 'lobby' || st.host === PID) return false; st.host = PID; }).catch(() => {}); toast('The host left, so you run the lobby now'); } }
      return;
    }
    if (!ROW || ROW.ph !== 'play' || HOST || !presSynced || performance.now() - joinedAt < 6000) return;
    if (pres.has(ROW.host)) { hostGone = 0; return; }
    if (!hostGone) hostGone = Date.now();
    if (Date.now() - hostGone < 7000) return;
    const order = (ROW.pl || []).map(p => p.pid).filter(p => pres.has(p)); const cand = order[0] || [...pres].sort()[0];
    if (cand !== PID) return;
    const snap = S ? BL.encode() : ROW.snap;
    const ok = await rowAct(st => { if (st.host !== ROW.host && st.host !== PID) return false; st.host = PID; st.snap = snap; st.t = Date.now(); }).catch(() => false);
    if (ok && !HOST) { if (!S) { BL.setState(BL.decode(snap)); S = BL.S; } becomeHost(true); }
  }
  async function join(code) {
    leave(); MODE = 'online'; room = code; PHASE = 'joining'; VER = 0; ROW = null; HOST = false; lastQ = -1; seq = 0;
    showOv(`<div class="box"><h2>Connecting to ${esc(code)}...</h2><p class="muted">Warming up the diplomats.</p></div>`, 'online');
    try {
      const cur = await get(code);
      if (!cur) { showOv(`<div class="box"><h2>No room called ${esc(code)}</h2><p class="muted">Maybe it expired, maybe a typo. Either way, nobody is home.</p><button class="btn amber wide" id="bk">Back</button></div>`, 'online'); $('bk').onclick = () => { location.hash = ''; showMenu(); }; return; }
      const c = await client();
      chan = c.channel('bl-' + code, { config: { broadcast: { self: false }, presence: { key: PID } } })
        .on('broadcast', { event: 'd' }, ({ payload }) => onDelta(payload))
        .on('broadcast', { event: 'f' }, ({ payload }) => onFull(payload))
        .on('broadcast', { event: 'c' }, ({ payload }) => onCmd(payload))
        .on('broadcast', { event: 'r' }, ({ payload }) => onRes(payload))
        .on('broadcast', { event: 'need' }, () => { if (HOST) { if (performance.now() < pullUntil) needQ = true; else fullSend(); } })
        .on('broadcast', { event: 'pull' }, () => onPull())
        .on('broadcast', { event: 'pf' }, ({ payload }) => onPullFull(payload))
        .on('presence', { event: 'sync' }, onPresence)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'hex_games', filter: 'room=eq.' + code }, payload => { const n = payload.new; if (n && n.version > VER && room === code) { if (n.state && n.state.ph) applyRow(n.state, n.version); } })
        
        .subscribe(status => { subd = status === 'SUBSCRIBED'; if (status === 'SUBSCRIBED') { joinedAt = performance.now(); chan.track({ pid: PID, name: NAME }); if (!HOST && ROW && ROW.ph !== 'lobby') need(true); if (HOST && performance.now() < pullUntil) { pullUntil = Math.max(pullUntil, performance.now() + 1500); send('pull', { pid: PID }); } } });
      applyRow(cur.state, cur.version);
      if (cur.state.ph === 'lobby' && !cur.state.pl.some(p => p.pid === PID)) rowAct(st => { if (st.pl.some(p => p.pid === PID)) return false; if (st.pl.length >= 8) { toast('Room is full', true); return false; } st.pl.push({ pid: PID, name: NAME || 'Player', c: -1 }); }).catch(e => console.warn(e));
      poll = setInterval(checkHost, 3000);
    } catch (e) { console.error(e); showOv(`<div class="box"><h2>Could not reach the room</h2><p class="muted">${esc(e.message || e)}</p><button class="btn amber wide" id="bk">Back</button></div>`, 'online'); $('bk').onclick = () => { location.hash = ''; showMenu(); }; }
  }
  function leave() {
    if (poll) { clearInterval(poll); poll = null; }
    if (chan && sb) { try { chan.untrack(); } catch (e) { } sb.removeChannel(chan); chan = null; }
    if (MODE === 'online') { MODE = null; HOST = false; }
    subd = false; pres = new Set(); presSynced = false; tracker = null; evq = []; ROW = null; VER = 0;
  }
  async function createRoom() {
    const AB = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let code = 'BL'; for (let i = 0; i < 5; i++) code += AB[Math.floor(Math.random() * AB.length)];
    const st = { g: 'borderline', ph: 'lobby', host: PID, pl: [{ pid: PID, name: NAME, c: -1 }], set: Object.assign({}, soloSet), snap: null, t: Date.now() };
    await create(code, st); return code;
  }
  function drawLobby() {
    if (!ROW || PHASE !== 'lobby') return;
    const isHost = ROW.host === PID; const me = ROW.pl.find(p => p.pid === PID);
    const taken = new Map(ROW.pl.filter(p => p.c >= 0).map(p => [p.c, p]));
    pickC = me && me.c >= 0 ? me.c : -1; onPick = c => claim(c);
    const set = Object.assign({}, ROW.set);
    const here = p => p.pid === PID || pres.has(p.pid); const ready = () => ROW.pl.some(p => p.c >= 0 && here(p)) && ROW.pl.filter(here).every(p => p.c >= 0);
    showOv(`<div class="box" style="max-width:380px"><h2>🌐 War room</h2><div class="code">${esc(room)}</div><button class="btn amber wide" id="lCopy">📋 Copy invite link</button>
      <div class="field"><label>Commanders (${ROW.pl.length}/8)</label>${ROW.pl.map(p => `<div class="pl"><span class="on ${pres.has(p.pid) ? 'live' : ''}"></span><span class="n">${esc(p.name)}${p.pid === ROW.host ? ' 👑' : ''}${p.pid === PID ? ' <small class="muted">(you)</small>' : ''}</span><span class="c">${p.c >= 0 ? flag(p.c) + esc(cn(p.c)) : '<i>picking...</i>'}</span></div>`).join('')}</div>
      ${me ? `<div class="muted">👆 Click a country on the map to claim it. Everyone else gets run by AI.</div><div class="picks">${SUGGEST.slice(0, 8).map(n => { const i = CTRY.findIndex(c => c.n === n); const t = taken.get(i); return `<span class="chip" data-lp="${i}" style="${t ? 'opacity:.4' : ''}">${flag(i)}${esc(cn(i))}</span>`; }).join('')}</div>` : `<div class="field"><label>Your name</label><input id="lnm" maxlength="14" value="${esc(NAME)}"></div><button class="btn amber wide" id="lJoin">Join this room</button>`}
      ${setControls(set, isHost)}
      ${isHost ? `<button class="btn green wide" id="lStart" ${ready() ? '' : 'disabled'}>Start the war</button><div class="muted" style="text-align:center">${ready() ? 'Everyone here has a nation.' : 'Waiting for everyone to pick a nation.'}</div>` : '<p class="muted" style="text-align:center">The host starts the game.</p>'}
      <button class="btn ghost wide" id="lLeave">Leave room</button></div>`, 'lobby', true);
    $('lCopy').onclick = copyLink; $('lLeave').onclick = () => { rowAct(st => { st.pl = st.pl.filter(p => p.pid !== PID); if (st.host === PID && st.pl.length) st.host = st.pl[0].pid; }).catch(() => {}); leave(); location.hash = ''; showMenu(); };
    document.querySelectorAll('[data-lp]').forEach(e => e.onclick = () => { const i = +e.dataset.lp; flyTo(CTRY[i].cap, 4); claim(i); });
    if ($('lJoin')) $('lJoin').onclick = () => { NAME = $('lnm').value.trim().slice(0, 14); if (!NAME) return toast('Type a name first', true); localStorage.setItem('bl_name', NAME); rowAct(st => { if (st.pl.some(p => p.pid === PID)) return false; if (st.pl.length >= 8) { toast('Room is full', true); return false; } st.pl.push({ pid: PID, name: NAME, c: -1 }); }); };
    if (isHost) {
      bindSeg($('ov'), set, () => rowAct(st => { st.set = set; }));
      $('lStart').onclick = () => {
        SFX.unlock(); $('lStart').disabled = true;
        rowAct(st => { if (st.ph !== 'lobby') return false; st.pl = st.pl.filter(p => p.pid === PID || pres.has(p.pid)); if (!st.pl.length || !st.pl.every(p => p.c >= 0)) { toast('Not everyone picked', true); return false; } BL.newGame(st.set, st.pl.map(p => ({ pid: p.pid, name: p.name, c: p.c }))); st.ph = 'play'; st.host = PID; st.snap = BL.encode(); st.t = Date.now(); }).catch(e => { console.error(e); toast('Could not start', true); });
      };
    }
  }
  function claim(c) {
    if (!ROW || PHASE !== 'lobby') return;
    const me = ROW.pl.find(p => p.pid === PID); if (!me) return;
    if (ROW.pl.some(p => p.c === c && p.pid !== PID)) { toast(`${cn(c)} is taken`, true); return; }
    rowAct(st => { if (st.pl.some(p => p.c === c && p.pid !== PID)) { toast('Taken, pick another', true); return false; } const m = st.pl.find(p => p.pid === PID); if (!m) return false; m.c = c; }).then(ok => { if (ok) SFX.select(); });
  }
  return { join, leave, createRoom, send, pump, queueEv, claim, drawLobby, get room() { return room; }, get row() { return ROW; }, get holding() { return HOST && performance.now() < pullUntil; } };
})();
function copyLink() { const link = location.href.split('#')[0] + '#room=' + net.room; (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => toast('Invite link copied!')).catch(() => prompt('Copy this link:', link)); }
function showOnline() {
  showOv(`<div class="box"><h2>🌐 Online with friends</h2><p class="muted">One person hosts and runs the world. Everyone else picks a nation and joins with the code. If the host leaves, someone else takes over.</p>
    <div class="field"><label>Your name</label><input id="nm" maxlength="14" value="${esc(NAME)}" placeholder="Supreme Leader"></div>
    <button class="btn amber wide" id="oCreate">Create a room</button>
    <p class="muted" style="text-align:center;margin:14px 0 4px">or join one</p>
    <div class="field"><input id="code" maxlength="12" placeholder="Room code, like BLX7K2P" style="text-transform:uppercase"></div>
    <button class="btn wide" id="oJoin">Join room</button><button class="btn ghost wide" id="oBack">Back</button></div>`, 'online');
  const nameOk = () => { NAME = $('nm').value.trim().slice(0, 14); if (!NAME) { toast('Type your name first', true); $('nm').focus(); return false; } localStorage.setItem('bl_name', NAME); return true; };
  $('oBack').onclick = () => showMenu();
  $('oCreate').onclick = async () => { if (!nameOk()) return; $('oCreate').disabled = true; try { const code = await net.createRoom(); location.hash = 'room=' + code; } catch (e) { console.error(e); toast('Could not create a room. Are you online?', true); $('oCreate').disabled = false; } };
  $('oJoin').onclick = () => { if (!nameOk()) return; const code = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!/^[A-Z0-9]{4,12}$/.test(code)) return toast('That code looks off', true); location.hash = 'room=' + code; };
}
function showSpectate() {
  PHASE = 'play';
  const draw = () => showOv(`<div class="box" style="max-width:340px"><h2>Jump in</h2><p class="muted">This game is already running. Click any AI country on the map to take it over, or just watch the chaos.</p>${pickC >= 0 ? countryCard(pickC) : ''}
    <div class="field"><label>Your name</label><input id="snm" maxlength="14" value="${esc(NAME)}"></div>
    <button class="btn amber wide" id="sGo" ${pickC < 0 ? 'disabled' : ''}>Take over ${pickC >= 0 ? esc(cn(pickC)) : '...'}</button><button class="btn ghost wide" id="sWatch">Just watch</button></div>`, 'pick', true);
  onPick = c => { if (S.C[c].hum) { toast('A human already runs ' + cn(c), true); pickC = -1; } draw(); bind(); };
  const bind = () => {
    $('sWatch').onclick = () => { closeOv(); pickC = -1; };
    $('sGo').onclick = () => { NAME = $('snm').value.trim().slice(0, 14) || 'Player'; localStorage.setItem('bl_name', NAME); net.send('c', { pid: PID, n: 'claim', a: [pickC, NAME], r: 0 }); closeOv(); const c = pickC; pickC = -1; setTimeout(() => { if (S.C[c] && S.C[c].hum === PID) flyTo(S.C[c].cap, 4.5); }, 1500); };
  };
  draw(); bind();
}

// =============== main loop ===============
let acc = 0, lastF = performance.now();
function frame(now) {
  const dt = Math.min(0.25, (now - lastF) / 1000); lastF = now;
  try {
    if (S && HOST && MODE && PHASE === 'play' && !S.over && !S.pa && !(MODE === 'online' && net.holding)) {
      acc += dt * DPS[S.spd || 1]; let n = 0;
      while (acc >= 1 && n < 6) { BL.tick(); acc -= 1; n++; }
      if (acc > 3) acc = 0; if (n) dirty = true;
    }
    if (HOST) drainEvents();
    if (MODE === 'online') net.pump(now);
    if (S && PHASE !== 'menu') rebuildOwners(); else if (S && !ctrlKey) rebuildOwners();
    render(now); drawReticle(); uiTick(now);
  } catch (e) { console.error(e); }
  requestAnimationFrame(frame);
}
function boot() {
  resize(); loadTopo();
  cam.z = minZ() * 1.05; cam.x = 15; cam.y = -30; clampCam();
  $('loading').remove();
  const route = () => {
    const m = location.hash.match(/room=([A-Za-z0-9]+)/);
    if (m) { const code = m[1].toUpperCase(); if (!NAME) { showOv(`<div class="box"><h2>Joining ${esc(code)}</h2><div class="field"><label>Your name</label><input id="jnm" maxlength="14" placeholder="Supreme Leader"></div><button class="btn amber wide" id="jGo">Join</button><button class="btn ghost wide" id="jBack">Back</button></div>`, 'online'); $('jGo').onclick = () => { NAME = $('jnm').value.trim().slice(0, 14); if (!NAME) return toast('Type a name first', true); localStorage.setItem('bl_name', NAME); SFX.unlock(); net.join(code); }; $('jBack').onclick = () => { location.hash = ''; showMenu(); }; return; } net.join(code); }
    else if (MODE === 'online') { net.leave(); showMenu(); }
  };
  window.addEventListener('hashchange', route);
  showMenu(); route();
  requestAnimationFrame(frame);
}
// tiny debug hook for automated tests
window.BLUI = { get S() { return S; }, get selProv() { return selProv; }, get cam() { return cam; }, get ME() { return ME; }, get PHASE() { return PHASE; }, get HOST() { return HOST; }, toS, SEL, cmd, flyTo, pickProv, get STACKS() { return STACKS; }, net, clickAt, kbPoint };
boot();
})();
