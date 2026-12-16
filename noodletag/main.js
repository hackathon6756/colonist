// Noodle Tag: main game.
import * as THREE from './three.min.js';
import { World, buildVisuals, skyTexture, mergeGeos, R, H } from './world.js';
import { MAPS, MAP_BY_ID } from './maps.js';
import { SFX, play, unlock, setMuted, setMusic, startMusic, stopMusic } from './audio.js';
import * as NET from './net.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a = 1, b) => b == null ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
// Touch controls only for phones/tablets (coarse primary pointer). Touchscreen laptops report touch support too,
// but their players use the keyboard: the on-screen stick appears only once someone actually touches the screen.
let isTouch = matchMedia('(pointer: coarse)').matches;

const COLORS = ['#ff4d4d', '#29b6ff', '#2ee59d', '#ffd23f', '#b06bff', '#ff8a1a'];
const BOT_NAMES = ['Linguine', 'Rigatoni', 'Udon', 'Ramen', 'Fusilli', 'Soba', 'Penne', 'Orzo', 'Gnocchi', 'Vermicelli', 'Ziti', 'Farfalle'];
const VARIANTS = {
  classic: { name: 'Classic Tag', icon: '🏃', blurb: 'Pass the glow. Least time as It wins the round.' },
  potato: { name: 'Hot Potato', icon: '💣', blurb: 'Hold the bomb when it pops and you are out. Last noodle standing.' },
  freeze: { name: 'Freeze Tag', icon: '🧊', blurb: 'It freezes, buddies thaw, ice melts. Freeze everyone at once.' },
};
const BRAINS = { snack: { name: 'Snack', sp: 0.84, react: 0.45, dive: 0.25 }, normal: { name: 'Normal', sp: 0.93, react: 0.3, dive: 0.55 }, menace: { name: 'Menace', sp: 1.0, react: 0.16, dive: 0.85 } };
const SPEED = 6.6, NO_TAG_BACK = 1.5, FREEZE_MELT = 6;
let PID = localStorage.getItem('nt_pid'); if (!PID) { PID = 'p' + Math.random().toString(36).slice(2, 10); localStorage.setItem('nt_pid', PID); }

// ====================================================================== renderer + graphics quality
// Quality tiers, lowest first. pr = pixel ratio cap (values under 1 render below native resolution),
// sh = shadow map size (0 = off, blob shadows instead), part = particle density, far = draw distance mode.
const TIERS = [
  { pr: 0.6, sh: 0, part: 0.35, near: true },
  { pr: 0.75, sh: 0, part: 0.5, near: true },
  { pr: 0.9, sh: 0, part: 0.7, near: false },
  { pr: 1.0, sh: 1024, part: 0.85, near: false },
  { pr: 1.25, sh: 1024, part: 1, near: false },
  { pr: 1.5, sh: 2048, part: 1, near: false },
];
const PRESETS = { low: { pr: 0.85, sh: 0, part: 0.5, near: true, aa: false }, medium: { pr: 1.0, sh: 1024, part: 0.8, near: false, aa: true }, high: { pr: 1.5, sh: 2048, part: 1, near: false, aa: true } };
const GFX = {
  mode: ['auto', 'low', 'medium', 'high'].includes(localStorage.getItem('nt_gfx')) ? localStorage.getItem('nt_gfx') : 'auto',
  fps: localStorage.getItem('nt_fps') === '1', shake: localStorage.getItem('nt_shake') !== '0',
  tier: clamp(+(localStorage.getItem('nt_tier') ?? 4) || 0, 1, 5), autoAA: localStorage.getItem('nt_autoaa') !== '0' || +(localStorage.getItem('nt_tier') || 0) >= 3,
  cur: null, part: 1,
};
let canvas = $('c'), renderer = null;
function makeRenderer(aa) {
  if (renderer) { const old = renderer; const nc = document.createElement('canvas'); nc.id = 'c'; canvas.replaceWith(nc); canvas = nc; old.dispose(); try { old.forceContextLoss(); } catch (e) { } }
  renderer = new THREE.WebGLRenderer({ canvas, antialias: aa, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.aa = aa;
  GFX.cur = null;
}
const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false; // updated once per frame by hand (instancing needs it before render)
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
const worldRoot = new THREE.Group(); scene.add(worldRoot);
const hemi = new THREE.HemisphereLight('#fff', '#444', 1.2); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff', 2); sun.castShadow = true; scene.add(sun); scene.add(sun.target);
sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
const amb = new THREE.AmbientLight('#fff', 0.25); scene.add(amb);
function wantedQuality() { return GFX.mode === 'auto' ? Object.assign({ aa: GFX.autoAA }, TIERS[GFX.tier]) : PRESETS[GFX.mode]; }
function applyQuality() {
  const q = wantedQuality();
  if (!renderer || renderer.aa !== q.aa) makeRenderer(q.aa);
  const dpr = devicePixelRatio || 1, pr = q.pr < 1 ? q.pr * Math.min(1, dpr) : Math.min(dpr, q.pr);
  const c = GFX.cur || {};
  if (c.pr !== pr) { renderer.setPixelRatio(pr); resize(); }
  if (c.sh !== q.sh) {
    renderer.shadowMap.enabled = q.sh > 0; sun.castShadow = q.sh > 0;
    if (q.sh) { sun.shadow.mapSize.set(q.sh, q.sh); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    Noodles.setShadows(q.sh > 0);
  }
  GFX.part = q.part; GFX.near = q.near;
  GFX.cur = { pr, sh: q.sh, aa: q.aa };
  applyFar(); FPS.reset();
}
function applyFar() { camera.far = GFX.near && scene.fog ? scene.fog.far + 30 : 400; camera.updateProjectionMatrix(); }
function resize() { const w = innerWidth, h = innerHeight; if (renderer) renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); Pts.scale(); }
addEventListener('resize', resize);
// frame-time watcher: drives the Auto tier and the FPS counter
const FPS = {
  frames: 0, acc: 0, win: 0, low: 0, high: 0, shown: 0, el: null, block: {}, fails: {}, floor: 0, probe: null, useless: 0,
  reset() { this.frames = 0; this.acc = 0; this.low = 0; this.high = 0; },
  tick(dtMs) {
    if (dtMs > 250) { this.reset(); return; } // tab switch or a loading hitch: ignore
    this.frames++; this.acc += dtMs;
    if (this.acc < 2000) return;
    const fps = this.frames * 1000 / this.acc; this.last = fps; this.reset();
    if (GFX.fps) showFps(fps);
    if (GFX.mode !== 'auto' || window.__ntNoAuto) return;
    const now = performance.now();
    // did the last step down actually buy frames? Two useless steps in a row mean the limit is not the GPU
    // (CPU-bound, or a 30 fps battery-saver cap): undo the last step and stop lowering quality this session.
    if (this.probe != null) {
      const helped = fps >= 50 || fps > this.probe * 1.08; this.probe = null;
      this.useless = helped ? 0 : (this.useless || 0) + 1;
      if (this.useless >= 2) { this.useless = 0; this.low2 = 0; this.floor = GFX.tier + 1; setTier(GFX.tier + 1); return; }
    }
    if (fps < 50) { this.low2 = (this.low2 || 0) + (fps < 35 ? 2 : 1); this.high2 = 0; }
    else { this.low2 = 0; this.high2 = fps >= 57 ? (this.high2 || 0) + 1 : 0; }
    if (this.low2 >= 2) {
      this.low2 = 0;
      if (GFX.tier > (this.floor || 0)) {
        this.probe = fps;
        // back-off: a tier that failed is retried after 1.5, 4.5, then 13.5 min, so a borderline laptop does not
        // keep flipping shadows on and off (each flip recompiles shaders, a visible hitch on integrated GPUs)
        const f = this.fails[GFX.tier] = (this.fails[GFX.tier] || 0) + 1; this.block[GFX.tier] = now + 90000 * Math.pow(3, f - 1); setTier(GFX.tier - 1);
      }
      else if (GFX.autoAA && !this.floor) { GFX.autoAA = false; localStorage.setItem('nt_autoaa', '0'); applyQuality(); }
    } else if (this.high2 >= 3) {
      this.high2 = 0;
      if (GFX.tier < TIERS.length - 1 && !((this.block[GFX.tier + 1] || 0) > now)) setTier(GFX.tier + 1);
    }
  },
};
function setTier(t) { GFX.tier = t; localStorage.setItem('nt_tier', String(Math.max(1, t))); applyQuality(); }
function showFps(fps) {
  if (!FPS.el) return; const p = PERF.snapshot();
  FPS.el.textContent = `${fps.toFixed(0)} fps · ${GFX.mode === 'auto' ? 'Auto ' + (GFX.tier + 1) + '/6' : GFX.mode} · cpu ${(p.sim + p.vis + p.ren).toFixed(1)}ms · ${p.calls | 0} draws`;
}
// CPU cost per frame, split by section
const PERF = {
  n: 0, sim: 0, vis: 0, ren: 0, calls: 0, tris: 0, _s: null,
  reset() { this.n = this.sim = this.vis = this.ren = this.calls = this.tris = 0; },
  add(s, v, r) { this.n++; this.sim += s; this.vis += v; this.ren += r; this.calls += renderer.info.render.calls; this.tris += renderer.info.render.triangles; if (this.n > 600) { this._s = this.snapshot(); this.reset(); } },
  snapshot() { const n = this.n || 1; return this.n ? { sim: this.sim / n, vis: this.vis / n, ren: this.ren / n, calls: this.calls / n, tris: this.tris / n } : (this._s || { sim: 0, vis: 0, ren: 0, calls: 0, tris: 0 }); },
};

// ====================================================================== textures
function dotTex(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  if (kind === 'star') { g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 12 : 30, a = i * Math.PI / 5 - Math.PI / 2; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } g.fill(); }
  else if (kind === 'flake') { g.strokeStyle = '#fff'; g.lineWidth = 5; for (let i = 0; i < 3; i++) { g.save(); g.translate(32, 32); g.rotate(i * Math.PI / 3); g.beginPath(); g.moveTo(-26, 0); g.lineTo(26, 0); g.stroke(); g.restore(); } }
  else if (kind === 'blob') { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  else { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const TEX = { soft: dotTex('soft'), star: dotTex('star'), flake: dotTex('flake'), blob: dotTex('blob') };

// ====================================================================== particles
// One THREE.Points per (texture, blend) layer: a burst of 30 particles is 1 draw call instead of 30.
const Pts = {
  layers: {}, uScale: { value: 400 },
  scale() { if (!renderer) return; const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y; this.uScale.value = h / (2 * Math.tan(camera.fov * Math.PI / 360)); },
  layer(tex, add) {
    const key = tex + (add ? '+' : ''); let L = this.layers[key]; if (L) return L;
    const cap = 256, g = new THREE.BufferGeometry();
    const A = { pos: new Float32Array(cap * 3), col: new Float32Array(cap * 3), a: new Float32Array(cap), s: new Float32Array(cap), r: new Float32Array(cap) };
    g.setAttribute('position', new THREE.BufferAttribute(A.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aCol', new THREE.BufferAttribute(A.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(A.a, 1).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aS', new THREE.BufferAttribute(A.s, 1).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aR', new THREE.BufferAttribute(A.r, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: TEX[tex] }, uScale: this.uScale }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute vec3 aCol; attribute float aA, aS, aR; uniform float uScale; varying vec3 vC; varying float vA, vR;\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aS * uScale / max(0.1, -mv.z); vC = aCol; vA = aA; vR = aR; }',
      fragmentShader: 'uniform sampler2D map; varying vec3 vC; varying float vA, vR;\nvoid main(){ vec2 p = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5; vec4 t = texture2D(map, vec2(p.x, 1.0 - p.y)); gl_FragColor = vec4(vC * t.rgb, t.a * vA); if (gl_FragColor.a < 0.004) discard;\n#include <colorspace_fragment>\n}',
    });
    const P = new THREE.Points(g, m); P.frustumCulled = false; P.renderOrder = 5; worldRoot.add(P);
    L = this.layers[key] = { P, A, g, cap, n: 0 }; return L;
  },
};
const _col = new THREE.Color();
const FX = {
  live: [], free: [],
  spawn(o) {
    if (GFX.part < 1 && !o.keep && Math.random() > GFX.part) return;
    if (this.live.length >= 600) return;
    const p = this.free.pop() || {};
    _col.set(o.c || '#fff');
    p.L = Pts.layer(o.tex || 'soft', !!o.add); p.x = o.x; p.y = o.y; p.z = o.z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
    p.life = o.life || 0.6; p.t = 0; p.s0 = o.s || 0.4; p.s1 = o.s1 ?? (o.s || 0.4) * 1.8; p.g = o.g ?? 0; p.op = o.op ?? 0.9; p.drag = o.drag ?? 1.5; p.rv = o.rot || 0; p.r = Math.random() * 6.28;
    p.cr = _col.r; p.cg = _col.g; p.cb = _col.b;
    this.live.push(p);
  },
  update(dt) {
    for (const k in Pts.layers) Pts.layers[k].n = 0;
    const live = this.live;
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i]; p.t += dt; const k = p.t / p.life;
      if (k >= 1) { live[i] = live[live.length - 1]; live.pop(); this.free.push(p); continue; }
      const d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d; if (p.g) p.vy -= p.g * dt; else p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.rv * dt;
      const L = p.L; if (L.n >= L.cap) continue; const j = L.n++, A = L.A;
      A.pos[j * 3] = p.x; A.pos[j * 3 + 1] = p.y; A.pos[j * 3 + 2] = p.z; A.col[j * 3] = p.cr; A.col[j * 3 + 1] = p.cg; A.col[j * 3 + 2] = p.cb;
      A.a[j] = p.op * (1 - k * k); A.s[j] = p.s0 + (p.s1 - p.s0) * k; A.r[j] = p.r;
    }
    for (const key in Pts.layers) {
      const L = Pts.layers[key]; L.g.setDrawRange(0, L.n); L.P.visible = L.n > 0;
      if (L.n) for (const nm of ['position', 'aCol', 'aA', 'aS', 'aR']) { const at = L.g.attributes[nm]; at.clearUpdateRanges(); at.addUpdateRange(0, L.n * at.itemSize); at.needsUpdate = true; }
    }
  },
  clear() { while (this.live.length) this.free.push(this.live.pop()); },
  dust(x, y, z, n = 6, c = '#e8dcc8', sp = 2) { for (let i = 0; i < n; i++) { const a = rnd(6.28); this.spawn({ x: x + Math.cos(a) * 0.3, y: y + 0.1, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp * rnd(0.4, 1), vy: rnd(0.3, 1.2), vz: Math.sin(a) * sp * rnd(0.4, 1), s: rnd(0.25, 0.45), s1: rnd(0.7, 1.1), life: rnd(0.35, 0.7), c, op: 0.7 }); } },
  stars(x, y, z, n = 10, c = '#ffe14a') { for (let i = 0; i < n; i++) { const a = rnd(6.28), u = rnd(-0.3, 1); this.spawn({ x, y, z, vx: Math.cos(a) * 6, vy: 3 + u * 5, vz: Math.sin(a) * 6, tex: 'star', s: 0.45, s1: 0.2, life: 0.8, c, g: 12, rot: 6, op: 1, keep: i < 4 }); } },
  burst(x, y, z, n, c, sp = 6, s = 0.6, life = 0.6, tex = 'soft', add = true) { for (let i = 0; i < n; i++) { const a = rnd(6.28), b = rnd(-1, 1); this.spawn({ x, y, z, vx: Math.cos(a) * sp * rnd(0.3, 1), vy: b * sp * 0.7 + 1, vz: Math.sin(a) * sp * rnd(0.3, 1), s, s1: s * 2.2, life: life * rnd(0.6, 1.2), c, add, tex, keep: i < 3 }); } },
};
// expanding ring
const rings = []; const G_RING = new THREE.RingGeometry(0.85, 1, 40);
function ring(x, y, z, c = '#fff', r1 = 3, life = 0.45) {
  const m = new THREE.Mesh(G_RING, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.08, z); worldRoot.add(m); rings.push({ m, t: 0, life, r1 });
}
function updRings(dt) { for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt; const k = r.t / r.life; if (k >= 1) { worldRoot.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); continue; } r.m.scale.setScalar(0.3 + r.r1 * k); r.m.material.opacity = 0.9 * (1 - k); } }
// floating text
const ptxt = $('ptxt'); const pops = [];
function popText(x, y, z, text, color = '#fff', size = 26, life = 1.1) {
  const el = document.createElement('div'); el.className = 'ptxt'; el.textContent = text; el.style.color = color; el.style.fontSize = size + 'px'; ptxt.appendChild(el);
  pops.push({ el, x, y, z, t: 0, life });
}
const _v = new THREE.Vector3();
function updPops(dt) {
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i]; p.t += dt; if (p.t > p.life) { p.el.remove(); pops.splice(i, 1); continue; }
    _v.set(p.x, p.y + p.t * 1.2, p.z); worldRoot.localToWorld(_v); _v.project(camera);
    const k = p.t / p.life; p.el.style.left = ((_v.x + 1) / 2 * innerWidth) + 'px'; p.el.style.top = ((1 - _v.y) / 2 * innerHeight) + 'px';
    p.el.style.opacity = k > 0.7 ? (1 - k) / 0.3 : 1; p.el.style.transform = `translate(-50%,-50%) scale(${k < 0.15 ? 0.5 + k / 0.3 : 1})`;
  }
}

