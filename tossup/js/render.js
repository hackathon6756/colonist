// Toss Up renderer: arenas, squishy Dumplings, effects. Reads plain "view" objects so the
// host and online clients draw exactly the same way.
import * as THREE from './three.module.min.js';
import { MAPS, buildMap } from './maps.js';
import { World } from './physics.js';

export const PALETTE = [['Tomato', '#ff5d4f'], ['Tangerine', '#ff9a3c'], ['Lemon', '#ffd23f'], ['Lime', '#8fd14f'], ['Mint', '#3ed6a8'], ['Sky', '#4fc3ff'],
  ['Blueberry', '#5a6bff'], ['Grape', '#a05cff'], ['Bubblegum', '#ff6fc8'], ['Coral', '#ff9a8a'], ['Slate', '#8191aa'], ['Cocoa', '#a8724e']];
export const HATS = [['none', 'No hat'], ['beanie', 'Beanie'], ['cap', 'Cap'], ['crown', 'Crown'], ['cone', 'Traffic cone'], ['chef', 'Chef hat'],
  ['prop', 'Propeller cap'], ['party', 'Party hat'], ['top', 'Top hat'], ['horns', 'Horns'], ['phones', 'Headphones'], ['bucket', 'Bucket hat']];
export const FACES = [['smile', 'Smiley'], ['grump', 'Grumpy'], ['derp', 'Derp'], ['shades', 'Shades'], ['wink', 'Wink'], ['shook', 'Shook'], ['sleepy', 'Sleepy'], ['cat', 'Cat']];

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------------- textures ----------------
const texCache = {};
function canvasTex(key, w, h, draw, opts = {}) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat !== false) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  texCache[key] = t;
  return t;
}
function noise(g, w, h, a, n = 900) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3); } }
function planks(g, w, h, base, line, n = 4, vertical = false) {
  g.fillStyle = base; g.fillRect(0, 0, w, h); noise(g, w, h, 0.08);
  g.strokeStyle = line; g.lineWidth = 3;
  for (let i = 0; i <= n; i++) { const p = i * (vertical ? w : h) / n; g.beginPath(); if (vertical) { g.moveTo(p, 0); g.lineTo(p, h); } else { g.moveTo(0, p); g.lineTo(w, p); } g.stroke(); }
  g.globalAlpha = 0.15; for (let i = 0; i < 18; i++) { g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + rnd(-6, 6), w * 0.6, y + rnd(-6, 6), w, y); g.stroke(); } g.globalAlpha = 1;
}
const TEX = {
  gravel: () => canvasTex('gravel', 128, 128, (g, w, h) => { g.fillStyle = '#8e8a93'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.25, 1600); }),
  roof2: () => canvasTex('roof2', 128, 128, (g, w, h) => { g.fillStyle = '#5f8f7e'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.12, 900); g.strokeStyle = '#ffffff22'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2); }),
  brick: () => canvasTex('brick', 128, 128, (g, w, h) => { g.fillStyle = '#c9b8a8'; g.fillRect(0, 0, w, h); for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) { g.fillStyle = `hsl(${8 + Math.random() * 10},${45 + Math.random() * 15}%,${38 + Math.random() * 10}%)`; g.fillRect(c * 40 + (r % 2) * 20 + 2, r * 16 + 2, 36, 12); } }),
  darkbrick: () => canvasTex('darkbrick', 128, 128, (g, w, h) => { g.fillStyle = '#2a1a16'; g.fillRect(0, 0, w, h); for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) { g.fillStyle = `hsl(${10 + Math.random() * 8},${40 + Math.random() * 15}%,${24 + Math.random() * 10}%)`; g.fillRect(c * 40 + (r % 2) * 20 + 2, r * 16 + 2, 36, 12); } }),
  metal: () => canvasTex('metal', 128, 128, (g, w, h) => { g.fillStyle = '#c9ced6'; g.fillRect(0, 0, w, h); g.fillStyle = '#9aa3ad'; for (let i = 0; i < 8; i++) g.fillRect(8, 10 + i * 14, w - 16, 5); noise(g, w, h, 0.06); }),
  wood: () => canvasTex('wood', 128, 128, (g, w, h) => planks(g, w, h, '#b07a4a', '#6e4526', 4)),
  wood2: () => canvasTex('wood2', 128, 128, (g, w, h) => planks(g, w, h, '#9a6a40', '#5a3a1e', 5, true)),
  crate: () => canvasTex('crate', 128, 128, (g, w, h) => { planks(g, w, h, '#c08a52', '#7a5230', 4); g.strokeStyle = '#7a5230'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10); g.beginPath(); g.moveTo(8, 8); g.lineTo(w - 8, h - 8); g.stroke(); }),
  corr: () => canvasTex('corr', 128, 128, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#dcdcdc' : '#f4f4f4'; g.fillRect(i * 8, 0, 8, h); } noise(g, w, h, 0.07); }),
  stripes: () => canvasTex('stripes', 64, 128, (g, w, h) => { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f4f1ea' : '#d8342c'; g.fillRect(0, i * 32, w, 32); } }),
  marble: () => canvasTex('marble', 256, 256, (g, w, h) => { g.fillStyle = '#f2eee8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9c0b4'; g.globalAlpha = 0.5; for (let i = 0; i < 14; i++) { g.lineWidth = rnd(0.5, 2.5); g.beginPath(); let x = rnd(0, w), y = 0; g.moveTo(x, y); while (y < h) { x += rnd(-14, 14); y += rnd(8, 24); g.lineTo(x, y); } g.stroke(); } g.globalAlpha = 1; }),
  belt: () => canvasTex('belt', 128, 128, (g, w, h) => { g.fillStyle = '#2b2b30'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4a4a52'; g.lineWidth = 10; for (let i = 0; i < 2; i++) { g.beginPath(); g.moveTo(i * 64 + 10, 10); g.lineTo(i * 64 + 40, 64); g.lineTo(i * 64 + 10, 118); g.stroke(); } }),
  hazard: () => canvasTex('hazard', 128, 32, (g, w, h) => { g.fillStyle = '#ffc928'; g.fillRect(0, 0, w, h); g.fillStyle = '#222'; for (let i = -2; i < 10; i++) { g.beginPath(); g.moveTo(i * 20, 0); g.lineTo(i * 20 + 10, 0); g.lineTo(i * 20 - 6, h); g.lineTo(i * 20 - 16, h); g.fill(); } }),
  grass: () => canvasTex('grass', 128, 128, (g, w, h) => { g.fillStyle = '#6cc24a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { g.fillStyle = `hsl(${95 + Math.random() * 20},55%,${38 + Math.random() * 18}%)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 4); } }),
  dirt: () => canvasTex('dirt', 128, 128, (g, w, h) => { g.fillStyle = '#8a5a3a'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.25, 1200); g.fillStyle = '#6cc24a'; g.fillRect(0, 0, w, 10); }),
  snow: () => canvasTex('snow', 128, 128, (g, w, h) => { g.fillStyle = '#f4f8ff'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.05, 600); }),
  wicker: () => canvasTex('wicker', 128, 128, (g, w, h) => { g.fillStyle = '#b8894e'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 16) { g.fillStyle = ((x / 16 + y / 8) % 2) ? '#d4a666' : '#9c7040'; g.fillRect(x + 1, y + 1, 14, 6); } }),
  water: () => canvasTex('water', 256, 256, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffffff'; g.globalAlpha = 1; for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(160,210,255,${rnd(0.3, 0.8)})`; g.lineWidth = rnd(1, 3); const x = rnd(0, w), y = rnd(0, h); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 10, y - 4, x + 22, y); g.stroke(); } }),
  gear: () => canvasTex('gear', 256, 256, (g, w, h) => { g.fillStyle = '#8b8f96'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.12, 1500); g.fillStyle = '#6b6f76'; g.beginPath(); g.arc(128, 128, 118, 0, TAU); g.arc(128, 128, 100, 0, TAU, true); g.fill(); for (let i = 0; i < 6; i++) { g.save(); g.translate(128, 128); g.rotate(i * TAU / 6); g.fillStyle = '#5a5e64'; g.fillRect(-10, 24, 20, 78); g.restore(); } g.fillStyle = '#ffc928'; for (let i = 0; i < 12; i++) { const a = i * TAU / 12; g.beginPath(); g.arc(128 + Math.cos(a) * 109, 128 + Math.sin(a) * 109, 4, 0, TAU); g.fill(); } }, { repeat: false }),
};
function signTex(text, bg, fg) {
  return canvasTex('sign' + text, 512, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = '900 52px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 3);
    g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
  }, { repeat: false });
}

const matCache = {};
function M(key, o) {
  if (matCache[key]) return matCache[key];
  return (matCache[key] = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, ...o }));
}
function matsFor(kind, color, shape) {
  switch (kind) {
    case 'roof': return M('roof', { map: TEX.gravel() });
    case 'roof2': return M('roof2', { map: TEX.roof2() });
    case 'brick': return M('brick', { map: TEX.brick() });
    case 'ac': return M('ac', { map: TEX.metal(), metalness: 0.2, roughness: 0.5 });
    case 'tank': return M('tank', { map: TEX.wood2() });
    case 'gondola': { const side = M('gondS', { map: TEX.hazard() }); const top = M('gondT', { color: '#d9a62a', map: TEX.metal(), metalness: 0.3 }); return [side, side, top, top, side, side]; }
    case 'sign': { const ad = M('signAd', { map: signTex('DUMPLING INSURANCE', '#ff4f9a', '#fff7d6'), emissive: '#ff4f9a', emissiveIntensity: 0.25 }); const fr = M('signF', { color: '#3a3a44' }); return [fr, fr, fr, fr, ad, ad]; }
    case 'container': return new THREE.MeshStandardMaterial({ map: TEX.corr(), color, roughness: 0.6, metalness: 0.15 });
    case 'lamproom': return [M('lampS', { color: '#fff6c8', emissive: '#ffd56a', emissiveIntensity: 0.9, transparent: true, opacity: 0.7, roughness: 0.1 }), M('lampT', { color: '#3a3a44' }), M('lampT', {})];
    case 'deck': case 'plank': case 'bridge': return M('wood', { map: TEX.wood() });
    case 'post': return M('post', { color: '#5a3a22' });
    case 'rail': return M('rail', { color: '#f4f1ea', roughness: 0.4 });
    case 'counter': return M('counter', { map: TEX.marble(), roughness: 0.35 });
    case 'belt': { const b = new THREE.MeshStandardMaterial({ map: TEX.belt().clone(), roughness: 0.9 }); b.map.needsUpdate = true; b.userData.belt = shape.belt; return [M('beltS', { color: '#55565e', metalness: 0.3 }), M('beltS', {}), b, b, M('beltS', {}), M('beltS', {})]; }
    case 'oven': return M('oven', { map: TEX.darkbrick() });
    case 'ovenfloor': return M('ovenfloor', { color: '#2a1f1c' });
    case 'pin': return M('pin', { color: '#d9a46a', roughness: 0.6 });
    case 'can': return [M('canS', { map: signTex('TOMATO', '#d8342c', '#fff2c8'), roughness: 0.4, metalness: 0.2 }), M('canT', { color: '#c9ced6', metalness: 0.6, roughness: 0.3 }), M('canT', {})];
    case 'flour': return M('flour', { color: '#f1ead8' });
    case 'shaker': return M('shaker', { color: '#e8e8ee', roughness: 0.2, metalness: 0.3 });
    case 'crate': return M('crate', { map: TEX.crate() });
    case 'gear': return [M('gearS', { color: '#6f737a', metalness: 0.5, roughness: 0.45 }), M('gearT', { map: TEX.gear(), metalness: 0.4, roughness: 0.5 }), M('gearS', {})];
    case 'tooth': return M('tooth', { color: '#80858c', metalness: 0.5, roughness: 0.45 });
    case 'axle': return M('axle', { color: '#3a3d42', metalness: 0.6, roughness: 0.35 });
    case 'sweeper': return M('sweeper', { map: TEX.hazard() });
    case 'tile': return [M('tileS', { map: TEX.dirt() }), M('tileT', { map: TEX.grass() }), M('tileB', { color: '#5a3a24' })];
    case 'trunk': return M('trunk', { color: '#8a6038' });
    case 'snowdeck': { const s = M('snowT', { map: TEX.snow() }); const w = M('snowS', { map: TEX.wood() }); return [w, w, s, w, w, w]; }
    case 'hut': return M('hut', { color: '#c9433a' });
    case 'rope': return M('rope', { color: '#c8a46a' });
    case 'chair': case 'chairback': return M('chair', { color: '#3a6fd8', metalness: 0.3, roughness: 0.5 });
    case 'basket': case 'wicker': return M('wicker', { map: TEX.wicker() });
    default: return M('stone', { color: color || '#a0a0a0' });
  }
}
function boxGeo(w, h, d, ts = 2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / ts, uv.getY(i) * dims[f][1] / ts); }
  return g;
}

