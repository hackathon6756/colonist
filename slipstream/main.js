import * as THREE from './three.module.min.js';
import { buildTrack, parsePieces, encodeTrack, decodeTrack, validate, BUILTIN, THEMES, PIECES, PIECE_ORDER, C as CELL, H as LEVEL, HW } from './tracks.js';
import { World, DT, autopilot, placeCar } from './physics.js';
import { Runner } from './race.js';
import { Sfx } from './audio.js';
import { Room, newRoomCode, cleanCode, MAX_PLAYERS } from './net.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const COLORS = ['#ff3d6e', '#ffb020', '#2de2e6', '#7c5cff', '#39e07b', '#ff6bd6', '#f2f2f7', '#ff7a2e'];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = ms => { if (ms == null) return '--:--.---'; const neg = ms < 0; ms = Math.abs(Math.round(ms)); const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, x = ms % 1000; return (neg ? '-' : '') + m + ':' + String(s).padStart(2, '0') + '.' + String(x).padStart(3, '0'); };
const safeColor = c => typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#fff'; // colours arrive from other players
const fmtD = ms => (ms < 0 ? '-' : '+') + (Math.abs(ms) / 1000).toFixed(3);
const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
function lsGet(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Storage is full, could not save'); } }

// player id is per tab (sessionStorage), so two tabs on one computer are two drivers instead of one confused ghost
let PID = null; try { PID = sessionStorage.getItem('sl_pid'); } catch (e) { }
if (!PID) { PID = 'p' + Math.random().toString(36).slice(2, 11); try { sessionStorage.setItem('sl_pid', PID); } catch (e) { } }
const profile = lsGet('sl_profile', {});
if (!profile.name) profile.name = 'Racer' + Math.floor(100 + Math.random() * 900);
if (profile.color == null) profile.color = Math.floor(Math.random() * COLORS.length);
const saveProfile = () => lsSet('sl_profile', profile);
const myColor = () => COLORS[(room && room.me && typeof room.me.color === 'number') ? room.me.color : profile.color];
const sfx = new Sfx();

// built-in defs (with codes)
for (const b of BUILTIN) { b.pieces = parsePieces(b.p); b.code = encodeTrack(b); }
const myTracks = () => lsGet('sl_mytracks', []);

function toast(msg, ms = 2200) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), ms); }

// ======================= PC gate =======================
function isPC() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const fine = matchMedia('(any-pointer: fine)').matches;
  const touchOnly = navigator.maxTouchPoints > 0 && coarse && !fine;
  return !touchOnly && innerWidth >= 900;
}
let booted = false;
function checkGate() {
  const ok = isPC();
  $('gate').classList.toggle('on', !ok);
  if (ok && !booted) boot();
  return ok;
}

// ======================= renderer & scene =======================
let renderer, scene, camera, hemi, sunL, sky, skyU, sunSprite, clouds, islands, trackGroup = null, gateCurtain, partSmoke, partGlow, myCar, shadowTex, glowTex;
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
const srgbLin = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

// ======================= graphics quality =======================
// Presets plus an Auto ladder. pr = render resolution relative to CSS pixels (capped by the screen's own DPR).
const GFX_PRESETS = {
  low: { pr: 0.75, aa: false, clouds: 70, parts: 0.35, far: 1500, fog: [170, 1000], glow: false, lines: false, blur: false },
  medium: { pr: 1, aa: false, clouds: 140, parts: 0.7, far: 2300, fog: [200, 1200], glow: true, lines: true, blur: false },
  high: { pr: 1.5, aa: true, clouds: 220, parts: 1, far: 3200, fog: [220, 1300], glow: true, lines: true, blur: true },
};
const AUTO_LADDER = [
  { ...GFX_PRESETS.low, pr: 0.6, name: 'Low' }, { ...GFX_PRESETS.low, name: 'Low' }, { ...GFX_PRESETS.medium, pr: 0.9, name: 'Medium' },
  { ...GFX_PRESETS.medium, name: 'Medium' }, { ...GFX_PRESETS.high, pr: 1.25, aa: false, name: 'High' }, { ...GFX_PRESETS.high, name: 'High' },
];
const GFX = { setting: lsGet('sl_gfx', 'auto'), showFps: !!lsGet('sl_fps', false), shake: lsGet('sl_shake', true) !== false, sens: clamp(+lsGet('sl_sens', 1) || 1, 0.7, 1.6), lvl: clamp(lsGet('sl_gfx_lvl', 3) | 0, 0, AUTO_LADDER.length - 1), cur: null, aa: null };
if (!['auto', 'low', 'medium', 'high'].includes(GFX.setting)) GFX.setting = 'auto';
// Auto controller state: 1 s windows of real frame times, hysteresis, and a ceiling that backs off after failed upgrades
const AUTO = { winT: 0, winN: 0, bad: 0, good: 0, cool: 1.5, upAt: -1e9, ceil: AUTO_LADDER.length - 1, ceilUntil: 0, fails: 0, lastFps: 60, saveAt: 0 };
function gfxTarget() { return GFX.setting === 'auto' ? AUTO_LADDER[GFX.lvl] : { ...GFX_PRESETS[GFX.setting], name: GFX.setting[0].toUpperCase() + GFX.setting.slice(1) }; }
function makeRenderer(aa) {
  const r = new THREE.WebGLRenderer({ antialias: aa, powerPreference: 'high-performance' });
  r.domElement.id = 'c3d'; r.domElement.tabIndex = 0;
  return r;
}
// MSAA can only change by making a new context. Only done between races (or when the player picks a preset).
function ensureAA(force) {
  const want = gfxTarget().aa;
  if (renderer && GFX.aa === want) return;
  if (renderer && !force && S && S.kind !== 'attract' && performance.now() > S.goPerf) return; // never mid race
  const old = renderer, focused = old && document.activeElement === old.domElement;
  renderer = makeRenderer(want); GFX.aa = want;
  if (old) { old.domElement.replaceWith(renderer.domElement); old.dispose(); try { old.forceContextLoss(); } catch (e) { } }
  else document.body.prepend(renderer.domElement);
  renderer.setSize(innerWidth, innerHeight);
  bindCanvas(renderer.domElement);
  GFX.cur = null; applyGfx();
  if (focused) renderer.domElement.focus();
}
function applyGfx() {
  const q = gfxTarget(), dpr = devicePixelRatio || 1;
  const pr = Math.min(q.pr, Math.min(1.5, Math.max(1, dpr)));
  const key = pr + '|' + q.clouds + '|' + q.far + '|' + q.glow + '|' + q.blur + '|' + q.lines;
  if (GFX.cur && GFX.cur.key === key) return;
  GFX.cur = { ...q, pr, key };
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);
  if (clouds) clouds.count = q.clouds;
  camera.far = q.far; camera.updateProjectionMatrix();
  scene.fog.near = q.fog[0]; scene.fog.far = q.fog[1];
  sky.scale.setScalar(q.far * 0.9 / 2400);
  partSmoke.scale = partGlow.scale = q.parts;
  for (const c of allCars()) c.glow.visible = q.glow;
  document.body.classList.toggle('lowfx', !q.blur);
  updFpsBox(true);
}
function allCars() { const l = [myCar]; if (S) { if (S.ghostCar) l.push(S.ghostCar); for (const r of S.remotes.values()) l.push(r.car); } return l.filter(Boolean); }
function setGfx(v) {
  GFX.setting = v; lsSet('sl_gfx', v);
  AUTO.bad = AUTO.good = 0; AUTO.cool = 1.5; AUTO.ceil = AUTO_LADDER.length - 1; AUTO.fails = 0;
  GFX.cur = null; ensureAA(true); applyGfx();
}
function autoStep(d) {
  const n = clamp(GFX.lvl + d, 0, AUTO_LADDER.length - 1);
  if (n === GFX.lvl) return;
  const now = performance.now();
  if (d < 0 && now - AUTO.upAt < 9000) { // the last upgrade did not hold: stop trying that level for a while
    AUTO.fails++; AUTO.ceil = n; AUTO.ceilUntil = now + 30000 * Math.pow(2, Math.min(4, AUTO.fails - 1));
  }
  if (d > 0) AUTO.upAt = now;
  GFX.lvl = n; AUTO.bad = AUTO.good = 0; AUTO.cool = 1.2;
  applyGfx();
  if (now - AUTO.saveAt > 3000) { AUTO.saveAt = now; lsSet('sl_gfx_lvl', n); } else setTimeout(() => lsSet('sl_gfx_lvl', GFX.lvl), 3100);
}
// called once per rendered frame with the real frame interval (ms)
function autoTick(ms) {
  if (ms > 250) return; // hitch, tab switch or shader compile: not representative
  AUTO.winT += ms; AUTO.winN++;
  if (AUTO.winT < 1000) return;
  const f = AUTO.winN * 1000 / AUTO.winT; AUTO.winT = 0; AUTO.winN = 0; AUTO.lastFps = f;
  if (GFX.setting !== 'auto') return;
  if (AUTO.cool > 0) { AUTO.cool -= 1; return; }
  const now = performance.now();
  if (now > AUTO.ceilUntil) AUTO.ceil = AUTO_LADDER.length - 1;
  if (f < 50) { AUTO.good = 0; AUTO.bad++; if (f < 32 && AUTO.bad >= 1) autoStep(-2); else if (AUTO.bad >= 2) autoStep(-1); }
  else if (f >= 57) { AUTO.bad = 0; AUTO.good++; if (AUTO.good >= 5 && GFX.lvl < AUTO.ceil) autoStep(1); }
  else { AUTO.bad = 0; AUTO.good = 0; }
}
function updFpsBox(force) {
  const el = $('fpsBox'); if (!el) return;
  el.classList.toggle('on', GFX.showFps);
  if (!GFX.showFps) return;
  const now = performance.now(); if (!force && now - (updFpsBox.t || 0) < 500) return; updFpsBox.t = now;
  const f = fps, c = f >= 50 ? '' : f >= 30 ? 'mid' : 'bad', q = GFX.cur || gfxTarget();
  const ms = PERF.recent;
  el.innerHTML = `<b class="${c}">${Math.round(f)} fps</b> · cpu ${ms.toFixed(1)} ms · ${GFX.setting === 'auto' ? 'Auto ' : ''}${q.name || ''} ${(q.pr || 1).toFixed(2)}x${GFX.aa ? ' AA' : ''}`;
}

function initScene() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.3, 3200);
  hemi = new THREE.HemisphereLight(0xffffff, 0x556070, 1.25); scene.add(hemi);
  sunL = new THREE.DirectionalLight(0xffffff, 1.7); sunL.position.set(-0.45, 1, 0.35); scene.add(sunL);
  scene.fog = new THREE.Fog(0xbfe0ff, 220, 1300);
  // sky dome
  skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, deep: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3(-0.45, 0.35, 0.6).normalize() } };
  // The gradient is evaluated per vertex (rings packed tight around the horizon) and the sun is a sprite:
  // the old per-pixel version cost a full-screen shader pass, the single biggest GPU item on weak laptops.
  const sg = new THREE.SphereGeometry(2400, 40, 44), sp = sg.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), lat = Math.asin(clamp(y / 2400, -1, 1)), h = Math.hypot(x, z) || 1;
    const nl = Math.sign(lat) * Math.pow(Math.abs(lat) / (Math.PI / 2), 1.7) * Math.PI / 2, c = Math.cos(nl) * 2400;
    sp.setXYZ(i, x / h * c, Math.sin(nl) * 2400, z / h * c);
  }
  sky = new THREE.Mesh(sg, new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 deep; uniform vec3 sunC; uniform vec3 sunD; varying vec3 vC;
      vec3 toSRGB(vec3 c){ c = max(c, vec3(0.0)); return mix(c * 12.92, pow(c, vec3(0.41666)) * 1.055 - 0.055, step(0.0031308, c)); }
      void main(){ vec3 d = normalize(position); float h = d.y; vec3 c;
        if (h > 0.0) { c = mix(bot, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.15, 0.75, h)); }
        else { c = mix(bot, deep, smoothstep(0.0, 0.25, -h)); }
        float s = max(0.0, dot(d, normalize(sunD)));
        c += sunC * (pow(s, 18.0) * 0.28 + pow(s, 120.0) * 0.25);
        vC = toSRGB(c);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }',
  }));
  sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: null, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  sunSprite.position.copy(skyU.sunD.value).multiplyScalar(2300); sunSprite.scale.setScalar(260);
  sky.add(sunSprite);
  // drawn last among opaque objects (depth tested), so only pixels the world leaves uncovered run the sky shader
  sky.renderOrder = 10; sky.frustumCulled = false; scene.add(sky);
  // clouds (instanced)
  const cg = new THREE.IcosahedronGeometry(1, 1);
  clouds = new THREE.InstancedMesh(cg, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, emissive: 0x666677 }), 220);
  clouds.frustumCulled = false; scene.add(clouds);
  const ig = new THREE.ConeGeometry(1, 1.6, 6); ig.rotateX(Math.PI); ig.translate(0, -0.8, 0);
  const tg = new THREE.CylinderGeometry(1, 1, 0.25, 6); tg.translate(0, 0.12, 0);
  islands = [new THREE.InstancedMesh(ig, new THREE.MeshLambertMaterial({ color: 0x8a6a5a, flatShading: true }), 14), new THREE.InstancedMesh(tg, new THREE.MeshLambertMaterial({ color: 0x6fd17a, flatShading: true }), 14)];
  islands.forEach(m => { m.frustumCulled = false; scene.add(m); });
  // next-gate curtain
  gateCurtain = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 + 1.4, 6.2), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(gateCurtain);
  // blob shadow texture
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sx = sc.getContext('2d');
  const gr = sx.createRadialGradient(32, 32, 4, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sx.fillStyle = gr; sx.fillRect(0, 0, 64, 64);
  shadowTex = new THREE.CanvasTexture(sc);
  const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d');
  const g2 = gx.createRadialGradient(32, 32, 2, 32, 32, 31); g2.addColorStop(0, 'rgba(255,255,255,1)'); g2.addColorStop(0.5, 'rgba(255,255,255,.35)'); g2.addColorStop(1, 'rgba(255,255,255,0)'); gx.fillStyle = g2; gx.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(gc);
  sunSprite.material.map = glowTex; sunSprite.material.needsUpdate = true;
  partSmoke = new Particles(500, false); partGlow = new Particles(500, true);
  scene.add(partSmoke.points, partGlow.points);
  myCar = makeCar(COLORS[profile.color], false);
  scene.add(myCar.group);
  ensureAA(true);
  addEventListener('resize', onResize);
}
function onResize() {
  if (!renderer) { checkGate(); return; }
  GFX.cur = null; applyGfx();
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  $('fx').width = innerWidth; $('fx').height = innerHeight;
  checkGate();
}