// ====================================================================== noodle visuals (instanced)
// Every noodle is a tree of invisible Object3D "bones". Once per frame their world matrices are copied
// into one InstancedMesh per body part, so 6 noodles cost ~15 draw calls instead of ~150.
const capGeo = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);
const G_BODY = capGeo(0.34, 0.4), G_LEG = capGeo(0.13, 0.26), G_ARM = capGeo(0.1, 0.2), G_HEAD = new THREE.SphereGeometry(0.35, 16, 12);
const G_EYE = new THREE.SphereGeometry(0.1, 10, 8), G_PUP = new THREE.SphereGeometry(0.055, 8, 6), G_HAND = new THREE.SphereGeometry(0.12, 10, 8), G_NECK = new THREE.CylinderGeometry(0.11, 0.13, 0.3, 10);
const G_BELLY = new THREE.SphereGeometry(0.22, 12, 10), G_FOOT = new THREE.SphereGeometry(0.15, 10, 8), G_MOUTH = new THREE.TorusGeometry(0.08, 0.025, 6, 12, Math.PI), G_BROW = new THREE.BoxGeometry(0.16, 0.035, 0.03);
const M_BLACK = new THREE.MeshBasicMaterial({ color: '#111' });
const UP = new THREE.Vector3(0, 1, 0);
const HAT_COLS = ['#1b1530', '#ffffff', '#ffd23f', '#ff4fa3', '#2ee59d', '#29b6ff'];
function hatGeo(i) {
  const o = new THREE.Group(); const hc = new THREE.Color(HAT_COLS[i]); const black = new THREE.Color('#111');
  const add = (geo, x, y, z, col = hc, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.userData.col = col; o.add(m); return m; };
  switch (i) {
    case 0: add(new THREE.SphereGeometry(0.36, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.06, 0); add(new THREE.SphereGeometry(0.09, 8, 6), 0, 0.46, 0); break;
    case 1: add(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 14), 0, 0.42, 0); add(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 16), 0, 0.29, 0); break;
    case 2: add(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6), 0, 0.48, 0, black); add(new THREE.SphereGeometry(0.09, 8, 6), 0, 0.7, 0); break;
    case 3: { const g = new THREE.Group(); o.add(g); g.rotation.z = 0.3; const a = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 8)); a.rotation.z = Math.PI / 2; a.position.set(0.13, 0.33, 0); const b = new THREE.Mesh(a.geometry); b.rotation.z = -Math.PI / 2; b.position.set(-0.13, 0.33, 0); const k = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6)); k.position.y = 0.33; for (const m of [a, b, k]) { m.userData.col = hc; g.add(m); } break; }
    case 4: add(new THREE.ConeGeometry(0.24, 0.5, 12), 0, 0.52, 0, hc, 0, -0.15); break;
    default: add(new THREE.SphereGeometry(0.33, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.08, 0); add(new THREE.BoxGeometry(0.4, 0.03, 0.3), 0, 0.1, 0.32); break;
  }
  o.updateMatrixWorld(true); const geos = [];
  o.traverse(m => { if (!m.isMesh) return; const g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld); g.userData.col = [m.userData.col.r, m.userData.col.g, m.userData.col.b]; geos.push(g); });
  return mergeGeos(geos, 'color');
}
function instMat(o = {}) {
  const m = new THREE.MeshLambertMaterial(Object.assign({ color: '#fff' }, o));
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 iEm; varying vec3 vEm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEm = iEm;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEm;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEm;');
  };
  m.customProgramCacheKey = () => 'nt-inst' + (o.vertexColors ? 'v' : '');
  return m;
}
const Noodles = {
  types: {}, list: new Set(), shadows: true, blob: null,
  type(name, geo, cast, mat) {
    const cap = 48, m = new THREE.InstancedMesh(geo, mat || instMat(), cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, new THREE.Color()); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    const em = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iEm', em);
    m.count = 0; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; m.userData.cast = cast; scene.add(m);
    return this.types[name] = { m, em, n: 0, cap };
  },
  init() {
    const T = (n, g, cast) => this.type(n, g, cast);
    T('body', G_BODY, true); T('belly', G_BELLY, false); T('neck', G_NECK, false); T('head', G_HEAD, true); T('eye', G_EYE, false); T('pupil', G_PUP, false);
    T('mouth', G_MOUTH, false); T('brow', G_BROW, false); T('leg', G_LEG, true); T('foot', G_FOOT, false); T('arm', G_ARM, true); T('hand', G_HAND, false);
    for (let i = 0; i < 6; i++) this.type('hat' + i, hatGeo(i), false, instMat({ vertexColors: true }));
    const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
    this.blob = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 48);
    this.blob.count = 0; this.blob.frustumCulled = false; this.blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.blob.renderOrder = 1; scene.add(this.blob);
  },
  setShadows(on) { this.shadows = on; for (const k in this.types) { const t = this.types[k]; t.m.castShadow = on && t.m.userData.cast; } },
  flush() {
    for (const k in this.types) this.types[k].n = 0;
    let nb = 0; const bm = this.blob;
    for (const v of this.list) {
      if (!v.root.visible) continue;
      for (const p of v.parts) {
        const t = p.t; if (t.n >= t.cap || !p.o.visible) continue; const i = t.n++;
        t.m.setMatrixAt(i, p.o.matrixWorld); t.m.setColorAt(i, p.c); const e = p.e; t.em.setXYZ(i, e.r, e.g, e.b);
      }
      if (!this.shadows && nb < 48) {
        const h = Math.max(0, v.ch.ry - v.ch.rgy), s = 1.25 / (1 + h * 0.35);
        _m4.makeScale(s, 1, s); _m4.setPosition(v.ch.rx, v.ch.rgy + 0.04, v.ch.rz); _m4.premultiply(worldRoot.matrixWorld); bm.setMatrixAt(nb++, _m4);
      }
    }
    for (const k in this.types) { const t = this.types[k]; t.m.count = t.n; t.m.visible = t.n > 0; if (t.n) { t.m.instanceMatrix.needsUpdate = true; t.m.instanceColor.needsUpdate = true; t.em.needsUpdate = true; } }
    bm.count = nb; bm.visible = nb > 0; if (nb) bm.instanceMatrix.needsUpdate = true;
  },
};
const _m4 = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _sh = new THREE.Vector3(), _T = new THREE.Vector3();
const C_WHITE = new THREE.Color('#ffffff'), C_CREAM = new THREE.Color('#fff7e8'), C_BLACK = new THREE.Color('#111111'), EM_EYE = new THREE.Color('#555555'), EM_NONE = new THREE.Color(0, 0, 0);
function makeLabel(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.font = '900 34px Trebuchet MS, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = '#1b1530'; g.strokeText(text, 128, 34); g.fillStyle = color; g.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, fog: false })); s.scale.set(2.2, 0.55, 1); s.renderOrder = 10; return s;
}
class NoodleVis {
  constructor(color, hat, label) {
    this.color = new THREE.Color(color); this.dark = this.color.clone().multiplyScalar(0.6); this.em = this.color.clone().multiplyScalar(0.12);
    this.parts = [];
    const P = (type, parent, c = this.color, e = EM_NONE) => { const o = new THREE.Object3D(); parent.add(o); this.parts.push({ t: Noodles.types[type], o, c, e }); return o; };
    this.root = new THREE.Group(); this.yaw = new THREE.Group(); this.root.add(this.yaw);
    this.hip = new THREE.Group(); this.hip.position.y = 0.56; this.yaw.add(this.hip);
    this.body = P('body', this.hip, this.color, this.em); this.body.position.y = 0.36;
    const belly = P('belly', this.hip, C_CREAM); belly.scale.set(1, 1.2, 0.5); belly.position.set(0, 0.3, 0.2);
    this.neck = P('neck', this.hip, this.dark); this.neck.position.y = 0.92;
    this.headG = new THREE.Group(); this.headG.position.y = 1.12; this.hip.add(this.headG);
    P('head', this.headG, this.color, this.em);
    this.eyes = [];
    for (const sx of [-1, 1]) {
      const e = P('eye', this.headG, C_WHITE, EM_EYE); e.position.set(sx * 0.13, 0.06, 0.29);
      const p = P('pupil', e, C_BLACK); p.position.set(0, 0, 0.075); this.eyes.push({ e, p });
    }
    this.mouth = P('mouth', this.headG, C_BLACK); this.mouth.position.set(0, -0.12, 0.32); this.mouth.rotation.z = Math.PI;
    this.brows = [];
    for (const sx of [-1, 1]) { const b = P('brow', this.headG, C_BLACK); b.position.set(sx * 0.13, 0.2, 0.31); this.brows.push(b); }
    P('hat' + (hat % 6), this.headG, C_WHITE);
    this.legs = [];
    for (const sx of [-1, 1]) { const piv = new THREE.Group(); piv.position.set(sx * 0.17, 0.04, 0); const l = P('leg', piv, this.dark); l.position.y = -0.26; const foot = P('foot', piv, this.dark); foot.scale.set(1, 0.6, 1.4); foot.position.set(0, -0.48, 0.06); this.hip.add(piv); this.legs.push(piv); }
    // arms live in world space, verlet
    this.arms = []; this.armG = new THREE.Group(); worldRoot.add(this.armG);
    for (const sx of [-1, 1]) {
      const up = P('arm', this.armG, this.color, this.em), lo = P('arm', this.armG, this.color, this.em), hand = P('hand', this.armG, C_WHITE, EM_EYE);
      this.arms.push({ sx, up, lo, hand, e: new THREE.Vector3(), h: new THREE.Vector3(), pe: new THREE.Vector3(), ph: new THREE.Vector3(), init: false });
    }
    // markers (rare, so plain meshes)
    this.itRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 32), new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.itRing.rotation.x = -Math.PI / 2; this.itRing.position.y = 0.06; this.root.add(this.itRing);
    this.arrow = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 4), new THREE.MeshBasicMaterial({ color: '#ff3b30', fog: false })); cone.rotation.x = Math.PI; this.arrow.add(cone);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.soft, color: '#ff6a3d', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); glow.scale.setScalar(1.6); this.arrow.add(glow); this.arrowGlow = glow; this.arrowCone = cone;
    this.root.add(this.arrow);
    this.bomb = new THREE.Group();
    const bb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 10), new THREE.MeshLambertMaterial({ color: '#222', emissive: '#000' })); this.bombMat = bb.material; this.bomb.add(bb);
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.25, 6), new THREE.MeshBasicMaterial({ color: '#c9a227' })); fuse.position.y = 0.42; this.bomb.add(fuse);
    const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.star, color: '#ffd23f', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); spark.position.y = 0.6; spark.scale.setScalar(0.5); this.bomb.add(spark); this.spark = spark;
    this.root.add(this.bomb);
    this.ice = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.3, 1.25), new THREE.MeshLambertMaterial({ color: '#bfeaff', emissive: '#3aa8ff', emissiveIntensity: 0.4, transparent: true, opacity: 0.55, depthWrite: false }));
    this.ice.position.y = 1.1; this.root.add(this.ice);
    this.label = makeLabel(label, color); this.label.position.y = 2.75; this.root.add(this.label);
    worldRoot.add(this.root);
    // springs
    this.pitch = 0; this.pv = 0; this.roll = 0; this.rv = 0; this.hy = 0.56; this.hyv = 0; this.hx = 0; this.hz = 0; this.hvx = 0; this.hvz = 0;
    this.phase = rnd(6); this.blink = rnd(3); this.sq = 1; this.sqv = 0; this.lastV = new THREE.Vector3(); this.rollDir = 1;
    Noodles.list.add(this);
  }
  dispose() {
    worldRoot.remove(this.root); worldRoot.remove(this.armG); Noodles.list.delete(this);
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map && o.material.map !== TEX.soft && o.material.map !== TEX.star) o.material.map.dispose(); o.material.dispose(); } });
  }
  setVisible(v) { this.root.visible = v; this.armG.visible = v; }
  // ch: char (for pos/vel/state), role: {it, bomb, freezer, frozen, out}, dt, t
  update(ch, role, dt, t) {
    this.ch = ch;
    const r = this.root;
    r.position.set(ch.rx, ch.ry, ch.rz);
    this.yaw.rotation.y = ch.rface;
    const frozen = role.frozen;
    const sp = Math.hypot(ch.rvx, ch.rvz);
    // forward/side velocity in local frame
    const fx = Math.sin(ch.rface), fz = Math.cos(ch.rface);
    const ax = (ch.rvx - this.lastV.x) / Math.max(dt, 1e-3), az = (ch.rvz - this.lastV.z) / Math.max(dt, 1e-3); this.lastV.set(ch.rvx, 0, ch.rvz);
    const aF = clamp(ax * fx + az * fz, -80, 80), aS = clamp(ax * fz - az * fx, -80, 80);
    let tp = clamp(sp / SPEED * 0.22 + aF * 0.012, -0.35, 0.5), tr = clamp(-aS * 0.01, -0.3, 0.3), thy = 0.56;
    const st = ch.st;
    if (st === 1) { tp = 1.35; thy = 0.5; }
    else if (st === 2) { tp = ch.flopBack ? -1.5 : 1.55; thy = 0.34; tr = 0; }
    else if (st === 3) { tp = ch.flopBack ? -1.2 : 1.2; tr = 0.6 * this.rollDir; thy = 0.5; }
    if (!ch.rground && st === 0) { tp -= 0.15; thy = 0.58; }
    if (!frozen) {
      // springs sub-stepped at <= 1/60 s so they behave the same at 30 and 144 fps
      const k = st >= 2 ? 60 : 90, c = st >= 2 ? 9 : 11; let left = dt;
      while (left > 1e-6) {
        const h = Math.min(left, 1 / 60); left -= h;
        this.pv += (k * (tp - this.pitch) - c * this.pv) * h; this.pitch += this.pv * h;
        this.rv += (k * (tr - this.roll) - c * this.rv) * h; this.roll += this.rv * h;
        this.hyv += (200 * (thy - this.hy) - 16 * this.hyv) * h; this.hy += this.hyv * h;
        // head lag
        this.hvx += (-90 * this.hx - 7 * this.hvx - aS * 0.02) * h; this.hx += this.hvx * h;
        this.hvz += (-90 * this.hz - 7 * this.hvz - aF * 0.02) * h; this.hz += this.hvz * h;
        this.sqv += (300 * (1 - this.sq) - 14 * this.sqv) * h; this.sq += this.sqv * h;
      }
      this.sq = clamp(this.sq, 0.55, 1.5);
      this.phase += dt * (ch.rground && st === 0 ? sp * 2.3 : 2);
    }
    this.hip.position.y = this.hy + (st === 0 && ch.rground ? Math.abs(Math.sin(this.phase)) * 0.07 * Math.min(1, sp / 3) : 0);
    this.hip.rotation.set(this.pitch, 0, this.roll);
    this.hip.scale.set(1 / Math.sqrt(this.sq), this.sq, 1 / Math.sqrt(this.sq));
    this.headG.rotation.set(clamp(this.hz * 2, -0.6, 0.6), 0, clamp(-this.hx * 2, -0.6, 0.6));
    this.headG.position.set(this.hx * 0.4, 1.12 + Math.max(0, -this.hz) * 0.1, this.hz * 0.4);
    const swing = st === 0 && ch.rground ? Math.sin(this.phase) * 0.9 * Math.min(1, sp / 3.5) : (st === 0 ? 0.5 : 0.2 * Math.sin(t * 9));
    this.legs[0].rotation.x = swing; this.legs[1].rotation.x = -swing;
    // face
    this.blink -= dt; const bl = this.blink < 0.12 ? 0.15 : 1; if (this.blink < 0) this.blink = rnd(2, 5);
    const scared = role.scared && !role.it;
    for (const e of this.eyes) { e.e.scale.y = st >= 2 ? 0.2 : bl; e.p.position.x = clamp(-this.hx * 0.3, -0.03, 0.03); e.p.scale.setScalar(scared ? 0.7 : 1); }
    this.brows[0].rotation.z = role.it ? -0.45 : scared ? 0.35 : 0; this.brows[1].rotation.z = role.it ? 0.45 : scared ? -0.35 : 0;
    this.mouth.scale.set(scared || st >= 1 ? 0.8 : 1, scared || st >= 1 ? 1.6 : 1, 1); this.mouth.rotation.z = role.it ? 0 : Math.PI;
    this.em.copy(this.color).multiplyScalar(role.it ? 0.25 + 0.2 * Math.sin(t * 10) : 0.12);
    // markers
    const pulse = 0.5 + 0.5 * Math.sin(t * 8);
    this.itRing.visible = !!(role.it || role.bomb);
    if (this.itRing.visible) { this.itRing.material.color.set(role.freezer ? '#5fd4ff' : role.bomb ? '#ffb000' : '#ff3b30'); this.itRing.scale.setScalar(1 + pulse * 0.25); this.itRing.material.opacity = 0.6 + pulse * 0.4; this.itRing.position.y = 0.06 - ch.ry + ch.rgy; }
    this.arrow.visible = !!role.it && !role.bomb;
    if (this.arrow.visible) { this.arrow.position.y = 3.25 + Math.sin(t * 5) * 0.15; this.arrowCone.rotation.y = t * 3; this.arrowCone.material.color.set(role.freezer ? '#5fd4ff' : '#ff3b30'); this.arrowGlow.material.color.set(role.freezer ? '#5fd4ff' : '#ff6a3d'); }
    this.bomb.visible = !!role.bomb;
    if (role.bomb) {
      const f = role.fuseK ?? 0.5; const rate = 4 + 26 * f; const flash = Math.sin(t * rate) > 0.2;
      this.bombMat.emissive.set(flash && f > 0.35 ? '#ff2a00' : '#000'); this.bomb.position.set(0, 2.55 + Math.sin(t * 6) * 0.08, 0); this.bomb.scale.setScalar(1 + (flash ? 0.08 * f : 0));
      this.spark.scale.setScalar(0.4 + Math.random() * 0.4); this.spark.material.rotation = t * 10;
    }
    this.ice.visible = !!frozen;
    this.label.visible = role.label !== false;
    this.label.position.y = role.bomb ? 3.25 : role.it ? 3.85 : 2.75;
    // arms (world space verlet)
    this.root.updateMatrixWorld(true);
    const inv = _inv; // worldRoot inverse, refreshed once per frame
    for (const a of this.arms) {
      const sh = _sh.set(a.sx * 0.4, 0.68, 0).applyMatrix4(this.hip.matrixWorld).applyMatrix4(inv);
      // pose target relative to body
      let lx = a.sx * 0.32, ly = -0.55, lz = 0.05;
      if (st === 0) { if (role.it && !role.bomb) { lx = a.sx * 0.18; ly = 0.05; lz = 0.62; } else if (role.bomb) { lx = a.sx * 0.12; ly = 0.6; lz = 0.1; } else if (sp > 1) { const s = Math.sin(this.phase) * a.sx; lz = s * 0.45; ly = -0.4; lx = a.sx * 0.3; } if (scared && sp > 1) { ly = 0.35; lx = a.sx * 0.45; } }
      else if (st === 1) { lx = a.sx * 0.15; ly = 0.1; lz = 0.75; }
      else { ly = 0.0; lx = a.sx * 0.6; lz = 0.2; }
      const T = _T.set(a.sx * 0.4 + lx, 0.68 + ly, lz).applyMatrix4(this.hip.matrixWorld).applyMatrix4(inv);
      if (!a.init || frozen) {
        if (!a.init) { a.h.copy(T); a.ph.copy(T); a.e.copy(sh).lerp(T, 0.5); a.pe.copy(a.e); a.init = true; }
      } else {
        const d = Math.min(dt, 1 / 30);
        verlet(a.e, a.pe, d, st); verlet(a.h, a.ph, d, st);
        const stiff = st === 0 ? 14 : st === 1 ? 18 : 3;
        a.h.lerp(T, clamp(stiff * d, 0, 1));
        // constraints
        for (let it = 0; it < 3; it++) { cons(sh, a.e, 0.3, 1); cons(a.e, a.h, 0.3, 0.5); }
        if (a.h.y < ch.rgy + 0.1) a.h.y = ch.rgy + 0.1; if (a.e.y < ch.rgy + 0.1) a.e.y = ch.rgy + 0.1;
      }
      seg(a.up, sh, a.e); seg(a.lo, a.e, a.h); a.hand.position.copy(a.h);
    }
  }
}
function verlet(p, pp, d, st) { const vx = (p.x - pp.x) * 0.86, vy = (p.y - pp.y) * 0.86, vz = (p.z - pp.z) * 0.86; pp.copy(p); p.x += vx; p.y += vy - 9 * d * d * (st >= 2 ? 1.5 : 0.6); p.z += vz; }
const _d = new THREE.Vector3();
function cons(a, b, len, wb) { _d.subVectors(b, a); const L = _d.length() || 1e-6; const k = (L - len) / L; if (wb >= 1) b.addScaledVector(_d, -k); else { a.addScaledVector(_d, k * (1 - wb)); b.addScaledVector(_d, -k * wb); } }
function seg(m, a, b) { m.position.addVectors(a, b).multiplyScalar(0.5); _d.subVectors(b, a); const L = _d.length(); if (L > 1e-5) m.quaternion.setFromUnitVectors(UP, _d.divideScalar(L)); m.scale.set(1, Math.max(0.6, L / 0.4), 1); }
Noodles.init(); applyQuality();

