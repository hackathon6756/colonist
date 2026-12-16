// Hide & Hue: main game. Fixed-step sim, keyboard-only controls, rounds, bots, online.
import * as THREE from './three.module.min.js';
import { World } from './world.js';
import { MAPS, MAP_BY_ID } from './maps.js';
import { Blok, PANELS, PANEL_COST, POSES } from './blok.js';
import { camoRating, findSpots, findWaypoints, skySwatch, planSpot, HiderBrain, SeekerBrain, SKILL } from './bots.js';
import { Sfx } from './audio.js';
import { Room, newRoomCode, cleanCode, MAX_PLAYERS } from './net.js';
import { rng } from './textures.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const fmt = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const BOT_NAMES = ['Gouache', 'Umber', 'Sienna', 'Teal Deal', 'Smudge', 'Swatch', 'Bristle', 'Ochre', 'Mauve', 'Taupe', 'Primer', 'Matte', 'Glossy', 'Drip'];
const ACCENTS = ['#c8643b', '#2f7f7a', '#e0a93b', '#2d3a5c', '#e0897e', '#6e4a7e', '#5f9e5a', '#9b4b37'];
const SIM_DT = 1 / 60;
const sfx = new Sfx();

// ------------------------------------------------------------------ settings
const SET = {
  gfx: ['auto', 'low', 'high'].includes(localStorage.getItem('bi_gfx')) ? localStorage.getItem('bi_gfx') : 'auto',
  fps: localStorage.getItem('bi_fps') === '1', turn: +(localStorage.getItem('bi_turn') || 1) || 1, inv: localStorage.getItem('bi_inv') === '1',
  name: localStorage.getItem('bi_name') || ('Blok' + Math.floor(100 + Math.random() * 900)),
  solo: Object.assign({ map: 'alley', role: 'rotate', bots: 5, skill: 'sharp', hide: 40, seek: 150, rounds: 4 }, JSON.parse(localStorage.getItem('bi_solo') || '{}')),
};
localStorage.setItem('bi_name', SET.name);
let MY_ID = sessionStorage.getItem('bi_id'); if (!MY_ID) { MY_ID = 'p' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('bi_id', MY_ID); }

// ------------------------------------------------------------------ renderer + quality
const TIERS = [{ pr: 0.55, sh: 0 }, { pr: 0.7, sh: 0 }, { pr: 0.85, sh: 0 }, { pr: 1, sh: 0 }, { pr: 1, sh: 1024 }, { pr: 1.25, sh: 2048 }];
const GFX = { tier: clamp(+(localStorage.getItem('bi_tier') ?? 4), 0, 5), cur: null, shadows: false };
let canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 400);
const hemi = new THREE.HemisphereLight('#fff', '#888', 1.4); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff', 2); scene.add(sun); scene.add(sun.target);
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
const amb = new THREE.AmbientLight('#fff', 0.2); scene.add(amb);
function wanted() { if (SET.gfx === 'low') return { pr: 0.8, sh: 0 }; if (SET.gfx === 'high') return { pr: 1.5, sh: 2048 }; return TIERS[GFX.tier]; }
function applyQuality() {
  const q = wanted(), dpr = devicePixelRatio || 1;
  const pr = q.pr < 1 ? q.pr * Math.min(1, dpr) : Math.min(dpr, q.pr);
  const c = GFX.cur || {};
  if (c.pr !== pr) { renderer.setPixelRatio(pr); resize(); }
  if (c.sh !== q.sh) {
    GFX.shadows = q.sh > 0; renderer.shadowMap.enabled = GFX.shadows; sun.castShadow = GFX.shadows;
    if (q.sh) { sun.shadow.mapSize.set(q.sh, q.sh); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    for (const b of G.bodies.values()) b.blok.setShadowMode(GFX.shadows);
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  }
  GFX.cur = { pr, sh: q.sh }; FPS.reset();
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
const FPS = {
  frames: 0, acc: 0, low: 0, high: 0, block: {}, last: 60,
  reset() { this.frames = 0; this.acc = 0; },
  tick(ms) {
    if (ms > 250) { this.reset(); return; }
    this.frames++; this.acc += ms; if (this.acc < 2000) return;
    const fps = this.frames * 1000 / this.acc; this.last = fps; this.reset();
    if (SET.fps) $('fps').textContent = `${fps.toFixed(0)} fps | ${SET.gfx === 'auto' ? 'Auto ' + (GFX.tier + 1) + '/6' : SET.gfx} | ${renderer.info.render.calls} draws`;
    if (SET.gfx !== 'auto' || document.hidden) return;
    if (fps < 48) { this.low += fps < 35 ? 2 : 1; this.high = 0; } else { this.low = 0; this.high = fps > 57 ? this.high + 1 : 0; }
    const now = performance.now();
    if (this.low >= 2 && GFX.tier > 0) { this.low = 0; this.block[GFX.tier] = now + 120000; setTier(GFX.tier - 1); }
    else if (this.high >= 4 && GFX.tier < TIERS.length - 1 && !((this.block[GFX.tier + 1] || 0) > now)) { this.high = 0; setTier(GFX.tier + 1); }
  },
};
function setTier(t) { GFX.tier = t; localStorage.setItem('bi_tier', String(t)); applyQuality(); }

// sky dome
const skyGeo = new THREE.SphereGeometry(300, 24, 12);
const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
const sky = new THREE.Mesh(skyGeo, skyMat); sky.renderOrder = -1; scene.add(sky);
function paintSky(top, bot) {
  const p = skyGeo.attributes.position, cols = [], a = new THREE.Color(top), b = new THREE.Color(bot), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 300; c.copy(b).lerp(a, clamp(y * 1.6, 0, 1)); cols.push(c.r, c.g, c.b); }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
}

// ------------------------------------------------------------------ fx: footprints + paint particles
const FP_MAX = 260;
const fpTex = (() => { // a soft little Blok boot print: sole + heel, feathered edges
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 64; const x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.filter = 'blur(1.2px)';
  x.beginPath(); x.ellipse(16, 22, 11, 17, 0, 0, 7); x.fill();
  x.beginPath(); x.ellipse(16, 50, 8, 9, 0, 0, 7); x.fill();
  x.filter = 'none'; x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 4; i++) x.fillRect(6, 10 + i * 7, 20, 2);
  const t = new THREE.CanvasTexture(cv); return t;
})();
const fpMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.15, 0.27), new THREE.MeshBasicMaterial({ color: '#2e2620', alphaMap: fpTex, transparent: true, opacity: 0.42, depthWrite: false }), FP_MAX);
fpMesh.geometry.rotateX(-Math.PI / 2); fpMesh.frustumCulled = false; fpMesh.renderOrder = 2; scene.add(fpMesh);
const fps_ = []; let fpHead = 0;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _e = new THREE.Euler();
for (let i = 0; i < FP_MAX; i++) { fps_.push({ t: -99, x: 0, y: 0, z: 0, yaw: 0 }); fpMesh.setMatrixAt(i, _m4.makeScale(0, 0, 0)); }
function addFootprint(x, y, z, yaw) { const f = fps_[fpHead]; fpHead = (fpHead + 1) % FP_MAX; f.t = G.time; f.x = x; f.y = y; f.z = z; f.yaw = yaw; G.footprints.push(f); if (G.footprints.length > 60) G.footprints.shift(); }
function updateFootprints() {
  for (let i = 0; i < FP_MAX; i++) {
    const f = fps_[i], age = G.time - f.t;
    if (age > 10 || age < 0) { _s.set(0, 0, 0); }
    else { const k = age < 7 ? 1 : 1 - (age - 7) / 3; _s.set(k, 1, k); }
    _q.setFromEuler(_e.set(0, f.yaw, 0)); _v.set(f.x, f.y + 0.02, f.z); fpMesh.setMatrixAt(i, _m4.compose(_v, _q, _s));
  }
  fpMesh.instanceMatrix.needsUpdate = true;
}
const PT_MAX = 400;
const ptMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.05, 0), new THREE.MeshLambertMaterial({ color: '#fff' }), PT_MAX);
ptMesh.frustumCulled = false; scene.add(ptMesh);
const pts = []; let ptHead = 0; const _c = new THREE.Color();
for (let i = 0; i < PT_MAX; i++) { pts.push({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1 }); ptMesh.setMatrixAt(i, _m4.makeScale(0, 0, 0)); ptMesh.setColorAt(i, _c.set('#fff')); }
function burst(x, y, z, colors, n = 14, spd = 2.5, size = 1) {
  for (let i = 0; i < n; i++) {
    const p = pts[ptHead]; ptHead = (ptHead + 1) % PT_MAX;
    p.life = 0.5 + Math.random() * 0.5; p.p.set(x, y, z); p.v.set((Math.random() - 0.5) * spd, Math.random() * spd, (Math.random() - 0.5) * spd); p.s = size * (0.6 + Math.random() * 0.9);
    ptMesh.setColorAt((ptHead + PT_MAX - 1) % PT_MAX, _c.set(colors[i % colors.length]));
  }
  ptMesh.instanceColor.needsUpdate = true;
}
function updateParticles(dt) {
  for (let i = 0; i < PT_MAX; i++) {
    const p = pts[i];
    if (p.life <= 0) { ptMesh.setMatrixAt(i, _m4.makeScale(0, 0, 0)); continue; }
    p.life -= dt; p.v.y -= 9 * dt; p.p.addScaledVector(p.v, dt); if (p.p.y < 0.02) { p.p.y = 0.02; p.v.set(0, 0, 0); }
    const s = Math.max(0, Math.min(1, p.life * 3)) * p.s; ptMesh.setMatrixAt(i, _m4.compose(p.p, _q.identity(), _s.set(s, s, s)));
  }
  ptMesh.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------ game state
const G = {
  mode: null, phase: 'menu', mapId: null, round: 0, world: null, spots: [], sky: null,
  bodies: new Map(), roster: [], time: 0, phaseEnd: 0, takenSpots: [], claimed: new Map(), noises: [], footprints: [],
  cfg: null, me: MY_ID, net: null, paused: false, lastRS: null, hostMode: false, attract: true, res: null,
  phaseLeft() { return Math.max(0, this.phaseEnd - this.time); },
};
let mapGroup = null, backdrop = null;
function loadMap(id) {
  if (G.mapId === id && G.world) return;
  if (mapGroup) { scene.remove(mapGroup); mapGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  if (G.world) { for (const sw of G.world.swatches) { if (sw.tex) sw.tex.dispose(); if (sw.mat) sw.mat.dispose(); } swURL.clear(); }
  if (backdrop) { scene.remove(backdrop); backdrop.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); backdrop = null; }
  const def = MAP_BY_ID[id] || MAPS[0];
  const B = def.make();
  const W = new World(B, renderer);
  G.world = W; G.mapId = def.id; mapGroup = W.group; scene.add(mapGroup);
  const env = B.env;
  if (env.outdoor) { sky.visible = true; paintSky(env.skyTop, env.skyBot); scene.background = new THREE.Color(env.skyBot); G.sky = skySwatch(env.skyTop); }
  else { sky.visible = false; scene.background = new THREE.Color(env.bg || env.fog); G.sky = skySwatch(env.bg || env.fog); }
  scene.fog = new THREE.Fog(env.fog, env.fogNear, env.fogFar);
  hemi.color.set(env.hemiTop); hemi.groundColor.set(env.hemiBot); hemi.intensity = env.hemiI;
  sun.color.set(env.sunCol); sun.intensity = env.sunI; amb.intensity = env.amb;
  G.sunDir = new THREE.Vector3(...env.sun).normalize();
  const [bx0, bz0, bx1, bz1] = B.bounds; const span = Math.max(bx1 - bx0, bz1 - bz0);
  const sc = sun.shadow.camera; sc.left = -span * 0.6; sc.right = span * 0.6; sc.top = span * 0.6; sc.bottom = -span * 0.6; sc.near = 1; sc.far = 120; sc.updateProjectionMatrix();
  sun.position.set(G.sunDir.x * 60, G.sunDir.y * 60, G.sunDir.z * 60); sun.target.position.set(0, 0, 0);
  if (env.outdoor) buildBackdrop(def.id, B);
  G.spots = findSpots(W, rng(7)); G.waypoints = findWaypoints(W);
  clearBodies(); if (G.attract) spawnDemo();
}
function buildBackdrop(id, B) {
  // distant painted silhouettes outside the play area: rooftops for the alley, trees and houses for the garden
  const g = new THREE.Group(); const R = rng(99);
  const [x0, z0, x1, z1] = B.bounds;
  const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
  if (id === 'alley') {
    const cols = ['#b58f78', '#9d7a6a', '#c7a98c', '#8a6f63', '#a8908a'];
    for (let i = 0; i < 40; i++) {
      const side = i % 2 ? 1 : -1, w = 6 + R() * 8, h = 13 + R() * 16, d = 6 + R() * 6;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(cols[i % cols.length]));
      m.position.set(side * (20 + R() * 14), h / 2, -40 + (i / 40) * 80 + R() * 4); g.add(m);
    }
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(10, 14 + R() * 10, 6), mat(cols[i % 5])); m.position.set(-30 + i * 9, 8, (i % 2 ? 1 : -1) * 34); g.add(m); }
  } else {
    const greens = ['#6f8f55', '#5d7d4a', '#82a062', '#4e6e44'];
    for (let i = 0; i < 46; i++) {
      const a = i / 46 * Math.PI * 2, r = 30 + R() * 12;
      const m = new THREE.Mesh(new THREE.SphereGeometry(3 + R() * 3, 8, 6), mat(greens[i % 4]));
      m.position.set(Math.cos(a) * r, 3 + R() * 4, Math.sin(a) * r); m.scale.y = 1.2 + R() * 0.5; g.add(m);
    }
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(9, 7, 8), mat(['#d9c3a5', '#b9cbd3', '#e3d2bd'][i % 3])); m.position.set(-28 + i * 11, 3.5, -30 - R() * 6); g.add(m); const r = new THREE.Mesh(new THREE.ConeGeometry(7, 4, 4), mat('#7a5048')); r.rotation.y = Math.PI / 4; r.position.set(m.position.x, 9, m.position.z); g.add(r); }
  }
  // merge the silhouettes into one mesh per color (a few draw calls instead of ~50)
  const byCol = new Map();
  for (const o of g.children) {
    o.updateMatrix(); const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); geo.applyMatrix4(o.matrix);
    const k = '#' + o.material.color.getHexString(); if (!byCol.has(k)) byCol.set(k, []); byCol.get(k).push(geo);
    o.geometry.dispose(); o.material.dispose();
  }
  const out = new THREE.Group();
  for (const [col, geos] of byCol) {
    let n = 0; for (const q of geos) n += q.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
    for (const q of geos) { pos.set(q.attributes.position.array, o * 3); nor.set(q.attributes.normal.array, o * 3); o += q.attributes.position.count; q.dispose(); }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); mg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); mg.computeBoundingSphere();
    const m = new THREE.Mesh(mg, mat(col)); m.matrixAutoUpdate = false; out.add(m);
  }
  backdrop = out; scene.add(out);
}

