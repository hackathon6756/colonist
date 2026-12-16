// Tethered: main game (rendering, input, camera, rules, UI, online glue).
import * as THREE from './three.module.min.js';
import { buildCourse, ZONES } from './course.js';
import { World, Body, C } from './physics.js';
import * as ART from './art.js';
import { Sfx } from './audio.js';
import { Room, newRoomCode, cleanCode, MAX_PLAYERS } from './net.js';

const $ = (id) => document.getElementById(id);
const sfx = new Sfx();
const course = buildCourse();
const zoneY = course.zoneY;
const TOP = course.summitY;
const DT = 1 / 120;
const SETTINGS = Object.assign({ sens: 1, invert: false, assist: true, quality: 'auto', fps: false, shake: true, mouseLook: false, camSpeed: 1 }, safeJSON(localStorage.getItem('tethered_settings')));
if (!['auto', 'low', 'medium', 'high'].includes(SETTINGS.quality)) SETTINGS.quality = 'auto';
function saveSettings() { localStorage.setItem('tethered_settings', JSON.stringify(SETTINGS)); }
// Graphics ladder. Low = 1, Medium = 3, High = 5. Auto walks the whole ladder based on measured frame rate.
const QL = [
  { name: 'Lowest', pr: 0.6, shadow: 0, low: true, part: 0.35, draw: 80, clouds: 0.3, city: false },
  { name: 'Low', pr: 0.75, shadow: 0, low: true, part: 0.5, draw: 100, clouds: 0.45, city: false },
  { name: 'Medium-', pr: 0.9, shadow: 1024, low: false, part: 0.75, draw: 160, clouds: 0.7, city: true },
  { name: 'Medium', pr: 1, shadow: 1024, low: false, part: 1, draw: 220, clouds: 1, city: true },
  { name: 'High-', pr: 1.25, shadow: 2048, low: false, part: 1, draw: 500, clouds: 1, city: true },
  { name: 'High', pr: 1.5, shadow: 2048, low: false, part: 1, draw: 500, clouds: 1, city: true },
];
const FIXED_Q = { low: 1, medium: 3, high: 5 };
let autoLvl = parseInt(localStorage.getItem('tethered_autolvl'), 10); if (!(autoLvl >= 0 && autoLvl <= 5)) autoLvl = 3;
let qLevel = SETTINGS.quality === 'auto' ? autoLvl : FIXED_Q[SETTINGS.quality];
const BEST_KEY = 'tethered_best_v1';
let BEST = safeJSON(localStorage.getItem(BEST_KEY));
function safeJSON(s) { try { return JSON.parse(s || '{}') || {}; } catch (e) { return {}; } }
const MODES = {
  beginner: { label: 'Beginner', desc: 'Checkpoint at the start of every zone. Falls still sting, just less.' },
  normal: { label: 'Normal', desc: 'No checkpoints. Fall, and you start from wherever you land.' },
  rising: { label: 'Rising Tide', desc: 'A glowing flood climbs after you. Stay above it or get rinsed.' },
};
let selMode = localStorage.getItem('tethered_mode') || 'normal'; if (!MODES[selMode]) selMode = 'normal';
const fmtTime = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------------------------------------------------------------- renderer + scene
const canvas = $('c');
// antialiasing is fixed when the context is created: on for Medium and up (Auto remembers where it settled last time)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: qLevel >= 2, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = QL[qLevel].shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x1d3a3c, 40, 300);
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 3000);
const hemi = new THREE.HemisphereLight(0x9fd6cf, 0x2a3328, 1.3); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.castShadow = true;
sun.shadow.mapSize.set(QL[qLevel].shadow || 1024, QL[qLevel].shadow || 1024); const SC = sun.shadow.camera; SC.left = -24; SC.right = 24; SC.top = 24; SC.bottom = -24; SC.near = 1; SC.far = 105; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
scene.add(sun); scene.add(sun.target);
const SUN_DIR = new THREE.Vector3(0.45, 0.8, 0.35).normalize();
const sky = ART.makeSky(); scene.add(sky);
const water = ART.makeWater(); scene.add(water);
const city = ART.makeCity(zoneY); scene.add(city);
const spire = ART.makeSpire(zoneY, TOP); scene.add(spire);
const stormClouds = ART.makeClouds(zoneY[4] - 10, zoneY[5] + 5, 70); scene.add(stormClouds);
const lowClouds = ART.makeClouds(60, 140, 30); scene.add(lowClouds);
const planet = ART.makePlanet(); planet.position.set(-420, TOP + 60, -620); scene.add(planet);
const tide = ART.makeTide(); tide.visible = false; scene.add(tide);
const particles = new ART.Particles(scene);
const chainView = new ART.ChainView(scene);

// platforms, hazards, signs
const platViews = [];
const beltMaps = [];
const netView = ART.makeNets(course.nets.map(id => course.plats[id])); scene.add(netView);
// Static platforms are merged into tall vertical chunks (one mesh per material per chunk) so the whole
// tower costs a few dozen draw calls instead of a thousand. Moving and breakable ones stay separate.
const CHUNK_H = 18, chunks = new Map();
const isStatic = (p) => !p.motion && p.t !== 'crumble' && p.t !== 'vanish' && !p.conv && !p.summit;
for (const p of course.plats) {
  if (p.net) { platViews[p.id] = netView; continue; }
  let v;
  if (isStatic(p)) {
    const band = Math.floor((p.by + p.hy) / CHUNK_H);
    let ch = chunks.get(band); if (!ch) { ch = new THREE.Group(); ch.userData.y = (band + 0.5) * CHUNK_H; chunks.set(band, ch); }
    const raw = ART.buildPlatform(p, { raw: true }); raw.position.set(p.bx, p.by, p.bz); raw.rotation.y = p.byaw; ch.add(raw);
    v = new THREE.Group(); // stand-in that only carries userData (checkpoint ring, flag)
  } else {
    v = ART.buildPlatform(p, { raw: !!p.conv }); v.position.set(p.bx, p.by, p.bz); v.rotation.y = p.byaw; scene.add(v);
  }
  platViews[p.id] = v;
  if (p.conv) {
    const main = v.children[0]; const mats = main.material.slice(); const top = mats[2].clone(); top.map = mats[2].map.clone(); top.map.needsUpdate = true;
    top.map.repeat.set(p.hx * 2 / 2.5, p.hz * 2 / 2.5); if (p.conv < 0) { top.map.center.set(0.5, 0.5); top.map.rotation = Math.PI; }
    mats[2] = top; main.material = mats; beltMaps.push([p, top.map]);
    ART.bake(v, { proxy: true });
  }
  if (p.cp && !p.start) {
    const zc = new THREE.Color(ZONES[p.zone].accent);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.07, 6, 32), new THREE.MeshBasicMaterial({ color: zc }));
    ring.rotation.x = Math.PI / 2; ring.position.set(p.bx, p.by + p.hy + 0.06, p.bz); scene.add(ring); v.userData.cpRing = ring;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.6 }));
    const ox = Math.cos(p.th) * (p.hz - 0.4), oz = Math.sin(p.th) * (p.hz - 0.4);
    pole.position.set(p.bx + ox, p.by + p.hy + 1.3, p.bz + oz); scene.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshStandardMaterial({ color: zc, side: THREE.DoubleSide, emissive: zc, emissiveIntensity: 0.3 }));
    flag.position.set(pole.position.x, pole.position.y + 1.0, pole.position.z); flag.position.x += 0.45 * Math.cos(p.th + 1.57); flag.position.z += 0.45 * Math.sin(p.th + 1.57); flag.rotation.y = -p.th; scene.add(flag); v.userData.flag = flag;
  }
}
// each chunk also gets a single shadow-only proxy (seen by the sun's shadow camera, not the main camera)
for (const ch of chunks.values()) { ART.bake(ch, { tint: true, proxy: true }); scene.add(ch); }
const SHADOW_LAYER = ART.SHADOW_LAYER;
sun.shadow.camera.layers.enable(SHADOW_LAYER);
const chunkList = [...chunks.values()];
const hazViews = course.hazards.map(h => { const g = ART.buildHazard(h); scene.add(g); return g; });
const signViews = course.signs.map(s => { const p = course.plats[s.pid]; const sp = ART.makeSign(s.text, ZONES[p.zone].accent); sp.position.set(p.bx, p.by + p.hy + 3.1, p.bz); scene.add(sp); return sp; });
// mark the platforms right before teamwork spots so we can coach players the first time they get there
for (let i = 0; i + 1 < course.route.length; i++) {
  const A = course.plats[course.route[i]], B = course.plats[course.route[i + 1]];
  if (A.motion || B.motion) continue;
  if ((B.by + B.hy) - (A.by + A.hy) > 3.3) A.tip = 'boost';
  else if (Math.hypot(B.bx - A.bx, B.bz - A.bz) - A.hx - B.hx > 3.3) A.tip = 'gap';
}
const TIPS = {
  solo: { gap: 'Solo tip: sprint at the gap, tap F to lob Clunk, then jump right after it.', boost: 'Solo tip: heave Clunk (F) to the wall, hop on it, jump up, then walk away to haul it in.' },
  team: { gap: 'Too far for one chain. Everyone jump at the same time. Count it down out loud.', boost: 'Boost wall: one of you stands at the wall, the other jumps on their head. Then haul.' },
};
// wind streak emitters
const lightningState = { t: 4, flash: 0 };

// ---------------------------------------------------------------- body views
const bodyViews = new Map();
function viewFor(b) {
  let v = bodyViews.get(b);
  if (v) return v;
  if (b.kind === 'ball') { const m = ART.makeClunk(); v = { kind: 'ball', ...m }; }
  else { const m = ART.makeClimber(b.color); v = { kind: 'player', ...m, phase: 0, squash: 0, sqv: 0, blink: 2 + Math.random() * 3 }; }
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.renderOrder = 1; scene.add(blob); v.blob = blob;
  if (b.tag) { v.tag = ART.makeNameTag(b.tag, '#' + b.color.toString(16).padStart(6, '0')); scene.add(v.tag); }
  scene.add(v.group); v.yaw = b.yaw; bodyViews.set(b, v);
  if (lowMats) ART.setLowMaterials(v.group, true);
  return v;
}
function clearViews() { for (const [, v] of bodyViews) { scene.remove(v.group); scene.remove(v.blob); if (v.tag) scene.remove(v.tag); } bodyViews.clear(); }

// ---------------------------------------------------------------- game state
let world = null;
const G = {
  phase: 'menu', kind: 'solo', mode: 'normal', bodies: [], players: [], locals: [], ball: null,
  time: 0, running: false, best: 0, cpIdx: 0, zoneSeen: 0, falls: 0, bigFall: 0, tideY: -5, ended: false,
  regroupT: 0, startDelay: 0, countdown: 0, hintT: 0, simAcc: 0, alpha: 1, net: null,
};
const cam = { yaw: 0, pitch: 0.32, dist: 8, focus: new THREE.Vector3(0, 2, -11), shake: 0, lastMouse: -10, curDist: 8, turnV: 0, tiltV: 0 };
window.__T = { G, course, C, get world() { return world; } };

function startPositions(n) {
  const p = course.plats[0], top = p.by + p.hy;
  const tx = -Math.sin(p.th), tz = Math.cos(p.th), rx = Math.cos(p.th), rz = Math.sin(p.th);
  const out = [];
  for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 1.1; out.push({ x: p.bx + tx * u - rx * 0.6, y: top, z: p.bz + tz * u - rz * 0.6 }); }
  return out;
}

function makeWorld(spec) {
  // spec: [{kind:'player'|'ball', local, color, tag, id}]
  clearViews();
  world = new World(course);
  const bodies = [];
  const pos = startPositions(spec.length);
  spec.forEach((s, i) => {
    const b = new Body({ kind: s.kind, local: s.local, idx: i, color: s.color, tag: s.tag, id: s.id, name: s.name });
    if (s.kind === 'ball') { b.r = 0.45; b.h = 0.9; b.waist = 0.45; }
    b.pos = { ...pos[i] }; b.yaw = course.plats[0].th + Math.PI; b.yaw = Math.atan2(-Math.sin(course.plats[0].th), Math.cos(course.plats[0].th));
    world.addBody(b); bodies.push(b); viewFor(b);
  });
  for (let i = 0; i + 1 < bodies.length; i++) world.link(bodies[i], bodies[i + 1], (bodies[i].kind === 'ball' || bodies[i + 1].kind === 'ball') ? C.BALL_LINK : C.LINK);
  G.bodies = bodies; G.players = bodies.filter(b => b.kind === 'player'); G.locals = G.players.filter(b => b.local); G.ball = bodies.find(b => b.kind === 'ball') || null;
  for (const p of course.plats) { const v = platViews[p.id]; v.visible = true; v.scale.set(1, 1, 1); v.userData.drop = 0; }
  return bodies;
}

function attract() {
  G.phase = 'menu'; G.running = false;
  makeWorld(ART.CREW.map((c, i) => ({ kind: 'player', local: true, color: c.color, name: c.name })));
  tide.visible = false;
}