// ====================================================================== characters
class Char {
  constructor(o) {
    Object.assign(this, { id: o.id, name: o.name, ci: o.ci, bot: !!o.bot, ctrl: o.ctrl ?? -1, owned: !!o.owned, human: !o.bot });
    this.color = COLORS[o.ci % COLORS.length];
    this.vis = new NoodleVis(this.color, o.ci, o.label || o.name);
    this.x = 0; this.y = 0; this.z = 0; this.vx = this.vy = this.vz = 0; this.face = 0; this.onGround = true; this.gPrim = null;
    this.st = 0; this.stT = 0; this.diveCd = 0; this.knockCd = 0; this.portalCd = 0; this.airDive = false; this.flopBack = false;
    // render state (interpolated for remotes)
    this.rx = 0; this.ry = 0; this.rz = 0; this.rvx = 0; this.rvz = 0; this.rface = 0; this.rground = true; this.rgy = 0;
    this.snaps = []; this.stepT = 0; this.wasGround = true;
    this.brain = o.bot ? new Brain(this, o.brain || 'normal') : null;
  }
  place(x, y, z, face = 0) { this.px0 = null; this.x = this.rx = x; this.y = this.ry = y; this.z = this.rz = z; this.vx = this.vy = this.vz = 0; this.face = this.rface = face; this.st = 0; this.stT = 0; this.onGround = true; this.gPrim = null; this.rgy = y; for (const a of this.vis.arms) a.init = false; }
  pack() { return [+this.x.toFixed(2), +this.y.toFixed(2), +this.z.toFixed(2), +this.vx.toFixed(2), +this.vy.toFixed(2), +this.vz.toFixed(2), +this.face.toFixed(2), this.st, this.onGround ? 1 : 0, this.flopBack ? 1 : 0]; }
}

// ====================================================================== state
let MODE = 'demo';           // demo | local | solo | online
let map = null, world = null, vis = null, mapT = 0, starPts = null;
let charsVer = 0;
class CharMap extends Map { set(k, v) { charsVer++; return super.set(k, v); } delete(k) { charsVer++; return super.delete(k); } clear() { charsVer++; return super.clear(); } }
let chars = new CharMap(); let G = null; let paused = false;
let timeScale = 1, slowT = 0, shake = 0;
let cfg = { variant: localStorage.getItem('nt_variant') || 'classic', map: localStorage.getItem('nt_map') || 'random', bots: 0, brain: localStorage.getItem('nt_brain') || 'normal' };
let ON = null; // online context
const camState = { x: 0, y: 20, z: 20, tx: 0, ty: 0, tz: 0, init: false, dist: 20 };

// ====================================================================== map loading
function disposeGroup(g) { g.traverse(o => { if (o.geometry && !o.geometry._keep) o.geometry.dispose(); }); }
function loadMap(id) {
  map = MAP_BY_ID[id] || MAPS[0];
  acc = 0; brainAcc = 0; timeScale = 1; slowT = 0; FX.clear();
  if (vis) { worldRoot.remove(vis.group); disposeGroup(vis.group); if (vis.extra.sea) { scene.remove(vis.extra.sea.mesh); } }
  if (starPts) { scene.remove(starPts); starPts.geometry.dispose(); starPts.material.dispose(); starPts = null; }
  world = new World(map); world.buildNav();
  vis = buildVisuals(world, { occlude: true, outer: scene });
  worldRoot.add(vis.group);
  if (vis.extra.sea && !vis.extra.sea.mesh.parent) scene.add(vis.extra.sea.mesh);
  if (scene.background && scene.background.isTexture) scene.background.dispose();
  scene.background = skyTexture(map);
  scene.fog = new THREE.Fog(map.fog[0], map.fog[1], map.fog[2]);
  const L = map.light; hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2]; sun.color.set(L.sunC); sun.intensity = L.sunI;
  const [x0, z0, x1, z1] = map.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ext = Math.max(x1 - x0, z1 - z0) / 2 + 6;
  sun.position.set(cx + L.sun[0], L.sun[1], cz + L.sun[2]); sun.target.position.set(cx, 0, cz);
  const sc = sun.shadow.camera; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 120; sc.updateProjectionMatrix();
  sun.userData.base = L.sunI; hemi.userData.base = L.hemi[2];
  if (map.stars) {
    const P = []; for (let i = 0; i < 700; i++) { const a = rnd(6.28), b = rnd(0.05, 1.4), r = 180; P.push(Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    starPts = new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff', size: 2, sizeAttenuation: false, fog: false })); scene.add(starPts);
  }
  worldRoot.rotation.set(0, 0, 0); mapT = 0; world.update(0, 0); world.update(0, 0);
  camState.init = false;
}
function spawnPoint(i) {
  const s = map.spawns[i % map.spawns.length]; const [gy] = world.groundAt(s[0], s[1], 50, 0.2);
  return [s[0], Math.max(gy, -5), s[1]];
}

// ====================================================================== input
const keys = new Set(); const pressed = new Set();
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyL', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Enter', 'Numpad0']);
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  const ovOpen = ['ovSet', 'ovHelp', 'ovPause', 'ovResult'].some(id => !$(id).classList.contains('hide'));
  // with a menu open, Enter/Space/arrows/Tab drive the focused button instead of the noodle
  if (GAME_KEYS.has(e.code) && inGame() && !(ovOpen && (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter'))) e.preventDefault();
  if (!keys.has(e.code) && !(ovOpen && e.code === 'Enter')) pressed.add(e.code);
  keys.add(e.code); unlock();
  if (e.code === 'Escape' && !$('ovSet').classList.contains('hide')) { closeSettings(); return; }
  if (e.code === 'Escape' && !$('ovHelp').classList.contains('hide')) { $('ovHelp').classList.add('hide'); return; }
  if (e.code === 'KeyO' && !e.repeat) { if ($('ovSet').classList.contains('hide')) showSettings(); else closeSettings(); return; }
  if ((e.code === 'Escape' || e.code === 'KeyP') && inGame()) { if (MODE === 'local' || MODE === 'solo') togglePause(); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const KEYMAP = {
  1: { u: ['KeyW'], d: ['KeyS'], l: ['KeyA'], r: ['KeyD'], a: ['KeyF', 'Space', 'ShiftLeft'] },
  2: { u: ['ArrowUp'], d: ['ArrowDown'], l: ['ArrowLeft'], r: ['ArrowRight'], a: ['KeyL', 'ShiftRight', 'Enter', 'Numpad0'] },
  0: { u: ['KeyW', 'ArrowUp'], d: ['KeyS', 'ArrowDown'], l: ['KeyA', 'ArrowLeft'], r: ['KeyD', 'ArrowRight'], a: ['KeyF', 'KeyL', 'Space', 'ShiftLeft', 'ShiftRight', 'Enter'] },
};
const touch = { mx: 0, mz: 0, act: false, actEdge: false, id: null, ox: 0, oy: 0 };
function readInput(ctrl) {
  const K = KEYMAP[ctrl] || KEYMAP[0]; const any = a => a.some(k => keys.has(k));
  let mx = (any(K.r) ? 1 : 0) - (any(K.l) ? 1 : 0), mz = (any(K.d) ? 1 : 0) - (any(K.u) ? 1 : 0);
  let act = K.a.some(k => pressed.has(k));
  if (ctrl === 0) { if (touch.mx || touch.mz) { mx = touch.mx; mz = touch.mz; } if (touch.actEdge) act = true; }
  const L = Math.hypot(mx, mz); if (L > 1) { mx /= L; mz /= L; }
  return { mx, mz, act };
}
// touch joystick
(() => {
  const zone = $('stickZone'), stick = $('stick'), knob = $('knob'), act = $('act');
  zone.addEventListener('pointerdown', e => { touch.id = e.pointerId; touch.ox = e.clientX; touch.oy = e.clientY; stick.style.display = 'block'; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; knob.style.transform = ''; zone.setPointerCapture(e.pointerId); unlock(); });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== touch.id) return; let dx = e.clientX - touch.ox, dy = e.clientY - touch.oy; const L = Math.hypot(dx, dy), M = 55;
    if (L > M) { dx *= M / L; dy *= M / L; } knob.style.transform = `translate(${dx}px,${dy}px)`;
    const k = Math.min(1, L / M); touch.mx = L > 6 ? dx / Math.max(L, 1) * k : 0; touch.mz = L > 6 ? dy / Math.max(L, 1) * k : 0;
  });
  const end = e => { if (e.pointerId !== touch.id) return; touch.id = null; touch.mx = touch.mz = 0; stick.style.display = 'none'; };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  act.addEventListener('pointerdown', e => { e.preventDefault(); touch.actEdge = true; act.classList.add('dn'); unlock(); });
  act.addEventListener('pointerup', () => act.classList.remove('dn')); act.addEventListener('pointerleave', () => act.classList.remove('dn'));
})();
const inGame = () => !demoLike() && !!G;
function touchUI() { $('touch').classList.toggle('hide', !(isTouch && inGame() && (MODE === 'solo' || (MODE === 'online' && chars.has(PID))))); }
addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !isTouch) { isTouch = true; touchUI(); } }, true);
addEventListener('keydown', e => { if (isTouch && GAME_KEYS.has(e.code) && e.code !== 'Enter' && !(e.target && e.target.tagName === 'INPUT')) { isTouch = false; touchUI(); } }, true);