// ------------------------------------------------------------------ bodies
function spawnDemo() {
  // a few posed Bloks for the title screen: some painted perfectly, one still in primer
  const W = G.world, R = rng(3), hero = W.B.hero;
  if (hero) {
    hero.bloks.forEach(([x, z, yaw, pose, paint], k) => {
      const b = makeBody({ id: 'demo' + k, name: '', role: 'hider' }); b.ctrl = 'demo'; b.pose = pose;
      b.p.x = b.pp.x = x; b.p.z = b.pp.z = z; b.p.y = b.pp.y = W.groundAt(x, z, 0.3, 2); b.yaw = yaw;
      if (paint) { b.panels = planSpot(W, G.sky, { x, y: b.p.y, z, yaw, pose }, 0).plan; b.blok.setPanels(b.panels); }
    });
    return;
  }
  for (let k = 0; k < 4 && G.spots.length; k++) {
    const s = G.spots[Math.floor(R() * G.spots.length)];
    const b = makeBody({ id: 'demo' + k, name: '', role: 'hider' }); b.ctrl = 'demo'; b.pose = s.pose;
    b.p.x = b.pp.x = s.x; b.p.z = b.pp.z = s.z; b.p.y = b.pp.y = s.y; b.yaw = s.yaw;
    if (k) { b.panels = planSpot(W, G.sky, s, 0).plan; b.blok.setPanels(b.panels); }
  }
}
function makeBody(e) {
  const blok = new Blok(); blok.setSwatches(G.world.swatches); scene.add(blok.root);
  const b = {
    id: e.id, name: e.name, bot: !!e.bot, role: e.role, blok, p: { x: 0, y: 0, z: 0 }, pp: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 },
    yaw: 0, yawTarget: 0, ground: true, pose: 0, panels: [0, 0, 0, 0, 0, 0, 0], paint: 100, brush: 0, sel: 1, speed: 0, sneak: false,
    eyesOn: 0, caught: false, ctrl: 'net', inp: { x: 0, z: 0, jump: false, sneak: false, face: false }, nb: [], spotCd: 0, misses: 0, stamina: 1,
    stepAcc: 0, foot: 0, lastTaunt: -99, actT: 0, brain: null, accent: e.accent || '#c8643b',
  };
  blok.setSeeker(b.role === 'seeker'); blok.setShadowMode(GFX.shadows);
  G.bodies.set(b.id, b);
  return b;
}
function clearBodies() { for (const b of G.bodies.values()) scene.remove(b.blok.root); G.bodies.clear(); }
function rosterOf(id) { return G.roster.find(r => r.id === id); }
function me() { return G.bodies.get(G.me); }
function isHost() { return G.mode === 'solo' || (G.net && G.net.room && G.net.hostReady && G.net.room.isHost); }
function setBodyRole(b, role) { b.role = role; b.blok.setSeeker(role === 'seeker'); }

// ------------------------------------------------------------------ input
const keys = new Set(); const pressed = new Set();
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyF', 'KeyR', 'KeyV', 'KeyZ', 'KeyX', 'KeyJ', 'KeyB', 'KeyC', 'KeyT', 'Space', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']);
function inGame() { return ['hide', 'seek', 'results'].includes(G.phase) && !G.paused && $('results').classList.contains('hide'); }
addEventListener('keydown', e => {
  sfx.unlock();
  if (e.target && e.target.tagName === 'INPUT') { if (e.code === 'Escape') e.target.blur(); return; }
  if (e.code === 'Escape') { e.preventDefault(); onEscape(); return; }
  if (inGame() && G.phase !== 'results') {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
    if (e.code === 'Tab') showScore(true);
    return;
  }
  // results screen: Enter = next round / play again (host), even before a button has focus. Space does nothing here on purpose.
  if (e.code === 'Enter' && !$('results').classList.contains('hide') && (!document.activeElement || document.activeElement === document.body) && performance.now() - resShownAt > 1500) {
    const nb = $('bNext') || $('bAgain'); if (nb) { e.preventDefault(); nb.click(); } return;
  }
  menuNav(e);
}, true);
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Tab') showScore(false); });
addEventListener('blur', () => { keys.clear(); showScore(false); });
const K = (...c) => c.some(k => keys.has(k));
const P = (...c) => { let r = false; for (const k of c) if (pressed.has(k)) r = true; return r; };
// arrow-key / tab navigation across the visible menu
function menuNav(e) {
  const scr = visibleScreen(); if (!scr) return;
  if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return;
  if (document.activeElement && document.activeElement.tagName === 'INPUT' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) return;
  const els = [...scr.querySelectorAll('button:not(:disabled), a[href], input')].filter(x => x.offsetParent !== null);
  if (!els.length) return; e.preventDefault();
  const cur = document.activeElement; const i = els.indexOf(cur);
  if (i < 0) { els[0].focus(); return; }
  // spatial: nearest element in the arrow's direction (grids of chips and map cards work like a TV remote)
  const r0 = cur.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
  const dx = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0, dy = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
  let best = null, bs = 1e9;
  for (const el of els) {
    if (el === cur) continue;
    const r = el.getBoundingClientRect(), ex = r.left + r.width / 2, ey = r.top + r.height / 2;
    // gap along the arrow direction, measured edge to edge so wide buttons are not skipped
    const along = dx ? (dx > 0 ? r.left - r0.right : r0.left - r.right) : (dy > 0 ? r.top - r0.bottom : r0.top - r.bottom);
    const centerAlong = dx ? (ex - cx) * dx : (ey - cy) * dy;
    if (centerAlong <= 4 || along < -r0.height * 0.5) continue;
    const off = dx ? Math.max(0, Math.max(r.top, r0.top) - Math.min(r.bottom, r0.bottom)) : Math.max(0, Math.max(r.left, r0.left) - Math.min(r.right, r0.right));
    const score = Math.max(0, along) + off * 3 + (dx ? Math.abs(ey - cy) : Math.abs(ex - cx)) * 0.15;
    if (score < bs) { bs = score; best = el; }
  }
  if (!best && dy) { // nothing further that way: scroll long pages (How to play) instead of wrapping
    for (const el of [scr.querySelector('.sheet'), scr]) {
      if (!el || el.scrollHeight <= el.clientHeight + 2) continue;
      const before = el.scrollTop; el.scrollBy(0, dy * 180);
      if (el.scrollTop !== before) return;
    }
  }
  if (!best) { const d = dx + dy > 0 ? 1 : -1; best = els[(i + d + els.length) % els.length]; }
  best.focus(); best.scrollIntoView && best.scrollIntoView({ block: 'nearest' });
}
function visibleScreen() { for (const id of ['pause', 'results', 'settings', 'how', 'solo', 'online', 'menu']) if (!$(id).classList.contains('hide')) return $(id); return null; }

// ------------------------------------------------------------------ camera
const CAM = { yaw: 0, pitch: 0.32, dist: 3.4, x: 0, y: 2, z: 5, flip: 0, follow: null };
function updateCamera(dt) {
  if (CAM.freeze) return;
  const m = me();
  const turn = (K('KeyQ', 'ArrowLeft') ? 1 : 0) - (K('KeyE', 'ArrowRight') ? 1 : 0);
  const look = (K('ArrowUp') ? 1 : 0) - (K('ArrowDown') ? 1 : 0);
  const playing = inGame() && G.phase !== 'results';
  if (playing) { CAM.yaw += turn * dt * 2.3 * SET.turn; CAM.pitch = clamp(CAM.pitch - look * dt * 1.4 * (SET.inv ? -1 : 1), -0.9, 1.1); }
  if (G.attract && G.world && G.world.B.hero) {
    const h = G.world.B.hero, t = performance.now() / 1000;
    camera.position.set(h.cam[0] + Math.sin(t * 0.13) * 0.8, h.cam[1] + Math.sin(t * 0.21) * 0.15, h.cam[2] + Math.sin(t * 0.09) * 0.6); camera.lookAt(h.look[0], h.look[1], h.look[2]); return;
  }
  if (G.attract || !G.world) { // slow orbit over the map
    const t = performance.now() / 1000 * 0.05; const [x0, z0, x1, z1] = G.world ? G.world.B.bounds : [-10, -10, 10, 10];
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) * 0.36, rz = (z1 - z0) * 0.36;
    const top = G.world && !G.world.env.outdoor ? 3.4 : 6.5;
    camera.position.set(cx + Math.cos(t) * rx, top + Math.sin(t * 0.7) * 0.6, cz + Math.sin(t) * rz); camera.lookAt(cx - Math.cos(t) * rx * 0.3, 0.8, cz - Math.sin(t) * rz * 0.3); return;
  }
  let tgt = m && !m.caught && m.role !== 'spec' ? m : null;
  if (!tgt) { // spectate
    const list = [...G.bodies.values()].filter(b => !b.caught);
    if (CAM.cycle || !CAM.follow || !G.bodies.get(CAM.follow) || G.bodies.get(CAM.follow).caught) { const i = list.findIndex(b => b.id === CAM.follow); const n = list[(i + (CAM.cycle || 1) + list.length) % list.length]; CAM.follow = n ? n.id : null; CAM.cycle = 0; }
    tgt = G.bodies.get(CAM.follow);
    if (!tgt) return;
  }
  const blind = G.phase === 'hide' && tgt.role === 'seeker' && tgt === m;
  if (tgt.role === 'seeker' && tgt === m && !blind) {
    // first person
    const ey = tgt.pp.y + 1.48;
    camera.position.set(tgt.pp.x + Math.sin(CAM.yaw) * 0.12, ey, tgt.pp.z + Math.cos(CAM.yaw) * 0.12);
    _v.set(Math.sin(CAM.yaw) * Math.cos(CAM.pitch - 0.3), -Math.sin(CAM.pitch - 0.3), Math.cos(CAM.yaw) * Math.cos(CAM.pitch - 0.3));
    camera.lookAt(camera.position.x + _v.x, camera.position.y + _v.y, camera.position.z + _v.z);
    tgt.blok.root.visible = false;
    return;
  }
  // third person orbit with wall collision
  const pose = POSES[tgt.pose], low = tgt.speed > 0.3 ? 1 : pose.h / 1.62;
  CAM.flip = lerp(CAM.flip, 0, 0);
  const ty = tgt.pp.y + 0.6 + 0.75 * low, yaw = CAM.yaw;
  const dist = CAM.dist * (0.75 + 0.25 * low) * (camera.aspect < 1 ? 1.35 : 1);
  // boxed in (crouched behind a crate, in a corner)? tilt the camera up until it has room instead of clipping into props
  let pitch = CAM.pitch, dx = 0, dy = 0, dz = 0, d = dist, bestD = -1;
  for (const add of [0, 0.35, 0.7, 1.0]) {
    const pt = Math.min(1.3, CAM.pitch + add);
    const ex = -Math.sin(yaw) * Math.cos(pt), ey = Math.sin(pt), ez = -Math.cos(yaw) * Math.cos(pt);
    const hit = G.world.raycast(tgt.pp.x, ty, tgt.pp.z, ex, ey, ez, dist + 0.3);
    const dd = hit ? Math.max(0.5, hit.t - 0.3) : dist;
    if (dd > bestD + 0.25) { bestD = dd; pitch = pt; dx = ex; dy = ey; dz = ez; d = dd; }
    if (dd >= Math.min(dist, 1.6)) break;
  }
  CAM.camPitch = lerp(CAM.camPitch ?? pitch, pitch, 1 - Math.exp(-dt * 6));
  if (Math.abs(CAM.camPitch - pitch) > 0.02) { // ease toward the chosen pitch, re-testing the eased ray
    const pt = CAM.camPitch, ex = -Math.sin(yaw) * Math.cos(pt), ey = Math.sin(pt), ez = -Math.cos(yaw) * Math.cos(pt);
    const hit = G.world.raycast(tgt.pp.x, ty, tgt.pp.z, ex, ey, ez, dist + 0.3);
    dx = ex; dy = ey; dz = ez; d = hit ? Math.max(0.5, hit.t - 0.3) : dist;
  }
  const k = 1 - Math.exp(-dt * 12);
  CAM.x = lerp(CAM.x, tgt.pp.x + dx * d, k); CAM.y = lerp(CAM.y, ty + dy * d, k); CAM.z = lerp(CAM.z, tgt.pp.z + dz * d, k);
  if (Math.hypot(CAM.x - tgt.pp.x, CAM.z - tgt.pp.z) > dist + 2) { CAM.x = tgt.pp.x + dx * d; CAM.y = ty + dy * d; CAM.z = tgt.pp.z + dz * d; }
  camera.position.set(CAM.x, CAM.y, CAM.z); camera.lookAt(tgt.pp.x, ty, tgt.pp.z);
}
function camFwd(out) { camera.getWorldDirection(out); return out; }