function startRun(kind, mode, opts = {}) {
  G.kind = kind; G.mode = mode; G.ended = false;
  let spec;
  if (kind === 'solo') spec = [{ kind: 'player', local: true, color: ART.CREW[0].color, name: 'You' }, { kind: 'ball', local: true }];
  else if (kind === 'local2') spec = [{ kind: 'player', local: true, color: ART.CREW[0].color, name: 'P1', tag: 'P1' }, { kind: 'player', local: true, color: ART.CREW[1].color, name: 'P2', tag: 'P2' }];
  else if (kind === 'free') spec = [{ kind: 'player', local: true, color: ART.CREW[0].color, name: 'Test' }];
  else if (kind === 'quad') spec = ART.CREW.map((c, i) => ({ kind: 'player', local: true, color: c.color, name: c.name, tag: c.name }));
  else spec = opts.spec;
  makeWorld(spec);
  G.coach = null;
  G.time = 0; G.best = 0; G.cpIdx = 0; G.zoneSeen = 0; G.falls = 0; G.bigFall = 0; G.regroupT = 0; G.simAcc = 0; G.tideY = -6; G.tideWarned = 0;
  G.countdown = opts.countdown ?? 2.2; G.running = true; G.phase = 'play';
  G.t0Local = opts.t0Local || 0;
  tide.visible = mode === 'rising';
  const p0 = course.plats[0];
  cam.yaw = Math.atan2(Math.cos(p0.th) * 1 - (-Math.sin(p0.th)) * 0.9, Math.sin(p0.th) * 1 - Math.cos(p0.th) * 0.9);
  cam.yaw = camAssistYaw(G.players[0].pos); cam.pitch = 0.3; cam.focus.set(G.players[0].pos.x, G.players[0].pos.y + 1.2, G.players[0].pos.z);
  showScreen(null); $('hud').classList.add('on');
  $('hMode').textContent = (kind === 'solo' ? 'SOLO · ' : kind === 'local2' ? 'COUCH · ' : 'ONLINE · ') + MODES[mode].label.toUpperCase();
  buildBar();
  showHint(kind === 'local2' ? 'P1: WASD + Space + Left Shift, G pull · P2: Arrows + Enter + Right Shift, / pull · Q / E camera' : kind === 'solo' ? 'WASD move · Space jump · Shift sprint · F heave Clunk · G pull · Q / E turn the camera' : 'WASD move · Space jump · Shift sprint · G pull your friends up · Q / E camera', 8);
  $('netTag').style.display = kind === 'online' ? 'block' : 'none';
  sfx.unlock();
}

function endRun(win, reason) {
  if (G.ended) return; G.ended = true; G.running = false; G.phase = 'result';
  document.exitPointerLock && document.exitPointerLock();
  const mode = G.mode, rec = BEST[mode] || {};
  const h = Math.round(G.best);
  let newRec = '';
  if (h > (rec.h || 0)) { rec.h = h; newRec = 'New best height!'; }
  if (win && (!rec.t || G.time < rec.t)) { rec.t = G.time; newRec = 'New best time!'; }
  BEST[mode] = rec; localStorage.setItem(BEST_KEY, JSON.stringify(BEST));
  if (win) {
    $('resH').textContent = 'SUMMIT!'; $('resSub').textContent = G.players.length > 1 ? 'You lit the beacon together. Nobody got left dangling. This time.' : 'You and Clunk lit the beacon. Clunk would like a nap.';
    sfx.fanfare(); celebrate();
  } else {
    $('resH').textContent = reason || 'Rinsed.'; $('resSub').textContent = 'The Tide caught up at ' + h + ' m. It is undefeated at being rude.';
    sfx.gameOver();
  }
  $('resStats').innerHTML = `<div><b>${fmtTime(G.time)}</b><span>Time</span></div><div><b>${h} m</b><span>Best height</span></div><div><b>${G.falls}</b><span>Falls</span></div><div><b>${Math.round(G.bigFall)} m</b><span>Biggest fall</span></div>`;
  $('resRec').textContent = newRec;
  setTimeout(() => { if (G.phase === 'result') showScreen('result'); }, win ? 2600 : 900);
  if (G.net && G.net.room) G.net.room.send('end', { win: !!win, reason: reason || '' });
}

// ---------------------------------------------------------------- input
const keys = new Set();
const P2_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'NumpadEnter', 'Numpad0', 'ShiftRight']);
addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  sfx.unlock();
  const k = e.code;
  // a HUD button tapped with the touchpad keeps focus; in play the keyboard belongs to the climber, not that button
  // (otherwise Enter, the solo jump alias, would re-press Pause or Mute)
  if ((G.phase === 'play' || G.phase === 'paused') && document.activeElement && document.activeElement.tagName === 'BUTTON' && document.activeElement.closest('#hud')) {
    document.activeElement.blur(); if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') e.preventDefault();
  }
  if (!e.repeat) {
    if (k === 'Escape') { if (G.phase === 'play') pause(); else if (G.phase === 'paused') resume(); }
    if (k === 'KeyM') toggleMute();
    if (k === 'KeyC' && G.phase === 'play') { cam.yaw = camAssistYaw(G.locals[0] ? G.locals[0].pos : cam.focus); cam.pitch = 0.3; cam.dist = 8; }
    if (G.phase === 'play' && G.countdown <= 0) {
      const p1 = G.locals[0], p2 = G.kind === 'local2' ? G.locals[1] : null;
      if (k === 'Space' && p1) p1.input.jumpPressed = true;
      if ((k === 'Enter' || k === 'NumpadEnter' || k === 'Numpad0') && p2) p2.input.jumpPressed = true;
      if ((k === 'Enter' || k === 'NumpadEnter') && !p2 && p1 && G.kind !== 'local2') p1.input.jumpPressed = true;
      if (k === 'KeyF' && p1) p1.input.heavePressed = true;
      if ((k === 'KeyG' || (k === 'KeyF' && G.kind !== 'solo')) && p1) pullChain(p1);
      if ((k === 'Slash' || k === 'Numpad1' || k === 'ControlRight') && p2) pullChain(p2);
    }
  }
  if (G.phase === 'play' && (k === 'Space' || k.startsWith('Arrow') || k === 'Minus' || k === 'Equal' || k === 'Tab')) e.preventDefault();
  keys.add(k);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let dragging = false, lastMX = 0, lastMY = 0;
canvas.addEventListener('mousedown', (e) => {
  sfx.unlock();
  if (G.phase === 'play' && SETTINGS.mouseLook && !document.pointerLockElement && canvas.requestPointerLock) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (err) { } }
  dragging = true; lastMX = e.clientX; lastMY = e.clientY;
});
addEventListener('mouseup', () => { dragging = false; });
addEventListener('mousemove', (e) => {
  let dx = 0, dy = 0;
  if (document.pointerLockElement === canvas) { dx = e.movementX; dy = e.movementY; }
  else if (dragging) { dx = e.clientX - lastMX; dy = e.clientY - lastMY; lastMX = e.clientX; lastMY = e.clientY; }
  else return;
  if (G.phase !== 'play') return;
  const s = 0.0026 * SETTINGS.sens;
  cam.yaw -= dx * s; cam.pitch = clamp(cam.pitch + dy * s * (SETTINGS.invert ? -1 : 1), -0.45, 1.25);
  if (Math.abs(dx) + Math.abs(dy) > 1) cam.lastMouse = performance.now() / 1000;
});
// two-finger touchpad scroll zooms smoothly (touchpads send many small deltas, mouse wheels a few big ones)
canvas.addEventListener('wheel', (e) => { const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY; cam.dist = clamp(cam.dist + clamp(d, -120, 120) * 0.008, 4, 15); e.preventDefault(); }, { passive: false });
let hadLock = false;
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) hadLock = true;
  else if (hadLock && G.phase === 'play') { hadLock = false; pause(); }
});

const padPrev = [{}, {}, {}, {}];
function readPads() {
  const out = [];
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (let i = 0; i < pads.length && i < 4; i++) {
    const p = pads[i]; if (!p || !p.connected) continue;
    const dz = (v) => Math.abs(v) < 0.18 ? 0 : v;
    const b = (n) => !!(p.buttons[n] && p.buttons[n].pressed);
    const st = { lx: dz(p.axes[0] || 0), ly: dz(p.axes[1] || 0), rx: dz(p.axes[2] || 0), ry: dz(p.axes[3] || 0), jump: b(0), sprint: b(7) || b(1) || b(10), heave: b(2), pull: b(3), start: b(9) };
    const pr = padPrev[i];
    st.jumpPressed = st.jump && !pr.jump; st.heavePressed = st.heave && !pr.heave; st.pullPressed = st.pull && !pr.pull; st.startPressed = st.start && !pr.start;
    padPrev[i] = st; out[i] = st;
  }
  return out;
}

function applyInput(dt) {
  const pads = readPads();
  for (const [i, pd] of pads.entries()) if (pd && pd.startPressed) { if (G.phase === 'play') pause(); else if (G.phase === 'paused') resume(); }
  // camera from right sticks
  for (const pd of pads) if (pd && (pd.rx || pd.ry)) { cam.yaw -= pd.rx * dt * 2.6 * SETTINGS.sens; cam.pitch = clamp(cam.pitch + pd.ry * dt * 1.8 * SETTINGS.sens * (SETTINGS.invert ? -1 : 1), -0.45, 1.25); cam.lastMouse = performance.now() / 1000; }
  // keyboard camera: Q / E turn, Z / X tilt, - / = zoom (eased so it never snaps)
  if (G.phase === 'play') {
    let turn = 0, tilt = 0, zoom = 0;
    if (keys.has('KeyQ')) turn += 1; if (keys.has('KeyE')) turn -= 1;
    if (keys.has('KeyZ')) tilt -= 1; if (keys.has('KeyX')) tilt += 1;
    if (keys.has('Minus') || keys.has('NumpadSubtract')) zoom += 1; if (keys.has('Equal') || keys.has('NumpadAdd')) zoom -= 1;
    const k = 1 - Math.exp(-dt * 14);
    cam.turnV += (turn * 2.1 * SETTINGS.camSpeed - cam.turnV) * k; cam.tiltV += (tilt * 1.2 * SETTINGS.camSpeed - cam.tiltV) * k;
    if (Math.abs(cam.turnV) > 1e-3 || Math.abs(cam.tiltV) > 1e-3) {
      cam.yaw += cam.turnV * dt; cam.pitch = clamp(cam.pitch + cam.tiltV * dt * (SETTINGS.invert ? -1 : 1), -0.45, 1.25);
      if (turn || tilt) cam.lastMouse = performance.now() / 1000;
    }
    if (zoom) cam.dist = clamp(cam.dist + zoom * 7 * dt, 4, 15);
  } else { cam.turnV = cam.tiltV = 0; }
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  const frozen = G.phase !== 'play' || G.countdown > 0;
  G.locals.forEach((b, i) => {
    let ix = 0, iy = 0, jump = false, sprint = false;
    const local2 = G.kind === 'local2';
    if (i === 0) {
      if (keys.has('KeyW')) iy += 1; if (keys.has('KeyS')) iy -= 1; if (keys.has('KeyD')) ix += 1; if (keys.has('KeyA')) ix -= 1;
      if (!local2) { if (keys.has('ArrowUp')) iy += 1; if (keys.has('ArrowDown')) iy -= 1; if (keys.has('ArrowRight')) ix += 1; if (keys.has('ArrowLeft')) ix -= 1; }
      jump = keys.has('Space') || (!local2 && (keys.has('Enter') || keys.has('NumpadEnter')));
      sprint = keys.has('ShiftLeft') || (!local2 && keys.has('ShiftRight'));
    } else if (i === 1 && local2) {
      if (keys.has('ArrowUp')) iy += 1; if (keys.has('ArrowDown')) iy -= 1; if (keys.has('ArrowRight')) ix += 1; if (keys.has('ArrowLeft')) ix -= 1;
      jump = keys.has('Enter') || keys.has('NumpadEnter') || keys.has('Numpad0');
      sprint = keys.has('ShiftRight');
    }
    const pd = pads[i];
    if (pd) {
      ix += pd.lx; iy -= pd.ly; jump = jump || pd.jump; sprint = sprint || pd.sprint;
      if (!frozen) { if (pd.jumpPressed) b.input.jumpPressed = true; if (pd.heavePressed) b.input.heavePressed = true; if (pd.pullPressed) pullChain(b); }
    }
    const l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; }
    if (b.auto) return; // test autopilot drives this body
    if (frozen) { b.input.mx = b.input.mz = 0; b.input.jump = false; b.input.jumpPressed = false; b.input.heavePressed = false; return; }
    b.input.mx = fx * iy + rx * ix; b.input.mz = fz * iy + rz * ix; b.input.jump = jump; b.input.sprint = sprint;
  });
}