// ---------------- arenas ----------------
function skyTex(a, b) {
  return canvasTex('sky' + a + b, 4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, { repeat: false });
}

export function buildArena(idx) {
  const def = MAPS[idx];
  const inst = buildMap(idx);
  const group = new THREE.Group();
  const movers = [];
  const anims = [];      // per-frame decor animation callbacks (t, dt)
  for (const s of inst.shapes) {
    if (s.kill) continue;
    let mesh;
    if (s.type === 'box') {
      const ts = s.kind === 'container' ? 2.5 : 2;
      const geo = s.kind === 'sign' ? new THREE.BoxGeometry(s.h[0] * 2, s.h[1] * 2, s.h[2] * 2) : boxGeo(s.h[0] * 2, s.h[1] * 2, s.h[2] * 2, ts);
      mesh = new THREE.Mesh(geo, matsFor(s.kind, s.color, s));
    } else {
      const segs = s.kind === 'tile' ? 6 : s.kind === 'shaker' ? 16 : 32;
      const geo = new THREE.CylinderGeometry(s.h[0], s.h[0], s.h[1] * 2, segs);
      if (s.kind === 'tower') { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 2.5); }
      mesh = new THREE.Mesh(geo, matsFor(s.kind, s.color, s));
      if (s.kind === 'tile') mesh.scale.set(1.03, 1, 1.03);
    }
    mesh.castShadow = s.kind !== 'tile' && s.kind !== 'counter';
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    setXf(mesh, s);
    group.add(mesh);
    const ent = { s, mesh, fall: 0, base: mesh.position.clone() };
    if (s.anim || s.data.crumble) movers.push(ent);
    if (s.kind === 'belt') anims.push((t) => { const m = mesh.material[2]; m.map.offset.x = -t * s.belt[0] / 2; });
    if (s.kind === 'pin') anims.push((t) => { mesh.matrix.multiply(_m4.makeRotationY(-s.p[0] / 0.55)); });
    if (s.data.chair) { // hanger rod rides along
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3, 6), M('rod', { color: '#333' }));
      rod.position.set(0, 1.5, 0); rod.matrixAutoUpdate = true; mesh.add(rod);
    }
  }
  decorate(def, inst, group, anims, movers);
  // identical moving pieces (crumbling tiles, gear teeth) share one instanced mesh: 3 draws instead of 57
  const byKey = {};
  for (const e of movers) if (e.s.kind === 'tile' || e.s.kind === 'tooth') (byKey[e.s.kind + e.s.h.join()] ||= []).push(e);
  const ims = [];
  for (const list of Object.values(byKey)) {
    if (list.length < 3) continue;
    const m0 = list[0].mesh, im = new THREE.InstancedMesh(m0.geometry, m0.material, list.length);
    im.castShadow = m0.castShadow; im.receiveShadow = true; im.frustumCulled = false;
    list.forEach((e, i) => { e.im = im; e.ii = i; group.remove(e.mesh); });
    group.add(im); ims.push(im);
  }
  const sync = () => {
    for (const e of movers) if (e.im) e.im.setMatrixAt(e.ii, e.mesh.visible ? e.mesh.matrix : ZERO_M);
    for (const im of ims) im.instanceMatrix.needsUpdate = true;
  };
  sync();
  return { def, inst, group, movers, anims, sync };
}
const _m4 = new THREE.Matrix4(), ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
function setXf(mesh, s) {
  const m = s.m;
  mesh.matrix.set(m[0], m[1], m[2], s.p[0], m[3], m[4], m[5], s.p[1], m[6], m[7], m[8], s.p[2], 0, 0, 0, 1);
  mesh.matrixWorldNeedsUpdate = true;
}