// ====================================================================== game rules (authority)
const demoLike = () => MODE === 'demo' || (MODE === 'online' && !(ON && ON.playing));
const isAuth = () => MODE === 'local' || MODE === 'solo' || demoLike() || (MODE === 'online' && ON && ON.isHost);
const alive = id => G && !G.out[id];
function roleOf(id) {
  if (!G) return {};
  const it = G.its.includes(id);
  if (G.v === 'potato') return { bomb: it, it, out: !!G.out[id], fuseK: G.fuse0 ? 1 - G.fuse / G.fuse0 : 0 };
  if (G.v === 'freeze') return { it, freezer: it, frozen: !!G.frozen[id] };
  return { it };
}
function newMatch(o) {
  // o: {variant, map, roster:[{id,name,ci,bot}]}
  G = { v: o.variant, map: o.map, round: 0, maxR: 5, need: 3, phase: 'count', pt: 3.5, clock: 0, timeLeft: 60, its: [], fuse: 0, fuse0: 1, frozen: {}, out: {}, imm: {}, ntb: null, itTime: {}, wins: {}, total: {}, rid: 0, spawns: {}, res: null, champ: null, roster: o.roster.map(r => r.id), startIt: {}, grace: 0, pts: {} };
  for (const r of o.roster) { G.wins[r.id] = 0; G.total[r.id] = 0; G.startIt[r.id] = 0; }
  startRound();
}
function startRound() {
  G.round++; G.rid++; G.phase = 'count'; G.pt = 3.4; G.frozen = {}; G.frzAt = {}; G.out = {}; G.imm = {}; G.ntb = null; G.res = null; G.itTime = {};
  const ids = G.roster.filter(id => !(ON && ON.gone && ON.gone[id]));
  for (const id of G.roster) G.itTime[id] = 0;
  // choose who starts as it: fewest starts, random tie
  const least = Math.min(...ids.map(id => G.startIt[id] || 0));
  const pool = ids.filter(id => (G.startIt[id] || 0) === least);
  const first = pick(pool); G.startIt[first] = (G.startIt[first] || 0) + 1;
  G.its = [first];
  if (G.v === 'freeze' && ids.length >= 6) { const rest = ids.filter(i => i !== first); G.its.push(pick(rest)); }
  G.timeLeft = G.v === 'freeze' ? (map.size === 'L' ? 50 : map.size === 'S' ? 35 : 40) : G.v === 'potato' ? 0 : (map.size === 'L' ? 70 : map.size === 'S' ? 50 : 60);
  G.fuse0 = G.fuse = G.v === 'potato' ? rnd(15, 21) + (map.size === 'L' ? 4 : 0) : 0;
  // spawns: its get spawn 0, others shuffled 1..5
  // fair spawns: runners get the spawns farthest from It (shuffled among the far ones)
  const s0 = map.spawns[0], nRun = Math.max(1, ids.length - 1);
  const far = [1, 2, 3, 4, 5].filter(i => i < map.spawns.length).sort((a, b) => Math.hypot(map.spawns[b][0] - s0[0], map.spawns[b][1] - s0[1]) - Math.hypot(map.spawns[a][0] - s0[0], map.spawns[a][1] - s0[1]));
  const farPool = far.slice(0, Math.min(far.length, nRun + 1)).sort(() => Math.random() - 0.5);
  const order = farPool.slice(0, nRun).concat(far.filter(i => !farPool.slice(0, nRun).includes(i)));
  G.spawns = {}; let k = 0;
  for (const id of G.roster) G.spawns[id] = id === G.its[0] ? 0 : order[k++ % order.length];
  emit({ k: 'round', rid: G.rid });
}
function canTag(a, b) {
  if (!G || G.phase !== 'play' || a === b || G.out[a] || G.out[b]) return false;
  if (G.grace > 0) return false;
  if (G.v === 'freeze') {
    if (G.its.includes(a)) return !G.its.includes(b) && !G.frozen[b] && !((G.imm[b] || 0) > G.clock);
    return false;
  }
  if (!G.its.includes(a) || G.its.includes(b)) return false;
  if (G.ntb && G.ntb.it === a && G.ntb.from === b && G.clock < G.ntb.until) return false;
  return true;
}
function canThaw(a, b) { return G && G.v === 'freeze' && G.phase === 'play' && !G.its.includes(a) && !G.frozen[a] && G.frozen[b] && a !== b && !G.out[a]; }
function doTag(a, b, dive) {
  if (G.v === 'freeze') { G.frozen[b] = true; G.frzAt[b] = G.clock; (G.pts = G.pts || {})[a] = (G.pts[a] || 0) + 1; emit({ k: 'freeze', a, b }); checkFreezeWin(); return; }
  G.its = G.its.map(x => x === a ? b : x); G.ntb = { it: b, from: a, until: G.clock + NO_TAG_BACK };
  emit({ k: 'tag', a, b, d: dive ? 1 : 0 });
}
function doThaw(a, b) { if (a !== b) (G.pts = G.pts || {})[a] = (G.pts[a] || 0) + 1; delete G.frozen[b]; G.imm[b] = G.clock + 2.5; emit({ k: 'thaw', a, b }); }
function checkFreezeWin() {
  const runners = G.roster.filter(id => !G.its.includes(id) && !G.out[id]);
  if (runners.length && runners.every(id => G.frozen[id])) endRound(G.its.slice(), 'Everyone is a popsicle!');
}
function endRound(winners, why) {
  G.phase = 'post'; G.pt = 5.0;
  for (const w of winners) G.wins[w] = (G.wins[w] || 0) + 1;
  for (const id of G.roster) G.total[id] = (G.total[id] || 0) + (G.itTime[id] || 0);
  G.res = { winners, why, it: Object.assign({}, G.itTime) };
  emit({ k: 'rend', w: winners });
}
function finishMatch() {
  const ids = G.roster; const best = Math.max(...ids.map(i => G.wins[i] || 0));
  let champ = ids.filter(i => (G.wins[i] || 0) === best);
  // tie-breaks: Classic and Hot Potato favour the least time as It / holding the bomb; Freeze favours the busiest noodle (freezes + thaws)
  if (champ.length > 1 && G.v !== 'freeze') { const lo = Math.min(...champ.map(i => G.total[i])); champ = champ.filter(i => Math.abs(G.total[i] - lo) < 0.05); }
  if (champ.length > 1 && G.v === 'freeze') { const pts = i => (G.pts || {})[i] || 0, hi = Math.max(...champ.map(pts)); champ = champ.filter(i => pts(i) === hi); }
  G.champ = champ; G.phase = 'over'; G.pt = 0; emit({ k: 'over', w: champ });
}
function gameTick(dt) {
  if (!G) return;
  G.clock += dt;
  if (G.phase === 'count') {
    const before = Math.ceil(G.pt); G.pt -= dt; const after = Math.ceil(G.pt);
    if (G.pt <= 0) { G.phase = 'play'; G.grace = 0.4; emit({ k: 'go' }); }
    return;
  }
  if (G.phase === 'post') {
    G.pt -= dt;
    if (G.pt <= 0) { if (Math.max(...G.roster.map(i => G.wins[i] || 0)) >= G.need || G.round >= G.maxR) finishMatch(); else startRound(); }
    return;
  }
  if (G.phase !== 'play') return;
  if (G.grace > 0) G.grace -= dt;
  // ice melts: frozen noodles thaw on their own after a while, so the freezer has to keep hustling
  if (G.v === 'freeze') for (const id in G.frozen) if (G.frozen[id] && G.clock - ((G.frzAt || {})[id] ?? G.clock) > FREEZE_MELT) doThaw(id, id);
  for (const id of G.its) if (!G.out[id]) G.itTime[id] = (G.itTime[id] || 0) + dt;
  if (G.v === 'classic' || G.v === 'freeze') {
    G.timeLeft -= dt;
    if (G.timeLeft <= 0) {
      G.timeLeft = 0;
      if (G.v === 'classic') { const ids = G.roster.filter(i => !G.out[i]); const lo = Math.min(...ids.map(i => G.itTime[i] || 0)); endRound(ids.filter(i => Math.abs((G.itTime[i] || 0) - lo) < 0.05), 'Time! Least time as It wins.'); }
      else { const runners = G.roster.filter(id => !G.its.includes(id) && !G.out[id]); endRound(runners, 'The runners survived the freeze!'); }
    }
  } else if (G.v === 'potato') {
    G.fuse -= dt;
    if (G.fuse <= 0) {
      const holder = G.its[0]; const c = chars.get(holder);
      G.out[holder] = true; emit({ k: 'boom', b: holder, x: c ? c.x : 0, y: c ? c.y : 0, z: c ? c.z : 0 });
      const left = G.roster.filter(i => !G.out[i]);
      if (left.length <= 1) endRound(left, 'Last noodle standing!');
      else {
        // bomb goes to the survivor nearest the blast
        let best = left[0], bd = 1e9; for (const id of left) { const o = chars.get(id); if (!o || !c) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd) { bd = d; best = id; } }
        G.its = [best]; G.ntb = null; G.fuse0 = G.fuse = rnd(12, 18) + (map.size === 'L' ? 3 : 0); G.grace = 1.2; emit({ k: 'bomb', b: best });
      }
    }
  }
}
// contact test between tagger a and others (from a's owner's view)
function touching(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y;
  if (Math.abs(dy) > 1.4) return false;
  if (dx * dx + dz * dz < (2 * R + 0.22) ** 2) return true;
  if (a.st === 1 && a.stT < 0.55) { const hx = a.x + Math.sin(a.face) * 0.85, hz = a.z + Math.cos(a.face) * 0.85; if (Math.hypot(b.x - hx, b.z - hz) < 1.0) return true; }
  return false;
}
function posOf(c) { return c.owned ? c : { x: c.rx, y: c.ry, z: c.rz, st: c.st, stT: c.stT, face: c.rface }; }
let claimCd = 0;
function checkContacts(a, auth) {
  if (!G || G.phase !== 'play' || G.out[a.id]) return;
  const tagger = G.its.includes(a.id) || (G.v === 'freeze');
  if (!tagger) return;
  for (const b of chars.values()) {
    if (b === a || G.out[b.id]) continue;
    const ok = canTag(a.id, b.id), th = canThaw(a.id, b.id);
    if (!ok && !th) continue;
    if (!touching(a, posOf(b))) continue;
    if (auth) { if (ok) doTag(a.id, b.id, a.st === 1); else doThaw(a.id, b.id); return; }
    if (claimCd <= 0) { ON.room.send('c', { k: ok ? 'tag' : 'thaw', a: a.id, b: b.id, d: a.st === 1 ? 1 : 0 }); claimCd = 0.25; }
    return;
  }
}
// ====================================================================== events (all clients)
function emit(ev) {
  applyEvent(ev);
  if (MODE === 'online' && ON && ON.playing && ON.isHost) { ON.room.send('e', { e: ev }); netT = 0; }
}
function localHuman() { for (const c of chars.values()) if (c.owned && c.human) return c; return null; }
const STATS = { tags: 0, freezes: 0, thaws: 0, booms: 0, deaths: 0, knocks: 0, rounds: 0 };
function applyEvent(ev) {
  if (ev.k === 'tag') STATS.tags++; if (ev.k === 'freeze') STATS.freezes++; if (ev.k === 'thaw') STATS.thaws++; if (ev.k === 'boom') STATS.booms++; if (ev.k === 'rend') STATS.rounds++;
  const A = chars.get(ev.a), Bc = chars.get(ev.b);
  switch (ev.k) {
    case 'round': {
      for (const c of chars.values()) {
        c.vis.setVisible(true);
        if (!c.owned || !G) continue;
        const [x, y, z] = spawnPoint(G.spawns[c.id] || 0); const [cx, cz] = [(map.bounds[0] + map.bounds[2]) / 2, (map.bounds[1] + map.bounds[3]) / 2];
        c.place(x, y, z, Math.atan2(cx - x, cz - z)); if (c.brain) c.brain.reset();
      }
      showBig(G && G.round ? 'Round ' + G.round : '', subForRound()); play.round(); hideResult();
      break;
    }
    case 'go': showBig('NOODLE!', '', 0.9); play.count(0); shake = 0.3; break;
    case 'tag': case 'freeze': {
      if (!A || !Bc) break;
      const p = posOf(Bc), pa = posOf(A); const mx = (p.x + pa.x) / 2, my = Math.max(p.y, pa.y) + 1.2, mz = (p.z + pa.z) / 2;
      slow(ev.k === 'tag' ? 0.42 : 0.3, 0.22); shake = Math.max(shake, 0.55);
      FX.stars(mx, my, mz, 12, ev.k === 'freeze' ? '#9fe8ff' : '#ffe14a'); ring(p.x, p.y, p.z, ev.k === 'freeze' ? '#5fd4ff' : '#ff3b30', 4);
      if (ev.k === 'freeze') { play.freeze(); FX.burst(p.x, p.y + 1, p.z, 16, '#bfeaff', 5, 0.35, 0.7, 'flake', false); popText(p.x, p.y + 2.4, p.z, 'FROZEN!', '#9fe8ff'); }
      else { play.tag(); popText(p.x, p.y + 2.4, p.z, ev.d ? 'DIVE TAG!' : 'TAG!', '#ffe14a', ev.d ? 30 : 26); }
      const lh = localHumans(); if (lh.includes(Bc) && ev.k === 'tag') { showBig("YOU'RE IT", lh.length > 1 ? Bc.name : 'Go get them!', 1.0); }
      if (Bc.owned) {
        const dx = Bc.x - A.x, dz = Bc.z - A.z, L = Math.hypot(dx, dz) || 1;
        // never knock a freshly tagged noodle off a cliff or into lava: soften the shove near edges
        let kh = ev.k === 'freeze' ? 2 : 7; if (kh > 2 && !groundSafe(Bc, Math.atan2(dx, dz), [1, 2, 3, 4])) kh = 1.2;
        knock(Bc, dx / L * kh, ev.k === 'freeze' ? 0 : (kh > 2 ? 5 : 3), dz / L * kh, ev.d && ev.k === 'tag' ? 0.8 : 0); if (ev.k === 'freeze') { Bc.vx = Bc.vz = 0; }
      }
      // a diving tagger smacks into the target and loses most of its momentum
      if (A.owned && A.st === 1) { A.vx *= 0.3; A.vz *= 0.3; }
      break;
    }
    case 'thaw': { if (!Bc) break; const p = posOf(Bc); play.thaw(); FX.burst(p.x, p.y + 1, p.z, 18, '#d6f6ff', 5, 0.35, 0.6, 'flake', false); ring(p.x, p.y, p.z, '#2ee59d', 3); popText(p.x, p.y + 2.4, p.z, ev.a === ev.b ? 'MELTED!' : 'THAWED!', '#2ee59d'); break; }
    case 'boom': {
      play.boom(); slow(0.5, 0.25); shake = 0.95;
      FX.burst(ev.x, ev.y + 1, ev.z, 30, '#ff9a1a', 9, 0.9, 0.8); FX.burst(ev.x, ev.y + 1, ev.z, 16, '#555', 4, 1.2, 1.4, 'soft', false); ring(ev.x, ev.y, ev.z, '#ffb000', 8, 0.6);
      if (Bc) { Bc.vis.setVisible(false); popText(ev.x, ev.y + 2.5, ev.z, 'KABOOM!', '#ff9a1a', 34); }
      for (const c of chars.values()) { if (!c.owned || c.id === ev.b) continue; const dx = c.x - ev.x, dz = c.z - ev.z, d = Math.hypot(dx, dz); if (d < 5.5 && d > 0.01) knock(c, dx / d * 11 * (1 - d / 6), 6, dz / d * 11 * (1 - d / 6), 0.9); }
      break;
    }
    case 'bomb': { if (Bc) { const p = posOf(Bc); popText(p.x, p.y + 2.6, p.z, 'NEW BOMB!', '#ffb000'); ring(p.x, p.y, p.z, '#ffb000', 3); } play.warn(); break; }
    case 'rend': { if (demoLike()) break; showResult(); const lh = localHumans(); if (lh.some(c => ev.w.includes(c.id)) || MODE === 'local') play.win(); else play.lose(); break; }
    case 'over': { showFinal(); break; }
  }
}
let lhVer = -1, lhCache = [];
function localHumans() { if (lhVer !== charsVer) { lhVer = charsVer; lhCache = [...chars.values()].filter(c => c.owned && c.human); } return lhCache; }
function subForRound() {
  if (!G) return '';
  const it = G.its.map(i => chars.get(i)).filter(Boolean).map(c => c.name).join(' & ');
  if (G.v === 'potato') return it + ' has the bomb';
  if (G.v === 'freeze') return it + (G.its.length > 1 ? ' are freezing' : ' is freezing');
  return it + ' is It';
}
// is the ground safe (no lava, no kill floor, no big drop) at these distances along ang?
function groundSafe(c, ang, dists) {
  const sx = Math.sin(ang), sz = Math.cos(ang);
  for (const d of dists) {
    const [gy, gp] = world.groundAt(c.x + sx * d, c.z + sz * d, c.y + 0.6);
    if (gp && gp.kill) return false;
    if (world.lavaY != null && gy < world.lavaY + 0.1) return false;
    if (gy < c.y - 3 || gy < world.killY + 0.5) return false;
    if (gp && gp.anim && gp.anim.wave === 'sink' && gp.warn > 0.15) return false;
  }
  return true;
}
function slow(dur, k) { slowT = Math.max(slowT, dur); timeScale = k; }
function knock(c, vx, vy, vz, flop) {
  if (c.knockCd > 0 && flop === 0) return;
  const gk = world ? Math.sqrt(world.g / 24) : 1;
  c.vx = vx * (0.6 + 0.4 * gk); c.vy = Math.max(c.vy, vy * gk); c.vz = vz * (0.6 + 0.4 * gk); c.onGround = false; c.gPrim = null;
  if (flop > 0) { c.st = 3; c.stT = 0; c.flopFor = flop; c.flopBack = Math.random() < 0.5; c.vis.rollDir = Math.random() < 0.5 ? -1 : 1; play.flop(); }
  else { c.stun = 0.25; }
  c.knockCd = 0.35;
}

// ====================================================================== owned character simulation
function stepOwned(c, dt) {
  const role = roleOf(c.id);
  if (G && G.out[c.id]) return;
  let inp = { mx: 0, mz: 0, act: false };
  if (c.human && c.ctrl >= 0) inp = readInput(c.ctrl); else if (c.brain) { inp = { mx: c.brain.inp.mx, mz: c.brain.inp.mz, act: c.brain.inp.act }; c.brain.inp.act = false; }
  const locked = !G || G.phase === 'count' || G.phase === 'over' || paused;
  if (locked || role.frozen) inp = { mx: 0, mz: 0, act: false };
  c.diveCd -= dt; c.knockCd -= dt; c.portalCd -= dt; c.stT += dt; if (c.stun > 0) c.stun -= dt;
  // input buffer: a dive pressed up to 0.15 s early (still recovering, cooldown) fires the moment it can
  if (inp.act) c.diveBuf = 0.15; else if (c.diveBuf > 0) c.diveBuf -= dt;
  if (c.diveBuf > 0 && !locked && !role.frozen) inp.act = true;
  const brainSp = c.brain ? c.brain.sp : 1;
  let speed = SPEED * brainSp * (role.it && !role.bomb && !role.freezer ? 1.06 : 1) * (role.bomb ? 1.04 : 1) * (role.freezer ? 0.97 : 1);
  if (c.st === 0 && inp.act && c.diveCd <= 0 && !c.airDive) {
    // dive / lunge
    let dx = inp.mx, dz = inp.mz; if (!dx && !dz) { dx = Math.sin(c.face); dz = Math.cos(c.face); }
    const L = Math.hypot(dx, dz); dx /= L; dz /= L; c.face = Math.atan2(dx, dz);
    const gk = Math.sqrt(world.g / 24);
    c.vx = dx * 11.5 + c.vx * 0.15; c.vz = dz * 11.5 + c.vz * 0.15; c.vy = Math.max(c.vy, 4.6 * gk); c.onGround = false; c.gPrim = null;
    c.st = 1; c.stT = 0; c.diveCd = 1.15; c.diveBuf = 0; if (!c.wasGround) c.airDive = true;
    play.dive(); FX.dust(c.x, c.y, c.z, 5, map.dust || '#e8dcc8', 2.5);
  }
  const noCtl = c.st !== 0 || (c.stun > 0) || role.frozen;
  world.stepChar(c, { mx: noCtl ? 0 : inp.mx, mz: noCtl ? 0 : inp.mz, speed }, dt, mapT);
  if (c.st === 0 && !noCtl && (inp.mx || inp.mz)) { const tf = Math.atan2(inp.mx, inp.mz); c.face += angDiff(c.face, tf) * Math.min(1, 14 * dt); }
  if (c.st !== 0) c.noControl = true; else c.noControl = false;
  // state transitions
  if (c.st === 1 && c.onGround && c.stT > 0.08) { c.st = 2; c.stT = 0; c.flopFor = 0.6; c.flopBack = false; play.flop(); FX.dust(c.x, c.y, c.z, 8, map.dust || '#e8dcc8', 3); c.vx *= 0.6; c.vz *= 0.6; shakeIfLocal(c, 0.12); }
  else if (c.st === 3 && c.onGround && c.stT > 0.12) { c.st = 2; c.stT = 0; FX.dust(c.x, c.y, c.z, 8, map.dust || '#e8dcc8', 3); }
  else if (c.st === 2 && c.stT > (c.flopFor || 0.6)) { c.st = 0; c.stT = 0; c.vis.sqv -= 3; }
  if (c.st === 1 && c.stT > 1.6) { c.st = 2; c.stT = 0; }
  if (c.onGround) c.airDive = false;
  // events from physics
  if (c.hitKnock) { const k = c.hitKnock; c.lastHit = (k.ball != null ? 'ball' : k.bump ? 'bump' : 'knock') + '@' + mapT.toFixed(0); if (c.knockCd <= 0) { knock(c, k.x, k.y, k.z, k.flop); if (k.bump) play.boing(); else play.whack(); FX.stars(c.x, c.y + 1.5, c.z, 6); shakeIfLocal(c, 0.4); } }
  if (c.bounced) { play.boing(); c.vis.sqv += 5; FX.dust(c.x, c.y, c.z, 4, '#fff', 2); c.bounced = 0; }
  if (c.onGround) c.padFly = false;
  if (c.padded) { c.padFly = true; play.pad(); FX.burst(c.x, c.y + 0.3, c.z, 10, '#ffb27a', 3, 0.4, 0.5); c.padded = 0; }
  if (c.teleported) { play.portal(); const [A, B] = c.teleported; FX.burst(A[0], A[1] + 1, A[2], 14, '#c49bff', 4, 0.5, 0.5); FX.burst(c.x, c.y + 1, c.z, 14, '#7ff3ff', 4, 0.5, 0.5); c.teleported = null; }
  if (c.onGround && !c.wasGround && c.land > 7) { play.land(Math.min(1, c.land / 14)); FX.dust(c.x, c.y, c.z, Math.min(10, c.land | 0), map.dust || '#e8dcc8', 2.5); c.vis.sqv -= c.land * 0.4; }
  c.wasGround = c.onGround;
  if (c.onGround) { c.lgx = c.x; c.lgy = c.y; c.lgz = c.z; c.lgst = c.st; }
  if (c.onGround && c.st === 0 && Math.hypot(c.vx, c.vz) > 3) { c.stepT += dt * Math.hypot(c.vx, c.vz); if (c.stepT > 1.6) { c.stepT = 0; if (localHumans().includes(c)) play.step(0.6); if (Math.random() < 0.6) FX.dust(c.x, c.y, c.z, 1, map.dust || '#e8dcc8', 1); } }
  if (c.dead) {
    const why = c.dead; c.dead = null;
    if (why === 'lava') { play.sizzle(); FX.burst(c.x, c.y + 0.5, c.z, 18, '#ff7a1a', 5, 0.6, 0.8); FX.burst(c.x, c.y + 1, c.z, 8, '#444', 2, 1, 1.3, 'soft', false); }
    else { play.splash(); FX.burst(c.x, Math.max(c.y, world.killY + 2), c.z, 16, map.mech && map.mech.sea ? '#bfe6ff' : '#ffffff', 5, 0.5, 0.8, 'soft', false); }
    popText(c.x, Math.max(c.y, -1) + 2, c.z, pick(['oops', 'yikes', 'bye!', 'noodle down']), '#fff', 22);
    STATS.deaths++; c.deaths = (c.deaths || 0) + 1; (STATS.dlog = STATS.dlog || []).push([+c.x.toFixed(1), +c.z.toFixed(1), why, c.lastHit || '', [+(c.lgx||0).toFixed(1), +(c.lgy||0).toFixed(1), +(c.lgz||0).toFixed(1), c.lgst, c.brain ? c.brain.mode : '']]);
    respawn(c);
  }
}
const _sepL = [];
function separate() {
  const L = _sepL; L.length = 0; for (const c of chars.values()) if (!(G && G.out[c.id])) L.push(c);
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j]; if (!a.owned && !b.owned) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz, min = 2 * R * 0.95;
    if (d2 > min * min || Math.abs(a.y - b.y) > 1.3) continue;
    const d = Math.sqrt(d2) || 0.01, push = (min - d), nx = dx / d, nz = dz / d;
    const wa = a.owned && b.owned ? 0.5 : a.owned ? 1 : 0, wb = a.owned && b.owned ? 0.5 : b.owned ? 1 : 0;
    a.x -= nx * push * wa; a.z -= nz * push * wa; b.x += nx * push * wb; b.z += nz * push * wb;
    const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
    if (rv < 0) { if (wa) { a.vx += nx * rv * 0.5; a.vz += nz * rv * 0.5; } if (wb) { b.vx -= nx * rv * 0.5; b.vz -= nz * rv * 0.5; } }
  }
}
function shakeIfLocal(c, s) { if (localHumans().includes(c)) shake = Math.max(shake, s); }
function respawn(c) {
  // respawn at the spawn closest to where you fell (not within 4 m of an It), so jumping off
  // a cliff is never a free teleport away from the chaser
  const fx = c.lgx ?? c.x, fz = c.lgz ?? c.z;
  let best = 0, bd = 1e9;
  for (let i = 0; i < map.spawns.length; i++) {
    const [x, , z] = spawnPoint(i); let near = 1e9;
    for (const o of chars.values()) { if (o === c || !G || !G.its.includes(o.id)) continue; near = Math.min(near, Math.hypot(o.x - x, o.z - z)); }
    const score = Math.hypot(x - fx, z - fz) + (near < 4 ? 100 : 0);
    if (score < bd) { bd = score; best = i; }
  }
  const [x, y, z] = spawnPoint(best); c.place(x, y + 2.5, z, c.face); c.onGround = false; c.st = 3; c.stT = 0; c.flopFor = 0.9; c.vy = 2;
  FX.burst(x, y + 2, z, 12, '#fff', 3, 0.5, 0.6); play.respawn();
  if (c.brain) c.brain.reset();
}