// ---------- particles ----------
class Particles {
  constructor(n, additive) {
    this.n = n; this.i = 0; this.scale = 1; this.live = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.grow = new Float32Array(n); this.a0 = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    this.u = { scale: { value: 600 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale; void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC, vA * smoothstep(0.5, 0.12, d)); }',
    }));
    this.points.frustumCulled = false; this.points.visible = false;
    g.setDrawRange(0, n);
  }
  emit(p, v, c, size, life, grow = 0, a = 1) {
    if (this.scale < 1 && Math.random() > this.scale) return;
    this.live = this.n; this.points.visible = true;
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos.set(p, i * 3); this.vel.set(v, i * 3); this.col.set(c, i * 3);
    this.size[i] = size; this.life[i] = life; this.max[i] = life; this.grow[i] = grow; this.a0[i] = a; this.alpha[i] = a;
  }
  update(dt) {
    if (!this.live) return; // nothing alive: no loop, no buffer upload
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      alive++;
      this.life[i] -= dt;
      const k = i * 3; this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const dr = Math.exp(-2.5 * dt); this.vel[k] *= dr; this.vel[k + 1] *= dr; this.vel[k + 2] *= dr;
      this.size[i] += this.grow[i] * dt;
      this.alpha[i] = Math.max(0, this.life[i] / this.max[i]) * this.a0[i];
    }
    this.live = alive ? this.n : 0; // one more pass after the last one dies so its alpha is zeroed on the GPU
    if (!alive) { this.alpha.fill(0); this.points.visible = false; }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.size.needsUpdate = true; g.attributes.alpha.needsUpdate = true; g.attributes.color.needsUpdate = true;
    this.u.scale.value = innerHeight * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360)); // gl_PointSize is in buffer pixels
  }
}

// ---------- car model ----------
let carGeos = null;
function mergeGeos(parts) {
  const pos = [], nor = [], col = [];
  for (const { g, c } of parts) {
    const gg = g.index ? g.toNonIndexed() : g;
    const p = gg.attributes.position.array, n = gg.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    const cl = c.map(srgbLin);
    for (let i = 0; i < p.length / 3; i++) col.push(cl[0], cl[1], cl[2]);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
function buildCarGeos() {
  const prof = (pts, depth) => { const s = new THREE.Shape(); pts.forEach(([z, y], i) => i ? s.lineTo(z, y) : s.moveTo(z, y)); const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); g.rotateY(-Math.PI / 2); return g; };
  const body = prof([[-2.1, 0.3], [2.2, 0.3], [2.28, 0.52], [0.95, 0.8], [0.1, 1.22], [-1.0, 1.22], [-1.9, 0.92], [-2.15, 0.88]], 1.9);
  const nose = new THREE.BoxGeometry(1.5, 0.1, 0.6); nose.translate(0, 0.33, 2.3);
  const wing = new THREE.BoxGeometry(2.0, 0.07, 0.5); wing.translate(0, 1.22, -1.85);
  const W = { g: [], c: [] };
  const glass = prof([[0.99, 0.78], [0.13, 1.19], [-0.98, 1.19], [-1.86, 0.9], [-1.5, 0.8]], 1.96);
  const parts = [{ g: glass, c: [0.08, 0.1, 0.18] }];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = new THREE.CylinderGeometry(0.42, 0.42, 0.36, 10); w.rotateZ(Math.PI / 2); w.translate(sx * 0.97, 0.42, sz * 1.38);
    parts.push({ g: w, c: [0.07, 0.07, 0.09] });
    const hub = new THREE.CylinderGeometry(0.2, 0.2, 0.38, 6); hub.rotateZ(Math.PI / 2); hub.translate(sx * 0.98, 0.42, sz * 1.38);
    parts.push({ g: hub, c: [0.75, 0.78, 0.85] });
  }
  for (const sx of [-1, 1]) {
    const hl = new THREE.BoxGeometry(0.5, 0.1, 0.06); hl.rotateX(-0.25); hl.translate(sx * 0.58, 0.5, 2.22); parts.push({ g: hl, c: [1, 1, 0.9] });
    const tl = new THREE.BoxGeometry(0.55, 0.12, 0.06); tl.translate(sx * 0.6, 0.78, -2.14); parts.push({ g: tl, c: [1, 0.1, 0.25] });
    const st = new THREE.BoxGeometry(0.08, 0.3, 0.2); st.translate(sx * 0.6, 1.05, -1.85); parts.push({ g: st, c: [0.1, 0.1, 0.12] });
  }
  return { body: mergeGeos([{ g: body, c: [1, 1, 1] }, { g: nose, c: [0.85, 0.85, 0.85] }, { g: wing, c: [1, 1, 1] }]), detail: mergeGeos(parts) };
}
function makeCar(color, ghost) {
  if (!carGeos) carGeos = buildCarGeos();
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(color), vertexColors: true, transparent: ghost, opacity: ghost ? 0.42 : 1, depthWrite: !ghost });
  const detMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: ghost, opacity: ghost ? 0.35 : 1, depthWrite: !ghost });
  const b = new THREE.Mesh(carGeos.body, bodyMat), d = new THREE.Mesh(carGeos.detail, detMat);
  group.add(b, d);
  const glow = new THREE.Mesh(carGeos.glow || (carGeos.glow = new THREE.PlaneGeometry(4.2, 7)), new THREE.MeshBasicMaterial({ color: new THREE.Color(color), map: glowTex, transparent: true, opacity: ghost ? 0.35 : 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06; group.add(glow);
  const sh = new THREE.Mesh(carGeos.shadow || (carGeos.shadow = new THREE.PlaneGeometry(3.2, 5.6)), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: ghost ? 0.4 : 1 }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.04;
  group.add(sh);
  glow.visible = !GFX.cur || GFX.cur.glow;
  return { group, bodyMat, detMat, glow, setColor(c) { bodyMat.color.set(c); glow.material.color.set(c); } };
}
// geometry is shared by every car; only the per-car materials need freeing
function freeCar(car) { scene.remove(car.group); car.group.traverse(o => { if (o.material) o.material.dispose(); }); }
function setCarPose(car, p, f, u) {
  V1.set(f[0], f[1], f[2]); V2.set(u[0], u[1], u[2]); V3.crossVectors(V2, V1).normalize();
  V1.crossVectors(V3, V2).normalize();
  tmpM.makeBasis(V3, V2, V1); car.group.quaternion.setFromRotationMatrix(tmpM);
  car.group.position.set(p[0], p[1], p[2]);
}

// ---------- track scene ----------
let sceneKey = null, mapPath = null, curT = null;
function makeMesh(buf, basic) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.p, 3));
  const c = new Float32Array(buf.c.length); for (let i = 0; i < c.length; i++) c[i] = srgbLin(buf.c[i]);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!basic) g.computeVertexNormals();
  return new THREE.Mesh(g, basic ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true }));
}
function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function setScene(T, key, force) {
  curT = T;
  if (!T.bounds) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const s of T.samples) { x0 = Math.min(x0, s.p[0]); x1 = Math.max(x1, s.p[0]); z0 = Math.min(z0, s.p[2]); z1 = Math.max(z1, s.p[2]); }
    T.bounds = { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.max(x1 - x0, z1 - z0) / 2 + 30 };
  }
  if (!force && key && key === sceneKey) return;
  sceneKey = key;
  if (trackGroup) { scene.remove(trackGroup); trackGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  trackGroup = new THREE.Group();
  trackGroup.add(makeMesh(T.lit, false), makeMesh(T.glow, true));
  scene.add(trackGroup);
  const th = T.theme;
  skyU.top.value.set(th.skyTop); skyU.mid.value.set(th.skyMid); skyU.bot.value.set(th.skyBot); skyU.deep.value.set(th.cloud).lerp(new THREE.Color(th.skyMid), 0.5); skyU.sunC.value.set(th.sun); sunSprite.material.color.set(th.sun).multiplyScalar(1.6);
  scene.fog.color.set(th.fog);
  hemi.color.set(th.skyMid).lerp(new THREE.Color('#ffffff'), 0.6); hemi.groundColor.set(th.skyBot).multiplyScalar(0.6);
  sunL.color.set(th.sun);
  const dark = T.themeIndex === 2 || T.themeIndex === 4;
  hemi.intensity = dark ? 0.95 : 1.25; sunL.intensity = dark ? 0.9 : 1.7;
  const { x0, x1, z0, z1 } = T.bounds;
  const R = rng(T.samples.length * 7919 + T.themeIndex);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  clouds.material.color.set(th.cloud); clouds.material.emissive.set(th.cloud).multiplyScalar(dark ? 0.15 : 0.45);
  for (let i = 0; i < clouds.count; i++) {
    const a = R() * Math.PI * 2, rr = (i < 140 ? R() * (T.bounds.r + 250) : T.bounds.r + 350 + R() * 700);
    const y = i < 140 ? T.minY - 45 - R() * 40 : T.minY - 60 + R() * 140;
    ps.set(T.bounds.cx + Math.cos(a) * rr, y, T.bounds.cz + Math.sin(a) * rr);
    const s = i < 140 ? 14 + R() * 26 : 30 + R() * 60;
    sc.set(s * (1 + R()), s * (0.45 + R() * 0.3), s * (1 + R() * 0.8));
    q.setFromAxisAngle(V1.set(0, 1, 0), R() * 6);
    clouds.setMatrixAt(i, m.compose(ps, q, sc));
  }
  clouds.instanceMatrix.needsUpdate = true;
  islands[1].material.color.set(dark ? '#3f8a6a' : '#6fd17a');
  for (let i = 0; i < 14; i++) {
    let x, z, ok = false, tries = 0;
    while (!ok && tries++ < 30) {
      const a = R() * Math.PI * 2, rr = T.bounds.r * 0.6 + 60 + R() * 260;
      x = T.bounds.cx + Math.cos(a) * rr; z = T.bounds.cz + Math.sin(a) * rr;
      ok = T.samples.every(s => Math.hypot(s.p[0] - x, s.p[2] - z) > 55);
    }
    const s = 10 + R() * 22, y = T.minY - 20 + R() * 40;
    ps.set(x, y, z); q.setFromAxisAngle(V1.set(0, 1, 0), R() * 6); sc.set(s, s * (0.8 + R() * 0.8), s);
    islands[0].setMatrixAt(i, m.compose(ps, q, sc)); islands[1].setMatrixAt(i, m.compose(ps, q, sc.set(s, s, s)));
  }
  islands.forEach(x => x.instanceMatrix.needsUpdate = true);
  // minimap path
  const mc = document.createElement('canvas'); mc.width = mc.height = 190; const cx = mc.getContext('2d');
  const span = Math.max(x1 - x0, z1 - z0) || 1, sc2 = 160 / span;
  const toMap = (x, z) => [95 + (T.bounds.cx - x) * sc2, 95 - (z - T.bounds.cz) * sc2];
  mapPath = { canvas: mc, toMap };
  cx.lineCap = cx.lineJoin = 'round';
  const drawPath = (w, col) => {
    cx.strokeStyle = col; cx.lineWidth = w; cx.beginPath(); let gap = false;
    T.samples.forEach((s, i) => { const [a, b] = toMap(s.p[0], s.p[2]); if (i === 0 || gap) cx.moveTo(a, b); else cx.lineTo(a, b); gap = s.gap; });
    cx.stroke();
  };
  drawPath(7, 'rgba(0,0,0,.45)'); drawPath(3.5, 'rgba(255,255,255,.85)');
  for (const g of T.gates) { const [a, b] = toMap(g.p[0], g.p[2]); cx.fillStyle = g.kind === 'cp' ? '#ffd23f' : '#ff3d8b'; cx.beginPath(); cx.arc(a, b, 3.5, 0, 7); cx.fill(); }
  const [sa, sb] = toMap(T.spawn.p[0], T.spawn.p[2]); cx.fillStyle = '#39ff9c'; cx.fillRect(sa - 3, sb - 3, 6, 6);
}

// ======================= input =======================
const keys = {};       // live keyboard state (UI, sounds)
const simKeys = {};    // keyboard state as the simulation sees it, replayed tick by tick from timestamped events
const keyQ = [];
const SIM_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
function queueKey(e, down) {
  if (!SIM_KEYS.has(e.code)) return;
  keyQ.push({ t: e.timeStamp || performance.now(), c: e.code, d: down });
  if (keyQ.length > 200) keyQ.splice(0, keyQ.length - 200).forEach(k => simKeys[k.c] = k.d);
}
function flushKeys(t) { while (keyQ.length && keyQ[0].t <= t) { const k = keyQ.shift(); simKeys[k.c] = k.d; } }
function clearKeys() { for (const k in keys) keys[k] = false; for (const k in simKeys) simKeys[k] = false; keyQ.length = 0; }
function simInput() {
  const k = simKeys;
  return { thr: !!(k.KeyW || k.ArrowUp), brk: !!(k.KeyS || k.ArrowDown), left: !!(k.KeyA || k.ArrowLeft), right: !!(k.KeyD || k.ArrowRight), hb: !!k.Space, sens: GFX.sens };
}
const typing = () => { const a = document.activeElement; return a && ((a.tagName === 'INPUT' && a.type !== 'range') || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT'); };

// ======================= sessions =======================
// S = current race session (solo / online / test / attract)
let S = null, mode = 'menu', camMode = lsGet('sl_cam', 0), paused = false, pauseAt = 0;
const TEST = { auto: false };

function trackKey(def) { if (def.id) return 'b_' + def.id + '_' + def.laps; let h = 0; const s = def.code.split('.').slice(4).join('.') + '|' + def.theme; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return 'c_' + (h >>> 0).toString(36) + '_' + def.laps; }
const getPB = def => lsGet('sl_pb_' + trackKey(def), null);

function defFrom(obj, laps) {
  const d = { id: obj.id, name: obj.name, theme: obj.theme, laps: laps || obj.laps, pieces: obj.pieces, diff: obj.diff, blurb: obj.blurb };
  d.code = encodeTrack(d);
  return d;
}

function startSession(kind, def, opt = {}) {
  endSession();
  ensureAA(); // a pending antialias change lands here, hidden behind the countdown
  const T = buildTrack(def);
  T.laps = T.closed ? Math.max(1, def.laps || 1) : 1;
  setScene(T, def.code + '|' + T.laps);
  const world = new World(T);
  const runner = new Runner(T, world);
  S = {
    kind, def, T, world, runner, goPerf: opt.goPerf || performance.now() + 3200, simTick: 0, frac: 0,
    prev: { p: runner.car.p.slice(), f: runner.car.f.slice(), u: runner.car.u.slice() },
    lastCount: null, rec: [], ghost: null, remotes: new Map(), sendAcc: 0, finishedShown: false, ap: { off: TEST.off || 0 }, raceId: opt.raceId || null,
    shake: 0, fovKick: 0, camF: runner.car.f.slice(), camU: [0, 1, 0], pb: kind === 'attract' ? null : getPB(def), lastPos: null, evq: {},
  };
  S.rec.push(...runner.car.p, ...carQuat(runner.car)); // frame 0 = the grid, so ghost frame i is tick 4i
  if ((kind === 'solo' || kind === 'test') && S.pb && S.pb.ghost) S.ghost = decodeGhost(S.pb.ghost);
  if (S.ghost) { S.ghostCar = makeCar('#ffffff', true); scene.add(S.ghostCar.group); S.ghostTag = makeTag('Your best', '#ffffff'); }
  myCar.setColor(myColor());
  myCar.group.visible = true;
  gateCurtain.visible = kind !== 'attract';
  if (kind !== 'attract') {
    document.body.classList.add('racing');
    $('hBanner').classList.remove('on');
    $('hTR').style.display = kind === 'online' ? '' : 'none';
    $('hHint').innerHTML = '<b>W</b><b>A</b><b>S</b><b>D</b> drive · <b>Space</b> drift · <b>R</b> last checkpoint · ' + (kind === 'online' ? '' : '<b>T</b> restart · ') + '<b>C</b> camera · <b>Esc</b> ' + (kind === 'online' ? 'menu' : 'pause');
    $('hNet').textContent = '';
    renderer.domElement.focus();
  }
  return S;
}
function endSession() {
  if (!S) return;
  for (const r of S.remotes.values()) { freeCar(r.car); r.tag.remove(); }
  if (S.ghostCar) { freeCar(S.ghostCar); S.ghostTag.remove(); }
  S = null; paused = false;
  document.body.classList.remove('racing');
  $('fx').getContext('2d').clearRect(0, 0, innerWidth, innerHeight); fxDirty = false;
  sfx.drive(0, false, 0, 0, false, false);
}
function makeTag(name, color) { const d = document.createElement('div'); d.className = 'tag'; d.style.setProperty('--c', color); d.textContent = name; $('labels').appendChild(d); return d; }

// ghost encoding: 30 Hz frames of pos (cm, int32) + quat (int16)
function encodeGhost(frames) {
  const n = frames.length / 7, buf = new ArrayBuffer(n * 20), dv = new DataView(buf);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) dv.setInt32(i * 20 + k * 4, Math.round(frames[i * 7 + k] * 100), true);
    for (let k = 0; k < 4; k++) dv.setInt16(i * 20 + 12 + k * 2, Math.round(frames[i * 7 + 3 + k] * 32767), true);
  }
  let s = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096));
  return btoa(s);
}
function decodeGhost(b64) {
  try {
    const s = atob(b64), u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    const dv = new DataView(u8.buffer), n = Math.floor(u8.length / 20), out = new Float32Array(n * 7);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) out[i * 7 + k] = dv.getInt32(i * 20 + k * 4, true) / 100; for (let k = 0; k < 4; k++) out[i * 7 + 3 + k] = dv.getInt16(i * 20 + 12 + k * 2, true) / 32767; }
    return out;
  } catch (e) { return null; }
}

