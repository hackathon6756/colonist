// Lamp Shady: main game (rendering, rounds, players, online glue, UI).
import * as THREE from './three.module.min.js';
import { World, MapBuilder, rot2, blobTex } from './world.js';
import { MAPS, MAP_BY_ID } from './maps.js';
import { propGeo, propInfo, SIZES } from './props.js';
import { makeInspector, makeBlob, COLORS, charMat } from './chars.js';
import { HiderBrain, SeekerBrain, getNav } from './bots.js';
import { play, unlock, setVolume, setMusic, startMusic, stopMusic, SND, TAUNTS } from './audio.js';
import * as NET from './net.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const pick = a => a[Math.floor(Math.random() * a.length)];
const fmt = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
let TOFF = 0; // test-only fast-forward offset
const now = () => performance.now() + TOFF;
const clockNow = () => G.paused ? G.pauseAt : now(); // the round clock stands still while a solo game is paused

// ====================================================================== constants
const STEP = 1 / 60, GRAV = 20, TURN = 2.7;
const SEEK_SPEED = 4.4, SPRINT = 6.3, BLOB_SPEED = 5.0, BLOB_JUMP = 6.2;
const ZAP_RANGE = 4.4, COPY_RANGE = 2.7, ZAP_CD = 0.55, BAT_MISS = 12, BAT_HIT = 10, HEAT_T = 5, TAUNT_CD = 12;
const BOT_NAMES = ['Doily', 'Pip', 'Mopsy', 'Crumb', 'Sprocket', 'Gus', 'Tater', 'Waffles', 'Bean', 'Pickle', 'Clem', 'Juniper', 'Biscuit', 'Nugget'];
const SKILLS = ['Chill', 'Sharp', 'Menace'];
let PID = sessionStorage.getItem('ls_pid'); if (!PID) { PID = 'u' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('ls_pid', PID); }
const LINES = {
  blind: ['Count to thirty. No peeking. We can tell.', 'Inspectors are staring at a wall. Professionally.', 'Somewhere, a lamp is getting ideas.', 'Hum something. The furniture is rearranging itself.', 'Eyes closed. Clipboard ready. Trust nothing.'],
  miss: ['{n} zapped a perfectly innocent {p}.', '{n} accused a {p} of lying. It was not.', '{n} interrogated a {p}. No comment.', '{n} owes a {p} an apology.', 'A real {p}. {n} looks embarrassed.'],
  tag: ['{n} exposed {h} disguised as a {p}!', '{h} the {p} has been cancelled by {n}.', '{n} caught {h} pretending to be a {p}.', '{h} was a {p} all along. {n} called it.'],
  hit: ['{n} cracked {h}\'s disguise!', '{h} is a {p} under pressure. {n} landed a hit.'],
  winH: ['The Shadies win. The furniture remains suspicious.', 'Shadies win. Nobody trusts the toaster anymore.', 'The Shadies survived. Inspectors file a strongly worded report.'],
  winS: ['Inspectors win. Every lamp has been questioned.', 'Inspectors win. The house is officially 100% furniture.', 'Case closed. Inspectors win.'],
};

// ====================================================================== settings (persisted)
const OPT = {
  gfx: ['auto', 'low', 'high'].includes(localStorage.getItem('ls_gfx')) ? localStorage.getItem('ls_gfx') : 'auto',
  fps: localStorage.getItem('ls_fps') === '1',
  hints: localStorage.getItem('ls_hints') !== '0',
  turn: +(localStorage.getItem('ls_turn') || 1),
  name: localStorage.getItem('ls_name') || '',
};
const SET = Object.assign({ map: 'mix', bots: 5, skill: 1, hideT: 30, seekT: 180, rounds: 4, role: 'turns' }, JSON.parse(localStorage.getItem('ls_set') || '{}'));
function saveSet() { localStorage.setItem('ls_set', JSON.stringify(SET)); }

// ====================================================================== renderer, scene, quality
let canvas = $('c'), renderer = null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 160);
const hemi = new THREE.HemisphereLight(0xfff6e8, 0x8a7a68, 1.6); scene.add(hemi);
const amb = new THREE.AmbientLight(0xfff4e6, 0.8); scene.add(amb);
const sun = new THREE.DirectionalLight(0xfff1d6, 1.55); sun.position.set(-8, 16, 6); scene.add(sun); scene.add(sun.target);
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
const TIERS = [
  { pr: 0.6, aa: false, sh: 0 }, { pr: 0.8, aa: false, sh: 0 }, { pr: 1.0, aa: false, sh: 0 }, { pr: 1.0, aa: true, sh: 0 }, { pr: 1.25, aa: true, sh: 1024 }, { pr: 1.5, aa: true, sh: 2048 },
];
const PRESET = { low: { pr: 0.75, aa: false, sh: 0 }, high: { pr: 1.5, aa: true, sh: 2048 } };
const GFX = { tier: clamp(+(localStorage.getItem('ls_tier') ?? 3), 0, 5), cur: null };
function makeRenderer(aa) {
  if (renderer) { const old = renderer; const nc = document.createElement('canvas'); nc.id = 'c'; canvas.replaceWith(nc); canvas = nc; old.dispose(); }
  renderer = new THREE.WebGLRenderer({ canvas, antialias: aa, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.aa = aa; GFX.cur = null;
}
function wantedQ() { return OPT.gfx === 'auto' ? TIERS[GFX.tier] : PRESET[OPT.gfx]; }
function applyQuality() {
  const q = wantedQ();
  if (!renderer || renderer.aa !== q.aa) makeRenderer(q.aa);
  const dpr = devicePixelRatio || 1, pr = q.pr < 1 ? q.pr * Math.min(1, dpr) : Math.min(dpr, q.pr);
  const c = GFX.cur || {};
  if (c.pr !== pr) { renderer.setPixelRatio(pr); resize(); }
  if (c.sh !== q.sh) {
    renderer.shadowMap.enabled = q.sh > 0; sun.castShadow = q.sh > 0;
    if (q.sh) { sun.shadow.mapSize.set(q.sh, q.sh); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    if (G.world && G.world.shadowMat) G.world.shadowMat.opacity = q.sh ? 0.32 : 0.55;
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  }
  GFX.cur = { pr, sh: q.sh, aa: q.aa }; FPS.reset();
}
function resize() { G._rr = null; if (renderer) renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);
const PERF = { cpu: 0, ren: 0, n: 0, take() { const r = { cpu: this.n ? this.cpu / this.n : 0, ren: this.n ? this.ren / this.n : 0 }; this.cpu = this.ren = this.n = 0; return r; } };
const FPS = {
  frames: 0, acc: 0, last: 60, low: 0, high: 0,
  reset() { this.frames = 0; this.acc = 0; },
  tick(ms) {
    if (ms > 250) { this.reset(); return; }
    this.frames++; this.acc += ms; if (this.acc < 1500) return;
    const fps = this.frames * 1000 / this.acc; this.last = fps; this.reset();
    const pf = PERF.take(); this.cpu = pf;
    if (OPT.fps) $('fps').textContent = `${fps.toFixed(0)} fps · ${OPT.gfx === 'auto' ? 'Auto ' + (GFX.tier + 1) + '/6' : OPT.gfx} · game ${pf.cpu.toFixed(1)}ms · ${renderer.info.render.calls} draws · ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris`;
    if (OPT.gfx !== 'auto' || window.__noAuto) return;
    if (fps < 52) { this.low += fps < 38 ? 2 : 1; this.high = 0; } else { this.low = 0; this.high = fps > 58 ? this.high + 1 : 0; }
    if (this.low >= 2 && GFX.tier > 0) { this.low = 0; setTier(GFX.tier - 1); }
    else if (this.high >= 6 && GFX.tier < TIERS.length - 1 && !(this.capped > GFX.tier)) { this.high = 0; this.tried = GFX.tier + 1; setTier(GFX.tier + 1); }
  },
};
function setTier(t) { if (t < GFX.tier && FPS.tried === GFX.tier) FPS.capped = GFX.tier; GFX.tier = t; localStorage.setItem('ls_tier', String(t)); applyQuality(); }

// ====================================================================== effects: particles, beams, notes, outline
const FX = (() => {
  const N = 600, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N), grav = new Float32Array(N); let head = 0;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('size', new THREE.BufferAttribute(size, 1)); geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 400 } }, transparent: true, depthWrite: false,
    vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float uScale; void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*uScale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(vC, vA*smoothstep(0.5,0.25,d)); }',
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  const c3 = new THREE.Color();
  function burst(x, y, z, n, color, spd = 2.5, sz = 0.09, lf = 0.7, g = 6, up = 1.5) {
    c3.set(color);
    for (let k = 0; k < n; k++) {
      const i = head; head = (head + 1) % N;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = spd * (0.4 + Math.random() * 0.6);
      vel[i * 3] = Math.cos(a) * Math.sqrt(1 - u * u) * s; vel[i * 3 + 1] = Math.abs(u) * s + up; vel[i * 3 + 2] = Math.sin(a) * Math.sqrt(1 - u * u) * s;
      col[i * 3] = c3.r; col[i * 3 + 1] = c3.g; col[i * 3 + 2] = c3.b; size[i] = sz * (0.6 + Math.random() * 0.8); life[i] = max[i] = lf * (0.6 + Math.random() * 0.6); grav[i] = g; alpha[i] = 1;
    }
  }
  // beams
  const beams = [];
  const beamGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 6, 1, true); beamGeo.translate(0, 0.5, 0);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, depthWrite: false })); m.visible = false; m.renderOrder = 6; scene.add(m); beams.push({ m, t: 0 }); }
  const up = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3();
  function beam(a, b, color = 0xffd36b) {
    const B = beams.find(x => x.t <= 0) || beams[0]; B.t = 0.22;
    dv.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = dv.length() || 0.01; dv.divideScalar(L);
    B.m.position.set(a[0], a[1], a[2]); B.m.quaternion.setFromUnitVectors(up, dv); B.m.scale.set(1, L, 1); B.m.material.color.set(color); B.m.material.opacity = 1; B.m.visible = true;
  }
  // taunt notes
  const noteTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.font = 'bold 54px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 6; g.strokeStyle = '#2a2522'; g.strokeText('\u266A', 32, 34); g.fillStyle = '#e0a83a'; g.fillText('\u266A', 32, 34); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const notes = [];
  for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTex, transparent: true, depthTest: false })); s.visible = false; s.renderOrder = 7; scene.add(s); notes.push({ s, t: 0, x: 0, y: 0, z: 0 }); }
  function note(x, y, z) { for (let k = 0; k < 3; k++) { const n = notes.find(q => q.t <= 0) || notes[0]; n.t = 1.6 + k * 0.25; n.x = x + (Math.random() - 0.5) * 0.4; n.y = y + k * 0.15; n.z = z + (Math.random() - 0.5) * 0.4; n.s.visible = true; n.s.scale.set(0.3, 0.3, 1); } }
  function update(dt) {
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) { if (alpha[i] !== 0) { alpha[i] = 0; } continue; }
      life[i] -= dt; vel[i * 3 + 1] -= grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      alpha[i] = Math.max(0, life[i] / max[i]);
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.alpha.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.attributes.size.needsUpdate = true;
    mat.uniforms.uScale.value = (renderer ? renderer.getPixelRatio() : 1) * innerHeight * 0.5 / Math.tan(camera.fov * Math.PI / 360);
    for (const B of beams) if (B.t > 0) { B.t -= dt; B.m.material.opacity = Math.max(0, B.t / 0.22); if (B.t <= 0) B.m.visible = false; }
    for (const n of notes) if (n.t > 0) { n.t -= dt; n.y += dt * 0.9; n.s.position.set(n.x + Math.sin(n.t * 6) * 0.1, n.y, n.z); n.s.material.opacity = Math.min(1, n.t * 2); if (n.t <= 0) n.s.visible = false; }
  }
  return { burst, beam, note, update };
})();
const outline = (() => {
  const mats = { zap: new THREE.MeshBasicMaterial({ color: 0xf2b134, side: THREE.BackSide }), copy: new THREE.MeshBasicMaterial({ color: 0x7fd6c9, side: THREE.BackSide }) };
  const m = new THREE.Mesh(new THREE.BufferGeometry(), mats.zap); m.visible = false; m.renderOrder = 2; scene.add(m);
  let key = '';
  return {
    show(id, v, x, y, z, ry, kind) {
      const k = id + ':' + v; if (k !== key) { m.geometry = propGeo(id, v); key = k; }
      const inf = propInfo(id, v), md = Math.max(inf.w, inf.h, inf.d), s = (md + 0.07) / md;
      const [ox, oz] = rot2(inf.cx, inf.cz, ry);
      m.material = mats[kind]; m.visible = true; m.rotation.set(0, ry, 0);
      m.scale.setScalar(s); m.position.set(x + ox - ox * s, y - inf.h * (s - 1) / 2, z + oz - oz * s);
      m.material.opacity = 1;
    },
    hide() { m.visible = false; },
  };
})();

// ====================================================================== game state
const G = {
  mode: 'menu', phase: 'menu', phaseEnd: 0, round: 0, rounds: 4, mapId: 'house', world: null, worldGroup: null,
  players: new Map(), meId: PID, paused: false, win: null, lines: [], seekStart: 0, set: Object.assign({}, SET), net: null, spectate: null, camFar: false, lastGs: 0, dirty: false, seq: 0,
};
const me = () => G.players.get(G.meId);
const isAuth = () => G.mode === 'solo' || (G.mode === 'online' && G.net && G.net.room && G.net.room.isHost);
const owned = P => P.id === G.meId || (P.bot && isAuth());
const inRound = () => G.phase === 'hide' || G.phase === 'seek';

function blankInp() { return { f: 0, t: 0, face: null, pitch: 0, jump: false, sprint: false, copy: null, lock: false, rot: 0, snap: false, taunt: false, zap: null }; }
function newPlayer(id, name, o = {}) {
  return {
    id, name, bot: !!o.bot, ci: o.ci || 0, role: 'X', alive: true, present: true, form: null, dmg: 0, locked: false, propRy: 0,
    body: { x: 0, y: 0, z: 0, hx: 0.25, hz: 0.25, h: 1.7, vy: 0, ground: true }, yaw: 0, pitch: -0.12, battery: 100, heat: 0, score: 0, rs: 0, seekCount: 0, lastSeek: -9,
    tauntCd: 0, lastTaunt: 0, copyCd: 0, zapCd: 0, joltT: 0, convertT: 0, stamina: 3, speed: 0, inp: blankInp(), brain: null, vis: null, net: null,
    st: { tags: 0, hits: 0, miss: 0, taunts: 0 }, rx: 0, ry: 0, rz: 0, ryaw: 0, anim: 0, groundY: 0, lastTauntAt: -1e9,
  };
}