// ====================================================================== bots
class Brain {
  constructor(c, skill) { this.c = c; this.setSkill(skill); this.inp = { mx: 0, mz: 0, act: false }; this.reset(); }
  setSkill(s) { this.skill = BRAINS[s] || BRAINS.normal; this.sp = this.skill.sp; }
  reset() { this.path = null; this.pi = 0; this.think = rnd(0.3); this.goal = null; this.mode = 'wander'; this.stuckT = 0; this.lastPos = null; this.waitT = 0; this.target = null; this.wanderT = 0; }
  update(dt) {
    const c = this.c; this.inp.act = false;
    if (!G || G.out[c.id] || G.phase === 'count' || G.phase === 'over') { this.inp.mx = this.inp.mz = 0; return; }
    if (c.st !== 0) { this.inp.mx = this.inp.mz = 0; return; }
    this.think -= dt;
    const role = roleOf(c.id);
    if (role.frozen) { this.inp.mx = this.inp.mz = 0; return; }
    if (this.think <= 0) { this.think = this.skill.react + rnd(0.15); this.plan(role); }
    this.follow(dt, role);
  }
  others() { return [...chars.values()].filter(o => o !== this.c && G && !G.out[o.id]); }
  plan(role) {
    const c = this.c, me = world.nearestNode(null, c.x, c.y, c.z); if (!me) { this.path = null; return; }
    const os = this.others();
    const hunter = role.it || role.bomb;
    if (hunter) {
      // chase the nearest valid target
      let tgt = null, bd = 1e9;
      for (const o of os) { const p = posOf(o); const ok = G.v === 'freeze' ? canTag(c.id, o.id) : canTag(c.id, o.id) || (G.phase !== 'play' && !G.its.includes(o.id)); if (!ok) continue; const d = Math.hypot(p.x - c.x, p.z - c.z) + Math.abs(p.y - c.y) * 2; if (d < bd) { bd = d; tgt = o; } }
      this.target = tgt; this.mode = 'chase';
      if (!tgt) { this.wander(me); return; }
      const p = posOf(tgt); const lead = Math.min(0.5, bd / 12);
      const tn = world.nearestNode(null, p.x + (tgt.owned ? tgt.vx : tgt.rvx) * lead, p.y, p.z + (tgt.owned ? tgt.vz : tgt.rvz) * lead) || world.nearestNode(null, p.x, p.y, p.z);
      this.setPath(world.path(me, tn));
      return;
    }
    // freeze tag: rescue buddies when safe
    const threats = os.filter(o => G.its.includes(o.id)).map(posOf);
    const nearT = threats.reduce((m, p) => Math.min(m, Math.hypot(p.x - c.x, p.z - c.z)), 1e9);
    if (G.v === 'freeze') {
      const fr = os.filter(o => G.frozen[o.id]).map(o => [o, posOf(o)]).sort((a, b) => Math.hypot(a[1].x - c.x, a[1].z - c.z) - Math.hypot(b[1].x - c.x, b[1].z - c.z))[0];
      if (fr && (nearT > 5 || Math.hypot(fr[1].x - c.x, fr[1].z - c.z) < 3)) { this.mode = 'rescue'; this.target = fr[0]; this.setPath(world.path(me, world.nearestNode(null, fr[1].x, fr[1].y, fr[1].z), danger(threats))); return; }
    }
    if (nearT < 14 || G.phase !== 'play') {
      this.mode = 'flee';
      if (this.path && this.goal && this.pi < this.path.length - 2 && nearT > 4.5 && Math.random() < 0.6) {
        const gd = threats.reduce((m, p) => Math.min(m, Math.hypot(p.x - this.goal.x, p.z - this.goal.z)), 1e9);
        if (gd > 7) return;
      }
      const N = world.nav.nodes; let best = null, bs = -1e9;
      for (let i = 0; i < 26; i++) {
        const n = N[(Math.random() * N.length) | 0]; if (n.dyn && Math.random() < 0.7) continue;
        const dT = threats.reduce((m, p) => Math.min(m, Math.hypot(p.x - n.x, p.z - n.z) + Math.abs(p.y - n.y)), 1e9);
        const dMe = Math.hypot(n.x - c.x, n.z - c.z);
        // prefer directions away from the threat
        let away = 0; for (const p of threats) { const ax = c.x - p.x, az = c.z - p.z, L = Math.hypot(ax, az) || 1; away += ((n.x - c.x) * ax + (n.z - c.z) * az) / L / Math.max(dMe, 1); }
        const s = Math.min(dT, 22) - 0.25 * dMe + away * 4 + n.e.length * 0.15 + rnd(2);
        if (s > bs) { bs = s; best = n; }
      }
      if (best) { this.goal = best; const p = world.path(me, best, danger(threats)); this.setPath(p); }
      return;
    }
    this.mode = 'wander'; this.target = null;
    if (!this.path || this.pi >= this.path.length - 1 || (this.wanderT -= 1) < 0) this.wander(me);
  }
  wander(me) { const N = world.nav.nodes; const n = N[(Math.random() * N.length) | 0]; this.goal = n; this.wanderT = 6; this.setPath(world.path(me, n)); }
  setPath(p) { this.path = p; this.pi = p && p.length > 1 ? 1 : 0; }
  follow(dt, role) {
    const c = this.c; let tx = null, tz = null, link = null;
    // direct chase when close
    if (this.mode === 'chase' && this.target) {
      const p = posOf(this.target); const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d < 3.4 && Math.abs(p.y - c.y) < 0.9) {
        const vx = this.target.owned ? this.target.vx : this.target.rvx, vz = this.target.owned ? this.target.vz : this.target.rvz;
        tx = p.x + vx * 0.15; tz = p.z + vz * 0.15;
        const facing = Math.cos(angDiff(c.face, Math.atan2(tx - c.x, tz - c.z)));
        if (d < 2.5 && d > 1.0 && facing > 0.8 && c.diveCd <= 0 && c.onGround && Math.random() < this.skill.dive * dt * 6 && groundSafe(c, Math.atan2(tx - c.x, tz - c.z), [1, 2, 3, 4, 5])) this.inp.act = true;
      }
    }
    // standing on a stepping stone that is about to sink: bail to the nearest solid ground
    const gp = c.onGround ? c.gPrim : null; let bail = false;
    if (gp && gp.anim && gp.anim.wave === 'sink' && (gp.warn > 0.02 || gp.cy < gp.y - 0.1)) {
      if (!this.safeNode) { let bd = 1e9; for (const n of world.nav.nodes) { if (n.dyn) continue; const d = Math.hypot(n.x - c.x, n.z - c.z) + Math.abs(n.y - c.y) * 3; if (d < bd) { bd = d; this.safeNode = n; } } }
      if (this.safeNode) { tx = this.safeNode.x; tz = this.safeNode.z; bail = true; this.path = null; this.think = Math.max(this.think, 0.3); }
    } else this.safeNode = null;
    if (tx == null && this.path && this.path.length) {
      let n = this.path[this.pi];
      const prev = this.path[this.pi - 1];
      link = prev && prev.link && prev.link.k !== undefined && prev.link.k !== 'walk' ? prev.link : null;
      if (n) {
        tx = n.x; tz = n.z;
        const d = Math.hypot(n.x - c.x, n.z - c.z);
        if (d < 0.6 && Math.abs(n.y - c.y) < 1.2) { this.pi++; if (this.pi >= this.path.length) { this.path = null; this.think = 0; } }
        // link handling
        const lk = prev && prev.link;
        if (lk && lk.k === 'dive' && c.onGround) { const dp = Math.hypot(prev.x - c.x, prev.z - c.z); if (dp < 1.3 || d < 4.6) { tx = lk.tx; tz = lk.tz; const f = Math.atan2(tx - c.x, tz - c.z); if (Math.cos(angDiff(c.face, f)) > 0.85 && c.diveCd <= 0 && d > 1.2) this.inp.act = true; } }
        if (lk && (lk.k === 'pad' || lk.k === 'bounce') && !c.onGround) { tx = lk.tx; tz = lk.tz; }
      }
    }
    if (c.padFly && !c.onGround && !(link && (link.k === 'pad' || link.k === 'bounce'))) { this.inp.mx = this.inp.mz = 0; return; }
    if (tx == null) {
      this.inp.mx = this.inp.mz = 0;
      // even when idle, lean into a gust that would blow us off a ledge
      const w0 = world.wind(mapT);
      if (w0 && w0.s > 0.5 && c.onGround && !this.safeAhead(w0.ang, 2.2)) { const L0 = Math.hypot(w0.ax, w0.az) || 1; this.inp.mx = -w0.ax / L0; this.inp.mz = -w0.az / L0; }
      return;
    }
    let dx = tx - c.x, dz = tz - c.z; const L = Math.hypot(dx, dz);
    if (L < 0.15) { this.inp.mx = this.inp.mz = 0; return; }
    dx /= L; dz /= L;
    // safety: do not walk into lava or off cliffs unless the path drops there
    if (c.onGround && !bail && !this.safeAhead(Math.atan2(dx, dz), 0.9)) {
      const nn = this.path && this.path[this.pi]; const pv = this.path && this.path[this.pi - 1];
      const intendedDrop = nn && nn.y < c.y - 0.5 && world.groundAt(c.x + dx * 0.9, c.z + dz * 0.9, c.y + 0.5)[0] > world.killY + 1 && !(world.lavaY != null);
      const viaLink = pv && pv.link && (pv.link.k === 'dive' || pv.link.k === 'pad' || pv.link.k === 'bounce');
      if (!intendedDrop && !viaLink) {
        // edge in the way (often a corner): try sliding along it before giving up
        const a0 = Math.atan2(dx, dz); let ok = false;
        for (const da of [0.5, -0.5, 1.0, -1.0, 1.45, -1.45]) { if (this.safeAhead(a0 + da, 0.9) && this.safeAhead(a0 + da, 0.45)) { dx = Math.sin(a0 + da); dz = Math.cos(a0 + da); ok = true; break; } }
        if (!ok) { this.inp.mx = this.inp.mz = 0; this.waitT += dt; if (this.waitT > 2.5) { this.waitT = 0; this.path = null; this.think = 0; } return; }
      }
    } else this.waitT = 0;
    this.inp.mx = dx; this.inp.mz = dz;
    const w = world.wind(mapT);
    if (w && w.s > 0.5 && c.onGround && !this.safeAhead(w.ang, 2.2)) { const L2 = Math.hypot(w.ax, w.az) || 1; this.inp.mx = -w.ax / L2 * 0.8 + dx * 0.4; this.inp.mz = -w.az / L2 * 0.8 + dz * 0.4; }
    // stuck detection
    this.stuckT += dt;
    if (this.stuckT > 1.2) {
      if (this.lastPos && Math.hypot(c.x - this.lastPos[0], c.z - this.lastPos[1]) < 0.5) { this.path = null; this.think = 0; this.inp.mx = rnd(-1, 1); this.inp.mz = rnd(-1, 1); this.stuck = (this.stuck || 0) + 1; }
      this.lastPos = [c.x, c.z]; this.stuckT = 0;
    }
  }
  safeAhead(ang, dist) {
    const c = this.c; const px = c.x + Math.sin(ang) * dist, pz = c.z + Math.cos(ang) * dist;
    const [gy, gp] = world.groundAt(px, pz, c.y + 0.5);
    if (gp && gp.kill) return false;
    if (world.lavaY != null && gy < world.lavaY + 0.1) return false;
    if (gy < c.y - 3 || gy < world.killY + 0.5) return false;
    if (gp && gp.anim && gp.anim.wave === 'sink' && (gp.warn > 0.1 || gp.cy < gp.y - 0.1)) return false;
    return true;
  }
}
function danger(threats) { return n => { let s = 0; for (const p of threats) { const d = Math.hypot(p.x - n.x, p.z - n.z); if (d < 5) s += 9 * (1 - d / 5); } return s; }; }

// ====================================================================== remote interpolation
function pushSnap(c, s, t) { c.snaps.push({ t, s }); if (c.snaps.length > 30) c.snaps.shift(); }
function interpRemote(c, now) {
  const rt = now - 120; const S = c.snaps; if (!S.length) return;
  let a = null, b = null;
  for (let i = S.length - 1; i >= 0; i--) { if (S[i].t <= rt) { a = S[i]; b = S[i + 1] || null; break; } }
  if (!a) { a = S[0]; b = null; }
  let s;
  if (b) { const k = clamp((rt - a.t) / Math.max(1, b.t - a.t), 0, 1); s = a.s.map((v, i) => i === 6 ? a.s[6] + angDiff(a.s[6], b.s[6]) * k : i >= 7 ? (k < 0.5 ? a.s[i] : b.s[i]) : lerp(v, b.s[i], k)); }
  else { const e = clamp((rt - a.t) / 1000, 0, 0.25); s = a.s.slice(); s[0] += s[3] * e; s[2] += s[5] * e; }
  c.x = s[0]; c.y = s[1]; c.z = s[2]; c.vx = s[3]; c.vy = s[4]; c.vz = s[5]; c.face = s[6]; c.st = s[7]; c.onGround = !!s[8]; c.flopBack = !!s[9];
}

// ====================================================================== match setup
function clearChars() { for (const c of chars.values()) c.vis.dispose(); chars.clear(); }
function runDemo() {
  const mapId = pick(MAPS).id; loadMap(mapId); clearChars();
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5); const roster = [];
  for (let i = 0; i < 4; i++) roster.push({ id: 'B' + i, name: names[i], ci: i, bot: true, brain: 'normal' });
  for (const r of roster) chars.set(r.id, new Char(Object.assign({ owned: true }, r)));
  newMatch({ variant: pick(['classic', 'classic', 'potato']), map: mapId, roster });
}
function startLocalMatch(mode, opt) {
  leaveOnline(); MODE = mode; paused = false;
  const mapId = opt.map === 'random' ? pick(MAPS).id : opt.map;
  loadMap(mapId); clearChars();
  const roster = [];
  if (mode === 'local') { roster.push({ id: 'P1', name: 'P1', ci: 0, ctrl: 1 }, { id: 'P2', name: 'P2', ci: 1, ctrl: 2 }); }
  else if (mode === 'solo') roster.push({ id: 'ME', name: 'You', ci: 0, ctrl: 0 });
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  const nb = mode === 'demo' ? 4 : opt.bots;
  for (let i = 0; i < nb; i++) roster.push({ id: 'B' + i, name: names[i], ci: roster.length, bot: true, brain: mode === 'demo' ? 'normal' : opt.brain });
  for (const r of roster) chars.set(r.id, new Char(Object.assign({ owned: true }, r)));
  newMatch({ variant: mode === 'demo' ? 'classic' : opt.variant, map: mapId, roster });
  if (mode !== 'demo') { showScreen(null); $('hud').classList.remove('hide'); startMusic(map.music || {}); }
  touchUI();
  $('chips').classList.toggle('local', mode === 'local');
  setTopButtons();
}
function rematch() { if (MODE === 'local' || MODE === 'solo') startLocalMatch(MODE, Object.assign({}, cfg, { map: G ? G.map : cfg.map })); }