// ---------- the frame loop ----------
let lastNow = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60;
// CPU cost per frame, split by stage (ms, running sums for __sl.perf)
const PERF = { n: 0, sim: 0, upd: 0, part: 0, render: 0, frame: 0, steps: 0, tSim: 0, recent: 0 };
const gateEl = $('gate');
function frame(now) {
  requestAnimationFrame(frame);
  if (!gateEl.classList.contains('on')) {
    const t0 = performance.now();
    if (!document.hidden) autoTick(now - lastNow);
    const dt = Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
    fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    PERF.tSim = 0;
    if (mode === 'editor') editorFrame(dt);
    else if (S) sessionFrame(now, dt);
    const t1 = performance.now();
    partSmoke.update(dt); partGlow.update(dt);
    sky.position.copy(camera.position);
    const t2 = performance.now();
    renderer.render(scene, camera);
    const t3 = performance.now();
    PERF.n++; PERF.sim += PERF.tSim; PERF.upd += t1 - t0 - PERF.tSim; PERF.part += t2 - t1; PERF.render += t3 - t2; PERF.frame += t3 - t0;
    PERF.recent += (t3 - t0 - PERF.recent) * 0.05;
    if (GFX.showFps) updFpsBox();
  } else lastNow = now;
}

function sessionFrame(now, dt) {
  const s = S, R = s.runner, car = R.car;
  let alpha = 1;
  if (s.kind === 'attract') {
    s.acc = (s.acc || 0) + dt;
    let n = 0;
    while (s.acc >= DT && n < 30) {
      s.acc -= DT; n++;
      savePrev(s);
      const ev = R.step(autopilot(car, s.T, s.ap), false);
      if (R.finished || ev.respawn) { R.reset(); s.ap = {}; savePrev(s); }
    }
    alpha = s.acc / DT;
    flushKeys(now);
  } else if (!paused) {
    const el = (now - s.goPerf) / 1000;
    // countdown
    if (el < 0) {
      const n = Math.ceil(-el);
      if (n <= 3 && n !== s.lastCount) { s.lastCount = n; countPop(String(n)); sfx.beep(false); }
    } else if (s.lastCount !== 0) { s.lastCount = 0; countPop('GO!'); sfx.beep(true); }
    if (el >= 0) {
      const target = Math.floor(el / DT);
      let steps = target - s.simTick;
      if (steps > 240) {
        // a long stall (tab hidden mid race): the clock kept running, the car did not; keep the ghost recording in step
        const skip = steps - 240, q = carQuat(car);
        for (let k = 1; k <= skip; k++) if (!R.finished && (s.simTick + k) % 4 === 0) s.rec.push(car.p[0], car.p[1], car.p[2], ...q);
        s.simTick += skip; if (!R.finished) R.tick += skip; steps = 240;
        flushKeys(s.goPerf + s.simTick * DT * 1000);
      }
      const evs = {}, ts0 = performance.now();
      PERF.steps += steps;
      for (let i = 0; i < steps; i++) {
        savePrev(s);
        // keys are replayed at the tick they were pressed (event timestamps), so a 20 ms tap counts at 30 fps
        // exactly like it does at 144 fps, and nothing waits for the next frame
        flushKeys(s.goPerf + (s.simTick + 1) * DT * 1000);
        const inp = TEST.auto || (R.finished && s.kind !== 'online') ? autopilot(car, s.T, s.ap) : simInput();
        if (R.finished) { inp.thr = false; inp.brk = true; }
        const ev = R.step(inp, false);
        if (ev.respawn) savePrev(s);
        s.simTick++;
        if (!R.finished && s.simTick % 4 === 0) { V1.set(0, 0, 0); s.rec.push(car.p[0], car.p[1], car.p[2], ...carQuat(car)); }
        for (const k in ev) evs[k] = ev[k];
        if (ev.gate) onGate(ev.gate);
        if (ev.finish != null) onFinish(ev.finish);
      }
      PERF.tSim += performance.now() - ts0;
      handleEvents(evs);
      alpha = el / DT - s.simTick;
    } else { alpha = 1; flushKeys(now); }
  } else flushKeys(now);
  alpha = clamp(alpha, 0, 1);
  // interpolate my car pose
  const p = lerp3(s.prev.p, car.p, alpha, IP.p), f = lerp3(s.prev.f, car.f, alpha, IP.f), u = lerp3(s.prev.u, car.u, alpha, IP.u);
  setCarPose(myCar, p, f, u);
  myCar.group.children[3].visible = true;
  // effects
  effects(dt, p, f, u);
  // ghost (solo best)
  if (s.ghost) {
    const t = (s.simTick + alpha) / 4, n = s.ghost.length / 7;
    const i = Math.min(n - 1, Math.floor(t)), j = Math.min(n - 1, i + 1), a = clamp(t - i, 0, 1);
    const G = s.ghost;
    const gp = IP.g; gp[0] = G[i * 7] + (G[j * 7] - G[i * 7]) * a; gp[1] = G[i * 7 + 1] + (G[j * 7 + 1] - G[i * 7 + 1]) * a; gp[2] = G[i * 7 + 2] + (G[j * 7 + 2] - G[i * 7 + 2]) * a;
    s.ghostCar.group.position.set(gp[0], gp[1], gp[2]);
    tmpQ.set(G[i * 7 + 3], G[i * 7 + 4], G[i * 7 + 5], G[i * 7 + 6]).normalize();
    s.ghostCar.group.quaternion.copy(tmpQ).slerp(tmpQ2.set(G[j * 7 + 3], G[j * 7 + 4], G[j * 7 + 5], G[j * 7 + 6]).normalize(), a);
    s.ghostCar.group.visible = performance.now() > s.goPerf;
    placeTag(s.ghostTag, gp, s.ghostCar.group.visible);
  }
  if (s.kind === 'online') onlineFrame(now, dt, alpha);
  else if (s.bench) {
    if (s.simTick % 8 === 0 && s.benchK !== s.simTick) {
      s.benchK = s.simTick; const q = carQuat(car), r = [car.f[1] * car.u[2] - car.f[2] * car.u[1], car.f[2] * car.u[0] - car.f[0] * car.u[2], car.f[0] * car.u[1] - car.f[1] * car.u[0]];
      for (const rm of s.remotes.values()) { const o = (rm.bench % 2 ? 1 : -1) * 2.5 * Math.ceil(rm.bench / 2) % 6; rm.buf.push({ k: s.simTick, p: car.p.map((x, i) => x + r[i] * o + car.f[i] * (8 + rm.bench * 5)), q, v: car.v.slice() }); if (rm.buf.length > 40) rm.buf.shift(); }
    }
    updateRemotes(alpha, 15);
  }
  // next gate curtain
  if (s.kind !== 'attract' && !R.finished && s.T.gates.length) {
    const g = R.nextGate();
    gateCurtain.visible = true;
    gateCurtain.position.set(g.p[0], g.p[1] + 3.1, g.p[2]);
    gateCurtain.lookAt(g.p[0] + g.f[0], g.p[1] + 3.1, g.p[2] + g.f[2]);
    gateCurtain.material.opacity = 0.16 + 0.1 * Math.sin(now / 160);
    gateCurtain.material.color.set(g.kind === 'cp' ? '#ffd23f' : '#ff3d8b');
  } else gateCurtain.visible = false;
  updateCamera(dt, p, f, u, s.kind === 'attract');
  if (s.kind !== 'attract') hud(now);
  const active = s.kind !== 'attract' && !paused;
  sfx.drive(car.speed, active && (TEST.auto ? car.vf > 1 : !!simKeys.KeyW || !!simKeys.ArrowUp) && !R.finished, car.grounded ? car.slip + car.drift * 6 : 0, car.scrape, active, car.boost > 0);
}
const lerp3 = (a, b, t, o) => { o = o || [0, 0, 0]; o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; };
const IP = { p: [0, 0, 0], f: [0, 0, 0], u: [0, 0, 0], g: [0, 0, 0], r: [0, 0, 0] }; // per-frame scratch (no garbage)
function savePrev(s) { const c = s.runner.car, P = s.prev; for (let k = 0; k < 3; k++) { P.p[k] = c.p[k]; P.f[k] = c.f[k]; P.u[k] = c.u[k]; } }
function carQuat(car) {
  V1.set(car.f[0], car.f[1], car.f[2]); V2.set(car.u[0], car.u[1], car.u[2]); V3.crossVectors(V2, V1).normalize(); V1.crossVectors(V3, V2).normalize();
  tmpM.makeBasis(V3, V2, V1); tmpQ.setFromRotationMatrix(tmpM);
  return [tmpQ.x, tmpQ.y, tmpQ.z, tmpQ.w];
}

function handleEvents(ev) {
  const s = S;
  if (ev.boost) { sfx.boost(); s.fovKick = 9; }
  if (ev.land && ev.land > 5) { sfx.land(ev.land); s.shake = Math.max(s.shake, Math.min(1.2, ev.land / 18)); dust(14); }
  if (ev.wall && ev.wall > 3) { sfx.wall(ev.wall); s.shake = Math.max(s.shake, Math.min(0.6, ev.wall / 30)); }
  if (ev.respawn) { sfx.respawn(); flash(); s.ap = { off: s.ap.off }; const c = s.runner.car; s.camF = c.f.slice(); s.camU = c.u.slice(); }
  if (ev.lap) { sfx.lap(); msg(ev.lap === S.T.laps ? 'FINAL LAP' : 'LAP ' + ev.lap + '/' + S.T.laps); }
}
function onGate(g) {
  const s = S, R = s.runner;
  if (g.kind === 'finish' || R.finished) return;
  const best = s.pb && s.pb.splits && s.pb.splits[g.idx - 1];
  if (best != null) { const d = g.ms - best; delta(fmtD(d), d < 0 ? 'good' : d > 0 ? 'bad' : 'neu'); sfx.checkpoint(d <= 0); }
  else { delta(fmt(g.ms), 'neu'); sfx.checkpoint(true); }
}
function onFinish(ms) {
  const s = S;
  sfx.finish();
  const pb = s.pb;
  const better = !pb || ms < pb.ms;
  if (s.kind === 'solo' || s.kind === 'test' || s.kind === 'online') {
    if (better && s.def.code) {
      const rec = { ms, splits: s.runner.splits.slice(), ghost: encodeGhost(s.rec), at: Date.now(), name: s.def.name };
      lsSet('sl_pb_' + trackKey(s.def), rec);
    }
  }
  const sub = pb ? (better ? 'New personal best! ' + fmtD(ms - pb.ms) : 'Best ' + fmt(pb.ms) + ' (' + fmtD(ms - pb.ms) + ')') : 'First run on the books';
  banner('FINISH!', fmt(ms) + ' · ' + sub);
  if (s.kind === 'online') onlineFinished(ms);
  else setTimeout(() => { if (S === s) showSoloResults(ms, pb, better); }, 1800);
}