// ---- prop helpers
function formInfo(P) { return P.form ? propInfo(P.form.id, P.form.v) : null; }
function sizeStats(P) {
  const inf = formInfo(P);
  if (!inf) return { speed: P.role === 'S' ? SEEK_SPEED : BLOB_SPEED, jump: BLOB_JUMP, hp: 1, label: 'Goo', h: P.role === 'S' ? 1.7 : 0.5, md: 0.55 };
  const s = SIZES[inf.size];
  return { speed: s.speed, jump: s.jump, hp: s.hp, label: s.label, h: inf.h, md: Math.max(inf.w, inf.h, inf.d), size: inf.size };
}
function halfExt(inf, ry) { const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)); const hw = inf.w / 2 * 0.92, hd = inf.d / 2 * 0.92; return [Math.max(0.04, c * hw + s * hd), Math.max(0.04, s * hw + c * hd)]; }
function fitBody(P) {
  const b = P.body;
  if (P.role === 'S') { b.hx = b.hz = 0.25; b.h = 1.7; }
  else if (!P.form) { b.hx = b.hz = 0.24; b.h = 0.5; }
  else { const inf = formInfo(P); const [hx, hz] = halfExt(inf, P.propRy); b.hx = hx; b.hz = hz; b.h = Math.max(0.06, inf.h); }
  if (G.world && owned(P)) G.world.unstick(b);
}
function refCenter(ref) {
  if (!ref || !G.world) return null;
  if (ref[0] === 'p') { const P = G.players.get(ref.slice(2)); if (!P) return null; return [P.body.x, P.body.y + P.body.h / 2, P.body.z]; }
  const i = +ref.slice(2); if (!(i >= 0 && i < G.world.props.length)) return null; return G.world.propCenter(i);
}
function refName(ref) {
  if (!ref) return '';
  if (ref[0] === 'p') { const P = G.players.get(ref.slice(2)); const inf = P && formInfo(P); return inf ? inf.name : 'goo blob'; }
  return G.world.infos[+ref.slice(2)].name;
}
// how a disguised Shady compares with real props nearby (bots use this as a cue)
function twinInfo(P) {
  const w = G.world, inf = formInfo(P); if (!inf) return { has: false, rot: 0, float: false };
  const near = w.propsNear(P.body.x, P.body.z, 2.5, []); let best = 9, rot = 0;
  for (const i of near) { const A = w.props[i]; if (A.id !== P.form.id || Math.abs(A.y - P.body.y) > 0.3) continue; const d = Math.hypot(A.x - P.body.x, A.z - P.body.z); if (d < best) { best = d; rot = Math.abs(angDiff(A.ry, P.propRy)); } }
  return { has: best < 2.5, rot: Math.min(rot, Math.PI - rot), float: !P.body.ground };
}
function supported(x, z, y, hx, hz) {
  const out = G.world.colsNear(x - hx, z - hz, x + hx, z + hz, []);
  for (const i of out) { const c = G.world.cols[i]; if (Math.abs(c[4] - y) < 0.04 && x - hx >= c[0] - 0.02 && x + hx <= c[3] + 0.02 && z - hz >= c[2] - 0.02 && z + hz <= c[5] + 0.02) return true; }
  return false;
}

// ====================================================================== world loading
function loadMap(id) {
  if (G.world && G.mapId === id) return;
  if (G.worldGroup) { scene.remove(G.worldGroup); G.world.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  const map = MAP_BY_ID[id] || MAPS[0];
  const w = new World(map); G.world = w; G.mapId = map.id; G.worldGroup = w.group; scene.add(w.group);
  scene.background = new THREE.Color(map.sky); scene.fog = new THREE.Fog(map.sky, 26, 70);
  sun.color.set(map.sun || 0xfff1d6);
  const [x0, z0, x1, z1] = w.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.max(x1 - x0, z1 - z0) * 0.62;
  sun.position.set(cx - 7, 18, cz + 9); sun.target.position.set(cx, 0, cz); sun.target.updateMatrixWorld();
  const sc = sun.shadow.camera; sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = 50; sc.updateProjectionMatrix();
  if (w.shadowMat) w.shadowMat.opacity = GFX.cur && GFX.cur.sh ? 0.32 : 0.55;
  for (const P of G.players.values()) dropVis(P);
}

// ====================================================================== player visuals
const shadowTex = blobTex();
function dropVis(P) { if (P.vis) { scene.remove(P.vis.g); P.vis = null; } }
function visKey(P) {
  if (P.role === 'X' || !P.present || !inRound() && G.phase !== 'results') return 'none';
  if (P.role === 'S') return 'insp';
  if (!P.alive) return 'blob';
  return P.form ? 'prop:' + P.form.id + ':' + P.form.v : 'blob';
}
function ensureVis(P) {
  const key = visKey(P);
  if (P.vis && P.vis.key === key) return P.vis;
  dropVis(P); if (key === 'none') return null;
  const g = new THREE.Group(); let inner, sh = null;
  const color = COLORS[P.ci % COLORS.length];
  if (key === 'insp') {
    inner = makeInspector(color, P.ci);
    // my own Inspector fades out when the camera is squeezed against it (walls, looking down)
    if (P.id === G.meId) { const fm = charMat().clone(); fm.transparent = true; inner.traverse(o => { if (o.isMesh && o.material === charMat()) o.material = fm; }); inner.userData.fadeMat = fm; }
  }
  else if (key === 'blob') inner = makeBlob(color);
  else {
    inner = new THREE.Mesh(propGeo(P.form.id, P.form.v), G.world.mat); inner.castShadow = true; inner.receiveShadow = true;
    const inf = formInfo(P);
    sh = new THREE.Mesh(new THREE.PlaneGeometry(inf.w + 0.22, inf.d + 0.22).rotateX(-Math.PI / 2), G.world.shadowMat || new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    sh.renderOrder = 1; g.add(sh);
  }
  if (!sh) { sh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.5 })); sh.renderOrder = 1; g.add(sh); }
  g.add(inner); scene.add(g);
  P.vis = { key, g, inner, sh };
  return P.vis;
}
const _tv = new THREE.Vector3();
function updateVis(P, dt, t) {
  const V = ensureVis(P); if (!V) return;
  // render position: owned players use their body, remote ones are smoothed
  if (owned(P)) { P.rx = P.body.x; P.ry = P.body.y; P.rz = P.body.z; P.ryaw = P.yaw; P.rpry = P.propRy; }
  else {
    const k = 1 - Math.exp(-dt * 14), far = Math.hypot(P.rx - P.body.x, P.rz - P.body.z) > 3;
    P.rx = far ? P.body.x : lerp(P.rx, P.body.x, k); P.ry = far ? P.body.y : lerp(P.ry, P.body.y, k); P.rz = far ? P.body.z : lerp(P.rz, P.body.z, k);
    P.ryaw += angDiff(P.ryaw, P.yaw) * k; P.rpry = P.rpry == null ? P.propRy : P.rpry + angDiff(P.rpry, P.propRy) * k;
  }
  if (P.body.ground || P.groundY == null) P.groundY = P.ry;
  V.g.position.set(P.rx, P.ry, P.rz);
  const inner = V.inner; P.anim += dt * (0.5 + P.speed * 2.2);
  if (V.key === 'insp') {
    inner.rotation.y = P.ryaw;
    const fm = inner.userData.fadeMat;
    if (fm) { const d = camera.position.distanceTo(_tv.set(P.rx, P.ry + 1.45, P.rz)); const o = clamp((d - 1.15) / 0.8, 0, 1); fm.opacity = o; fm.depthWrite = o > 0.98; inner.visible = o > 0.06; } const u = inner.userData; const sw = Math.sin(P.anim * 2.2) * Math.min(1, P.speed / 3) * 0.7;
    u.legs[0].rotation.x = sw; u.legs[1].rotation.x = -sw;
    P.armT = Math.max(0, (P.armT || 0) - dt); u.arm.rotation.x = -0.9 - (P.armT > 0 ? 0.6 : 0) - P.pitch * 0.5; u.tip.material.color.set(P.heat > 0 ? 0x777777 : 0xffd36b);
    inner.position.y = Math.abs(Math.sin(P.anim * 2.2)) * 0.04 * Math.min(1, P.speed / 3);
    if (P.speed > 1 && owned(P) && P.body.ground && Math.sin(P.anim * 2.2) * Math.sin((P.anim - dt * (0.5 + P.speed * 2.2)) * 2.2) < 0) play.step([P.rx, P.ry, P.rz]);
  } else if (V.key === 'blob') {
    inner.rotation.y = P.ryaw;
    const w = Math.sin(t * 7 + P.ci) * 0.06, hop = P.speed > 0.4 ? Math.abs(Math.sin(P.anim * 2.5)) * 0.12 : 0;
    inner.scale.set(1 + w, 1 - w + (P.alive ? 0 : -0.35), 1 + w); inner.position.y = hop;
    if (!P.alive) inner.rotation.z = Math.sin(t * 3) * 0.2;
  } else {
    const inf = formInfo(P); const ry = P.rpry ?? P.propRy; const [ox, oz] = rot2(inf.cx, inf.cz, ry);
    inner.position.set(-ox, 0, -oz); inner.rotation.set(0, ry, 0); inner.scale.set(1, 1, 1);
    V.sh.rotation.y = ry; V.sh.position.set(0, 0.006, 0);
    if (!P.locked) {
      if (P.speed > 0.4) { const hop = Math.abs(Math.sin(P.anim * 2.6)); inner.position.y = hop * Math.min(0.12, 0.04 + inf.h * 0.06); inner.rotation.z = Math.sin(P.anim * 2.6) * 0.06; }
      else { const w = Math.sin(t * 5.5 + P.ci * 1.7); inner.scale.set(1 - w * 0.025, 1 + w * 0.035, 1 - w * 0.025); inner.rotation.z = Math.sin(t * 2.3 + P.ci) * 0.025; }
    }
    if (P.joltT > 0) { inner.position.x += Math.sin(t * 60) * 0.03; }
  }
  // shadow stays on the ground under a jumping body
  V.sh.position.y = (P.groundY - P.ry) + 0.006; V.sh.visible = V.key !== 'insp' || true;
}