// ====================================================================== HUD
let hudT = 0;
function updHud(dt) {
  if (!G || demoLike()) return;
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  const tEl = $('timer');
  if (G.v === 'potato') { tEl.textContent = G.phase === 'play' ? '💣 ' + (G.fuse > 5 ? '??' : Math.ceil(G.fuse)) : '💣'; tEl.classList.toggle('hot', G.phase === 'play' && G.fuse < 5); }
  else { const tl = Math.max(0, G.timeLeft); tEl.textContent = G.phase === 'count' ? (G.v === 'freeze' ? '🧊 ' : '') + Math.ceil(tl) : Math.ceil(tl); tEl.classList.toggle('hot', G.phase === 'play' && tl < 10); }
  $('roundInfo').textContent = `Round ${G.round} of ${G.maxR} · first to ${G.need} · ${VARIANTS[G.v].name}`;
  const html = G.roster.map(id => {
    const c = chars.get(id); if (!c) return '';
    const r = roleOf(id); let v = '';
    if (G.v === 'classic') v = (G.itTime[id] || 0).toFixed(1) + 's';
    else if (G.v === 'potato') v = G.out[id] ? '☠️' : r.bomb ? '💣' : '🙂';
    else v = r.it ? '❄️ It' : G.frozen[id] ? '🧊' : '🏃';
    const stars = '★'.repeat(G.wins[id] || 0);
    return `<div class="pc ${r.it || r.bomb ? 'it' : ''} ${G.out[id] ? 'out' : ''} ${G.frozen[id] ? 'frz' : ''}"><span class="sw" style="background:${c.color}"></span><span class="nm">${esc(c.name)}</span><span class="w">${stars}</span><span class="v">${v}</span></div>`;
  }).join('');
  if (updHud.html !== html) { updHud.html = html; $('chips').innerHTML = html; } // compare to a cached string: reading innerHTML re-serializes the DOM
  // controls reminder while each round counts down
  const showKeys = !isTouch && G.phase === 'count';
  const kh = $('keysHint'); kh.classList.toggle('hide', !showKeys);
  if (showKeys && kh.dataset.m !== MODE) { kh.dataset.m = MODE; kh.innerHTML = MODE === 'local' ? 'P1 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> run, <kbd>F</kbd> dive &nbsp;·&nbsp; P2 <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> run, <kbd>L</kbd> dive &nbsp;·&nbsp; <kbd>Esc</kbd> pause' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows run &nbsp;·&nbsp; <kbd>Space</kbd> or <kbd>F</kbd> dive' + (MODE === 'solo' ? ' &nbsp;·&nbsp; <kbd>Esc</kbd> pause' : '') + ' &nbsp;·&nbsp; <kbd>O</kbd> settings'; }
  // countdown
  if (G.phase === 'count') { const n = Math.ceil(G.pt); if (n <= 3 && n >= 1 && n !== updHud.lastN) { showBig(String(n), subForRound(), 0.9); play.count(n); } updHud.lastN = n; }
  else updHud.lastN = null;
  // wind warning
  const w = world.wind(mapT); $('gust').classList.toggle('hide', !(w && (w.warn || w.s > 0.5)));
  if (w) { const dirs = ['⬇', '↙', '⬅', '↖', '⬆', '↗', '➡', '↘']; const a = ((w.ang % 6.283) + 6.283) % 6.283; const i = Math.round(a / (Math.PI / 4)) % 8; $('gust').textContent = (w.s > 0.5 ? '💨 GUST ' : '💨 Gust incoming ') + dirs[i]; if (w.warn && !updHud.gw) play.warn(); if (w.s > 0.5 && !updHud.gs) play.gust(); updHud.gw = w.warn; updHud.gs = w.s > 0.5; }
}
let bigTimer = null;
function showBig(t, sub = '', dur = 1.2) {
  const b = $('big'); b.textContent = t; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); $('sub').textContent = sub;
  clearTimeout(bigTimer); bigTimer = setTimeout(() => { b.textContent = ''; $('sub').textContent = ''; }, dur * 1000);
}
function showResult() {
  if (demoLike() || !G || !G.res) return;
  const r = G.res; const names = r.winners.map(i => chars.get(i)).filter(Boolean).map(c => esc(c.name));
  const rows = G.roster.map(id => [id, chars.get(id)]).filter(x => x[1]).sort((a, b) => (r.winners.includes(b[0]) - r.winners.includes(a[0])) || ((r.it[a[0]] || 0) - (r.it[b[0]] || 0)));
  const val = id => G.v === 'classic' ? (r.it[id] || 0).toFixed(1) + 's as It' : G.v === 'potato' ? (G.out[id] ? 'went boom' : 'survived') : G.its.includes(id) ? 'was It' : G.frozen[id] ? 'frozen solid' : 'still wiggling';
  $('resultBody').innerHTML = `<h2>${names.length ? (names.length > 2 ? 'Team Noodle (' + names.length + ' of you)' : names.join(' & ')) + ' take' + (names.length === 1 || names.length > 2 ? 's' : '') + ' round ' + G.round + '!' : 'Nobody wins round ' + G.round + '. Wow.'}</h2>
    <p>${esc(r.why || '')}</p>
    ${rows.map(([id, c]) => `<div class="res ${r.winners.includes(id) ? 'win' : ''}"><span class="sw" style="background:${c.color}"></span><span class="n">${esc(c.name)}</span><span>${val(id)}</span><b>${'★'.repeat(G.wins[id] || 0) || '·'}</b></div>`).join('')}
    <p class="note">Next round in a few seconds. First to ${G.need} stars takes the match.</p>
    ${isAuth() ? '<div class="row end"><button class="big mint center" id="bNext">Next round ▶</button></div>' : ''}`;
  $('ovResult').classList.remove('hide');
  const bn = $('bNext'); if (bn) bn.onclick = () => { if (G && G.phase === 'post') G.pt = 0; };
}
function hideResult() { $('ovResult').classList.add('hide'); }
function showFinal() {
  if (demoLike() || !G) { if (demoLike()) { const g0 = G; setTimeout(() => { if (demoLike() && G === g0) runDemo(); }, 1500); } return; }
  const champ = (G.champ || []).map(i => chars.get(i)).filter(Boolean);
  const pts = id => (G.pts || {})[id] || 0;
  const rows = G.roster.map(id => [id, chars.get(id)]).filter(x => x[1]).sort((a, b) => (G.champ.includes(b[0]) - G.champ.includes(a[0])) || (G.wins[b[0]] - G.wins[a[0]]) || (G.v === 'freeze' ? pts(b[0]) - pts(a[0]) : G.total[a[0]] - G.total[b[0]]));
  const stat = id => G.v === 'classic' ? (G.total[id] || 0).toFixed(1) + 's total as It' : G.v === 'potato' ? (G.total[id] || 0).toFixed(1) + 's holding the bomb' : pts(id) + (pts(id) === 1 ? ' freeze or thaw' : ' freezes and thaws');
  const youWin = champ.some(c => localHumans().includes(c));
  const host = MODE !== 'online' || (ON && ON.isHost);
  $('resultBody').innerHTML = `<h2 style="font-size:30px;text-align:center">🏆 ${champ.map(c => esc(c.name)).join(' & ')} win${champ.length === 1 ? 's' : ''} the match!</h2>
    <p style="text-align:center">${youWin ? pick(['Certified floppy legend.', 'The noodle council is impressed.', 'Pure al dente greatness.']) : pick(['Good effort. Your noodle tried its best.', 'Overcooked, but heroic.', 'Run it back?'])}</p>
    ${rows.map(([id, c]) => `<div class="res ${G.champ.includes(id) ? 'win' : ''}"><span class="sw" style="background:${c.color}"></span><span class="n">${esc(c.name)}</span><span>${stat(id)}</span><b>${'★'.repeat(G.wins[id] || 0) || '·'}</b></div>`).join('')}
    <div class="menu" style="width:100%;margin-top:10px">
    ${MODE === 'online' ? (host ? '<button class="big mint center" id="bLobby">Back to lobby</button>' : '<p class="note" id="waitHost" style="text-align:center">Waiting for the host to head back to the lobby...</p>') : '<button class="big pink center" id="bRematch">Rematch</button><button class="big blue center" id="bSetup2">Change setup</button>'}
    <button class="big ghost center" id="bMenu2">Main menu</button></div>`;
  $('ovResult').classList.remove('hide');
  confetti(champ.map(c => c.color));
  if (youWin || MODE === 'local') play.win(); else play.lose();
  const b1 = $('bRematch'); if (b1) b1.onclick = () => { hideResult(); stopConfetti(); rematch(); };
  const b2 = $('bSetup2'); if (b2) b2.onclick = () => { hideResult(); stopConfetti(); openSetup(MODE); };
  const b3 = $('bLobby'); if (b3) b3.onclick = backToLobby;
  $('bMenu2').onclick = () => { hideResult(); stopConfetti(); goHome(); };
  // keyboard players: focus the first button after a beat, so a late dive press does not hit Rematch by accident
  setTimeout(() => { const b = $('ovResult').querySelector('.menu button'); if (b && !$('ovResult').classList.contains('hide')) b.focus({ preventScroll: true }); }, 1200);
}
function backToLobby() { hideResult(); stopConfetti(); if (ON && ON.room) ON.room.act(r => { r.phase = 'lobby'; r.votes = {}; }); }
// the host left while everyone was looking at the results: whoever takes over gets the Back to lobby button
function hostResultButtons() {
  const w = $('waitHost'); if (!w) return;
  const b = document.createElement('button'); b.className = 'big mint center'; b.id = 'bLobby'; b.textContent = 'Back to lobby'; b.onclick = backToLobby;
  w.replaceWith(b); if (!$('ovResult').classList.contains('hide')) b.focus({ preventScroll: true });
}
// confetti
let confT = null;
function confetti(cols) {
  const cv = $('confetti'); cv.classList.remove('hide'); cv.width = innerWidth; cv.height = innerHeight; const g = cv.getContext('2d');
  const C = (cols.length ? cols : COLORS).concat(['#fff', '#ffd23f', '#ff4fa3']);
  const P = Array.from({ length: 220 }, () => ({ x: rnd(cv.width), y: rnd(-cv.height, 0), vx: rnd(-60, 60), vy: rnd(80, 220), r: rnd(6.28), vr: rnd(-8, 8), w: rnd(6, 12), h: rnd(8, 16), c: pick(C) }));
  let last = performance.now(); const t0 = last;
  cancelAnimationFrame(confT);
  const f = now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; g.clearRect(0, 0, cv.width, cv.height);
    for (const p of P) { p.x += p.vx * dt + Math.sin(now / 300 + p.r) * 0.6; p.y += p.vy * dt; p.r += p.vr * dt; if (p.y > cv.height + 20 && now - t0 < 4000) { p.y = -10; p.x = rnd(cv.width); } g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 0.7))); g.restore(); }
    if (now - t0 < 9000) confT = requestAnimationFrame(f); else stopConfetti(); };
  confT = requestAnimationFrame(f); play.pop();
}
function stopConfetti() { cancelAnimationFrame(confT); $('confetti').classList.add('hide'); }

// ====================================================================== camera
function updCamera(dt) {
  let pts = [];
  const lh = localHumans().filter(c => alive(c.id));
  if (MODE === 'local') pts = lh.length ? lh : [...chars.values()].filter(c => alive(c.id));
  else if (MODE === 'solo' || MODE === 'online') {
    const me = lh[0];
    if (me) {
      pts = [me];
      // also frame the closest threat or target
      let best = null, bd = 11; for (const o of chars.values()) { if (o === me || !alive(o.id)) continue; const rel = G && (G.its.includes(o.id) || G.its.includes(me.id)); if (!rel) continue; const d = Math.hypot(o.rx - me.rx, o.rz - me.rz); if (d < bd) { bd = d; best = o; } }
      if (best) pts.push(best);
    } else pts = [...chars.values()].filter(c => alive(c.id) && G && G.its.includes(c.id));
  }
  if (demoLike()) { pts = []; const it = G && chars.get(G.its[0]); pts = it ? [it] : [...chars.values()]; let best = null, bd = 1e9; if (it) for (const o of chars.values()) { if (o === it) continue; const d = Math.hypot(o.rx - it.rx, o.rz - it.rz); if (d < bd) { bd = d; best = o; } } if (best && bd < 14) pts.push(best); }
  if (!pts.length) pts = [{ rx: 0, ry: 0, rz: 0 }];
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, ys = 0;
  for (const p of pts) { x0 = Math.min(x0, p.rx); x1 = Math.max(x1, p.rx); z0 = Math.min(z0, p.rz); z1 = Math.max(z1, p.rz); ys += Math.max(p.ry, -2); }
  let cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; const cy = ys / pts.length;
  // look a little ahead of where the local noodle is running so fast moves never outrun the frame
  let lvx = 0, lvz = 0; if (!demoLike() && MODE !== 'local' && lh[0]) { lvx = clamp(lh[0].rvx, -12, 12); lvz = clamp(lh[0].rvz, -12, 12); }
  const kl = 1 - Math.exp(-dt * 3); camState.lx = lerp(camState.lx || 0, lvx * 0.2, kl); camState.lz = lerp(camState.lz || 0, lvz * 0.2, kl);
  cx += camState.lx; cz += camState.lz;
  const ex = x1 - x0 + 7, ez = z1 - z0 + 6;
  const vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
  const pitch = 0.92; // ~53 deg
  let dist = Math.max(demoLike() ? 22 : 15, ex / 2 / Math.tan(hf / 2) * 1.05, ez / 2 / Math.tan(vf / 2) / Math.sin(pitch) * 1.15);
  dist = Math.min(dist, MODE === 'local' ? 46 : 40);
  if (camera.aspect < 0.8 && MODE !== 'local') dist = Math.max(dist, camera.aspect < 0.6 ? 27 : 24);
  const k = camState.init ? 1 - Math.exp(-dt * 6.5) : 1;
  camState.tx = lerp(camState.tx, cx, k); camState.ty = lerp(camState.ty, cy, camState.init ? 1 - Math.exp(-dt * 3.5) : 1); camState.tz = lerp(camState.tz, cz + 0.8, k); camState.dist = lerp(camState.dist, dist, camState.init ? 1 - Math.exp(-dt * 2) : 1);
  camState.init = true;
  const d = camState.dist;
  camera.position.set(camState.tx, camState.ty + Math.sin(pitch) * d, camState.tz + Math.cos(pitch) * d);
  // trauma-style shake: smooth (not per-frame random, which strobes at high fps), small, and optional
  if (shake > 0) { if (GFX.shake) { const tt = performance.now() / 1000, a = shake * shake * 0.45; camera.position.x += a * (Math.sin(tt * 53) + 0.5 * Math.sin(tt * 31 + 2)); camera.position.y += a * (Math.sin(tt * 47 + 1) + 0.5 * Math.sin(tt * 29)); } shake = Math.max(0, shake - dt * 2.5); }
  camera.lookAt(camState.tx, camState.ty + 0.6, camState.tz);
  if (demoLike()) { /* gentle drift */ camera.position.x += Math.sin(performance.now() / 4000) * 2; camera.lookAt(camState.tx, camState.ty + 0.6, camState.tz); }
}
// fade map pieces that hide local players
const ray = new THREE.Raycaster(); const _p = new THREE.Vector3(), _dir = new THREE.Vector3(); const _hits = [];
function updOcclusion(dt) {
  if (!vis || !vis.occluders.length) return;
  const targets = demoLike() ? [] : (localHumans().length ? localHumans() : [...chars.values()].slice(0, 2));
  const hit = new Set();
  for (const c of targets) {
    for (const h of [0.9, 1.7]) {
      _p.set(c.rx, c.ry + h, c.rz); worldRoot.localToWorld(_p);
      const dir = _dir.copy(_p).sub(camera.position); const L = dir.length(); ray.set(camera.position, dir.normalize()); ray.far = L - 0.4;
      _hits.length = 0; for (const i of ray.intersectObjects(vis.occluders, false, _hits)) hit.add(i.object);
    }
  }
  for (const m of vis.occluders) { const tgt = hit.has(m) ? 0.28 : 1; m.userData.fade += (tgt - m.userData.fade) * Math.min(1, dt * 8); const op = m.userData.fade * (m.userData.baseOp ?? (m.userData.baseOp = m.material.opacity)); m.material.opacity = op; m.material.depthWrite = op > 0.95; }
}