// Bake every static mesh of an arena into one mesh per material (draw calls drop from hundreds
// to a couple dozen). Moving, animated or fading meshes are left alone. Far scenery is kept in
// separate buckets so the Low preset can hide it (draw distance).
const FAR_R = 38;
export function mergeStatic(group, skip) {
  group.updateMatrixWorld(true);
  const victims = [];
  group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o === group) return;
    for (let q = o; q && q !== group; q = q.parent) if (skip.has(q) || q.userData.dyn) return;
    victims.push(o);
  });
  const buckets = new Map();
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), sph = new THREE.Sphere();
  for (const o of victims) {
    const geo = o.geometry, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, idx = geo.index;
    if (!pos || !nor) continue;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    sph.copy(geo.boundingSphere).applyMatrix4(o.matrixWorld);
    const far = Math.hypot(sph.center.x, sph.center.z) - sph.radius > FAR_R;
    const parts = Array.isArray(o.material) && geo.groups.length ? geo.groups.map(gr => [gr.start, gr.count, mats[gr.materialIndex]]) : [[0, idx ? idx.count : pos.count, mats[0]]];
    const flip = o.matrixWorld.determinant() < 0;
    nm.getNormalMatrix(o.matrixWorld);
    for (const [start, count, mat] of parts) {
      if (!mat) continue;
      const key = mat.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '') + (far ? 'f' : '');
      let b = buckets.get(key);
      if (!b) buckets.set(key, b = { mat, cast: o.castShadow, recv: o.receiveShadow, far, P: [], N: [], U: [] });
      const end = Math.min(start + count, idx ? idx.count : pos.count);
      for (let k = start; k + 2 < end; k += 3) {
        const tri = flip ? [k, k + 2, k + 1] : [k, k + 1, k + 2];
        for (const t of tri) {
          const i = idx ? idx.getX(t) : t;
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); b.P.push(v.x, v.y, v.z);
          v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); b.N.push(v.x, v.y, v.z);
          if (uv) b.U.push(uv.getX(i), uv.getY(i)); else b.U.push(0, 0);
        }
      }
    }
  }
  for (const o of victims) o.parent.remove(o);
  const out = [];
  for (const b of buckets.values()) {
    if (!b.P.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.U, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, b.mat);
    m.castShadow = b.cast; m.receiveShadow = b.recv; m.userData.far = b.far; m.userData.merged = true;
    m.matrixAutoUpdate = false;
    group.add(m); out.push(m);
  }
  return { before: victims.length, after: out.length, meshes: out };
}

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function decorate(def, inst, g, anims) {
  const R = rng(def.id.length * 977 + 13);
  const add = (geo, mat, x, y, z, o = {}) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (o.ry) m.rotation.y = o.ry; if (o.rx) m.rotation.x = o.rx; if (o.rz) m.rotation.z = o.rz; if (o.s) m.scale.setScalar(o.s); if (o.shadow) m.castShadow = true; m.receiveShadow = !!o.recv; g.add(m); return m; };
  const water = (y, color, size = 300) => {
    const t = TEX.water().clone(); t.needsUpdate = true; t.repeat.set(size / 8, size / 8);
    const m = add(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color, map: t, transparent: true, opacity: 0.92, roughness: 0.15, metalness: 0.1 }), 0, y, 0, { rx: -Math.PI / 2, recv: true });
    m.userData.dyn = true;
    anims.push((tt) => { t.offset.set(tt * 0.02, tt * 0.013); if (inst.water) m.position.y = inst.water(tt) + Math.sin(tt * 1.3) * 0.04; });
    return m;
  };
  const clouds = (n, y0, y1, r0, r1, col = '#ffffff') => {
    const mat = M('cloud' + col, { color: col, roughness: 1, transparent: true, opacity: 0.95 });
    for (let i = 0; i < n; i++) {
      const a = R() * TAU, d = rnd(r0, r1), cx = Math.cos(a) * d, cz = Math.sin(a) * d, cy = y0 + R() * (y1 - y0);
      const cg = new THREE.Group(); cg.position.set(cx, cy, cz);
      for (let k = 0; k < 5; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(rnd(1.5, 3), 10, 8), mat); s.position.set(rnd(-3, 3), rnd(-0.5, 1), rnd(-2, 2)); s.scale.y = 0.7; cg.add(s); }
      g.add(cg); // static, so the whole cloud bank merges into a single draw call
    }
  };
  const trees = (pts, snow) => {
    const tm = M('pine', { color: snow ? '#2f6b4a' : '#3d8a4a' }), sm = M('pinesnow', { color: '#f4f8ff' }), trunk = M('trunk2', { color: '#6a4426' });
    for (const [x, y, z, s] of pts) {
      add(new THREE.CylinderGeometry(0.15 * s, 0.2 * s, 0.8 * s, 6), trunk, x, y + 0.4 * s, z);
      for (let k = 0; k < 3; k++) add(new THREE.ConeGeometry((1.2 - k * 0.3) * s, 1.4 * s, 8), k === 2 && snow ? sm : tm, x, y + (1.1 + k * 0.75) * s, z, { shadow: true });
    }
  };
  switch (def.id) {
    case 'rooftop': {
      const win = canvasTex('windows', 64, 128, (c, w, h) => { c.fillStyle = '#2a2440'; c.fillRect(0, 0, w, h); for (let y = 6; y < h; y += 16) for (let x = 6; x < w; x += 16) { c.fillStyle = Math.random() < 0.45 ? `hsl(${40 + Math.random() * 20},90%,${60 + Math.random() * 20}%)` : '#1a1630'; c.fillRect(x, y, 8, 10); } });
      const bm = new THREE.MeshStandardMaterial({ map: win, emissiveMap: win, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.9 });
      const tall = (x, z, w, d, top) => { const h = top + 40; const geo = boxGeo(w, h, d, 3); const m = add(geo, bm, x, top - h / 2, z); return m; };
      tall(-6, 0, 9.8, 11.8, -1.02); tall(7, 0, 7.8, 11.8, -0.52);
      for (let i = 0; i < 44; i++) {
        const a = R() * TAU, d = rnd(16, 55), x = Math.cos(a) * d, z = Math.sin(a) * d - 8;
        if (Math.abs(x) < 13 && Math.abs(z) < 9) continue;
        tall(x, z, rnd(4, 9), rnd(4, 9), rnd(-25, z < -15 ? 14 : -3));
      }
      add(new THREE.PlaneGeometry(400, 400), M('street', { color: '#1e1a2a' }), 0, -40, 0, { rx: -Math.PI / 2 });
      const neon = add(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ map: signTex('NO YEETING', '#12051f', '#5dfcff'), transparent: true }), -4, 9, -26);
      anims.push(t => { neon.material.opacity = 0.75 + 0.25 * Math.sin(t * 9) * (Math.sin(t * 1.3) > 0.8 ? 1 : 0.1); });
      // gondola cables
      const cm = M('cable', { color: '#222' });
      const gond = inst.shapes.find(s => s.kind === 'gondola');
      for (const dx of [-1.6, 1.6]) { const c = add(new THREE.CylinderGeometry(0.03, 0.03, 12, 4), cm, 1 + dx, 6, 0); c.userData.dyn = true; anims.push(() => { c.position.z = gond.p[2]; }); }
      break;
    }
    case 'freight': {
      water(-3.8, '#2b7fb5');
      const cols = ['#c8432f', '#2f6fc8', '#2f9e6b', '#e0a030', '#8a4fc8', '#d8d0c0'];
      for (let i = 0; i < 26; i++) {
        const side = i % 2 ? 1 : -1, x = side * rnd(15, 40), z = rnd(-30, 10), stack = 1 + Math.floor(R() * 3);
        for (let k = 0; k < stack; k++) add(boxGeo(6, 2.6, 2.5, 2.5), (c => M('cont' + c, { map: TEX.corr(), color: c }))(cols[Math.floor(R() * cols.length)]), x, -2.5 + 1.3 + k * 2.6, z, { ry: R() < 0.5 ? 0 : Math.PI / 2 });
      }
      add(new THREE.BoxGeometry(200, 1.5, 30), M('dock', { color: '#7f8790' }), 0, -3.2, -40);
      const yel = M('crane', { color: '#f2b134', metalness: 0.3, roughness: 0.5 });
      for (const x of [-12, 12]) { add(new THREE.BoxGeometry(1, 22, 1), yel, x, 7, -14); }
      add(new THREE.BoxGeometry(26, 1.4, 1.4), yel, 0, 17.5, -14);
      add(new THREE.BoxGeometry(1.2, 1.2, 30), yel, 0, 17.5, -8, {});
      break;
    }
    case 'lighthouse': {
      water(-9, '#1e3d52');
      const rock = M('rock', { color: '#4a4f55', roughness: 1 });
      for (let i = 0; i < 16; i++) { const a = R() * TAU, d = rnd(4, 14); add(new THREE.DodecahedronGeometry(rnd(1.5, 4), 0), rock, Math.cos(a) * d, -9 + rnd(-1, 1.5), Math.sin(a) * d, { ry: R() * 6 }); }
      const st = TEX.stripes().clone(); st.needsUpdate = true; st.repeat.set(1, 3);
      add(new THREE.CylinderGeometry(4.4, 5.6, 9, 28), M('lhbody', { map: st }), 0, -4.9, 0);
      add(new THREE.CylinderGeometry(5.6, 6.6, 1.2, 28), M('base', { color: '#bdb6a8' }), 0, -9.6, 0);
      const glass = add(new THREE.CylinderGeometry(1.1, 1.1, 1.6, 16), new THREE.MeshStandardMaterial({ color: '#fff6c0', emissive: '#ffd56a', emissiveIntensity: 1.2 }), 0, 1.4, 0);
      add(new THREE.ConeGeometry(3.0, 1.6, 20), M('lhroof', { color: '#c9302a' }), 0, 3.8, 0);
      add(new THREE.SphereGeometry(0.3, 10, 8), M('lhknob', { color: '#c9302a' }), 0, 4.7, 0);
      const beam = add(new THREE.ConeGeometry(3.5, 30, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }), 0, 1.6, 0);
      beam.geometry.translate(0, -15, 0); beam.geometry.rotateZ(Math.PI / 2); beam.userData.dyn = true;
      anims.push(t => { beam.rotation.y = t * 0.8; glass.material.emissiveIntensity = 1 + 0.3 * Math.sin(t * 3); });
      break;
    }
    case 'pizza': {
      add(new THREE.PlaneGeometry(300, 300), M('floorTile', { map: canvasTex('ftile', 64, 64, (c, w, h) => { c.fillStyle = '#e9e1d2'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8bca8'; c.fillRect(0, 0, 32, 32); c.fillRect(32, 32, 32, 32); }) }), 0, -9, 0, { rx: -Math.PI / 2 });
      const wall = M('wallTile', { map: canvasTex('wtile', 64, 64, (c, w, h) => { c.fillStyle = '#7fc7c0'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.strokeRect(0, 0, 32, 32); c.strokeRect(32, 32, 32, 32); c.strokeRect(32, 0, 32, 32); c.strokeRect(0, 32, 32, 32); }) });
      wall.map.repeat.set(30, 8);
      add(new THREE.PlaneGeometry(120, 30), wall, 0, 6, -16);
      add(new THREE.BoxGeometry(40, 9, 12), M('cab', { color: '#b8875a' }), -2, -5.5, 0);
      // fire inside oven
      const fireMat = new THREE.MeshBasicMaterial({ color: '#ff7a1a', transparent: true, opacity: 0.85 });
      const fires = [];
      for (let i = 0; i < 14; i++) { const f = add(new THREE.ConeGeometry(0.45, 1.4, 6), fireMat, rnd(9.2, 12.8), 0.6, rnd(-4.8, 4.8)); f.userData.dyn = true; fires.push(f); }
      const glow = new THREE.PointLight('#ff7a2a', 30, 14, 1.6); glow.position.set(9, 1.2, 0); glow.userData.extra = true; g.add(glow);
      const mouth = add(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ color: '#ff5a10' }), 0, -50, 0);
      anims.push(t => { fires.forEach((f, i) => { const s = 0.7 + 0.4 * Math.abs(Math.sin(t * 7 + i * 1.7)); f.scale.set(1, s, 1); f.position.y = 0.2 + s * 0.6; }); glow.intensity = 24 + Math.sin(t * 13) * 6; });
      add(new THREE.PlaneGeometry(5.6, 2.4), new THREE.MeshBasicMaterial({ map: signTex('HOT HOT HOT', '#c0281a', '#ffe9a8') }), 7.48, 3.4, 0, { ry: -Math.PI / 2 });
      // giant basil + pepperoni decor on the counter edge
      for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.6, 0.6, 0.05, 20), M('pep', { color: '#b8332a' }), rnd(-9, -6), 0.03, rnd(-5, 5) * (i % 2 ? 1 : -1) * 0.9);
      break;
    }
    case 'pier': {
      water(-2.6, '#2a8fc0');
      const pm = M('pile', { color: '#5a3a22' });
      for (let x = -10.5; x <= 10.5; x += 3) for (const z of [-2, 2]) add(new THREE.CylinderGeometry(0.22, 0.22, 8, 8), pm, x, -4, z);
      for (const z of [-5.6, 5.6]) add(new THREE.CylinderGeometry(0.22, 0.22, 8, 8), pm, 9.2, -4, z);
      add(new THREE.BoxGeometry(200, 2, 60), M('sand', { color: '#f0d9a0' }), 0, -4.5, -70);
      for (let i = 0; i < 5; i++) add(new THREE.ConeGeometry(rnd(8, 16), rnd(10, 20), 7), M('hill', { color: '#8fbf6a', roughness: 1 }), rnd(-60, 60), 0, -80 - rnd(0, 20));
      // lifeguard tower roof
      add(new THREE.ConeGeometry(1.9, 0.9, 4), M('lgroof', { color: '#e8463a' }), 0, 4.6, -0.6, { ry: Math.PI / 4 });
      add(new THREE.PlaneGeometry(2.2, 0.6), new THREE.MeshBasicMaterial({ map: signTex('LIFEGUARD', '#e8463a', '#ffffff') }), 0, 3.6, 0.62);
      break;
    }
    case 'gears': {
      add(new THREE.PlaneGeometry(300, 300), new THREE.MeshBasicMaterial({ color: '#ff6a1a' }), 0, -30, 0, { rx: -Math.PI / 2 });
      const glow = new THREE.PointLight('#ff6a1a', 60, 40, 1.2); glow.position.set(0, -12, 0); glow.userData.extra = true; g.add(glow);
      const pipe = M('pipe', { color: '#5a4a3a', metalness: 0.6, roughness: 0.4 });
      for (let i = 0; i < 10; i++) add(new THREE.CylinderGeometry(0.6, 0.6, 60, 10), pipe, rnd(-40, 40), rnd(-14, 4), -26 - rnd(0, 10), { rz: Math.PI / 2 * (i % 2) });
      const bg = [];
      for (let i = 0; i < 6; i++) { const r = rnd(3, 7); const m = add(new THREE.CylinderGeometry(r, r, 0.8, 24), matsFor('gear'), rnd(-30, 30), rnd(-4, 14), -22 - rnd(0, 8), { rx: Math.PI / 2 }); m.userData.dyn = true; bg.push([m, rnd(-0.5, 0.5)]); }
      anims.push(t => bg.forEach(([m, w]) => { m.rotation.y = t * w; }));
      break;
    }
    case 'island': {
      clouds(26, -14, 4, 12, 60);
      const rockM = M('islandRock', { color: '#8a6a4a', roughness: 1 });
      const cone = add(new THREE.ConeGeometry(5.6, 7, 9), rockM, 0, -4.4, 0, { rx: Math.PI });
      const grassM = M('isleGrass', { color: '#6cc24a' });
      // palm leaves
      const leafM = M('leaf', { color: '#3fae4a', side: THREE.DoubleSide });
      for (let i = 0; i < 6; i++) { const geo = new THREE.ConeGeometry(0.3, 1.3, 4); geo.translate(0, 0.65, 0); const l = add(geo, leafM, 0.3, 1.85, -0.2, { shadow: true }); l.rotation.set(1.25, i * TAU / 6, 0, 'YXZ'); }
      add(new THREE.SphereGeometry(0.16, 8, 6), M('coco', { color: '#6b4a2a' }), 0.45, 1.7, -0.05);
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.7, d = rnd(30, 44); const s = rnd(1.5, 3); add(new THREE.ConeGeometry(3 * s, 4 * s, 8), rockM, Math.cos(a) * d, -2 * s - 2, Math.sin(a) * d, { rx: Math.PI }); add(new THREE.CylinderGeometry(3 * s, 3 * s, 0.6, 8), grassM, Math.cos(a) * d, -2, Math.sin(a) * d); }
      break;
    }
    case 'skilift': {
      const snowM = M('mtn', { color: '#f4f8ff', roughness: 1 }), rockM = M('mtnRock', { color: '#7a8496', roughness: 1 });
      for (let i = 0; i < 9; i++) { const x = rnd(-70, 70), s = rnd(14, 26); add(new THREE.ConeGeometry(s, s * 1.4, 7), i % 3 ? snowM : rockM, x, -14 + s * 0.3, -50 - rnd(0, 30)); }
      add(new THREE.PlaneGeometry(400, 400), M('valley', { color: '#9fb4cc', roughness: 1 }), 0, -18, 0, { rx: -Math.PI / 2 });
      trees([[-12.2, 0, -2.6, 0.7], [-12.4, 0, 2.6, 0.6], [12.3, 0, 2.5, 0.7], [12.4, 0, -0.8, 0.55], [-5, -18, -8, 2], [4, -18, 9, 2.4], [-14, -18, 12, 2.2], [16, -18, -10, 2.6], [0, -18, -14, 3]], true);
      const cab = M('cable', { color: '#222' });
      for (const z of [-4.1, 4.1]) {
        const pts = []; for (let x = -17; x <= 17; x += 1) { const ax = Math.abs(x); pts.push(new THREE.Vector3(x, 3.0 + (ax < 5 ? -1.4 * (1 - (x / 5) ** 2) : 0), z)); }
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.05, 4), cab, 0, 0, 0);
      }
      for (const x of [-15, 15]) { add(new THREE.BoxGeometry(1.2, 6, 10), M('station', { color: '#8a5a3a' }), x * 1.12, 1.5, 0); add(new THREE.CylinderGeometry(4.3, 4.3, 0.4, 24), M('bull', { color: '#555' }), x * 1.12, 3.1, 0); }
      add(new THREE.BoxGeometry(0.6, 22, 0.6), M('pylon', { color: '#6a6f78', metalness: 0.4 }), 0, -9.5, 6.2);
      break;
    }
    case 'balloons': {
      clouds(30, -16, -2, 8, 60);
      const cols = [['#ff5d4f', '#ffd23f'], ['#4fc3ff', '#ffffff'], ['#a05cff', '#8fd14f']];
      def.basketCenters.forEach(([cx, cz], i) => {
        const tex = canvasTex('env' + i, 256, 128, (c, w, h) => { for (let k = 0; k < 12; k++) { c.fillStyle = cols[i][k % 2]; c.fillRect(k * w / 12, 0, w / 12 + 1, h); } });
        const env = add(new THREE.SphereGeometry(2.6, 24, 18), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), cx, 13, cz);
        env.scale.set(1, 1.15, 1);
        const ropes = [];
        for (const [dx, dz] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) {
          const r = add(new THREE.CylinderGeometry(0.03, 0.03, 10.6, 4), M('rope2', { color: '#6a4a2a' }), cx + dx * 0.8, 5.9, cz + dz * 0.8);
          r.rotation.set(dz * 0.04, 0, -dx * 0.04); ropes.push(r);
        }
        const burner = add(new THREE.CylinderGeometry(0.35, 0.25, 0.4, 10), M('burner', { color: '#333', metalness: 0.7 }), cx, 3.4, cz);
        const flame = add(new THREE.ConeGeometry(0.3, 1.2, 8), new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true, opacity: 0.85 }), cx, 4.2, cz);
        const hatch = add(new THREE.CylinderGeometry(0.95, 0.95, 0.04, 24), new THREE.MeshStandardMaterial({ color: '#555', emissive: '#ff4020', emissiveIntensity: 0 }), cx, 0.02, cz);
        for (const o of [env, burner, flame, hatch, ...ropes]) o.userData.dyn = true;
        hatch.receiveShadow = true;
        anims.push(t => {
          const y = 0.3 * Math.sin(t * TAU / 7 + i * 2.1);
          env.position.y = 13 + y; burner.position.y = 3.4 + y; flame.position.y = 4.2 + y; ropes.forEach(r => r.position.y = 5.9 + y);
          const st = def.hatch(t, i);
          hatch.position.y = 0.02 + y + (st === 2 ? 0.25 : 0);
          hatch.material.emissiveIntensity = st === 1 ? 0.6 + 0.6 * Math.sin(t * 25) : st === 2 ? 1.5 : 0;
          flame.scale.set(1, (st === 2 ? 2.2 : 1) * (0.8 + 0.3 * Math.sin(t * 17 + i)), 1);
        });
      });
      break;
    }
  }
}