// ====================================================================== input
const keys = new Set(), pressed = new Set();
const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'PageUp', 'PageDown']);
function typing() { const a = document.activeElement; return a && (a.tagName === 'INPUT' && a.type === 'text' || a.tagName === 'TEXTAREA'); }
function menuOpen() { return [...document.querySelectorAll('.screen')].some(e => !e.classList.contains('hide')) || (!$('overlay').classList.contains('hide') && G.overlayKind !== 'board'); }
// re-render helper that keeps keyboard focus on the same logical control
function refocus(root, render) {
  const a = document.activeElement; let sel = null;
  if (a && root.contains(a)) { if (a.id) sel = '#' + a.id; else if (a.dataset.map) sel = `[data-map="${a.dataset.map}"]`; else if (a.closest('.seg')) sel = `[data-seg="${a.closest('.seg').dataset.seg}"] button.on`; }
  render(); if (sel) { const el = root.querySelector(sel); el && el.focus(); }
}
addEventListener('keydown', e => {
  unlock();
  if (typing()) { if (e.code === 'Escape') document.activeElement.blur(); if (e.code === 'Enter' && document.activeElement.id === 'joinCode') $('oJoin') && $('oJoin').click(); return; }
  if (menuOpen()) { menuKey(e); return; }
  if (G.mode !== 'menu' && GAME_KEYS.has(e.code)) e.preventDefault();
  if (!e.repeat) pressed.add(e.code);
  keys.add(e.code);
  if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) openPause(); }
  if (e.code === 'KeyH' && !e.repeat) { OPT.hints = !OPT.hints; localStorage.setItem('ls_hints', OPT.hints ? '1' : '0'); hudDirty = true; }
  if (e.code === 'KeyC' && !e.repeat) G.camFar = !G.camFar;
  if (e.code === 'Tab') showBoard(true);
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Tab') showBoard(false); });
addEventListener('blur', () => { keys.clear(); showBoard(false); });
// arrow / enter navigation for menus
function menuKey(e) {
  const k = e.code;
  if (k === 'Escape') {
    if (!$('overlay').classList.contains('hide') && G.overlayKind === 'pause') { e.preventDefault(); closePause(); return; }
    const back = [...document.querySelectorAll('.screen:not(.hide) [data-back], #overlay:not(.hide) [data-back]')][0]; if (back) { e.preventDefault(); back.click(); }
    return;
  }
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) return;
  const a = document.activeElement;
  if (a && a.type === 'range' && (k === 'ArrowLeft' || k === 'ArrowRight')) return;
  const root = !$('overlay').classList.contains('hide') ? $('overlay') : document.querySelector('.screen:not(.hide)'); if (!root) return;
  const list = [...root.querySelectorAll('button:not(:disabled), a[href], input, [tabindex="0"]')].filter(el => el.offsetParent !== null);
  if (!list.length) return; e.preventDefault();
  let i = list.indexOf(a); const d = (k === 'ArrowDown' || k === 'ArrowRight') ? 1 : -1;
  i = i < 0 ? 0 : (i + d + list.length) % list.length; list[i].focus(); play.move();
}
// touch controls (phones / tablets only)
const touch = { on: false, f: 0, t: 0, btn: new Set(), edge: new Set() };
function setupTouch() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  touch.on = true;
  const st = $('tStick'), knob = st.querySelector('b'); let id = null, cx = 0, cy = 0;
  st.addEventListener('pointerdown', e => { id = e.pointerId; const r = st.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; st.setPointerCapture(id); move(e); });
  const move = e => { if (e.pointerId !== id) return; const dx = clamp((e.clientX - cx) / 55, -1, 1), dy = clamp((e.clientY - cy) / 55, -1, 1); touch.f = -dy; touch.t = dx; knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`; };
  st.addEventListener('pointermove', move);
  const end = e => { if (e.pointerId !== id) return; id = null; touch.f = touch.t = 0; knob.style.transform = ''; };
  st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
}
function touchButtons(role) {
  if (!touch.on) return;
  const want = role === 'S' ? [['zap', 'ZAP', 'main'], ['sprint', 'RUN'], ['up', 'LOOK UP'], ['down', 'LOOK DN']] : role === 'H' ? [['copy', 'BECOME', 'main'], ['jump', 'JUMP'], ['lock', 'LOCK'], ['taunt', 'TAUNT'], ['rot', 'ROTATE'], ['snap', 'MATCH']] : [['next', 'NEXT']];
  const k = role + want.length; if (touch.k === k) return; touch.k = k;
  const box = $('tBtns'); box.innerHTML = want.map(([a, l, c]) => `<button data-a="${a}" class="${c || ''}">${l}</button>`).join('');
  box.querySelectorAll('button').forEach(b => {
    b.addEventListener('pointerdown', e => { e.preventDefault(); touch.btn.add(b.dataset.a); touch.edge.add(b.dataset.a); unlock(); });
    const up = () => touch.btn.delete(b.dataset.a); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
  });
}

function readInput(P) {
  const inp = P.inp, k = c => keys.has(c), p = c => pressed.has(c), te = a => touch.edge.has(a), tb = a => touch.btn.has(a);
  inp.f = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0) + touch.f;
  let turn = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
  if (P.role === 'S') turn += (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0);
  inp.t = clamp(turn, -1, 1) + touch.t; inp.face = null;
  inp.pitch = (k('KeyR') || k('PageUp') || tb('up') ? 1 : 0) - (k('KeyF') || k('PageDown') || tb('down') ? 1 : 0);
  if (P.role === 'H') {
    inp.jump = p('Space') || te('jump');
    inp.copy = p('KeyE') || te('copy') ? 'aim' : (P.forceCopy ?? null); P.forceCopy = null;
    inp.lock = p('KeyL') || p('ShiftLeft') || p('ShiftRight') || te('lock');
    inp.rot = (k('KeyX') ? 1 : 0) - (k('KeyZ') ? 1 : 0) + (tb('rot') ? 1 : 0);
    inp.snap = p('KeyG') || te('snap');
    inp.taunt = p('KeyT') || te('taunt');
  } else if (P.role === 'S') {
    inp.zap = p('Space') || p('KeyJ') || te('zap') ? 'aim' : (P.forceZap ?? null); P.forceZap = null;
    inp.sprint = k('ShiftLeft') || k('ShiftRight') || tb('sprint');
  }
  inp.f = clamp(inp.f, -1, 1);
}

// ====================================================================== aim assist
// seekers aim along the crosshair line, which sits a little to the side of the body (over-the-shoulder camera)
function eyeOf(P) { if (P.role === 'S') { const rx = -Math.cos(P.yaw), rz = Math.sin(P.yaw), o = P.bot ? 0 : (P.shoulder ?? 0.65); return [P.body.x - rx * o, P.body.y + 1.5, P.body.z - rz * o]; } return [P.body.x, P.body.y + Math.max(0.3, P.body.h * 0.6), P.body.z]; }
function aim(P, kind) {
  const w = G.world; if (!w) return null;
  const [ex, ey, ez] = eyeOf(P); const range = kind === 'zap' ? ZAP_RANGE : COPY_RANGE;
  const cone = kind === 'zap' ? 0.42 : 0.6;
  const near = w.propsNear(ex, ez, range + 1, _near);
  let best = null, bs = 1e9;
  const test = (ref, cx, cy, cz, rad) => {
    const dx = cx - ex, dy = cy - ey, dz = cz - ez, dh = Math.hypot(dx, dz), d = Math.hypot(dh, dy);
    if (d - rad > range) return;
    let ha = Math.abs(angDiff(P.yaw, Math.atan2(dx, dz)));
    // over-the-shoulder view: things right in front of the body count too, not only along the crosshair line
    if (kind === 'zap' && ha > 0.12) { const bx2 = cx - P.body.x, bz2 = cz - P.body.z; if (Math.hypot(bx2, bz2) > 0.6) ha = Math.min(ha, Math.abs(angDiff(P.yaw, Math.atan2(bx2, bz2))) + 0.08); }
    if (ha > cone && dh > rad + 0.3) return;
    const va = Math.atan2(dy, Math.max(0.2, dh)) - (P.pitch + (kind === 'zap' ? 0.12 : 0)); const vex = Math.max(0, Math.abs(va) - 0.45);
    const s = ha * 1.0 + vex * 0.9 + d * 0.07;
    if (s >= bs) return;
    if (w.rayWalls(ex, ey, ez, dx / d, dy / d, dz / d, d, true) < d - rad - 0.15) return;
    bs = s; best = { ref, c: [cx, cy, cz], d };
  };
  for (const i of near) { const inf = w.infos[i]; const c = w.propCenter(i); test('o:' + i, c[0], c[1], c[2], Math.max(inf.w, inf.d) * 0.5); }
  if (kind === 'zap') for (const o of G.players.values()) {
    if (o === P || o.role !== 'H' || !o.alive || !o.present) continue;
    const before = bs; test('p:' + o.id, o.body.x, o.body.y + o.body.h / 2, o.body.z, Math.max(o.body.hx, o.body.hz));
    void before;
  }
  // a Shady standing inside a real prop: the zapper prefers the living one (they are the visible one)
  if (best && best.ref[0] === 'o' && kind === 'zap') for (const o of G.players.values()) if (o.role === 'H' && o.alive && Math.hypot(o.body.x - best.c[0], o.body.z - best.c[2]) < 0.2 && Math.abs(o.body.y + o.body.h / 2 - best.c[1]) < 0.2) best = { ref: 'p:' + o.id, c: [o.body.x, o.body.y + o.body.h / 2, o.body.z], d: best.d };
  return best;
}
const _near = [];

// ====================================================================== simulation of one player (owned)
function stepPlayer(P, dt) {
  const inp = P.inp, b = P.body, w = G.world;
  P.copyCd -= dt; P.zapCd -= dt; P.tauntCd -= dt; if (P.joltT > 0) P.joltT -= dt;
  if (P.heat > 0 && !isAuth()) P.heat = Math.max(0, P.heat - dt);
  const x0 = b.x, z0 = b.z;
  const active = inRound() && P.role !== 'X' && !(P.role === 'H' && !P.alive) && !(P.role === 'S' && G.phase === 'hide');
  if (!active) { inp.zap = inp.copy = null; inp.jump = inp.lock = inp.snap = inp.taunt = false; if (P.role !== 'X' && inRound()) w.moveBody(b, 0, 0, dt, GRAV); P.speed = 0; return; }
  // turn + look
  if (inp.face != null) { const d = angDiff(P.yaw, inp.face); P.yaw += clamp(d, -6 * dt, 6 * dt); }
  else P.yaw -= inp.t * TURN * OPT.turn * dt;
  P.pitch = clamp(P.pitch + inp.pitch * 1.4 * dt, -0.75, 0.5);
  const st = sizeStats(P);
  // hider actions
  if (P.role === 'H') {
    if (inp.lock) { P.locked = !P.locked && !!P.form; if (P.locked) { b.vy = Math.min(b.vy, 0); } if (P.id === G.meId) (P.locked ? play.lock : play.unlock)(); if (!P.form && P.id === G.meId) toast('Become a prop first', 'Press E while facing one.', 1.4); }
    if (inp.rot && P.form) { P.propRy += inp.rot * (P.locked ? 0.7 : 1.8) * dt; fitBody(P); }
    if (inp.snap && P.form) {
      const near = w.propsNear(b.x, b.z, 3, []); let bd = 9, tr = null;
      for (const i of near) { const A = w.props[i]; if (A.id !== P.form.id) continue; const d = Math.hypot(A.x - b.x, A.z - b.z); if (d < bd) { bd = d; tr = A.ry; } }
      if (tr != null) { P.propRy = tr; fitBody(P); if (P.id === G.meId) play.lock(); } else if (P.id === G.meId) toast('No twin nearby', 'G copies the rotation of the closest identical prop.', 1.6);
    }
    if (inp.copy != null && P.copyCd <= 0 && !P.locked) {
      let idx = inp.copy;
      if (idx === 'aim') { const a = aim(P, 'copy'); idx = a ? +a.ref.slice(2) : -1; }
      if (idx >= 0 && w.props[idx]) {
        const A = w.props[idx], c = w.propCenter(idx);
        if (Math.hypot(c[0] - b.x, c[2] - b.z) < COPY_RANGE + 1.2 && w.infos[idx].hide) { setForm(P, A.id, A.v, A.ry); P.copyCd = 1.0; }
      }
    }
    if (inp.taunt && P.tauntCd <= 0) { P.tauntCd = TAUNT_CD; requestTaunt(P); }
  }
  // seeker zap
  if (P.role === 'S' && inp.zap && P.zapCd <= 0 && G.phase === 'seek') {
    if (P.heat > 0) { if (P.id === G.meId && !P._heatWarn) { P._heatWarn = 1; toast('Overheated!', 'Your zapper is cooling down.', 1.2); } }
    else {
      let ref = inp.zap, c = null;
      if (ref === 'aim') { const a = aim(P, 'zap'); ref = a ? a.ref : null; c = a && a.c; }
      else c = refCenter(ref);
      P.zapCd = ZAP_CD; P.armT = 0.25;
      doZap(P, ref, c);
    }
  }
  if (P.heat <= 0) P._heatWarn = 0;
  // move
  let spd = st.speed;
  if (P.role === 'S') { if (inp.sprint && P.stamina > 0 && inp.f > 0) { spd = SPRINT; P.stamina -= dt; } else P.stamina = Math.min(3, P.stamina + dt * 0.6); }
  if (P.joltT > 0) spd *= 1.35;
  let f = inp.f; if (P.locked) f = 0;
  const dx = Math.sin(P.yaw) * f * spd * dt, dz = Math.cos(P.yaw) * f * spd * dt;
  const wasGround = b.ground;
  if (inp.jump && b.ground && !P.locked && P.role === 'H') { b.vy = st.jump; play.jump([b.x, b.y, b.z]); }
  w.moveBody(b, dx, dz, dt, GRAV);
  // disguised Shadies are as solid as the real thing: Inspectors cannot "bump test" furniture by walking through it
  if (P.role === 'S') for (const o of G.players.values()) {
    if (o.role !== 'H' || !o.alive || !o.form || !o.present) continue;
    const inf = formInfo(o); if (!inf || !inf.solid) continue;
    const ob = o.body, px = (ob.hx + b.hx) - Math.abs(b.x - ob.x), pz = (ob.hz + b.hz) - Math.abs(b.z - ob.z);
    if (px <= 0 || pz <= 0 || b.y >= ob.y + ob.h - 0.05 || b.y + b.h <= ob.y) continue;
    if (px < pz) b.x += Math.sign(b.x - ob.x || 1) * px; else b.z += Math.sign(b.z - ob.z || 1) * pz;
    w.unstick(b);
  }
  // no standing on wall tops or leaving the map: snap back to the last legal spot
  { const [x0, z0, x1, z1] = w.bounds;
    if (b.y > 2.5 || b.x < x0 + 0.05 || b.x > x1 - 0.05 || b.z < z0 + 0.05 || b.z > z1 - 0.05) { if (P.safe) { b.x = P.safe[0]; b.y = P.safe[1]; b.z = P.safe[2]; b.vy = 0; } else { b.x = clamp(b.x, x0 + 0.3, x1 - 0.3); b.z = clamp(b.z, z0 + 0.3, z1 - 0.3); b.y = Math.min(b.y, 2.4); } }
    else if (b.ground) P.safe = [b.x, b.y, b.z]; }
  if (!wasGround && b.ground && P.id === G.meId) play.land([b.x, b.y, b.z]);
  const v = Math.hypot(b.x - x0, b.z - z0) / dt; P.speed = lerp(P.speed, v, 0.3);
  if (P.role === 'H' && P.form && P.speed > 0.5 && b.ground && P.id === G.meId) { P.hopT = (P.hopT || 0) + dt * P.speed; if (P.hopT > 1.1) { P.hopT = 0; play.hop([b.x, b.y, b.z], 1 + st.md); } }
  inp.jump = inp.lock = inp.snap = inp.taunt = false; inp.copy = null; inp.zap = null;
}
function setForm(P, id, v, ry) {
  P.form = { id, v }; P.propRy = ry != null ? ry : P.propRy; P.locked = false;
  const hp = SIZES[propInfo(id, v).size].hp; if (P.dmg >= hp) P.dmg = hp - 1;
  fitBody(P);
  const c = [P.body.x, P.body.y + 0.3, P.body.z];
  poof(c, COLORS[P.ci % COLORS.length]);
  if (P.id === G.meId) { const inf = propInfo(id, v); toast('You are a ' + inf.name, SIZES[inf.size].label + ': ' + sizeBlurb(inf.size), 1.6); }
  if (G.mode === 'online') netSend('poof', { p: c.map(r2), c: P.ci, id: P.id });
  sendState(true);
}
function sizeBlurb(s) { return { tiny: 'zippy, jumps high, breaks in 1 zap', small: 'quick, 1 zap', medium: 'steady, survives 2 zaps', large: 'slow and sturdy, survives 3 zaps' }[s]; }
function poof(c, color) { FX.burst(c[0], c[1], c[2], 26, 0xf1e6d0, 2.2, 0.12, 0.6, 2, 0.6); FX.burst(c[0], c[1], c[2], 10, color, 2.5, 0.08, 0.5); play.poof(c); }
const r2 = v => Math.round(v * 100) / 100;

// ====================================================================== zaps, taunts (authority resolves)
function doZap(P, ref, c) {
  const [ex, ey, ez] = eyeOf(P);
  const fwd = [Math.sin(P.yaw), 0, Math.cos(P.yaw)];
  const end = c || [ex + fwd[0] * ZAP_RANGE, ey + Math.sin(P.pitch) * ZAP_RANGE, ez + fwd[2] * ZAP_RANGE];
  if (P.id === G.meId) { zapVisual(P, end); P._shownZap = now(); }
  if (isAuth()) resolveZap(P, ref, end);
  else netSend('zap', { tg: ref || '', e: end.map(r2) });
}
function zapVisual(P, end) {
  const yaw = P.ryaw ?? P.yaw, x = P.rx ?? P.body.x, y = (P.ry ?? P.body.y) + 1.05, z = P.rz ?? P.body.z;
  const sx = x + Math.cos(yaw) * 0.31 + Math.sin(yaw) * 0.5, sz = z - Math.sin(yaw) * 0.31 + Math.cos(yaw) * 0.5;
  FX.beam([sx, y, sz], end); play.zap(end);
}
function resolveZap(P, ref, end) {
  if (P.role !== 'S' || G.phase !== 'seek' || P.heat > 0) return;
  let res = 'air', T = null, name = '';
  if (ref && ref[0] === 'p') {
    T = G.players.get(ref.slice(2));
    if (T && T.role === 'H' && T.alive && T.present && Math.hypot(T.body.x - P.body.x, T.body.z - P.body.z) < ZAP_RANGE + 2.5) {
      name = refName(ref); T.dmg++;
      const hp = sizeStats(T).hp;
      if (window.__debug) console.log('debug zap', P.name, '->', T.name, T.present, T.dmg, hp);
      if (T.dmg >= hp) { res = 'tag'; T.alive = false; T.convertT = 2.5; T.locked = false; addScore(P, 75); P.st.tags++; P.battery = Math.min(100, P.battery + 25); }
      else { res = 'hit'; addScore(P, 15); P.st.hits++; P.battery = Math.min(100, P.battery + BAT_HIT); }
    }
  } else if (ref && ref[0] === 'o') {
    res = 'miss'; name = refName(ref); P.battery -= BAT_MISS; P.st.miss++;
    if (P.battery <= 0) { P.battery = 0; P.heat = HEAT_T; }
  }
  G.dirty = true;
  const ev = { k: 'zap', by: P.id, tg: ref || '', res, e: end.map(r2), nm: name, bat: Math.round(P.battery), heat: P.heat > 0 ? 1 : 0, hp: T ? T.dmg : 0 };
  if (res === 'tag' && !T.form) ev.line = `${P.name} caught ${T.name} as a plain goo blob. Rookie mistake.`;
  else if (res === 'tag' || res === 'hit') ev.line = pick(LINES[res]).replace('{n}', P.name).replace('{h}', T.name).replace('{p}', name);
  else if (res === 'miss' && Math.random() < 0.6) ev.line = pick(LINES.miss).replace('{n}', P.name).replace('{p}', name);
  applyFx(ev); netSend('fx', { ev });
  if (res === 'tag') checkEnd();
}
function requestTaunt(P, forced = false) {
  if (isAuth()) doTaunt(P, forced);
  else netSend('taunt', {});
}
function doTaunt(P, forced) {
  if (!P || P.role !== 'H' || !P.alive || !inRound()) return;
  const t = now();
  if (!forced && t - (P.lastTauntAt ?? -1e9) < TAUNT_CD * 1000 - 600) return;
  P.lastTauntAt = t; if (G.phase === 'seek') P.lastTaunt = t;
  if (G.phase === 'seek') { addScore(P, forced ? 5 : 20); P.st.taunts++; }
  G.dirty = true;
  const ev = { k: 'taunt', by: P.id, s: Math.floor(Math.random() * TAUNTS.length), p: [r2(P.body.x), r2(P.body.y + P.body.h), r2(P.body.z)], forced: forced ? 1 : 0 };
  applyFx(ev); netSend('fx', { ev });
}
function addScore(P, n) { P.score += n; P.rs += n; }
// apply an event on this client (authority applies its own events immediately)
function applyFx(ev) {
  const m = me();
  if (ev.k === 'zap') {
    const P = G.players.get(ev.by); if (!P) return;
    if (!isAuth()) { P.battery = ev.bat; P.heat = ev.heat ? HEAT_T : 0; }
    if (!(P.id === G.meId && now() - (P._shownZap || 0) < 1500 && ev.res !== 'x')) { P.armT = 0.25; zapVisual(P, ev.e); }
    P._shownZap = 0;
    const e = ev.e;
    if (ev.res === 'miss') { setTimeout(() => play.miss(e), 90); FX.burst(e[0], e[1], e[2], 14, 0x8c8c88, 1.5, 0.1, 0.6, 3, 0.4); if (P.id === G.meId) { toast('Nope. Real ' + ev.nm + '.', '-' + BAT_MISS + ' battery', 1.2); if (ev.heat) { play.overheat(); toast('Overheated!', 'Zapper cooling down for ' + HEAT_T + ' seconds.', 2); } } }
    if (ev.res === 'hit' || ev.res === 'tag') {
      FX.burst(e[0], e[1], e[2], 30, 0xffd36b, 3.5, 0.08, 0.6, 6, 1); FX.burst(e[0], e[1], e[2], 16, 0xffffff, 2.5, 0.06, 0.4, 4, 1);
      (ev.res === 'tag' ? play.tag : play.hit)(e);
      const T = G.players.get(ev.tg.slice(2));
      if (T) {
        if (!isAuth()) T.dmg = ev.hp;
        if (ev.res === 'tag') { T.alive = false; T.locked = false; poof([T.body.x, T.body.y + 0.3, T.body.z], COLORS[T.ci % COLORS.length]); }
        if (T.id === G.meId) {
          if (ev.res === 'hit') { T.locked = false; T.joltT = 1.4; toast('Disguise cracked!', 'You took a hit. Run and hide again.', 1.8); sendState(true); }
          else { play.tagged(); toast('Zapped!', 'You were caught. You join the Inspectors in a moment.', 2.4); }
        } else if (T.bot && owned(T) && ev.res === 'hit') { T.locked = false; T.joltT = 1.4; }
      }
      if (P.id === G.meId) toast(ev.res === 'tag' ? 'Gotcha!' : 'Hit!', ev.res === 'tag' ? '+75 points' : 'Disguise cracked. Again!', 1.2);
    }
    if (P.brain && P.brain.onResult) P.brain.onResult(ev.tg, ev.res);
    if (ev.line) feed(ev.line, ev.res === 'miss' ? '' : 'good');
    if (ev.res !== 'air') hudDirty = true;
  } else if (ev.k === 'taunt') {
    const P = G.players.get(ev.by); const p = P ? [P.rx || P.body.x, (P.ry || P.body.y) + P.body.h + 0.25, P.rz || P.body.z] : ev.p;
    play.taunt(ev.s, p); FX.note(p[0], p[1], p[2]);
    if (P && P.id === G.meId) toast(ev.forced ? 'Forced taunt!' : TAUNTS[ev.s] + '!', ev.forced ? 'You were too quiet. The house made you sing.' : '+20 points. Everyone heard that.', 1.4);
    for (const o of G.players.values()) if (o.brain && o.brain.hear && owned(o)) o.brain.hear(ev.p[0], ev.p[2], ev.by);
  }
}

// ====================================================================== authority: rounds
function seekerCount(n) { return n <= 4 ? 1 : 2; }
function startMatch() {
  for (const P of G.players.values()) { P.score = 0; P.seekCount = 0; P.lastSeek = -9; }
  G.round = 0; G.rounds = G.set.rounds; G.mapRot = Math.floor(Math.random() * MAPS.length);
  nextRound();
}
function ensureBots() {
  const humans = [...G.players.values()].filter(p => !p.bot);
  const want = clamp(G.set.bots, 0, NET.MAX_PLAYERS - humans.length);
  const bots = [...G.players.values()].filter(p => p.bot);
  while (bots.length > want) { const b = bots.pop(); dropVis(b); G.players.delete(b.id); }
  const used = new Set([...G.players.values()].map(p => p.name));
  let ci = 0; const usedCi = new Set(humans.map(h => h.ci));
  while (bots.length < want) {
    const name = BOT_NAMES.find(n => !used.has(n)) || 'Bot ' + bots.length; used.add(name);
    while (usedCi.has(ci)) ci++; usedCi.add(ci);
    const P = newPlayer('b' + Math.random().toString(36).slice(2, 7), name, { bot: true, ci }); G.players.set(P.id, P); bots.push(P);
  }
}
function nextRound() {
  G.round++;
  const mid = G.set.map === 'mix' ? MAPS[(G.mapRot + G.round - 1) % MAPS.length].id : G.set.map;
  loadMap(mid);
  ensureBots();
  // at most 8 players get a role; extra people (joined last) watch this round
  const humans = [...G.players.values()].filter(p => p.present && !p.bot);
  const extra = new Set(humans.slice(NET.MAX_PLAYERS).map(p => p.id));
  const list = [...G.players.values()].filter(p => p.present && !extra.has(p.id));
  // roles: fewest turns as seeker first; solo preference respected
  const nS = seekerCount(list.length);
  let pool = list.slice().sort((a, b) => (a.seekCount - b.seekCount) || (a.lastSeek - b.lastSeek) || (Math.random() - 0.5));
  const meP = me();
  if (G.mode === 'solo' && meP) {
    if (G.set.role === 'hide') pool = pool.filter(p => p !== meP).concat([meP]);
    if (G.set.role === 'seek') pool = [meP].concat(pool.filter(p => p !== meP));
  }
  const seekers = new Set(pool.slice(0, nS));
  const w = G.world, M = w.M;
  const spots = (c, n, tall) => { const nav = getNav(w, tall); const out = []; for (let k = 0; k < n; k++) { const a = k / Math.max(1, n) * Math.PI * 2, r = n > 1 ? 0.9 : 0; const f = nav.nearestFree(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, 8) || nav.cell(c[0], c[1]); out.push(nav.center(f[0], f[1])); } return out; };
  const hs = spots(M.spawnH, list.length - seekers.size, false), ss = spots(M.spawnS, seekers.size, true);
  const sp = {}; let hi = 0, si = 0;
  for (const P of G.players.values()) {
    P.role = !P.present || extra.has(P.id) ? 'X' : seekers.has(P) ? 'S' : 'H';
    if (P.role === 'S') { P.seekCount++; P.lastSeek = G.round; }
    const pos = P.role === 'S' ? ss[si++] : P.role === 'H' ? hs[hi++] : [M.spawnH[0], M.spawnH[1]];
    const face = Math.atan2((w.bounds[0] + w.bounds[2]) / 2 - pos[0], (w.bounds[1] + w.bounds[3]) / 2 - pos[1]);
    sp[P.id] = [r2(pos[0]), r2(pos[1]), r2(face)];
    resetForRound(P, sp[P.id]);
  }
  G.phase = 'hide'; G.phaseEnd = now() + G.set.hideT * 1000; G.win = null; G.lines = []; G.sp = sp; G.forcedAcc = 0; G.survAcc = 0;
  makeBrains();
  onRoundStartLocal();
  G.dirty = true; broadcastGs(true);
}
function resetForRound(P, sp) {
  P.spot = null; P.plan = null; P.safe = null; P.alive = true; P.form = null; P.dmg = 0; P.locked = false; P.propRy = 0; P.battery = 100; P.heat = 0; P.rs = 0; P.convertT = 0; P.joltT = 0; P.tauntCd = 0; P.lastTaunt = 0; P.lastTauntAt = -1e9;
  P.st = { tags: 0, hits: 0, miss: 0, taunts: 0 }; P.stamina = 3; P.speed = 0; P.inp = blankInp(); P.pitch = -0.12;
  if (sp) { P.body.x = P.rx = sp[0]; P.body.z = P.rz = sp[1]; P.body.y = P.ry = 0; P.body.vy = 0; P.yaw = P.ryaw = sp[2] || 0; }
  fitBody(P); dropVis(P);
}
function makeBrains() {
  for (const P of G.players.values()) {
    if (!P.bot) continue;
    if (!isAuth()) { P.brain = null; continue; }
    P.brain = P.role === 'H' ? new HiderBrain(botApi, P) : P.role === 'S' ? new SeekerBrain(botApi, P) : null;
  }
}
const botApi = {
  world: () => G.world, hideLeft: () => G.phase === 'hide' ? (G.phaseEnd - now()) / 1000 : 0, players: () => [...G.players.values()].filter(p => p.present), phase: () => G.phase, skill: () => G.set.skill,
  spawnS: () => G.world.M.spawnS, sizeOf: P => sizeStats(P), sizeInfo: inf => { const s = SIZES[inf.size]; return { jumpReach: s.jump * s.jump / (2 * GRAV) }; },
  halfExt, supported, refCenter, twinInfo, reserved: P => [...G.players.values()].filter(o => o !== P && o.spot).map(o => o.spot),
  roomCrowd: (x, z, P) => { const r = G.world.roomAt(x, z); if (!r) return 0; let n = 0; for (const o of G.players.values()) if (o !== P && o.role === 'H' && o.spot && G.world.roomAt(o.spot[0], o.spot[2]) === r) n++; return n; }, timeFrac: () => G.phase === 'seek' ? clamp((G.phaseEnd - now()) / (G.set.seekT * 1000), 0, 1) : 1,
};
function authTick(dt) {
  const t = now();
  if (G.phase === 'hide' && t >= G.phaseEnd) {
    G.phase = 'seek'; G.phaseEnd = t + G.set.seekT * 1000; G.seekStart = t; G.dirty = true;
    for (const P of G.players.values()) P.lastTaunt = t;
    onReleaseLocal(); broadcastGs();
  } else if (G.phase === 'seek') {
    // survival points
    G.survAcc += dt; if (G.survAcc >= 1) { G.survAcc -= 1; for (const P of G.players.values()) if (P.role === 'H' && P.alive && P.present) addScore(P, 0.5); }
    for (const P of G.players.values()) {
      if (P.heat > 0) { P.heat -= dt; if (P.heat <= 0) { P.heat = 0; P.battery = 40; G.dirty = true; } }
      else if (P.role === 'S' && P.battery < 100) P.battery = Math.min(100, P.battery + dt * 0.5);
      if (P.role === 'H' && !P.alive && P.convertT > 0) { P.convertT -= dt; if (P.convertT <= 0) { convertToSeeker(P); } }
    }
    // forced taunts in the second half for quiet Shadies
    const frac = (G.phaseEnd - t) / (G.set.seekT * 1000);
    G.forcedAcc += dt;
    if (frac < 0.5 && G.forcedAcc >= 1) {
      G.forcedAcc = 0;
      for (const P of G.players.values()) if (P.role === 'H' && P.alive && P.present && t - P.lastTaunt > 40000 && Math.random() < 1 / 12) doTaunt(P, true);
    }
    if (t >= G.phaseEnd) endRound('H'); else checkEnd();
  } else if (G.phase === 'results' && t >= G.phaseEnd) {
    if (G.round >= G.rounds) { G.phase = 'final'; G.dirty = true; broadcastGs(); showFinal(); }
    else nextRound();
  }
  if (G.mode === 'online' && (G.dirty || t - G.lastGs > 1000)) broadcastGs();
}
function convertToSeeker(P) {
  if (window.__debug) console.log('debug convert', P.name, new Error().stack.split('\n')[2]);
  P.role = 'S'; P.alive = true; P.form = null; P.locked = false; P.battery = 100; P.heat = 0; P.dmg = 0; G.dirty = true;
  fitBody(P); dropVis(P);
  if (P.bot && isAuth()) P.brain = new SeekerBrain(botApi, P);
  if (P.id === G.meId) { toast('You are an Inspector now', 'Zap the Shadies you used to hide with. Space or J.', 2.2); hudDirty = true; }
}
function checkEnd() {
  if (G.phase !== 'seek') return;
  // players who dropped out get a short grace period (reloads, flaky wifi) before the round gives up on them
  const ps = [...G.players.values()].filter(p => p.present || now() - (p.goneAt || 0) < 15000);
  const hidersLeft = ps.filter(p => p.role === 'H' && p.alive).length;
  const converting = ps.some(p => p.role === 'H' && !p.alive && p.convertT > 0);
  const seekers = ps.filter(p => p.role === 'S').length;
  if (hidersLeft === 0) endRound('S');
  else if (seekers === 0 && !converting) endRound('H');
}
function endRound(win) {
  const ps = [...G.players.values()];
  const startH = ps.filter(p => p.role === 'H' || (p.role === 'S' && p.st && p.convertedRound === G.round));
  const alive = ps.filter(p => p.role === 'H' && p.alive && p.present);
  const lines = [];
  if (win === 'H') {
    for (const P of alive) addScore(P, 100);
    if (alive.length === 1 && ps.filter(p => p.role === 'H').length + ps.filter(p => p.role === 'S' && p.seekCount === 0).length > 1) { addScore(alive[0], 50); lines.push(`${alive[0].name} was the last Shady standing (+50).`); }
    for (const P of alive) { const inf = formInfo(P); lines.push(`${P.name} survived as ${inf ? 'a ' + inf.name : 'pure goo (bold)'}.`); }
  } else {
    for (const P of ps) if (P.role === 'S' && P.present) addScore(P, 40);
  }
  const top = ps.slice().sort((a, b) => b.st.tags - a.st.tags)[0]; if (top && top.st.tags) lines.push(`${top.name} tagged ${top.st.tags} Shad${top.st.tags > 1 ? 'ies' : 'y'}.`);
  const missy = ps.slice().sort((a, b) => b.st.miss - a.st.miss)[0]; if (missy && missy.st.miss >= 2) lines.push(`${missy.name} zapped ${missy.st.miss} innocent objects. HR has been notified.`);
  const loud = ps.slice().sort((a, b) => b.st.taunts - a.st.taunts)[0]; if (loud && loud.st.taunts >= 2) lines.push(`${loud.name} taunted ${loud.st.taunts} times. Bold strategy.`);
  void startH;
  G.win = win; G.lines = [pick(win === 'H' ? LINES.winH : LINES.winS)].concat(lines);
  G.phase = 'results'; G.phaseEnd = now() + 9000; G.dirty = true;
  onResultsLocal(); broadcastGs();
}

// ====================================================================== local reactions to phase changes (all clients)
let lastPhaseSeen = '', lastRoundSeen = 0;
function onRoundStartLocal() {
  closeOverlay(); hudDirty = true; G.spectate = null;
  const m = me(); if (!m) return;
  for (const P of G.players.values()) dropVis(P);
  touchButtons(m.role);
  if (m.role === 'H') toast('Hide!', `${G.set.hideT} seconds. Press E on a prop to become it, L to lock in.`, 3);
  else if (m.role === 'S') { $('blindMsg').textContent = pick(LINES.blind); }
  else toast('Spectating', 'You join in next round.', 2.5);
  play.tick(true);
}
function onReleaseLocal() {
  play.release(); hudDirty = true;
  const m = me(); if (!m) return;
  if (m.role === 'S') toast('Ready or not!', 'Find the fakes. Space or J to zap.', 2.2);
  else if (m.role === 'H') toast('Inspectors released', m.form ? (m.locked ? 'Stay still. Breathe quietly.' : 'Lock in with L or Shift!') : 'You are still goo! Press E on a prop!', 2.2);
}
function onResultsLocal() {
  const m = me(); hudDirty = true;
  if (m && m.role !== 'X') { const won = (G.win === 'H' && m.role === 'H' && m.alive) || (G.win === 'S' && m.role === 'S') || (G.win === 'H' && m.role === 'H'); (won ? play.win : play.lose)(); }
  showResults();
}

// ====================================================================== online glue
function netSend(t, d) { if (G.mode === 'online' && G.net && G.net.room) G.net.room.send(t, d); }
function packPlayer(P) {
  return [P.id, P.name, P.bot ? 1 : 0, P.ci, P.role, P.alive ? 1 : 0, P.dmg, Math.round(P.battery), P.heat > 0 ? Math.ceil(P.heat * 10) : 0, Math.round(P.score * 10) / 10, Math.round(P.rs * 10) / 10, P.seekCount, P.present ? 1 : 0,
    r2(P.body.x), r2(P.body.y), r2(P.body.z), r2(P.yaw), P.form ? P.form.id + ':' + P.form.v : '', P.locked ? 1 : 0, r2(P.propRy), [P.st.tags, P.st.hits, P.st.miss, P.st.taunts], P.convertT > 0 ? r2(P.convertT) : 0, P.lastSeek];
}
function snapshot(withSp) {
  return { ph: G.phase, rem: Math.max(0, Math.round(G.phaseEnd - now())), rd: G.round, rds: G.rounds, map: G.mapId, set: G.set, win: G.win, lines: G.lines, sp: withSp || G.phase === 'hide' ? G.sp : null, pl: [...G.players.values()].map(packPlayer), seq: ++G.seq };
}
function broadcastGs(withSp) { if (G.mode !== 'online' || !isAuth()) return; G.lastGs = now(); G.dirty = false; netSend('gs', { s: snapshot(withSp) }); }
function applySnapshot(s) {
  if (isAuth()) return;
  const newRound = s.rd !== G.round || (G.phase !== 'hide' && s.ph === 'hide' && s.rd === G.round && lastPhaseSeen !== 'hide');
  G.set = s.set; G.rounds = s.rds; G.win = s.win; G.lines = s.lines || [];
  if (s.map && s.ph !== 'lobby') loadMap(s.map);
  const ids = new Set();
  const m0 = me(); const restore = !m0 || m0.restore;
  for (const a of s.pl) {
    const [id, name, bot, ci, role, alive, dmg, bat, heat, score, rs, seekCount, present, x, y, z, yaw, form, locked, pry, st, convertT, lastSeek] = a;
    ids.add(id);
    let P = G.players.get(id); const isNew = !P;
    if (!P) { P = newPlayer(id, name, { bot, ci }); G.players.set(id, P); P.rx = x; P.ry = y; P.rz = z; }
    const prevRole = P.role, prevAlive = P.alive;
    P.name = name; P.bot = !!bot; P.ci = ci; P.dmg = dmg; P.battery = bat; P.heat = heat / 10; P.score = score; P.rs = rs; P.seekCount = seekCount; P.present = !!present; P.lastSeek = lastSeek;
    P.st = { tags: st[0], hits: st[1], miss: st[2], taunts: st[3] }; P.convertT = convertT;
    P.role = role; P.alive = !!alive;
    if (id === G.meId) {
      if (restore && (P.restore || isNew)) {
        // (re)join: pick up exactly where the host last saw us, even if this first snapshot also carries spawn points
        P.inp = blankInp(); P.safe = null; P.joltT = 0;
        P.role = role; P.alive = !!alive;
        P.body.x = P.rx = x; P.body.y = P.ry = y; P.body.z = P.rz = z; P.yaw = yaw; P.propRy = pry; P.locked = !!locked;
        P.form = form ? { id: form.split(':')[0], v: +form.split(':')[1] } : null; fitBody(P); P.restore = false;
      }
      else if (newRound && s.sp && s.sp[id]) { resetForRound(P, s.sp[id]); P.role = role; P.alive = !!alive; fitBody(P); P.restore = false; }
      if (prevRole === 'H' && role === 'S' && !isNew) { P.form = null; P.locked = false; fitBody(P); dropVis(P); toast('You are an Inspector now', 'Zap the Shadies you used to hide with. Space or J.', 2.2); }
      if (prevAlive && !alive && role === 'H') { P.locked = false; }
      if (prevRole !== role) { hudDirty = true; touchButtons(role); }
    } else if (!(P.bot && isAuth())) {
      if (isNew || newRound || !P.net) { P.body.x = x; P.body.y = y; P.body.z = z; P.yaw = yaw; P.form = form ? { id: form.split(':')[0], v: +form.split(':')[1] } : null; P.locked = !!locked; P.propRy = pry; fitBody(P); }
      if (role === 'S' && P.form) { P.form = null; P.locked = false; }
      if (prevRole !== role) { dropVis(P); fitBody(P); }
    }
  }
  for (const id of [...G.players.keys()]) if (!ids.has(id) && id !== G.meId) { dropVis(G.players.get(id)); G.players.delete(id); }
  const prevPhase = G.phase;
  G.round = s.rd; G.phase = s.ph; G.phaseEnd = now() + s.rem - 60; if (s.sp) G.sp = s.sp;
  if (s.ph !== 'lobby' && s.ph !== 'final' && $('sOnline') && !$('sOnline').classList.contains('hide')) enterGameView();
  if (newRound && (s.ph === 'hide')) onRoundStartLocal();
  else if (prevPhase === 'hide' && s.ph === 'seek') onReleaseLocal();
  else if (prevPhase !== 'results' && s.ph === 'results') onResultsLocal();
  else if (prevPhase !== 'final' && s.ph === 'final') showFinal();
  else if (s.ph === 'lobby' && prevPhase !== 'lobby') { backToLobby(); }
  if (prevPhase === 'menu' || prevPhase === 'lobby') { if (s.ph === 'seek' || s.ph === 'hide') { enterGameView(); hudDirty = true; const m = me(); if (m && m.role === 'X') toast('Round in progress', 'You are spectating. You join in next round.', 3); } if (s.ph === 'results') { enterGameView(); showResults(); } }
  lastPhaseSeen = s.ph; lastRoundSeen = s.rd;
  hudDirty = true;
}
let netT = 0;
function sendState(force) {
  const m = me(); if (!m || G.mode !== 'online' || m.role === 'X') return;
  if (!force && netT > 0) return; netT = 1 / 15;
  netSend('st', { p: [r2(m.body.x), r2(m.body.y), r2(m.body.z)], y: r2(m.yaw), r: r2(m.propRy), f: m.form ? m.form.id + ':' + m.form.v : '', l: m.locked ? 1 : 0, s: r2(m.speed), g: m.body.ground ? 1 : 0 });
}
let botT = 0;
function sendBots() {
  if (G.mode !== 'online' || !isAuth()) return;
  const b = []; for (const P of G.players.values()) if (P.bot) b.push([P.id, r2(P.body.x), r2(P.body.y), r2(P.body.z), r2(P.yaw), r2(P.propRy), P.form ? P.form.id + ':' + P.form.v : '', P.locked ? 1 : 0, r2(P.speed), P.body.ground ? 1 : 0]);
  if (b.length) netSend('bt', { b });
}
function applyRemote(P, x, y, z, yaw, pry, f, l, s, g) {
  if (owned(P)) return;
  P.body.x = x; P.body.y = y; P.body.z = z; P.yaw = yaw; P.propRy = pry; P.locked = !!l; P.speed = s; P.body.ground = !!g;
  const nf = f ? { id: f.split(':')[0], v: +f.split(':')[1] } : null;
  if ((nf && (!P.form || P.form.id !== nf.id || P.form.v !== nf.v)) || (!nf && P.form)) { P.form = nf; fitBody(P); }
  else { const inf = formInfo(P); if (inf) { const [hx, hz] = halfExt(inf, pry); P.body.hx = hx; P.body.hz = hz; P.body.h = inf.h; } }
  P.net = now();
}
function onNetMsg(m) {
  const P = G.players.get(m.from);
  switch (m.t) {
    case 'st': if (P) applyRemote(P, m.p[0], m.p[1], m.p[2], m.y, m.r, m.f, m.l, m.s, m.g); break;
    case 'bt': if (!isAuth()) for (const a of m.b) { const B = G.players.get(a[0]); if (B) applyRemote(B, a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9]); } break;
    case 'gs': if (m.from === G.net.room.hostId || !isAuth()) applySnapshot(m.s); break;
    case 'fx': if (!isAuth() || m.from !== G.meId) { if (!isAuth()) applyFx(m.ev); } break;
    case 'poof': if (m.id !== G.meId) poof(m.p, COLORS[(m.c || 0) % COLORS.length]); break;
    case 'zap': if (isAuth() && P) { const t = now(); if (t - (P._zapAt || 0) < ZAP_CD * 800) break; P._zapAt = t; P.zapCd = 0; resolveZap(P, m.tg || null, m.e); } break; // host-side rate limit
    case 'taunt': if (isAuth() && P) doTaunt(P, false); break;
    case 'hello': if (isAuth()) { G.dirty = true; broadcastGs(true); } break;
    case 'bye': if (P && isAuth()) { P.present = false; P.goneAt = now(); G.dirty = true; } break;
    case 'lobby': if (!isAuth()) backToLobby(); break;
    case 'lset': if (!isAuth() && G.phase === 'lobby') { G.set = m.set; renderLobby(); } break;
  }
}
function onPresence(list, hostChanged) {
  const net = G.net; if (!net) return;
  const ids = new Set(list.map(p => p.id));
  // humans: add newcomers, mark leavers
  for (const p of list) {
    let P = G.players.get(p.id);
    if (!P && isAuth() && G.phase !== 'lobby' && G.phase !== 'menu' && p.name) {
      // came back from a closed tab or another device: same name as someone who dropped out, so they take their old seat
      const nm = String(p.name).trim().toLowerCase();
      const old = [...G.players.values()].find(q => !q.bot && !q.present && !ids.has(q.id) && q.name.trim().toLowerCase() === nm);
      if (old) {
        G.players.delete(old.id); dropVis(old); old.id = p.id; G.players.set(p.id, old); P = old;
        P.inp = blankInp(); P.net = null;
        feed(`${esc(P.name)} is back.`);
      }
    }
    if (!P) {
      const usedCi = new Set([...G.players.values()].map(q => q.ci)); let ci = 0; while (usedCi.has(ci)) ci++;
      P = newPlayer(p.id, p.name || 'Player', { ci }); G.players.set(p.id, P); P.role = 'X';
      if (p.id === G.meId) P.restore = true;
      if (isAuth() && inRound()) feed(`${esc(p.name)} joined. Spectating until next round.`);
    } else if (!P.present && isAuth()) feed(`${esc(P.name)} is back.`);
    P.present = true; if (p.name) P.name = p.name;
  }
  for (const P of G.players.values()) if (!P.bot && !ids.has(P.id) && P.present) { P.present = false; P.goneAt = now(); if (isAuth()) feed(`${esc(P.name)} left.`); }
  if (G.phase === 'lobby') {
    for (const id of [...G.players.keys()]) { const P = G.players.get(id); if (!P.bot && !P.present) G.players.delete(id); }
  }
  if (hostChanged && net.room.isHost && G.phase !== 'lobby' && G.phase !== 'menu') becomeHost();
  if (isAuth()) { G.dirty = true; if (inRound()) checkEnd(); }
  if (G.phase === 'lobby') renderLobby();
  hudDirty = true;
}
function becomeHost() {
  toast('You are the host now', 'The previous host left. The game goes on.', 2.2);
  for (const P of G.players.values()) {
    if (P.bot) { P.inp = blankInp(); P.rx = P.body.x; P.rz = P.body.z; }
  }
  makeBrains();
  for (const P of G.players.values()) if (P.bot && P.brain && P.role === 'H' && P.form) { P.brain.state = P.locked ? 'hidden' : 'plan'; }
  G.dirty = true; broadcastGs(true);
}
async function joinRoom(code, creating) {
  saveName();
  if (G.net && G.net.room) { try { await G.net.room.leave(); } catch (e) { } }
  resetToLobbyState();
  G.mode = 'online'; G.phase = 'lobby';
  const net = G.net = { code, room: null };
  const meP = newPlayer(G.meId, myName(), { ci: 0 }); G.players.set(G.meId, meP);
  renderOnline('Connecting to room ' + code + '...');
  meP.restore = true;
  const room = new NET.Room(code, { id: G.meId, name: myName(), joinedAt: Date.now() }, { onPlayers: onPresence, onMsg: onNetMsg, onStatus: s => { if (s !== 'online') toast('Connection: ' + s, 'Trying to stay in the room.', 2); } });
  net.room = room;
  try { await room.join(); }
  catch (e) { G.net = null; G.mode = 'menu'; renderOnline(); toast('Could not join', e.message, 3); return; }
  history.replaceState(null, '', location.pathname + '#room=' + code);
  room.send('hello', {});
  renderLobby();
}
async function leaveOnline() {
  const net = G.net; G.net = null;
  if (net && net.room) { try { net.room.send('bye', {}); await net.room.leave(); } catch (e) { } }
  history.replaceState(null, '', location.pathname);
}
addEventListener('pagehide', () => { if (G.net && G.net.room) { try { G.net.room.send('bye', {}); G.net.room.leave(); } catch (e) { } } });

// ====================================================================== camera
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let attractT = 0;
function updateCamera(dt) {
  const w = G.world; if (!w) return;
  if (G.camOv) { camera.position.set(G.camOv[0], G.camOv[1], G.camOv[2]); camera.lookAt(G.camOv[3], G.camOv[4], G.camOv[5]); return; }
  let P = me();
  const playing = P && inRound() && P.role !== 'X' && !(P.role === 'H' && !P.alive);
  if (!playing && (inRound() || G.phase === 'results')) {
    const list = [...G.players.values()].filter(p => p.role !== 'X' && p.present && (p.role === 'S' || p.alive));
    if (!G.spectate || !list.find(p => p.id === G.spectate)) G.spectate = list[0] && list[0].id;
    P = G.players.get(G.spectate);
  }
  if (G.mode === 'menu' || !P || G.phase === 'lobby' || G.phase === 'final') {
    attractT += dt * 0.05;
    const [x0, z0, x1, z1] = w.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.max(x1 - x0, z1 - z0) * 0.55;
    camera.position.set(cx + Math.cos(attractT) * R, 9.5, cz + Math.sin(attractT) * R); camera.lookAt(cx, 0, cz);
    return;
  }
  const st = sizeStats(P), seeker = P.role === 'S';
  const yaw = owned(P) ? P.yaw : P.ryaw, pitch = owned(P) ? P.pitch : -0.15;
  const bx = owned(P) ? P.body.x : P.rx, by = owned(P) ? P.body.y : P.ry, bz = owned(P) ? P.body.z : P.rz;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  // shoulder offset, shortened when a wall is close on that side
  let sh = 0.65;
  if (seeker) { const tt = w.rayWalls(bx, by + 1.6, bz, -rx, 0, -rz, 1.0, true); sh = clamp(tt - 0.3, 0, 0.65); P.shoulder = lerp(P.shoulder ?? sh, sh, sh < (P.shoulder ?? sh) ? 1 : 1 - Math.exp(-dt * 4)); sh = P.shoulder; }
  const focus = seeker ? [bx - rx * sh, by + 1.9, bz - rz * sh] : [bx, by + Math.max(0.25, st.h * 0.7) + 0.15, bz];
  let dist = seeker ? (G.camFar ? 4.4 : 3.1) : (1.5 + st.md * 1.3) * (G.camFar ? 1.6 : 1);
  const cp = Math.cos(pitch - 0.25), sp = Math.sin(pitch - 0.25);
  let dx = -fx * cp, dy = -sp, dz = -fz * cp; // from focus toward camera
  // stay under the wall tops (no ceilings): otherwise the camera peeks over walls into the next room
  const capY = 2.42;
  if (focus[1] + dy * dist > capY) { const ny = Math.max(-0.2, (capY - focus[1]) / dist), k2 = Math.sqrt(Math.max(0.05, 1 - ny * ny) / Math.max(1e-4, dx * dx + dz * dz)); dx *= k2; dz *= k2; dy = ny; }
  const t = w.rayWalls(focus[0], focus[1], focus[2], dx, dy, dz, dist + 0.3, true);
  dist = Math.max(0.3, Math.min(dist, t - 0.22));
  camPos.set(focus[0] + dx * dist, Math.max(0.15, focus[1] + dy * dist), focus[2] + dz * dist);
  const la = seeker ? 3 : 1.2 + st.md * 0.5;
  camLook.set(focus[0] + fx * la * Math.cos(pitch), focus[1] + Math.sin(pitch) * la, focus[2] + fz * la * Math.cos(pitch));
  const k = 1 - Math.exp(-dt * 18);
  // pull in instantly when something blocks the view, ease back out
  const curD = camera.position.distanceTo(_tv.set(focus[0], focus[1], focus[2]));
  if (camera.position.distanceTo(camPos) > 6 || dist < curD - 0.05) camera.position.copy(camPos); else camera.position.lerp(camPos, k);
  camera.lookAt(camLook);
  SND.listener.x = bx; SND.listener.y = by + 1; SND.listener.z = bz; SND.listener.yaw = yaw;
}

// ====================================================================== HUD
let hudDirty = true, toastT = 0, rosterKey = '';
function toast(a, b, t = 1.6) { $('toast').innerHTML = `<div class="t1 serif">${esc(a)}</div>${b ? `<div class="t2">${esc(b)}</div>` : ''}`; toastT = t; $('toast').style.opacity = 1; }
function feed(html, cls = '') {
  const el = document.createElement('div'); el.className = 'fd ' + cls; el.innerHTML = html.replace(/(^|\s)([A-Z][\w']+)(?= )/, '$1$2'); $('feed').prepend(el);
  while ($('feed').children.length > 5) $('feed').lastChild.remove();
  setTimeout(() => el.remove(), 7000);
}
function updateHud(dt) {
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
  const show = G.mode !== 'menu' && (inRound() || G.phase === 'results');
  $('hud').classList.toggle('hide', !show);
  const m = me();
  $('blind').classList.toggle('hide', !(G.phase === 'hide' && m && m.role === 'S'));
  $('touch').classList.toggle('hide', !(touch.on && show));
  if (!show) return;
  const rem = (G.phaseEnd - clockNow()) / 1000;
  // phase pill
  $('phLbl').textContent = G.phase === 'hide' ? 'Hide' : G.phase === 'seek' ? 'Seek' : 'Results';
  $('phLbl').className = 'lbl ' + (G.phase === 'hide' ? 'phH' : G.phase === 'seek' ? 'phS' : '');
  $('phTime').textContent = fmt(rem); $('phase').classList.toggle('hot', G.phase === 'seek' && rem < 30);
  $('phRound').textContent = `Round ${G.round}/${G.rounds} · ${(MAP_BY_ID[G.mapId] || {}).name || ''}`;
  if (G.phase === 'hide' && m && m.role === 'S') { const n = Math.ceil(rem); $('blindNum').textContent = n; if (n !== G._lastTick && n <= 5 && n > 0) { G._lastTick = n; play.tick(n === 1); } }
  else if (G.phase === 'seek' && rem < 10) { const n = Math.ceil(rem); if (n !== G._lastTick && n > 0) { G._lastTick = n; play.tick(false); } }
  // roster
  const list = [...G.players.values()].filter(p => p.present || p.role !== 'X').sort((a, b) => (a.role === 'X') - (b.role === 'X') || (a.role > b.role ? 1 : -1) || b.score - a.score);
  const key = list.map(p => [p.id, p.role, p.alive, Math.floor(p.score), p.present].join()).join('|') + G.phase;
  if (key !== rosterKey) {
    rosterKey = key; G._rr = null;
    const hidersLeft = list.filter(p => p.role === 'H' && p.alive && p.present).length;
    $('roster').innerHTML = `<div class="rc" style="min-width:0;background:var(--ink);color:var(--paper)">Shadies left: ${hidersLeft}</div>` + list.map(p => `<div class="rc ${p.id === G.meId ? 'me' : ''} ${p.role === 'H' && !p.alive ? 'out' : ''}" style="${p.present ? '' : 'opacity:.4'}"><i style="background:${COLORS[p.ci % COLORS.length]}"></i><span class="n">${esc(p.name)}${p.bot ? ' <small>bot</small>' : ''}</span><span class="r ${p.role}">${p.role === 'H' ? 'SHADY' : p.role === 'S' ? 'INSP' : 'WATCH'}</span><span class="s">${Math.floor(p.score)}</span></div>`).join('');
  }
  // role card + prompt
  let card = '', prompt = '';
  if (m && m.role === 'H' && m.alive && inRound()) {
    const s = sizeStats(m), inf = formInfo(m), hp = s.hp - m.dmg;
    // how well do I blend in? the same cues the bot Inspectors look for
    let bl = 2, bt = 'Goo! Press E on a prop';
    if (inf) {
      const tw = twinInfo(m);
      if (m.speed > 0.4) { bl = 2; bt = 'Moving. Eyes on you'; }
      else if (tw.float) { bl = 2; bt = 'Floating in mid-air'; }
      else if (!m.locked) { bl = 1; bt = 'Wobbling. Lock in (L)'; }
      else if (!tw.has) { bl = 1; bt = 'No twin nearby. Odd one out'; }
      else if (tw.rot > 0.35) { bl = 1; bt = 'Angle looks off. G to match'; }
      else { bl = 0; bt = 'Blends right in'; }
    }
    card = `<div class="who">${inf ? esc(inf.name) : 'Goo blob'}<small>${inf ? s.label + ' · ' + ({ tiny: 'zippy, ', small: 'quick, ', medium: '', large: 'slow, ' }[inf.size]) + s.hp + (s.hp > 1 ? ' zaps' : ' zap') + ' to break' : 'Not disguised. Very suspicious.'}</small></div><div class="pips" title="Disguise strength">${Array.from({ length: s.hp }, (_, i) => `<i class="${i < hp ? '' : 'off'}"></i>`).join('')}</div><span class="badge ${m.locked ? 'lock' : 'free'}">${m.locked ? 'LOCKED' : 'FREE'}</span><span class="badge blend b${bl}">${bt}</span><span class="badge free">Taunt ${m.tauntCd > 0 ? Math.ceil(m.tauntCd) + 's' : 'ready'}</span>`;
    if (!m.locked) { const a = aim(m, 'copy'); if (a) { const i = +a.ref.slice(2), A = G.world.props[i]; outline.show(A.id, A.v, A.x, A.y, A.z, A.ry, 'copy'); const ai = G.world.infos[i]; prompt = `<kbd>E</kbd> Become ${esc(ai.name)} <span style="opacity:.7">(${SIZES[ai.size].label.toLowerCase()})</span>`; } else outline.hide(); }
    else { outline.hide(); prompt = '<kbd>Z</kbd><kbd>X</kbd> rotate · <kbd>G</kbd> match twin · <kbd>L</kbd> unlock'; }
    if (!m.form && !prompt) prompt = 'Face a prop and press <kbd>E</kbd> to become it';
  } else if (m && m.role === 'S' && G.phase === 'seek') {
    const low = m.battery < 30;
    card = `<div class="who">Inspector<small>${m.heat > 0 ? 'Overheated. Cooling down...' : 'Truth Zapper battery'}</small></div><div class="bat ${low || m.heat > 0 ? 'low' : ''}"><b style="width:${m.heat > 0 ? 0 : m.battery}%"></b></div>`;
    const a = aim(m, 'zap');
    if (a) {
      const c = a.ref[0] === 'p' ? G.players.get(a.ref.slice(2)) : null;
      if (c && c.form) { const pr = c.rpry ?? c.propRy, inf = formInfo(c), [ox, oz] = rot2(inf.cx, inf.cz, pr); outline.show(c.form.id, c.form.v, c.rx - ox, c.ry, c.rz - oz, pr, 'zap'); }
      else if (c) outline.hide();
      else { const A = G.world.props[+a.ref.slice(2)]; outline.show(A.id, A.v, A.x, A.y, A.z, A.ry, 'zap'); }
      prompt = `<kbd>Space</kbd> Zap the ${esc(refName(a.ref))}`;
    } else { outline.hide(); prompt = m.heat > 0 ? 'Zapper cooling down' : 'Walk up to something suspicious'; }
  } else if (m && m.role === 'S' && G.phase === 'hide') { outline.hide(); card = '<div class="who">Inspector<small>Waiting for release...</small></div>'; }
  else if (m && (m.role === 'X' || !m.alive)) { outline.hide(); const s = G.players.get(G.spectate); card = `<div class="who">Spectating${s ? ' ' + esc(s.name) : ''}<small>${m.role === 'X' ? 'You join next round' : 'Becoming an Inspector...'} · A/D switch</small></div>`; }
  else outline.hide();
  if (card !== G._card) { $('card').innerHTML = card; G._card = card; $('card').classList.toggle('hide', !card); }
  if (prompt !== G._prompt) { $('prompt').innerHTML = prompt; G._prompt = prompt; $('prompt').classList.toggle('hide', !prompt); }
  // hints
  const hk = (m ? m.role : 'X') + OPT.hints + G.phase;
  if (hk !== G._hk || hudDirty) {
    G._hk = hk; hudDirty = false;
    const r = m ? m.role : 'X';
    const h = r === 'H' ? '<kbd>W</kbd><kbd>S</kbd> move · <kbd>A</kbd><kbd>D</kbd> turn · <kbd>Space</kbd> jump<br><kbd>E</kbd> become prop · <kbd>L</kbd>/<kbd>Shift</kbd> lock<br><kbd>Z</kbd><kbd>X</kbd> rotate · <kbd>G</kbd> match twin · <kbd>T</kbd> taunt<br><kbd>R</kbd><kbd>F</kbd> look · <kbd>C</kbd> camera · <kbd>Tab</kbd> scores'
      : r === 'S' ? '<kbd>W</kbd><kbd>S</kbd> move · <kbd>A</kbd><kbd>D</kbd> or <kbd>Q</kbd><kbd>E</kbd> turn<br><kbd>Space</kbd>/<kbd>J</kbd> zap · <kbd>Shift</kbd> sprint<br><kbd>R</kbd><kbd>F</kbd> look up/down · <kbd>C</kbd> camera<br>Wrong guesses drain your battery' : '<kbd>A</kbd><kbd>D</kbd> switch player · <kbd>Tab</kbd> scores';
    $('hints').innerHTML = OPT.hints && !touch.on ? h + '<br><span style="opacity:.6"><kbd>H</kbd> hide help</span>' : (touch.on ? '' : '<kbd>H</kbd> help');
  }
  $('xh').classList.toggle('hide', !(m && m.role === 'S' && G.phase === 'seek'));
  // an Inspector is close: heartbeat + red edges (hiders only)
  let near = 99;
  if (m && m.role === 'H' && m.alive && G.phase === 'seek') for (const o of G.players.values()) if (o.role === 'S' && o.present) near = Math.min(near, Math.hypot(o.rx - m.body.x, o.rz - m.body.z));
  const dk = clamp((5.5 - near) / 4, 0, 1);
  if (Math.abs(dk - (G._dk || 0)) > 0.02) { G._dk = dk; $('danger').style.opacity = dk.toFixed(2); }
  if (dk > 0) { G._beat = (G._beat || 0) - dt; if (G._beat <= 0) { G._beat = 1.15 - dk * 0.6; play.heart(0.5 + dk * 0.5); } } else G._beat = 0;
  updateTags();
}
const tagEls = new Map();
function updateTags() {
  const m = me(); const seen = new Set(); const rr = G._rr || (G._rr = $('roster').getBoundingClientRect());
  for (const P of G.players.values()) {
    if (P.id === G.meId || !P.vis) continue;
    const spect = !m || m.role === 'X' || (m.role === 'H' && !m.alive) || G.phase === 'results';
    const team = m && P.role === m.role && m.role !== 'X';
    if (!(spect || team || P.role === 'S')) continue;
    _tv.set(P.rx, P.ry + P.body.h + 0.35, P.rz).project(camera);
    if (_tv.z > 1 || Math.abs(_tv.x) > 1.1 || Math.abs(_tv.y) > 1.1) continue;
    const d = camera.position.distanceTo(new THREE.Vector3(P.rx, P.ry, P.rz)); if (d > 16) continue;
    let el = tagEls.get(P.id); if (!el) { el = document.createElement('div'); el.className = 'tag'; $('tags').appendChild(el); tagEls.set(P.id, el); }
    const txt = P.name + (P.role === 'H' && P.alive && team ? (P.locked ? ' (locked)' : '') : '');
    if (el._t !== txt) { el.textContent = txt; el._t = txt; }
    el.classList.toggle('team', !!team);
    const sx = (_tv.x + 1) / 2 * innerWidth, sy = (1 - _tv.y) / 2 * innerHeight;
    if ((sx < rr.right + 50 && sy < rr.bottom + 14) || sy < 62) continue; // keep clear of the roster and the timer
    el.style.left = sx + 'px'; el.style.top = sy + 'px'; el.style.display = '';
    seen.add(P.id);
  }
  for (const [id, el] of tagEls) if (!seen.has(id)) el.style.display = 'none';
}

// ====================================================================== overlays: results, final, scoreboard, pause
function closeOverlay() { $('overlay').classList.add('hide'); $('overlay').innerHTML = ''; G.overlayKind = null; }
function scoreTable(round, noRole) {
  const list = [...G.players.values()].filter(p => p.present || p.score > 0).sort((a, b) => b.score - a.score);
  return `<table class="score"><tr><th>Player</th>${noRole ? '' : '<th>Role</th>'}${round ? '<th style="text-align:right">Round</th>' : ''}<th style="text-align:right">Total</th></tr>${list.map(p => `<tr class="${p.id === G.meId ? 'me' : ''}"><td><span class="dot" style="background:${COLORS[p.ci % COLORS.length]}"></span>${esc(p.name)}${p.bot ? ' <small style="opacity:.6">bot</small>' : ''}${p.present ? '' : ' <small style="opacity:.6">(left)</small>'}</td>${noRole ? '' : `<td>${p.role === 'H' ? (p.alive ? (inRound() ? 'Shady, still out there' : 'Shady, survived') : 'Shady, zapped') : p.role === 'S' ? 'Inspector' : 'Watching'}</td>`}${round ? `<td class="num">+${Math.floor(p.rs)}</td>` : ''}<td class="num"><b>${Math.floor(p.score)}</b></td></tr>`).join('')}</table>`;
}
function showResults() {
  G.overlayKind = 'results';
  const o = $('overlay'); o.classList.remove('hide');
  const last = G.round >= G.rounds;
  o.innerHTML = `<div class="panel wide"><div class="winbanner serif">${G.win === 'H' ? 'Shadies win!' : 'Inspectors win!'}</div><div class="note">Round ${G.round} of ${G.rounds}. ${last ? 'Final standings next.' : 'Roles rotate next round.'}</div><ul class="lines">${(G.lines || []).map(l => `<li>${esc(l)}</li>`).join('')}</ul><h3>Scores</h3>${scoreTable(true)}<p class="note" id="resNext">Next round soon...</p></div>`;
  G._resTimer && clearInterval(G._resTimer);
  G._resTimer = setInterval(() => { const el = $('resNext'); if (!el || G.phase !== 'results') { clearInterval(G._resTimer); return; } el.textContent = (last ? 'Final standings in ' : 'Next round in ') + Math.max(0, Math.ceil((G.phaseEnd - now()) / 1000)) + 's'; }, 250);
}
function showFinal() {
  G.overlayKind = 'final';
  const o = $('overlay'); o.classList.remove('hide');
  const list = [...G.players.values()].sort((a, b) => b.score - a.score); const w = list[0];
  const host = isAuth();
  o.innerHTML = `<div class="panel wide"><div class="winbanner serif">${w ? esc(w.name) + ' wins the match!' : 'Match over'}</div><div class="note">${G.rounds} rounds played. The furniture thanks you for your service.</div><h3>Final scores</h3>${scoreTable(false, true)}<div class="row" style="margin-top:16px">${host ? `<button class="btn primary center" id="fAgain" style="flex:1">Play again</button>` : '<div class="note" style="flex:1">Waiting for the host to start another match...</div>'}<button class="btn center" id="fMenu" data-back style="flex:1">${G.mode === 'online' ? (host ? 'Back to lobby' : 'Leave room') : 'Main menu'}</button></div></div>`;
  if (host) $('fAgain').onclick = () => { closeOverlay(); startMatch(); };
  $('fMenu').onclick = () => { closeOverlay(); if (G.mode === 'online') { if (host) { G.phase = 'lobby'; netSend('lobby', {}); backToLobby(); } else quitToMenu(); } else quitToMenu(); };
  setTimeout(() => { const b = $('fAgain') || $('fMenu'); b && b.focus(); }, 50);
}
function showBoard(on) {
  if (!(inRound()) || G.overlayKind === 'pause') return;
  if (on) { G.overlayKind = 'board'; $('overlay').classList.remove('hide'); $('overlay').innerHTML = `<div class="panel wide"><h2 class="serif">Scores</h2>${scoreTable(true)}</div>`; }
  else if (G.overlayKind === 'board') closeOverlay();
}
function openPause() {
  if (G.mode === 'menu' || G.phase === 'lobby') return;
  G.overlayKind = 'pause'; if (G.mode === 'solo' && !G.paused) { G.paused = true; G.pauseAt = now(); }
  const o = $('overlay'); o.classList.remove('hide');
  o.innerHTML = `<div class="panel"><h2 class="serif">${G.mode === 'solo' ? 'Paused' : 'Menu'}</h2>${G.mode === 'online' ? `<p class="note">Room <b>${G.net.code}</b>. The game keeps running while this is open.</p>` : ''}<div class="menu"><button class="btn primary" id="pRes" data-back>Resume</button><button class="btn" id="pSet">Settings</button><button class="btn" id="pHow">How to play</button><button class="btn" id="pQuit">${G.mode === 'online' ? 'Leave room' : 'Quit to menu'}</button></div></div>`;
  $('pRes').onclick = closePause; $('pSet').onclick = () => { closePause(); openSettings(true); }; $('pHow').onclick = () => { closePause(); openHow(true); };
  $('pQuit').onclick = () => { closePause(); quitToMenu(); };
  setTimeout(() => $('pRes').focus(), 30);
}
function closePause() { if (G.paused) { G.phaseEnd += now() - G.pauseAt; G.paused = false; } closeOverlay(); keys.clear(); }

// ====================================================================== screens
function showScreen(id, focusId) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hide', s.id !== id); if (id) setTimeout(() => { const f = (focusId && $(focusId)) || $(id).querySelector('button, input, a[href]'); f && f.focus(); }, 30); }
function myName() {
  const n = (OPT.name || '').trim().slice(0, 16); if (n) return n;
  // a stable default name, so someone who closes the tab and opens the link again gets their seat back
  let d = localStorage.getItem('ls_dname'); if (!d) { d = 'Player' + G.meId.slice(-3).toUpperCase(); localStorage.setItem('ls_dname', d); }
  return d;
}
function saveName() { const el = $('oName'); if (el) { OPT.name = el.value.trim().slice(0, 16); localStorage.setItem('ls_name', OPT.name); } }
function seg(name, opts, cur, attr = 'data-v') { return `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button ${attr}="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
function bindSegs(root, fn) { root.querySelectorAll('.seg').forEach(s => s.querySelectorAll('button').forEach(b => b.onclick = () => { play.click(); fn(s.dataset.seg, b.dataset.v); })); }
function setupFields(set, host = true, solo = true) {
  return `<h3>Map</h3><div class="maps">${[['mix', 'Mixtape', 'A different map every round.']].concat(MAPS.map(m => [m.id, m.name, m.blurb])).map(([id, n, d]) => `<button class="mapc ${set.map === id ? 'on' : ''}" data-map="${id}" ${host ? '' : 'disabled'}><canvas data-thumb="${id}" width="240" height="150"></canvas><div class="nm">${n}</div><div class="ds">${d}</div></button>`).join('')}</div>
  <div class="cols"><div>
    ${solo ? `<div class="setrow"><div><b>Your role</b><small>Take turns, or pick a side</small></div>${seg('role', [['turns', 'Take turns'], ['hide', 'Hide'], ['seek', 'Seek']], set.role)}</div>` : ''}
    <div class="setrow"><div><b>Bots</b><small>${solo ? 'Opponents and teammates' : 'Fill the room with bots'}</small></div>${seg('bots', (solo ? [1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4, 5, 6]).map(n => [n, n]), set.bots)}</div>
    <div class="setrow"><div><b>Bot skill</b></div>${seg('skill', SKILLS.map((s, i) => [i, s]), set.skill)}</div>
  </div><div>
    <div class="setrow"><div><b>Hide time</b></div>${seg('hideT', [[20, '20s'], [30, '30s'], [45, '45s']], set.hideT)}</div>
    <div class="setrow"><div><b>Seek time</b></div>${seg('seekT', [[120, '2m'], [180, '3m'], [240, '4m'], [300, '5m']], set.seekT)}</div>
    <div class="setrow"><div><b>Rounds</b></div>${seg('rounds', [[2, 2], [4, 4], [6, 6], [8, 8]], set.rounds)}</div>
  </div></div>`;
}
function bindFields(root, set, onChange) {
  bindSegs(root, (k, v) => { set[k] = k === 'role' ? v : +v; onChange(); });
  root.querySelectorAll('[data-map]').forEach(b => b.onclick = () => { play.click(); set.map = b.dataset.map; onChange(); });
  drawThumbs(root);
}
function renderSolo() {
  const p = $('soloPanel');
  p.innerHTML = `<button class="back" data-back id="sBack">&larr; Back</button><h2 class="serif">Play with bots</h2>${setupFields(SET, true, true)}<div class="row stick-bottom"><button class="btn primary center" id="sGo" style="flex:1">Start game</button></div>`;
  bindFields(p, SET, () => { saveSet(); refocus(p, renderSolo); });
  $('sBack').onclick = () => showScreen('sMain');
  $('sGo').onclick = () => startSolo();
}
function renderOnline(status) {
  const p = $('onlinePanel');
  if (G.mode === 'online' && G.net && G.net.room && !status) { renderLobby(); return; }
  p.innerHTML = `<button class="back" data-back id="oBack">&larr; Back</button><h2 class="serif">Play online</h2>
  <p class="note">Make a room and send the link to your friends. Everyone plays on their own device. 2 to 8 players, bots can fill the gaps.</p>
  ${status ? `<p><b>${esc(status)}</b></p>` : `<h3>Your name</h3><input type="text" id="oName" maxlength="16" value="${esc(OPT.name)}" placeholder="Your name">
  <div class="cols" style="margin-top:12px"><div><h3>New room</h3><button class="btn primary center" id="oCreate">Create a room</button></div>
  <div><h3>Join with a code</h3><div class="row"><input type="text" id="joinCode" maxlength="8" placeholder="PD12345" style="flex:1;text-transform:uppercase;letter-spacing:3px"><button class="btn teal center" id="oJoin" style="width:auto">Join</button></div></div></div>`}`;
  $('oBack').onclick = () => { if (G.mode === 'online') quitToMenu(); else showScreen('sMain'); };
  if (!status) {
    $('oCreate').onclick = () => { play.click(); joinRoom(NET.newRoomCode(), true); };
    $('oJoin').onclick = () => { play.click(); const c = NET.cleanCode($('joinCode').value); if (!c) { toast('Codes look like PD + 5 letters', '', 2); return; } joinRoom(c, false); };
  }
}
function renderLobby() {
  if (G.mode !== 'online' || !G.net || !G.net.room) return;
  if (G.phase !== 'lobby') return;
  const p = $('onlinePanel'), room = G.net.room, host = room.isHost;
  const link = location.origin + location.pathname + '#room=' + G.net.code;
  const list = room.players;
  p.innerHTML = `<button class="back" data-back id="lBack">&larr; Leave room</button><h2 class="serif">Room lobby</h2>
  <div class="cols"><div><h3>Room code</h3><div class="code">${G.net.code}</div><div class="row" style="margin-top:8px"><button class="btn center" id="lCopy" style="flex:1">Copy invite link</button></div><p class="note">Friends can open the link or type the code. Late arrivals watch until the next round.</p></div>
  <div><h3>Players (${list.length}/${NET.MAX_PLAYERS})</h3>${list.map((pl, i) => `<div class="pl"><i style="background:${COLORS[(G.players.get(pl.id) || { ci: i }).ci % COLORS.length]}"></i><span class="n">${esc(pl.name)}${pl.id === G.meId ? ' (you)' : ''}</span><small>${i === 0 ? 'host' : ''}</small></div>`).join('')}</div></div>
  ${setupFields(G.set, host, false)}
  <div class="row stick-bottom">${host ? `<button class="btn primary center" id="lStart" style="flex:1">Start match</button>` : `<div class="note" style="flex:1">Waiting for the host to start. The host picks the map and rules.</div>`}</div>`;
  $('lBack').onclick = () => quitToMenu();
  $('lCopy').onclick = () => { const done = () => toast('Invite link copied', link, 2); if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, () => toast('Copy this link', link, 4)); else toast('Copy this link', link, 4); };
  if (host) {
    bindFields(p, G.set, () => { Object.assign(SET, { map: G.set.map, bots: G.set.bots, skill: G.set.skill, hideT: G.set.hideT, seekT: G.set.seekT, rounds: G.set.rounds }); saveSet(); netSend('lset', { set: G.set }); refocus(p, renderLobby); });
    $('lStart').onclick = () => { play.click(); hostStartOnline(); };
  } else drawThumbs(p);
}
function hostStartOnline() {
  if (!isAuth()) return;
  for (const P of G.players.values()) { if (!P.bot) P.present = G.net.room.players.some(p => p.id === P.id); }
  for (const id of [...G.players.keys()]) { const P = G.players.get(id); if (!P.bot && !P.present) G.players.delete(id); }
  // colours in join order
  G.net.room.players.forEach((pl, i) => { const P = G.players.get(pl.id); if (P) P.ci = i; });
  enterGameView(); startMatch();
}
function backToLobby() {
  closeOverlay(); G.phase = 'lobby';
  for (const P of [...G.players.values()]) { dropVis(P); if (P.bot) G.players.delete(P.id); else { P.role = 'X'; P.score = 0; } }
  $('hud').classList.add('hide'); showScreen('sOnline'); renderLobby();
}
function resetToLobbyState() {
  for (const P of G.players.values()) dropVis(P);
  G.players.clear(); G.round = 0; G.phase = 'menu'; G.paused = false; G.win = null; closeOverlay();
}
function enterGameView() { showScreen(null); closeOverlay(); hudDirty = true; startMusic(); if (document.activeElement) document.activeElement.blur(); }
function startSolo() {
  unlock(); resetToLobbyState();
  G.mode = 'solo'; G.set = Object.assign({}, SET);
  const P = newPlayer(G.meId, myName(), { ci: 0 }); G.players.set(P.id, P);
  enterGameView(); startMatch();
}
async function quitToMenu() {
  closeOverlay();
  if (G.mode === 'online') await leaveOnline();
  resetToLobbyState(); G.mode = 'menu'; G.phase = 'menu';
  $('hud').classList.add('hide'); outline.hide(); stopMusic();
  showScreen('sMain');
}
// floor-plan thumbnails drawn from map data (cheap, no WebGL)
const thumbCache = new Map();
function drawThumbs(root) {
  const cvs = [...root.querySelectorAll('canvas[data-thumb]')];
  let i = 0; const step = () => { if (i >= cvs.length) return; drawThumb(cvs[i++]); requestAnimationFrame(step); }; step();
}
function drawThumb(cv) {
  const id = cv.dataset.thumb, g = cv.getContext('2d');
  if (id === 'mix') { g.fillStyle = '#efe5d2'; g.fillRect(0, 0, cv.width, cv.height); const ids = MAPS.map(m => m.id); ids.forEach((m, k) => { const src = thumbCache.get(m); if (src) g.drawImage(src, (k % 3) * 80, Math.floor(k / 3) * 75, 80, 75); }); g.fillStyle = 'rgba(42,37,34,.55)'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#f6efe1'; g.font = 'bold 26px Georgia, serif'; g.textAlign = 'center'; g.fillText('All maps', 120, 84); if (thumbCache.size < MAPS.length) setTimeout(() => drawThumb(cv), 300); return; }
  let src = thumbCache.get(id);
  if (!src) {
    const map = MAP_BY_ID[id]; const M = new MapBuilder(map.seed || 7); map.build(M);
    src = document.createElement('canvas'); src.width = 240; src.height = 150; const c = src.getContext('2d');
    const [x0, z0, x1, z1] = M.bounds, s = Math.min(220 / (x1 - x0), 130 / (z1 - z0)), ox = (240 - (x1 - x0) * s) / 2, oz = (150 - (z1 - z0) * s) / 2;
    const X = x => ox + (x - x0) * s, Z = z => oz + (z - z0) * s, hex = n => '#' + n.toString(16).padStart(6, '0');
    c.fillStyle = hex(M.ground); c.fillRect(0, 0, 240, 150);
    for (const f of M.floors) { c.fillStyle = hex(f.c1); c.fillRect(X(f.x0), Z(f.z0), (f.x1 - f.x0) * s, (f.z1 - f.z0) * s); }
    for (const p of M.props) { const inf = propInfo(p.id, p.v); if (inf.flat || p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1) continue; c.save(); c.translate(X(p.x), Z(p.z)); c.rotate(-p.ry); c.fillStyle = inf.hide ? 'rgba(42,37,34,.55)' : 'rgba(42,37,34,.3)'; c.fillRect(-inf.w * s / 2, -inf.d * s / 2, Math.max(1, inf.w * s), Math.max(1, inf.d * s)); c.restore(); }
    c.strokeStyle = '#2a2522'; c.lineWidth = Math.max(2, s * 0.16); c.lineCap = 'square';
    for (const w of M.walls) { c.beginPath(); c.moveTo(X(w.x0), Z(w.z0)); c.lineTo(X(w.x1), Z(w.z1)); c.stroke(); }
    thumbCache.set(id, src);
  }
  g.drawImage(src, 0, 0, cv.width, cv.height);
}
function openHow(fromPause) {
  showScreen('sHow');
  $('howPanel').innerHTML = `<button class="back" data-back id="hBack">&larr; Back</button><h2 class="serif">How to play</h2>
  <p>Every round, some players are <b>Shadies</b> (hiders) and the rest are <b>Inspectors</b> (seekers). Shadies get ${G.set.hideT || 30} seconds to disguise themselves as ordinary objects while the Inspectors stare at a wall. Then the Inspectors have a few minutes to zap the fakes.</p>
  <div class="howgrid"><div class="card"><h4>Shady (hider)</h4><ul>
    <li>Face a prop and press <kbd>E</kbd> to become it. You get its exact shape and size.</li>
    <li>Tiny things are fast and jump high but break in one zap. Big things are slow but take 2 or 3 zaps.</li>
    <li>Press <kbd>L</kbd> or <kbd>Shift</kbd> to lock in place. Unlocked props wobble a little. Inspectors notice.</li>
    <li><kbd>Z</kbd> <kbd>X</kbd> rotate slowly, <kbd>G</kbd> copies the rotation of the closest identical twin.</li>
    <li>Hide next to identical twins: three mugs in a row is a lot less suspicious than one mug on the stairs. The badge at the bottom tells you how well you blend in.</li>
    <li><kbd>T</kbd> taunts: +20 points, but everyone hears where it came from. Stay quiet too long late in a round and you will be forced to taunt anyway.</li>
    <li>A heartbeat and red edges mean an Inspector is close. Hold still.</li>
    <li>If you get cracked, run! Tagged Shadies join the Inspectors.</li></ul></div>
  <div class="card"><h4>Inspector (seeker)</h4><ul>
    <li>Walk up to anything suspicious. The object your zapper will hit gets a yellow outline.</li>
    <li><kbd>Space</kbd> or <kbd>J</kbd> zaps it. Real prop: you lose battery. Disguised Shady: hit!</li>
    <li>Run out of battery and your zapper overheats for a few seconds.</li>
    <li><kbd>R</kbd> <kbd>F</kbd> look up and down to check shelves and counters. <kbd>Shift</kbd> sprints.</li>
    <li>Look for things that moved, wobble, sit at a weird angle, or are the only one of their kind.</li><li>Follow the taunts: music notes pop out of whoever made the noise.</li></ul></div></div>
  <h3>Points</h3><p class="note">Zap hit +15, tag +75, Inspectors win +40 each. Shadies: +0.5 per second alive, taunt +20, survive the round +100, last Shady standing +50.</p>
  <h3>Everything else</h3><div class="keys"><kbd>W</kbd><span>Move forward (also arrow keys). <kbd>A</kbd> <kbd>D</kbd> turn the camera with you.</span><kbd>C</kbd><span>Camera distance</span><kbd>Tab</kbd><span>Hold for scores</span><kbd>Esc</kbd><span>Menu (pauses solo games)</span><kbd>H</kbd><span>Show or hide the key hints</span></div>
  <p class="note">No mouse needed anywhere. Menus work with <kbd>Tab</kbd>, arrow keys and <kbd>Enter</kbd>, or touchpad taps. Phones get touch buttons.</p>`;
  $('hBack').onclick = () => { if (fromPause) { showScreen(null); openPause(); } else showScreen('sMain'); };
}
function openSettings(fromPause) {
  showScreen('sSettings');
  const p = $('setPanel');
  const render = () => {
    p.innerHTML = `<button class="back" data-back id="stBack">&larr; Back</button><h2 class="serif">Settings</h2>
    <div class="setrow"><div><b>Graphics quality</b><small>Auto adapts to keep 60 fps</small></div>${seg('gfx', [['auto', 'Auto'], ['low', 'Low'], ['high', 'High']], OPT.gfx)}</div>
    <div class="setrow"><div><b>FPS counter</b></div>${seg('fps', [['1', 'On'], ['0', 'Off']], OPT.fps ? '1' : '0')}</div>
    <div class="setrow"><div><b>Volume</b><small>Arrow keys adjust when focused</small></div><input type="range" id="stVol" min="0" max="1" step="0.05" value="${SND.vol}"></div>
    <div class="setrow"><div><b>Music</b><small>Mellow lounge loop</small></div>${seg('music', [['1', 'On'], ['0', 'Off']], SND.music ? '1' : '0')}</div>
    <div class="setrow"><div><b>Turn speed</b></div>${seg('turn', [['0.7', 'Slow'], ['1', 'Normal'], ['1.4', 'Fast']], String(OPT.turn))}</div>
    <div class="setrow"><div><b>Key hints</b></div>${seg('hints', [['1', 'On'], ['0', 'Off']], OPT.hints ? '1' : '0')}</div>`;
    bindSegs(p, (k, v) => {
      if (k === 'gfx') { OPT.gfx = v; localStorage.setItem('ls_gfx', v); applyQuality(); }
      if (k === 'fps') { OPT.fps = v === '1'; localStorage.setItem('ls_fps', v); $('fps').classList.toggle('hide', !OPT.fps); }
      if (k === 'music') { setMusic(v === '1'); if (v === '1' && G.mode !== 'menu') startMusic(); }
      if (k === 'turn') { OPT.turn = +v; localStorage.setItem('ls_turn', v); }
      if (k === 'hints') { OPT.hints = v === '1'; localStorage.setItem('ls_hints', v); hudDirty = true; }
      refocus(p, render);
    });
    $('stVol').oninput = e => { setVolume(+e.target.value); play.click(); };
    $('stBack').onclick = () => { if (fromPause) { showScreen(null); openPause(); } else showScreen('sMain'); };
  };
  render();
}
$('mSolo').onclick = () => { play.click(); renderSolo(); showScreen('sSolo', 'sGo'); };
$('mOnline').onclick = () => { play.click(); renderOnline(); showScreen('sOnline'); };
$('mHow').onclick = () => { play.click(); openHow(false); };
$('mSettings').onclick = () => { play.click(); openSettings(false); };
$('bPause').onclick = () => openPause();
document.addEventListener('pointerdown', () => unlock(), { passive: true });

// ====================================================================== main loop
let last = now(), acc = 0, brainAcc = 0, elapsed = 0;
function fixedStep() {
  if (G.paused) return;
  if (isAuth() && (inRound() || G.phase === 'results')) authTick(STEP);
  if (!G.world || !inRound()) return;
  const m = me();
  if (m && !m.bot) { readInput(m); pressed.clear(); touch.edge.clear(); }
  if (isAuth()) { brainAcc += STEP; if (brainAcc >= 0.1) { brainAcc -= 0.1; for (const P of G.players.values()) if (P.bot && P.brain && P.present) P.brain.update(0.1); } }
  for (const P of G.players.values()) if (owned(P) && P.present !== false) stepPlayer(P, STEP);
  touch.edge.clear();
}
function frame(t) {
  requestAnimationFrame(frame);
  const ms = t - last; last = t; const dt = Math.min(0.05, ms / 1000);
  if (document.hidden) return;
  FPS.tick(ms); elapsed += dt; const tc0 = now();
  // spectator switching
  const m = me();
  if (m && (m.role === 'X' || (m.role === 'H' && !m.alive)) && (inRound() || G.phase === 'results')) {
    const dir = (pressed.has('KeyD') || pressed.has('ArrowRight') || touch.edge.has('next') ? 1 : 0) - (pressed.has('KeyA') || pressed.has('ArrowLeft') ? 1 : 0);
    if (dir) { const list = [...G.players.values()].filter(p => p.role !== 'X' && p.present && (p.role === 'S' || p.alive)); const i = list.findIndex(p => p.id === G.spectate); const nx = list[(i + dir + list.length) % list.length]; if (nx) G.spectate = nx.id; pressed.delete('KeyD'); pressed.delete('KeyA'); pressed.delete('ArrowLeft'); pressed.delete('ArrowRight'); touch.edge.delete('next'); }
  }
  acc += dt; let n = 0;
  while (acc >= STEP && n < 6) { acc -= STEP; n++; fixedStep(); }
  if (n >= 6) acc = 0;
  if (n) pressed.clear();
  if (G.mode === 'online') { netT -= dt; if (inRound()) sendState(false); botT -= dt; if (botT <= 0 && inRound()) { botT = 1 / 12; sendBots(); } }
  if (G.world) for (const P of G.players.values()) if (P.present !== false || P.role !== 'X') updateVis(P, dt, elapsed); else dropVis(P);
  updateCamera(dt); FX.update(dt); updateHud(dt);
  const tc1 = now();
  if (renderer) renderer.render(scene, camera);
  PERF.cpu += tc1 - tc0; PERF.ren += now() - tc1; PERF.n++;
}

// ====================================================================== boot
applyQuality(); resize(); setupTouch();
loadMap('house');
$('fps').classList.toggle('hide', !OPT.fps);
requestAnimationFrame(frame);
showScreen('sMain');
const hm = /#room=([A-Za-z0-9]+)/.exec(location.hash);
if (hm) { const c = NET.cleanCode(hm[1]); if (c) { renderOnline(); showScreen('sOnline'); joinRoom(c, false); } }

// ====================================================================== test hook
window.__test = {
  G, THREE, scene, camera, FX, get renderer() { return renderer; }, keys, pressed,
  state() {
    const m = me();
    return { mode: G.mode, phase: G.phase, round: G.round, rounds: G.rounds, map: G.mapId, auth: isAuth(), rem: Math.round((G.phaseEnd - clockNow()) / 100) / 10, win: G.win,
      me: m && { role: m.role, alive: m.alive, form: m.form, locked: m.locked, battery: m.battery, heat: m.heat, score: m.score, pos: [r2(m.body.x), r2(m.body.y), r2(m.body.z)], dmg: m.dmg },
      players: [...G.players.values()].map(p => ({ id: p.id, name: p.name, bot: p.bot, role: p.role, alive: p.alive, present: p.present, form: p.form && p.form.id, locked: p.locked, score: Math.floor(p.score), pos: [r2(p.body.x), r2(p.body.y), r2(p.body.z)], brain: p.brain && p.brain.state })),
      net: G.net && G.net.room ? { code: G.net.code, isHost: G.net.room.isHost, hostId: G.net.room.hostId, present: G.net.room.players.map(p => p.name) } : null, fps: FPS.last };
  },
  startSolo(o = {}) { Object.assign(SET, o); startSolo(); return true; },
  startOnline(code, name) { if (name) { OPT.name = name; } renderOnline(); showScreen('sOnline'); return joinRoom(code || NET.newRoomCode(), !code); },
  screen(id) { if (id === 'sSolo') renderSolo(); if (id === 'sHow') return openHow(false); if (id === 'sSettings') return openSettings(false); if (id === 'sOnline') renderOnline(); showScreen(id); },
  hostStart(o = {}) { Object.assign(G.set, o); hostStartOnline(); },
  setPhaseLeft(sec) { if (isAuth()) G.phaseEnd = now() + sec * 1000; },
  aim(kind) { const m = me(); return m && aim(m, kind || (m.role === 'S' ? 'zap' : 'copy')); },
  press(code) { pressed.add(code); keys.add(code); setTimeout(() => keys.delete(code), 60); },
  hold(code, ms) { keys.add(code); setTimeout(() => keys.delete(code), ms); },
  teleport(x, z, yaw, free) { const m = me(); if (free) { const nav = getNav(G.world, true), c = nav.nearestFree(x, z, 12); [x, z] = nav.center(c[0], c[1]); } m.body.x = x; m.body.z = z; m.body.y = 0; if (yaw != null) m.yaw = yaw; G.world.unstick(m.body); },
  faceRef(ref) { const m = me(), c = refCenter(ref); m.yaw = Math.atan2(c[0] - m.body.x, c[2] - m.body.z); },
  copyNear(id) { const m = me(), w = G.world; let best = -1, bd = 1e9; for (const i of w.cand) { const A = w.props[i]; if (id && A.id !== id) continue; const d = Math.hypot(A.x - m.body.x, A.z - m.body.z); if (d < bd) { bd = d; best = i; } } const c = w.propCenter(best); m.body.x = c[0] - 1; m.body.z = c[2]; m.body.y = 0; w.unstick(m.body); m.forceCopy = best; return best; },
  zapRef(ref) { const m = me(); m.forceZap = ref; },
  navFn(tall) { return getNav(G.world, !!tall); },
  navDump(tall, x, z) { const nav = getNav(G.world, !!tall); let out = ''; for (let j = nav.nz - 1; j >= 0; j--) { let row = ''; for (let i = 0; i < nav.nx; i++) row += nav.blk[i * nav.nz + j] ? '#' : '.'; out += row + '\n'; } return out; },
  brains() { return [...G.players.values()].filter(p => p.brain).map(p => ({ n: p.name, st: p.brain.state, goal: p.brain.goal, path: p.brain.path && p.brain.path.length, pi: p.brain.pi, pos: [r2(p.body.x), r2(p.body.z)], plan: p.brain.plan && { id: p.brain.plan.id, spot: p.brain.plan.spot }, sus: p.brain.sus ? [...p.brain.sus].filter(([k, v]) => v > 0.2).slice(0, 5) : null })); },
  hiders() { return [...G.players.values()].filter(p => p.role === 'H').map(p => ({ id: p.id, alive: p.alive, form: p.form, locked: p.locked, pos: [r2(p.body.x), r2(p.body.y), r2(p.body.z)], ry: r2(p.propRy), state: p.brain && p.brain.state })); },
  quality(m) { OPT.gfx = m; applyQuality(); }, quit: quitToMenu, leave: leaveOnline,
  // fast-forward the solo simulation (no rendering) for balance tests
  ff(sec) { const n = Math.round(sec / STEP); for (let i = 0; i < n; i++) { TOFF += STEP * 1000; fixedStep(); if (G.phase === 'final') break; } return G.phase; },
  camAt(a) { G.camOv = a; },
  botMe() { const m = me(); m.bot = true; makeBrains(); },
  log: [],
  info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, props: G.world && G.world.props.length, cpu: FPS.cpu, fps: FPS.last, tier: GFX.tier, gfx: OPT.gfx }; },
};