// ---------- effects & camera ----------
function effects(dt, p, f, u) {
  const s = S, car = s.runner.car;
  const l = IP.r; l[0] = u[1] * f[2] - u[2] * f[1]; l[1] = u[2] * f[0] - u[0] * f[2]; l[2] = u[0] * f[1] - u[1] * f[0];
  const sp = car.speed;
  if (car.grounded && (car.slip > 5 || car.drift > 0.5) && sp > 8) {
    for (const sd of [-1, 1]) if (Math.random() < 0.8) {
      const q = [p[0] - f[0] * 1.4 + l[0] * sd * 0.95 + u[0] * 0.2, p[1] - f[1] * 1.4 + l[1] * sd * 0.95 + u[1] * 0.3, p[2] - f[2] * 1.4 + l[2] * sd * 0.95 + u[2] * 0.2];
      const c = 0.85 + Math.random() * 0.1;
      partSmoke.emit(q, [u[0] * 2 + (Math.random() - .5) * 2, u[1] * 2 + Math.random(), u[2] * 2 + (Math.random() - .5) * 2], [c, c, c * 1.03], 1.2, 0.9, 3.5, 0.45);
    }
  }
  if (car.boost > 0) {
    for (let k = 0; k < 3; k++) {
      const q = [p[0] - f[0] * 2.25 + u[0] * 0.55 + (Math.random() - .5) * 0.6, p[1] - f[1] * 2.25 + u[1] * 0.55, p[2] - f[2] * 2.25 + u[2] * 0.55 + (Math.random() - .5) * 0.6];
      const hot = Math.random() < 0.5;
      partGlow.emit(q, [car.v[0] * 0.6 - f[0] * 14, car.v[1] * 0.6 - f[1] * 14, car.v[2] * 0.6 - f[2] * 14], hot ? [0.2, 0.9, 1] : [1, 0.5, 0.15], 0.9, 0.22, -2, 0.9);
    }
  }
  if (car.scrape > 0.3) {
    for (let k = 0; k < 3; k++) {
      const sd = Math.random() < 0.5 ? -1 : 1;
      const q = [p[0] + l[0] * sd + u[0] * 0.5, p[1] + u[1] * 0.5, p[2] + l[2] * sd + u[2] * 0.5];
      partGlow.emit(q, [car.v[0] * 0.5 + (Math.random() - .5) * 8, 3 + Math.random() * 5, car.v[2] * 0.5 + (Math.random() - .5) * 8], [1, 0.8, 0.3], 0.35, 0.35, 0, 1);
    }
  }
  // speed lines (2D overlay: only touched when there is something to draw or erase)
  const intensity = s.kind === 'attract' || (GFX.cur && !GFX.cur.lines) ? 0 : clamp((sp - 48) / 22, 0, 1) + (car.boost > 0 ? 0.5 : 0);
  if (intensity <= 0.02 && !fxDirty) return;
  const fx = fxCtx || (fxCtx = $('fx').getContext('2d'));
  fx.clearRect(0, 0, innerWidth, innerHeight); fxDirty = false;
  if (intensity > 0.02) {
    fxDirty = true;
    const cx = innerWidth / 2, cy = innerHeight * 0.45, R0 = Math.min(innerWidth, innerHeight) * 0.32;
    fx.strokeStyle = 'rgba(255,255,255,' + (0.18 * Math.min(1, intensity)) + ')';
    fx.lineWidth = 2; fx.beginPath();
    for (let i = 0; i < 26 * intensity; i++) {
      const a = Math.random() * Math.PI * 2, r1 = R0 + Math.random() * R0 * 1.4, r2 = r1 + 40 + Math.random() * 120;
      fx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.75); fx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2 * 0.75);
    }
    fx.stroke();
  }
}
let fxCtx = null, fxDirty = true;
function dust(n) {
  const c = S.runner.car;
  for (let i = 0; i < n; i++) partSmoke.emit([c.p[0] + (Math.random() - .5) * 3, c.p[1] + 0.3, c.p[2] + (Math.random() - .5) * 3], [(Math.random() - .5) * 10 + c.v[0] * 0.3, Math.random() * 3, (Math.random() - .5) * 10 + c.v[2] * 0.3], [0.9, 0.9, 0.92], 1.5, 0.7, 4, 0.5);
}
const CAM = { tf: [0, 0, 1], tu: [0, 1, 0], cf: [0, 0, 1], cu: [0, 1, 0], pos: [0, 0, 0] };
function updateCamera(dt, p, f, u, attract) {
  const s = S, car = s.runner.car;
  if (attract) {
    // slow cinematic: trailing high camera that drifts around the car
    s.camT = (s.camT || 0) + dt;
    const a = s.camT * 0.18;
    const back = 16 + Math.sin(a) * 4;
    const ff = [f[0], 0, f[2]]; const fl = Math.hypot(ff[0], ff[2]) || 1;
    const side = Math.sin(a * 0.7) * 10;
    const des = [p[0] - ff[0] / fl * back + (-ff[2] / fl) * side, p[1] + 7 + Math.sin(a * 1.3) * 2, p[2] - ff[2] / fl * back + (ff[0] / fl) * side];
    const k = 1 - Math.exp(-dt * 4);
    if (!s.camP) s.camP = des.slice();
    for (let i = 0; i < 3; i++) s.camP[i] += (des[i] - s.camP[i]) * k;
    camera.position.set(s.camP[0], s.camP[1], s.camP[2]); camera.up.set(0, 1, 0);
    camera.lookAt(p[0], p[1] + 1.5, p[2]);
    if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
    return;
  }
  // heading follows quickly (no lag behind fast direction changes); hood cam is near rigid so it never swims
  const hood = camMode === 2;
  const k = 1 - Math.exp(-dt * (hood ? 18 : 8)), ku = 1 - Math.exp(-dt * (car.grounded ? (hood ? 14 : 6) : 2.2));
  const v = car.v, sp = car.speed, tf = CAM.tf, tu = CAM.tu;
  // blend a little of the travel direction in, so a slide shows the car's angle instead of hiding it
  if (sp > 6 && car.grounded && !hood) { for (let i = 0; i < 3; i++) tf[i] = f[i] * 0.7 + v[i] / sp * 0.3; }
  else for (let i = 0; i < 3; i++) tf[i] = f[i];
  if (car.grounded) { tu[0] = u[0]; tu[1] = u[1]; tu[2] = u[2]; } else { tu[0] = 0; tu[1] = 1; tu[2] = 0; }
  for (let i = 0; i < 3; i++) { s.camF[i] += (tf[i] - s.camF[i]) * k; s.camU[i] += (tu[i] - s.camU[i]) * ku; }
  const cf = CAM.cf, cu = CAM.cu, nf = Math.hypot(s.camF[0], s.camF[1], s.camF[2]) || 1, nu = Math.hypot(s.camU[0], s.camU[1], s.camU[2]) || 1;
  for (let i = 0; i < 3; i++) { cf[i] = s.camF[i] / nf; cu[i] = s.camU[i] / nu; }
  const dist = camMode === 1 ? 12.5 : hood ? -0.6 : 8.6, hgt = camMode === 1 ? 4.6 : hood ? 1.25 : 3.0, look = camMode === 1 ? 5 : hood ? 30 : 6;
  const pos = CAM.pos; for (let i = 0; i < 3; i++) pos[i] = p[i] - cf[i] * dist + cu[i] * hgt;
  if (s.shake > 0) {
    // smooth, small, decaying wobble (sum of sines, not per-frame noise), so it reads the same at 30 and 144 fps
    if (GFX.shake) { const t = performance.now() / 1000, a = s.shake * 0.22; pos[0] += Math.sin(t * 61) * a; pos[1] += Math.sin(t * 47 + 1.7) * a; pos[2] += Math.sin(t * 53 + 3.1) * a * 0.6; }
    s.shake = Math.max(0, s.shake - dt * 3);
  }
  camera.position.set(pos[0], pos[1], pos[2]);
  camera.up.set(cu[0], cu[1], cu[2]);
  camera.lookAt(p[0] + cf[0] * look + cu[0] * (camMode === 2 ? 1.1 : 1.2), p[1] + cf[1] * look + cu[1] * (camMode === 2 ? 1.1 : 1.2), p[2] + cf[2] * look + cu[2] * (camMode === 2 ? 1.1 : 1.2));
  s.fovKick = Math.max(0, s.fovKick - dt * 8);
  const fov = 66 + clamp(sp - 15, 0, 60) * 0.28 + s.fovKick;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); }
  myCar.group.visible = camMode !== 2;
}