// ---------------------------------------------------------------- UI helpers
const screens = ['menu', 'howto', 'settings', 'online', 'pause', 'result', 'mobile'];
let screenStack = [];
function showScreen(id) { for (const s of screens) $(s).classList.toggle('on', s === id); }
// PULL: yank the climbers on your chain toward you (and up, if they are below you). Each client moves only its own
// climbers, so online the puller broadcasts its position and every client yanks its local bodies that are linked to it.
function yankToward(t, fx, fy, fz) {
  const dx = fx - t.pos.x, dz = fz - t.pos.z, d = Math.hypot(dx, dz) || 1, dy = fy - t.pos.y;
  const g = C.GRAV * (world.gravScale ? world.gravScale(t.pos.y) : 1);
  const up = dy > -0.6 ? Math.min(15, Math.sqrt(2 * g * Math.max(0.9, dy + 1.5))) : 4.5;
  const hs = Math.min(7.5, 1.5 + d * 1.6);
  t.vel.x = dx / d * hs; t.vel.z = dz / d * hs; t.vel.y = Math.max(t.vel.y, up);
  t.grounded = false; t.ground = null; t.coyote = 0; t.airPeak = Math.max(t.pos.y, fy); t.screamed = false;
  if (t.stun > 0) t.stun = 0;
}
function linkedTo(b) { const out = []; for (const L of world.links) { if (L.a === b) out.push(L.b); else if (L.b === b) out.push(L.a); } return out; }
function pullChain(b) {
  if (!b || G.phase !== 'play' || G.countdown > 0) return;
  const now = performance.now();
  if (b.pullAt && now - b.pullAt < 1100) return;
  if (!b.grounded && !(b.coyote > 0)) { toast('Plant your feet to pull'); return; }
  b.pullAt = now;
  const P = b.pos; let n = 0;
  for (const o of linkedTo(b)) { if (o.local) { yankToward(o, P.x, P.y, P.z); n++; } }
  if (G.kind === 'online' && G.net && G.net.room) G.net.room.send('pull', { p: [Math.round(P.x * 1000) / 1000, Math.round(P.y * 1000) / 1000, Math.round(P.z * 1000) / 1000] });
  try { sfx.heave(); } catch (e) { }
  try { particles.burst(P.x, P.y + 0.4, P.z, 8, 0xffd166, 3, 0.4, 0.2); } catch (e) { }
}
function onRemotePull(from, p) {
  const pb = G.bodies.find(x => x.id === from && !x.local); if (!pb || !p) return;
  for (const o of linkedTo(pb)) if (o.local) yankToward(o, p[0], p[1], p[2]);
  toast((pb.name || 'A friend') + ' pulled the chain!', 1200);
}
function toast(msg, ms = 2200) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.opacity = 0, ms); }
function callout(a, b = '', color = '#fff') { const c = $('callout'); c.querySelector('.a').textContent = a; c.querySelector('.a').style.color = color; c.querySelector('.b').textContent = b; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); }
function banner(zi) {
  const z = ZONES[zi], el = $('banner');
  el.querySelector('.zk').textContent = 'ZONE ' + (zi + 1) + ' OF ' + ZONES.length; el.querySelector('.zn').textContent = z.name; el.querySelector('.zn').style.color = z.accent; el.querySelector('.zs').textContent = z.sub;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
function showHint(text, secs) { $('hint').textContent = text; $('hint').classList.add('on'); G.hintT = secs; }
function flash(a = 0.6) { const f = $('flash'); f.style.transition = 'none'; f.style.opacity = a; void f.offsetWidth; f.style.transition = 'opacity .5s'; f.style.opacity = 0; }
function toggleMute() { sfx.unlock(); sfx.setMuted(!sfx.muted); muteIcons(); }
function muteIcons() { $('bMute').textContent = (sfx.muted ? '🔇' : '🔊') + ' Sound'; $('bMute2').textContent = sfx.muted ? '🔇' : '🔊'; }
function buildBar() {
  const bar = $('bar'); bar.innerHTML = '';
  zoneY.forEach((y, i) => { const d = document.createElement('div'); d.className = 'seg'; d.style.bottom = (y / TOP * 100) + '%'; d.style.borderColor = ZONES[i].accent; d.innerHTML = `<span style="color:${ZONES[i].accent}">${i + 1}</span>`; bar.appendChild(d); });
  const best = document.createElement('div'); best.className = 'best'; bar.appendChild(best); G.barBest = best;
  const td = document.createElement('div'); td.className = 'tide'; td.style.height = '0'; td.style.display = G.mode === 'rising' ? 'block' : 'none'; bar.appendChild(td); G.barTide = td;
  G.barDots = G.players.map(b => { const d = document.createElement('div'); d.className = 'dot'; d.style.background = '#' + b.color.toString(16).padStart(6, '0'); bar.appendChild(d); return d; });
}
function renderModes() {
  const el = $('modes'); el.innerHTML = '';
  for (const k of Object.keys(MODES)) {
    const m = MODES[k], rec = BEST[k] || {};
    const b = document.createElement('button'); b.className = 'm' + (k === selMode ? ' sel' : '');
    b.innerHTML = `<b>${m.label}</b><span>${m.desc}</span>`;
    b.onclick = () => { selMode = k; localStorage.setItem('tethered_mode', k); sfx.unlock(); sfx.click(); renderModes(); };
    el.appendChild(b);
  }
  $('bests').innerHTML = Object.keys(MODES).map(k => { const r = BEST[k] || {}; return `<div><b>${MODES[k].label}</b>Best ${r.h ? r.h + ' m' : '--'} · ${r.t ? fmtTime(r.t) : 'no summit yet'}</div>`; }).join('');
}

function pause() {
  if (G.phase !== 'play') return;
  G.phase = 'paused'; showScreen('pause');
  $('pauseNote').textContent = G.kind === 'online' ? 'Online runs keep going while you are paused. Your climber stands still. Probably.' : 'Take a breather. The chain is not going anywhere.';
  document.exitPointerLock && document.exitPointerLock();
}
function resume() { if (G.phase !== 'paused') return; G.phase = 'play'; showScreen(null); }

// ---------------------------------------------------------------- rules
function teamHeight() { if (!G.players.length) return 0; let s = 0; for (const b of G.players) s += b.pos.y; return s / G.players.length; }
function zoneAt(y) { let z = 0; for (let i = 0; i < zoneY.length; i++) if (y >= zoneY[i] - 0.3) z = i; return z; }

function regroupAt(cpIndex, quiet) {
  const cp = course.cps[cpIndex]; const p = course.plats[cp.id], top = p.by + p.hy;
  const n = G.bodies.length; const tx = -Math.sin(p.th), tz = Math.cos(p.th);
  G.bodies.forEach((b, i) => {
    if (!b.local) return;
    const u = (i - (n - 1) / 2) * 0.9;
    b.pos = { x: p.bx + tx * u, y: top + 0.05, z: p.bz + tz * u }; b.vel = { x: 0, y: 0, z: 0 }; b.grounded = false; b.ground = null; b.airPeak = b.pos.y; b.stun = 0;
    const v = bodyViews.get(b); if (v) particles.burst(b.pos.x, b.pos.y + 1, b.pos.z, 24, [0xffffff, 0x7ff5e8, 0xffd166], 4, 0.7, 0.3);
  });
  for (const L of world.links) L.reset();
  if (!quiet) { callout('Checkpoint!', 'Back to ' + ZONES[cp.zone].name + '. Shake it off.', ZONES[cp.zone].accent); sfx.checkpoint(); }
}

function unstuck() {
  // regroup everyone at the lowest local climber (fair in every mode)
  let low = G.locals[0]; for (const b of G.locals) if (b.pos.y < low.pos.y) low = b;
  if (!low) return;
  const [gy] = world.groundBelow(low.pos.x, low.pos.z, low.pos.y + 0.5);
  const base = { x: low.pos.x, y: Math.max(0, gy === -Infinity ? low.pos.y : gy) + 0.05, z: low.pos.z };
  G.bodies.forEach((b, i) => { if (!b.local) return; b.pos = { x: base.x + (i - 1) * 0.15, y: base.y + i * 0.02, z: base.z }; b.vel = { x: 0, y: 0, z: 0 }; b.grounded = false; });
  for (const L of world.links) L.reset();
  toast('Regrouped. Try not to tie yourselves in knots.');
}

const NET_QUIPS = ['Caught by the safety net. Thank the union.', 'The net believed in you. Nobody else did.', 'Boing. Okay, that was kind of fun.', 'Safety first. Dignity second.'];
const QUIPS = [[100, 'Speedrun... in reverse.'], [50, 'Elevator going DOWN.'], [25, 'That is gonna leave a mark.'], [12, 'Oof. Character building.'], [0, 'Minor setback.']];
function handleEvents() {
  for (const e of world.events) {
    const b = e.b;
    if (e.type === 'jump') { const v = bodyViews.get(b); if (v) { v.squash = -0.18; } sfx.jump(b.idx % 2 ? 1.2 : 1); particles.dust(b.pos.x, b.pos.y, b.pos.z, 5, 0xe8e0d0, 1.5); }
    else if (e.type === 'land') {
      const v = bodyViews.get(b);
      if (v) v.squash = Math.min(0.38, e.speed / 40);
      if (e.speed > 3) { sfx.land(e.speed); particles.dust(b.pos.x, b.pos.y, b.pos.z, Math.min(28, 6 + e.speed | 0), dustColor(e.ground), 1.5 + e.speed * 0.12); }
      if (e.speed > 15 && b.local) cam.shake = Math.max(cam.shake, Math.min(0.7, e.speed / 40));
      if (b.kind === 'player' && b.local && e.fall > 8 && G.phase === 'play') {
        const m = Math.round(e.fall); G.falls++; G.bigFall = Math.max(G.bigFall, m);
        const q = e.ground && e.ground.net ? NET_QUIPS[(G.falls + m) % NET_QUIPS.length] : QUIPS.find(x => m >= x[0])[1];
        const who = G.kind === 'local2' ? b.name + ' fell ' : 'You fell ';
        if (!G.lastFallCall || performance.now() - G.lastFallCall > 1200) callout(who + m + ' m', q, m > 40 ? '#ff6a6a' : '#ffd166');
        G.lastFallCall = performance.now();
        if (G.net && G.net.room) G.net.room.send('fell', { m });
      }
      b.screamed = false;
    }
    else if (e.type === 'netbounce') { sfx.bounce(); particles.dust(b.pos.x, b.pos.y, b.pos.z, 10, 0xffb02e, 2); const v = bodyViews.get(b); if (v) v.squash = 0.3; }
    else if (e.type === 'bounce') { sfx.bounce(); particles.burst(b.pos.x, b.pos.y + 0.2, b.pos.z, 16, [0xff4f5e, 0xffffff, 0xffd166], 4, 0.6, 0.25, 6); const v = bodyViews.get(b); if (v) v.squash = -0.3; }
    else if (e.type === 'clank') { sfx.clank(e.s); const L = e.L, k = (L.n >> 1) * 3; particles.burst(L.p[k], L.p[k + 1], L.p[k + 2], 8, [0xffe08a, 0xffffff], 3, 0.35, 0.12); if (e.s > 6) cam.shake = Math.max(cam.shake, 0.18); }
    else if (e.type === 'crack') { sfx.crack(); }
    else if (e.type === 'crumble') { sfx.crumble(); const p = e.p; particles.burst(p.x, p.y, p.z, 26, [0x8a4a26, 0x6d7782, 0x2aa39a, 0xd8c0a0], 4, 1.2, 0.35, 9); }
    else if (e.type === 'restore') { const v = platViews[e.p.id]; v.userData.pop = 1; }
    else if (e.type === 'hit') { sfx.hit(); particles.burst(e.x, e.y, e.z, 18, [0xffffff, 0xffd166, 0xff6a6a], 6, 0.5, 0.22); if (b.local) cam.shake = Math.max(cam.shake, 0.45); const v = bodyViews.get(b); if (v) v.dizzy = 1.2; }
    else if (e.type === 'mantle') { sfx.mantle(); }
    else if (e.type === 'heave') { sfx.heave(); particles.burst(e.ball.pos.x, e.ball.pos.y + 0.4, e.ball.pos.z, 10, 0xc9ced8, 3, 0.4, 0.2); }
  }
  world.events.length = 0;
}
function dustColor(p) {
  if (!p) return 0xd8d0c0;
  const L = p.look;
  if (L === 'slime') return 0x7fffa0; if (L === 'cloud' || L === 'cloudrock') return 0xffffff; if (L === 'hail') return 0xd8f0ff; if (L === 'garden' || L === 'planter') return 0x9be04a; if (p.floor) return 0x7fd8d0;
  return 0xd8d0c0;
}

function rules(dt) {
  if (G.phase !== 'play' && G.phase !== 'paused') return;
  if (G.countdown > 0) return;
  G.time += dt;
  const th = teamHeight();
  if (th > G.best) G.best = th;
  // zones
  const z = zoneAt(Math.max(...G.players.map(b => b.pos.y)));
  if (z > G.zoneSeen) { G.zoneSeen = z; banner(z); sfx.zone(); flash(0.18); }
  // checkpoints (Beginner)
  for (const b of G.players) {
    if (b.grounded && b.ground && b.ground.cp) { const ci = course.cps.findIndex(c => c.id === b.ground.id); if (ci > G.cpIdx) { G.cpIdx = ci; if (G.mode === 'beginner') { toast('Checkpoint saved: ' + ZONES[course.cps[ci].zone].name); sfx.checkpoint(); } } }
  }
  if (G.mode === 'beginner' && G.cpIdx > 0) {
    const cp = course.cps[G.cpIdx];
    const below = G.locals.some(b => b.grounded && b.pos.y < cp.y - 2.5);
    if (below) { G.regroupT += dt; if (G.regroupT > 0.7) { G.regroupT = 0; regroupAt(G.cpIdx); if (G.net && G.net.room) G.net.room.send('rg', { cp: G.cpIdx }); } } else G.regroupT = 0;
  }
  coach(dt);
  // screams
  for (const b of G.players) {
    if (b.vel.y < -14 && !b.screamed && (b.local ? b.airT > 0.45 : true)) { b.screamed = true; sfx.scream(b.idx % 2 ? 1.25 : b.idx === 2 ? 0.85 : 1); }
    if (b.vel.y > -2 && b.grounded) b.screamed = false;
  }
  // rising tide
  if (G.mode === 'rising') {
    const T = world.t;
    const rate = 0.3 + 0.025 * zoneAt(G.tideY);
    if (T > 18) G.tideY += rate * dt; else G.tideY = -6 + 0;
    const gap = Math.min(...G.players.map(b => b.pos.y)) - G.tideY;
    const tag = $('tideTag'); hudStyle(tag, 'tideD', 'display', 'block');
    hudSet(tag, 'tideT', T < 18 && T > 0.5 ? 'Tide rises in ' + Math.ceil(18 - T) + 's' : gap > 0 ? 'Tide ' + Math.max(0, gap).toFixed(0) + ' m below' : 'Rinsed!');
    if (HUDC.get('tideW') !== (gap < 7)) { HUDC.set('tideW', gap < 7); tag.classList.toggle('warn', gap < 7); }
    if (gap < 7 && performance.now() - (G.tideWarned || 0) > 1500) { G.tideWarned = performance.now(); sfx.tideWarn(); }
    for (const b of G.players) if (b.local && b.pos.y + b.waist < G.tideY) { particles.burst(b.pos.x, G.tideY, b.pos.z, 40, [0xff6ad5, 0xffffff, 0x7ff5e8], 6, 1, 0.35, 4); endRun(false, 'Rinsed by the Tide'); return; }
  } else hudStyle($('tideTag'), 'tideD', 'display', 'none');
  // summit
  const sp = course.plats[course.summitId];
  if (G.players.every(b => b.pos.y >= TOP - 0.15 && world.overlapXZ(b, sp, 0.1) && (b.local ? b.grounded : b.remoteGround))) endRun(true);
}

// chain drama + teaching moments
function coach(dt) {
  if (!G.coach) G.coach = { tips: new Set(), strainT: 0, hangT: 0, hangTold: false, ballTold: false };
  const cc = G.coach, now = performance.now() / 1000;
  let over = null;
  for (const b of G.locals) if (b.grounded && b.load > 1) over = b;
  if (over) {
    cc.strainT += dt; sfx.strain(); cam.shake = Math.max(cam.shake, 0.06);
    if (cc.strainT > 0.25 && now - (cc.lastStrainHint || 0) > 6) { cc.lastStrainHint = now; callout('TOO HEAVY!', 'Hold away from the edge to brace. Somebody get back up!', '#ff8a5c'); }
  } else cc.strainT = 0;
  // someone (or Clunk) hanging off the chain for a while
  const hanging = G.bodies.find(b => b.local && !b.grounded && b.grp >= 0 && b.airT > 1.2 && Math.abs(b.vel.y) < 2 && world.links.some(L => (L.a === b || L.b === b) && L.pathLen > L.len * 0.97));
  if (hanging) {
    cc.hangT += dt;
    if (cc.hangT > 0.6) {
      if (hanging.kind === 'ball' && !cc.ballTold) { cc.ballTold = true; showHint('Clunk is hanging. Walk away from the edge to haul it up, or tap F to yank it.', 5); }
      else if (hanging.kind === 'player' && !cc.hangTold && !G.ball) { cc.hangTold = true; showHint('Dangling! Stay calm. Your crew hauls you up by walking away from the edge.', 5); }
    }
  } else cc.hangT = 0;
  // you are holding someone up: say what to do about it (once per run)
  const anchor = G.locals.find(b => b.grounded && b.load > 0 && b.load <= 1);
  cc.anchorT = anchor ? (cc.anchorT || 0) + dt : 0;
  if (cc.anchorT > 1.5 && !cc.anchorTold) { cc.anchorTold = true; showHint(G.ball && !G.players.some(p => !p.local) ? 'Clunk is hanging. Walk away from the edge to haul it up, or tap F to yank it.' : 'You are the anchor! Stand still to hold them. Walk away from the edge to haul them up.', 5); cc.ballTold = true; }
  // first visit to a teamwork spot
  for (const b of G.locals) {
    const t = b.grounded && b.ground && b.ground.tip; if (!t) continue;
    const key = t + b.ground.id; if (cc.tips.has(key) || cc.tips.has(t + 'x')) continue;
    cc.tips.add(key); if ([...cc.tips].filter(k => k.startsWith(t)).length >= 2) cc.tips.add(t + 'x');
    showHint(TIPS[G.kind === 'solo' || G.ball ? 'solo' : 'team'][t], 6);
  }
}

function celebrate() {
  const sp = course.plats[course.summitId];
  let n = 0;
  const fire = () => {
    if (n++ > 14 || G.phase === 'menu') return;
    const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 10;
    const x = sp.bx + Math.cos(a) * r, z = sp.bz + Math.sin(a) * r, y = TOP + 10 + Math.random() * 10;
    particles.burst(x, y, z, 60, [0xff7a3d, 0xffd166, 0x2ad4c4, 0xb98cff, 0xff4f5e, 0xffffff], 9, 1.6, 0.4, 4);
    sfx.firework(); setTimeout(fire, 260 + Math.random() * 260);
  };
  fire();
  for (const b of G.players) particles.burst(b.pos.x, b.pos.y + 2, b.pos.z, 80, [0xff7a3d, 0xffd166, 0x2ad4c4, 0xb98cff], 7, 2, 0.3, 5, 4);
  flash(0.5);
}

// ---------------------------------------------------------------- camera
function camAssistYaw(pos) {
  const phi = Math.atan2(pos.z, pos.x);
  // outside the spiral, slightly behind the direction of travel
  const ox = Math.cos(phi) * 1 + Math.sin(phi) * 0.75, oz = Math.sin(phi) * 1 - Math.cos(phi) * 0.75;
  return Math.atan2(ox, oz);
}
const tmpV = new THREE.Vector3(), tmpD = new THREE.Vector3();
// render position of a body: interpolated between the last two fixed physics steps
function rpos(b) {
  const r = b.rp || (b.rp = { x: 0, y: 0, z: 0 }), a = G.alpha;
  if (b.px === undefined || Math.abs(b.pos.x - b.px) + Math.abs(b.pos.y - b.py) + Math.abs(b.pos.z - b.pz) > 3) { r.x = b.pos.x; r.y = b.pos.y; r.z = b.pos.z; }
  else { r.x = b.px + (b.pos.x - b.px) * a; r.y = b.py + (b.pos.y - b.py) * a; r.z = b.pz + (b.pos.z - b.pz) * a; }
  return r;
}
// analytic ray vs platform (box or round), returns hit distance or Infinity. Cheaper than mesh raycasts.
function rayPlat(p, ox, oy, oz, dx, dy, dz, far) {
  // puffy cloud platforms are drawn well past their collider: give the camera a fatter box for them
  const pad = p.look === 'cloud' || p.look === 'cloudrock' ? 1 : 0;
  const wx = ox - p.x, wz = oz - p.z, ly = oy - (p.y - pad * 0.6);
  let lx, lz, ldx, ldz;
  if (p.kind === 'box') { lx = wx * p.cos - wz * p.sin; lz = wx * p.sin + wz * p.cos; ldx = dx * p.cos - dz * p.sin; ldz = dx * p.sin + dz * p.cos; }
  else { lx = wx; lz = wz; ldx = dx; ldz = dz; }
  let t0 = 0, t1 = far;
  const slab = (o, d, e) => { if (Math.abs(d) < 1e-9) return o >= -e && o <= e; let a = (-e - o) / d, b = (e - o) / d; if (a > b) { const t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; return t0 <= t1; };
  if (!slab(ly, dy, p.hy + pad * 0.9)) return Infinity;
  if (p.kind === 'box') { if (!slab(lx, ldx, p.hx + pad) || !slab(lz, ldz, p.hz + pad)) return Infinity; return t0; }
  // vertical cylinder
  const A = ldx * ldx + ldz * ldz, B = 2 * (lx * ldx + lz * ldz), Cc = lx * lx + lz * lz - p.r * p.r;
  if (A < 1e-9) return Cc <= 0 ? t0 : Infinity;
  const D = B * B - 4 * A * Cc; if (D < 0) return Infinity;
  const sq = Math.sqrt(D), c0 = (-B - sq) / (2 * A), c1 = (-B + sq) / (2 * A);
  const a = Math.max(t0, c0), b = Math.min(t1, c1);
  return a <= b ? a : Infinity;
}
function updateCamera(dt, now) {
  let fx = 0, fy = 0, fz = 0, n = 0;
  const focusBodies = G.phase === 'menu' ? [] : (G.locals.length ? G.locals : G.players);
  for (const b of focusBodies) { const r = rpos(b); fx += r.x; fy += r.y; fz += r.z; n++; }
  if (G.phase === 'menu' || !n) {
    // attract: slow spiral up the course
    const t = now * 0.001;
    const h = (t * 3.2) % (TOP + 20) - 5, a = t * 0.11;
    camera.position.set(Math.cos(a) * 30, h + 8, Math.sin(a) * 30);
    tmpV.set(Math.cos(a + 0.6) * 9, h + 6, Math.sin(a + 0.6) * 9); camera.lookAt(tmpV);
    cam.focus.copy(tmpV);
    return;
  }
  fx /= n; fy /= n; fz /= n;
  const ty = fy + 1.3;
  // follow: smooth sideways, snappier vertically, and never more than a couple of meters behind (big falls stay framed)
  const kh = 1 - Math.exp(-dt * 9), kv = 1 - Math.exp(-dt * 12);
  cam.focus.x += (fx - cam.focus.x) * kh; cam.focus.z += (fz - cam.focus.z) * kh; cam.focus.y += (ty - cam.focus.y) * kv;
  const lagH = Math.hypot(fx - cam.focus.x, fz - cam.focus.z); if (lagH > 2.5) { const k = 1 - 2.5 / lagH; cam.focus.x += (fx - cam.focus.x) * k; cam.focus.z += (fz - cam.focus.z) * k; }
  if (cam.focus.y < ty - 2.2) cam.focus.y = ty - 2.2; else if (cam.focus.y > ty + 2.2) cam.focus.y = ty + 2.2;
  // auto camera: eases around to look along the climb (outside the spiral, slightly behind you) a moment after you stop steering it
  const lead = G.locals[0] || G.players[0];
  if (SETTINGS.assist && G.phase === 'play' && lead) {
    const idle = now / 1000 - cam.lastMouse, sp = Math.hypot(lead.vel.x, lead.vel.z);
    const wait = sp > 1 ? 1.0 : 2.5;
    // never swing the camera mid-jump: movement is camera relative, so that would bend the jump under the player
    if (idle > wait && !(lead.local && !lead.grounded)) {
      const ease = Math.min(1, (idle - wait) / 0.8);
      const yt = camAssistYaw(cam.focus); let d = yt - cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      cam.yaw += d * (1 - Math.exp(-dt * (sp > 1 ? 1.7 : 0.7) * ease));
      if (sp > 1) cam.pitch += (0.32 - cam.pitch) * (1 - Math.exp(-dt * 0.8 * ease));
    }
  }
  // local co-op: zoom out a bit when the pair spreads
  let want = cam.dist;
  if (G.locals.length > 1) { const a = G.locals[0].pos, b = G.locals[1].pos; want += Math.min(10, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 0.6); }
  const cp = Math.cos(cam.pitch), dir = tmpD.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
  // keep the camera out of the spire and nearby platforms
  let dist = want;
  const ox = cam.focus.x, oz = cam.focus.z, dx = dir.x, dz = dir.z;
  const a2 = dx * dx + dz * dz, b2 = 2 * (ox * dx + oz * dz), c2 = ox * ox + oz * oz - 4.9 * 4.9;
  const disc = b2 * b2 - 4 * a2 * c2;
  if (a2 > 1e-6 && disc > 0) { const t1 = (-b2 - Math.sqrt(disc)) / (2 * a2); if (t1 > 0 && t1 < dist) dist = Math.max(1.5, t1 - 0.3); }
  for (const p of world.query(cam.focus.y - 12, cam.focus.y + 14)) {
    if (!p.solid || p.net || !platViews[p.id].visible) continue;
    const h = rayPlat(p, ox, cam.focus.y, oz, dx, dir.y, dz, dist);
    if (h < dist) dist = Math.max(1.4, h - 0.3);
  }
  cam.curDist = dist < cam.curDist ? dist : lerp(cam.curDist, dist, 1 - Math.exp(-dt * 3));
  camera.position.copy(cam.focus).addScaledVector(dir, cam.curDist);
  if (camera.position.y < 0.4) camera.position.y = 0.4;
  camera.lookAt(cam.focus);
  // screen shake: small, smooth (no per-frame random jitter), and optional
  if (cam.shake > 0.001) {
    const s = SETTINGS.shake ? Math.min(cam.shake, 0.35) : 0, t = now * 0.001;
    camera.position.x += s * 0.5 * (Math.sin(t * 41) + Math.sin(t * 27.3 + 1.3));
    camera.position.y += s * 0.5 * (Math.sin(t * 37.7 + 2.1) + Math.sin(t * 23.1));
    camera.position.z += s * 0.5 * (Math.sin(t * 33.9 + 0.7) + Math.sin(t * 29.6 + 2.6));
    cam.shake *= Math.exp(-dt * 8);
  }
}

// ---------------------------------------------------------------- environment by height
const cA = new THREE.Color(), cB = new THREE.Color();
function envAt(y) {
  // zone index + blend factor near boundaries
  let z = 0; for (let i = 0; i < zoneY.length; i++) if (y >= zoneY[i] - 6) z = i;
  const next = Math.min(zoneY.length - 1, z + 1);
  const t = z === next ? 0 : clamp((y - (zoneY[next] - 6)) / 12 + 0, 0, 1);
  return [z, next, t];
}
function mixHex(a, b, t, out) { cA.setHex(a); cB.setHex(b); return out.copy(cA).lerp(cB, t); }
const tmpC = new THREE.Color();
function updateEnv(dt) {
  const y = camera.position.y;
  let [z0] = envAt(y);
  const zPrev = Math.max(0, z0 - 1);
  const t = z0 > 0 ? clamp((y - (zoneY[z0] - 6)) / 12, 0, 1) : 1;
  const A = ZONES[zPrev], B = ZONES[z0];
  sky.material.uniforms.top.value.copy(mixHex(A.sky[0], B.sky[0], t, tmpC));
  sky.material.uniforms.bot.value.copy(mixHex(A.sky[1], B.sky[1], t, tmpC));
  scene.fog.color.copy(mixHex(A.fog, B.fog, t, tmpC));
  sun.color.copy(mixHex(A.sun, B.sun, t, tmpC));
  hemi.color.copy(mixHex(A.hemi[0], B.hemi[0], t, tmpC)); hemi.groundColor.copy(mixHex(A.hemi[1], B.hemi[1], t, tmpC));
  const zf = zPrev + (z0 - zPrev) * t;
  scene.fog.near = 40; scene.fog.far = zf > 3.5 && zf < 4.6 ? 170 : zf > 4.6 ? 500 : 300;
  sky.material.uniforms.stars.value = clamp((y - (zoneY[5] - 25)) / 30, 0, 1);
  sky.position.copy(camera.position);
  planet.visible = y > zoneY[5] - 40;
  hemi.intensity = zf > 4.6 ? 1.15 : 1.45;
  // thunderhead lightning
  if (zf > 3.6 && zf < 4.8 && G.phase !== 'menu') {
    lightningState.t -= dt;
    if (lightningState.t <= 0) { lightningState.t = 5 + Math.random() * 7; lightningState.flash = 1; flash(0.35); setTimeout(() => sfx.thunder(), 300 + Math.random() * 600); }
  }
  lightningState.flash *= Math.exp(-dt * 6);
  sun.intensity = 2.4 + lightningState.flash * 4;
  scene.background = null;
}

// ---------------------------------------------------------------- per-frame visuals
const tmpQ = new THREE.Quaternion();
function updateVisuals(dt, now) {
  const t = world.t;
  const tR = world.t - (1 - G.alpha) * DT; // render time between the last two physics steps
  const camY = camera.position.y, far = drawDist;
  for (const ch of chunkList) ch.visible = Math.abs(ch.userData.y - camY) < far + CHUNK_H;
  for (const p of world.moving) {
    const v = platViews[p.id]; const pp = world.platPose(p, tR);
    v.visible = Math.abs(pp[1] - camY) < far + 10;
    v.position.set(pp[0], pp[1], pp[2]); v.rotation.y = pp[3];
  }
  for (const p of world.special) {
    const v = platViews[p.id];
    if (p.t === 'vanish') {
      const mats = v.userData.mats; const op = p.warn ? (Math.sin(now * 0.03) > 0 ? 0.45 : 0.85) * p.fade : p.fade;
      v.visible = p.fade > 0.02; for (const m of mats) { m.opacity = op; const tw = ART.twinOf(m); if (tw) tw.opacity = op; }
    } else {
      const ud = v.userData;
      if (p.cr === 1) { v.position.set(p.bx + (Math.random() - 0.5) * 0.12, p.by, p.bz + (Math.random() - 0.5) * 0.12); ud.drop = 0; }
      else if (p.cr === 2) { ud.drop = (ud.drop || 0) + dt; v.position.set(p.bx, p.by - ud.drop * ud.drop * 9, p.bz); v.visible = ud.drop < 1.4; }
      else { v.visible = true; v.position.set(p.bx, p.by, p.bz); if (ud.pop > 0) { ud.pop = Math.max(0, ud.pop - dt * 3); const s = 1 - ud.pop * 0.6 + Math.sin(ud.pop * 9) * ud.pop * 0.1; v.scale.set(s, s, s); } else v.scale.set(1, 1, 1); }
    }
  }
  for (const [p, map] of beltMaps) map.offset.x -= Math.abs(p.conv) * dt / 2.5;
  world.hazardSpheres(tR); // pose hazards at render time too
  course.hazards.forEach((h, i) => {
    const g = hazViews[i], c = h.cur; if (!c) return;
    g.visible = Math.abs(h.top - camY) < far + 10; if (!g.visible) return;
    if (h.type === 'pend') { const arm = g.userData.arm; arm.rotation.order = 'YXZ'; arm.rotation.y = Math.atan2(c.dir[0], c.dir[1]); arm.rotation.x = -c.ang; }
    else if (h.type === 'bar') g.userData.spin.rotation.y = -c.a;
    else if (h.type === 'orb') { g.position.set(c.x, c.y, c.z); g.userData.core.rotation.x += dt * 1.3; g.userData.core.rotation.y += dt * 2; }
  });
  // spire clocks
  const hands = spire.userData.clockHands; if (hands) for (const [hh, mh] of hands) { mh.rotation.z = -t * 0.42; hh.rotation.z = -t * 0.035; }
  // signs fade by distance
  for (const sp of signViews) { const d = sp.position.distanceTo(camera.position); sp.material.opacity = clamp((26 - d) / 8, 0, 1); sp.visible = sp.material.opacity > 0.01; }
  for (const p of course.cps) { const v = platViews[p.id]; if (v.userData.cpRing) { v.userData.cpRing.rotation.z += dt; v.userData.cpRing.material.color.setHSL((now * 0.0002) % 1, 0.0, 1); v.userData.cpRing.material.color.set(course.plats[p.id] && ZONES[p.zone].accent); } if (v.userData.flag) v.userData.flag.rotation.y = -p.th + Math.sin(now * 0.004 + p.id) * 0.25; }
  const sv = platViews[course.summitId]; if (sv.userData.lamp) { const s = 1 + Math.sin(now * 0.005) * 0.12; sv.userData.lamp.scale.set(s, s, s); }
  // tide
  if (tide.visible) { tide.position.y = G.tideY; tide.material.uniforms.t.value = now * 0.001; }
  // wind streaks
  for (const w of course.winds) {
    if (particles.density < 0.6 && Math.random() > particles.density) continue;
    if (!world.windActive(w, t)) continue;
    if (Math.abs(w.y0 - camera.position.y) > 40) continue;
    for (let k = 0; k < 2; k++) { const a = Math.random() * Math.PI * 2, r = Math.random() * w.rad; particles.emit(w.x + Math.cos(a) * r - w.dir[0] * 2, w.y0 + 1 + Math.random() * 4, w.z + Math.sin(a) * r - w.dir[2] * 2, w.dir[0] * w.f * 1.6, 0, w.dir[2] * w.f * 1.6, 0xeef3ff, 0.6, 0.12, 0, 0); }
  }
  // bodies
  for (const b of G.bodies) {
    const v = viewFor(b), rp = rpos(b);
    v.group.position.set(rp.x, rp.y, rp.z);
    if (v.kind === 'player') animClimber(b, v, dt, now);
    else animClunk(b, v, dt, now);
    const gy = world.groundBelow(rp.x, rp.z, rp.y + 0.05, 30)[0];
    if (gy > -Infinity) { const h = rp.y - gy; v.blob.visible = true; v.blob.position.set(rp.x, gy + 0.03, rp.z); const s = clamp(1 - h / 14, 0.25, 1) * (b.kind === 'ball' ? 1.1 : 1); v.blob.scale.set(s, s, s); v.blob.material.opacity = 0.4 * clamp(1 - h / 25, 0.15, 1); }
    else v.blob.visible = false;
    if (v.tag) { v.tag.position.set(rp.x, rp.y + 2.2, rp.z); }
  }
  chainView.update(world.links, G.alpha);
  // chain rattle when the chain is moving
  let sp = 0, cnt = 0; for (const L of world.links) { for (let i = 1; i < L.n; i += 3) { const k = i * 3; sp += Math.hypot(L.p[k] - L.o[k], L.p[k + 1] - L.o[k + 1], L.p[k + 2] - L.o[k + 2]); cnt++; } }
  if (cnt && sp / cnt / DT > 2.2 && G.phase === 'play') sfx.rattle();
  particles.mat.uniforms.scale.value = renderer.domElement.height * 0.9;
  particles.update(dt);
}

function animClimber(b, v, dt, now) {
  const hs = Math.hypot(b.vel.x, b.vel.z);
  let dy = b.yaw - v.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); v.yaw += dy * Math.min(1, dt * 16);
  v.group.rotation.y = v.yaw;
  const grounded = b.local ? b.grounded : b.remoteGround;
  const legs = v.legs, arms = v.arms;
  let la = 0, aa = 0, armUp = 0, armSide = 0.12;
  if (grounded) {
    v.phase += hs * dt * 2.3;
    const k = Math.min(1, hs / 5);
    la = Math.sin(v.phase) * 0.8 * k; aa = -Math.sin(v.phase) * 0.7 * k;
    v.rig.position.y = Math.abs(Math.sin(v.phase)) * 0.05 * k;
    v.rig.rotation.x = k * 0.12;
  } else {
    v.rig.position.y = 0; v.rig.rotation.x = 0;
    if (b.vel.y > 0) { la = 0.6; armUp = -2.4; armSide = 0.35; }
    else if (b.vel.y < -11) { const f = now * 0.03 + b.idx; la = Math.sin(f) * 0.9; armUp = -2.6 + Math.sin(f * 1.3) * 0.7; armSide = 0.6 + Math.sin(f) * 0.3; }
    else { la = 0.3; armUp = -1.8; armSide = 0.5; }
  }
  legs[0].rotation.x = la; legs[1].rotation.x = -la;
  arms[0].rotation.x = armUp || aa; arms[1].rotation.x = armUp || -aa;
  arms[0].rotation.z = -armSide; arms[1].rotation.z = armSide;
  // squash & stretch spring
  v.sqv += (-v.squash * 90 - v.sqv * 12) * dt; v.squash += v.sqv * dt;
  const sq = clamp(v.squash, -0.35, 0.45);
  v.rig.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
  // eyes: blink, wide when falling, squint when dizzy
  v.blink -= dt; let ey = 1.3, ex = 0.8;
  if (v.blink < 0) { ey = 0.15; if (v.blink < -0.12) v.blink = 2 + Math.random() * 4; }
  if (b.vel.y < -11) { ey = 1.9; ex = 1.15; }
  if (v.dizzy > 0) { v.dizzy -= dt; ey = 0.4; ex = 1.3; v.head.rotation.z = Math.sin(now * 0.02) * 0.25; } else v.head.rotation.z *= 0.9;
  for (const e of v.eyes) e.scale.set(ex, ey, 0.4);
}
function animClunk(b, v, dt) {
  const dx = b.vel.x * dt, dz = b.vel.z * dt, d = Math.hypot(dx, dz);
  if (d > 1e-5) { tmpD.set(dz, 0, -dx).normalize(); tmpQ.setFromAxisAngle(tmpD, d / 0.45); v.ball.quaternion.premultiply(tmpQ); }
  const pl = G.players[0];
  if (pl) { const yaw = Math.atan2(pl.pos.x - b.pos.x, pl.pos.z - b.pos.z); let dy = yaw - (v.fy || 0); dy = Math.atan2(Math.sin(dy), Math.cos(dy)); v.fy = (v.fy || 0) + dy * Math.min(1, dt * 5); v.face.rotation.y = v.fy; }
  const fall = b.vel.y < -10; for (const e of v.eyes) e.scale.set(fall ? 1.6 : 1, fall ? 2.2 : 1.4, 0.5);
}

// ---------------------------------------------------------------- HUD
// HUD writes only touch the DOM when the text actually changes (cheap on slow laptops)
const HUDC = new Map();
function hudSet(el, key, v, html) { if (HUDC.get(key) === v) return; HUDC.set(key, v); if (html) el.innerHTML = v; else el.textContent = v; }
function hudStyle(el, key, prop, v) { if (HUDC.get(key) === v) return; HUDC.set(key, v); el.style[prop] = v; }
function updateHUD() {
  if (G.phase === 'menu') return;
  const th = teamHeight();
  hudSet($('hH'), 'h', Math.max(0, Math.round(th)) + '<span>m</span>', true);
  const rec = BEST[G.mode] || {};
  hudSet($('hSub'), 'sub', 'Run best ' + Math.round(G.best) + ' m · All-time ' + Math.max(rec.h || 0, Math.round(G.best)) + ' m / ' + Math.round(TOP) + ' m');
  const z = zoneAt(th); hudSet($('hZone'), 'zone', ZONES[z].name); hudStyle($('hZone'), 'zc', 'color', ZONES[z].accent);
  hudSet($('hTime'), 'time', fmtTime(G.time));
  if (G.barDots) G.players.forEach((b, i) => { const d = G.barDots[i]; if (d) hudStyle(d, d, 'bottom', clamp(b.pos.y / TOP * 100, 0, 100).toFixed(1) + '%'); });
  if (G.barBest) hudStyle(G.barBest, G.barBest, 'bottom', clamp(G.best / TOP * 100, 0, 100).toFixed(1) + '%');
  if (G.barTide) hudStyle(G.barTide, G.barTide, 'height', clamp(G.tideY / TOP * 100, 0, 100).toFixed(1) + '%');
  if (G.kind === 'online' && G.net) {
    hudSet($('netTag'), 'net', G.players.map(b => `<span style="color:#${b.color.toString(16).padStart(6, '0')}">●</span> ${esc(b.name || '')} ${Math.round(b.pos.y)} m${b.local ? ' (you)' : ''}`).join('<br>') + `<br><span style="opacity:.6">Room ${G.net.code}</span>`, true);
  }
}
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- main loop
let last = performance.now();
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

function simulate(dt) {
  // fixed 120 Hz steps with an accumulator (identical gameplay at 30, 60 or 144 fps); online runs follow the shared clock.
  // G.alpha is how far we are between the last two steps, for smooth rendering on any refresh rate.
  if (G.kind === 'online' && G.phase !== 'menu' && G.t0Local) {
    const target = (Date.now() - G.t0Local) / 1000;
    if (target - world.t > 1.0) world.t = target - DT; // tab was asleep: skip ahead
    let n = 0; while (world.t + DT <= target && n < 30) { netRemote(DT); world.step(DT); n++; }
    G.alpha = clamp((target - world.t) / DT, 0, 1);
    return n;
  }
  G.simAcc += dt; let n = 0;
  while (G.simAcc >= DT && n < 13) { world.step(DT); G.simAcc -= DT; n++; }
  if (n >= 13) G.simAcc = 0; // way behind (a hitch): drop the backlog instead of spiraling
  G.alpha = clamp(G.simAcc / DT, 0, 1);
  return n;
}

// ---------------------------------------------------------------- graphics quality (Auto / Low / Medium / High)
let drawDist = QL[qLevel].draw, lowMats = false, qChangedAt = 0;
function markMaterials() { scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => m.needsUpdate = true); } }); }
function applyQuality(l) {
  l = clamp(l | 0, 0, QL.length - 1);
  const Q = QL[l]; qLevel = l;
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(Math.min(Q.pr, Math.max(1, dpr)));
  resize();
  const sh = Q.shadow > 0;
  if (renderer.shadowMap.enabled !== sh) { renderer.shadowMap.enabled = sh; markMaterials(); }
  sun.castShadow = sh;
  if (sh && sun.shadow.mapSize.x !== Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  if (lowMats !== Q.low) { lowMats = Q.low; ART.setLowMaterials(scene, lowMats); }
  particles.density = Q.part;
  for (const c of [stormClouds, lowClouds]) c.count = Math.max(4, Math.round(c.userData.full * Q.clouds));
  city.visible = Q.city;
  drawDist = Q.draw;
  qChangedAt = performance.now();
}
function setQualitySetting(q) {
  SETTINGS.quality = q; saveSettings();
  applyQuality(q === 'auto' ? autoLvl : FIXED_Q[q]);
}
// Auto: step down when the frame rate stays under ~50, step back up when it is comfortably smooth.
// A level that just failed is not retried for a while (longer each time) so it never flip-flops.
const AUTO = { t0: 0, frames: 0, low: 0, high: 0, ban: {}, strikes: {}, fps: 0 };
function autoTick(now, rawDt) {
  if (SETTINGS.quality !== 'auto' || G.phase !== 'play' || document.hidden || now - qChangedAt < 2500 || rawDt > 1) { AUTO.t0 = now; AUTO.frames = 0; return; }
  AUTO.frames++;
  const el = now - AUTO.t0; if (el < 2000) return;
  const fps = AUTO.frames * 1000 / el; AUTO.t0 = now; AUTO.frames = 0; AUTO.fps = fps;
  if (fps < 50) {
    AUTO.high = 0;
    if (++AUTO.low >= 2 && qLevel > 0) { const s = AUTO.strikes[qLevel] = (AUTO.strikes[qLevel] || 0) + 1; AUTO.ban[qLevel] = now + 45000 * Math.pow(2, s - 1); setAuto(Math.max(0, qLevel - (fps < 30 ? 2 : 1))); } // way too slow: skip a step
  } else if (fps >= 57) {
    AUTO.low = 0;
    if (++AUTO.high >= 4 && qLevel < QL.length - 1 && !(AUTO.ban[qLevel + 1] > now)) setAuto(qLevel + 1);
  } else { AUTO.low = 0; AUTO.high = 0; }
}
function setAuto(l) { AUTO.low = AUTO.high = 0; autoLvl = l; localStorage.setItem('tethered_autolvl', String(l)); applyQuality(l); }

// performance meter (FPS counter in settings, also read by tests)
const PERF = { sim: 0, logic: 0, visuals: 0, render: 0, calls: 0, tris: 0, steps: 0, frames: 0, t0: 0, fps: 0 };
function perfAvg(k, v) { PERF[k] += (v - PERF[k]) * 0.05; }
function updateFps(now) {
  PERF.frames++;
  if (now - PERF.t0 < 500) return;
  PERF.fps = PERF.frames * 1000 / (now - PERF.t0); PERF.frames = 0; PERF.t0 = now;
  const el = $('fpsBox'); if (!SETTINGS.fps) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  const cpu = PERF.sim + PERF.logic + PERF.visuals + PERF.render;
  el.textContent = `${Math.round(PERF.fps)} fps · CPU ${cpu.toFixed(1)} ms · ${Math.round(PERF.calls)} draws · ${SETTINGS.quality === 'auto' ? 'Auto: ' + QL[qLevel].name : QL[qLevel].name}`;
}

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - last) / 1000;
  const dt = Math.min(0.05, rawDt); last = now;
  const t0 = performance.now();
  if (G.countdown > 0 && G.phase === 'play') {
    if (G.kind === 'online' && G.t0Local) G.countdown = Math.min(G.countdown, (G.t0Local - Date.now()) / 1000); else G.countdown -= dt;
    const c = $('count');
    if (G.countdown > 0) { const n = Math.ceil(G.countdown / 0.75); c.textContent = n > 2 ? 'Ready' : n === 2 ? 'Set' : 'Climb!'; c.style.opacity = 1; }
    else { c.style.opacity = 0; }
  } else $('count').style.opacity = 0;
  applyInput(dt);
  const paused = G.phase === 'paused' && G.kind !== 'online';
  let steps = 0;
  // the simulation keeps real time down to 10 fps (weak laptops play at full speed); only a worse hitch slows it
  if (!paused && !window.__T.manual) steps = simulate(Math.min(0.1, rawDt));
  const t1 = performance.now();
  handleEvents();
  rules(steps * DT); // game rules advance with simulated time, not wall time
  if (G.kind === 'online' && G.net) netTick(now);
  const t2 = performance.now();
  updateCamera(dt, now);
  updateEnv(dt);
  updateVisuals(dt, now);
  updateHUD();
  if (G.hintT > 0) { G.hintT -= dt; if (G.hintT <= 0) $('hint').classList.remove('on'); }
  sun.position.copy(cam.focus).addScaledVector(SUN_DIR, 60); sun.target.position.copy(cam.focus);
  const z = zoneAt(camera.position.y);
  let wind = 0; if (G.locals[0]) { const w = world.windAt(G.locals[0].pos.x, G.locals[0].pos.y, G.locals[0].pos.z, world.t); wind = Math.hypot(w[0], w[1]) + Math.max(0, -G.locals[0].vel.y - 8) * 0.4; }
  sfx.ambience(z, wind, G.phase === 'play');
  const t3 = performance.now();
  renderer.render(scene, camera);
  const t4 = performance.now();
  perfAvg('sim', t1 - t0); perfAvg('logic', t2 - t1); perfAvg('visuals', t3 - t2); perfAvg('render', t4 - t3);
  perfAvg('calls', renderer.info.render.calls); perfAvg('tris', renderer.info.render.triangles); PERF.steps = steps;
  if (window.__PERF) window.__PERF.push([t1 - t0, t2 - t1, t3 - t2, t4 - t3, renderer.info.render.calls, renderer.info.render.triangles]); // test hook
  autoTick(now, rawDt);
  updateFps(now);
}