// ------------------------------------------------------------------ local player actions
function sampleRay(b, mode) {
  const w = G.world; const oy = b.p.y + (POSES[b.pose].h > 1 ? 1.0 : 0.35);
  if (mode === 'floor') return w.raycast(b.p.x, b.p.y + 0.3, b.p.z, 0, -1, 0, 1.2);
  if (mode === 'back') { const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw); return w.raycast(b.p.x, oy, b.p.z, fx, 0, fz, 1.6) || w.raycast(b.p.x, b.p.y + 0.4, b.p.z, fx, 0, fz, 1.6); }
  camFwd(_v2);
  // eyedropper: from the chest along the camera direction (a little flattened so the floor is not always hit)
  const dy = clamp(_v2.y, -0.8, 0.6); const n = Math.hypot(_v2.x, dy, _v2.z);
  return w.raycast(b.p.x, oy, b.p.z, _v2.x / n, dy / n, _v2.z / n, 3.2);
}
function doSample(b, mode) {
  const hit = sampleRay(b, mode);
  if (!hit) { toast(mode === 'floor' ? 'Nothing under you?' : 'Too far. Walk right up to it.'); sfx.empty(); return; }
  const id = hit.b.f[hit.face]; b.brush = id; b.eyesOn = 1.2;
  const sw = G.world.swatches[id];
  sfx.sample(); burst(b.p.x, b.p.y + 1.1, b.p.z, [sw.css], 6, 1.2, 0.7);
  hud.brush = -1;
}
// returns false when out of paint
G.paintPanel = (b, i, id) => {
  if (b.panels[i] === id) return true;
  const cost = PANEL_COST[i] * (G.phase === 'seek' ? 2 : 1);
  if (b.paint < cost) return false;
  b.paint -= cost; b.panels[i] = id; b.blok.setPanel(i, id); b.blok.paintT = 0.35; b.eyesOn = Math.max(b.eyesOn, 1);
  const sw = G.world.swatches[id]; b.blok.panelPos(i, _v); burst(_v.x, _v.y, _v.z, [sw.css], 8, 1.6, 0.8);
  if (b.id === G.me || distTo(b) < 14) sfx.paint(b.id === G.me ? 1 : 0.4);
  if (G.phase === 'seek') G.noises.push({ x: b.p.x, z: b.p.z, t: G.time, r: 9 });
  return true;
};
G.setPose = (b, p) => { b.pose = p; };
G.taunt = (b) => {
  if (G.time - b.lastTaunt < 12) return false;
  b.lastTaunt = G.time; G.noises.push({ x: b.p.x, z: b.p.z, t: G.time, r: 28 });
  const d = distTo(b); sfx.taunt(clamp(1 - d / 30, 0.08, 1), 0.8 + (b.id.charCodeAt(1) % 5) * 0.1);
  burst(b.p.x, b.p.y + 1.9, b.p.z, ['#e0a93b', '#fbf6e9'], 5, 1, 0.6);
  if (isHost()) { const r = rosterOf(b.id); if (r && G.phase === 'seek') { r.rp += 5; r.taunts = (r.taunts || 0) + 1; } }
  if (b.ctrl !== 'net') netEvent({ k: 'taunt', id: b.id });
  return true;
};
G.seekersNear = (x, z, r) => { for (const b of G.bodies.values()) if (b.role === 'seeker' && Math.hypot(b.p.x - x, b.p.z - z) < r) return true; return false; };
G.losTo = (a, h) => { const ex = a.p.x, ey = a.p.y + 1.45, ez = a.p.z; for (let i = 0; i < 7; i++) { h.blok.panelPos(i, _v); const dx = _v.x - ex, dy = _v.y - ey, dz = _v.z - ez, d = Math.hypot(dx, dy, dz); if (!G.world.raycast(ex, ey, ez, dx / d, dy / d, dz / d, d - 0.25)) return true; } return false; };
G.botSpot = (b, h) => {
  if (b.spotCd > 0) return;
  if (h) { spotHit(b, h); }
  else spotMiss(b);
};
function distTo(b) { const c = camera.position; return Math.hypot(b.p.x - c.x, b.p.z - c.z); }

function backToWall(b) {
  let best = null;
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    const h = G.world.raycast(b.p.x, b.p.y + 1.0, b.p.z, dx, 0, dz, 1.8);
    if (h && (!best || h.t < best.t)) best = { t: h.t, dx, dz, n: h.face };
  }
  if (!best) { toast('No wall close enough. Get within a couple of steps.'); return; }
  // align to the face normal so the paint lines up
  const N = [[1, 0], [-1, 0], [0, 0], [0, 0], [0, 1], [0, -1]][best.n];
  if (N[0] || N[1]) { b.yaw = Math.atan2(N[0], N[1]); b.yawTarget = b.yaw; }
  b.autoBack = { t: 0.6, dx: -Math.sin(b.yaw), dz: -Math.cos(b.yaw) }; b.pose = 2;
  if (b.id === G.me) { CAM.yaw = b.yaw + Math.PI; CAM.pitch = 0.18; toast('Flat against the wall. Camera turned to show your front.'); }
  sfx.pose();
}

function findSpotTarget(eye, fwd) {
  let best = null, bs = 1e9;
  for (const h of G.bodies.values()) {
    if (h.role !== 'hider' || h.caught) continue;
    for (let i = 0; i < 7; i++) {
      h.blok.panelPos(i, _v); const dx = _v.x - eye.x, dy = _v.y - eye.y, dz = _v.z - eye.z, d = Math.hypot(dx, dy, dz);
      if (d > 16) continue;
      const cos = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d; const ang = Math.acos(clamp(cos, -1, 1));
      const allow = 0.1 + Math.atan(0.42 / d);
      if (ang > allow) continue;
      if (G.world.raycast(eye.x, eye.y, eye.z, dx / d, dy / d, dz / d, d - 0.3)) continue;
      const sc = ang / allow + d * 0.01; if (sc < bs) { bs = sc; best = h; }
    }
  }
  return best;
}
function localSpot(b) {
  if (b.spotCd > 0 || G.phase !== 'seek') return;
  camFwd(_v2); const h = findSpotTarget(camera.position, _v2);
  if (h) { if (isHost()) spotHit(b, h); else { G.net.room.send('spot', { s: b.id, h: h.id }); b.spotCd = 0.8; } }
  else { if (isHost()) spotMiss(b); else { G.net.room.send('miss', { s: b.id }); applyMissLocal(b); } }
}
function applyMissLocal(b) {
  b.misses++; b.spotCd = Math.min(7, 2.5 + b.misses * 1.0);
  if (b.id === G.me) { sfx.miss(); toast(['Nope. That is just a wall.', 'Bold guess. Wrong, but bold.', 'That was furniture.', 'The lamp is innocent.'][Math.floor(Math.random() * 4)] + ' (-10)'); }
}
function spotHit(seeker, h) {
  // host only
  if (h.caught || G.phase !== 'seek') return;
  const d = Math.hypot(h.p.x - seeker.p.x, h.p.z - seeker.p.z); if (d > 22) return;
  const rs = rosterOf(seeker.id), rh = rosterOf(h.id);
  const frac = G.phaseLeft() / G.cfg.seek;
  const pts = 50 + Math.round(frac * 25);
  if (rs) { rs.rp += pts; rs.spots = (rs.spots || 0) + 1; }
  if (rh) { rh.caught = true; rh.surv = G.cfg.seek - G.phaseLeft(); rh.camo = Math.round(rateBody(h) * 100); rh.by = seeker.id; }
  seeker.spotCd = 0.6; seeker.misses = 0;
  applyCaught(h.id, seeker.id, pts);
  netEvent({ k: 'caught', id: h.id, by: seeker.id, pts });
  broadcastRS();
}
function spotMiss(seeker) {
  const rs = rosterOf(seeker.id); if (rs) { rs.rp -= 10; rs.misses = (rs.misses || 0) + 1; }
  applyMissLocal(seeker);
  if (seeker.ctrl === 'bot') { netEvent({ k: 'miss', id: seeker.id }); if (distTo(seeker) < 15) sfx.miss(); }
}
function applyCaught(id, by, pts) {
  const h = G.bodies.get(id); if (!h || h.caught) return;
  h.caught = true; const r = rosterOf(id); if (r) r.caught = true;
  const cols = h.panels.map(p => G.world.swatches[p].css);
  burst(h.p.x, h.p.y + 0.8, h.p.z, cols.concat(['#fbf6e9', '#e0a93b']), 40, 4, 1.4);
  h.blok.setGhost(true); h.ghostT = 0;
  const seeker = G.bodies.get(by);
  if (id === G.me) { sfx.caughtMe(); big('Spotted!', `${seeker ? esc(seeker.name) : 'A seeker'} saw right through you`); CAM.follow = null; }
  else { sfx.found(); if (by === G.me) big('Found one!', esc(h.name) + (pts ? ' +' + pts : '')); else toast(`${esc(seeker ? seeker.name : 'Seeker')} found ${esc(h.name)}`); }
}
function rateBody(h) { return camoRating(G.world, G.sky, h.blok, h.panels, h.p.x, h.p.y, h.p.z); }