// ---------- HUD ----------
const spdCtx = () => $('hSpeed').getContext('2d');
const HUDC = { time: null, lap: null, spd: null, mapT: 0, spdCtx: null, mapCtx: null, el: { time: $('hTime'), lap: $('hLap') } };
function hud(now) {
  const s = S, R = s.runner, car = R.car;
  const ms = performance.now() < s.goPerf ? 0 : (R.finished ? R.finishMs : R.ms);
  // DOM and 2D canvases are only touched when what they show changes (each write costs style, layout and an upload)
  const H = HUDC;
  const tTxt = fmt(ms); if (tTxt !== H.time) { H.time = tTxt; H.el.time.textContent = tTxt; }
  const per = R.perLap, cpN = per - 1;
  const lapTxt = s.T.closed ? 'LAP ' + R.lap + '/' + s.T.laps + ' · ' : '';
  const cpDone = R.finished ? cpN : (R.gate % per);
  const lTxt = lapTxt + 'CP ' + Math.min(cpDone, cpN) + '/' + cpN + (R.finished ? ' · DONE' : '');
  if (lTxt !== H.lap) { H.lap = lTxt; H.el.lap.textContent = lTxt; }
  // speedometer
  const kmh = car.speed * 3.6, cx = 115, cy = 92, r = 74, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
  const sKey = Math.round(kmh) + (car.boost > 0 ? 'b' : car.drift > 0.4 && car.grounded ? 'd' : !car.grounded ? 'a' : '');
  if (sKey !== H.spd) {
  H.spd = sKey;
  const c = H.spdCtx || (H.spdCtx = spdCtx()); c.clearRect(0, 0, 230, 150);
  c.lineCap = 'round';
  c.fillStyle = 'rgba(10,12,32,.55)'; c.beginPath(); c.arc(cx, cy, r - 12, 0, 7); c.fill();
  c.lineWidth = 13; c.strokeStyle = 'rgba(10,12,32,.6)'; c.beginPath(); c.arc(cx, cy, r, a0, a1); c.stroke();
  const fr = clamp(kmh / 260, 0, 1);
  const grd = c.createLinearGradient(30, 0, 200, 0); grd.addColorStop(0, '#2de2e6'); grd.addColorStop(0.6, '#ff3d8b'); grd.addColorStop(1, '#ffd23f');
  c.strokeStyle = car.boost > 0 ? '#7ff6ff' : grd; c.lineWidth = 9; c.beginPath(); c.arc(cx, cy, r, a0, a0 + (a1 - a0) * Math.max(0.001, fr)); c.stroke();
  c.fillStyle = '#fff'; c.textAlign = 'center';
  c.font = 'italic 900 50px Trebuchet MS, sans-serif'; c.fillText(String(Math.round(kmh)), cx, cy + 12);
  c.font = '800 12px Trebuchet MS, sans-serif'; c.fillStyle = 'rgba(255,255,255,.7)'; c.fillText(car.boost > 0 ? 'BOOST' : car.drift > 0.4 && car.grounded ? 'DRIFT' : !car.grounded ? 'AIR' : 'KM/H', cx, cy + 32);
  }
  // minimap (20 Hz is plenty for dots this size)
  if (mapPath && now - H.mapT > 50) {
    H.mapT = now;
    const m = H.mapCtx || (H.mapCtx = $('hMap').getContext('2d')); m.clearRect(0, 0, 190, 190); m.drawImage(mapPath.canvas, 0, 0);
    const dot = (p, col, rad) => { const [a, b] = mapPath.toMap(p[0], p[2]); m.fillStyle = col; m.strokeStyle = '#000'; m.lineWidth = 2; m.beginPath(); m.arc(a, b, rad, 0, 7); m.fill(); m.stroke(); };
    if (s.ghost && s.ghostCar.group.visible) dot(s.ghostCar.group.position.toArray(), 'rgba(255,255,255,.6)', 4);
    for (const rm of s.remotes.values()) if (!rm.left) dot(rm.car.group.position.toArray(), rm.color, 4.5);
    dot(car.p, myColor(), 6);
  }
  if (s.kind === 'online') onlineHud();
}
function countPop(t) { const e = $('hCount'); e.textContent = t; e.style.color = t === 'GO!' ? '#39ff9c' : '#fff'; e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
function delta(t, cls) { const e = $('hDelta'); e.textContent = t; e.className = 'on ' + cls; clearTimeout(delta.h); delta.h = setTimeout(() => e.className = cls, 1900); }
function msg(t) { const e = $('hMsg'); e.textContent = t; e.classList.add('on'); clearTimeout(msg.h); msg.h = setTimeout(() => e.classList.remove('on'), 1800); }
function banner(big, small) { const e = $('hBanner'); e.querySelector('.big').textContent = big; e.querySelector('.small').textContent = small; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function flash() { const e = $('flash'); e.style.transition = 'none'; e.style.opacity = 0.55; void e.offsetWidth; e.style.transition = 'opacity .45s'; e.style.opacity = 0; }
function placeTag(tag, p, vis) {
  if (vis) {
    V1.set(p[0], p[1] + 2.4, p[2]);
    const d = V1.distanceTo(camera.position);
    V1.project(camera);
    if (V1.z > 1 || V1.z < -1 || d > 450) vis = false;
    else {
      // transform only: no layout, and the compositor moves it
      const x = Math.round((V1.x + 1) / 2 * innerWidth), y = Math.round((1 - V1.y) / 2 * innerHeight), o = d > 200 ? 0.5 : 1;
      if (tag._x !== x || tag._y !== y) { tag._x = x; tag._y = y; tag.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-100%)'; }
      if (tag._o !== o) { tag._o = o; tag.style.opacity = o; }
    }
  }
  if (tag._vis !== vis) { tag._vis = vis; tag.style.display = vis ? '' : 'none'; }
}

// ======================= screens =======================
function show(id) {
  document.querySelectorAll('.scr').forEach(e => e.classList.toggle('on', e.id === id));
}
function attract(def) {
  def = def || BUILTIN[(attract.i = ((attract.i || 0) + 1)) % BUILTIN.length];
  if (S && S.kind === 'attract' && S.def.code === def.code) return;
  startSession('attract', def);
}
function goMenu() {
  if (room) leaveRoom(true);
  mode = 'menu'; paused = false;
  $('edUI').classList.remove('on');
  show('scrMenu');
  if (!S || S.kind !== 'attract') attract(BUILTIN[0]);
}

function renderMenu() {
  $('inName').value = profile.name;
  const sw = $('swatches'); sw.innerHTML = '';
  COLORS.forEach((c, i) => { const b = document.createElement('button'); b.className = 'sw' + (i === profile.color ? ' on' : ''); b.style.background = c; b.title = 'Paint'; b.setAttribute('aria-label', 'Paint ' + (i + 1)); b.onclick = () => { profile.color = i; saveProfile(); renderMenu(); myCar.setColor(c); sfx.click(); sw.children[i].focus(); }; sw.appendChild(b); });
}

// ---------- solo ----------
function medalFor(def, ms) {
  if (!def.medals || ms == null) return null;
  const [g, sv, b] = def.medals.map(x => x * (def.laps / (def.medalLaps || def.laps)));
  return ms <= g ? 'g' : ms <= sv ? 's' : ms <= b ? 'b' : null;
}
function soloDefs() {
  const out = BUILTIN.map(b => ({ ...defFrom(b, b.laps), medals: b.medals, medalLaps: b.laps }));
  myTracks().forEach(m => { try { const d = decodeTrack(m.code); out.push({ ...defFrom(d, d.laps), custom: true, diff: 'Custom', blurb: 'One of yours.' }); } catch (e) { } });
  return out;
}
function renderSolo() {
  const L = $('soloList'); L.innerHTML = '';
  soloDefs().forEach(def => {
    const T = validate(def.pieces);
    const pb = getPB(def), med = medalFor(def, pb && pb.ms);
    const el = document.createElement('button'); el.className = 'tcard';
    const th = THEMES[def.theme];
    el.innerHTML = `<div class="stripe" style="background:linear-gradient(${th.skyTop},${th.skyBot})"></div><b>${esc(def.name)}<span class="diff d-${esc(def.diff || 'Custom')}">${esc(def.diff || 'Custom')}</span></b>
      <div class="meta">${T.closed ? def.laps + ' laps' : 'Sprint'} · ${def.pieces.length} pieces · ${esc(def.blurb || '')}</div>
      <div class="pb">${pb ? 'PB ' + fmt(pb.ms) : 'No time yet'}${def.medals ? ' ' + ['g', 's', 'b'].map(m => `<i class="medal m-${med && 'gsb'.indexOf(med) <= 'gsb'.indexOf(m) ? m : 'n'}" title="${m === 'g' ? 'Gold' : m === 's' ? 'Silver' : 'Bronze'} ${fmt(def.medals['gsb'.indexOf(m)])}"></i>`).join('') : ''}</div>`;
    el.onclick = () => { sfx.click(); startSolo(def); };
    el.onmouseenter = el.onfocus = () => attract(def);
    L.appendChild(el);
  });
}
function startSolo(def, kind = 'solo') {
  show(''); mode = 'race';
  startSession(kind, def);
  $('hBanner').classList.remove('on');
}
function restartSolo() {
  if (!S || (S.kind !== 'solo' && S.kind !== 'test')) return;
  const def = S.def, kind = S.kind;
  show('');
  startSession(kind, def, { goPerf: performance.now() + 1700 });
  S.lastCount = 2;
}
function showSoloResults(ms, pb, better) {
  const def = S.def;
  const med = medalFor(def, ms);
  $('rsTitle').innerHTML = better ? 'New <em>personal best</em>' : 'Finished';
  $('rsSub').textContent = better ? (pb ? 'Faster by ' + (Math.abs(ms - pb.ms) / 1000).toFixed(3) + 's. Your ghost just got an upgrade.' : 'First time is free. Now go beat this ghost.') : ['So close. The ghost is laughing.', 'Respectable. Not record breaking, but respectable.', 'The ghost says hi. From the future.'][Math.floor(Math.random() * 3)];
  let rows = `<tr><th></th><th>${esc(def.name)}</th><th>Time</th></tr><tr class="me"><td class="pos">▶</td><td>This run</td><td class="t">${fmt(ms)}</td></tr>`;
  if (pb) rows += `<tr><td class="pos"></td><td>Previous best</td><td class="t">${fmt(pb.ms)} <span style="color:${ms < pb.ms ? 'var(--gr)' : '#ff8f9c'}">${fmtD(ms - pb.ms)}</span></td></tr>`;
  if (def.medals) ['Gold', 'Silver', 'Bronze'].forEach((m, i) => { const t = def.medals[i] * (def.laps / (def.medalLaps || def.laps)); rows += `<tr><td class="pos"><i class="medal m-${'gsb'[i]}"></i></td><td>${m} target</td><td class="t">${fmt(t)} ${ms <= t ? '✔' : ''}</td></tr>`; });
  if (med) rows += `<tr><td colspan="3" style="font-weight:900;color:var(--yl)">${med === 'g' ? 'GOLD. Absolutely cooking.' : med === 's' ? 'Silver! Gold is right there.' : 'Bronze secured. The podium is a podium.'}</td></tr>`;
  $('rsTable').innerHTML = rows;
  const b = $('rsBtns'); b.innerHTML = '';
  addBtn(b, '↻ Retry (Enter)', 'pri', () => restartSolo());
  if (S.kind === 'test') addBtn(b, '🧱 Back to editor', 'cy', () => openEditor());
  else addBtn(b, 'Track list', 'cy', () => openSolo());
  addBtn(b, 'Main menu', '', () => goMenu());
  show('scrResults');
}
function addBtn(parent, label, cls, fn) { const x = document.createElement('button'); x.className = 'btn ' + cls; x.textContent = label; x.onclick = () => { sfx.click(); fn(); }; parent.appendChild(x); return x; }
function openSolo() { endSession(); mode = 'solo-select'; show('scrSolo'); renderSolo(); attract(BUILTIN[1] || BUILTIN[0]); }

// ---------- pause ----------
function togglePause() {
  if (!S || S.kind === 'attract') return;
  if ($('scrResults').classList.contains('on')) return;
  const on = !$('scrPause').classList.contains('on');
  if (on) {
    if (S.kind !== 'online') { paused = true; pauseAt = performance.now(); }
    $('psNote').textContent = S.kind === 'online' ? 'The race keeps going without you. Be quick.' : 'Take a breath. The sky will wait.';
    const b = $('psBtns'); b.innerHTML = '';
    addBtn(b, '▶ Resume (Esc)', 'cy', togglePause);
    if (S.kind !== 'online') addBtn(b, '↻ Restart run', '', () => { togglePause(); restartSolo(); });
    if (S.kind === 'test') addBtn(b, '🧱 Back to editor', '', () => openEditor());
    if (S.kind === 'solo') addBtn(b, 'Track list', '', () => openSolo());
    addBtn(b, '⚙ Settings', '', () => openSettings('scrPause'));
    if (S.kind === 'online') addBtn(b, 'Leave room', 'pri', () => { leaveRoom(); });
    addBtn(b, 'Main menu', '', () => goMenu());
    show('scrPause');
  } else {
    if (paused) { const d = performance.now() - pauseAt; S.goPerf += d; paused = false; }
    show('');
    renderer.domElement.focus();
  }
}

// ======================= online =======================
let room = null;
const ON = { raceId: null, fins: {}, results: null, resultsShown: false, hostView: null, firstFin: 0, inRace: false, lastCheck: 0, partsInfo: {} };
function openOnline() { endSession(); mode = 'online'; show('scrOnline'); $('onlineNote').textContent = ''; attract(BUILTIN[2] || BUILTIN[0]); }
async function enterRoom(code, creating) {
  const note = $('onlineNote');
  note.textContent = creating ? 'Building your room...' : 'Knocking on ' + code + '...';
  try {
    if (room) await leaveRoom(true);
    ON.raceId = null; ON.fins = {}; ON.results = null; ON.hostView = null; ON.inRace = false; ON.resultsShown = false;
    room = new Room(code, { id: PID, name: profile.name, color: profile.color, ready: false }, { onPlayers, onMsg, onStatus });
    await room.join();
    await new Promise(r => setTimeout(r, 700));
    if (room.players.length > MAX_PLAYERS && room.players.findIndex(p => p.id === PID) >= MAX_PLAYERS) { await leaveRoom(true); note.textContent = 'That room is full (8 drivers max).'; toast('Room is full'); return; }
    if (!creating && room.players.length <= 1) toast('Nobody here yet. You are the host now.');
    history.replaceState(null, '', '#room=' + code);
    mode = 'lobby';
    if (room.isHost && !room.me.set) room.update({ set: { code: BUILTIN[0].code, id: BUILTIN[0].id, laps: BUILTIN[0].laps }, phase: 'lobby' });
    show('scrLobby'); renderLobby();
  } catch (e) {
    console.warn(e);
    note.textContent = (e && e.message) || 'Could not connect';
    if (room) { try { await room.leave(); } catch (x) { } room = null; }
  }
}
async function leaveRoom(silent) {
  const r = room; room = null;
  if (r) await r.leave();
  ON.raceId = null; ON.inRace = false;
  history.replaceState(null, '', location.pathname + location.search);
  if (!silent) { endSession(); openOnline(); }
}
function onStatus(st) { if (st !== 'online' && room) toast('Connection wobble (' + st + '). Hanging on...'); }
function hostView() {
  if (!room) return null;
  const h = room.host();
  if (!h) return null;
  return h.id === PID ? room.me : h;
}
function onPlayers(list, hostChanged) {
  if (!room) return;
  // colour clash: later joiner switches
  const mine = list.findIndex(p => p.id === PID);
  if (mine > 0 && list.slice(0, mine).some(p => p.color === room.me.color)) {
    const used = new Set(list.filter(p => p.id !== PID).map(p => p.color));
    const free = COLORS.findIndex((c, i) => !used.has(i));
    if (free >= 0 && free !== room.me.color) { room.update({ color: free }); }
  }
  const h = list[0];
  if (hostChanged && room.isHost) {
    const v = ON.hostView;
    if (v) room.update({ set: v.set, phase: v.phase, race: v.race, results: v.results });
    else if (!room.me.set) room.update({ set: { code: BUILTIN[0].code, id: BUILTIN[0].id, laps: BUILTIN[0].laps }, phase: 'lobby' });
    if (list.length > 1 || ON.inRace) toast('The host left. You are in charge now.');
  }
  const view = hostView();
  if (view && view.set) ON.hostView = { set: view.set, phase: view.phase, race: view.race, results: view.results };
  // fins from presence
  for (const p of list) if (p.fin && p.fin.r === ON.raceId) ON.fins[p.id] = p.fin.ms;
  // remote players leaving mid race
  if (S && S.kind === 'online') for (const [id, rm] of S.remotes) { const pl = list.find(p => p.id === id); rm.left = !pl; if (pl) { rm.name = pl.name; rm.tag.textContent = pl.name; } }
  if (view && !room.isHost) applyHost(view);
  if (mode === 'lobby') renderLobby();
  // promoted while looking at the results: swap "waiting for the host" for the host's buttons
  if (hostChanged && ON.resultsShown && $('scrResults').classList.contains('on')) renderResultBtns();
}
function applyHost(v) {
  if (v.phase === 'race' && v.race && v.race.id !== ON.raceId) {
    if (v.race.parts.includes(PID)) beginOnlineRace(v.race);
  } else if (v.phase === 'results' && v.results && v.results.raceId === ON.raceId && !ON.resultsShown) {
    showOnlineResults(v.results);
  } else if (v.phase === 'lobby' && (ON.inRace || ON.resultsShown)) {
    backToLobby();
  }
}
function onMsg(m) {
  if (!S || S.kind !== 'online') { return; }
  if (m.t === 'st' && m.r === ON.raceId) {
    const rm = S.remotes.get(m.from); if (!rm) return;
    rm.buf.push({ k: m.k, p: m.p, q: m.q, v: m.v });
    if (rm.buf.length > 40) rm.buf.shift();
    if (rm.lastK == null || m.k >= rm.lastK) { rm.gate = m.g; rm.dist = m.d; rm.lastK = m.k; rm.spd = Math.hypot(m.v[0], m.v[1], m.v[2]); }
    rm.boost = m.b;
    if (m.f) ON.fins[m.from] = m.f;
    const lag = S.simTick - m.k;
    rm.lag = rm.lag == null ? lag : rm.lag * 0.9 + lag * 0.1;
  } else if (m.t === 'fin' && m.r === ON.raceId) {
    ON.fins[m.from] = m.ms;
  }
}
const isHostNow = () => !!(room && room.isHost);
function renderLobby() {
  if (!room) return;
  $('lbCode').textContent = room.code;
  const list = room.players.slice(0, MAX_PLAYERS);
  const host = room.hostId;
  $('lbCount').textContent = '(' + list.length + '/' + MAX_PLAYERS + ')';
  let html = '';
  list.forEach(p => {
    const c = safeColor(COLORS[p.color]);
    html += `<div class="pl ${p.id === PID ? 'me' : ''}" style="--c:${c}"><span class="dot" style="background:${c}"></span><span class="nm">${esc(p.name || 'Racer')}${p.id === PID ? ' (you)' : ''}</span><span class="st ${p.ready || p.id === host ? 'ok' : ''}">${p.id === host ? '★ HOST' : p.ready ? 'READY' : 'NOT READY'}</span></div>`;
  });
  for (let i = list.length; i < Math.min(MAX_PLAYERS, Math.max(4, list.length + 1)); i++) html += `<div class="pl empty"><span class="nm" style="font-weight:700">Open seat. Send the invite link!</span></div>`;
  $('lbPlayers').innerHTML = html;
  const v = hostView() || {};
  const set = v.set || { code: BUILTIN[0].code, id: BUILTIN[0].id, laps: BUILTIN[0].laps };
  const isHost = room.isHost;
  // track select
  const sel = $('lbTrack');
  const opts = [];
  BUILTIN.forEach(b => opts.push({ v: 'b:' + b.id, t: b.name + ' (' + b.diff + ')', code: b.code, id: b.id }));
  myTracks().forEach((m, i) => opts.push({ v: 'm:' + i, t: '🧱 ' + m.name, code: m.code }));
  if (isHostNow()) opts.push({ v: 'paste', t: '📋 Paste a track code...', code: null });
  let cur = set.id ? 'b:' + set.id : (opts.find(o => o.code === set.code) || {}).v;
  if (!cur) { let nm = 'Custom track'; try { nm = decodeTrack(set.code).name; } catch (e) { } opts.push({ v: 'x', t: '🧱 ' + nm + ' (host\'s)', code: set.code }); cur = 'x'; }
  const key = opts.map(o => o.v + o.t).join('|');
  if (sel.dataset.key !== key) { sel.innerHTML = opts.map(o => `<option value="${o.v}">${esc(o.t)}</option>`).join(''); sel.dataset.key = key; sel._opts = opts; }
  sel._opts = opts;
  sel.value = cur; sel.disabled = !isHost;
  let def = null; try { def = decodeTrack(set.code); } catch (e) { }
  const T = def ? validate(def.pieces) : null;
  const laps = $('lbLaps');
  const lapOpts = T && T.closed ? [1, 2, 3, 4, 5] : [1];
  const lk = lapOpts.join(',');
  if (laps.dataset.key !== lk) { laps.innerHTML = lapOpts.map(n => `<option value="${n}">${n === 1 && !(T && T.closed) ? 'Sprint (point to point)' : n + (n === 1 ? ' lap' : ' laps')}</option>`).join(''); laps.dataset.key = lk; }
  laps.value = String(T && T.closed ? set.laps : 1); laps.disabled = !isHost || !(T && T.closed);
  if (def) {
    const b = BUILTIN.find(x => x.id === set.id);
    const th = THEMES[def.theme];
    $('lbTrackCard').innerHTML = `<div class="stripe" style="background:linear-gradient(${th.skyTop},${th.skyBot})"></div><b>${esc(def.name)}<span class="diff d-${b ? b.diff : 'Custom'}">${b ? b.diff : 'Custom'}</span></b><div class="meta">${T.closed ? (set.laps || 1) + ((set.laps || 1) === 1 ? ' lap' : ' laps') : 'Sprint'} · ${def.pieces.length} pieces · ${esc(b ? b.blurb : 'A homemade special.')}</div>`;
    if (mode === 'lobby' && !ON.inRace && (!S || S.kind === 'attract')) attract({ ...def, laps: set.laps || 1, code: set.code });
  }
  const others = list.filter(p => p.id !== host);
  const notReady = others.filter(p => !p.ready).length;
  const me = list.find(p => p.id === PID) || room.me;
  $('bReady').style.display = isHost ? 'none' : '';
  $('bReady').textContent = me.ready ? '✔ Ready (click to undo)' : "I'm ready";
  $('bReady').className = 'btn ' + (me.ready ? '' : 'gr');
  $('bStart').style.display = isHost ? '' : 'none';
  $('bStart').disabled = notReady > 0;
  $('bStart').textContent = notReady > 0 ? 'Waiting on ' + notReady + ' driver' + (notReady > 1 ? 's' : '') : (others.length ? 'Start race' : 'Start solo warm-up');
  let note = isHost ? (others.length ? 'You are the host. Pick a track, then start when everyone is ready.' : 'Share the code. You can start alone to warm up.') : 'The host picks the track. Ready up when you are.';
  if (v.phase === 'race' && v.race && !v.race.parts.includes(PID)) note = 'A race is in progress. You will be in the next one.';
  $('lbNote').textContent = note;
}
function hostStart() {
  if (!room || !room.isHost) return;
  const set = room.me.set || { code: BUILTIN[0].code, id: BUILTIN[0].id, laps: BUILTIN[0].laps };
  const parts = room.players.slice(0, MAX_PLAYERS).map(p => p.id);
  if (!parts.includes(PID)) parts.unshift(PID);
  const race = { id: Math.random().toString(36).slice(2, 9), startAt: Date.now() + 4300, code: set.code, id2: set.id || null, laps: set.laps || 1, parts };
  room.update({ phase: 'race', race, results: null });
  ON.hostView = { set, phase: 'race', race, results: null };
  beginOnlineRace(race);
}
function beginOnlineRace(race) {
  let d;
  try { d = decodeTrack(race.code); } catch (e) { toast('Could not read the track'); return; }
  const def = { ...d, id: race.id2 || undefined, laps: race.laps };
  def.code = race.code;
  ON.raceId = race.id; ON.fins = {}; ON.results = null; ON.resultsShown = false; ON.firstFin = 0; ON.inRace = true; ON.race = race; ON.closeTxt = '';
  mode = 'race'; show('');
  const goPerf = performance.now() + (race.startAt - room.hostNow());
  startSession('online', def, { goPerf, raceId: race.id });
  room.update({ fin: null, ready: false });
  for (const id of race.parts) {
    if (id === PID) continue;
    const pl = room.players.find(p => p.id === id) || { name: 'Racer', color: 0 };
    const col = safeColor(COLORS[pl.color]);
    const car = makeCar(col, true); scene.add(car.group);
    S.remotes.set(id, { id, name: pl.name, color: col, car, tag: makeTag(pl.name, col), buf: [], gate: 0, dist: 1e9, lag: null, left: false });
  }
  if (performance.now() > goPerf) S.lastCount = 0;
}
function onlineFrame(now, dt, alpha) {
  const s = S, R = s.runner, car = R.car;
  // send my state
  const n = Math.max(1, s.remotes.size);
  const hz = clamp(Math.round(40 / n), 6, 15);
  s.sendAcc += dt;
  if (room && s.sendAcc >= 1 / hz && performance.now() > s.goPerf - 500) {
    s.sendAcc = 0;
    const q = carQuat(car), r2 = x => Math.round(x * 100) / 100;
    room.send('st', { r: ON.raceId, k: s.simTick, p: car.p.map(r2), q: q.map(x => Math.round(x * 1000) / 1000), v: car.v.map(x => Math.round(x * 10) / 10), g: R.gate, d: Math.round(R.distToGate()), b: car.boost > 0 ? 1 : 0, f: R.finished ? R.finishMs : 0 });
  }
  const net = ON.closeTxt || (room ? room.code + ' · ' + hz + ' Hz' : 'offline');
  if (HUDC.net !== net) { HUDC.net = net; $('hNet').textContent = net; }
  updateRemotes(alpha, hz);
  // host decides when the race is over
  if (room && room.isHost && ON.inRace && !ON.resultsShown && now - ON.lastCheck > 250) { ON.lastCheck = now; hostCheckEnd(); }
}
function updateRemotes(alpha, hz) {
  const s = S;
  const myT = s.simTick + alpha;
  for (const rm of s.remotes.values()) {
    const b = rm.buf;
    if (rm.left) { rm.car.group.visible = false; rm.tag.style.display = 'none'; continue; }
    let p, q;
    if (!b.length || performance.now() < s.goPerf) { p = s.T.spawn.p; q = null; }
    else {
      const delay = clamp((rm.lag || 0) + 120 / hz * 1.2, 4, 60);
      const t = myT - delay;
      let i = b.length - 1;
      while (i > 0 && b[i].k > t) i--;
      const A = b[i], B = b[i + 1];
      q = tmpQ;
      if (B && t >= A.k) {
        const a = clamp((t - A.k) / Math.max(1, B.k - A.k), 0, 1);
        p = lerp3(A.p, B.p, a, IP.g);
        tmpQ.set(A.q[0], A.q[1], A.q[2], A.q[3]).slerp(tmpQ2.set(B.q[0], B.q[1], B.q[2], B.q[3]), a);
      } else {
        const last = b[b.length - 1], ex = clamp((t - last.k) / 120, 0, 0.5);
        const src = t < A.k ? A : last;
        if (t < A.k) p = A.p; else { p = IP.g; for (let k = 0; k < 3; k++) p[k] = last.p[k] + last.v[k] * ex; }
        tmpQ.set(src.q[0], src.q[1], src.q[2], src.q[3]);
      }
    }
    rm.car.group.visible = true;
    rm.car.group.position.set(p[0], p[1], p[2]);
    if (q) rm.car.group.quaternion.copy(q); else { const sp = s.T.spawn; setCarPose(rm.car, sp.p, sp.f, sp.u); }
    // fade when close to the camera so ghosts don't block the view
    const dCam = rm.car.group.position.distanceTo(camera.position);
    rm.car.bodyMat.opacity = dCam < 14 ? 0.07 : clamp((dCam - 14) / 25, 0.12, 0.5); rm.car.detMat.opacity = rm.car.bodyMat.opacity * 0.8;
    if (dCam < 6.5) rm.car.group.visible = false; // sitting on the camera: just get out of the way
    // a tag from a car right on top of you floats in mid screen and lies about where they are
    placeTag(rm.tag, p, dCam > 13);
    const fin = ON.fins[rm.id] != null; if (rm.fin !== fin) { rm.fin = fin; rm.tag.classList.toggle('fin', fin); }
  }
}
function standings() {
  const s = S, R = s.runner, rows = [];
  rows.push({ id: PID, name: profile.name, color: myColor(), me: true, fin: R.finished ? R.finishMs : ON.fins[PID], gate: R.gate, dist: R.distToGate() });
  // remote progress is a packet old: roll it forward to "now" so a dead heat does not always favour yourself
  for (const rm of s.remotes.values()) {
    const age = rm.lastK == null ? 0 : clamp(s.simTick - rm.lastK, 0, 60) * DT;
    rows.push({ id: rm.id, name: rm.name, color: rm.color, fin: ON.fins[rm.id], gate: rm.gate, dist: rm.dist == null ? null : Math.max(0, rm.dist - (rm.spd || 0) * age), left: rm.left });
  }
  const score = r => r.left ? -1e15 : r.fin != null ? 1e13 - r.fin : r.gate * 1e6 - (r.dist == null ? 1e5 : r.dist);
  rows.sort((a, b) => score(b) - score(a));
  return rows;
}
function onlineHud() {
  const now = performance.now(); if (now - (onlineHud.t || 0) < 200) return; onlineHud.t = now;
  const rows = standings();
  const me = rows.findIndex(r => r.me);
  $('hPos').innerHTML = (me + 1) + '<small>/' + rows.length + '</small>';
  $('hBoard').innerHTML = rows.map((r, i) => `<li class="${r.me ? 'me' : ''}" style="${r.left ? 'opacity:.4' : ''}"><span>${i + 1}</span><i style="background:${r.color}"></i>${esc(r.name)}<span class="g">${r.left ? 'left' : r.fin != null ? fmt(r.fin) : ''}</span></li>`).join('');
}
function onlineFinished(ms) {
  ON.fins[PID] = ms;
  if (room) {
    room.update({ fin: { r: ON.raceId, ms } });
    const send = () => room && room.send('fin', { r: ON.raceId, ms });
    send(); setTimeout(send, 600); setTimeout(send, 1800);
  }
  msg('Waiting for the others...');
}
function hostCheckEnd() {
  const race = ON.race; if (!race) return;
  const present = new Set(room.players.map(p => p.id));
  const active = race.parts.filter(id => present.has(id));
  const done = active.filter(id => ON.fins[id] != null);
  const anyFin = Object.keys(ON.fins).length > 0;
  if (anyFin && !ON.firstFin) ON.firstFin = Date.now();
  const deadline = ON.firstFin && Date.now() - ON.firstFin > 30000;
  const hardCap = Date.now() - race.startAt > 8 * 60000;
  if (ON.firstFin && !deadline) { const left = Math.ceil(30 - (Date.now() - ON.firstFin) / 1000); ON.closeTxt = done.length < active.length && left <= 10 ? 'Race closes in ' + left + 's' : ''; }
  if ((active.length && done.length === active.length) || deadline || hardCap) {
    const rows = race.parts.map(id => {
      const pl = room.players.find(p => p.id === id) || (S && S.remotes.get(id)) || {};
      const col = typeof pl.color === 'number' ? COLORS[pl.color] || '#fff' : safeColor(pl.color);
      return { id, name: pl.name || (id === PID ? profile.name : 'Racer'), color: col, ms: ON.fins[id] ?? null, left: !present.has(id) };
    });
    rows.sort((a, b) => (a.ms == null) - (b.ms == null) || (a.ms - b.ms));
    const results = { raceId: race.id, rows, track: S ? S.def.name : '', laps: race.laps };
    room.update({ phase: 'results', results });
    ON.hostView = { ...ON.hostView, phase: 'results', results };
    showOnlineResults(results);
  }
}
function showOnlineResults(res) {
  ON.resultsShown = true; ON.results = res; ON.inRace = false;
  const win = res.rows.find(r => r.ms != null);
  const mePos = res.rows.findIndex(r => r.id === PID);
  const myRow = res.rows[mePos];
  $('rsTitle').innerHTML = myRow && myRow.ms != null && mePos === 0 ? 'You <em>won!</em>' : 'Race <em>results</em>';
  $('rsSub').textContent = (res.track || '') + (res.laps > 1 ? ' · ' + res.laps + ' laps' : '') + ' · ' + (myRow && myRow.ms != null ? (mePos === 0 ? 'Absolute menace behavior.' : 'You took ' + ord(mePos + 1) + '. Rematch?') : 'DNF happens to the best of us.');
  let html = '<tr><th>#</th><th>Driver</th><th>Time</th><th>Gap</th></tr>';
  res.rows.forEach((r, i) => {
    html += `<tr class="${r.id === PID ? 'me' : ''}" data-id="${esc(r.id)}"><td class="pos">${r.ms != null ? i + 1 : '-'}</td><td><span class="dot" style="background:${safeColor(r.color)}"></span>${esc(r.name)}</td><td class="t">${r.ms != null ? fmt(r.ms) : r.left ? 'Left' : 'DNF'}</td><td class="t" style="color:var(--mut)">${r.ms != null && win ? (r === win ? '' : '+' + ((r.ms - win.ms) / 1000).toFixed(3)) : ''}</td></tr>`;
  });
  $('rsTable').innerHTML = html;
  renderResultBtns();
  show('scrResults');
}
function renderResultBtns() {
  const b = $('rsBtns'); b.innerHTML = '';
  if (room && room.isHost) {
    addBtn(b, '↻ Race again', 'pri', () => hostStart());
    addBtn(b, '🗺 Change track', 'cy', () => { room.update({ phase: 'lobby', race: null, results: null }); ON.hostView = { ...ON.hostView, phase: 'lobby' }; backToLobby(); });
  } else {
    const w = document.createElement('div'); w.className = 'note'; w.style.flex = '1'; w.textContent = 'Waiting for the host to pick what is next...'; b.appendChild(w);
  }
  addBtn(b, 'Leave room', '', () => leaveRoom());
}
function backToLobby() {
  ON.inRace = false; ON.resultsShown = false; ON.raceId = null;
  endSession();
  mode = 'lobby'; show('scrLobby');
  if (room) room.update({ ready: false, fin: null });
  renderLobby();
}

// ======================= editor =======================
const ED = { pieces: parsePieces('AS2F'), sel: 2, name: 'My track', theme: 0, laps: 3, undo: [], cam: { th: 0.8, ph: 0.9, r: 260, tx: 0, tz: 0 }, dirty: true, T: null, drag: null };
let edHi = null, edArrow = null;
function edSnapshot() { ED.undo.push(JSON.stringify({ p: ED.pieces, s: ED.sel })); if (ED.undo.length > 60) ED.undo.shift(); }
function edDef() { const d = { name: ED.name || 'My track', theme: ED.theme, laps: ED.laps, pieces: ED.pieces }; d.code = encodeTrack(d); return d; }
function pieceIcon(t) {
  const def = PIECES[t]; const pts = [];
  const side = 'UDKO P'.includes(t) && t !== ' ';
  for (let i = 0; i <= 24; i++) { const p = def.path(i / 24); pts.push(side ? [p[2], p[1]] : [-p[0], p[2]]); }
  let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
  if (!side) { x0 = Math.min(x0, -12); x1 = Math.max(x1, 12); }
  const sp = Math.max(x1 - x0, y1 - y0, 10), sc = 26 / sp;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const d = pts.map((p, i) => (i ? 'L' : 'M') + (20 + (p[0] - cx) * sc).toFixed(1) + ' ' + (side ? 20 - (p[1] - cy) * sc : 20 - (p[1] - cy) * sc).toFixed(1)).join(' ');
  const col = { B: '#2de2e6', C: '#ffd23f', F: '#ff3d8b', K: '#ff8c1a', G: '#888', O: '#c58bff', P: '#c58bff', Q: '#7cffb2', E: '#7cffb2', A: '#39ff9c' }[t] || '#fff';
  const w = side ? 3 : Math.max(3, 14 * sc);
  return `<svg viewBox="0 0 40 40"><path d="${d}" fill="none" stroke="rgba(0,0,0,.4)" stroke-width="${w + 3}" stroke-linecap="${t === 'G' ? 'butt' : 'round'}" ${t === 'G' ? 'stroke-dasharray="3 4"' : ''}/><path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="${t === 'G' ? 'butt' : 'round'}" ${t === 'G' ? 'stroke-dasharray="3 4"' : ''}/></svg>`;
}
function openEditor(code) {
  endSession();
  if (room) leaveRoom(true);
  mode = 'editor'; show('');
  $('edUI').classList.add('on');
  if (code) { try { edLoad(decodeTrack(code)); } catch (e) { toast(e.message); } }
  if (!edHi) {
    edHi = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x2de2e6, transparent: true, opacity: 0.22, depthWrite: false }));
    edArrow = new THREE.Mesh(new THREE.ConeGeometry(3, 7, 4), new THREE.MeshBasicMaterial({ color: 0xff3d8b }));
    edArrow.geometry.rotateX(Math.PI / 2);
    scene.add(edHi, edArrow);
  }
  edHi.visible = edArrow.visible = true;
  myCar.group.visible = false; gateCurtain.visible = false;
  if (!$('edPal').children.length) {
    $('edPal').innerHTML = PIECE_ORDER.map(t => `<button class="pbtn" data-t="${t}" title="${esc(PIECES[t].name)}">${pieceIcon(t)}${esc(PIECES[t].name)}</button>`).join('');
    $('edPal').querySelectorAll('.pbtn').forEach(b => b.onclick = () => { sfx.click(); edAdd(b.dataset.t); });
    $('edTheme').innerHTML = THEMES.map((t, i) => `<option value="${i}">${t.name}</option>`).join('');
    $('edLaps').innerHTML = [1, 2, 3, 4, 5].map(n => `<option value="${n}">${n}</option>`).join('');
  }
  ED.dirty = true; edRefresh(true);
}
function edLoad(d) { ED.userCam = false; ED.pieces = d.pieces.map(p => ({ t: p.t, nw: !!p.nw })); ED.name = d.name; ED.theme = d.theme; ED.laps = d.laps; ED.sel = ED.pieces.length - 1; ED.undo = []; ED.dirty = true; ED.camFit = true; }
function edAdd(t) {
  edSnapshot();
  if (t === 'F' && ED.pieces.some(p => p.t === 'F')) { toast('Only one Finish allowed'); ED.undo.pop(); return; }
  ED.pieces.splice(ED.sel + 1, 0, { t, nw: false });
  ED.sel++;
  ED.dirty = true; edRefresh();
}
function edDelete() {
  if (ED.sel <= 0) { toast('The Start piece stays. It has tenure.'); return; }
  edSnapshot(); ED.pieces.splice(ED.sel, 1); ED.sel = Math.max(0, ED.sel - 1); ED.dirty = true; edRefresh();
}
function edUndo() { const u = ED.undo.pop(); if (!u) return; const o = JSON.parse(u); ED.pieces = o.p; ED.sel = o.s; ED.dirty = true; edRefresh(); }
function edRefresh(fit) {
  const d = edDef();
  const v = validate(d.pieces);
  ED.valid = v;
  // strip
  const bad = new Set((v.lay.errors || []).map(e => e.idx));
  $('edStrip').innerHTML = ED.pieces.map((p, i) => `<div class="chip ${i === ED.sel ? 'sel' : ''} ${bad.has(i) ? 'bad' : ''}" data-i="${i}" title="${esc(PIECES[p.t].name)}">${p.nw ? '<span class="nw">no walls</span>' : ''}${pieceIcon(p.t)}${i + 1}</div>`).join('');
  $('edStrip').querySelectorAll('.chip').forEach(c => c.onclick = () => { ED.sel = +c.dataset.i; edRefresh(); });
  const selChip = $('edStrip').querySelector('.chip.sel'); if (selChip) selChip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $('edVal').innerHTML = v.ok ? `<div class="vmsg ok">✔ ${v.closed ? 'Circuit ready' : 'Sprint ready'} · ${ED.pieces.length} pieces</div>` : v.msgs.map(m => `<div class="vmsg bad">✖ ${esc(m)}</div>`).join('');
  if (document.activeElement !== $('edName')) $('edName').value = ED.name;
  $('edTheme').value = ED.theme; $('edLaps').value = ED.laps; $('edLaps').disabled = !v.closed;
  if (document.activeElement !== $('edCode')) $('edCode').value = d.code;
  const p = ED.pieces[ED.sel];
  $('edWalls').textContent = 'Walls: ' + (p && !p.nw && !PIECES[p.t].noWalls ? 'on' : 'off');
  $('edTest').disabled = !v.ok;
  $('edMine').innerHTML = myTracks().map((m, i) => `<div class="mt"><b title="${esc(m.name)}">${esc(m.name)}</b><button class="btn sm" data-l="${i}">Load</button><button class="btn sm" data-d="${i}">✕</button></div>`).join('') || '<div style="font-size:13px;color:var(--mut)">Nothing saved yet.</div>';
  $('edMine').querySelectorAll('[data-l]').forEach(b => b.onclick = () => { try { edLoad(decodeTrack(myTracks()[+b.dataset.l].code)); edRefresh(true); } catch (e) { toast(e.message); } });
  $('edMine').querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const l = myTracks(); l.splice(+b.dataset.d, 1); lsSet('sl_mytracks', l); edRefresh(); });
  // rebuild 3D
  const T = buildTrack(d);
  ED.T = T;
  setScene(T, null, true);
  if (fit || ED.camFit || !ED.userCam) { ED.camFit = false; ED.cam.tx = T.bounds.cx; ED.cam.tz = T.bounds.cz; ED.cam.r = clamp(T.bounds.r * 2.2, 90, 900); }
  // highlight selected piece
  const pl = v.lay.placed[ED.sel];
  if (pl) {
    const cells = pl.def.cells.map(([l, f]) => [pl.cx + pl.fwd[0] * f + pl.left[0] * l, pl.cz + pl.fwd[2] * f + pl.left[2] * l]);
    const xs = cells.map(c => c[0]), zs = cells.map(c => c[1]);
    const lv = pl.def.cells.reduce((a, c) => [Math.min(a[0], c[2]), Math.max(a[1], c[3])], [0, 0]);
    edHi.scale.set((Math.max(...xs) - Math.min(...xs) + 1) * CELL, (lv[1] - lv[0] + 1) * LEVEL + 2, (Math.max(...zs) - Math.min(...zs) + 1) * CELL);
    edHi.position.set((Math.max(...xs) + Math.min(...xs)) / 2 * CELL, pl.lvl * LEVEL + (lv[0] + lv[1]) / 2 * LEVEL + 1, (Math.max(...zs) + Math.min(...zs)) / 2 * CELL);
    // arrow at exit of selected piece
    const nx = v.lay.placed[ED.sel + 1];
    const e = nx ? { cx: nx.cx, cz: nx.cz, lvl: nx.lvl, d: nx.d } : v.lay.end;
    const DIR = [[0, 1], [1, 0], [0, -1], [-1, 0]][e.d];
    edArrow.position.set(e.cx * CELL - DIR[0] * CELL / 2, e.lvl * LEVEL + 4, e.cz * CELL - DIR[1] * CELL / 2);
    edArrow.lookAt(edArrow.position.x + DIR[0], edArrow.position.y, edArrow.position.z + DIR[1]);
  }
}
function editorFrame(dt) {
  const c = ED.cam;
  // keyboard camera (no mouse needed): Q/E orbit, R/F tilt, W/A/S/D pan, Z/X or -/= zoom, Home or C re-centers
  if (!typing()) {
    const k = keys, orb = (k.KeyE ? 1 : 0) - (k.KeyQ ? 1 : 0), tilt = (k.KeyR ? 1 : 0) - (k.KeyF ? 1 : 0);
    const px = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), pz = (k.KeyS ? 1 : 0) - (k.KeyW ? 1 : 0);
    const zm = (k.KeyX || k.Minus ? 1 : 0) - ((k.KeyZ && !k.ControlLeft && !k.ControlRight && !k.MetaLeft) || k.Equal ? 1 : 0);
    if (orb || tilt || px || pz || zm) {
      ED.userCam = true;
      c.th += orb * 1.6 * dt; c.ph = clamp(c.ph + tilt * 1.1 * dt, 0.12, 1.45);
      const sp = c.r * 0.9 * dt; c.tx += (Math.cos(c.th) * px + Math.sin(c.th) * pz) * sp; c.tz += (-Math.sin(c.th) * px + Math.cos(c.th) * pz) * sp;
      c.r = clamp(c.r * Math.exp(zm * 1.3 * dt), 40, 1400);
    }
  }
  const y = Math.cos(c.ph) * c.r, h = Math.sin(c.ph) * c.r;
  const ty = ED.T ? (ED.T.minY + ED.T.maxY) / 2 : 0;
  camera.position.set(c.tx + Math.sin(c.th) * h, ty + y, c.tz + Math.cos(c.th) * h);
  camera.up.set(0, 1, 0); camera.lookAt(c.tx, ty, c.tz);
  if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
  if (edArrow) edArrow.position.y += Math.sin(performance.now() / 200) * 0.05;
  edHi.material.opacity = 0.16 + 0.08 * Math.sin(performance.now() / 250);
}
function edTest() {
  if (!ED.valid || !ED.valid.ok) { toast('Fix the track first'); return; }
  $('edUI').classList.remove('on'); edHi.visible = edArrow.visible = false;
  mode = 'race';
  startSolo({ ...edDef() }, 'test');
}