// ====================================================================== main loop
let last = performance.now(), netT = 0, acc = 0, brainAcc = 0, alpha = 1;
const STEP = 1 / 120, BRAIN_STEP = 1 / 30;
// Everything that affects gameplay (physics, bots, tag contacts) runs in fixed 1/120 s steps, so a match
// plays out the same at 30 fps on a school laptop and at 144 fps on a gaming monitor. Catch-up is capped.
function fixedStep() {
  // slow-mo is stepped here too (in real seconds per step) so a slow-mo tag plays out identically at any fps
  const realStep = STEP / timeScale;
  if (slowT > 0) { slowT -= realStep; if (slowT <= 0) timeScale = 1; else timeScale += (1 - timeScale) * (1 - Math.exp(-realStep * 0.6)); }
  // authority game logic (round clock, fuse, melts) runs per step; its clock is not slowed below half speed
  if (isAuth()) gameTick(timeScale < 1 ? realStep * Math.max(timeScale, 0.5) : STEP);
  if (!world) return;
  mapT += STEP; world.update(mapT, STEP);
  brainAcc += STEP;
  if (brainAcc >= BRAIN_STEP - 1e-9) { brainAcc -= BRAIN_STEP; for (const c of chars.values()) if (c.owned && c.brain) c.brain.update(BRAIN_STEP); }
  for (const c of chars.values()) if (c.owned) { c.px0 = c.x; c.py0 = c.y; c.pz0 = c.z; stepOwned(c, STEP); }
  separate();
  if (G && G.phase === 'play') {
    const auth = isAuth();
    if (auth || ON) for (const c of chars.values()) if (c.owned) checkContacts(c, auth);
  }
}
function simUpdate(rdt) {
    const dt = rdt * timeScale;
    // map clock
    const netClient = MODE === 'online' && ON && ON.playing && !ON.isHost;
    if (netClient && ON.mtTarget != null) ON.mtTarget += rdt;
    acc += dt; let steps = 0;
    while (acc >= STEP - 1e-9 && steps < 8) { acc -= STEP; steps++; fixedStep(); } // epsilon: float drift must not skip a step
    if (steps >= 8) acc = Math.min(acc, STEP); // too far behind: drop the backlog instead of spiralling
    if (steps) { pressed.clear(); touch.actEdge = false; }
    alpha = clamp(acc / STEP, 0, 1);
    if (netClient && ON.mtTarget != null) { const err = ON.mtTarget - mapT; if (Math.abs(err) > 1.0) { mapT = ON.mtTarget; world.update(mapT, 0); } else mapT += err * Math.min(1, rdt * 2); }
    if (!isAuth() && G) { if (G.phase === 'play' && G.v !== 'potato') G.timeLeft -= rdt; if (G.phase === 'play' && G.v === 'potato') G.fuse -= rdt; if (G.phase === 'count' || G.phase === 'post') G.pt -= rdt; claimCd -= rdt; }
    // remote interpolation
    const nowMs = Date.now();
    for (const c of chars.values()) if (!c.owned) interpRemote(c, nowMs);
    // render states: owned noodles are drawn between the last two physics steps (no judder at 144 Hz)
    const ky = 1 - Math.exp(-rdt * 30), kf = 1 - Math.exp(-rdt * 18);
    for (const c of chars.values()) {
      let x = c.x, y = c.y, z = c.z;
      if (c.owned && c.px0 != null && Math.abs(c.x - c.px0) + Math.abs(c.z - c.pz0) < 1.5) { x = lerp(c.px0, c.x, alpha); y = lerp(c.py0, c.y, alpha); z = lerp(c.pz0, c.z, alpha); }
      c.rx = x; c.ry = c.owned ? lerp(c.ry, y, Math.abs(y - c.ry) > 3 ? 1 : ky) : y; c.rz = z; c.rvx = c.vx; c.rvz = c.vz; c.rface = c.rface + angDiff(c.rface, c.face) * kf; c.rground = c.onGround;
      if (c.onGround || !c.rgyInit) { c.rgy = c.y; c.rgyInit = true; } else { const [gy] = world.groundAt(c.x, c.z, c.y + 0.1); c.rgy = gy > -50 ? gy : c.y; }
    }
    if (MODE === 'online' && ON) { netT -= rdt; if (netT <= 0) { netT = 0.1; netSend(); } }
}
let frameNo = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const rawMs = now - last; let rdt = Math.min(0.05, rawMs / 1000); last = now;
  if (document.hidden) return;
  frameNo++; FPS.tick(rawMs);
  const t0 = performance.now();
  const run = !paused; SFX.quiet = demoLike() || !!window.__ntQuiet;
  if (world && run && !window.__ntFrozen) simUpdate(rdt);
  const t1 = performance.now(); let t2 = t1, t3 = t1;
  const dt = run ? rdt * timeScale : 0;
  // visuals
  if (world && vis) {
    const t = mapT;
    vis.tick(t, dt);
    const ra = world.rockAngle(t); worldRoot.rotation.x = ra; worldRoot.updateMatrix(); worldRoot.updateMatrixWorld(false); _inv.copy(worldRoot.matrixWorld).invert();
    if (map.mech && map.mech.strobe) {
      const s = map.mech.strobe, u = t % s.per, dark = u > s.per - s.dark; const fl = dark ? (Math.sin(t * 40) > 0.6 ? 0.5 : 0.06) : 1;
      sun.intensity = sun.userData.base * fl; hemi.intensity = hemi.userData.base * (dark ? 0.15 : 1);
      if (dark && !frame.dk) play.strobe(); frame.dk = dark;
    }
    for (const c of chars.values()) {
      const role = roleOf(c.id);
      if (G && G.out[c.id]) { c.vis.setVisible(false); continue; }
      if (!c.vis.root.visible) c.vis.setVisible(true);
      // scared if a threat is near
      if (G && !role.it) { let near = 1e9; for (const o of chars.values()) if (G.its.includes(o.id)) near = Math.min(near, Math.hypot(o.rx - c.rx, o.rz - c.rz)); role.scared = near < 5; }
      role.label = !demoLike();
      c.vis.update(c, role, Math.max(dt, 1e-4), t);
    }
    FX.update(dt); updRings(dt); updPops(rdt);
    // ambient particles
    ambient(dt);
    updCamera(rdt); updOcclusion(rdt); updHud(rdt);
    scene.updateMatrixWorld(); Noodles.flush();
    t2 = performance.now();
    renderer.render(scene, camera);
    t3 = performance.now();
    PERF.add(t1 - t0, t2 - t1, t3 - t2);
  }
}
let ambT = 0;
function ambient(dt) {
  if (!map) return; ambT -= dt; if (ambT > 0) return; ambT = 0.06;
  const [x0, z0, x1, z1] = map.bounds;
  if (map.mech && map.mech.lava) FX.spawn({ x: rnd(x0, x1), y: map.mech.lava.y + 0.1, z: rnd(z0, z1), vy: rnd(0.5, 1.5), s: 0.3, s1: 0.05, life: 1.2, c: '#ffb000', add: true, drag: 0 });
  const w = world.wind(mapT);
  if (w && w.s > 0.3) for (let i = 0; i < 3; i++) FX.spawn({ x: rnd(x0, x1), y: rnd(0.3, 3), z: rnd(z0, z1), vx: w.ax * 3, vz: w.az * 3, s: 0.25, s1: 0.6, life: 0.7, c: '#fff4dc', op: 0.6, drag: 0 });
  if (map.id === 'moon' && Math.random() < 0.3) FX.spawn({ x: rnd(x0, x1), y: rnd(0, 3), z: rnd(z0, z1), vy: 0.2, s: 0.08, s1: 0.08, life: 2, c: '#cfd8ff', add: true, drag: 0 });
  if (map.mech && map.mech.cannons) for (const c of map.mech.cannons) if (c._fired && !c._snd) { c._snd = true; play.cannon(); FX.burst(c.x, c.y + 0.2, c.z + 1, 10, '#ddd', 3, 0.7, 0.8, 'soft', false); shake = Math.max(shake, 0.25); } else if (!c._fired) c._snd = false;
  if (map.id === 'disco' && Math.random() < 0.5) FX.spawn({ x: rnd(-10, 10), y: rnd(2, 5), z: rnd(-10, 10), s: 0.2, s1: 0.4, life: 0.5, c: pick(['#ff2fd0', '#00e5ff', '#ffe600']), add: true });
}

// ====================================================================== online
function netSend() {
  if (!ON || !ON.room || !ON.playing) return;
  const me = localHumans()[0];
  if (me) ON.room.send('p', { i: me.id, s: me.pack() });
  if (ON.isHost && G) {
    const bots = [...chars.values()].filter(c => c.owned && c.bot).map(c => [c.id, ...c.pack()]);
    ON.room.send('h', { g: G, b: bots, mt: +mapT.toFixed(3) });
  }
}
function onNetMsg(m) {
  if (!ON) return;
  if (m.t === 'p' || m.t === 'h') {
    if (!ON.playing) return;
    const lt = ON.room.remoteToLocal(m.from, m.ts);
    if (m.t === 'p') { const c = chars.get(m.i); if (c && !c.owned) pushSnap(c, m.s, lt); ON.seen[m.i] = Date.now(); }
    else {
      ON.seen[m.from] = Date.now();
      if (ON.isHost) return;
      const prevRid = G ? G.rid : -1, prevPhase = G ? G.phase : null;
      G = m.g; ON.mtTarget = m.mt + (Date.now() - lt) / 1000;
      if (!ON.gotG) { ON.gotG = true; mapT = ON.mtTarget; }
      for (const b of m.b) { const c = chars.get(b[0]); if (c && !c.owned) pushSnap(c, b.slice(1), lt); }
      if (G.rid !== ON.lastRid) { ON.lastRid = G.rid; applyEvent({ k: 'round', rid: G.rid }); }
      if (G.phase === 'over' && prevPhase !== 'over') applyEvent({ k: 'over', w: G.champ || [] });
      if (G.phase === 'post' && prevPhase !== 'post') applyEvent({ k: 'rend', w: (G.res && G.res.winners) || [] });
    }
    return;
  }
  if (m.t === 'e') { if (ON.isHost || !ON.playing) return; const ev = m.e; if (ev.k === 'round' || ev.k === 'over' || ev.k === 'rend') return; applyEvent(ev); return; }
  if (m.t === 'c') {
    if (!ON.isHost || !G) return;
    const a = chars.get(m.a), b = chars.get(m.b); if (!a || !b) return;
    const pa = posOf(a), pb = posOf(b); if (Math.hypot(pa.x - pb.x, pa.z - pb.z) > 3.5) return;
    if (m.k === 'tag' && canTag(m.a, m.b)) doTag(m.a, m.b, !!m.d);
    else if (m.k === 'thaw' && canThaw(m.a, m.b)) doThaw(m.a, m.b);
  }
}
function actingHost(row, present) {
  if (!row) return null;
  const humans = (row.roster && row.phase === 'play' ? row.roster : row.players).filter(p => !p.bot).map(p => p.id);
  const pres = new Set(present);
  if (pres.has(row.host)) return row.host;
  // nobody from the match roster is left: a spectator in the room takes over, so the room never stalls
  return humans.find(id => pres.has(id)) || row.players.filter(p => !p.bot).map(p => p.id).find(id => pres.has(id)) || [...pres].sort()[0] || row.host;
}
async function enterRoom(code) {
  leaveOnline(); MODE = 'online'; if (!G || !chars.size) runDemo();
  ON = { code, room: null, row: null, isHost: false, playing: false, match: 0, seen: {}, gone: {}, gotG: false, mtTarget: null, present: [] };
  showScreen('sLobby'); $('lobCode').textContent = code; $('lobPlayers').innerHTML = '<p>Connecting...</p>';
  history.replaceState(null, '', location.pathname + location.search + '#room=' + code);
  const me = { id: PID, name: localStorage.getItem('nt_name') || '' };
  const room = new NET.Room(code, me, {
    onRow: (row) => onRow(row),
    onPresence: ids => { if (!ON) return; ON.present = ids; updHost(); if (!ON.playing) renderLobby(); },
    onMsg: m => onNetMsg(m),
    onStatus: s => { if (s !== 'online') toast('Connection wobble: ' + s); },
  });
  ON.room = room;
  try { await room.open(); }
  catch (e) { console.warn(e); if (ON && ON.room === room) { $('lobPlayers').innerHTML = `<p><b>${esc(e.message || 'Could not reach the room')}</b></p>`; } return; }
  const row = room.row;
  if (row.phase === 'lobby' && me.name && !row.players.some(p => p.id === PID)) joinRoom(me.name);
  renderLobby();
}
function updHost() { if (!ON || !ON.row) return; const h = actingHost(ON.row, ON.present.length ? ON.present : [ON.row.host]); const was = ON.isHost; ON.isHost = h === PID; if (ON.playing && ON.isHost && !was) takeOverAsHost(); }
function joinRoom(name) {
  ON.room.act(r => { if (r.players.some(p => p.id === PID)) return false; if (r.players.length >= 6) return false; r.players.push({ id: PID, name }); });
}
function onRow(row) {
  if (!ON) return; ON.row = row; updHost();
  if (row.phase === 'play' && row.match !== ON.match) { ON.match = row.match; startOnlineMatch(row); return; }
  if (row.phase === 'lobby' && ON.playing) { ON.playing = false; endOnlineMatch(); }
  if (!ON.playing) renderLobby();
}
function startOnlineMatch(row) {
  ON.playing = true; ON.gotG = false; ON.mtTarget = null; ON.lastRid = -1; G = null; ON.seen = {}; ON.gone = {};
  hideResult(); stopConfetti();
  loadMap(row.map); clearChars();
  for (const p of row.roster) {
    const mine = p.id === PID; const owned = mine || (p.bot && ON.isHost);
    chars.set(p.id, new Char({ id: p.id, name: p.name, ci: p.ci, bot: p.bot, ctrl: mine ? 0 : -1, owned, brain: row.brain || 'normal' }));
  }
  showScreen(null); $('hud').classList.remove('hide'); touchUI(); $('chips').classList.remove('local');
  startMusic(map.music || {}); setTopButtons();
  if (ON.isHost) { newMatch({ variant: row.variant, map: row.map, roster: row.roster }); ON.gotG = true; }
  else { G = null; const me = chars.get(PID); if (me) { const [x, y, z] = spawnPoint(row.roster.findIndex(p => p.id === PID)); me.place(x, y, z); } }
  if (!chars.has(PID)) toast('Match in progress. You are spectating until the next one.');
  setTopButtons();
}
function takeOverAsHost() {
  // previous host left: adopt bots and keep the match going
  toast('You are the host now');
  for (const c of chars.values()) if (c.bot && !c.owned) { c.owned = true; c.brain = c.brain || new Brain(c, ON.row.brain || 'normal'); c.vx = c.vy = c.vz = 0; c.onGround = false; }
  if (!G) newMatch({ variant: ON.row.variant, map: ON.row.map, roster: ON.row.roster });
  hostResultButtons();
  // record the hand-over in the room row, so the old host coming back via the link joins as a guest
  // instead of reclaiming host and restarting the match
  const room = ON.room, oldHost = ON.row.host;
  room.act(r => { if (r.host === PID || r.host !== oldHost || ON.present.includes(r.host)) return false; r.host = PID; }).catch(() => { });
}
function endOnlineMatch() { hideResult(); stopConfetti(); G = null; clearChars(); stopMusic(); showScreen('sLobby'); $('hud').classList.add('hide'); $('touch').classList.add('hide'); startDemoBackground(); renderLobby(); setTopButtons(); }
// host watchdog: players who vanish
setInterval(() => {
  if (!ON || !ON.playing || !ON.isHost || !G) return;
  const pres = new Set(ON.present);
  for (const id of G.roster) {
    const c = chars.get(id); if (!c || c.bot || id === PID) continue;
    const seen = ON.seen[id] || 0;
    // came back through the invite link: back in the game (right away in Classic/Freeze, next round in Hot Potato)
    if (ON.gone[id] && pres.has(id) && Date.now() - seen < 1500) {
      delete ON.gone[id]; toast(c.name + ' is back!');
      if (G.v !== 'potato' && G.out[id]) G.out[id] = false;
      continue;
    }
    if (!pres.has(id) && Date.now() - seen > 5000 && !G.out[id]) {
      G.out[id] = true; ON.gone[id] = true; toast(c.name + ' left the match');
      if (G.its.includes(id) && G.phase === 'play') { const left = G.roster.filter(i => !G.out[i]); if (left.length) { const n = pick(left); G.its = G.its.map(x => x === id ? n : x); emit({ k: 'bomb', b: n }); } }
      const left = G.roster.filter(i => !G.out[i]); if (left.length <= 1 && G.phase === 'play') endRound(left, 'Everyone else bailed!');
    }
  }
}, 1000);
function leaveOnline() {
  if (ON && ON.room) { const r = ON.room; ON = null; r.leave(); }
  ON = null;
}

// ====================================================================== lobby UI
function renderLobby() {
  if (!ON || !ON.row || ON.playing) return;
  const row = ON.row, inRoom = row.players.some(p => p.id === PID), host = ON.isHost;
  $('lobCode').textContent = ON.code;
  $('lobCount').textContent = `(${row.players.length}/6)`;
  const pres = new Set(ON.present);
  $('lobPlayers').innerHTML = row.players.map((p, i) => `<div class="pl"><span class="dot" style="background:${COLORS[i % 6]}"></span><span class="n">${esc(p.name)}${p.id === actingHost(row, ON.present) ? ' 👑' : ''}${p.bot ? ' <small>bot</small>' : ''}${p.id === PID ? ' <small>(you)</small>' : ''}${!p.bot && !pres.has(p.id) ? ' <small style="opacity:.5">offline</small>' : ''}</span>${host && p.id !== PID ? `<button data-kick="${p.id}">✕</button>` : ''}</div>`).join('');
  if (!(document.activeElement && document.activeElement.id === 'nm2')) $('lobJoin').innerHTML = inRoom ? '' : `<h3>Your name</h3><input type="text" id="nm2" maxlength="14" value="${esc(localStorage.getItem('nt_name') || '')}" placeholder="Spaghetti Legs"><div class="row" style="margin-top:8px"><button class="big mint center" id="bJoinRoom" style="flex:1" ${row.players.length >= 6 ? 'disabled' : ''}>Join this room</button></div>`;
  $('lobHostBtns').innerHTML = host ? `<button class="big ghost" id="bAddBot" ${row.players.length >= 6 ? 'disabled' : ''}>+ Bot</button><button class="big pink" id="bGo" ${row.players.length < 2 ? 'disabled' : ''}>Start ▶</button>` : (inRoom ? '<p class="note">Waiting for the host to start. Vote for an arena meanwhile!</p>' : '');
  $('varNote').textContent = host ? '' : '(host picks)';
  $('lobVariants').innerHTML = Object.entries(VARIANTS).map(([k, v]) => `<button class="chip variant ${row.variant === k ? 'on' : ''}" data-var="${k}" ${host ? '' : 'disabled'}>${v.icon} ${v.name}<small>${v.blurb}</small></button>`).join('');
  // votes per map
  const votes = {}; Object.entries(row.votes || {}).forEach(([pid, mid]) => { const i = row.players.findIndex(p => p.id === pid); if (i < 0) return; (votes[mid] = votes[mid] || []).push(COLORS[i % 6]); });
  renderMapGrid($('lobMaps'), (row.votes || {})[PID] || null, id => { if (!inRoom) return toast('Join the room to vote'); ON.room.act(r => { r.votes = r.votes || {}; r.votes[PID] = id; }); play.click(); }, votes);
  document.querySelectorAll('[data-kick]').forEach(b => b.onclick = () => ON.room.act(r => { r.players = r.players.filter(p => p.id !== b.dataset.kick); if (r.votes) delete r.votes[b.dataset.kick]; }));
  document.querySelectorAll('[data-var]').forEach(b => b.onclick = () => { if (host) ON.room.act(r => { r.variant = b.dataset.var; }); });
  if ($('bJoinRoom')) $('bJoinRoom').onclick = () => { const n = $('nm2').value.trim().slice(0, 14); if (!n) return toast('Type your name first'); localStorage.setItem('nt_name', n); ON.room.me.name = n; joinRoom(n); };
  if ($('bAddBot')) $('bAddBot').onclick = () => ON.room.act(r => { if (r.players.length >= 6) return false; const used = new Set(r.players.map(p => p.name)); const nm = BOT_NAMES.find(n => !used.has(n)) || 'Bot'; r.players.push({ id: 'B' + Math.random().toString(36).slice(2, 7), name: nm, bot: true }); });
  if ($('bGo')) $('bGo').onclick = () => { unlock(); hostStart(); };
}
function hostStart() {
  ON.room.act(r => {
    // drop humans who closed their tab while in the lobby so they do not haunt the match
    if (ON.present.length) { const pres = new Set(ON.present); r.players = r.players.filter(p => p.bot || p.id === PID || pres.has(p.id)); }
    if (r.players.length < 2) { toast('Need at least 2 noodles. Add a bot!'); return false; }
    const tally = {}; Object.entries(r.votes || {}).forEach(([pid, m]) => { if (r.players.some(p => p.id === pid)) tally[m] = (tally[m] || 0) + 1; });
    let best = Math.max(0, ...Object.values(tally)); let opts = Object.keys(tally).filter(k => tally[k] === best); if (!opts.length) opts = ['random'];
    let m = pick(opts); if (m === 'random') m = pick(MAPS).id;
    r.map = m; r.phase = 'play'; r.match = (r.match || 0) + 1; r.host = PID;
    r.roster = r.players.map((p, i) => ({ id: p.id, name: p.name, bot: !!p.bot, ci: i }));
  });
}