// ------------------------------------------------------------------ simulation step
function stepBody(b, dt) {
  const inp = b.inp, seeker = b.role === 'seeker';
  const frozen = b.caught || (G.phase === 'hide' && seeker) || G.phase === 'results' || G.phase === 'lobby' || b.actT > 0;
  let mx = frozen ? 0 : inp.x, mz = frozen ? 0 : inp.z;
  const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  let spd = seeker ? 4.4 : 4.1;
  if (!seeker && inp.sneak) spd = 1.9;
  if (seeker && inp.sneak && b.stamina > 0.05 && ml > 0.1) { spd = 6.6; b.stamina = Math.max(0, b.stamina - dt * 0.28); } else b.stamina = Math.min(1, b.stamina + dt * 0.16);
  if (b.autoBack) { b.autoBack.t -= dt; mx = b.autoBack.dx * 0.5; mz = b.autoBack.dz * 0.5; if (b.autoBack.t <= 0) b.autoBack = null; }
  const ax = mx * spd, az = mz * spd, k = 1 - Math.exp(-dt * (b.ground ? 14 : 3));
  b.v.x += (ax - b.v.x) * k; b.v.z += (az - b.v.z) * k;
  if (inp.jump && b.ground && !frozen && !seeker) { b.v.y = 7.0; b.ground = false; if (b.id === G.me) sfx.jump(); }
  inp.jump = false;
  b.pp.x = b.p.x; b.pp.y = b.p.y; b.pp.z = b.p.z;
  const h = b.speed > 0.3 ? 1.62 : POSES[b.pose].h;
  G.world.move(b.p, b.v, dt, 0.3, h, b);
  const sp = Math.hypot(b.p.x - b.pp.x, b.p.z - b.pp.z) / dt; b.speed = lerp(b.speed, sp, 0.3);
  if (inp.face) { b.yaw += angDiff(b.yaw, b.yawTarget) * Math.min(1, dt * 10); }
  else if (seeker && b.ctrl === 'local') b.yaw = CAM.yaw;
  else if (ml > 0.1 && !b.autoBack) { b.yaw += angDiff(b.yaw, Math.atan2(mx, mz)) * Math.min(1, dt * 12); }
  b.sneak = !!inp.sneak;
  if (b.speed > 0.3) b.eyesOn = 1.5; else b.eyesOn = Math.max(0, b.eyesOn - dt);
  if (b.spotCd > 0) b.spotCd -= dt; if (b.actT > 0) b.actT -= dt;
}
function stepLocal(dt) {
  const b = me(); if (!b || b.caught || b.role === 'spec') { if (P('KeyZ')) CAM.cycle = -1; if (P('KeyX')) CAM.cycle = 1; pressed.clear(); return; }
  const f = (K('KeyW') ? 1 : 0) - (K('KeyS') ? 1 : 0), s = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0);
  const cy = Math.cos(CAM.yaw), sy = Math.sin(CAM.yaw);
  b.inp.x = sy * f - cy * s; b.inp.z = cy * f + sy * s; // camera relative (right = -cos, +sin in our yaw convention)
  b.inp.sneak = K('ShiftLeft', 'ShiftRight'); b.inp.face = false;
  if (b.role === 'hider' && (G.phase === 'hide' || G.phase === 'seek')) {
    if (P('Space')) b.inp.jump = true;
    if (P('KeyF')) doSample(b, 'aim');
    if (P('KeyR')) blendIn(b);
    if (P('KeyV')) doSample(b, 'floor');
    if (P('KeyZ')) { b.sel = (b.sel + 6) % 7; sfx.ui(); }
    if (P('KeyX')) { b.sel = (b.sel + 1) % 7; sfx.ui(); }
    if (P('KeyB')) backToWall(b);
    if (P('KeyT')) { if (G.phase !== 'seek') toast('Taunts count once the seekers are out.'); else if (!G.taunt(b)) toast('Catch your breath first.'); else toast('Squeak! +5, and everyone heard it.'); }
    if (P('KeyC')) { CAM.yaw += Math.PI; sfx.ui(); }
    for (let i = 0; i < 6; i++) if (P('Digit' + (i + 1))) { b.pose = i; sfx.pose(); }
    // paint: tap = selected panel, hold = everything
    if (P('KeyJ', 'Enter')) { b.jDown = true; b.holdJ = 0; b.didAll = false; }
    if (b.jDown) {
      if (K('KeyJ', 'Enter')) { b.holdJ += dt; if (b.holdJ > 0.55 && !b.didAll) { b.didAll = true; paintAll(b); } }
      else { if (!b.didAll) paintSel(b); b.jDown = false; }
    }
  }
  if (b.role === 'seeker' && G.phase === 'seek') { if (P('Space', 'KeyJ', 'Enter')) localSpot(b); if (P('KeyC')) { CAM.yaw += Math.PI; } }
  pressed.clear();
}
// R: auto-match every panel to whatever a seeker in front of you would see right behind it (same logic the bots use)
function blendIn(b) {
  if (b.actT > 0) return;
  const pl = planSpot(G.world, G.sky, { x: b.p.x, y: b.p.y, z: b.p.z, yaw: b.yaw, pose: b.pose }, 0).plan;
  let n = 0, short = 0; const before = b.paint;
  for (const i of [1, 0, 5, 6, 3, 4, 2]) { if (b.panels[i] === pl[i]) continue; if (G.paintPanel(b, i, pl[i])) n++; else short++; }
  if (n) { b.actT = 0.45; sfx.splat(0.5); }
  if (!n && !short) toast('Already blended in. Hold still.');
  else if (short && !n) { toast(G.phase === 'seek' ? 'Not enough paint (costs double now)' : 'Out of paint!'); sfx.empty(); }
  else toast(`Blended ${n} panel${n > 1 ? 's' : ''} to match what is behind you (-${Math.round(before - b.paint)} paint)` + (short ? `. Ran dry on ${short}.` : ''));
  hud.camoT = 0;
}
function paintSel(b) {
  if (!b.brush) { toast('Sample a color first: walk up to something and press F'); sfx.empty(); return; }
  if (b.panels[b.sel] === b.brush) { toast(PANELS[b.sel] + ' is already that color. Z / X picks another panel.'); return; }
  if (!G.paintPanel(b, b.sel, b.brush)) { toast(G.phase === 'seek' ? 'Not enough paint (costs double now)' : 'Out of paint!'); sfx.empty(); return; }
  b.sel = (b.sel + 1) % 7;
}
function paintAll(b) {
  if (!b.brush) { toast('Sample a color first (F)'); sfx.empty(); return; }
  let n = 0; for (let i = 0; i < 7; i++) if (b.panels[i] !== b.brush && G.paintPanel(b, i, b.brush)) n++;
  if (n) { toast('Dunked! ' + n + ' panels painted'); sfx.splat(0.6); } else toast('Nothing to paint (or no paint left)');
}

function simStep(dt) {
  if (G.paused && G.mode === 'solo') { pressed.clear(); return; }
  G.time += dt;
  if (G.noises.length > 40) G.noises.splice(0, G.noises.length - 40);
  if (G.phase === 'hide' || G.phase === 'seek' || G.phase === 'results') {
    if (!G.paused) stepLocal(dt); else pressed.clear();
    for (const b of G.bodies.values()) {
      if (b.ctrl === 'bot' && b.brain && isHost()) b.brain.update(dt);
      if (b.ctrl === 'local' || b.ctrl === 'bot') stepBody(b, dt);
    }
    if (isHost()) hostTick(dt);
  }
}

// ------------------------------------------------------------------ host: rounds
function defaultCfg(src) { return { map: src.map, bots: src.bots, skill: src.skill, hide: src.hide, seek: src.seek, rounds: src.rounds, role: src.role || 'rotate' }; }
function hostStartRound(first) {
  const cfg = G.cfg;
  // who plays: humans present + bots
  let humans;
  if (G.mode === 'solo') humans = [{ id: G.me, name: SET.name }];
  else humans = G.net.room.players.slice(0, MAX_PLAYERS).map(p => ({ id: p.id, name: p.name }));
  if (first) { G.roster = []; G.round = 0; G.totalRounds = cfg.rounds; }
  G.round++;
  const old = new Map(G.roster.map(r => [r.id, r]));
  const list = [];
  for (const h of humans) {
    let r = old.get(h.id);
    if (!r) { const byName = G.roster.find(x => !x.bot && x.name === h.name && !humans.some(y => y.id === x.id)); if (byName) { r = byName; old.delete(byName.id); r.id = h.id; } }
    list.push({ id: h.id, name: h.name, bot: false, score: r ? r.score : 0, accent: r ? r.accent : null, sk: r ? (r.sk || 0) : 0 });
  }
  const nb = G.mode === 'solo' ? cfg.bots : Math.max(0, Math.min(MAX_PLAYERS, cfg.bots) - list.length);
  for (let i = 0; i < nb; i++) { const id = 'b' + i; const r = old.get(id); list.push({ id, name: BOT_NAMES[(i * 5 + 3) % BOT_NAMES.length], bot: true, score: r ? r.score : 0, sk: r ? (r.sk || 0) : 0 }); }
  list.forEach((e, i) => { if (!e.accent) e.accent = ACCENTS[i % ACCENTS.length]; });
  // roles
  const n = list.length, nSeek = n >= 6 ? 2 : 1, seekers = new Set();
  const hm = list.filter(e => !e.bot), bt = list.filter(e => e.bot);
  if (G.mode === 'solo') {
    const role = cfg.role === 'rotate' ? (G.round % 2 ? 'hider' : 'seeker') : cfg.role;
    if (role === 'seeker') seekers.add(G.me);
    for (let k = 0; seekers.size < nSeek && k < bt.length; k++) seekers.add(bt[(G.round + k) % bt.length].id);
  } else {
    // fair rotation: whoever has sought the fewest times goes next (join order breaks ties), so players who leave or join do not skip anyone
    const pool = (hm.length >= 2 ? hm : list).map((e, i) => ({ e, i })).sort((a, b) => (a.e.sk - b.e.sk) || (a.i - b.i)).map(x => x.e);
    for (let k = 0; seekers.size < nSeek && k < pool.length; k++) seekers.add(pool[k].id);
    for (let k = 0; seekers.size < nSeek && k < list.length; k++) seekers.add(list[(G.round + k) % list.length].id);
  }
  // map
  const mapId = cfg.map === 'rotate' ? MAPS[(G.round - 1) % MAPS.length].id : cfg.map;
  loadMap(mapId);
  // spawns
  const W = G.world, B = W.B, sp = {};
  let hi = 0, si = 0;
  for (const e of list) {
    if (seekers.has(e.id)) { const [x, z, yaw] = B.seekerSpawn; const off = (si++ - (nSeek - 1) / 2) * 1.2; sp[e.id] = [x + off, z, yaw]; }
    else {
      let x = B.hiderSpawn[0], z = B.hiderSpawn[1];
      for (let t = 0; t < 30; t++) { const a = hi * 2.4 + t * 0.7, r = 1 + (hi % 3) * 0.9 + t * 0.15; const cx = B.hiderSpawn[0] + Math.cos(a) * r, cz = B.hiderSpawn[1] + Math.sin(a) * r; if (W.freeAt(cx, 0, cz, 0.35, 1.6)) { x = cx; z = cz; break; } }
      hi++; sp[e.id] = [+x.toFixed(2), +z.toFixed(2), Math.random() * 6.28];
    }
  }
  G.roster = list.map(e => ({ id: e.id, name: e.name, bot: e.bot, role: seekers.has(e.id) ? 'seeker' : 'hider', caught: false, score: e.score, rp: 0, camo: null, surv: 0, spots: 0, misses: 0, away: false, accent: e.accent, sk: (e.sk || 0) + (seekers.has(e.id) ? 1 : 0) }));
  G.spawns = sp; G.phase = 'hide'; G.phaseEnd = G.time + cfg.hide; G.res = null; G.final = false;
  clearBodies();
  applyRS(buildRS(), true);
  broadcastRS();
}
function hostTick(dt) {
  if (G.phase === 'hide' && G.time >= G.phaseEnd) { G.phase = 'seek'; G.phaseEnd = G.time + G.cfg.seek; broadcastRS(); onPhase('seek'); }
  else if (G.phase === 'seek') {
    const hiders = G.roster.filter(r => r.role === 'hider');
    const left = hiders.filter(r => !r.caught).length;
    if (G.time >= G.phaseEnd || (hiders.length && left === 0) || !G.roster.some(r => r.role === 'seeker')) endRound();
  } else if (G.phase === 'results' && G.time >= G.phaseEnd && !G.final) hostStartRound(false);
  // online: streams
  if (G.mode === 'online') netHostStream();
}
function endRound() {
  const seekLeft = G.phaseLeft();
  const hiders = G.roster.filter(r => r.role === 'hider');
  for (const r of G.roster) {
    const b = G.bodies.get(r.id);
    if (r.role === 'hider') {
      if (!r.caught) { r.surv = G.cfg.seek - seekLeft; r.camo = b ? Math.round(rateBody(b) * 100) : 0; r.rp += 40; }
      r.rp += Math.floor(r.surv / 3) + Math.round((r.camo || 0) / 5);
    } else if (r.role === 'seeker') {
      if (hiders.length && hiders.every(h => h.caught)) r.rp += 20;
    }
    r.score += r.rp;
  }
  G.phase = 'results'; G.phaseEnd = G.time + 14; G.final = G.totalRounds > 0 && G.round >= G.totalRounds;
  broadcastRS(); onPhase('results');
}
function buildRS() {
  return {
    round: G.round, total: G.totalRounds, map: G.mapId, phase: G.phase, rem: Math.round(G.phaseLeft() * 1000), cfg: G.cfg, final: !!G.final,
    ro: G.roster.map(r => [r.id, r.name, r.bot ? 1 : 0, r.role, r.caught ? 1 : 0, r.score, r.rp, r.camo, Math.round(r.surv || 0), r.spots || 0, r.away ? 1 : 0, r.accent, r.sk || 0]),
    sp: G.spawns,
  };
}
function broadcastRS() { if (G.mode === 'online' && G.net && G.net.room && isHost()) { G.net.room.send('rs', buildRS()); G.net.lastRS = performance.now(); } }

// apply a round state (from ourselves in solo, from the host online)
function applyRS(rs, local) {
  G.cfg = rs.cfg; G.totalRounds = rs.total;
  const newRound = rs.round !== G.round || rs.map !== G.mapId || !G.bodies.size && rs.phase !== 'lobby';
  const prevPhase = G.phase;
  if (rs.phase === 'lobby') { G.phase = 'lobby'; G.round = rs.round; G.roster = []; if (prevPhase !== 'lobby') toLobby(); return; }
  G.roster = rs.ro.map(a => ({ id: a[0], name: a[1], bot: !!a[2], role: a[3], caught: !!a[4], score: a[5], rp: a[6], camo: a[7], surv: a[8], spots: a[9], away: !!a[10], accent: a[11], sk: a[12] || 0 }));
  G.spawns = rs.sp;
  if (newRound) {
    G.round = rs.round; loadMap(rs.map); clearBodies(); G.takenSpots = []; G.claimed = new Map(); G.noises = []; G.footprints = []; G.final = false;
    for (const f of fps_) f.t = -99;
    for (const r of G.roster) {
      const b = makeBody(r); const s = rs.sp[r.id] || [0, 0, 0];
      b.p.x = b.pp.x = s[0]; b.p.z = b.pp.z = s[1]; b.p.y = b.pp.y = G.world.groundAt(s[0], s[1], 0.3, 2); b.yaw = b.yawTarget = s[2];
      b.caught = r.caught; if (r.caught) b.blok.setGhost(true);
      b.ctrl = r.id === G.me ? 'local' : (isHost() && (r.bot || r.away)) ? 'bot' : 'net';
      if (b.ctrl === 'bot') giveBrain(b);
    }
    const m = me();
    if (m) { CAM.yaw = m.role === 'seeker' ? m.yaw : m.yaw + Math.PI * 0 ; CAM.pitch = m.role === 'seeker' ? 0.3 : 0.32; CAM.x = m.p.x; CAM.z = m.p.z - 3; CAM.y = 2; if (m.role === 'seeker') CAM.yaw = s_yaw(rs.sp[G.me]); }
    G.attract = false; G.paused = false;
    showGameUI();
    if (G.mode === 'online' && !local && m && (rs.phase === 'hide' || rs.phase === 'seek') && G.net.joinedMidRound !== rs.round) { G.net.joinedMidRound = rs.round; requestRestore(); }
  }
  // roles may have changed for absent players; keep bodies in sync
  for (const r of G.roster) { const b = G.bodies.get(r.id); if (b && r.caught && !b.caught) applyCaught(r.id, null); }
  const rem = rs.rem / 1000;
  if (!local) { const want = G.time + rem; if (Math.abs(want - G.phaseEnd) > 0.4 || rs.phase !== prevPhase) G.phaseEnd = want; }
  G.phase = rs.phase; G.final = !!rs.final;
  if (prevPhase !== G.phase && !newRound) onPhase(G.phase);
  if (newRound) onPhase(G.phase);
}
const s_yaw = s => (s && s[2]) || 0;
function giveBrain(b) {
  const skill = (G.cfg && G.cfg.skill) || 'sharp';
  b.brain = b.role === 'seeker' ? new SeekerBrain(G, b, skill) : new HiderBrain(G, b, skill);
  if (b.role === 'hider' && (G.phase === 'seek' || b.pose !== 0 || b.panels.some(p => p))) { b.brain.state = 'still'; b.brain.spot = { x: b.p.x, y: b.p.y, z: b.p.z, yaw: b.yaw, pose: b.pose }; }
}
function onPhase(ph) {
  if (ph === 'hide') {
    const m = me();
    const role = m ? m.role : 'spec';
    big(role === 'seeker' ? 'You are seeking' : role === 'hider' ? 'Hide!' : 'Spectating', role === 'hider' ? 'Back to a wall (B), blend in (R), pick a pose (1-6). Then freeze.' : role === 'seeker' ? 'Eyes closed while they paint up' : 'You join next round');
    sfx.horn(); $('results').classList.add('hide'); sfx.ambience(true);
  }
  if (ph === 'seek') { const m = me(); big(m && m.role === 'seeker' ? 'Go find them!' : 'Seekers are out', m && m.role === 'hider' ? 'Hold still. Breathe quietly.' : ''); sfx.horn(); }
  if (ph === 'results') { showResults(); }
}