// ---------------------------------------------------------------- online
const NAME_KEY = 'tethered_name';
const myId = localStorage.getItem('tethered_id') || (() => { const v = Math.random().toString(36).slice(2, 10); localStorage.setItem('tethered_id', v); return v; })();
function myName() { return (localStorage.getItem(NAME_KEY) || '').slice(0, 14) || 'Climber' + myId.slice(0, 3).toUpperCase(); }

function onlineHome(err) {
  showScreen('online');
  $('onView').innerHTML = `<h2 style="margin:0 0 6px">Online co-op</h2><p style="opacity:.8;margin:0 0 12px">Make a room, send the link, get chained. 2 to 4 climbers. Everyone controls their own climber, the chain is shared.</p>
    <div class="row"><div class="field"><label>Your name</label><input type="text" id="nm" maxlength="14" value="${esc(myName())}"></div></div>
    <h3>Start a room</h3><div class="row"><button class="big" id="bCreate">Create room</button></div>
    <h3>Join a room</h3><div class="row"><div class="field"><input type="text" id="code" maxlength="7" placeholder="TE12345" style="text-transform:uppercase;letter-spacing:3px"></div><button class="big alt" id="bJoin" style="flex:0 0 140px">Join</button></div>
    ${err ? `<p style="color:#ff8a8a;font-weight:800">${esc(err)}</p>` : ''}
    <div class="row" style="margin-top:14px"><button class="small" id="bOnBack">Back</button></div>`;
  const saveName = () => { const v = $('nm').value.trim().slice(0, 14); if (v) localStorage.setItem(NAME_KEY, v); };
  $('bCreate').onclick = () => { saveName(); joinRoom(newRoomCode(), true); };
  $('bJoin').onclick = () => { saveName(); const c = cleanCode($('code').value); if (!c) { toast('Codes look like TE + 5 letters'); return; } joinRoom(c, false); };
  $('code').onkeydown = (e) => { if (e.key === 'Enter') $('bJoin').click(); };
  $('bOnBack').onclick = () => { history.replaceState(null, '', location.pathname); showScreen('menu'); };
}