// ---------------- Dumplings ----------------
function drawFace(g, w, h, face, ko, color) {
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  // soft belly shading
  const cx = w * 0.25, cy = h * 0.53;
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.translate(cx, cy); g.scale(1.75, 1.6); g.translate(-cx, -cy);
  const ink = '#1d1420';
  const eye = (x, y, r) => { g.fillStyle = ink; g.beginPath(); g.ellipse(x, y, r * 0.8, r, 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x - r * 0.25, y - r * 0.35, r * 0.3, 0, TAU); g.fill(); };
  const blush = () => { g.fillStyle = '#ff7a9a66'; g.beginPath(); g.ellipse(cx - 32, cy + 14, 9, 5, 0, 0, TAU); g.ellipse(cx + 32, cy + 14, 9, 5, 0, 0, TAU); g.fill(); };
  if (ko) {
    g.strokeStyle = ink; g.lineWidth = 4;
    for (const s of [-1, 1]) { const x = cx + s * 17, y = cy - 6; g.beginPath(); g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6); g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6); g.stroke(); }
    g.beginPath(); g.moveTo(cx - 12, cy + 16); for (let i = 0; i <= 6; i++) g.lineTo(cx - 12 + i * 4, cy + 16 + (i % 2 ? -3 : 3)); g.stroke();
    return;
  }
  g.strokeStyle = ink; g.lineWidth = 3.5;
  switch (face) {
    case 'grump':
      eye(cx - 16, cy - 4, 6); eye(cx + 16, cy - 4, 6);
      g.beginPath(); g.moveTo(cx - 26, cy - 18); g.lineTo(cx - 8, cy - 12); g.moveTo(cx + 26, cy - 18); g.lineTo(cx + 8, cy - 12); g.stroke();
      g.beginPath(); g.arc(cx, cy + 22, 9, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); break;
    case 'derp':
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx - 16, cy - 6, 10, 0, TAU); g.arc(cx + 17, cy - 3, 6, 0, TAU); g.fill();
      g.fillStyle = ink; g.beginPath(); g.arc(cx - 12, cy - 2, 4, 0, TAU); g.arc(cx + 15, cy - 5, 3, 0, TAU); g.fill();
      g.beginPath(); g.arc(cx, cy + 10, 10, 0.1, Math.PI - 0.1); g.stroke();
      g.fillStyle = '#ff6a8a'; g.beginPath(); g.ellipse(cx + 3, cy + 22, 5, 7, 0, 0, TAU); g.fill(); break;
    case 'shades':
      g.fillStyle = ink; g.beginPath(); g.roundRect(cx - 30, cy - 14, 26, 14, 5); g.roundRect(cx + 4, cy - 14, 26, 14, 5); g.fill(); g.fillRect(cx - 6, cy - 12, 12, 3);
      g.fillStyle = '#ffffff55'; g.fillRect(cx - 26, cy - 12, 6, 3); g.fillRect(cx + 8, cy - 12, 6, 3);
      g.beginPath(); g.moveTo(cx - 8, cy + 14); g.quadraticCurveTo(cx + 4, cy + 20, cx + 12, cy + 10); g.stroke(); break;
    case 'wink':
      eye(cx - 16, cy - 4, 6);
      g.beginPath(); g.arc(cx + 16, cy - 2, 6, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      g.beginPath(); g.arc(cx, cy + 8, 11, 0.15, Math.PI - 0.15); g.stroke(); blush(); break;
    case 'shook':
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx - 15, cy - 5, 9, 0, TAU); g.arc(cx + 15, cy - 5, 9, 0, TAU); g.fill();
      g.fillStyle = ink; g.beginPath(); g.arc(cx - 15, cy - 5, 2.5, 0, TAU); g.arc(cx + 15, cy - 5, 2.5, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(cx, cy + 17, 6, 8, 0, 0, TAU); g.fill(); break;
    case 'sleepy':
      g.beginPath(); g.arc(cx - 16, cy - 6, 7, 0.1, Math.PI - 0.1); g.moveTo(cx + 23, cy - 6); g.arc(cx + 16, cy - 6, 7, 0.1, Math.PI - 0.1); g.stroke();
      g.fillStyle = ink; g.beginPath(); g.arc(cx, cy + 16, 3.5, 0, TAU); g.fill(); blush(); break;
    case 'cat':
      eye(cx - 16, cy - 5, 5); eye(cx + 16, cy - 5, 5);
      g.beginPath(); g.arc(cx - 5, cy + 10, 5, 0, Math.PI); g.arc(cx + 5, cy + 10, 5, 0, Math.PI); g.stroke(); blush(); break;
    default:
      eye(cx - 15, cy - 5, 6.5); eye(cx + 15, cy - 5, 6.5);
      g.beginPath(); g.arc(cx, cy + 6, 12, 0.2, Math.PI - 0.2); g.stroke(); blush();
  }
}
function faceTex(look, ko) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  drawFace(c.getContext('2d'), 512, 256, look.face, ko, look.color);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function shade(hex, f) { const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * f))); return '#' + c.getHexString(); }