// ------------------------------------------------------------------ online
function netEvent(ev) { if (G.mode === 'online' && G.net && G.net.room) G.net.room.send('ev', ev); }
function packBody(b) { return [b.id, Math.round(b.p.x * 100), Math.round(b.p.y * 100), Math.round(b.p.z * 100), Math.round(b.yaw * 100), b.pose, b.panels.join('.'), (b.sneak ? 1 : 0) | (b.eyesOn > 0 ? 2 : 0) | (b.caught ? 4 : 0), Math.round(b.paint)]; }
function unpackInto(b, a) {
  const st = { t: performance.now(), x: a[1] / 100, y: a[2] / 100, z: a[3] / 100, yaw: a[4] / 100 };
  b.nb.push(st); if (b.nb.length > 12) b.nb.shift();
  if (b.pose !== a[5]) b.pose = a[5];
  const pn = String(a[6]).split('.').map(Number); if (pn.length === 7) { let ch = false; for (let i = 0; i < 7; i++) if (b.panels[i] !== pn[i]) { b.panels[i] = pn[i]; ch = true; } if (ch) b.blok.setPanels(b.panels); }
  b.sneak = !!(a[7] & 1); b.netEyes = !!(a[7] & 2); b.paint = a[8];
}
function netInterp(now) {
  const rt = now - 130;
  for (const b of G.bodies.values()) {
    if (b.ctrl !== 'net' || !b.nb.length) continue;
    const nb = b.nb; let a = nb[0], c = nb[nb.length - 1];
    for (let i = 0; i < nb.length - 1; i++) if (nb[i].t <= rt && nb[i + 1].t >= rt) { a = nb[i]; c = nb[i + 1]; break; }
    const k = c.t > a.t ? clamp((rt - a.t) / (c.t - a.t), 0, 1) : 1;
    const nx = lerp(a.x, c.x, k), ny = lerp(a.y, c.y, k), nz = lerp(a.z, c.z, k);
    const sp = Math.hypot(nx - b.p.x, nz - b.p.z) / Math.max(0.001, (now - (b.lastNI || now)) / 1000);
    b.lastNI = now; b.pp.x = b.p.x; b.pp.z = b.p.z; b.pp.y = b.p.y;
    b.p.x = nx; b.p.y = ny; b.p.z = nz; b.yaw = a.yaw + angDiff(a.yaw, c.yaw) * k;
    b.speed = lerp(b.speed, Math.min(sp, 8), 0.2); b.eyesOn = b.netEyes ? 1 : (b.speed > 0.3 ? 1 : 0);
    b.pp.x = b.p.x; b.pp.y = b.p.y; b.pp.z = b.p.z;
  }
}
function netTick(now) {
  const n = G.net; if (!n || !n.room) return;
  const m = me();
  if (isHost() && G.phase === 'lobby' && now - (n.lastRS || 0) > 1500) broadcastRS();
  if (m && m.ctrl === 'local' && !m.awaitRestore && (G.phase === 'hide' || G.phase === 'seek' || G.phase === 'results') && now - (n.lastSt || 0) > 80) { n.lastSt = now; n.room.send('st', { b: packBody(m) }); }
}
function netHostStream() {
  const n = G.net, now = performance.now();
  if (now - (n.lastBs || 0) > 100) {
    n.lastBs = now; const list = [];
    for (const b of G.bodies.values()) if (b.ctrl === 'bot') list.push(packBody(b));
    if (list.length) n.room.send('bs', { l: list });
  }
  if (now - (n.lastRS || 0) > 1000) broadcastRS();
}
function requestRestore() {
  const n = G.net; const m = me(); if (!m) return;
  m.awaitRestore = true; let tries = 0;
  const go = () => { if (!m.awaitRestore || G.net !== n || tries++ > 4) { m.awaitRestore = false; return; } n.room.send('rq', { id: G.me }); setTimeout(go, 1500); };
  go();
}
function onNetMsg(m) {
  const n = G.net; if (!n) return;
  const room = n.room;
  if (m.t === 'rs') { if (m.from !== room.hostId && !(n.hostReady === false)) return; if (room.isHost && n.hostReady) return; G.lastRS = m; applyRS(m, false); if (G.phase === 'lobby') renderLobby(); return; }
  if (m.t === 'st') { const b = G.bodies.get(m.from); if (b && b.ctrl === 'net') unpackInto(b, m.b); else if (b && b.ctrl === 'bot' && isHost() && !rosterOf(m.from)?.away) { b.ctrl = 'net'; b.brain = null; unpackInto(b, m.b); } return; }
  if (m.t === 'bs') { if (m.from !== room.hostId) return; for (const a of m.l) { const b = G.bodies.get(a[0]); if (b && b.ctrl === 'net') unpackInto(b, a); } return; }
  if (m.t === 'ev') {
    if (m.k === 'caught') applyCaught(m.id, m.by, m.pts);
    if (m.k === 'rekey' && m.from && m.to && !isHost()) rekey(m.from, m.to);
    if (m.k === 'taunt') { const b = G.bodies.get(m.id); if (b) { const lt = b.lastTaunt; b.lastTaunt = -99; G.taunt(b); if (!isHost()) b.lastTaunt = G.time; else void lt; } }
    if (m.k === 'miss') { const b = G.bodies.get(m.id); if (b && distTo(b) < 15) sfx.miss(); }
    return;
  }
  if (!isHost()) {
    if (m.t === 'restore' && m.to === G.me) { const b = me(); if (b) { const a = m.b; b.p.x = a[1] / 100; b.p.y = a[2] / 100; b.p.z = a[3] / 100; b.yaw = a[4] / 100; b.pose = a[5]; b.panels = String(a[6]).split('.').map(Number); b.blok.setPanels(b.panels); b.paint = a[8]; b.awaitRestore = false; b.v.x = b.v.y = b.v.z = 0; CAM.x = b.p.x; CAM.z = b.p.z; if (a[7] & 4) applyCaught(G.me, null); toast('Back in the game'); } }
    return;
  }
  // host-only messages
  if (m.t === 'spot') { const s = G.bodies.get(m.s), h = G.bodies.get(m.h); if (s && h && s.role === 'seeker' && h.role === 'hider') spotHit(s, h); return; }
  if (m.t === 'miss') { const s = G.bodies.get(m.s); const r = rosterOf(m.s); if (s && r) { r.rp -= 10; r.misses = (r.misses || 0) + 1; } return; }
  if (m.t === 'rq') {
    const b = G.bodies.get(m.from); const r = rosterOf(m.from);
    if (b && r) { r.away = false; b.ctrl = 'net'; b.brain = null; b.nb = []; room.send('restore', { to: m.from, b: packBody(b) }); broadcastRS(); }
    return;
  }
  if (m.t === 'bye') { markAway(m.from); return; }
}
// a returning player got a new id (new tab or device): move their roster entry and body over to it
function rekey(from, to) {
  if (from === to || G.bodies.has(to)) return;
  const r = rosterOf(from), b = G.bodies.get(from);
  if (r) r.id = to;
  if (b) { G.bodies.delete(from); b.id = to; G.bodies.set(to, b); }
  if (G.spawns && G.spawns[from]) { G.spawns[to] = G.spawns[from]; delete G.spawns[from]; }
  if (CAM.follow === from) CAM.follow = to;
  if (to === G.me && b) {
    b.ctrl = 'local'; b.brain = null; b.nb = []; CAM.follow = null;
    CAM.x = b.p.x; CAM.z = b.p.z - 3; CAM.yaw = b.role === 'seeker' ? b.yaw : CAM.yaw;
    G.net.joinedMidRound = G.round; requestRestore(); toast('Welcome back. You are in your old spot.');
  }
}
function markAway(id) {
  const r = rosterOf(id), b = G.bodies.get(id);
  if (!r || r.away) return;
  r.away = true;
  if (b && isHost() && b.ctrl !== 'local') { b.ctrl = 'bot'; giveBrain(b); }
  toast(esc(r.name) + ' left. A bot is holding their spot.'); broadcastRS();
}
function onPlayers(list, hostChanged) {
  const n = G.net; if (!n) return;
  if (!n.hostReady && (Date.now() - n.room.joinedAt > 2500 || list.length > 1)) n.hostReady = true;
  if (hostChanged && n.room.isHost && n.hostReady && G.phase !== 'menu') takeOverAsHost();
  if (isHost() && G.roster.length) {
    const present = new Set(list.map(p => p.id));
    for (const r of G.roster) if (!r.bot && !present.has(r.id) && !r.away) markAway(r.id);
    if (G.phase === 'hide' || G.phase === 'seek') for (const p of list) {
      if (rosterOf(p.id)) continue;
      const r = G.roster.find(x => !x.bot && x.away && x.name === p.name && !present.has(x.id));
      if (r) { const from = r.id; rekey(from, p.id); netEvent({ k: 'rekey', from, to: p.id }); const b = G.bodies.get(p.id); if (b) { r.away = false; b.ctrl = 'net'; b.brain = null; b.nb = []; } toast(esc(p.name) + ' is back'); broadcastRS(); }
    }
  }
  if (G.phase === 'lobby' || $('online').classList.contains('hide') === false) renderLobby();
  updateNetTag();
}
function takeOverAsHost() {
  toast('You are the host now');
  if (G.phase === 'lobby') { broadcastRS(); renderLobby(); return; }
  const present = new Set(G.net.room.players.map(p => p.id));
  for (const r of G.roster) {
    const b = G.bodies.get(r.id);
    if (!present.has(r.id) && !r.bot) r.away = true;
    if (b && b.ctrl !== 'local' && (r.bot || r.away)) { b.ctrl = 'bot'; giveBrain(b); b.nb = []; }
  }
  broadcastRS();
}
async function joinRoom(code) {
  if (G.net && G.net.room) { try { await G.net.room.leave(); } catch (e) { } }
  const n = G.net = { code, room: null, hostReady: false };
  const room = new Room(code, { id: G.me, name: SET.name }, { onPlayers, onMsg: onNetMsg, onStatus: s => { if (s !== 'online') toast('Connection: ' + s); } });
  n.room = room; G.mode = 'online';
  $('onView').innerHTML = `<h2 class="display">Joining ${esc(code)}...</h2><p class="muted">Finding the room</p>`;
  try { await room.join(); } catch (e) { $('onView').innerHTML = `<h2 class="display">Could not join</h2><p>${esc(e.message)}</p><button class="btn" id="bBackOn">Back</button>`; $('bBackOn').onclick = () => { G.net = null; G.mode = null; renderOnlineHome(); }; return; }
  history.replaceState(null, '', location.pathname + '#room=' + code);
  G.phase = 'lobby'; G.cfg = G.cfg || defaultCfg(Object.assign({}, SET.solo, { map: 'rotate', bots: 4 }));
  setTimeout(() => { if (G.net === n) { n.hostReady = true; if (room.isHost && G.phase === 'lobby') { broadcastRS(); } renderLobby(); } }, 2600);
  renderLobby();
}
async function leaveOnline() {
  const n = G.net; G.net = null;
  if (n && n.room) { try { n.room.send('bye', {}); await n.room.leave(); } catch (e) { } }
  history.replaceState(null, '', location.pathname);
}
function updateNetTag() { const n = G.net; $('netTag').textContent = n && n.room ? `Room ${n.code} | ${n.room.players.length} here` : ''; }