async function joinRoom(code, creating) {
  $('onView').innerHTML = `<h2 style="text-align:center">Connecting to ${code}...</h2>`;
  if (G.net && G.net.room) { try { await G.net.room.leave(); } catch (e) { } }
  const net = G.net = { code, room: null, remote: new Map(), lastSend: 0, inRun: false, order: [], mode: selMode, seq: 0, byes: new Set() };
  const room = new Room(code, { id: myId, name: myName(), mode: selMode, inRun: false }, {
    onPlayers: (list) => onPlayers(list),
    onMsg: (m) => onNetMsg(m),
    onStatus: (s) => { if (s !== 'online' && G.net === net) toast('Connection hiccup (' + s + ')'); },
  });
  net.room = room;
  try { await room.join(); }
  catch (e) { console.warn(e); if (G.net === net) { G.net = null; onlineHome(e.message || 'Could not connect'); } return; }
  history.replaceState(null, '', location.pathname + '#room=' + code);
  // late joiners and people coming back through the link hop onto a run that is already going
  net.jreqTimer = setInterval(() => {
    if (G.net !== net || net.room.closed) { clearInterval(net.jreqTimer); return; }
    if (!net.inRun && net.room.players.some(p => p.id !== myId && p.inRun)) net.room.send('jreq', { name: myName(), j: net.room.joinedAt });
    // hidden tab (no animation frames): keep a heartbeat going so the crew does not think we dropped
    if (net.inRun && document.hidden && G.locals[0]) { net.lastSend = 0; netTick(performance.now()); }
  }, 1500);
  renderLobby();
}
// The in-run player who answers join requests: the first present climber (presence order) who is in the run.
// Everyone derives the same answer from presence, so this survives the original host leaving.
function runKeeper() {
  const net = G.net; if (!net || !net.room) return null;
  // skip anyone who said goodbye or whose climber we already dropped (presence can lag a few seconds behind)
  const p = net.room.players.find(p => p.inRun && !net.byes.has(p.id) && (p.id === myId ? net.inRun : (!net.inRun || G.bodies.some(b => b.id === p.id))));
  return p ? p.id : null;
}
// Canonical chain order: everyone sorts climbers by when they joined the room (then id), so the chain is identical on
// every screen no matter who answered a join request or in what order messages arrived (e.g. after a wifi blip).
// The same id twice keeps its newest session. Colors that collide are reassigned the same way everywhere.
function canonOrder(list) {
  const by = new Map();
  for (const o of list) { if (!o || !o.id) continue; const p = by.get(o.id); if (!p || (o.j || 0) > (p.j || 0) || ((o.j || 0) === (p.j || 0) && (o.c | 0) < (p.c | 0))) by.set(o.id, { ...o }); }
  const out = [...by.values()].sort((a, b) => ((a.j || 0) - (b.j || 0)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, MAX_PLAYERS);
  const used = new Set();
  for (const o of out) { let c = o.c | 0; if (c < 0 || c >= MAX_PLAYERS || used.has(c)) { c = 0; while (used.has(c)) c++; } o.c = c; used.add(c); }
  return out;
}
// rebuild the chain from net.order (keeps everyone's color, drops Clunk once there is a second climber)
function rebuildChain() {
  const net = G.net, ids = net.order.map(o => o.id);
  const ps = G.bodies.filter(b => b.kind === 'player' && ids.includes(b.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  for (const b of G.bodies) if (!ps.includes(b) && !(b.kind === 'ball' && ps.length === 1)) { const v = bodyViews.get(b); if (v) { scene.remove(v.group); scene.remove(v.blob); if (v.tag) scene.remove(v.tag); bodyViews.delete(b); } }
  const bodies = ps.length === 1 && G.ball ? [ps[0], G.ball] : ps;
  if (bodies.length < 2 || !bodies.includes(G.ball)) G.ball = bodies.find(b => b.kind === 'ball') || null;
  bodies.forEach((b, i) => { b.idx = i; });
  world.bodies = bodies; world.links = [];
  for (let i = 0; i + 1 < bodies.length; i++) world.link(bodies[i], bodies[i + 1], (bodies[i].kind === 'ball' || bodies[i + 1].kind === 'ball') ? C.BALL_LINK : C.LINK);
  G.bodies = bodies.slice(); G.players = ps; G.locals = ps.filter(b => b.local);
  buildBar();
}
function answerJoin(from, name, j) {
  // someone wants onto the running chain; the run keeper (derived from presence) answers
  const net = G.net;
  if (!net.inRun || G.ended || runKeeper() !== myId) return;
  if (!(j > 0)) { const pr = net.room.players.find(p => p.id === from); j = pr && pr.joinedAt; }
  if (!(j > 0)) return; // presence has not caught up yet; they ask again in a moment
  let order = net.order.filter(o => G.bodies.some(b => b.id === o.id));
  const known = order.find(o => o.id === from);
  if (!known || (known.j || 0) < j) {
    order = order.filter(o => o.id !== from);
    if (order.length >= MAX_PLAYERS) { net.room.send('full', { to: from }); return; }
    // a climber coming back keeps their old color if it is still free
    const used = new Set(order.map(o => o.c)), prev = net.colorOf && net.colorOf.get(from);
    let c = prev != null && !used.has(prev) ? prev : 0; while (used.has(c)) c++;
    order = [...order, { id: from, name: String(name || 'Climber').slice(0, 14), c, j }];
  }
  order = canonOrder(order);
  const tail = G.players[G.players.length - 1] || G.locals[0]; const at = tail ? [tail.pos.x, tail.pos.y, tail.pos.z] : [0, 1, 0];
  const at3 = at.map(v => Math.round(v * 100) / 100);
  net.room.send('add', { order, mode: G.mode, to: from, wt: world.t, time: G.time, best: G.best, cp: G.cpIdx, tide: G.tideY, at: at3 });
  applyAdd(order, at3);
}
// drop remote climbers from the chain (they left, closed the tab, or went silent)
function dropRemote(ids, why) {
  const net = G.net;
  const gone = G.bodies.filter(b => b.kind === 'player' && !b.local && ids.includes(b.id));
  if (!gone.length) return;
  for (const b of gone) { toast((b.name || 'A climber') + (why === 'lost' ? ' lost connection and let go' : ' dropped the chain')); net.remote.delete(b.id); }
  net.order = net.order.filter(o => !gone.some(b => b.id === o.id));
  rebuildChain();
}
function applyAdd(order, at) {
  const net = G.net;
  // merge (never replace): whoever answered, everyone ends up with the same canonical chain
  order = net.order = canonOrder([...net.order, ...order.filter(o => !net.byes.has(o.id) || o.id === myId)]);
  net.colorOf = net.colorOf || new Map(); for (const o of order) net.colorOf.set(o.id, o.c);
  for (const o of order) {
    let b = G.bodies.find(x => x.id === o.id);
    if (b) { if (!b.local) net.remote.set(o.id, { seq: -1, at: performance.now() }); continue; } // came back before presence noticed they left: resync
    b = new Body({ kind: 'player', local: false, color: ART.CREW[o.c].color, tag: o.name, name: o.name, id: o.id });
    b.pos = { x: at[0], y: at[1], z: at[2] }; b.remoteGround = true;
    world.addBody(b); if (G.bodies !== world.bodies) G.bodies.push(b); viewFor(b);
    net.remote.set(o.id, { seq: -1, at: performance.now() }); // grace period before the silence check
    toast(o.name + ' grabbed the chain');
  }
  rebuildChain();
}

function onPlayers(list) {
  const net = G.net; if (!net) return;
  if (G.phase === 'play' || G.phase === 'paused' || G.phase === 'result') {
    if (net.inRun) {
      // someone left mid-run: drop them from the chain, the run carries on for everyone else
      const ids = new Set(list.map(p => p.id));
      dropRemote(G.bodies.filter(b => b.kind === 'player' && !b.local && !ids.has(b.id)).map(b => b.id), 'left');
    }
    return;
  }
  renderLobby();
}

function renderLobby() {
  const net = G.net; if (!net || !net.room) return;
  if (G.phase === 'play' || G.phase === 'paused') return;
  const room = net.room, list = room.players;
  const host = list[0], hostRunning = list.some(p => p.inRun && p.id !== myId);
  const mode = room.isHost ? selMode : (host && host.mode) || selMode;
  showScreen('online');
  const link = location.origin + location.pathname + '#room=' + net.code;
  $('onView').innerHTML = `<div style="text-align:center;opacity:.75;font-weight:800;letter-spacing:2px;font-size:12px">ROOM CODE</div><div class="code">${net.code}</div>
    <div class="row" style="justify-content:center"><button class="small" id="bCopy">Copy invite link</button><button class="small" id="bCopyCode">Copy code</button></div>
    <h3>Climbers (${list.length}/${MAX_PLAYERS})</h3>
    <div class="plist">${list.slice(0, MAX_PLAYERS).map((p, i) => `<div class="pl"><i style="background:#${ART.CREW[i].color.toString(16).padStart(6, '0')}"></i>${esc(p.name)}${p.id === myId ? ' (you)' : ''}<small>${i === 0 ? 'host' : ''}</small></div>`).join('')}</div>
    ${list.length > MAX_PLAYERS ? '<p style="opacity:.8">Room is full. Extra climbers will watch from the bench.</p>' : ''}
    <h3>Difficulty</h3>
    <div class="row modes">${Object.keys(MODES).map(k => `<button class="m${k === mode ? ' sel' : ''}" data-m="${k}" ${room.isHost ? '' : 'disabled'}><b>${MODES[k].label}</b><span>${MODES[k].desc}</span></button>`).join('')}</div>
    <div class="row" style="margin-top:14px">${room.isHost ? `<button class="big" id="bStartOn">${list.length < 2 ? 'Start solo (with Clunk)' : 'Start the climb'}</button>` : `<button class="big" disabled>${hostRunning ? (net.full ? 'Run in progress and the chain is full. You are up next round.' : 'Run in progress. Grabbing the chain...') : 'Waiting for the host to start'}</button>`}<button class="big ghost" id="bLeave" style="flex:0 0 120px">Leave</button></div>
    <p style="opacity:.65;font-size:12px;margin:10px 0 0">Tip: share the link. Anyone who opens it lands right in this lobby.</p>`;
  $('bCopy').onclick = () => copyText(link, 'Invite link copied');
  $('bCopyCode').onclick = () => copyText(net.code, 'Code copied');
  $('bLeave').onclick = leaveOnline;
  document.querySelectorAll('#onView .m').forEach(b => b.onclick = () => { if (!room.isHost) return; selMode = b.dataset.m; localStorage.setItem('tethered_mode', selMode); room.update({ mode: selMode }); renderLobby(); });
  if (room.isHost) { if (room.me.mode !== selMode) room.update({ mode: selMode }); $('bStartOn').onclick = hostStart; }
}
function copyText(t, msg) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast(msg)).catch(() => { prompt('Copy this:', t); }); }
async function leaveOnline() {
  const net = G.net; G.net = null; if (net && net.jreqTimer) clearInterval(net.jreqTimer);
  if (net && net.room) await net.room.leave();
  history.replaceState(null, '', location.pathname);
  attract(); $('hud').classList.remove('on'); showScreen('menu');
}

function hostStart() {
  const net = G.net, room = net.room; if (!room.isHost) return;
  const order = room.players.slice(0, MAX_PLAYERS).map((p, i) => ({ id: p.id, name: p.name, c: i, j: p.joinedAt }));
  const t0 = room.hostNow() + 2500;
  room.send('start', { order, mode: selMode, t0 });
  beginOnline(order, selMode, t0);
}
function beginOnline(order, mode, t0Host, join) {
  const net = G.net; const room = net.room;
  order = canonOrder(order.map((o, i) => ({ ...o, c: o.c ?? i })));
  net.colorOf = net.colorOf || new Map(); for (const o of order) net.colorOf.set(o.id, o.c);
  net.inRun = true; net.order = order; net.remote.clear(); net.full = false; net.runAt = performance.now() + Math.max(0, (join ? 0 : t0Host - room.offset - Date.now()));
  room.update({ inRun: true });
  const spec = order.map((o) => ({ kind: 'player', local: o.id === myId, color: ART.CREW[o.c].color, tag: o.id === myId ? null : o.name, name: o.name, id: o.id }));
  if (spec.length === 1) spec.push({ kind: 'ball', local: true });
  if (!spec.some(s => s.local)) { toast('Room is full, you are spectating'); }
  // joining a run in progress: the shared clock comes from the elapsed run time (no dependency on who the host was)
  const t0Local = join ? Date.now() - join.wt * 1000 - 60 : t0Host - room.offset;
  startRun('online', mode, { spec, t0Local, countdown: join ? 0 : Math.max(0.5, (t0Local - Date.now()) / 1000) });
  world.t = (Date.now() - t0Local) / 1000;
  if (join) {
    G.time = join.time || 0; G.best = join.best || 0; G.cpIdx = join.cp || 0; G.zoneSeen = zoneAt(join.at[1]); if (join.tide != null) G.tideY = join.tide;
    const me = G.locals[0];
    G.bodies.forEach((b, i) => { b.pos = { x: join.at[0] + (b === me ? 0.3 : (i - 1) * 0.2), y: join.at[1] + 0.05, z: join.at[2] }; b.vel = { x: 0, y: 0, z: 0 }; b.px = undefined; });
    for (const L of world.links) L.reset();
    cam.focus.set(join.at[0], join.at[1] + 1.3, join.at[2]);
    callout('On the chain!', 'The climb started without you. Rude.', '#7ff5e8');
  }
}
function onNetMsg(m) {
  const net = G.net; if (!net) return;
  if (m.t === 'start') { if (!net.inRun || G.phase === 'result' || G.phase === 'menu' || $('online').classList.contains('on')) { beginOnline(m.order, m.mode, m.t0); } return; }
  if (m.t === 'jreq') { net.byes.delete(m.from); answerJoin(m.from, m.name, m.j); return; }
  if (m.t === 'bye') { net.byes.add(m.from); if (net.inRun) dropRemote([m.from], 'left'); return; }
  if (m.t === 'full') { if (m.to === myId && !net.full) { net.full = true; renderLobby(); } return; }
  if (m.t === 'add') {
    const mine = m.order.some(o => o.id === myId);
    if (mine && (!net.inRun || G.phase === 'result' || G.phase === 'menu' || !G.locals.some(b => b.id === myId))) { if (m.to === myId || net.inRun) beginOnline(m.order, m.mode, 0, m); return; }
    if (net.inRun && !G.ended) applyAdd(m.order, m.at);
    return;
  }
  if (m.t === 'lobby') { if (net.inRun) { net.inRun = false; net.room.update({ inRun: false }); G.phase = 'menu'; $('hud').classList.remove('on'); attract(); renderLobby(); } return; }
  if (!net.inRun) return;
  if (m.t === 'st') {
    const b = G.bodies.find(x => x.id === m.from && !x.local);
    if (!b) { if (!net.byes.has(m.from) && !G.bodies.some(x => x.id === m.from) && net.room.players.some(p => p.id === m.from && p.inRun)) answerJoin(m.from, (net.room.players.find(p => p.id === m.from) || {}).name); return; }
    let r = net.remote.get(m.from); if (!r) { r = { seq: -1 }; net.remote.set(m.from, r); }
    if (m.k <= r.seq) return; r.seq = m.k;
    r.p = m.p; r.v = m.v; r.at = performance.now(); r.y = m.y; r.g = m.g;
    b.vel.x = m.v[0]; b.vel.y = m.g ? 0 : m.v[1]; b.vel.z = m.v[2]; b.yaw = m.y; b.remoteGround = !!m.g;
    const d = Math.hypot(b.pos.x - m.p[0], b.pos.y - m.p[1], b.pos.z - m.p[2]);
    if (d > 4 || !r.init) { b.pos.x = m.p[0]; b.pos.y = m.p[1]; b.pos.z = m.p[2]; r.init = true; for (const L of world.links) if (L.a === b || L.b === b) L.reset(); }
  } else if (m.t === 'pull') { onRemotePull(m.from, m.p);
  } else if (m.t === 'fell') {
    const b = G.bodies.find(x => x.id === m.from); if (b && m.m > 8) { callout((b.name || 'Someone') + ' fell ' + m.m + ' m', 'Thoughts and prayers.', '#ffd166'); }
  } else if (m.t === 'rg') { if (G.mode === 'beginner') { G.cpIdx = Math.max(G.cpIdx, m.cp); regroupAt(m.cp); } }
  else if (m.t === 'end') { if (!G.ended) endRun(!!m.win, m.reason || undefined); }
}
function netRemote(dt) {
  // blend remote bodies toward their latest snapshot + velocity (dead reckoning)
  const net = G.net; if (!net) return;
  for (const b of G.bodies) {
    if (b.local) continue; const r = net.remote.get(b.id); if (!r || !r.p) continue;
    const age = Math.min(0.25, (performance.now() - r.at) / 1000);
    const tx = r.p[0] + r.v[0] * age, ty = r.p[1] + (r.g ? 0 : r.v[1] * age), tz = r.p[2] + r.v[2] * age;
    const k = 1 - Math.exp(-dt * 12);
    b.pos.x += (tx - b.pos.x) * k; b.pos.y += (Math.max(0, ty) - b.pos.y) * k; b.pos.z += (tz - b.pos.z) * k;
  }
}
function netTick(now) {
  const net = G.net; if (!net.inRun || !net.room) return;
  // a climber we have not heard from in 8 s (crashed tab, dead wifi) lets go so the rest are not anchored to a statue
  if (now - (net.silentCheck || 0) > 1000) {
    net.silentCheck = now; net.runAt = net.runAt || now;
    const quiet = G.bodies.filter(b => b.kind === 'player' && !b.local && now - ((net.remote.get(b.id) || {}).at || net.runAt) > 8000).map(b => b.id);
    if (quiet.length && G.countdown <= 0) dropRemote(quiet, 'lost');
  }
  const me = G.locals[0]; if (!me) return;
  const hz = G.players.length >= 4 ? 15 : 20;
  if (now - net.lastSend < 1000 / hz) return;
  const dts = (now - net.lastSend) / 1000; net.lastSend = now;
  const lp = net.lastPos || me.pos;
  let vx = (me.pos.x - lp.x) / dts, vy = (me.pos.y - lp.y) / dts, vz = (me.pos.z - lp.z) / dts;
  if (!isFinite(vx) || dts > 0.5) { vx = me.vel.x; vy = me.vel.y; vz = me.vel.z; }
  net.lastPos = { ...me.pos };
  const r3 = (v) => Math.round(v * 1000) / 1000;
  net.room.send('st', { k: ++net.seq, p: [r3(me.pos.x), r3(me.pos.y), r3(me.pos.z)], v: [r3(vx), r3(me.grounded ? 0 : me.vel.y), r3(vz)], y: Math.round(me.yaw * 100) / 100, g: me.grounded ? 1 : 0 });
}

// ---------------------------------------------------------------- buttons
function bind() {
  renderModes(); muteIcons();
  $('zlist').innerHTML = ZONES.map((z, i) => `<li><b style="color:${z.accent}">${z.name}</b>: ${['crates, pipes, slime, bobbing barrels', 'crane crates, crumbling car roofs, conveyors, wrecking balls', 'spinning gears, pistons, pendulums, the minute hand', 'bouncy awnings, I-beams, swinging logs', 'pop clouds, hail ice, wind gusts', 'low gravity, spinning solar arrays, space junk'][i]}</li>`).join('');
  $('bSolo').onclick = () => { sfx.unlock(); sfx.click(); startRun('solo', selMode); };
  $('bLocal').onclick = () => { sfx.unlock(); sfx.click(); startRun('local2', selMode); };
  $('bOnline').onclick = () => { sfx.unlock(); sfx.click(); onlineHome(); };
  $('bHow').onclick = () => { screenStack = ['menu']; showScreen('howto'); };
  $('bSet').onclick = () => { screenStack = ['menu']; openSettings(); };
  $('bHowOk').onclick = () => showScreen(screenStack.pop() || 'menu');
  $('bMute').onclick = toggleMute; $('bMute2').onclick = toggleMute;
  $('bPause').onclick = () => { if (G.phase === 'play') pause(); else if (G.phase === 'paused') resume(); };
  $('bResume').onclick = resume;
  $('bUnstuck').onclick = () => { unstuck(); resume(); };
  $('bRestart').onclick = () => {
    if (G.kind === 'online') { if (G.net && G.net.room && G.net.room.isHost) { G.net.room.send('lobby', {}); G.net.inRun = false; G.net.room.update({ inRun: false }); G.phase = 'menu'; $('hud').classList.remove('on'); attract(); renderLobby(); } else toast('Only the host can restart an online run'); return; }
    startRun(G.kind, G.mode);
  };
  $('bPHow').onclick = () => { screenStack = ['pause']; showScreen('howto'); };
  $('bPSet').onclick = () => { screenStack = ['pause']; openSettings(); };
  $('bQuit').onclick = () => { if (G.kind === 'online') { leaveOnline(); return; } attract(); $('hud').classList.remove('on'); renderModes(); showScreen('menu'); };
  $('bAgain').onclick = () => {
    if (G.kind === 'online') { if (G.net && G.net.room && G.net.room.isHost) { G.net.room.send('lobby', {}); } if (G.net) { G.net.inRun = false; G.net.room.update({ inRun: false }); } G.phase = 'menu'; $('hud').classList.remove('on'); attract(); renderLobby(); return; }
    startRun(G.kind, G.mode);
  };
  $('bMenu').onclick = () => { if (G.kind === 'online') { leaveOnline(); return; } attract(); $('hud').classList.remove('on'); renderModes(); showScreen('menu'); };
  $('bSetOk').onclick = () => { saveSettings(); showScreen(screenStack.pop() || 'menu'); };
  $('sSens').oninput = (e) => SETTINGS.sens = +e.target.value;
  $('sCamSpd').oninput = (e) => SETTINGS.camSpeed = +e.target.value;
  $('sInv').onchange = (e) => SETTINGS.invert = e.target.checked;
  $('sAssist').onchange = (e) => SETTINGS.assist = e.target.checked;
  $('sMouse').onchange = (e) => { SETTINGS.mouseLook = e.target.checked; if (!SETTINGS.mouseLook && document.exitPointerLock) document.exitPointerLock(); };
  $('sShake').onchange = (e) => SETTINGS.shake = e.target.checked;
  $('sFps').onchange = (e) => { SETTINGS.fps = e.target.checked; PERF.t0 = 0; };
  $('sQual').onchange = (e) => { setQualitySetting(e.target.value); qualNote(); };
  $('bMobileAnyway').onclick = () => showScreen('menu');
}
function qualNote() {
  const aa = qLevel >= 2;
  $('qNote').textContent = (SETTINGS.quality === 'auto' ? 'Auto is on ' + QL[qLevel].name + ' right now. It lowers detail when the frame rate dips and raises it when things are smooth. ' : '')
    + (renderer.getContext().getContextAttributes().antialias !== aa ? 'Edge smoothing switches after a page reload.' : '');
}
function openSettings() {
  $('sSens').value = SETTINGS.sens; $('sCamSpd').value = SETTINGS.camSpeed; $('sInv').checked = SETTINGS.invert; $('sAssist').checked = SETTINGS.assist;
  $('sMouse').checked = SETTINGS.mouseLook; $('sShake').checked = SETTINGS.shake; $('sFps').checked = SETTINGS.fps; $('sQual').value = SETTINGS.quality;
  qualNote(); showScreen('settings');
}

// ---------------------------------------------------------------- test hooks
Object.assign(window.__T, {
  startRun, attract, endRun, runKeeper, regroupAt, unstuck, joinRoom, hostStart, leaveOnline,
  teleport(i, x, y, z) { const b = G.bodies[i]; b.pos = { x, y, z }; b.vel = { x: 0, y: 0, z: 0 }; b.grounded = false; b.ground = null; b.airPeak = y; for (const L of world.links) L.reset(); },
  // place body i on top of platform pid (offset along the path tangent)
  onPlat(i, pid, off = 0, side = 0) { const p = course.plats[pid]; const th = p.th ?? Math.atan2(p.z, p.x); const tx = -Math.sin(th), tz = Math.cos(th), rx = Math.cos(th), rz = Math.sin(th); window.__T.teleport(i, p.x + tx * off + rx * side, p.y + p.hy + 0.02, p.z + tz * off + rz * side); },
  // run the physics synchronously (no rendering) with an optional per-step callback
  simulate(sec, fn) { const n = Math.round(sec / DT); for (let k = 0; k < n; k++) { if (fn && fn(k * DT) === false) break; world.step(DT); handleEvents(); rules(DT); if (G.phase !== 'play') break; } return { t: world.t }; },
  // one rendered frame's worth of simulation at an arbitrary frame time (framerate independence tests)
  simFrame(dt) { const n = simulate(Math.min(0.1, dt)); handleEvents(); rules(n * DT); return n; },
  state() { return { phase: G.phase, kind: G.kind, mode: G.mode, time: G.time, best: G.best, tideY: G.tideY, falls: G.falls, cp: G.cpIdx, zone: G.zoneSeen, bodies: G.bodies.map(b => ({ x: b.pos.x, y: b.pos.y, z: b.pos.z, vx: b.vel.x, vy: b.vel.y, vz: b.vel.z, g: b.grounded, rg: b.remoteGround, local: b.local, kind: b.kind, ground: b.ground ? (b.ground.isBody ? 'body' : b.ground.id) : null })), links: world.links.map(L => ({ path: L.pathLen, tension: L.tension })) }; },
  net() { const n = G.net; return n ? { code: n.code, inRun: n.inRun, players: n.room ? n.room.players.map(p => p.name) : [], isHost: n.room ? n.room.isHost : false, order: n.order } : null; },
  setName(n) { localStorage.setItem(NAME_KEY, n); },
  settings: SETTINGS, cam, renderer, scene, camera, PERF, QL, AUTO, applyQuality, setQualitySetting, chunkList,
});

Object.defineProperty(window.__T, 'bodies', { get() { return G.bodies; } });
Object.defineProperty(window.__T, 'qLevel', { get() { return qLevel; } });

addEventListener('pagehide', () => { const n = G.net; if (n && n.room) { try { n.room.send('bye', {}); n.room.leave(); } catch (e) { } } });

// ---------------------------------------------------------------- boot
bind();
applyQuality(qLevel);
attract();
const coarse = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
if (coarse) showScreen('mobile');
const hm = /#room=([A-Za-z0-9]+)/.exec(location.hash);
if (hm) { const c = cleanCode(hm[1]); if (c) { showScreen('online'); joinRoom(c, false); } }
requestAnimationFrame(frame);