export function makeHat(id, color) {
  const g = new THREE.Group();
  const mc = {};
  const mat = (c, o = {}) => { const k = c + JSON.stringify(o); return mc[k] || (mc[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o })); };
  const add = (geo, m, x = 0, y = 0, z = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.castShadow = true; g.add(k); return k; };
  const c2 = shade(color, 0.7);
  switch (id) {
    case 'beanie': { const b = add(new THREE.SphereGeometry(0.355, 20, 12, 0, TAU, 0, Math.PI / 2), mat(c2), 0, 0.05, 0); b.scale.y = 0.85; add(new THREE.TorusGeometry(0.34, 0.05, 8, 24), mat('#f4f1ea'), 0, 0.07, 0).rotation.x = Math.PI / 2; add(new THREE.SphereGeometry(0.1, 10, 8), mat('#f4f1ea'), 0, 0.36, 0); break; }
    case 'cap': { add(new THREE.SphereGeometry(0.35, 20, 12, 0, TAU, 0, Math.PI / 2), mat('#e84a3a'), 0, 0.06, 0).scale.y = 0.75; const br = add(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 20), mat('#e84a3a'), 0, 0.08, 0.28); br.scale.z = 0.8; break; }
    case 'crown': { const gm = mat('#ffd23f', { metalness: 0.7, roughness: 0.3 }); add(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 20, 1, true), gm, 0, 0.3, 0).material.side = THREE.DoubleSide; for (let i = 0; i < 6; i++) { const a = i * TAU / 6; add(new THREE.ConeGeometry(0.05, 0.12, 6), gm, Math.cos(a) * 0.21, 0.42, Math.sin(a) * 0.21); } add(new THREE.SphereGeometry(0.04, 8, 6), mat('#e8344a'), 0, 0.3, 0.22); break; }
    case 'cone': { add(new THREE.ConeGeometry(0.22, 0.55, 18), mat('#ff7a1a'), 0, 0.52, 0); add(new THREE.CylinderGeometry(0.135, 0.165, 0.09, 18), mat('#ffffff'), 0, 0.5, 0); add(new THREE.BoxGeometry(0.5, 0.05, 0.5), mat('#ff7a1a'), 0, 0.26, 0); break; }
    case 'chef': { add(new THREE.CylinderGeometry(0.25, 0.25, 0.28, 20), mat('#ffffff'), 0, 0.38, 0); for (let i = 0; i < 5; i++) { const a = i * TAU / 5; add(new THREE.SphereGeometry(0.15, 10, 8), mat('#ffffff'), Math.cos(a) * 0.13, 0.56, Math.sin(a) * 0.13); } add(new THREE.SphereGeometry(0.16, 10, 8), mat('#ffffff'), 0, 0.6, 0); break; }
    case 'prop': { add(new THREE.SphereGeometry(0.35, 20, 12, 0, TAU, 0, Math.PI / 2), mat('#4f6bff'), 0, 0.06, 0).scale.y = 0.75; add(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 6), mat('#333'), 0, 0.36, 0); const p = new THREE.Group(); p.position.y = 0.43; const bl = mat('#ffd23f'); for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.015, 0.07), r ? mat('#ff5d4f') : bl); b.rotation.y = r; p.add(b); } g.add(p); p.userData.dyn = true; g.userData.spin = p; break; }
    case 'party': { const t = canvasTex('partyhat', 64, 64, (c, w, h) => { c.fillStyle = '#4fc3ff'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff6fc8'; for (let i = 0; i < 8; i++) c.fillRect(0, i * 8, w, 4); }); add(new THREE.ConeGeometry(0.17, 0.45, 18), mat('#fff', { map: t }), 0, 0.48, 0).rotation.z = 0.15; add(new THREE.SphereGeometry(0.06, 8, 6), mat('#ffd23f'), -0.03, 0.71, 0); break; }
    case 'top': { add(new THREE.CylinderGeometry(0.2, 0.21, 0.4, 20), mat('#1e1b22'), 0, 0.46, 0); add(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 24), mat('#1e1b22'), 0, 0.27, 0); add(new THREE.CylinderGeometry(0.212, 0.212, 0.07, 20), mat(color), 0, 0.32, 0); break; }
    case 'horns': { add(new THREE.SphereGeometry(0.355, 20, 12, 0, TAU, 0, Math.PI / 2), mat('#9aa3ad', { metalness: 0.6, roughness: 0.35 }), 0, 0.04, 0).scale.y = 0.85; for (const s of [-1, 1]) { const h = add(new THREE.ConeGeometry(0.07, 0.34, 10), mat('#f4ead2'), s * 0.36, 0.26, 0); h.rotation.z = -s * 0.9; } break; }
    case 'phones': { const band = add(new THREE.TorusGeometry(0.37, 0.035, 8, 24, Math.PI), mat('#222'), 0, 0, 0); for (const s of [-1, 1]) { const e = add(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 16), mat(s > 0 ? '#ff5d4f' : '#4fc3ff'), s * 0.36, 0, 0); e.rotation.z = Math.PI / 2; } break; }
    case 'bucket': { add(new THREE.CylinderGeometry(0.24, 0.3, 0.2, 20), mat('#e8d6a8'), 0, 0.3, 0); add(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 24), mat('#e8d6a8'), 0, 0.2, 0); break; }
  }
  mergeStatic(g, new Set()); // one draw call per hat color instead of one per hat part
  return g;
}

const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
const jointGeo = new THREE.SphereGeometry(1, 12, 8);
const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion(), _mx = new THREE.Matrix4();
const _s = new THREE.Vector3(), _eu = new THREE.Euler();
const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3(), hx = new THREE.Vector3();
const _sh = new THREE.Vector3(), _hp = new THREE.Vector3(), _bend = new THREE.Vector3(), _mid = new THREE.Vector3(), _dir = new THREE.Vector3();

// Arms, legs, joints, hands and feet of every Dumpling are drawn with two instanced meshes
// (one cylinder batch, one sphere batch) instead of ~20 separate meshes per Dumpling.
export class Instancer {
  constructor(scene, maxDudes) {
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
    this.cyl = new THREE.InstancedMesh(unitCyl, mat, maxDudes * 8);
    this.sph = new THREE.InstancedMesh(jointGeo, mat, maxDudes * 8);
    for (const m of [this.cyl, this.sph]) {
      m.castShadow = true; m.frustumCulled = false; m.count = 0;
      for (let i = 0; i < maxDudes * 8; i++) m.setColorAt(i, WHITE);
      scene.add(m);
    }
    this.scene = scene; this.nc = 0; this.ns = 0;
  }
  begin() { this.nc = 0; this.ns = 0; }
  cylinder(a, b, r, col) {
    _c.subVectors(b, a); const len = _c.length() || 1e-4;
    _a.addVectors(a, b).multiplyScalar(0.5);
    _q.setFromUnitVectors(UP, _c.multiplyScalar(1 / len));
    _s.set(r, len, r);
    _mx.compose(_a, _q, _s);
    this.cyl.setMatrixAt(this.nc, _mx); this.cyl.setColorAt(this.nc, col); this.nc++;
  }
  sphere(p, sx, sy, sz, yaw, col) {
    _q.setFromEuler(_eu.set(0, yaw, 0)); _s.set(sx, sy, sz);
    _mx.compose(p, _q, _s);
    this.sph.setMatrixAt(this.ns, _mx); this.sph.setColorAt(this.ns, col); this.ns++;
  }
  end() {
    for (const [m, n] of [[this.cyl, this.nc], [this.sph, this.ns]]) {
      m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  dispose() { for (const m of [this.cyl, this.sph]) { this.scene.remove(m); m.material.dispose(); m.dispose(); } }
}
const WHITE = new THREE.Color('#ffffff');

export class DudeMesh {
  constructor(look, scene, inst) {
    this.look = look;
    this.ownInst = !inst; this.inst = inst || new Instancer(scene, 1);
    const g = this.group = new THREE.Group();
    const skin = this.skin = new THREE.MeshStandardMaterial({ color: look.color, roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0 });
    const pants = new THREE.MeshStandardMaterial({ color: shade(look.color, 0.62), roughness: 0.6 });
    this.cSkin = new THREE.Color(look.color); this.cPants = new THREE.Color(shade(look.color, 0.62)); this.cBoot = new THREE.Color('#2a2430');
    this.faceN = faceTex(look, false); this.faceK = faceTex(look, true);
    this.headMat = new THREE.MeshStandardMaterial({ map: this.faceN, roughness: 0.5, emissive: '#ffffff', emissiveIntensity: 0 });
    const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); return m; };
    this.body = mk(new THREE.CapsuleGeometry(0.4, 0.42, 6, 16), skin);
    this.belly = mk(new THREE.SphereGeometry(0.3, 14, 10), new THREE.MeshStandardMaterial({ color: shade(look.color, 1.18), roughness: 0.6 }));
    this.pantsM = mk(new THREE.SphereGeometry(0.41, 16, 10, 0, TAU, Math.PI * 0.5, Math.PI * 0.5), pants);
    this.head = mk(new THREE.SphereGeometry(0.35, 24, 16), this.headMat);
    this.head.rotation.order = 'YXZ';
    this.hat = makeHat(look.hat, look.color);
    this.head.add(this.hat);
    this.stars = new THREE.Group();
    const starGeo = new THREE.OctahedronGeometry(0.09, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: '#ffe04a' });
    for (let i = 0; i < 3; i++) this.stars.add(new THREE.Mesh(starGeo, starMat));
    g.add(this.stars);
    this.v = Array.from({ length: 7 }, () => new THREE.Vector3());
    this.ko = false; this.flashT = 0;
    scene.add(g);
  }
  hit(s = 1) { this.flashT = 0.16; this.flashS = s; }
  update(d, t, dt) {
    const g = this.group;
    if (this.ownInst) this.inst.begin();
    if (!d || !d.alive) { g.visible = false; if (this.ownInst) this.inst.end(); return; }
    g.visible = true;
    const P = d.pts, v = this.v, I = this.inst;
    for (let i = 0; i < 7; i++) v[i].set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const [H, C, Pv, L, R, LF, RF] = v;
    const ko = !!(d.f & 1);
    if (ko !== this.ko) { this.ko = ko; this.headMat.map = ko ? this.faceK : this.faceN; this.headMat.needsUpdate = true; }
    // hit flash + squash (readable impact feedback)
    let squash = 0;
    if (this.flashT > 0) {
      this.flashT -= dt;
      const k = Math.max(0, this.flashT / 0.16);
      this.skin.emissiveIntensity = this.headMat.emissiveIntensity = 0.55 * k;
      squash = Math.sin(k * Math.PI) * 0.12 * (this.flashS || 1);
    } else if (this.skin.emissiveIntensity) this.skin.emissiveIntensity = this.headMat.emissiveIntensity = 0;
    const yaw = d.yaw;
    const fwd = _d.set(Math.sin(yaw), 0, Math.cos(yaw));
    // torso basis
    vy.subVectors(C, Pv).normalize();
    vz.copy(fwd).addScaledVector(vy, -fwd.dot(vy)); if (vz.lengthSq() < 1e-4) vz.set(0, 0, 1); vz.normalize();
    vx.crossVectors(vy, vz);
    _mx.makeBasis(vx, vy, vz);
    const mid = _a.addVectors(C, Pv).multiplyScalar(0.5);
    this.body.position.copy(mid); this.body.quaternion.setFromRotationMatrix(_mx);
    const stretch = C.distanceTo(Pv) / 0.49 * (1 - squash);
    const wide = 1 / Math.sqrt(stretch);
    this.body.scale.set(wide, stretch, wide);
    this.belly.position.copy(mid).addScaledVector(vz, 0.16).addScaledVector(vy, -0.02); this.belly.quaternion.copy(this.body.quaternion); this.belly.scale.set(1, 1.1, 0.75);
    this.pantsM.position.copy(Pv).addScaledVector(vy, 0.02); this.pantsM.quaternion.copy(this.body.quaternion); this.pantsM.scale.set(1.0, 0.95, 1.0);
    // head
    const hy = _b.subVectors(H, C).normalize();
    const hz = _c.copy(fwd).addScaledVector(hy, -fwd.dot(hy)).normalize();
    hx.crossVectors(hy, hz);
    _mx.makeBasis(hx, hy, hz);
    this.head.position.copy(H); this.head.quaternion.setFromRotationMatrix(_mx);
    this.head.scale.set(1 + squash * 0.5, 0.94 * (1 - squash * 0.5), 1 + squash * 0.5);
    // limbs (two-bone: upper, lower, elbow/knee joint)
    const limb = (a, b, Ltot, bend, r, col) => {
      const dd = a.distanceTo(b);
      _mid.addVectors(a, b).multiplyScalar(0.5);
      const h = Math.sqrt(Math.max(0, (Ltot / 2) ** 2 - (dd / 2) ** 2));
      _dir.subVectors(b, a).normalize();
      bend.addScaledVector(_dir, -bend.dot(_dir)); if (bend.lengthSq() > 1e-6) bend.normalize();
      _mid.addScaledVector(bend, h);
      _e.copy(_mid);
      I.cylinder(a, _e, r, col); I.cylinder(_e, b, r * 0.95, col);
      I.sphere(_e, r, r, r, 0, col);
    };
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, hand = i ? R : L;
      _sh.copy(C).addScaledVector(vx, s * 0.36).addScaledVector(vy, 0.1);
      _bend.copy(vx).multiplyScalar(s * 0.6).addScaledVector(vy, -0.5).addScaledVector(vz, -0.4);
      limb(_sh, hand, 0.86, _bend, 0.11, this.cSkin);
      I.sphere(hand, 0.16, 0.16, 0.16, 0, this.cSkin);
      const foot = i ? RF : LF;
      _hp.copy(Pv).addScaledVector(vx, s * 0.18).addScaledVector(vy, -0.12);
      _bend.copy(fwd).addScaledVector(vx, s * 0.2);
      limb(_hp, foot, 0.74, _bend, 0.14, this.cPants);
      _e.copy(foot).addScaledVector(fwd, 0.06);
      I.sphere(_e, 0.15, 0.11, 0.23, yaw, this.cBoot);
    }
    // stars
    this.stars.visible = ko;
    if (ko) this.stars.children.forEach((st, i) => { const a = t * 4 + i * TAU / 3; st.position.set(H.x + Math.cos(a) * 0.45, H.y + 0.5 + Math.sin(t * 6 + i) * 0.05, H.z + Math.sin(a) * 0.45); st.rotation.y = t * 5; });
    if (this.hat.userData.spin) this.hat.userData.spin.rotation.y += dt * (12 + (d.f & 8 ? 30 : 0));
    if (this.ownInst) this.inst.end();
  }
  dispose(scene) {
    scene.remove(this.group);
    this.group.traverse(o => { if (o.geometry && o.geometry !== unitCyl && o.geometry !== jointGeo) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); });
    this.faceN.dispose(); this.faceK.dispose();
    if (this.ownInst) this.inst.dispose();
  }
}