// ====================================================================== map grid + thumbnails
const thumbs = {}; let thumbQ = [], thumbBusy = false, thumbR = null;
function renderMapGrid(el, sel, onPick, votes) {
  const cards = [{ id: 'random', name: 'Random', blurb: 'Let fate pick. Fate has questionable taste.', icon: '🎲', size: '?' }].concat(MAPS);
  el.innerHTML = cards.map(m => `<button class="mapc ${sel === m.id ? 'on' : ''}" data-map="${m.id}">
    ${m.id === 'random' ? `<div class="th" style="display:flex;align-items:center;justify-content:center;font-size:54px">🎲</div>` : `<img class="th" data-thumb="${m.id}" alt="" ${thumbs[m.id] ? `src="${thumbs[m.id]}"` : ''}>`}
    <div class="nm"><span>${m.icon || ''} ${esc(m.name)}</span><span class="sz">${m.size}</span></div><div class="ds">${esc(m.blurb)}</div>
    ${votes && votes[m.id] ? `<div class="votes">${votes[m.id].map(c => `<i style="background:${c}"></i>`).join('')}</div>` : ''}</button>`).join('');
  el.querySelectorAll('[data-map]').forEach(b => b.onclick = () => onPick(b.dataset.map));
  for (const m of MAPS) if (!thumbs[m.id] && !thumbQ.includes(m.id)) thumbQ.push(m.id);
  pumpThumbs();
}
function pumpThumbs() {
  if (thumbBusy || !thumbQ.length) return; thumbBusy = true;
  setTimeout(() => {
    const id = thumbQ.shift();
    try { thumbs[id] = renderThumb(MAP_BY_ID[id]); document.querySelectorAll(`[data-thumb="${id}"]`).forEach(img => img.src = thumbs[id]); } catch (e) { console.warn('thumb', id, e); }
    thumbBusy = false; pumpThumbs();
  }, 30);
}
function renderThumb(m) {
  if (!thumbR) { thumbR = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); thumbR.setSize(320, 200, false); thumbR.outputColorSpace = THREE.SRGBColorSpace; }
  const w = new World(m); const v = buildVisuals(w, { shadows: false });
  const sc = new THREE.Scene(); sc.background = skyTexture(m); sc.add(v.group);
  if (v.extra.sea) sc.add(v.extra.sea.mesh);
  if (m.mech && m.mech.lava) { /* lava plane already in group */ }
  sc.add(new THREE.HemisphereLight(m.light.hemi[0], m.light.hemi[1], m.light.hemi[2] * 1.1));
  const dl = new THREE.DirectionalLight(m.light.sunC, m.light.sunI); dl.position.set(m.light.sun[0], m.light.sun[1], m.light.sun[2]); sc.add(dl);
  sc.add(new THREE.AmbientLight('#fff', 0.3));
  v.tick(1.5, 0.016);
  const [x0, z0, x1, z1] = m.bounds; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ext = Math.max(x1 - x0, (z1 - z0) * 1.4);
  const cam = new THREE.PerspectiveCamera(40, 1.6, 0.1, 400); cam.position.set(cx + ext * 0.35, ext * 0.85, cz + ext * 0.85); cam.lookAt(cx, -1, cz);
  thumbR.render(sc, cam); const url = thumbR.domElement.toDataURL('image/jpeg', 0.82);
  disposeGroup(v.group); return url;
}

// ====================================================================== screens
function showScreen(id) {
  for (const s of ['sHome', 'sSetup', 'sOnline', 'sLobby']) $(s).classList.toggle('hide', s !== id);
  if (id) { $('hud').classList.add('hide'); $('touch').classList.add('hide'); }
  setTopButtons();
}
function setTopButtons() {
  const playing = MODE !== 'demo' && (!!G || (MODE === 'online' && ON && ON.playing)) && $('sSetup').classList.contains('hide') && $('sLobby').classList.contains('hide') && $('sHome').classList.contains('hide');
  $('bHome').classList.toggle('hide', !playing);
  $('bPause').classList.toggle('hide', !(playing && (MODE === 'local' || MODE === 'solo')));
}
function goHome() {
  leaveOnline(); hideResult(); stopConfetti(); paused = false; $('ovPause').classList.add('hide');
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  showScreen('sHome'); stopMusic(); startDemo();
}
function startDemo() { leaveOnline(); MODE = 'demo'; paused = false; runDemo(); $('hud').classList.add('hide'); $('touch').classList.add('hide'); setTopButtons(); }
function startDemoBackground() { if (MODE === 'online' && ON && !ON.playing) runDemo(); }
function togglePause() { paused = !paused; $('ovPause').classList.toggle('hide', !paused); if (paused) $('bResume').focus({ preventScroll: true }); else closeSettings(); }
let setupMode = 'local';
function openSetup(mode) {
  setupMode = mode; hideResult(); showScreen('sSetup');
  if (MODE !== 'demo') startDemo();
  $('setupTitle').textContent = mode === 'local' ? '⌨️ Couch Clash' : '🤖 Solo vs Bots';
  $('setupKeys').innerHTML = mode === 'local' ? 'Player 1: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move, <kbd>F</kbd> dive. Player 2: <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> move, <kbd>L</kbd> dive. One keyboard, two noodles.' + (isTouch ? '<br><b>Heads up: Couch Clash needs a keyboard.</b>' : '') : (isTouch ? 'Drag the left side to run, tap DIVE to lunge.' : '<kbd>WASD</kbd> or arrows to run, <kbd>F</kbd>/<kbd>Space</kbd> to dive.');
  const maxBots = mode === 'local' ? 4 : 5, minBots = mode === 'local' ? 0 : 1;
  cfg.bots = clamp(+(localStorage.getItem('nt_bots_' + mode) ?? (mode === 'local' ? 0 : 3)), minBots, maxBots);
  const draw = () => {
    $('variants').innerHTML = Object.entries(VARIANTS).map(([k, v]) => `<button class="chip variant ${cfg.variant === k ? 'on' : ''}" data-v="${k}">${v.icon} ${v.name}<small>${v.blurb}</small></button>`).join('');
    $('botN').textContent = cfg.bots;
    $('brains').innerHTML = Object.entries(BRAINS).map(([k, v]) => `<button class="chip ${cfg.brain === k ? 'on' : ''}" data-b="${k}">${v.name}</button>`).join('');
    const total = cfg.bots + (mode === 'local' ? 2 : 1);
    $('mapNote').textContent = `${total} noodles. S maps suit 2 to 3, L maps suit 5 to 6.`;
    document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { cfg.variant = b.dataset.v; localStorage.setItem('nt_variant', cfg.variant); play.click(); draw(); });
    document.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { cfg.brain = b.dataset.b; localStorage.setItem('nt_brain', cfg.brain); play.click(); draw(); });
    renderMapGrid($('mapGrid'), cfg.map, id => { cfg.map = id; localStorage.setItem('nt_map', id); play.click(); draw(); });
  };
  $('botMinus').onclick = () => { cfg.bots = Math.max(minBots, cfg.bots - 1); localStorage.setItem('nt_bots_' + mode, cfg.bots); play.click(); draw(); };
  $('botPlus').onclick = () => { cfg.bots = Math.min(maxBots, cfg.bots + 1); localStorage.setItem('nt_bots_' + mode, cfg.bots); play.click(); draw(); };
  draw();
}
$('setupBack').onclick = () => { play.click(); showScreen('sHome'); };
$('bStart').onclick = () => { unlock(); play.click(); if (setupMode === 'local' && cfg.bots === 0 && cfg.variant === 'freeze') toast('Freeze Tag with 2 players is a pure chase. Add bots for rescues!'); startLocalMatch(setupMode, cfg); };
$('mLocal').onclick = () => { unlock(); play.click(); openSetup('local'); };
$('mSolo').onclick = () => { unlock(); play.click(); openSetup('solo'); };
$('mOnline').onclick = () => { unlock(); play.click(); showScreen('sOnline'); $('nm').value = localStorage.getItem('nt_name') || ''; };
$('mHelp').onclick = () => showHelp();
$('onBack').onclick = () => showScreen('sHome');
$('lobBack').onclick = async () => { if (ON && ON.row && ON.row.phase === 'lobby') { const r = ON.room; try { await r.act(row => { const n = row.players.length; row.players = row.players.filter(p => p.id !== PID); if (row.votes) delete row.votes[PID]; if (row.players.length === n) return false; if (row.host === PID) { const h = row.players.find(p => !p.bot); if (h) row.host = h.id; } }); } catch (e) { } } goHome(); };
const nameOk = () => { const n = $('nm').value.trim().slice(0, 14); if (!n) { toast('Type your name first'); $('nm').focus(); return null; } localStorage.setItem('nt_name', n); return n; };
$('bCreate').onclick = async () => {
  const n = nameOk(); if (!n) return; unlock(); $('bCreate').disabled = true;
  try {
    const code = NET.newCode();
    await NET.store.create(code, { g: 'noodletag', phase: 'lobby', host: PID, players: [{ id: PID, name: n }], variant: cfg.variant, votes: {}, match: 0, brain: 'normal' });
    await enterRoom(code);
  } catch (e) { console.warn(e); toast('Could not create a room. Are you online?'); }
  $('bCreate').disabled = false;
};
$('bJoin').onclick = () => { const n = nameOk(); if (!n) return; const code = NET.cleanCode($('codeIn').value); if (!code) return toast('That code looks wrong'); unlock(); enterRoom(code); };
$('bCopy').onclick = async () => { const link = location.href.split('#')[0] + '#room=' + ON.code; try { await navigator.clipboard.writeText(link); toast('Invite link copied!'); } catch (e) { prompt('Copy this link:', link); } };
$('bHome').onclick = () => { if (MODE === 'online') { if (confirm('Leave this online match?')) { goHome(); } return; } if (G && G.phase !== 'over' && !confirm('Quit this match?')) return; goHome(); };
$('bPause').onclick = () => togglePause();
$('bResume').onclick = () => togglePause();
$('bQuit').onclick = () => goHome();
$('bHelp').onclick = () => showHelp();
const muteIcon = () => { $('bMute').textContent = SFX.muted ? '🔇' : '🔊'; $('bMusic').style.opacity = SFX.music ? 1 : 0.45; };
$('bMute').onclick = () => { unlock(); setMuted(!SFX.muted); muteIcon(); play.click(); };
$('bMusic').onclick = () => { unlock(); setMusic(!SFX.music); muteIcon(); };
muteIcon();
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b) b.blur(); });
function showHelp() {
  $('helpBody').innerHTML = `<div class="row" style="justify-content:space-between"><h2>📜 How to play</h2><button class="tb" id="helpX">✕</button></div>
  <p>You are a noodle. Your legs are optional. Tag is serious business.</p>
  <h3>Controls</h3>
  <div class="keys"><div><b>Player 1</b><br><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> run<br><kbd>F</kbd> or <kbd>Space</kbd> dive</div><div><b>Player 2</b><br><kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> run<br><kbd>L</kbd> or <kbd>Right Shift</kbd> dive</div></div>
  <p>Solo and online: either set of keys works. On a phone, drag the left side to run and tap <b>DIVE</b>. <kbd>Esc</kbd> pauses local games, <kbd>O</kbd> opens settings (graphics, FPS counter, screen shake). No mouse needed anywhere: a touchpad tap works for menu buttons, and <kbd>Tab</kbd> + <kbd>Enter</kbd> works too.</p>
  <h3>The dive</h3><p>Diving lunges you forward and tags from farther away, but you faceplant for a moment after. Miss and you are a sitting noodle. You can dive once in midair to cross gaps.</p>
  <h3>Modes</h3>
  <ul><li><b>🏃 Classic Tag</b>: the It noodle glows red. Touch someone to pass it. No tag-backs for ${NO_TAG_BACK} seconds. When the clock hits zero, whoever spent the least time as It wins the round.</li>
  <li><b>💣 Hot Potato</b>: tag to pass the bomb. When the fuse runs out the holder explodes and is out. Last noodle standing wins.</li>
  <li><b>🧊 Freeze Tag</b>: It freezes runners on touch. Runners thaw frozen buddies by touching them, and ice melts on its own after ${FREEZE_MELT} seconds. Freeze everyone at once before time runs out to win, otherwise the runners take it.</li></ul>
  <p>Matches are best of 5: first to 3 round stars wins.</p>
  <h3>Arenas</h3><p>${MAPS.length} hand-built arenas, each with its own trick: spinning floors, ice, trampolines, conveyor belts, a rocking pirate ship, sinking lava stones, portals, low gravity, wind and more. Falling off or touching lava sends you back to a spawn point, dazed.</p>
  <ul style="columns:2;font-size:13px">${MAPS.map(m => `<li><b>${m.icon} ${esc(m.name)}</b>: ${esc(m.sig)}</li>`).join('')}</ul>`;
  $('ovHelp').classList.remove('hide'); $('helpX').onclick = () => $('ovHelp').classList.add('hide');
}
// settings: graphics quality, fps counter, screen shake (all saved in localStorage)
function showSettings() {
  const chip = (grp, val, cur, label, tip) => `<button class="chip${val === cur ? ' on' : ''}" data-${grp}="${val}" title="${tip || ''}">${label}</button>`;
  const q = GFX.mode;
  $('setBody').innerHTML = `<div class="row" style="justify-content:space-between"><h2>⚙️ Settings</h2><button class="tb" id="setX">✕</button></div>
  <h3>Graphics</h3>
  <div class="chips">${chip('q', 'auto', q, 'Auto', 'Watches your frame rate and adjusts')}${chip('q', 'low', q, 'Low', 'For school laptops and potatoes')}${chip('q', 'medium', q, 'Medium')}${chip('q', 'high', q, 'High', 'Sharp shadows, full resolution')}</div>
  <p class="note">Auto starts sharp and steps resolution, shadows and particles down if your frame rate dips under 50, then back up when it can. Low skips real shadows and renders a little below native resolution. ${q === 'auto' ? 'Auto is at level ' + (GFX.tier + 1) + ' of 6 right now.' : ''}</p>
  <div class="setrow"><b>Show FPS counter</b><span class="chips">${chip('fps', '1', GFX.fps ? '1' : '0', 'On')}${chip('fps', '0', GFX.fps ? '1' : '0', 'Off')}</span></div>
  <div class="setrow"><b>Screen shake</b><span class="chips">${chip('sh', '1', GFX.shake ? '1' : '0', 'On')}${chip('sh', '0', GFX.shake ? '1' : '0', 'Off')}</span></div>
  <p class="note">Keyboard: <kbd>O</kbd> opens this panel, <kbd>Tab</kbd> and <kbd>Enter</kbd> pick options, <kbd>Esc</kbd> closes it.</p>`;
  const ov = $('ovSet'); ov.classList.remove('hide');
  $('setX').onclick = closeSettings;
  ov.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { setGfxMode(b.dataset.q); showSettings(); });
  ov.querySelectorAll('[data-fps]').forEach(b => b.onclick = () => { GFX.fps = b.dataset.fps === '1'; localStorage.setItem('nt_fps', GFX.fps ? '1' : '0'); $('fps').classList.toggle('hide', !GFX.fps); if (GFX.fps) $('fps').textContent = 'measuring...'; showSettings(); });
  ov.querySelectorAll('[data-sh]').forEach(b => b.onclick = () => { GFX.shake = b.dataset.sh === '1'; localStorage.setItem('nt_shake', GFX.shake ? '1' : '0'); showSettings(); });
  const f = ov.querySelector('.chip.on'); if (f) f.focus({ preventScroll: true });
}
function closeSettings() { $('ovSet').classList.add('hide'); }
function setGfxMode(m) { if (m === 'auto' && GFX.mode !== 'auto') { GFX.tier = 4; FPS.block = {}; FPS.fails = {}; FPS.floor = 0; FPS.probe = null; FPS.useless = 0; } GFX.mode = m; localStorage.setItem('nt_gfx', m); applyQuality(); }
$('bSet').onclick = () => showSettings();
$('bPauseSet').onclick = () => showSettings();
$('ovSet').addEventListener('click', e => { if (e.target === $('ovSet')) closeSettings(); });
FPS.el = $('fps'); $('fps').classList.toggle('hide', !GFX.fps);
$('ovHelp').addEventListener('click', e => { if (e.target === $('ovHelp')) $('ovHelp').classList.add('hide'); });
let toastT = null;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }

// ====================================================================== boot
function boot() {
  $('loading').remove();
  const hm = location.hash.match(/room=([A-Za-z0-9]+)/) || location.hash.match(/^#([A-Za-z0-9]{4,12})$/);
  startDemo();
  if (hm) { const code = NET.cleanCode(hm[1]); if (code) { enterRoom(code); } else showScreen('sHome'); }
  else showScreen('sHome');
  requestAnimationFrame(frame);
}
addEventListener('hashchange', () => { const hm = location.hash.match(/room=([A-Za-z0-9]+)/); if (hm) { const code = NET.cleanCode(hm[1]); if (code && (!ON || ON.code !== code)) enterRoom(code); } });
boot();

// test hooks
window.__frame = t => frame(t);
window.__nt = {
  get G() { return G; }, get chars() { return chars; }, get world() { return world; }, get map() { return map; }, get MODE() { return MODE; }, get ON() { return ON; }, get mapT() { return mapT; },
  get renderer() { return renderer; }, scene, GFX, FPS, applyQuality, setTier, FX, fixedStep,
  perf() { const p = PERF.snapshot(); return { extra: { cpu: +(p.sim + p.vis + p.ren).toFixed(2), sim: +p.sim.toFixed(2), vis: +p.vis.toFixed(2), ren: +p.ren.toFixed(2), calls: Math.round(p.calls), tris: Math.round(p.tris), tier: GFX.tier, pr: renderer.getPixelRatio() } }; }, perfReset() { PERF.reset(); PERF._s = null; },
  MAPS, startLocalMatch, loadMap, keys, pressed, renderThumb, setScale(k) { timeScale = k; }, STATS, readInput, PID, leaveOnline,
  botMatch(mapId, n = 6, variant = 'classic', brain = 'menace') {
    leaveOnline(); MODE = 'solo'; paused = false; loadMap(mapId); clearChars(); hideResult();
    const roster = []; for (let i = 0; i < n; i++) roster.push({ id: 'B' + i, name: BOT_NAMES[i], ci: i, bot: true, brain });
    for (const r of roster) chars.set(r.id, new Char(Object.assign({ owned: true }, r)));
    newMatch({ variant, map: mapId, roster }); showScreen(null); $('hud').classList.remove('hide');
  },
  sim(sec, step = 1 / 30, fastPost = true) { const n = Math.round(sec / step); for (let i = 0; i < n; i++) { simUpdate(step); if (fastPost && G && G.phase === 'post') G.pt = Math.min(G.pt, 0.5); } },
  resetStats() { for (const k in STATS) STATS[k] = 0; STATS.dlog = []; for (const c of chars.values()) { c.deaths = 0; if (c.brain) c.brain.stuck = 0; } },
};
