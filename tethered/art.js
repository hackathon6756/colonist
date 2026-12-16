// Tethered art: everything is built in code (canvas textures + three.js primitives).
import * as THREE from './three.module.min.js';

const TEX = {};
function canvas(w = 256, h = 256) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function mkTex(name, draw, w = 256, h = 256) {
  if (TEX[name]) return TEX[name];
  const [c, g] = canvas(w, h); draw(g, w, h, rnd(name.length * 977 + w));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  TEX[name] = t; return t;
}
function speckle(g, w, h, r, n, a, col) { g.fillStyle = col; for (let i = 0; i < n; i++) { g.globalAlpha = a * r(); g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3); } g.globalAlpha = 1; }

const DRAW = {
  brick(g, w, h, r) { g.fillStyle = '#5a2f25'; g.fillRect(0, 0, w, h); const bh = 32, bw = 64; for (let y = 0; y < h; y += bh) for (let x = -bw; x < w; x += bw) { const off = (y / bh) % 2 ? bw / 2 : 0; const v = 0.75 + r() * 0.35; g.fillStyle = `rgb(${150 * v | 0},${72 * v | 0},${52 * v | 0})`; g.fillRect(x + off + 3, y + 3, bw - 6, bh - 6); } speckle(g, w, h, r, 300, 0.25, '#000'); speckle(g, w, h, r, 120, 0.25, '#3f7a4a'); },
  mossy(g, w, h, r) { g.fillStyle = '#4d5a48'; g.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { const x = (i % 4) * 64, y = (i / 4 | 0) * 64; const v = 0.8 + r() * 0.3; g.fillStyle = `rgb(${92 * v | 0},${104 * v | 0},${88 * v | 0})`; g.fillRect(x + 2, y + 2, 60, 60); } speckle(g, w, h, r, 400, 0.4, '#6fae5a'); speckle(g, w, h, r, 200, 0.3, '#1a1f18'); },
  wood(g, w, h, r) { g.fillStyle = '#7a4c2a'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 32) { const v = 0.8 + r() * 0.3; g.fillStyle = `rgb(${170 * v | 0},${112 * v | 0},${62 * v | 0})`; g.fillRect(x + 1, 0, 30, h); g.fillStyle = 'rgba(60,30,10,.35)'; for (let k = 0; k < 6; k++) g.fillRect(x + 4 + r() * 22, r() * h, 2, 20 + r() * 60); g.fillStyle = '#3a2210'; g.fillRect(x + 6, 10 + r() * 30, 3, 3); g.fillRect(x + 22, 200 + r() * 30, 3, 3); } },
  crate(g, w, h, r) { DRAW.wood(g, w, h, r); g.strokeStyle = '#4a2c14'; g.lineWidth = 22; g.strokeRect(11, 11, w - 22, h - 22); g.beginPath(); g.moveTo(16, 16); g.lineTo(w - 16, h - 16); g.stroke(); g.strokeStyle = '#c58a4e'; g.lineWidth = 3; g.strokeRect(22, 22, w - 44, h - 44); },
  slime(g, w, h, r) { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#3cd67a'); gr.addColorStop(1, '#1f9a63'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(200,255,160,${0.1 + r() * 0.25})`; g.beginPath(); g.arc(r() * w, r() * h, 4 + r() * 18, 0, 7); g.fill(); } },
  metal(g, w, h, r) { g.fillStyle = '#6d7782'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 128) for (let x = 0; x < w; x += 128) { const v = 0.85 + r() * 0.25; g.fillStyle = `rgb(${110 * v | 0},${122 * v | 0},${134 * v | 0})`; g.fillRect(x + 3, y + 3, 122, 122); g.fillStyle = '#3c434a'; for (const [a, b] of [[10, 10], [114, 10], [10, 114], [114, 114]]) { g.beginPath(); g.arc(x + a, y + b, 4, 0, 7); g.fill(); } } speckle(g, w, h, r, 200, 0.2, '#222'); },
  rust(g, w, h, r) { g.fillStyle = '#8a4a26'; g.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { g.fillStyle = r() < 0.5 ? `rgba(190,100,40,${r() * 0.5})` : `rgba(60,30,20,${r() * 0.5})`; g.beginPath(); g.arc(r() * w, r() * h, 6 + r() * 26, 0, 7); g.fill(); } for (let y = 0; y < h; y += 64) { g.fillStyle = 'rgba(40,20,10,.5)'; g.fillRect(0, y, w, 3); } },
  hazard(g, w, h) { g.fillStyle = '#1d1d1d'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffc531'; for (let i = -h; i < w + h; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 32, 0); g.lineTo(i + 32 + h, h); g.lineTo(i + h, h); g.fill(); } },
  belt(g, w, h) { g.fillStyle = '#26282c'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3d43'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 4, h); g.fillStyle = '#ffb347'; for (let x = 0; x < w; x += 128) { g.beginPath(); g.moveTo(x + 30, 80); g.lineTo(x + 90, 128); g.lineTo(x + 30, 176); g.lineTo(x + 50, 128); g.fill(); } },
  stone(g, w, h, r) { g.fillStyle = '#b9ab8f'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 64) { const v = 0.85 + r() * 0.2; g.fillStyle = `rgb(${205 * v | 0},${190 * v | 0},${160 * v | 0})`; g.fillRect(x + 2, y + 2, 60, 60); } speckle(g, w, h, r, 300, 0.2, '#5a4c3a'); },
  brass(g, w, h, r) { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#d9a441'); gr.addColorStop(0.5, '#f3cf72'); gr.addColorStop(1, '#a8772a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 200, 0.2, '#5b3d10'); g.strokeStyle = 'rgba(90,60,10,.5)'; g.lineWidth = 3; for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } },
  gear(g, w, h) { const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2); gr.addColorStop(0, '#f6d27a'); gr.addColorStop(1, '#b07e2a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = '#6b4a14'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, w * 0.3, 0, 7); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, w * 0.08, 0, 7); g.fillStyle = '#6b4a14'; g.fill(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * w * 0.1, h / 2 + Math.sin(a) * h * 0.1); g.lineTo(w / 2 + Math.cos(a) * w * 0.29, h / 2 + Math.sin(a) * h * 0.29); g.stroke(); } },
  concrete(g, w, h, r) { g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 600, 0.25, '#555'); g.strokeStyle = 'rgba(60,60,60,.4)'; g.lineWidth = 2; for (let x = 0; x < w; x += 128) { g.strokeRect(x, 0, 128, 128); g.strokeRect(x, 128, 128, 128); } },
  awning(g, w, h) { for (let x = 0; x < w; x += 32) { g.fillStyle = (x / 32) % 2 ? '#fff4e6' : '#ff4f5e'; g.fillRect(x, 0, 32, h); } },
  grass(g, w, h, r) { g.fillStyle = '#4f9a3a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? '#6fc04e' : '#3d7c2c'; g.fillRect(r() * w, r() * h, 2, 5); } for (let i = 0; i < 30; i++) { g.fillStyle = ['#ffd84d', '#ff7aa8', '#ffffff', '#b28cff'][i % 4]; g.beginPath(); g.arc(r() * w, r() * h, 3, 0, 7); g.fill(); } },
  ibeam(g, w, h, r) { g.fillStyle = '#c8502a'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 300, 0.3, '#6a2a12'); g.fillStyle = '#2b1a12'; for (let x = 16; x < w; x += 64) { g.beginPath(); g.arc(x, h / 2, 5, 0, 7); g.fill(); } },
  cloud(g, w, h, r) { g.fillStyle = '#eef3ff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(170,185,220,${r() * 0.25})`; g.beginPath(); g.arc(r() * w, r() * h, 10 + r() * 30, 0, 7); g.fill(); } },
  hail(g, w, h, r) { g.fillStyle = '#a9d8ff'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2; for (let i = 0; i < 30; i++) { g.beginPath(); const x = r() * w, y = r() * h; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 80, y + (r() - 0.5) * 80); g.stroke(); } speckle(g, w, h, r, 200, 0.5, '#fff'); },
  deck(g, w, h, r) { g.fillStyle = '#d9dde8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8b93a8'; g.lineWidth = 3; for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 64) g.strokeRect(x + 2, y + 2, 60, 60); g.fillStyle = '#6cf0ff'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6); speckle(g, w, h, r, 100, 0.2, '#555'); },
  solar(g, w, h) { g.fillStyle = '#0d1b4a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#7fa6ff'; g.lineWidth = 2; for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } },
  car(g, w, h, r) { g.fillStyle = '#2aa39a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(140,70,30,${r() * 0.6})`; g.beginPath(); g.arc(r() * w, r() * h, 4 + r() * 16, 0, 7); g.fill(); } g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(0, h * 0.4, w, 10); },
  planter(g, w, h, r) { DRAW.wood(g, w, h, r); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, 0, w, 20); },
  plaster(g, w, h, r) { g.fillStyle = '#c4b9a6'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 400, 0.2, '#6a6050'); for (let y = 30; y < h; y += 70) for (let x = 20; x < w; x += 60) { g.fillStyle = r() < 0.6 ? '#ffe9a8' : '#3b4a5e'; g.fillRect(x, y, 26, 34); } },
  glass(g, w, h, r) { g.fillStyle = '#4b6a8c'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) { g.fillStyle = r() < 0.35 ? '#ffe7a3' : `rgba(160,200,240,${0.3 + r() * 0.4})`; g.fillRect(x + 3, y + 3, 26, 26); } },
  shaft(g, w, h, r) { DRAW.brick(g, w, h, r); g.fillStyle = 'rgba(30,60,50,.35)'; g.fillRect(0, 0, w, h); },
  truss(g, w, h) { g.fillStyle = '#20243a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#9aa6d6'; g.lineWidth = 6; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke(); g.fillStyle = '#ff5d8f'; g.fillRect(w / 2 - 6, 4, 12, 12); },
  stormcol(g, w, h, r) { g.fillStyle = '#4a5372'; g.fillRect(0, 0, w, h); for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(200,210,240,${r() * 0.25})`; g.beginPath(); g.ellipse(r() * w, r() * h, 40 + r() * 40, 10 + r() * 14, 0, 0, 7); g.fill(); } },
  junk(g, w, h, r) { g.fillStyle = '#5a4a3c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { g.fillStyle = ['#8a4a26', '#2aa39a', '#c9b037', '#6d7782', '#a33b3b'][i % 5]; g.fillRect(r() * w, r() * h, 20 + r() * 50, 10 + r() * 30); } g.strokeStyle = '#2b2016'; g.lineWidth = 6; for (let y = 0; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 32); g.stroke(); } },
};
export function tex(name) { return mkTex(name, DRAW[name]); }

// --- platform looks ---------------------------------------------------------
const LOOK = {
  dock: { top: ['wood', 0xffffff], side: ['wood', 0x9a8a7a] },
  crate: { top: ['crate', 0xffffff], side: ['crate', 0xe8e0d8] },
  brick: { top: ['mossy', 0xffffff], side: ['brick', 0xffffff] },
  slime: { top: ['slime', 0xffffff, { rough: 0.15, emissive: 0x0e3a1e }], side: ['brick', 0xbbbbbb] },
  pipe: { cyl: true, top: [null, 0x3f8f6a, { metal: 0.5, rough: 0.45 }], side: [null, 0x3f8f6a] },
  barrel: { top: [null, 0xffb020, { metal: 0.3, rough: 0.5 }], side: [null, 0xe8901a, { metal: 0.3, rough: 0.5 }] },
  lift: { top: ['hazard', 0xffffff], side: ['metal', 0xffffff] },
  plate: { top: ['metal', 0xffffff], side: ['metal', 0xb8c0c8] },
  rust: { top: ['rust', 0xffffff], side: ['rust', 0xb08070] },
  car: { top: ['car', 0xffffff], side: ['car', 0xb8d0d0] },
  hook: { top: ['crate', 0xffffff], side: ['crate', 0xd8c8b8] },
  belt: { top: ['belt', 0xffffff], side: ['hazard', 0xffffff] },
  stone: { top: ['stone', 0xffffff], side: ['stone', 0xcfc3ad] },
  gear: { top: ['gear', 0xffffff, { metal: 0.6, rough: 0.35 }], side: ['brass', 0xffffff, { metal: 0.6, rough: 0.35 }] },
  piston: { top: [null, 0xe2453c, { metal: 0.4, rough: 0.4 }], side: ['metal', 0xd0d8e0] },
  brass: { top: ['brass', 0xffffff, { metal: 0.6, rough: 0.35 }], side: ['brass', 0xd8b080] },
  hand: { top: [null, 0x1c1a24, { metal: 0.6, rough: 0.4 }], side: [null, 0x2c2838, { metal: 0.6 }] },
  roof: { top: ['concrete', 0xffffff], side: ['plaster', 0xffffff] },
  awning: { top: ['awning', 0xffffff], side: ['awning', 0xdddddd] },
  garden: { top: ['grass', 0xffffff], side: ['brick', 0xd8c0b0] },
  ibeam: { top: ['ibeam', 0xffffff, { metal: 0.4 }], side: ['ibeam', 0xc0a090, { metal: 0.4 }] },
  tower: { top: ['wood', 0xffd8b0], side: ['wood', 0xc89a70] },
  planter: { top: ['grass', 0xffffff], side: ['planter', 0xffffff] },
  cloudrock: { cloud: true, top: ['cloud', 0xffffff], side: ['cloud', 0xc8cfe6] },
  cloud: { cloud: true, top: ['cloud', 0xffffff, { transparent: true }], side: ['cloud', 0xdfe6ff, { transparent: true }] },
  hail: { top: ['hail', 0xffffff, { rough: 0.1, metal: 0.1, emissive: 0x0a2440 }], side: ['hail', 0x9ab8d8, { rough: 0.2 }] },
  deck: { top: ['deck', 0xffffff, { metal: 0.3, rough: 0.5 }], side: ['deck', 0xaab0c0, { metal: 0.3 }] },
  panel: { top: ['metal', 0xd8dcff, { metal: 0.5 }], side: ['truss', 0xffffff] },
  solar: { top: ['solar', 0xffffff, { metal: 0.6, rough: 0.25, emissive: 0x05103a }], side: [null, 0xa0a8c0, { metal: 0.6 }] },
  pod: { top: ['deck', 0xffffff], side: [null, 0xf0f2ff, { metal: 0.2, rough: 0.3 }] },
  summit: { top: ['brass', 0xffffff, { metal: 0.7, rough: 0.3, emissive: 0x3a2a00 }], side: ['deck', 0xffe9b0, { metal: 0.4 }] },
  plain: { top: [null, 0xcccccc], side: [null, 0x999999] },
};
const MAT = {};
const DECK_RING = new THREE.MeshBasicMaterial({ color: 0x6cf0ff });
function mat(spec, key) {
  if (MAT[key]) return MAT[key];
  const [tn, color, o = {}] = spec;
  const m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.85, metalness: o.metal ?? 0.05, map: tn ? tex(tn) : null, emissive: o.emissive || 0x000000 });
  if (o.transparent) { m.transparent = true; m.opacity = 1; }
  MAT[key] = m; return m;
}
function lookMats(look, uniq) {
  const L = LOOK[look] || LOOK.plain;
  if (uniq) return { top: mat(L.top, look + ':t').clone(), side: mat(L.side, look + ':s').clone(), L };
  return { top: mat(L.top, look + ':t'), side: mat(L.side, look + ':s'), L };
}

function scaleBoxUV(geo, sx, sy, sz, tile) {
  const uv = geo.attributes.uv;
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile); }
  uv.needsUpdate = true;
}

const GEO = {};
function sphereGeo(r, w = 10, h = 8) { const k = `s${r}_${w}`; return GEO[k] || (GEO[k] = new THREE.SphereGeometry(r, w, h)); }

// --- geometry baking (draw call reduction) ----------------------------------------
// Meshes that never move relative to each other get merged into one mesh per material.
// tint: materials that differ only in color share one vertex-colored material.
const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4(), _nm = new THREE.Matrix3(), _bv = new THREE.Vector3();
const TINTED = new Map();
function matSig(m) {
  return [m.type, m.map ? m.map.uuid : '-', m.emissiveMap ? m.emissiveMap.uuid : '-', m.roughness, m.metalness, m.emissive ? m.emissive.getHex() : '-', m.emissiveIntensity,
    m.transparent ? 1 : 0, m.opacity, m.side, m.alphaTest, m.depthWrite ? 1 : 0].join('|');
}
function tintedMat(m) {
  const k = matSig(m); let t = TINTED.get(k);
  if (!t) { t = m.clone(); t.color = new THREE.Color(1, 1, 1); t.vertexColors = true; TINTED.set(k, t); }
  return t;
}
function mergeItems(items, tint) {
  let n = 0; for (const it of items) n += it.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = tint ? new Float32Array(n * 3) : null;
  let k = 0;
  for (const it of items) {
    const g = it.mesh.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index;
    _nm.getNormalMatrix(it.rel);
    const c = it.mat.color || { r: 1, g: 1, b: 1 };
    for (let i = it.start; i < it.start + it.count; i++) {
      const vi = I ? I.getX(i) : i;
      _bv.fromBufferAttribute(P, vi).applyMatrix4(it.rel); pos[k * 3] = _bv.x; pos[k * 3 + 1] = _bv.y; pos[k * 3 + 2] = _bv.z;
      if (N) { _bv.fromBufferAttribute(N, vi).applyMatrix3(_nm).normalize(); nor[k * 3] = _bv.x; nor[k * 3 + 1] = _bv.y; nor[k * 3 + 2] = _bv.z; }
      if (U) { uv[k * 2] = U.getX(vi); uv[k * 2 + 1] = U.getY(vi); }
      if (col) { col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
      k++;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  return geo;
}
function collectMeshes(o, out, recursive) {
  for (const c of o.children) {
    if (c.userData.keep) continue;
    if (c.isMesh && !c.isInstancedMesh && c.geometry && c.geometry.attributes.position) { out.push(c); collectMeshes(c, out, true); }
    else if (recursive && !c.isSprite && !c.isPoints && !c.isInstancedMesh) collectMeshes(c, out, true);
  }
}
function collectKeeps(o, out) { for (const c of o.children) { if (c.userData.keep) out.push(c); else collectKeeps(c, out); } }
// Merge the meshes under `node` into one mesh per material (in node space).
// recursive: also swallow plain groups (static props). Otherwise only meshes hanging directly off node
// (and their mesh children) are merged, so animated child groups stay intact.
export function bake(node, { recursive = true, tint = false, proxy = false } = {}) {
  node.updateMatrixWorld(true);
  _inv.copy(node.matrixWorld).invert();
  const meshes = []; collectMeshes(node, meshes, recursive);
  if (!meshes.length || (meshes.length === 1 && !tint && !Array.isArray(meshes[0].material))) return node;
  const buckets = new Map();
  for (const m of meshes) {
    const rel = new THREE.Matrix4().multiplyMatrices(_inv, m.matrixWorld);
    const g = m.geometry, total = g.index ? g.index.count : g.attributes.position.count;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const groups = Array.isArray(m.material) && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex]; if (!mat) continue;
      const useTint = tint && mat.isMeshStandardMaterial && !mat.vertexColors;
      const key = useTint ? 'T' + matSig(mat) : mat.uuid;
      let b = buckets.get(key); if (!b) { b = { mat: useTint ? tintedMat(mat) : mat, tint: useTint, items: [], cast: false, recv: false, order: 0 }; buckets.set(key, b); }
      b.items.push({ mesh: m, rel, start: gr.start, count: Math.min(gr.count, total - gr.start), mat });
      b.cast = b.cast || m.castShadow; b.recv = b.recv || m.receiveShadow; b.order = Math.max(b.order, m.renderOrder);
    }
  }
  if (recursive) {
    const keeps = []; collectKeeps(node, keeps);
    for (const kp of keeps) { kp.updateMatrixWorld(true); _rel.multiplyMatrices(_inv, kp.matrixWorld); kp.removeFromParent(); _rel.decompose(kp.position, kp.quaternion, kp.scale); }
    node.clear();
    for (const kp of keeps) node.add(kp);
  } else {
    for (const m of meshes) if (m.parent === node) node.remove(m);
  }
  const out = [];
  for (const b of buckets.values()) {
    const mesh = new THREE.Mesh(mergeItems(b.items, b.tint), b.mat);
    mesh.castShadow = b.cast; mesh.receiveShadow = b.recv; mesh.renderOrder = b.order; mesh.userData.baked = true;
    node.add(mesh); out.push(mesh);
  }
  node.userData.bakedMeshes = out;
  if (proxy) addShadowProxy(node, out);
  return node;
}
// One position-only mesh that only the sun's shadow camera sees (layer 1), so a multi-material object
// costs one draw call in the shadow pass instead of one per material.
export const SHADOW_LAYER = 1;
const SHADOW_MAT = new THREE.MeshBasicMaterial();
export function addShadowProxy(node, parts) {
  parts = parts.filter(m => m.castShadow && !m.material.transparent);
  if (parts.length < 2) return null;
  let n = 0; for (const m of parts) n += m.geometry.attributes.position.count;
  const pos = new Float32Array(n * 3); let o = 0;
  for (const m of parts) { const arr = m.geometry.attributes.position.array; pos.set(arr, o); o += arr.length; m.castShadow = false; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeBoundingSphere();
  const px = new THREE.Mesh(g, SHADOW_MAT); px.castShadow = true; px.layers.set(SHADOW_LAYER); px.userData.proxy = true; node.add(px);
  return px;
}

// Low quality: swap physically based materials for cheap Lambert twins (big fill-rate win on integrated GPUs)
const TWIN = new WeakMap();
export function twinOf(m) {
  if (!m || !m.isMeshStandardMaterial) return null;
  let t = TWIN.get(m);
  if (!t) {
    t = new THREE.MeshLambertMaterial({ color: m.color, map: m.map, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
      transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side, vertexColors: m.vertexColors, depthWrite: m.depthWrite, fog: m.fog });
    TWIN.set(m, t);
  }
  return t;
}
export function setLowMaterials(root, on) {
  root.traverse(o => {
    if (!o.isMesh) return;
    if (on) {
      if (o.userData.hiMat) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      if (!ms.some(m => m && m.isMeshStandardMaterial)) return;
      o.userData.hiMat = o.material;
      o.material = Array.isArray(o.material) ? o.material.map(m => twinOf(m) || m) : (twinOf(o.material) || o.material);
    } else if (o.userData.hiMat) { o.material = o.userData.hiMat; o.userData.hiMat = null; }
  });
}

export function buildPlatform(p, opts = {}) {
  const root = new THREE.Group();
  const uniq = p.t === 'vanish' || p.t === 'crumble';
  const { top, side, L } = lookMats(p.look, uniq);
  let main;
  const L2 = p.hx * 2, H = p.hy * 2, W = p.hz * 2;
  if (p.kind === 'cyl') {
    const geo = new THREE.CylinderGeometry(p.r, p.r * (p.look === 'barrel' ? 1 : 0.96), H, 28, 1);
    main = new THREE.Mesh(geo, [side, top, side]);
    if (p.look === 'gear') {
      const teeth = 16, tg = new THREE.BoxGeometry(0.42, H * 0.9, 0.36);
      for (let i = 0; i < teeth; i++) { const a = i / teeth * Math.PI * 2; const m = new THREE.Mesh(tg, side); m.position.set(Math.cos(a) * (p.r + 0.12), 0, Math.sin(a) * (p.r + 0.12)); m.rotation.y = -a; main.add(m); }
    }
    if (p.look === 'barrel') { for (const y of [-0.22, 0.22]) { const band = new THREE.Mesh(new THREE.TorusGeometry(p.r + 0.01, 0.05, 6, 28), mat([null, 0x8a5a10, { metal: 0.5 }], 'band')); band.rotation.x = Math.PI / 2; band.position.y = y * H; main.add(band); } }
    if (p.look === 'tower') { const legM = mat([null, 0x5a4030], 'leg'); for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.6; const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6), legM); leg.position.set(Math.cos(a) * p.r * 0.7, -3.3, Math.sin(a) * p.r * 0.7); main.add(leg); } const tank = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.92, p.r * 0.92, 1.6, 24), side); tank.position.y = -H / 2 - 0.8; main.add(tank); }
    if (p.look === 'deck') { const ring = new THREE.Mesh(new THREE.TorusGeometry(p.r, 0.06, 6, 40), DECK_RING); ring.rotation.x = Math.PI / 2; ring.position.y = H / 2; main.add(ring); }
  } else if (L.cyl) {
    // pipes: drawn round, collider is the box
    const geo = new THREE.CylinderGeometry(p.hz, p.hz, L2, 16, 1); geo.rotateZ(Math.PI / 2);
    main = new THREE.Mesh(geo, side); main.position.y = H / 2 - p.hz;
    const flangeM = mat([null, 0x2a5f47, { metal: 0.6 }], 'flange');
    for (const x of [-L2 / 2 + 0.1, L2 / 2 - 0.1]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(p.hz + 0.08, p.hz + 0.08, 0.16, 16), flangeM); f.rotation.z = Math.PI / 2; f.position.x = x; main.add(f); }
    const holder = new THREE.Group(); holder.add(main); main = holder;
  } else {
    const geo = new THREE.BoxGeometry(L2, H, W); scaleBoxUV(geo, L2, H, W, 2.5);
    main = new THREE.Mesh(geo, [side, side, top, side, side, side]);
    if (p.look === 'ibeam') { const fl = new THREE.Mesh(new THREE.BoxGeometry(L2, 0.12, W + 0.3), side); fl.position.y = -H / 2 + 0.06; main.add(fl); }
    if (p.look === 'car') { const cab = new THREE.Mesh(new THREE.BoxGeometry(L2 + 0.6, 0.8, W + 0.3), side); cab.position.y = -H / 2 - 0.4; main.add(cab); const win = new THREE.Mesh(new THREE.BoxGeometry(L2 * 0.8, 0.35, W + 0.32), mat([null, 0x223344, { rough: 0.1, metal: 0.4 }], 'carwin')); win.position.y = -0.05; main.add(win); for (const s of [-1, 1]) for (const e of [-1, 1]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12), mat([null, 0x18181c], 'tire')); wh.rotation.x = Math.PI / 2; wh.position.set(e * (L2 / 2 - 0.4), -H / 2 - 0.85, s * (W / 2 + 0.05)); main.add(wh); } }
    if (p.look === 'hook' || (p.look === 'lift' && p.motion)) { const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 30, 4), mat([null, 0x222222, { metal: 0.8 }], 'cable')); cable.position.y = 15 + H / 2; main.add(cable); if (p.look === 'hook') { const hk = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 6, 12, Math.PI * 1.4), mat([null, 0xffc531, { metal: 0.6 }], 'hookm')); hk.position.y = H / 2 + 1.2; main.add(hk); } }
    if (p.look === 'garden' || p.look === 'planter') { const bush = mat([null, 0x3f8a32], 'bush'), fl = mat([null, 0xff7aa8, { emissive: 0x401020 }], 'flower'); for (let i = 0; i < (p.look === 'garden' ? 3 : 2); i++) { const b = new THREE.Mesh(sphereGeo(0.32 + (i % 2) * 0.12), i === 1 && p.look === 'planter' ? fl : bush); const sx = (i % 2 ? 1 : -1) * (L2 / 2 - 0.4), sz = (i - 1) * (W / 2 - 0.4); b.position.set(sx, H / 2 + 0.12, sz * 0.9); b.scale.y = 0.7; main.add(b); } }
    if (p.look === 'awning') { const dome = new THREE.Mesh(new THREE.CylinderGeometry(W / 2, W / 2, L2, 16, 1, false, 0, Math.PI), top); dome.rotation.z = Math.PI / 2; dome.scale.set(1, 1, 0.18); dome.position.y = H / 2 - 0.02; main.add(dome); }
    if (p.look === 'summit') { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 9, 10), mat([null, 0xdfe6ff, { metal: 0.6 }], 'pole')); pole.position.set(0, H / 2 + 4.5, 0); main.add(pole); const lamp = new THREE.Mesh(sphereGeo(0.9, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe27a })); lamp.position.set(0, H / 2 + 9.4, 0); lamp.userData.keep = true; main.add(lamp); root.userData.lamp = lamp; const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.1, 6, 48), new THREE.MeshBasicMaterial({ color: 0xffe27a })); ring.rotation.x = Math.PI / 2; ring.position.y = H / 2 + 0.05; main.add(ring); }
    if (p.look === 'solar') { const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, H + 0.3, 12), mat([null, 0xdde3ff, { metal: 0.7 }], 'hub')); main.add(hub); }
    if (p.look === 'hand') { const tip = new THREE.Mesh(new THREE.ConeGeometry(W * 0.75, 1.4, 4), side); tip.rotation.z = -Math.PI / 2; tip.position.x = L2 / 2 + 0.6; tip.scale.set(1, 1, 0.35); main.add(tip); }
  }
  if (L.cloud) {
    const cm = side; const n = Math.max(4, Math.round(L2 * W / 2.5));
    const r = rnd(p.id * 31 + 7);
    for (let i = 0; i < n; i++) { const s = new THREE.Mesh(sphereGeo(1, 12, 9), i % 2 ? cm : top); const sc = 0.6 + r() * 0.6; s.scale.set(sc * 1.3, sc * 0.75, sc * 1.3); s.position.set((r() - 0.5) * L2, -H * 0.3 - r() * 0.4, (r() - 0.5) * W); main.add(s); }
  }
  main.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.add(main);
  root.userData.mats = uniq ? [top, side] : null;
  if (!opts.raw) bake(root, { proxy: true }); // one mesh per material for this platform
  root.userData.main = root;
  return root;
}

// --- climbers ------------------------------------------------------------------
const CLIMBER_GLASS = new THREE.MeshStandardMaterial({ color: 0x0b1020, roughness: 0.08, metalness: 0.4 });
const CLIMBER_EYE = new THREE.MeshBasicMaterial({ color: 0xbffcff });
const EYE_GEO = new THREE.SphereGeometry(0.055, 10, 8);
export const CREW = [
  { name: 'Pip', color: 0xff7a3d }, { name: 'Juno', color: 0x2ad4c4 }, { name: 'Moss', color: 0x9be04a }, { name: 'Vex', color: 0xb98cff },
];
export function makeClimber(color) {
  const g = new THREE.Group();
  // suit, boots, belt and lamp only differ in color, so after baking each body part is one draw call
  const suit = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23242e, roughness: 0.55 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9ced8, roughness: 0.55 });
  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff2b0, roughness: 0.55 });
  const glass = CLIMBER_GLASS;
  const eyeM = CLIMBER_EYE;
  const rig = new THREE.Group(); g.add(rig);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.31, 0.5, 6, 14), suit); body.position.y = 0.78; rig.add(body);
  const head = new THREE.Group(); head.position.y = 1.4; rig.add(head);
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.31, 18, 14), suit); head.add(helm);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 12, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.28, Math.PI * 0.42), glass); visor.position.z = 0.06; head.add(visor);
  // both eyes in one mesh (scaled together for blinks)
  const eyeHold = new THREE.Group(); eyeHold.position.set(0, 0.02, 0.31); eyeHold.scale.set(0.8, 1.3, 0.4); head.add(eyeHold);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(EYE_GEO, eyeM); e.position.set(s * 0.1 / 0.8, 0, 0); eyeHold.add(e); }
  bake(eyeHold); const eyes = [eyeHold];
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 10), lampM); lamp.rotation.x = Math.PI / 2; lamp.position.set(0, 0.22, 0.24); head.add(lamp);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.055, 8, 20), dark); belt.rotation.x = Math.PI / 2; belt.position.y = 0.95; rig.add(belt);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 6, 12), metal); ring.position.set(0, 0.95, 0.36); rig.add(ring);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.2), dark); pack.position.set(0, 0.95, -0.33); rig.add(pack);
  const mkLimb = (r, len, m) => { const piv = new THREE.Group(); const l = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), m); l.position.y = -len / 2 - r * 0.5; piv.add(l); return piv; };
  const arms = [], legs = [];
  for (const s of [-1, 1]) {
    const a = mkLimb(0.085, 0.36, suit); a.position.set(s * 0.37, 1.13, 0); rig.add(a); arms.push(a);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), dark); hand.position.y = -0.55; a.add(hand);
    const l = mkLimb(0.11, 0.26, suit); l.position.set(s * 0.15, 0.45, 0); rig.add(l); legs.push(l);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.3), dark); boot.position.set(0, -0.42, 0.04); l.add(boot);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  eyeHold.traverse(o => { o.castShadow = false; }); visor.castShadow = false;
  // only the torso and head cast real-time shadows (limbs add draw calls for shadows nobody can see)
  for (const l of [...arms, ...legs]) l.traverse(o => { o.castShadow = false; });
  bake(rig, { recursive: false, tint: true }); bake(head, { recursive: false, tint: true });
  for (const l of arms) bake(l, { recursive: false, tint: true });
  for (const l of legs) bake(l, { recursive: false, tint: true });
  return { group: g, rig, head, eyes, arms, legs, suit };
}
export function makeClunk() {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x3b4150, roughness: 0.45, metalness: 0.7 });
  const rivet = new THREE.MeshStandardMaterial({ color: 0x9aa3b5, roughness: 0.3, metalness: 0.9 });
  const ball = new THREE.Group(); ball.position.y = 0.45; g.add(ball);
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 18), iron); ball.add(s);
  for (let i = 0; i < 14; i++) { const r = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), rivet); const a = i / 14 * Math.PI * 2; const b = (i % 2 ? 0.45 : -0.45); r.position.set(Math.cos(a) * 0.45 * Math.cos(b), Math.sin(b) * 0.45, Math.sin(a) * 0.45 * Math.cos(b)); ball.add(r); }
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.455, 0.035, 6, 30), rivet); ball.add(band);
  const face = new THREE.Group(); face.position.y = 0.45; g.add(face);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 18), new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.2 })); plate.rotation.x = Math.PI / 2; plate.position.z = 0.44; face.add(plate);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffd34d });
  const eyeHold = new THREE.Group(); eyeHold.position.set(0, 0.02, 0.48); face.add(eyeHold);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), eyeM); e.position.set(sx * 0.07, 0, 0); eyeHold.add(e); }
  bake(eyeHold); const eyes = [eyeHold];
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 12), rivet); hook.position.set(0, 0.92, 0); g.add(hook);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  face.traverse(o => { o.castShadow = false; }); hook.castShadow = false;
  bake(ball); bake(face, { recursive: false });
  return { group: g, ball, face, eyes };
}

// --- hazards -------------------------------------------------------------------
export function buildHazard(h) {
  const g = new THREE.Group();
  if (h.type === 'pend') {
    const rodM = new THREE.MeshStandardMaterial({ color: 0x2a2a30, metalness: 0.8, roughness: 0.4 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h.len, 6), rodM); rod.position.y = -h.len / 2;
    const arm = new THREE.Group(); arm.add(rod);
    let bob;
    if (h.log) { bob = new THREE.Mesh(new THREE.CylinderGeometry(h.r, h.r, 2.8, 14), new THREE.MeshStandardMaterial({ color: 0x7a4c2a, map: tex('wood'), roughness: 0.9 })); bob.rotation.x = Math.PI / 2; }
    else if (h.disc) { bob = new THREE.Mesh(new THREE.CylinderGeometry(h.r + 0.2, h.r + 0.2, 0.25, 24), new THREE.MeshStandardMaterial({ color: 0xe8b84a, metalness: 0.8, roughness: 0.3 })); bob.rotation.x = Math.PI / 2; }
    else { bob = new THREE.Mesh(new THREE.SphereGeometry(h.r, 20, 14), new THREE.MeshStandardMaterial({ color: 0x2b2d35, metalness: 0.8, roughness: 0.35 })); }
    bob.position.y = -h.len; bob.castShadow = true; arm.add(bob);
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.5), rodM); g.add(mount);
    g.add(arm); g.userData.arm = arm; g.userData.bob = bob;
    g.position.set(h.cx, h.top + h.len + 1.0, h.cz);
  } else if (h.type === 'bar') {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, h.len * 2, 10), new THREE.MeshStandardMaterial({ color: 0xff4f5e, roughness: 0.5, map: tex('hazard') }));
    bar.rotation.z = Math.PI / 2; bar.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.6, 12), new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.7 })); hub.position.y = -0.15;
    const spin = new THREE.Group(); spin.add(bar); g.add(spin); g.add(hub); g.userData.spin = spin;
    g.position.set(h.cx, h.top + 0.38, h.cz);
  } else if (h.type === 'orb') {
    const m = new THREE.MeshStandardMaterial({ color: 0x9aa0b8, metalness: 0.8, roughness: 0.4, emissive: 0x220a30 });
    const core = new THREE.Group(); const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(h.r, 0), m); ico.castShadow = true; core.add(ico);
    for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 6), m); const d = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][i]; sp.position.set(d[0] * h.r, d[1] * h.r, d[2] * h.r); sp.lookAt(d[0] * 9, d[1] * 9, d[2] * 9); sp.rotateX(Math.PI / 2); core.add(sp); }
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4fd8 })); light.position.y = h.r + 0.1; core.add(light);
    core.traverse(o => { if (o.isMesh) o.castShadow = true; });
    bake(core); g.add(core); g.userData.core = core;
  }
  return g;
}

// --- signs (billboards) ------------------------------------------------------------
export function makeSign(text, accent = '#ffd166') {
  const [c, g] = canvas(512, 128);
  g.fillStyle = 'rgba(12,14,24,.82)'; roundRect(g, 4, 4, 504, 120, 22); g.fill();
  g.strokeStyle = accent; g.lineWidth = 5; roundRect(g, 4, 4, 504, 120, 22); g.stroke();
  g.fillStyle = '#fff'; g.font = 'bold 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const words = text.split(' '); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > 470) { lines.push(cur); cur = w; } else cur = t; }
  lines.push(cur);
  const lh = 34, y0 = 64 - (lines.length - 1) * lh / 2;
  lines.slice(0, 3).forEach((l, i) => g.fillText(l, 256, y0 + i * lh));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  sp.scale.set(4.4, 1.1, 1);
  return sp;
}
export function makeNameTag(text, color) {
  const [c, g] = canvas(256, 64);
  g.font = 'bold 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(text, 128, 34); g.fillStyle = color; g.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false }));
  sp.scale.set(1.6, 0.4, 1); sp.renderOrder = 10; return sp;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// --- environment ------------------------------------------------------------------
export function makeSky() {
  const geo = new THREE.SphereGeometry(1200, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x67b7ff) }, bot: { value: new THREE.Color(0xbfe6ff) }, sun: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() }, sunCol: { value: new THREE.Color(0xfff3d6) }, stars: { value: 0 } },
    vertexShader: `varying vec3 vd; void main(){ vd = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform vec3 sun; uniform vec3 sunCol; uniform float stars; varying vec3 vd;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){ float y = clamp(vd.y*0.5+0.5,0.0,1.0); vec3 c = mix(bot, top, smoothstep(0.35,0.95,y));
        float s = max(dot(normalize(vd), sun),0.0); c += sunCol*pow(s,180.0)*1.6 + sunCol*pow(s,8.0)*0.18;
        if (stars > 0.0) { vec3 q = floor(vd*260.0); float st = step(0.9975, h(q)); c += vec3(st)*stars*(0.6+0.4*h(q+1.0)); }
        gl_FragColor = vec4(c,1.0); }`,
  });
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = -1;
  return mesh;
}

export function makeWater() {
  const m = new THREE.MeshStandardMaterial({ color: 0x1f5c5a, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.92 });
  const w = new THREE.Mesh(new THREE.CircleGeometry(900, 64), m); w.rotation.x = -Math.PI / 2; w.position.y = 0.02; w.receiveShadow = true;
  return w;
}

export function makeTide() {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { t: { value: 0 } },
    vertexShader: `uniform float t; varying vec2 vp; void main(){ vec3 p = position; vp = p.xy; p.z += sin(p.x*0.15+t*1.3)*0.35 + cos(p.y*0.12+t*1.1)*0.35; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
    fragmentShader: `uniform float t; varying vec2 vp; void main(){ float r = length(vp); float w = 0.5+0.5*sin(vp.x*0.3+t*2.0)*cos(vp.y*0.27-t*1.6); vec3 c = mix(vec3(0.35,0.05,0.55), vec3(0.95,0.25,0.85), w*0.6); c += vec3(0.2,0.9,0.7)*smoothstep(0.85,1.0,w)*0.6; gl_FragColor = vec4(c, 0.78*smoothstep(400.0,150.0,r)); }`,
  });
  const g = new THREE.PlaneGeometry(800, 800, 80, 80);
  const mesh = new THREE.Mesh(g, m); mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 2;
  return mesh;
}