// ---------------- quality ----------------
// One ladder shared by the presets and the Auto mode. Auto walks it up and down from measured fps.
export const QUALITY_STEPS = [
  { name: 'Lowest', pr: 0.6, shadow: 0, part: 0.4, weather: 0.3, far: false, aa: false },
  { name: 'Low', pr: 0.75, shadow: 0, part: 0.6, weather: 0.5, far: false, aa: false },
  { name: 'Low+', pr: 0.9, shadow: 0, part: 0.8, weather: 0.7, far: true, aa: false },
  { name: 'Medium', pr: 1.0, shadow: 1024, part: 1, weather: 1, far: true, aa: false },
  { name: 'Medium+', pr: 1.25, shadow: 1024, part: 1, weather: 1, far: true, aa: false },
  { name: 'High', pr: 1.5, shadow: 2048, part: 1, weather: 1, far: true, aa: true },
];
export const PRESETS = { low: 1, medium: 3, high: 5 };

// MeshBasicMaterial with a per-instance alpha attribute (for pooled particles and blob shadows)
function alphaMat(o) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAlpha;').replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity * vAlpha );');
  };
  m.customProgramCacheKey = () => 'alphaInst';
  return m;
}
function alphaInstanced(geo, mat, n) {
  const g = geo.clone();
  const a = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aAlpha', a);
  const m = new THREE.InstancedMesh(g, mat, n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false; m.count = 0; m.userData.alpha = a;
  for (let i = 0; i < n; i++) m.setColorAt(i, WHITE);
  return m;
}
const blobTex = () => canvasTex('blob', 64, 64, (c, w, h) => { const gr = c.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }, { repeat: false });

// ---------------- main renderer ----------------
export class Renderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.aa = opts.aa !== false;
    this.r = this.makeGL(canvas, this.aa);
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    this.camPos = new THREE.Vector3(0, 14, 16); this.camTgt = new THREE.Vector3(); this.camDist = 14;
    this.shakeA = 0; this.shakeOn = true; this.dudes = []; this.props = []; this.arena = null; this.mapIdx = -1;
    this.time = 0;
    this.hemi = new THREE.HemisphereLight('#ffffff', '#444444', 1);
    this.sun = new THREE.DirectionalLight('#ffffff', 1.5);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 80;
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.inst = new Instancer(this.scene, 8);
    this.initFx();
    this.initConfetti();
    this.initBlobs();
    this.weather = null;
    this.frameN = 0;
    this.stats = { fps: 60, calls: 0, tris: 0, level: 3 };
    this.level = 3; this.auto = null;
    this.applyLevel(opts.level ?? 3);
    window.addEventListener('resize', () => this.resize());
  }
  makeGL(canvas, aa) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: aa, powerPreference: 'high-performance' });
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    return r;
  }
  // Antialiasing can only be chosen when a WebGL context is created, so switching it swaps the canvas.
  setAA(on) {
    if (on === this.aa) return;
    const old = this.r, oc = this.canvas;
    const c = document.createElement('canvas'); c.id = oc.id; c.className = oc.className;
    oc.replaceWith(c); this.canvas = c;
    this.r = this.makeGL(c, on); this.aa = on;
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    try { old.dispose(); old.forceContextLoss(); } catch (e) { }
    this.applyLevel(this.level, true);
  }
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  // apply one rung of the quality ladder
  applyLevel(i, force) {
    i = Math.max(0, Math.min(QUALITY_STEPS.length - 1, i));
    const q = QUALITY_STEPS[i], prev = this.q;
    this.level = i; this.q = q; this.stats.level = i;
    const dpr = window.devicePixelRatio || 1;
    this.r.setPixelRatio(Math.min(q.pr, Math.max(1, dpr)));
    const shadowsOn = q.shadow > 0;
    if (force || !prev || (prev.shadow > 0) !== shadowsOn) {
      this.r.shadowMap.enabled = shadowsOn; this.sun.castShadow = shadowsOn;
      this.scene.traverse(o => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true; });
    }
    if (shadowsOn && this.sun.shadow.mapSize.x !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    this.applyFar();
    if (this.weather) this.weather.active = Math.max(50, Math.round(this.weather.n * q.weather));
    this.resize();
  }
  applyFar() {
    const q = this.q, a = this.arena;
    if (!a) return;
    a.group.traverse(o => { if (o.userData.far) o.visible = q.far; if (o.isLight && o.userData.extra) o.visible = q.far; });
    const f = a.def.fog;
    this.scene.fog.near = q.far ? f[1] : Math.min(f[1], 22); this.scene.fog.far = q.far ? f[2] : Math.min(f[2], 60);
    this.cam.far = q.far ? 400 : 90; this.cam.updateProjectionMatrix();
  }
  // Auto quality: called every frame with the real (uncapped) frame time
  setAuto(on, start) {
    this.auto = on ? { t: 0, n: 0, good: 0, skip: 2, block: {}, upAt: -99, upFrom: -1, now: 0 } : null;
    if (on && start !== undefined) this.applyLevel(start);
  }
  settle() { if (this.auto) { this.auto.skip = 2; this.auto.t = 0; this.auto.n = 0; } }
  autoTick(raw) {
    const A = this.auto; if (!A) return;
    A.now += raw;
    if (raw > 0.25) { A.t = 0; A.n = 0; return; } // tab switch or a one-off hitch, not a trend
    A.t += raw; A.n++;
    if (A.t < 1.5) return;
    const fps = A.n / A.t; A.t = 0; A.n = 0;
    if (A.skip > 0) { A.skip--; return; }
    if (fps < 48 && this.level > 0) {
      // stepping straight back down after a step up: do not retry that rung for a while (doubling)
      if (A.now - A.upAt < 9 && A.upFrom === this.level - 1) { const b = A.block[this.level] || { dur: 20 }; b.dur = Math.min(300, b.dur * 2); b.until = A.now + b.dur; A.block[this.level] = b; }
      this.applyLevel(this.level - 1); A.good = 0; A.skip = 1;
      this.onAutoChange && this.onAutoChange(this.level);
    } else if (fps > 57) {
      A.good++;
      const nx = this.level + 1, b = A.block[nx];
      if (A.good >= 3 && nx < QUALITY_STEPS.length && !(b && A.now < b.until)) {
        A.upAt = A.now; A.upFrom = this.level;
        this.applyLevel(nx); A.good = 0; A.skip = 1;
        this.onAutoChange && this.onAutoChange(this.level);
      }
    } else A.good = 0;
  }
  setMap(idx) {
    if (this.mapIdx === idx && this.arena) return;
    if (this.arena) { this.scene.remove(this.arena.group); this.arena.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    if (this.fades) for (const f of this.fades) for (const m of f.mats) m.dispose();
    this.fades = [];
    if (this.weather) { this.scene.remove(this.weather.obj); this.weather.obj.geometry.dispose(); this.weather = null; }
    this.mapIdx = idx;
    const a = this.arena = buildArena(idx);
    this.scene.add(a.group);
    const d = a.def;
    this.scene.background = skyTex(d.sky[0], d.sky[1]);
    this.scene.fog = new THREE.Fog(d.fog[0], d.fog[1], d.fog[2]);
    this.hemi.color.set(d.amb[0]); this.hemi.groundColor.set(d.amb[1]); this.hemi.intensity = d.amb[2]; this.baseHemi = d.amb[2];
    this.sun.color.set(d.sun[0]); this.sun.intensity = d.sun[1]; this.sun.position.set(...d.sun[2]);
    if (d.rain || d.snow) this.makeWeather(d.rain ? 'rain' : 'snow');
    this.camPos.set(0, 30, 30); this.flashT = 0; this.camDist = d.cam.dist + 6;
    this.findOccluders(a);
    const skip = new Set([...a.movers.map(e => e.mesh), ...this.fades.map(f => f.mesh)]);
    a.merge = mergeStatic(a.group, skip);
    // physics shapes of the arena, for blob shadows
    this.rayWorld = new World(); for (const s of a.inst.shapes) this.rayWorld.addShape(s);
    this.applyFar();
    this.settle();
  }
  // tall scenery near the play area fades out when it hides a Dumpling from the camera
  findOccluders(a) {
    a.group.updateMatrixWorld(true);
    const box = new THREE.Box3(), size = new THREE.Vector3(), c = new THREE.Vector3();
    const movers = new Set(a.movers.map(e => e.mesh));
    this.fades = [];
    a.group.traverse(o => {
      if (!o.isMesh || !o.geometry) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.some(m => m.transparent && m.opacity < 0.5)) return;
      box.setFromObject(o); box.getSize(size); box.getCenter(c);
      const moving = movers.has(o);
      if (!moving && (box.max.y < 1.7 || box.min.y > 8 || Math.hypot(c.x, c.z) > 16 || Math.max(size.x, size.y, size.z) > 14)) return;
      if (moving && box.max.y < 1.7 && !(a.def.id === 'skilift')) return;
      const own = mats.map(m => { const k = m.clone(); k.transparent = true; k.userData.base = m.opacity; return k; });
      o.material = Array.isArray(o.material) ? own : own[0];
      this.fades.push({ mesh: o, mats: own, k: 1, hide: false });
    });
  }
  updateOccluders(live, dt) {
    if (!this.fades || !this.fades.length) return;
    // the raycasts only run at ~20 Hz; the fade itself stays smooth every frame
    if (this.frameN % 3 === 0) {
      const rc = this._rc || (this._rc = new THREE.Raycaster()), dir = _a, from = this.cam.position;
      const pts = this._opts || (this._opts = Array.from({ length: 16 }, () => new THREE.Vector3()));
      let n = 0;
      for (const d of live) { if (n >= 16) break; pts[n++].set(d.pts[3], d.pts[4], d.pts[5]); pts[n++].set(d.pts[6], d.pts[7] - 0.2, d.pts[8]); }
      const hits = this._hits || (this._hits = []);
      for (const f of this.fades) {
        f.hide = false;
        if (!f.mesh.visible) continue;
        for (let i = 0; i < n; i++) {
          dir.subVectors(pts[i], from); const far = dir.length() - 0.5; dir.normalize();
          rc.set(from, dir); rc.far = far;
          hits.length = 0;
          f.mesh.raycast(rc, hits);
          if (hits.length) { f.hide = true; break; }
        }
      }
    }
    for (const f of this.fades) {
      const tgt = f.hide ? 0.28 : 1;
      if (Math.abs(tgt - f.k) < 0.002) continue;
      f.k += (tgt - f.k) * Math.min(1, dt * 10);
      for (const m of f.mats) { m.opacity = m.userData.base * f.k; m.depthWrite = f.k > 0.97; }
    }
  }
  setRoster(looks) {
    for (const dm of this.dudes) dm.dispose(this.scene);
    this.dudes = looks.map(l => new DudeMesh(l, this.scene, this.inst));
  }
  hitFlash(seat, s) { const dm = this.dudes[seat]; if (dm) dm.hit(s); }
  setProps(defs) {
    for (const p of this.props) this.scene.remove(p);
    this.props = defs.map(pd => {
      const grp = new THREE.Group();
      const col = pd.color || '#ccc';
      const tex = pd.kind === 'ball' ? canvasTex('ballT', 64, 32, (c, w, h) => { c.fillStyle = col; c.fillRect(0, 0, w, h); c.strokeStyle = '#3a1a08'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.moveTo(w / 4, 0); c.lineTo(w / 4, h); c.moveTo(w * 3 / 4, 0); c.lineTo(w * 3 / 4, h); c.stroke(); }, { repeat: false })
        : pd.kind === 'buoy' ? canvasTex('buoyT' + col, 64, 32, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#ffffff' : col; c.fillRect(i * 8, 0, 8, h); } }, { repeat: false })
        : pd.kind === 'barrel' ? canvasTex('barrelT' + col, 32, 64, (c, w, h) => { c.fillStyle = col; c.fillRect(0, 0, w, h); c.fillStyle = '#00000044'; c.fillRect(0, 14, w, 4); c.fillRect(0, 46, w, 4); }, { repeat: false }) : null;
      const m = new THREE.Mesh(new THREE.SphereGeometry(pd.r, 18, 12), new THREE.MeshStandardMaterial({ color: tex ? '#ffffff' : col, map: tex, roughness: pd.kind === 'snowball' ? 1 : 0.5 }));
      m.castShadow = true; grp.add(m);
      if (pd.kind === 'duck') { const h = new THREE.Mesh(new THREE.SphereGeometry(pd.r * 0.55, 12, 10), m.material); h.position.set(0, pd.r * 0.8, pd.r * 0.35); grp.add(h); const bk = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 8), new THREE.MeshStandardMaterial({ color: '#ff8a1a' })); bk.rotation.x = Math.PI / 2; bk.position.set(0, pd.r * 0.8, pd.r * 0.95); grp.add(bk); }
      if (pd.kind === 'sandbag') m.scale.set(1.1, 0.75, 0.9);
      if (pd.kind === 'meatball') m.material.roughness = 0.95;
      grp.userData.mesh = m; grp.userData.last = null; grp.userData.kind = pd.kind; grp.userData.r = pd.r;
      this.scene.add(grp);
      return grp;
    });
  }
  makeWeather(kind) {
    const n = kind === 'rain' ? 900 : 700;
    const pos = new Float32Array(n * (kind === 'rain' ? 6 : 3));
    const geo = new THREE.BufferGeometry();
    const seeds = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { seeds[i * 4] = rnd(-25, 25); seeds[i * 4 + 1] = rnd(-5, 20); seeds[i * 4 + 2] = rnd(-25, 25); seeds[i * 4 + 3] = rnd(0.8, 1.2); }
    const attr = new THREE.BufferAttribute(pos, 3); attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    const obj = kind === 'rain' ? new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#b8d0ea', transparent: true, opacity: 0.5 })) : new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.12, transparent: true, opacity: 0.9 }));
    obj.frustumCulled = false;
    this.scene.add(obj);
    this.weather = { kind, obj, pos, seeds, n, active: Math.max(50, Math.round(n * (this.q ? this.q.weather : 1))) };
  }
  updateWeather(dt, wind) {
    const w = this.weather; if (!w) return;
    const rain = w.kind === 'rain', S = w.seeds, n = w.active;
    const wx = (wind ? wind[0] : 0) * (rain ? 1.2 : 0.3) + (rain ? 3 : 0.4), wz = (wind ? wind[1] : 0) * (rain ? 1.2 : 0.3);
    const vy = rain ? -22 : -1.6, cx = this.camTgt.x, cz = this.camTgt.z;
    for (let i = 0; i < n; i++) {
      const j = i * 4, sp = S[j + 3];
      S[j] += wx * dt * sp; S[j + 1] += vy * dt * sp; S[j + 2] += wz * dt * sp;
      if (!rain) S[j] += Math.sin(this.time * 0.7 + i) * dt * 0.4;
      if (S[j + 1] < -10) { S[j + 1] = 20; S[j] = rnd(-25, 25); S[j + 2] = rnd(-25, 25); }
      if (S[j] < -25) S[j] += 50; if (S[j] > 25) S[j] -= 50; if (S[j + 2] < -25) S[j + 2] += 50; if (S[j + 2] > 25) S[j + 2] -= 50;
      if (rain) { const k = i * 6; w.pos[k] = cx + S[j]; w.pos[k + 1] = S[j + 1]; w.pos[k + 2] = cz + S[j + 2]; w.pos[k + 3] = cx + S[j] - wx * 0.03; w.pos[k + 4] = S[j + 1] + 0.6; w.pos[k + 5] = cz + S[j + 2] - wz * 0.03; }
      else { const k = i * 3; w.pos[k] = cx + S[j]; w.pos[k + 1] = S[j + 1]; w.pos[k + 2] = cz + S[j + 2]; }
    }
    w.obj.geometry.setDrawRange(0, rain ? n * 2 : n);
    w.obj.geometry.attributes.position.needsUpdate = true;
  }
  // ---------- effects: one pooled instanced mesh for every puff and spark ----------
  initFx() {
    const N = this.fxN = 500;
    this.fxMesh = alphaInstanced(new THREE.SphereGeometry(1, 8, 6), alphaMat({}), N);
    this.scene.add(this.fxMesh);
    this.fx = []; this.fxFree = [];
    for (let i = 0; i < N; i++) this.fxFree.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, grav: 0, spark: false, c: new THREE.Color() });
  }
  spawnFx(p, color, vx, vy, vz, max, size, grav, spark) {
    const f = this.fxFree.pop(); if (!f) return;
    f.x = p[0]; f.y = p[1]; f.z = p[2]; f.vx = vx; f.vy = vy; f.vz = vz; f.life = 0; f.max = max; f.size = size; f.grav = grav; f.spark = spark; f.c.set(color);
    this.fx.push(f);
  }
  puff(p, size = 0.5, color = '#ffffff', n = 6, speed = 2.5) {
    if (!p) return;
    n = Math.max(1, Math.round(n * (this.q ? this.q.part : 1)));
    for (let i = 0; i < n; i++) {
      _a.set(rnd(-1, 1), rnd(0.2, 1.2), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.5, 1.2));
      this.spawnFx(p, color, _a.x, _a.y, _a.z, rnd(0.35, 0.6), size * rnd(0.6, 1.1), 0, false);
    }
  }
  sparks(p, n = 8, color = '#ffe04a') {
    if (!p) return;
    n = Math.max(1, Math.round(n * (this.q ? this.q.part : 1)));
    for (let i = 0; i < n; i++) {
      _a.set(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(4, 8));
      this.spawnFx(p, color, _a.x, _a.y, _a.z, rnd(0.25, 0.4), 0.07, 12, true);
    }
  }
  shake(a) { if (this.shakeOn) this.shakeA = Math.max(this.shakeA, a * 0.7); }
  flash() { this.flashT = 0.25; }
  initConfetti() {
    const N = this.confN = 420;
    const geo = new THREE.PlaneGeometry(0.14, 0.09);
    const mesh = this.conf = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), N);
    mesh.frustumCulled = false; mesh.count = 0;
    const cols = ['#ff5d4f', '#ffd23f', '#3ed6a8', '#4fc3ff', '#a05cff', '#ff6fc8', '#ffffff'];
    for (let i = 0; i < N; i++) mesh.setColorAt(i, new THREE.Color(cols[i % cols.length]));
    this.confData = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3() }));
    this.scene.add(mesh); this.confT = 0;
  }
  confetti(p) {
    this.conf.count = Math.round(this.confN * (this.q ? Math.max(0.4, this.q.part) : 1)); this.confT = 6;
    for (const c of this.confData) { c.p.set(p[0] + rnd(-1, 1), p[1] + rnd(0, 1), p[2] + rnd(-1, 1)); c.v.set(rnd(-5, 5), rnd(6, 13), rnd(-5, 5)); c.r.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); c.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)); }
  }
  updateFx(dt) {
    const M = this.fxMesh, A = M.userData.alpha.array;
    let n = 0;
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]; f.life += dt;
      const k = f.life / f.max;
      if (k >= 1) { this.fx[i] = this.fx[this.fx.length - 1]; this.fx.pop(); this.fxFree.push(f); continue; }
      f.vy -= f.grav * dt;
      if (!f.spark) { const d = Math.exp(-dt * 4); f.vx *= d; f.vy *= d; f.vz *= d; }
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      const sc = f.spark ? f.size : f.size * (0.3 + k * 0.9);
      _mx.makeScale(sc, sc, sc); _mx.setPosition(f.x, f.y, f.z);
      M.setMatrixAt(n, _mx); M.setColorAt(n, f.c); A[n] = (1 - k) * 0.9; n++;
    }
    M.count = n;
    if (n) { M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true; M.userData.alpha.needsUpdate = true; }
    if (this.confT > 0) {
      this.confT -= dt;
      const s = _s.set(1, 1, 1);
      for (let i = 0; i < this.conf.count; i++) {
        const c = this.confData[i];
        c.v.y -= 9 * dt; c.v.multiplyScalar(Math.exp(-dt * 1.4)); c.p.addScaledVector(c.v, dt);
        c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
        _q.setFromEuler(c.r); _mx.compose(c.p, _q, s); this.conf.setMatrixAt(i, _mx);
      }
      this.conf.instanceMatrix.needsUpdate = true;
      if (this.confT <= 0) this.conf.count = 0;
    }
  }
  // cheap round shadows under Dumplings and props when real shadows are off (Low quality)
  initBlobs() {
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.blobs = alphaInstanced(geo, alphaMat({ map: blobTex(), color: '#000000', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 16);
    this.blobs.renderOrder = -1;
    this.scene.add(this.blobs);
  }
  blob(i, x, y, z, size) {
    const hit = this.rayWorld && this.rayWorld.raycast(x, y, z, 0, -1, 0, 12);
    if (!hit || hit.ny < 0.5) return i;
    const h = y - hit.y, k = Math.max(0, 1 - h / 6);
    if (k <= 0) return i;
    const s = size * (0.8 + k * 0.4);
    _mx.makeScale(s, 1, s); _mx.setPosition(hit.x, hit.y + 0.03, hit.z);
    this.blobs.setMatrixAt(i, _mx); this.blobs.userData.alpha.array[i] = 0.75 * k;
    return i + 1;
  }
  updateBlobs(view) {
    const B = this.blobs;
    if (this.q.shadow > 0 || !view || !this.rayWorld) { B.count = 0; return; }
    let n = 0;
    for (const d of view.d) if (d && d.alive && n < 12) n = this.blob(n, d.pts[6], d.pts[7], d.pts[8], 1.25);
    if (view.p) for (let i = 0; i < view.p.length && n < 16; i++) { const p = view.p[i]; if (p) n = this.blob(n, p[0], p[1], p[2], (this.props[i] ? this.props[i].userData.r : 0.4) * 2.4); }
    B.count = n; B.instanceMatrix.needsUpdate = true; B.userData.alpha.needsUpdate = true;
  }
  // ---------- frame ----------
  render(view, dt) {
    this.time += dt; this.frameN++;
    const a = this.arena;
    if (a && view) {
      a.inst.setTime(view.t, true);
      if (view.tl) a.inst.applyTiles(view.tl);
      for (const e of a.movers) {
        const s = e.s;
        if (s.data.crumble) {
          const st = s.data.st || 0;
          if (st === 2) { e.fall += dt; } else e.fall = 0;
          e.mesh.visible = !(st === 2 && e.fall > 2.5);
          const sx = st === 1 ? Math.sin(this.time * 60) * 0.06 : 0;
          e.mesh.matrix.makeTranslation(s.p[0] + sx, s.p[1] - e.fall * e.fall * 6, s.p[2]);
          e.mesh.matrix.multiply(_m4.makeRotationY(e.fall * 2));
          if (s.kind === 'tile') e.mesh.matrix.multiply(_m4.makeScale(1.03, 1, 1.03));
          if (st === 1) e.mesh.matrix.multiply(_m4.makeRotationZ(Math.sin(this.time * 47) * 0.04));
          e.mesh.matrixWorldNeedsUpdate = true;
        } else setXf(e.mesh, s);
      }
      a.sync();
      for (const fn of a.anims) fn(view.t, dt);
    }
    // dumplings
    const live = this._live || (this._live = []); live.length = 0;
    this.inst.begin();
    if (view) view.d.forEach((d, i) => { const dm = this.dudes[i]; if (dm) dm.update(d, this.time, dt); if (d && d.alive) live.push(d); });
    this.inst.end();
    // props
    if (view && view.p) view.p.forEach((p, i) => {
      const g = this.props[i]; if (!g) return;
      if (!p) { g.visible = false; g.userData.has = false; return; }
      g.visible = true;
      const last = g.userData.last || (g.userData.last = [0, 0, 0]);
      g.position.set(p[0], p[1], p[2]);
      if (g.userData.has && g.userData.kind !== 'duck') {
        const dx = p[0] - last[0], dz = p[2] - last[2], d = Math.hypot(dx, dz);
        if (d > 1e-4 && d < 2) { _b.set(dz, 0, -dx).normalize(); g.userData.mesh.rotateOnWorldAxis(_b, d / 0.4); }
      }
      last[0] = p[0]; last[1] = p[1]; last[2] = p[2]; g.userData.has = true;
    });
    // camera: pans quickly to keep up with throws, zooms slowly so it never pumps; no rotation (no nausea)
    const def = a ? a.def : MAPS[0];
    if (live.length) {
      let cx = 0, cy = 0, cz = 0;
      for (const d of live) { cx += d.pts[6]; cy += d.pts[7]; cz += d.pts[8]; }
      cx /= live.length; cy /= live.length; cz /= live.length;
      let spread = 0;
      for (const d of live) spread = Math.max(spread, Math.hypot(d.pts[6] - cx, (d.pts[7] - cy) * 1.5, (d.pts[8] - cz) * 1.6));
      if (this.focus) { cx = this.focus[0]; cy = this.focus[1]; cz = this.focus[2]; spread = 2; }
      cx = cx * 0.8; cz = cz * 0.85;
      const narrow = this.cam.aspect < 1.2 ? Math.min(1.9, Math.pow(1.2 / this.cam.aspect, 0.75)) : 1;
      const dist = Math.min(30 * narrow, (def.cam.dist * (this.focus ? 0.6 : 1) + spread * 0.95) * narrow);
      const ty = Math.max(cy, (view && view.floorY) || -3);
      const kp = 1 - Math.exp(-dt * (this.focus ? 6 : 4.2)), kz = 1 - Math.exp(-dt * (this.focus ? 5 : 1.8));
      this.camTgt.x += (cx - this.camTgt.x) * kp; this.camTgt.z += (cz - this.camTgt.z) * kp;
      this.camTgt.y += (ty - this.camTgt.y) * kp * 0.7; // vertical follows a bit softer: jumps do not bob the view
      this.camDist += (dist - this.camDist) * kz;
      const pitch = def.cam.pitch;
      this.camPos.set(this.camTgt.x, this.camTgt.y + Math.sin(pitch) * this.camDist, this.camTgt.z + Math.cos(pitch) * this.camDist);
    }
    this.cam.position.copy(this.camPos);
    if (this.shakeA > 0.001) {
      const t = this.time * 38;
      this.cam.position.x += Math.sin(t) * this.shakeA; this.cam.position.y += Math.sin(t * 1.37 + 1) * this.shakeA;
      this.shakeA *= Math.exp(-dt * 12);
    }
    this.cam.lookAt(this.camTgt);
    this.updateOccluders(live, dt);
    this.sun.target.position.copy(this.camTgt);
    this.sun.position.set(this.camTgt.x + def.sun[2][0], def.sun[2][1], this.camTgt.z + def.sun[2][2]);
    // lightning
    if (this.flashT > 0) { this.flashT -= dt; this.hemi.intensity = this.baseHemi + this.flashT * 14; } else this.hemi.intensity = this.baseHemi;
    this.updateWeather(dt, view && view.ws && view.ws[0] === 2 ? [view.ws[1] * 17, view.ws[2] * 17] : null);
    this.updateFx(dt);
    this.updateBlobs(view);
    this.r.render(this.scene, this.cam);
    this.stats.calls = this.r.info.render.calls; this.stats.tris = this.r.info.render.triangles;
  }
  project(p) {
    const v = _c.set(p[0], p[1], p[2]).project(this.cam);
    return [(v.x + 1) / 2 * this.canvas.clientWidth, (1 - v.y) / 2 * this.canvas.clientHeight, v.z < 1];
  }
}

// small offscreen renderer for map previews
let thumbR = null;
const thumbCache = {};
export function mapThumb(idx) {
  if (thumbCache[idx]) return thumbCache[idx];
  try {
    if (!thumbR) { const c = document.createElement('canvas'); c.width = 320; c.height = 180; thumbR = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true }); thumbR.toneMapping = THREE.ACESFilmicToneMapping; }
    const a = buildArena(idx), d = a.def;
    const sc = new THREE.Scene();
    sc.background = skyTex(d.sky[0], d.sky[1]);
    sc.fog = new THREE.Fog(d.fog[0], d.fog[1] + 8, d.fog[2] + 20);
    sc.add(new THREE.HemisphereLight(d.amb[0], d.amb[1], d.amb[2]));
    const sun = new THREE.DirectionalLight(d.sun[0], d.sun[1]); sun.position.set(...d.sun[2]); sc.add(sun);
    a.inst.setTime(3, true);
    for (const e of a.movers) setXf(e.mesh, e.s);
    a.sync();
    for (const fn of a.anims) fn(3, 0);
    sc.add(a.group);
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
    const dist = d.cam.dist + 4;
    cam.position.set(0, Math.sin(d.cam.pitch) * dist, Math.cos(d.cam.pitch) * dist); cam.lookAt(0, 0, 0);
    thumbR.render(sc, cam);
    const url = thumbR.domElement.toDataURL('image/jpeg', 0.8);
    a.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    thumbCache[idx] = url;
    return url;
  } catch (e) { console.warn('thumb failed', e); return ''; }
}