// Determinism check: replay one scripted key timeline at several frame rates through the real frame loop.
function simulateAt(fpsList, ticks = 1200, trackId = 'cloud9', legacy = false) {
  const script = [[0, 'KeyW', 1], [900, 'KeyD', 1], [937, 'KeyD', 0], [1500, 'KeyA', 1], [1620, 'KeyA', 0], [2100, 'Space', 1], [2105, 'KeyD', 1], [2480, 'Space', 0], [2490, 'KeyD', 0],
    [3000, 'KeyA', 1], [3012, 'KeyA', 0], [3300, 'KeyS', 1], [3420, 'KeyS', 0], [4000, 'KeyD', 1], [4300, 'KeyD', 0], [5000, 'KeyA', 1], [5350, 'KeyA', 0], [6000, 'KeyW', 0], [6500, 'KeyW', 1]];
  const out = [], wasAuto = TEST.auto; TEST.auto = false;
  for (const f of fpsList) {
    startSolo(soloDefs().find(d => d.id === trackId) || soloDefs()[0]);
    const T0 = 1e7; S.goPerf = T0; S.lastCount = 0; clearKeys();
    for (const [t, c, d] of script) keyQ.push({ t: T0 + t, c, d: !!d });
    let now = T0, frames = 0;
    const end = T0 + ticks * DT * 1000 + 0.01;
    while (S.simTick < ticks && frames < 100000) { now = Math.min(end, T0 + (frames + 1) * 1000 / f); frames++; if (legacy) flushKeys(now); sessionFrame(now, 1 / f); }
    const c = S.runner.car;
    out.push({ fps: f, frames, tick: S.simTick, p: c.p.map(x => +x.toFixed(4)), v: +c.speed.toFixed(4), gate: S.runner.gate, respawns: S.runner.respawns });
  }
  TEST.auto = wasAuto; clearKeys(); goMenu();
  return out;
}