export function makeCity(zoneY) {
  // drowned skyline around the Spire, tall enough that you climb past the rooftops
  const g = new THREE.Group();
  const r = rnd(4242);
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const m = new THREE.MeshStandardMaterial({ color: 0x8fa0b8, map: tex('glass'), roughness: 0.6 });
  const n = 150; const inst = new THREE.InstancedMesh(geo, m, n);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = 95 + r() * 320;
    const h = 30 + Math.pow(r(), 1.7) * 210 * (d < 200 ? 1 : 0.8);
    const w = 12 + r() * 22;
    p.set(Math.cos(a) * d, -2, Math.sin(a) * d); s.set(w, h, w * (0.7 + r() * 0.6)); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 3);
    M.compose(p, q, s); inst.setMatrixAt(i, M);
    col.setHSL(0.58 + r() * 0.1, 0.15 + r() * 0.15, 0.45 + r() * 0.25); inst.setColorAt(i, col);
  }
  inst.instanceMatrix.needsUpdate = true;
  g.add(inst);
  return g;
}

// safety nets: one instanced mesh for every catch-net panel on the tower (see course.js)
export function makeNets(plats) {
  const [c, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = '#ffb02e'; g.lineWidth = 7;
  for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  g.fillStyle = '#ffe08a'; for (let x = 0; x <= 256; x += 32) for (let y = 0; y <= 256; y += 32) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.repeat.set(2, 4);
  const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7, metalness: 0.1, emissive: 0x3a2000 });
  const p0 = plats[0];
  const geo = new THREE.BoxGeometry(p0.hx * 2, p0.hy * 2, p0.hz * 2);
  const mesh = new THREE.InstancedMesh(geo, m, plats.length);
  const o = new THREE.Object3D();
  plats.forEach((p, i) => { o.position.set(p.bx, p.by, p.bz); o.rotation.set(0, p.byaw, 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
  mesh.instanceMatrix.needsUpdate = true; mesh.receiveShadow = true; mesh.castShadow = false;
  // a sturdy rim on the outer edge so the nets read as rings from far away
  const rimGeo = new THREE.BoxGeometry(p0.hx * 2, 0.22, 0.22);
  const rim = new THREE.InstancedMesh(rimGeo, new THREE.MeshStandardMaterial({ color: 0x6b4a1c, metalness: 0.5, roughness: 0.5 }), plats.length * 2);
  plats.forEach((p, i) => {
    for (const [k, off] of [[0, p.hz], [1, -p.hz]]) {
      const r = Math.hypot(p.bx, p.bz), ux = p.bx / r, uz = p.bz / r;
      o.position.set(p.bx + ux * off, p.by + 0.1, p.bz + uz * off); o.rotation.set(0, p.byaw, 0); o.updateMatrix(); rim.setMatrixAt(i * 2 + k, o.matrix);
    }
  });
  rim.instanceMatrix.needsUpdate = true;
  const grp = new THREE.Group(); grp.add(mesh); grp.add(rim);
  grp.userData.main = mesh;
  return grp;
}

const TICK_GEO = new THREE.BoxGeometry(0.12, 0.45, 0.05), TICK_MAT = new THREE.MeshBasicMaterial({ color: 0x222222 });
export function makeSpire(zoneY, topY) {
  const g = new THREE.Group();
  const styles = ['shaft', 'junk', 'stone', 'glass', 'stormcol', 'truss'];
  const extents = zoneY.map((y, i) => [i === 0 ? -2 : y, i + 1 < zoneY.length ? zoneY[i + 1] : topY + 6]);
  extents.forEach(([y0, y1], i) => {
    const h = y1 - y0;
    const t = tex(styles[i]).clone(); t.needsUpdate = true; t.repeat.set(6, h / 6);
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, metalness: 0.05, color: [0xa0c0b8, 0xd0b8a0, 0xe8dcc8, 0xd8e8ff, 0xc0c8e0, 0xc0c8ff][i], emissiveMap: t, emissive: [0x6a8a84, 0x5a4636, 0x4a4252, 0x303c50, 0x3a4260, 0x4a4a90][i], emissiveIntensity: 0.55 });
    const c = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, h, 32, 1, true), m);
    c.position.y = y0 + h / 2; c.receiveShadow = true; g.add(c);
    // zone band
    const band = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.25, 6, 40), new THREE.MeshStandardMaterial({ color: 0x222831, metalness: 0.7, roughness: 0.4 }));
    band.rotation.x = Math.PI / 2; band.position.y = y0; g.add(band);
  });
  // clock faces in Tick Tock Tower
  const cy = (zoneY[2] + zoneY[3]) / 2;
  g.userData.clockHands = [];
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * Math.PI * 2 + 0.4;
    const face = new THREE.Group(); face.position.set(Math.cos(a) * 4.45, cy + (k % 2) * 14 - 7, Math.sin(a) * 4.45); face.lookAt(Math.cos(a) * 20, face.position.y, Math.sin(a) * 20);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(3, 40), new THREE.MeshStandardMaterial({ color: 0xfff6dc, roughness: 0.5, emissive: 0x332a10 })); face.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3, 0.18, 6, 40), new THREE.MeshStandardMaterial({ color: 0xc89a3a, metalness: 0.8, roughness: 0.3 })); face.add(rim);
    for (let i = 0; i < 12; i++) { const tick = new THREE.Mesh(TICK_GEO, TICK_MAT); const b = i / 12 * Math.PI * 2; tick.position.set(Math.cos(b) * 2.55, Math.sin(b) * 2.55, 0.03); tick.rotation.z = b + Math.PI / 2; face.add(tick); }
    const hm = new THREE.MeshBasicMaterial({ color: 0x1c1a24 });
    const hold = new THREE.Group(); hold.userData.keep = true; face.add(hold);
    const hh = new THREE.Group(), mh = new THREE.Group();
    const hb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.05), hm); hb.position.y = 0.7; hh.add(hb);
    const mb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 0.05), hm); mb.position.y = 1.1; mh.add(mb);
    hh.position.z = 0.06; mh.position.z = 0.08; hold.add(hh); hold.add(mh);
    g.userData.clockHands.push([hh, mh]);
    g.add(face);
  }
  // beacon light at the top
  const cap = new THREE.Mesh(new THREE.ConeGeometry(4.6, 6, 32), new THREE.MeshStandardMaterial({ color: 0xdfe6ff, metalness: 0.6, roughness: 0.3 }));
  cap.position.y = topY + 9; g.add(cap);
  bake(g, { tint: true });
  return g;
}