// ------------------------------------------------------------------ HUD
const BLIND_TIPS = [
  'Tip: painted Bloks still have seams. Look for outlines on busy walls.',
  'Tip: fresh footprints mean somebody walked there in the last few seconds.',
  'Tip: walk past walls at an angle. From the side, a flat Blok sticks out.',
  'Tip: hear a splat or a squeak? Somebody is painting or taunting nearby.',
  "Tip: a Blok's eyes pop open when it moves. Watch for blinking.",
  'Tip: every wrong spot costs 10 points and a longer cooldown. Be sure.',
];
const hud = { brush: -2, panels: '', sel: -1, pose: -1, camoT: 0, role: '', tank: -1 };
function showGameUI() { hideScreens(); $('hud').classList.remove('hide'); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
function hideScreens() { for (const id of ['menu', 'solo', 'online', 'how', 'settings', 'pause', 'results']) $(id).classList.add('hide'); }
function updateHUD(dt) {
  const m = me(); const role = !m ? 'spec' : m.caught ? 'out' : m.role;
  const rt = $('roleTag');
  if (hud.role !== role) { hud.role = role; rt.className = 'tag ' + (role === 'out' ? 'spec' : role); rt.textContent = { hider: 'HIDER', seeker: 'SEEKER', spec: 'SPECTATING', out: 'FOUND' }[role]; }
  $('phase').innerHTML = `${{ hide: 'Hide', seek: 'Seek', results: 'Results', lobby: 'Lobby' }[G.phase] || ''}<small style="opacity:.6;font-size:10px">Round ${G.round}${G.totalRounds ? '/' + G.totalRounds : ''}</small>`;
  $('timer').textContent = fmt(G.phaseLeft());
  const hiders = G.roster.filter(r => r.role === 'hider'), left = hiders.filter(r => !r.caught).length;
  $('leftTag').textContent = `Hiders left ${left}/${hiders.length}`;
  const mr = rosterOf(G.me); $('scoreTag').textContent = mr ? `${mr.score + (G.phase === 'results' ? 0 : mr.rp)} pts` : 'Watching';
  const isH = m && m.role === 'hider' && !m.caught && (G.phase === 'hide' || G.phase === 'seek');
  const isS = m && m.role === 'seeker' && G.phase === 'seek';
  $('bodyPanel').classList.toggle('hide', !isH); $('camoTag').classList.toggle('hide', !isH);
  $('cross').classList.toggle('hide', !isS); $('stamina').classList.toggle('hide', !isS);
  $('blind').classList.toggle('hide', !(m && m.role === 'seeker' && G.phase === 'hide'));
  if (m && m.role === 'seeker' && G.phase === 'hide') {
    $('blindN').textContent = Math.ceil(G.phaseLeft());
    const tip = BLIND_TIPS[Math.floor(G.phaseLeft() / 7) % BLIND_TIPS.length];
    if ($('blindTip').textContent !== tip) $('blindTip').textContent = tip;
  }
  if (G.phase === 'hide' && G.phaseLeft() <= 5.2 && Math.ceil(G.phaseLeft()) !== hud.beep) { hud.beep = Math.ceil(G.phaseLeft()); if (hud.beep > 0) sfx.beep(false); }
  if (isS) {
    $('stamina').firstElementChild.style.width = (m.stamina * 100).toFixed(0) + '%';
    const cd = $('cdRing'); cd.classList.toggle('hide', !(m.spotCd > 0.7)); if (m.spotCd > 0.7) cd.style.background = `conic-gradient(rgba(200,100,59,.85) ${(m.spotCd / 7) * 360}deg, transparent 0)`;
    $('cross').style.borderColor = m.spotCd > 0.7 ? 'rgba(200,100,59,.9)' : 'rgba(251,246,233,.95)';
  } else $('cdRing').classList.add('hide');
  if (isH) {
    const key = m.panels.join('.');
    if (key !== hud.panels || m.sel !== hud.sel) {
      hud.panels = key; hud.sel = m.sel;
      const els = $('fig').children;
      for (let i = 0; i < 7; i++) { const sw = G.world.swatches[m.panels[i]]; els[i].style.background = m.panels[i] ? `url(${swatchURL(sw)}) center/cover` : '#f3f0ea'; els[i].classList.toggle('sel', i === m.sel); }
      $('panelName').textContent = 'Panel: ' + PANELS[m.sel] + ' (' + PANEL_COST[m.sel] * (G.phase === 'seek' ? 2 : 1) + ')';
    }
    if (hud.brush !== m.brush) { hud.brush = m.brush; const sw = m.brush ? G.world.swatches[m.brush] : null; $('brushSw').style.background = sw ? `url(${swatchURL(sw)}) center/cover` : ''; $('brushName').innerHTML = sw ? esc(sw.name) : 'Nothing yet. <kbd>F</kbd>'; }
    if (hud.tank !== m.paint) { hud.tank = m.paint; $('tankBar').style.width = m.paint + '%'; $('tankTxt').textContent = 'Paint ' + Math.round(m.paint) + (G.phase === 'seek' ? ' (double cost now)' : ''); }
    if (hud.pose !== m.pose) { hud.pose = m.pose; $('poseBar').innerHTML = POSES.map((p, i) => `<span class="${i === m.pose ? 'on' : ''}" title="${esc(p.tip)}">${i + 1} ${p.name}</span>`).join(''); }
    hud.camoT -= dt;
    if (hud.camoT <= 0) { hud.camoT = 0.4; const c = rateBody(m); const pc = Math.round(c * 100); $('camoMeter').textContent = pc + '% ' + (pc > 88 ? '(ghost)' : pc > 72 ? '(sneaky)' : pc > 50 ? '(meh)' : '(sore thumb)'); $('camoMeter').style.color = pc > 72 ? '#2f7f7a' : pc > 50 ? '#b07a1a' : '#c4453a'; }
    // eyedropper ring where F would sample
    const hit = sampleRay(m, 'aim'); const ed = $('eyedrop');
    if (hit && G.phase !== 'results') {
      camFwd(_v2); const oy = m.p.y + (POSES[m.pose].h > 1 ? 1.0 : 0.35);
      const dy = clamp(_v2.y, -0.8, 0.6), nn = Math.hypot(_v2.x, dy, _v2.z);
      _v.set(m.p.x + _v2.x / nn * hit.t, oy + dy / nn * hit.t, m.p.z + _v2.z / nn * hit.t).project(camera);
      ed.classList.remove('hide'); ed.style.left = ((_v.x + 1) / 2 * innerWidth) + 'px'; ed.style.top = ((1 - _v.y) / 2 * innerHeight) + 'px';
      const sw = G.world.swatches[hit.b.f[hit.face]]; ed.style.background = sw.css; ed.firstElementChild.textContent = 'F: ' + sw.name;
    } else ed.classList.add('hide');
  } else $('eyedrop').classList.add('hide');
  // danger: a seeker close by and looking your way makes your heart pound (and the screen edges blush)
  let danger = 0;
  if (isH && G.phase === 'seek') {
    for (const s of G.bodies.values()) {
      if (s.role !== 'seeker' || s.caught) continue;
      const dx = m.p.x - s.p.x, dz = m.p.z - s.p.z, d = Math.hypot(dx, dz); if (d > 10 || d < 0.01) continue;
      const face = (Math.sin(s.yaw) * dx + Math.cos(s.yaw) * dz) / d;
      const k = (1 - d / 10) * (face > 0.3 ? 1 : 0.35);
      if (k > danger && G.losTo(s, m)) danger = k;
    }
    hud.heartT = (hud.heartT || 0) - dt;
    if (danger > 0.12 && hud.heartT <= 0) { hud.heartT = 1.1 - danger * 0.65; sfx.heart(0.4 + danger * 0.6); }
  }
  hud.danger = lerp(hud.danger || 0, danger, Math.min(1, dt * 4)); $('danger').style.opacity = (hud.danger * 0.9).toFixed(2);
  const hint = isH ? `<kbd>B</kbd> back to wall <kbd>R</kbd> blend in (auto paint)<br><kbd>F</kbd> sample <kbd>V</kbd> floor <kbd>Z</kbd><kbd>X</kbd> panel <kbd>J</kbd> paint<br><kbd>1</kbd>-<kbd>6</kbd> pose <kbd>C</kbd> look at me <kbd>T</kbd> taunt<br><kbd>Q</kbd><kbd>E</kbd> camera <kbd>Shift</kbd> sneak <kbd>Space</kbd> jump`
    : isS ? `<kbd>Space</kbd> spot <kbd>Shift</kbd> sprint<br><kbd>Q</kbd><kbd>E</kbd> / <kbd>&larr;</kbd><kbd>&rarr;</kbd> turn <kbd>&uarr;</kbd><kbd>&darr;</kbd> look<br><kbd>Tab</kbd> scores <kbd>Esc</kbd> menu`
      : (m && m.caught) || !m ? `Spectating: <kbd>Z</kbd><kbd>X</kbd> switch player<br><kbd>Q</kbd><kbd>E</kbd> orbit <kbd>Tab</kbd> scores` : `<kbd>Tab</kbd> scores <kbd>Esc</kbd> menu`;
  if (hud.hint !== hint) { hud.hint = hint; $('keysHint').innerHTML = hint; }
  updateTags();
}
const swURL = new Map();
function swatchURL(sw) { let u = swURL.get(sw); if (!u) { u = sw.tex.image.toDataURL('image/jpeg', 0.7); swURL.set(sw, u); } return u; }
function updateTags() {
  const m = me(); const wrap = $('tags');
  const iAmSeeker = m && m.role === 'seeker' && !m.caught;
  let html = '';
  for (const b of G.bodies.values()) {
    if (b.id === G.me) continue;
    const show = b.role === 'seeker' || b.caught || !iAmSeeker;
    if (!show || G.attract) continue;
    _v.set(b.pp.x, b.pp.y + (b.caught ? 2.4 : 2.0), b.pp.z).project(camera);
    if (_v.z > 1 || _v.x < -1.1 || _v.x > 1.1 || _v.y < -1.1 || _v.y > 1.1) continue;
    const d = Math.hypot(b.p.x - camera.position.x, b.p.z - camera.position.z); if (d > 30) continue;
    if (G.world.raycast(camera.position.x, camera.position.y, camera.position.z, (b.p.x - camera.position.x) / d, (b.p.y + 1.6 - camera.position.y) / Math.hypot(d, b.p.y + 1.6 - camera.position.y), (b.p.z - camera.position.z) / d, d - 0.5) && !b.caught) continue;
    html += `<div class="${b.role === 'seeker' ? 'seek' : ''}${b.caught ? ' ghost' : ''}" style="left:${((_v.x + 1) / 2 * innerWidth).toFixed(0)}px;top:${((1 - _v.y) / 2 * innerHeight).toFixed(0)}px">${esc(b.name)}${rosterOf(b.id)?.away ? ' (away)' : ''}</div>`;
  }
  if (wrap._h !== html) { wrap._h = html; wrap.innerHTML = html; }
}
let toastN = 0;
function toast(msg) { const d = document.createElement('div'); d.innerHTML = msg; $('toast').appendChild(d); if ($('toast').children.length > 3) $('toast').firstChild.remove(); setTimeout(() => d.remove(), 2600); toastN++; }
let bigT = 0;
function big(title, sub) { $('big').innerHTML = `<div class="display">${title}</div>${sub ? `<small>${sub}</small>` : ''}`; $('big').style.opacity = 1; clearTimeout(bigT); bigT = setTimeout(() => { $('big').style.opacity = 0; }, 2200); $('big').style.transition = 'opacity .4s'; }
function scoreTable(round) {
  const rows = [...G.roster].sort((a, b) => (b.score + (round ? 0 : b.rp)) - (a.score + (round ? 0 : a.rp)));
  return `<table class="sb"><tr><th>Player</th><th>Role</th><th>Result</th><th>Camo</th><th>Round</th><th>Total</th></tr>${rows.map(r => {
    const res = r.role === 'hider' ? (r.caught ? `found at ${fmt(r.surv)}` : (G.phase === 'results' ? 'survived!' : 'hiding')) : `${r.spots || 0} found`;
    const camo = r.role === 'hider' && r.camo != null ? `<span class="bar"><i style="width:${r.camo}%"></i></span>${r.camo}%` : '';
    return `<tr class="${r.id === G.me ? 'me' : ''}"><td><span style="display:inline-block;width:10px;height:14px;border:2px solid #2b2622;background:${r.accent};vertical-align:middle;margin-right:6px"></span>${esc(r.name)}${r.bot ? ' <small style="opacity:.6">bot</small>' : ''}${r.away ? ' <small style="opacity:.6">away</small>' : ''}</td><td><span class="pill ${r.role === 'hider' ? 'h' : 's'}">${r.role}</span></td><td>${res}</td><td>${camo}</td><td>${r.rp >= 0 ? '+' : ''}${r.rp}</td><td>${r.score + (G.phase === 'results' ? 0 : r.rp)}</td></tr>`;
  }).join('')}</table>`;
}
function showScore(on) { if (on && inGame()) { $('scoreBody').innerHTML = `<h2 class="display">Round ${G.round}</h2>` + scoreTable(); $('score').classList.remove('hide'); } else $('score').classList.add('hide'); }
let resShownAt = 0;
function showResults() {
  const m = rosterOf(G.me); const host = isHost();
  const hiders = G.roster.filter(r => r.role === 'hider'), survived = hiders.filter(r => !r.caught).length;
  let title = survived === 0 ? 'Seekers win the round' : survived === hiders.length ? 'Nobody got found!' : `${survived} of ${hiders.length} hiders survived`;
  let sub = '';
  if (m && m.role === 'hider') sub = m.caught ? 'You were found. Paint harder.' : 'You survived. Absolute wallpaper.';
  if (m && m.role === 'seeker') sub = `You found ${m.spots || 0}.`;
  if (G.final) {
    const top = [...G.roster].sort((a, b) => b.score - a.score)[0];
    title = top ? `${esc(top.name)} wins!` : 'Game over'; sub = top && top.id === G.me ? 'Champion of standing still.' : 'Good game.';
    if (top && top.id === G.me) sfx.win(); else sfx.lose();
  } else if (m) { if ((m.role === 'hider' && !m.caught) || (m.role === 'seeker' && (m.spots || 0) > 0)) sfx.win(); else sfx.lose(); }
  const nextTxt = G.final ? '' : `<span id="resNext" class="muted">Next round in <b id="resN">${Math.ceil(G.phaseLeft())}</b>s. Roles rotate.</span>`;
  $('resBody').innerHTML = `<div class="row spread"><h2 class="display" style="margin:0">${title}</h2><span class="muted">Round ${G.round}${G.totalRounds ? ' of ' + G.totalRounds : ''} | ${esc(MAP_BY_ID[G.mapId].name)}</span></div><p class="muted" style="margin:4px 0 10px">${sub}</p>${scoreTable(true)}
    <div class="row" style="margin-top:14px">${G.final ? (host ? `<button class="btn primary center" id="bAgain" style="max-width:240px">Play again</button>` : '<span class="muted">Waiting for the host</span>') : (host ? `<button class="btn primary center" id="bNext" style="max-width:240px">Next round now</button>` : '')}
    ${G.mode === 'online' && host ? `<button class="btn center" id="bToLobby" style="max-width:200px">Back to lobby</button>` : ''}<button class="btn center" id="bResQuit" style="max-width:200px">${G.mode === 'online' ? 'Leave room' : 'Menu'}</button> ${nextTxt}</div>`;
  $('results').classList.remove('hide'); resShownAt = performance.now();
  if ($('bNext')) $('bNext').onclick = () => { if (isHost() && G.phase === 'results') G.phaseEnd = G.time; };
  if ($('bAgain')) $('bAgain').onclick = () => { if (G.mode === 'solo') startSolo(); else { G.final = false; hostStartRound(true); } };
  if ($('bToLobby')) $('bToLobby').onclick = () => hostToLobby();
  // leaving an online room from here takes a second press: seekers mashing Space at the buzzer should not drop out of the room
  let armed = 0;
  $('bResQuit').onclick = () => {
    if (G.mode !== 'online' || performance.now() - armed < 3000) { quitToMenu(); return; }
    armed = performance.now(); $('bResQuit').textContent = 'Press again to leave'; sfx.ui();
    setTimeout(() => { const q = $('bResQuit'); if (q) q.textContent = 'Leave room'; }, 3000);
  };
  // nothing is focused at first (so a held Space or Enter from the round does nothing); Tab or an arrow key picks a button
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

// ------------------------------------------------------------------ screens
function show(id) { hideScreens(); $('hud').classList.add('hide'); $(id).classList.remove('hide'); const f = $(id).querySelector('[data-autofocus]') || $(id).querySelector('button, input'); if (f) setTimeout(() => f.focus({ preventScroll: true }), 30); }
let backTo = 'menu';
function onEscape() {
  if (G.paused) { resume(); return; }
  if (inGame() || (['hide', 'seek'].includes(G.phase) && !$('hud').classList.contains('hide'))) { pause(); return; }
  if (!$('how').classList.contains('hide') || !$('settings').classList.contains('hide')) { goBack(); return; }
  if (!$('solo').classList.contains('hide')) { show('menu'); return; }
  if (!$('online').classList.contains('hide')) { if (G.net) { leaveOnline().then(() => { G.mode = null; G.phase = 'menu'; renderOnlineHome(); }); } else show('menu'); }
}
function goBack() { if (backTo === 'pause') { hideScreens(); $('pause').classList.remove('hide'); $('hud').classList.remove('hide'); $('bResume').focus(); } else show(backTo); }
function pause() { G.paused = true; keys.clear(); $('pauseNote').textContent = G.mode === 'online' ? 'The game keeps running for everyone else. Stay put!' : 'Game paused.'; $('pause').classList.remove('hide'); $('bPLobby').classList.toggle('hide', !(G.mode === 'online' && isHost())); $('bResume').focus(); }
function resume() { G.paused = false; $('pause').classList.add('hide'); }
function quitToMenu() {
  if (G.mode === 'online') leaveOnline();
  G.mode = null; G.phase = 'menu'; G.paused = false; clearBodies(); G.roster = []; G.attract = true; G.round = 0;
  $('blind').classList.add('hide'); sfx.ambience(false); show('menu'); updateNetTag();
}
function hostToLobby() { if (!isHost()) return; G.phase = 'lobby'; G.round = 0; G.roster = []; clearBodies(); G.net.room.send('rs', { phase: 'lobby', round: 0, cfg: G.cfg, total: G.cfg.rounds, ro: [], sp: {} }); toLobby(); }
function toLobby() { clearBodies(); G.attract = true; G.paused = false; $('blind').classList.add('hide'); show('online'); renderLobby(); }
function chipRow(el, opts, cur, onPick) {
  el.innerHTML = opts.map(o => `<button class="chip${o.v === cur ? ' on' : ''}" data-v="${o.v}">${o.l}${o.s ? `<small>${o.s}</small>` : ''}</button>`).join('');
  el.querySelectorAll('button').forEach(b => b.onclick = () => { sfx.ui(); const o = opts.find(x => String(x.v) === b.dataset.v); onPick(o.v); el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
}
function mapCards(el, cur, onPick, allowRotate) {
  const list = (allowRotate ? [{ id: 'rotate', name: 'Rotate maps', blurb: 'A new map every round.', chips: ['#c8643b', '#e0a93b', '#9bb08a', '#2f7f7a', '#2d3a5c'] }] : []).concat(MAPS);
  el.innerHTML = list.map((m, i) => `<button class="mapc${m.id === cur ? ' on' : ''}" data-id="${m.id}"><div class="strip">${m.chips.map(c => `<i style="background:${c}"></i>`).join('')}</div><div class="no">${m.id === 'rotate' ? 'ALL' : 'No. ' + String(MAPS.indexOf(m) + 1).padStart(3, '0')}</div><div class="nm">${esc(m.name)}</div><div class="ds">${esc(m.blurb)}</div></button>`).join('');
  el.querySelectorAll('button').forEach(b => b.onclick = () => { sfx.ui(); onPick(b.dataset.id); el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
}
function renderSolo() {
  const s = SET.solo; const save = () => localStorage.setItem('bi_solo', JSON.stringify(s));
  mapCards($('soloMaps'), s.map, v => { s.map = v; save(); if (v !== 'rotate') { loadMap(v); } }, true);
  chipRow($('soloRole'), [{ v: 'rotate', l: 'Take turns' }, { v: 'hider', l: 'Hider' }, { v: 'seeker', l: 'Seeker' }], s.role, v => { s.role = v; save(); });
  chipRow($('soloBots'), [2, 3, 4, 5, 6, 7].map(v => ({ v, l: String(v) })), s.bots, v => { s.bots = v; save(); });
  chipRow($('soloSkill'), Object.keys(SKILL).map(k => ({ v: k, l: SKILL[k].name })), s.skill, v => { s.skill = v; save(); });
  chipRow($('soloHide'), [25, 40, 60].map(v => ({ v, l: v + 's' })), s.hide, v => { s.hide = v; save(); });
  chipRow($('soloSeek'), [90, 150, 210].map(v => ({ v, l: fmt(v) })), s.seek, v => { s.seek = v; save(); });
  chipRow($('soloRounds'), [2, 4, 6, 10].map(v => ({ v, l: String(v) })), s.rounds, v => { s.rounds = v; save(); });
}
function startSolo(opts) {
  if (G.net) leaveOnline();
  const s = Object.assign({}, SET.solo, opts || {});
  G.mode = 'solo'; G.cfg = defaultCfg(s); G.final = false;
  hostStartRound(true);
}
function renderOnlineHome() {
  show('online');
  $('onView').innerHTML = `<div class="row spread"><h2 class="display">Play online</h2><button class="back" id="bOnBack">&larr; Back</button></div>
  <p class="muted">Make a room and send the link to your friends. 2 to 8 players on their own devices. Bots can fill empty spots.</p>
  <h3>Your name</h3><input type="text" id="onName" maxlength="14" value="${esc(SET.name)}">
  <h3>Start a room</h3><button class="btn primary" id="bCreate" style="max-width:320px">Create room</button>
  <h3>Join a room</h3><div class="row"><input type="text" id="onCode" maxlength="7" placeholder="BI12345" style="max-width:220px;text-transform:uppercase;letter-spacing:3px"><button class="btn teal center" id="bJoin" style="max-width:140px">Join</button></div>`;
  const nm = () => { const v = $('onName').value.trim().slice(0, 14); if (v) { SET.name = v; localStorage.setItem('bi_name', v); } };
  $('bOnBack').onclick = () => show('menu');
  $('bCreate').onclick = () => { nm(); joinRoom(newRoomCode()); };
  $('bJoin').onclick = () => { nm(); const c = cleanCode($('onCode').value); if (!c) { toast('Codes look like BI12345'); return; } joinRoom(c); };
  $('onCode').onkeydown = e => { if (e.code === 'Enter') $('bJoin').click(); };
  setTimeout(() => { const b = $('bCreate'); if (b) b.focus(); }, 30);
}
function renderLobby() {
  const n = G.net; if (!n || !n.room || G.phase !== 'lobby') return;
  if (!$('online').classList.contains('hide') && document.activeElement && document.activeElement.tagName === 'INPUT') return;
  const room = n.room, host = room.isHost && n.hostReady, list = room.players;
  const cfg = G.cfg;
  const link = location.origin + location.pathname + '#room=' + n.code;
  const lk = JSON.stringify([list.map(p => p.id + p.name), cfg, host, n.hostReady]);
  if (lk === n.lobbyKey && $('onView').querySelector('#bLeave')) return; n.lobbyKey = lk;
  const focusId = document.activeElement && document.activeElement.id;
  $('onView').innerHTML = `<div class="row spread"><div><div class="muted" style="font-weight:800;letter-spacing:2px;font-size:12px">ROOM CODE</div><div class="code">${n.code}</div></div>
    <div class="row"><button class="btn center" id="bCopy" style="width:auto">Copy link</button><button class="btn center" id="bLeave" style="width:auto">Leave</button></div></div>
    <h3>Players (${list.length}/${MAX_PLAYERS})</h3><div class="plist">${list.map((p, i) => `<div class="pl"><i style="background:${ACCENTS[i % 8]}"></i>${esc(p.name)}${p.id === G.me ? ' (you)' : ''}<small>${i === 0 ? 'host' : ''}</small></div>`).join('')}</div>
    <h3>Map ${host ? '' : '(host picks)'}</h3><div class="maps" id="lobMaps"></div>
    <div class="row" style="gap:24px;align-items:flex-start"><div><h3>Fill with bots up to</h3><div class="chips" id="lobBots"></div></div><div><h3>Bot skill</h3><div class="chips" id="lobSkill"></div></div>
    <div><h3>Hide</h3><div class="chips" id="lobHide"></div></div><div><h3>Seek</h3><div class="chips" id="lobSeek"></div></div><div><h3>Rounds</h3><div class="chips" id="lobRounds"></div></div></div>
    <div class="row" style="margin-top:16px">${host ? `<button class="btn primary center" id="bStart" style="max-width:320px">${list.length < 2 && cfg.bots < 2 ? 'Start (add bots or friends first)' : 'Start the game'}</button>` : `<button class="btn center" disabled style="max-width:420px">${n.hostReady ? 'Waiting for the host to start' : 'Connecting...'}</button>`}</div>
    <p class="muted">Share: <span style="user-select:text">${esc(link)}</span></p>`;
  const upd = (k, v) => { if (!(room.isHost && n.hostReady)) return; cfg[k] = v; broadcastRS(); renderLobby(); };
  mapCards($('lobMaps'), cfg.map, v => upd('map', v), true);
  chipRow($('lobBots'), [0, 3, 4, 5, 6, 8].map(v => ({ v, l: v ? String(v) : 'None' })), cfg.bots, v => upd('bots', v));
  chipRow($('lobSkill'), Object.keys(SKILL).map(k => ({ v: k, l: SKILL[k].name })), cfg.skill, v => upd('skill', v));
  chipRow($('lobHide'), [25, 40, 60].map(v => ({ v, l: v + 's' })), cfg.hide, v => upd('hide', v));
  chipRow($('lobSeek'), [90, 150, 210].map(v => ({ v, l: fmt(v) })), cfg.seek, v => upd('seek', v));
  chipRow($('lobRounds'), [2, 4, 6, 10].map(v => ({ v, l: String(v) })), cfg.rounds, v => upd('rounds', v));
  if (!host) $('onView').querySelectorAll('.chip, .mapc').forEach(b => b.disabled = true);
  $('bCopy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(link).then(() => toast('Link copied'), () => toast(link)); };
  $('bLeave').onclick = () => { leaveOnline().then(() => { G.mode = null; G.phase = 'menu'; renderOnlineHome(); }); };
  if (host) $('bStart').onclick = () => { if (room.players.length < 2 && cfg.bots < 2) { toast('Need at least 2 players. Add bots or invite friends.'); return; } G.final = false; hostStartRound(true); };
  if (focusId && $(focusId)) $(focusId).focus({ preventScroll: true });
}
function renderSettings() {
  chipRow($('setGfx'), [{ v: 'auto', l: 'Auto' }, { v: 'low', l: 'Low' }, { v: 'high', l: 'High' }], SET.gfx, v => { SET.gfx = v; localStorage.setItem('bi_gfx', v); applyQuality(); });
  chipRow($('setFps'), [{ v: 0, l: 'Off' }, { v: 1, l: 'On' }], SET.fps ? 1 : 0, v => { SET.fps = !!v; localStorage.setItem('bi_fps', v ? '1' : '0'); $('fps').classList.toggle('hide', !SET.fps); });
  chipRow($('setVol'), [0, 0.3, 0.6, 1].map(v => ({ v, l: v ? Math.round(v * 100) + '%' : 'Mute' })), [0, 0.3, 0.6, 1].reduce((a, b) => Math.abs(b - sfx.vol) < Math.abs(a - sfx.vol) ? b : a), v => { sfx.unlock(); sfx.setVol(v); sfx.ui(); });
  chipRow($('setTurn'), [0.6, 1, 1.5].map(v => ({ v, l: { 0.6: 'Slow', 1: 'Normal', 1.5: 'Fast' }[v] })), SET.turn, v => { SET.turn = v; localStorage.setItem('bi_turn', v); });
  chipRow($('setInv'), [{ v: 0, l: 'Off' }, { v: 1, l: 'On' }], SET.inv ? 1 : 0, v => { SET.inv = !!v; localStorage.setItem('bi_inv', v ? '1' : '0'); });
  $('setName').value = SET.name; $('setName').onchange = () => { const v = $('setName').value.trim().slice(0, 14); if (v) { SET.name = v; localStorage.setItem('bi_name', v); } };
}
$('bSolo').onclick = () => { sfx.unlock(); renderSolo(); show('solo'); };
$('bOnline').onclick = () => { sfx.unlock(); renderOnlineHome(); };
$('bHow').onclick = () => { backTo = 'menu'; show('how'); };
$('bSettings').onclick = () => { backTo = 'menu'; renderSettings(); show('settings'); };
$('bSoloGo').onclick = () => { sfx.unlock(); startSolo(); };
$('bResume').onclick = resume;
$('bPHow').onclick = () => { backTo = 'pause'; hideScreens(); $('how').classList.remove('hide'); $('how').querySelector('button').focus(); };
$('bPSettings').onclick = () => { backTo = 'pause'; renderSettings(); hideScreens(); $('settings').classList.remove('hide'); $('settings').querySelector('button').focus(); };
$('bPLobby').onclick = () => { G.paused = false; hostToLobby(); };
$('bQuit').onclick = quitToMenu;
document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => goBack());

// ------------------------------------------------------------------ touch controls (phones only)
let isTouch = matchMedia('(pointer: coarse)').matches;
function touchUI() {
  const el = $('touch'); el.classList.toggle('hide', !isTouch);
  if (!isTouch || el.children.length) return;
  el.innerHTML = `<div class="stick" id="tStick"><i></i></div>`;
  const btns = [['Space', 'Jump / Spot', 14, 6], ['KeyJ', 'Paint', 84, 6], ['KeyF', 'Sample', 154, 6], ['KeyE', '\u21BB', 14, 76], ['KeyQ', '\u21BA', 84, 76], ['KeyR', 'Blend', 154, 76], ['KeyB', 'Wall', 14, 146], ['Digit2', 'Lump', 84, 146], ['Digit1', 'Stand', 154, 146]];
  for (const [code, label, r, bt] of btns) {
    const b = document.createElement('button'); b.className = 'tb'; b.textContent = label; b.style.right = r + 'px'; b.style.bottom = (bt + 20) + 'px';
    b.addEventListener('touchstart', e => { e.preventDefault(); sfx.unlock(); keys.add(code); pressed.add(code); }, { passive: false });
    b.addEventListener('touchend', e => { e.preventDefault(); keys.delete(code); }, { passive: false });
    el.appendChild(b);
  }
  const st = $('tStick'), knob = st.firstElementChild; let sid = null, c0 = null;
  st.addEventListener('touchstart', e => { const t = e.changedTouches[0]; sid = t.identifier; const r = st.getBoundingClientRect(); c0 = [r.left + r.width / 2, r.top + r.height / 2]; e.preventDefault(); }, { passive: false });
  st.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === sid) { const dx = clamp((t.clientX - c0[0]) / 50, -1, 1), dy = clamp((t.clientY - c0[1]) / 50, -1, 1); knob.style.transform = `translate(${dx * 36}px,${dy * 36}px)`; keys.delete('KeyW'); keys.delete('KeyS'); keys.delete('KeyA'); keys.delete('KeyD'); if (dy < -0.3) keys.add('KeyW'); if (dy > 0.3) keys.add('KeyS'); if (dx < -0.3) keys.add('KeyA'); if (dx > 0.3) keys.add('KeyD'); } e.preventDefault(); }, { passive: false });
  st.addEventListener('touchend', e => { sid = null; knob.style.transform = ''; ['KeyW', 'KeyS', 'KeyA', 'KeyD'].forEach(k => keys.delete(k)); }, { passive: false });
}
addEventListener('touchstart', () => { if (!isTouch) { isTouch = true; touchUI(); } }, { passive: true });

// ------------------------------------------------------------------ main loop
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - last; last = now; FPS.tick(ms);
  const dt = Math.min(0.1, ms / 1000);
  acc += dt; let n = 0;
  while (acc >= SIM_DT && n < 6) { simStep(SIM_DT); acc -= SIM_DT; n++; }
  if (n >= 6) acc = 0;
  render(dt, acc / SIM_DT);
}
// a hidden tab gets no animation frames: if the host alt-tabs, keep the round (timers, bots, network) ticking from a timer
setInterval(() => {
  if (!document.hidden || G.mode !== 'online' || !isHost() || G.phase === 'lobby') return;
  const now = performance.now(), el = Math.min(1.5, (now - last) / 1000); if (el < 0.2) return;
  last = now; netInterp(now);
  for (let i = 0, n = Math.round(el / SIM_DT); i < n; i++) simStep(SIM_DT);
}, 500);
function render(dt, alpha) {
  const now = performance.now();
  if (G.mode === 'online') { netInterp(now); netTick(now); }
  for (const b of G.bodies.values()) {
    const r = b.blok.root;
    const x = b.ctrl === 'net' ? b.p.x : lerp(b.pp.x, b.p.x, alpha), y = b.ctrl === 'net' ? b.p.y : lerp(b.pp.y, b.p.y, alpha), z = b.ctrl === 'net' ? b.p.z : lerp(b.pp.z, b.p.z, alpha);
    r.position.set(x, y, z); r.rotation.y = b.yaw;
    b.blok.pose = b.pose; b.blok.eyesOn = b.eyesOn;
    if (b.caught) { b.ghostT = (b.ghostT || 0) + dt; r.position.y += Math.min(2.5, b.ghostT * 0.8); r.visible = b.ghostT < 3.5; }
    else r.visible = true;
    b.blok.animate(dt, b.speed, b.ground !== false);
    // footsteps + footprints (hiders, not sneaking)
    if (!b.caught && b.speed > 0.5 && b.ground !== false && G.phase !== 'lobby') {
      b.stepAcc += b.speed * dt;
      if (b.stepAcc > 0.55) { b.stepAcc = 0; b.foot ^= 1; const side = b.foot ? 0.12 : -0.12; if (b.role === 'hider' && !b.sneak) addFootprint(x + Math.cos(b.yaw) * side, y, z - Math.sin(b.yaw) * side, b.yaw); const d = distTo(b); if (d < 16) sfx.step((b.sneak ? 0.3 : 1) * (1 - d / 16)); }
    }
  }
  const m = me();
  if (m && m.role === 'seeker' && !m.caught && !G.attract) m.blok.root.visible = !(G.phase === 'seek' || G.phase === 'hide');
  updateCamera(dt);
  if (G.attract && !G.world) loadMap('alley');
  updateFootprints(); updateParticles(dt);
  if (!G.attract && G.phase !== 'menu' && G.phase !== 'lobby') updateHUD(dt); else { $('tags').innerHTML = ''; $('danger').style.opacity = 0; }
  if (G.phase === 'results' && $('resN')) $('resN').textContent = Math.ceil(G.phaseLeft());
  if (GFX.shadows && G.world) { const t = m && !m.caught ? m.p : { x: camera.position.x, z: camera.position.z }; sun.target.position.set(t.x, 0, t.z); sun.position.set(t.x + G.sunDir.x * 50, G.sunDir.y * 50, t.z + G.sunDir.z * 50); }
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
}
// keep the sim (and the host) alive while the tab is hidden
setInterval(() => {
  if (!document.hidden || G.mode !== 'online') return;
  const now = performance.now(); let dt = Math.min(0.5, (now - last) / 1000); last = now;
  while (dt > 0) { const s = Math.min(SIM_DT * 3, dt); simStep(s); dt -= s; }
  netTick(now);
}, 100);
addEventListener('pagehide', () => { const n = G.net; if (n && n.room) { try { n.room.send('bye', {}); n.room.leave(); } catch (e) { } } });

// ------------------------------------------------------------------ boot
applyQuality(); resize(); renderSettings();
$('fps').classList.toggle('hide', !SET.fps);
touchUI();
loadMap('alley');
// a few posed Bloks for the title screen
show('menu');
requestAnimationFrame(frame);
const hm = /#room=([A-Za-z0-9]+)/.exec(location.hash);
if (hm) { const c = cleanCode(hm[1]); if (c) { renderOnlineHome(); joinRoom(c); } }

// ------------------------------------------------------------------ test hook
window.__test = {
  G, SET, MAPS,
  state() { const m = me(); return { phase: G.phase, mode: G.mode, round: G.round, map: G.mapId, left: G.phaseLeft(), me: m ? { role: m.role, caught: m.caught, x: m.p.x, z: m.p.z, pose: m.pose, panels: m.panels.slice(), paint: m.paint, brush: m.brush } : null, roster: G.roster.map(r => ({ ...r })), host: isHost(), net: G.net ? { code: G.net.code, players: G.net.room.players.map(p => p.name), hostId: G.net.room.hostId } : null, bodies: [...G.bodies.values()].map(b => ({ id: b.id, role: b.role, ctrl: b.ctrl, caught: b.caught, x: +b.p.x.toFixed(2), z: +b.p.z.toFixed(2), pose: b.pose, panels: b.panels.join('.'), state: b.brain && b.brain.state })) }; },
  startSolo(o) { sfx.unlock(); startSolo(o); },
  joinRoom, leaveOnline, hostStartRound: () => hostStartRound(true), quitToMenu,
  skip(sec) { G.phaseEnd -= sec; if (G.mode === 'online') broadcastRS(); },
  setPhaseLeft(sec) { G.phaseEnd = G.time + sec; if (G.mode === 'online') broadcastRS(); },
  key(code, ms = 120) { keys.add(code); pressed.add(code); setTimeout(() => keys.delete(code), ms); },
  teleport(x, z, yaw) { const m = me(); if (!m) return; m.p.x = m.pp.x = x; m.p.z = m.pp.z = z; m.p.y = G.world.groundAt(x, z, 0.3, 3); if (yaw != null) { m.yaw = yaw; } },
  setCam(yaw, pitch) { CAM.yaw = yaw; if (pitch != null) CAM.pitch = pitch; },
  aimAt(id) { const m = me(), h = G.bodies.get(id); if (!m || !h) return; h.blok.panelPos(1, _v); CAM.yaw = Math.atan2(_v.x - m.p.x, _v.z - m.p.z); const d = Math.hypot(_v.x - m.p.x, _v.z - m.p.z); CAM.pitch = 0.3 - Math.atan2(_v.y - (m.p.y + 1.48), d); },
  rate(id) { const b = G.bodies.get(id || G.me); return b ? rateBody(b) : null; },
  spots() { return G.spots.length; },
  fps() { return FPS.last; },
  advance(sec) { const n = Math.round(sec / SIM_DT); for (let i = 0; i < n; i++) { simStep(SIM_DT); for (const b of G.bodies.values()) { b.blok.root.position.set(b.p.x, b.p.y, b.p.z); b.blok.root.rotation.y = b.yaw; b.blok.pose = b.pose; if (i % 6 === 0) { b.blok.animate(SIM_DT * 6, b.speed, true); b.blok.root.updateMatrixWorld(true); } } } return G.phase; },
  stats() { const t0 = performance.now(); for (let i = 0; i < 30; i++) simStep(SIM_DT); const sim = (performance.now() - t0) / 30; const t1 = performance.now(); renderer.render(scene, camera); const ren = performance.now() - t1; return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, simMs: +sim.toFixed(2), renderSubmitMs: +ren.toFixed(1), geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, programs: renderer.info.programs.length }; },
  gfx(v) { SET.gfx = v; applyQuality(); return wanted(); },
  loadMap(id) { loadMap(id); },
  showMap(id, x, y, z, tx, ty, tz) { loadMap(id); G.attract = false; camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); CAM.freeze = true; },
  isHost,
};