// ======================= settings =======================
function openSettings(back) {
  const cur = document.querySelector('.scr.on');
  $('scrSettings').dataset.back = back || (cur ? cur.id : '');
  renderSettings(); show('scrSettings');
}
function closeSettings() {
  const back = $('scrSettings').dataset.back;
  show(back || (S && S.kind !== 'attract' ? '' : 'scrMenu'));
  if (!back && S && S.kind !== 'attract') renderer.domElement.focus();
}
function segBtns(el, opts, cur, fn) {
  el.innerHTML = '';
  for (const [v, label] of opts) { const b = document.createElement('button'); b.className = 'btn' + (v === cur ? ' on' : ''); b.textContent = label; b.onclick = () => { sfx.click(); fn(v); renderSettings(); }; el.appendChild(b); }
}
const sensLabel = v => (v < 0.85 ? 'Calm' : v > 1.25 ? 'Twitchy' : v > 1.07 ? 'Quick' : 'Default') + ' (' + Math.round(v * 100) + '%)';
const GFX_HINT = {
  auto: 'Starts in the middle and watches your frame rate: drops resolution and effects when things get choppy, climbs back when there is room.',
  low: 'Lower resolution, fewer clouds and particles, no blur. For school laptops that sound like a jet engine.',
  medium: 'Native resolution, lighter effects. A good middle for most laptops.',
  high: 'Sharpest picture with anti-aliasing. For gaming PCs and smug people.',
};
function renderSettings() {
  segBtns($('stGfx'), [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], GFX.setting, setGfx);
  $('stGfxHint').textContent = GFX_HINT[GFX.setting] + (GFX.setting === 'auto' ? ' Right now: ' + AUTO_LADDER[GFX.lvl].name + '.' : '');
  segBtns($('stFps'), [[true, 'Show'], [false, 'Hide']], GFX.showFps, v => { GFX.showFps = v; lsSet('sl_fps', v); updFpsBox(true); });
  segBtns($('stShake'), [[true, 'On (subtle)'], [false, 'Off']], GFX.shake, v => { GFX.shake = v; lsSet('sl_shake', v); });
  const sl = $('stSens'); sl.value = GFX.sens; $('stSensV').textContent = sensLabel(GFX.sens);
  segBtns($('stCam'), [[0, 'Chase'], [1, 'Far'], [2, 'Hood']], camMode, v => { camMode = v; lsSet('sl_cam', v); });
}