// Cloud billboards: one instanced draw call per layer (was one sprite draw call per puff)
export function makeClouds(y0, y1, count = 60) {
  const r = rnd(99);
  const [c, cx] = canvas(128, 128);
  const gr = cx.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(240,244,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog]);
  uniforms.map = { value: t }; uniforms.color = { value: new THREE.Color(0xdfe6f5) }; uniforms.opacity = { value: 0.85 };
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, uniforms,
    vertexShader: `varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec2 sc = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        mvPosition.xy += position.xy * sc;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 color; uniform float opacity; varying vec2 vUv;
      #include <fog_pars_fragment>
      void main() {
        vec4 tx = texture2D(map, vUv);
        gl_FragColor = vec4(color * tx.rgb, tx.a * opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, count);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sv = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2, d = 25 + r() * 160;
    p.set(Math.cos(a) * d, y0 + r() * (y1 - y0), Math.sin(a) * d); const sc = 18 + r() * 40; sv.set(sc, sc * 0.5, 1);
    M.compose(p, q, sv); mesh.setMatrixAt(i, M);
  }
  mesh.instanceMatrix.needsUpdate = true; mesh.frustumCulled = false; mesh.userData.full = count;
  return mesh;
}

export function makePlanet() {
  const g = new THREE.Group();
  const [c, cx] = canvas(512, 256);
  const gr = cx.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#3a6bd8'); gr.addColorStop(0.5, '#4fb0e8'); gr.addColorStop(1, '#2a4fa8'); cx.fillStyle = gr; cx.fillRect(0, 0, 512, 256);
  const r = rnd(7); for (let i = 0; i < 60; i++) { cx.fillStyle = r() < 0.5 ? 'rgba(90,170,80,.7)' : 'rgba(255,255,255,.35)'; cx.beginPath(); cx.ellipse(r() * 512, 40 + r() * 176, 20 + r() * 50, 6 + r() * 16, 0, 0, 7); cx.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const p = new THREE.Mesh(new THREE.SphereGeometry(160, 40, 24), new THREE.MeshBasicMaterial({ map: t, fog: false }));
  g.add(p);
  const ring = new THREE.Mesh(new THREE.RingGeometry(200, 260, 64), new THREE.MeshBasicMaterial({ color: 0xc9b8ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, fog: false }));
  ring.rotation.x = Math.PI / 2.4; g.add(ring);
  return g;
}

// --- chain renderer ---------------------------------------------------------------
export class ChainView {
  constructor(scene, maxLinks = 140) {
    const geo = new THREE.TorusGeometry(0.075, 0.024, 6, 12); geo.scale(1, 1.45, 1);
    const m = new THREE.MeshStandardMaterial({ color: 0xb8c0cc, metalness: 0.85, roughness: 0.3 });
    this.mesh = new THREE.InstancedMesh(geo, m, maxLinks); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    this.mesh.count = 0; this.max = maxLinks; scene.add(this.mesh);
    this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.q2 = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.up = new THREE.Vector3(0, 1, 0); this.d = new THREE.Vector3();
    this.col = new THREE.Color();
  }
  update(links, alpha = 1) {
    let k = 0; const step = 0.15;
    const ip = this.ip || (this.ip = new Float32Array(64 * 3));
    for (const L of links) {
      const n = L.n, P = L.p, Q = L.q || L.p, p = ip;
      for (let i = 0; i < (n + 1) * 3; i++) p[i] = Q[i] + (P[i] - Q[i]) * alpha;
      let acc = 0, idx = 0;
      // walk the polyline placing links every `step` meters
      for (let i = 0; i < n && k < this.max; i++) {
        const a = i * 3, b = a + 3;
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const len = Math.hypot(dx, dy, dz); if (len < 1e-5) continue;
        this.d.set(dx / len, dy / len, dz / len);
        let t = acc;
        while (t < len && k < this.max) {
          this.v.set(p[a] + dx * t / len, p[a + 1] + dy * t / len, p[a + 2] + dz * t / len);
          this.q.setFromUnitVectors(this.up, this.d);
          if (idx % 2) { this.q2.setFromAxisAngle(this.up, Math.PI / 2); this.q.multiply(this.q2); }
          this.M.compose(this.v, this.q, this.s); this.mesh.setMatrixAt(k++, this.M); idx++;
          t += step;
        }
        acc = t - len;
      }
    }
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// --- particles ------------------------------------------------------------------------
function mv3(arr, i, j) { arr[i * 3] = arr[j * 3]; arr[i * 3 + 1] = arr[j * 3 + 1]; arr[i * 3 + 2] = arr[j * 3 + 2]; }
const PART_ATTRS = [['position', 3], ['color', 3], ['size', 1], ['alpha', 1]];
export class Particles {
  constructor(scene, max = 1500) {
    this.max = max; this.n = 0; this.density = 1;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.age = new Float32Array(max); this.size = new Float32Array(max); this.grav = new Float32Array(max); this.alpha = new Float32Array(max); this.drag = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { scale: { value: 600 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vc; varying float va; uniform float scale;
        void main(){ vc = color; va = alpha; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = size*scale/-mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vc; varying float va; void main(){ vec2 d = gl_PointCoord-0.5; float r = dot(d,d); if (r>0.25) discard; gl_FragColor = vec4(vc, va*smoothstep(0.25,0.08,r)); }`,
    });
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; this.geo = g; this.mat = m;
    scene.add(this.pts);
  }
  emit(x, y, z, vx, vy, vz, color, life = 0.8, size = 0.3, grav = 0, drag = 1.5) {
    let i = this.n < this.max ? this.n++ : (Math.random() * this.max) | 0;
    const k = i * 3; this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z; this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    const c = typeof color === 'number' ? color : 0xffffff; this.col[k] = (c >> 16 & 255) / 255; this.col[k + 1] = (c >> 8 & 255) / 255; this.col[k + 2] = (c & 255) / 255;
    this.life[i] = life; this.age[i] = 0; this.size[i] = size; this.grav[i] = grav; this.drag[i] = drag; this.alpha[i] = 1;
  }
  burst(x, y, z, n, color, spd = 3, life = 0.8, size = 0.3, grav = 0, up = 0) {
    n = Math.max(1, Math.round(n * this.density));
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = Math.random() * 2 - 1, s = spd * (0.4 + Math.random() * 0.6); const c = Array.isArray(color) ? color[(Math.random() * color.length) | 0] : color; this.emit(x, y, z, Math.cos(a) * s * Math.sqrt(1 - e * e), e * s + up, Math.sin(a) * s * Math.sqrt(1 - e * e), c, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), grav); }
  }
  dust(x, y, z, n = 10, color = 0xd8d0c0, spd = 2.2) {
    n = Math.max(1, Math.round(n * this.density));
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = spd * (0.5 + Math.random() * 0.5); this.emit(x + Math.cos(a) * 0.3, y + 0.08, z + Math.sin(a) * 0.3, Math.cos(a) * s, 0.4 + Math.random() * 0.8, Math.sin(a) * s, color, 0.5 + Math.random() * 0.4, 0.35 + Math.random() * 0.3, -1, 4); }
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        const j = --this.n; if (i !== j) { mv3(this.pos, i, j); mv3(this.vel, i, j); mv3(this.col, i, j); this.life[i] = this.life[j]; this.age[i] = this.age[j]; this.size[i] = this.size[j]; this.grav[i] = this.grav[j]; this.drag[i] = this.drag[j]; }
        continue;
      }
      const k = i * 3, d = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= d; this.vel[k + 1] = this.vel[k + 1] * d - this.grav[i] * dt; this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const u = this.age[i] / this.life[i]; this.alpha[i] = u < 0.1 ? u / 0.1 : 1 - (u - 0.1) / 0.9;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    this.pts.visible = this.n > 0;
    // only upload what is alive
    const A = this.geo.attributes, n = this.n;
    for (const [a, w] of PART_ATTRS) { const at = A[a]; at.clearUpdateRanges(); if (n) { at.addUpdateRange(0, n * w); at.needsUpdate = true; } }
  }
}