// ======================= wiring =======================
function bindUI() {
  $('inName').addEventListener('input', e => { profile.name = e.target.value.trim().slice(0, 16) || 'Racer'; saveProfile(); });
  $('bOnline').onclick = () => { sfx.unlock(); sfx.click(); openOnline(); };
  $('bSolo').onclick = () => { sfx.unlock(); sfx.click(); openSolo(); };
  $('bEditor').onclick = () => { sfx.unlock(); sfx.click(); openEditor(); };
  const help = () => { sfx.click(); $('scrHelp').dataset.back = document.querySelector('.scr.on') ? document.querySelector('.scr.on').id : ''; show('scrHelp'); };
  $('bHelp').onclick = help; $('bHelp2').onclick = help;
  $('bSettings').onclick = () => { sfx.click(); openSettings(); }; $('bSettings2').onclick = () => { sfx.click(); openSettings(); };
  $('bSetClose').onclick = () => { sfx.click(); closeSettings(); };
  $('stSens').addEventListener('input', e => { GFX.sens = clamp(+e.target.value || 1, 0.7, 1.6); lsSet('sl_sens', GFX.sens); $('stSensV').textContent = sensLabel(GFX.sens); });
  $('stSensReset').onclick = () => { sfx.click(); GFX.sens = 1; lsSet('sl_sens', 1); renderSettings(); };
  $('bHelpClose').onclick = () => { sfx.click(); show($('scrHelp').dataset.back || 'scrMenu'); };
  $('bMute').onclick = () => { sfx.unlock(); sfx.setMuted(!sfx.muted); $('bMute').textContent = sfx.muted ? '🔇' : '🔊'; };
  $('bMute').textContent = sfx.muted ? '🔇' : '🔊';
  $('bSoloBack').onclick = () => { sfx.click(); goMenu(); };
  $('bSoloCode').onclick = () => { try { const d = decodeTrack($('soloCode').value); const v = validate(d.pieces); if (!v.ok) throw new Error(v.msgs[0]); startSolo({ ...defFrom(d, d.laps), custom: true }); } catch (e) { toast(e.message); } };
  $('bOnlineBack').onclick = () => { sfx.click(); goMenu(); };
  $('bCreate').onclick = () => { sfx.unlock(); sfx.click(); enterRoom(newRoomCode(), true); };
  $('bJoin').onclick = () => { sfx.unlock(); sfx.click(); const c = cleanCode($('inCode').value); if (!c) { $('onlineNote').textContent = 'Codes look like SLAB7KX.'; return; } enterRoom(c, false); };
  $('inCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('bJoin').click(); });
  $('bCopyLink').onclick = () => { const url = location.origin + location.pathname + '#room=' + room.code; copy(url, 'Invite link copied. Go recruit.'); };
  $('bLeave').onclick = () => { sfx.click(); leaveRoom(); };
  $('bReady').onclick = () => { sfx.click(); if (room) { room.update({ ready: !room.me.ready }); renderLobby(); } };
  $('bStart').onclick = () => { sfx.unlock(); sfx.click(); hostStart(); };
  $('lbTrack').onchange = e => {
    if (!room || !room.isHost) return;
    let o = (e.target._opts || []).find(x => x.v === e.target.value); if (!o) return;
    if (o.v === 'paste') {
      const c = prompt('Paste a Slipstream track code (starts with SL1.)');
      try { const d = decodeTrack(c || ''); const v = validate(d.pieces); if (!v.ok) throw new Error(v.msgs[0]); o = { code: d.code, id: null }; }
      catch (x) { if (c) toast(x.message); e.target.dataset.key = ''; renderLobby(); return; }
    }
    let laps = 1; try { const d = decodeTrack(o.code); laps = validate(d.pieces).closed ? (o.id ? BUILTIN.find(b => b.id === o.id).laps : d.laps || 3) : 1; } catch (x) { }
    room.update({ set: { code: o.code, id: o.id || null, laps } }); renderLobby();
  };
  $('lbLaps').onchange = e => { if (!room || !room.isHost) return; room.update({ set: { ...room.me.set, laps: +e.target.value } }); renderLobby(); };
  // editor
  $('edName').addEventListener('input', e => { ED.name = e.target.value.slice(0, 30); $('edCode').value = edDef().code; });
  $('edTheme').onchange = e => { ED.theme = +e.target.value; edRefresh(); };
  $('edLaps').onchange = e => { ED.laps = +e.target.value; edRefresh(); };
  $('edTest').onclick = () => { sfx.unlock(); edTest(); };
  $('edDel').onclick = edDelete; $('edUndo').onclick = edUndo;
  $('edWalls').onclick = () => { const p = ED.pieces[ED.sel]; if (!p || PIECES[p.t].noWalls || PIECES[p.t].gap) { toast('That piece has no walls anyway'); return; } edSnapshot(); p.nw = !p.nw; edRefresh(); };
  $('edCopy').onclick = () => copy(edDef().code, 'Track code copied. Paste it to a friend.');
  $('edLink').onclick = () => copy(location.origin + location.pathname + '#track=' + encodeURIComponent(edDef().code), 'Share link copied. It opens straight into the editor.');
  $('edLoad').onclick = () => { try { edSnapshot(); edLoad(decodeTrack($('edCode').value)); edRefresh(true); toast('Track loaded'); } catch (e) { toast(e.message); } };
  $('edSave').onclick = () => { const d = edDef(); const l = myTracks(); const i = l.findIndex(m => m.name === d.name); if (i >= 0) l[i] = { name: d.name, code: d.code }; else l.unshift({ name: d.name, code: d.code }); lsSet('sl_mytracks', l.slice(0, 30)); toast('Saved to My tracks'); edRefresh(); };
  $('edNew').onclick = () => { edSnapshot(); ED.pieces = parsePieces('AS2F'); ED.sel = 2; ED.name = 'My track'; ED.dirty = true; edRefresh(true); };
  $('edExit').onclick = () => { $('edUI').classList.remove('on'); edHi.visible = edArrow.visible = false; goMenu(); };
  addEventListener('mousemove', e => {
    if (!ED.drag || mode !== 'editor') return;
    const dx = e.clientX - ED.drag.x, dy = e.clientY - ED.drag.y; ED.drag.x = e.clientX; ED.drag.y = e.clientY;
    if (ED.drag.b === 2 || ED.drag.shift) { const c = ED.cam, k = c.r / 600; c.tx -= (Math.cos(c.th) * dx - Math.sin(c.th) * dy) * k; c.tz -= (-Math.sin(c.th) * dx - Math.cos(c.th) * dy) * k; }
    else { ED.cam.th -= dx * 0.006; ED.cam.ph = clamp(ED.cam.ph - dy * 0.005, 0.12, 1.45); }
  });
  addEventListener('mouseup', () => { ED.drag = null; });
}
function bindCanvas(cv) {
  cv.addEventListener('mousedown', e => { if (mode !== 'editor') return; ED.userCam = true; ED.drag = { x: e.clientX, y: e.clientY, b: e.button, shift: e.shiftKey }; e.preventDefault(); });
  cv.addEventListener('contextmenu', e => { if (mode === 'editor') e.preventDefault(); });
  cv.addEventListener('wheel', e => { if (mode !== 'editor') return; ED.userCam = true; ED.cam.r = clamp(ED.cam.r * Math.exp(e.deltaY * 0.001), 40, 1400); e.preventDefault(); }, { passive: false });
}
function copy(text, ok) {
  const done = () => toast(ok);
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => fallback());
  else fallback();
  function fallback() { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed. Select the text manually.'); } t.remove(); }
}

const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
function onKeyDown(e) {
  if (typing()) { if (e.key === 'Escape') document.activeElement.blur(); return; }
  sfx.unlock();
  // keyboard-only menus: a focused button or slider on an open screen (pause, settings, results) gets
  // Enter / Space / arrows as usual, instead of them restarting the run or steering the car
  const ae = document.activeElement;
  if (ae && ae !== document.body && !(renderer && ae === renderer.domElement) && ae.closest && ae.closest('.scr.on') &&
    (e.key === 'Enter' || e.key === ' ' || e.code === 'Space' || e.code === 'NumpadEnter' || e.code.startsWith('Arrow'))) return;
  const racing = S && S.kind !== 'attract';
  if (racing && GAME_KEYS.has(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.repeat) return;
  queueKey(e, true);
  if (mode === 'editor') {
    if (e.key === 'ArrowLeft') { ED.sel = Math.max(0, ED.sel - 1); edRefresh(); }
    else if (e.key === 'ArrowRight') { ED.sel = Math.min(ED.pieces.length - 1, ED.sel + 1); edRefresh(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); edDelete(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); edUndo(); }
    else if (e.key === 'Escape') { $('edExit').click(); }
    else if (e.code === 'Home' || e.code === 'KeyC') { ED.userCam = false; ED.cam.th = 0.8; ED.cam.ph = 0.9; edRefresh(true); }
    return;
  }
  if (e.key === 'Escape' && $('scrSettings').classList.contains('on')) { closeSettings(); return; }
  if (e.code === 'KeyM') { sfx.setMuted(!sfx.muted); $('bMute').textContent = sfx.muted ? '🔇' : '🔊'; toast(sfx.muted ? 'Sound off' : 'Sound on', 900); return; }
  if (!racing) {
    if (e.key === 'Escape' && $('scrHelp').classList.contains('on')) $('bHelpClose').click();
    return;
  }
  if (e.code === 'Escape') { e.preventDefault(); togglePause(); return; }
  if (e.code === 'KeyC') { camMode = (camMode + 1) % 3; lsSet('sl_cam', camMode); toast(['Chase cam', 'Far cam', 'Hood cam'][camMode], 900); return; }
  if ((e.code === 'KeyT' || e.code === 'Enter' || e.code === 'Backspace' || e.code === 'NumpadEnter') && (S.kind === 'solo' || S.kind === 'test')) { e.preventDefault(); if ($('scrPause').classList.contains('on')) { paused = false; } restartSolo(); return; }
  if (e.code === 'KeyR' && !paused && performance.now() > S.goPerf && !S.runner.finished) { S.runner.respawn(); S.prev = { p: S.runner.car.p.slice(), f: S.runner.car.f.slice(), u: S.runner.car.u.slice() }; handleEvents({ respawn: 1 }); }
}

// ======================= test hooks =======================
window.__sl = {
  get auto() { return TEST.auto; }, set auto(v) { TEST.auto = !!v; },
  state() {
    const R = S && S.runner;
    return {
      mode, kind: S && S.kind, screen: (document.querySelector('.scr.on') || {}).id || null,
      phase: !S ? null : performance.now() < S.goPerf ? 'countdown' : R.finished ? 'finished' : 'racing',
      ms: R ? R.ms : 0, finishMs: R && R.finished ? R.finishMs : null, gate: R ? R.gate : 0, totalGates: R ? R.totalGates : 0, lap: R ? R.lap : 0,
      speed: R ? R.car.speed : 0, steer: R ? R.car.steer : 0, pos: R ? R.car.p.slice() : null, grounded: R ? R.car.grounded : null, respawns: R ? R.respawns : 0,
      track: S ? S.def.name : null, fps, ghost: !!(S && S.ghost), ghostPos: S && S.ghostCar ? S.ghostCar.group.position.toArray() : null, carPos: S ? myCar.group.position.toArray() : null, drawCalls: renderer ? renderer.info.render.calls : 0, tris: renderer ? renderer.info.render.triangles : 0,
      room: room ? { code: room.code, isHost: room.isHost, players: room.players.map(p => ({ id: p.id, name: p.name, ready: !!p.ready, color: p.color })), offset: room.offset, rtt: room.bestRtt } : null,
      remotes: S ? [...S.remotes.values()].map(r => ({ id: r.id, name: r.name, snaps: r.buf.length, lastK: r.buf.length ? r.buf[r.buf.length - 1].k : null, pos: r.car.group.position.toArray(), gate: r.gate, left: r.left })) : [],
      results: ON.results, me: PID,
      standings: S && S.kind === 'online' ? standings().map(r => r.name) : null,
    };
  },
  teleport(i) { // put the car 25 m before gate i (0-based within the lap), moving toward it
    if (!S) return false; const R = S.runner, g = S.T.gates[i % S.T.gates.length];
    placeCar(R.car, { p: [g.p[0] - g.f[0] * 25, g.p[1] + 0.05, g.p[2] - g.f[2] * 25], f: g.f, u: g.u });
    R.car.v = [g.f[0] * 30, 0, g.f[2] * 30];
    S.prev = { p: R.car.p.slice(), f: R.car.f.slice(), u: R.car.u.slice() };
    return true;
  },
  apOffset(m) { if (S) S.ap.off = m; TEST.off = m; },
  apAdvice() { if (!S) return null; const a = autopilot(S.runner.car, S.T, S.adv || (S.adv = {})); return { left: a.steer < -0.25, right: a.steer > 0.25, thr: a.thr, brk: a.brk, steer: a.steer, cur: S.runner.car.steer }; },
  startSolo(id) { const b = soloDefs().find(d => d.id === id) || soloDefs()[0]; startSolo(b); return b.name; },
  openEditor, edAdd, edDelete, edLoadCode(c) { edLoad(decodeTrack(c)); edRefresh(true); }, edCode: () => edDef().code, edValid: () => ED.valid && ED.valid.ok, edTest,
  setName(n) { profile.name = n; saveProfile(); $('inName').value = n; },
  createRoom() { return enterRoom(newRoomCode(), true); },
  joinRoom(c) { return enterRoom(cleanCode(c), false); },
  ready(v = true) { if (room) { room.update({ ready: v }); renderLobby(); } },
  hostStart, selectTrack(id, laps) { const b = BUILTIN.find(x => x.id === id); if (room && room.isHost && b) { room.update({ set: { code: b.code, id: b.id, laps: laps || b.laps } }); renderLobby(); } },
  builtin: () => BUILTIN.map(b => ({ id: b.id, name: b.name, laps: b.laps })),
  quality() { return { setting: GFX.setting, lvl: GFX.lvl, name: (GFX.cur || {}).name, pr: GFX.cur && GFX.cur.pr, aa: GFX.aa, fps: AUTO.lastFps }; },
  setGfx, openSettings, three: () => ({ scene, renderer, camera, clouds, sky }),
  benchRemotes(n) { // stress test: n fake remote ghosts that shadow my car, through the same render path as online play
    if (!S) return 0;
    for (let i = 0; i < n; i++) { const col = COLORS[(i + 1) % COLORS.length], car = makeCar(col, true); scene.add(car.group); S.remotes.set('bench' + i, { id: 'bench' + i, name: 'Bot ' + (i + 1), color: col, car, tag: makeTag('Bot ' + (i + 1), col), buf: [], gate: 0, dist: 1e9, lag: 0, left: false, bench: i + 1 }); }
    S.bench = true; return S.remotes.size;
  },
  simulate(fpsList, ticks, track, legacy) { return simulateAt(fpsList, ticks, track, legacy); },
  perf(reset) { const n = PERF.n || 1, o = { frames: PERF.n, sim: PERF.sim / n, upd: PERF.upd / n, part: PERF.part / n, render: PERF.render / n, frame: PERF.frame / n, stepsPerFrame: PERF.steps / n, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs ? renderer.info.programs.length : 0, geoms: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; if (reset) for (const k in PERF) PERF[k] = 0; return o; },
};

// ======================= boot =======================
function boot() {
  booted = true;
  initScene();
  $('fx').width = innerWidth; $('fx').height = innerHeight;
  bindUI();
  renderMenu();
  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', e => { keys[e.code] = false; queueKey(e, false); });
  // solo runs pause when you alt-tab or hide the tab, so the clock never eats time you were not driving
  const autoPause = () => { if (S && (S.kind === 'solo' || S.kind === 'test') && !paused && !S.runner.finished && !$('scrPause').classList.contains('on') && !$('scrResults').classList.contains('on')) togglePause(); };
  addEventListener('blur', () => { clearKeys(); autoPause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
  addEventListener('pointerdown', () => sfx.unlock(), { once: true });
  // the host referees on a timer too: a host who alt-tabs after finishing (no animation frames) must not freeze everyone's results
  setInterval(() => { if (room && room.isHost && ON.inRace && !ON.resultsShown && S && S.kind === 'online' && performance.now() - ON.lastCheck > 400) { ON.lastCheck = performance.now(); hostCheckEnd(); } }, 500);
  goMenu();
  requestAnimationFrame(frame);
  const h = location.hash;
  const rm = h.match(/room=([A-Za-z0-9]+)/), tk = h.match(/track=([^&]+)/);
  if (rm) { const c = cleanCode(rm[1]); if (c) { openOnline(); $('inCode').value = c; enterRoom(c, false); } }
  else if (tk) { openEditor(decodeURIComponent(tk[1])); }
}
addEventListener('resize', () => { if (!booted) checkGate(); });
checkGate();
