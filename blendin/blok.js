// Blok: the paintable little primer robot. Seven panels, six poses, eyes that switch off when you hold still.
import * as THREE from './three.module.min.js';

export const PANELS = ['Head', 'Torso', 'Backpack', 'Left arm', 'Right arm', 'Left leg', 'Right leg'];
export const PANEL_COST = [10, 18, 8, 8, 8, 10, 10];
export const PANEL_W = [0.16, 0.26, 0.08, 0.1, 0.1, 0.15, 0.15]; // visual weight for camo
export const POSES = [
  { key: 'stand', name: 'Stand', h: 1.62, tip: 'Plain and upright. Good against tall walls.' },
  { key: 'crouch', name: 'Lump', h: 0.95, tip: 'Squat into a box shape. Crates, bins, planters.' },
  { key: 'wall', name: 'Flat', h: 1.62, tip: 'Press your back to the wall, arms tight.' },
  { key: 'curl', name: 'Pillbug', h: 0.62, tip: 'Curl up on your side. Under desks, by rugs.' },
  { key: 'tpose', name: 'T-pose', h: 1.62, tip: 'Arms out. Fences, signs, coat racks, crosses.' },
  { key: 'rug', name: 'Flatbread', h: 0.4, tip: 'Lie face down. Patterned floors and rugs.' },
];
const HIP = 0.6;
// [bodyY(from feet to hips), body rx, body rz, body z, torso rx, neck rx, armL rx, armL rz, armR rx, armR rz, legL rx, legL rz, legR rx, legR rz]
const POSE_T = {
  stand: [HIP, 0, 0, 0, 0, 0, 0, -0.07, 0, 0.07, 0, 0, 0, 0],
  crouch: [0.3, 0, 0, 0, 0.55, 0.35, -1.1, 0.25, -1.1, -0.25, -1.55, -0.12, -1.55, 0.12],
  wall: [HIP, 0, 0, -0.08, -0.04, -0.12, 0.03, 0, 0.03, 0, 0, -0.02, 0, 0.02],
  curl: [0.3, 0, Math.PI / 2, 0, 0.5, 0.5, -1.3, 0.1, -1.3, -0.1, -1.6, 0, -1.6, 0],
  tpose: [HIP, 0, 0, 0, 0, 0, 0, -1.57, 0, 1.57, 0, -0.04, 0, 0.04],
  rug: [0.19, Math.PI / 2, 0, -0.5, 0, 0, -3.0, -0.25, -3.0, 0.25, 0, -0.14, 0, 0.14],
};

function roundedBox(w, h, d, r, seg = 3) {
  const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
  const p = g.attributes.position, n = g.attributes.normal, hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
  const v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(Math.max(-hw, Math.min(hw, v.x)), Math.max(-hh, Math.min(hh, v.y)), Math.max(-hd, Math.min(hd, v.z)));
    const dir = v.clone().sub(c); if (dir.lengthSq() < 1e-10) { dir.fromBufferAttribute(n, i); } dir.normalize();
    p.setXYZ(i, c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r); n.setXYZ(i, dir.x, dir.y, dir.z);
  }
  return g;
}

// merge a few (geometry, offset) parts into one geometry so a Blok costs fewer draw calls
function mergeParts(parts) {
  const geos = parts.map(([g, x, y, z]) => { const q = (g.index ? g.toNonIndexed() : g.clone()); q.translate(x, y, z); return q; });
  let n = 0; for (const q of geos) n += q.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
  for (const q of geos) { pos.set(q.attributes.position.array, o * 3); nor.set(q.attributes.normal.array, o * 3); if (q.attributes.uv) uv.set(q.attributes.uv.array, o * 2); o += q.attributes.position.count; q.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeBoundingSphere();
  return g;
}

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  // primer: off-white with soft panel seams, rivets and a little serial number
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
  x.fillStyle = '#f3f0ea'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = 'rgba(120,110,100,0.35)'; x.lineWidth = 2; x.strokeRect(6, 6, 116, 116);
  x.fillStyle = 'rgba(120,110,100,0.35)'; for (const [a, b] of [[14, 14], [114, 14], [14, 114], [114, 114]]) { x.beginPath(); x.arc(a, b, 3, 0, 7); x.fill(); }
  for (let i = 0; i < 1500; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.05)'; x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  // seeker suit: warm ochre overalls with a navy stripe
  const cv2 = document.createElement('canvas'); cv2.width = cv2.height = 128; const y = cv2.getContext('2d');
  y.fillStyle = '#d99a3a'; y.fillRect(0, 0, 128, 128); y.fillStyle = '#2d3a5c'; y.fillRect(0, 54, 128, 20); y.fillStyle = '#f3ead6'; y.fillRect(0, 58, 128, 4); y.fillRect(0, 66, 128, 4);
  for (let i = 0; i < 1500; i++) { y.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)'; y.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  const tex2 = new THREE.CanvasTexture(cv2); tex2.colorSpace = THREE.SRGBColorSpace;
  SHARED = {
    primer: new THREE.MeshLambertMaterial({ map: tex }),
    suit: new THREE.MeshLambertMaterial({ map: tex2 }),
    eye: new THREE.MeshBasicMaterial({ color: '#2b2622' }),
    eyeHi: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    hat: new THREE.MeshLambertMaterial({ color: '#8c2f2a' }),
    band: new THREE.MeshLambertMaterial({ color: '#2b2622' }),
    lens: new THREE.MeshLambertMaterial({ color: '#fff3c4', emissive: '#ffd67a', emissiveIntensity: 0.8 }),
    shadow: new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.28, depthWrite: false }),
    ghost: new THREE.MeshBasicMaterial({ color: '#dfe8f0', transparent: true, opacity: 0.35, depthWrite: false }),
    g: {
      head: roundedBox(0.5, 0.42, 0.44, 0.09), torso: roundedBox(0.54, 0.54, 0.36, 0.08), pack: roundedBox(0.4, 0.4, 0.14, 0.05),
      arm: roundedBox(0.16, 0.46, 0.17, 0.06), hand: roundedBox(0.19, 0.14, 0.2, 0.06), leg: roundedBox(0.2, 0.5, 0.22, 0.06), foot: roundedBox(0.22, 0.11, 0.3, 0.05),
      eye: roundedBox(0.075, 0.11, 0.03, 0.03, 2), hi: new THREE.BoxGeometry(0.025, 0.03, 0.01), ant: new THREE.CylinderGeometry(0.02, 0.02, 0.14, 6), bob: new THREE.SphereGeometry(0.045, 10, 8),
      brim: new THREE.CylinderGeometry(0.34, 0.34, 0.03, 18), crown: new THREE.CylinderGeometry(0.2, 0.24, 0.2, 14), lamp: new THREE.CylinderGeometry(0.05, 0.07, 0.2, 10),
      shadow: new THREE.CircleGeometry(0.42, 20),
    },
  };
  const g = SHARED.g;
  g.legM = mergeParts([[g.leg, 0, -0.27, 0], [g.foot, 0, -0.54, 0.04]]);
  g.armM = mergeParts([[g.arm, 0, -0.22, 0], [g.hand, 0, -0.5, 0.01]]);
  g.headM = mergeParts([[g.head, 0, 0.22, 0], [g.ant, 0.12, 0.49, -0.04], [g.bob, 0.12, 0.57, -0.04]]);
  g.eyesM = mergeParts([[g.eye, -0.11, 0.24, 0.22], [g.eye, 0.11, 0.24, 0.22]]);
  g.hiM = mergeParts([[g.hi, -0.11 + 0.012, 0.27, 0.236], [g.hi, 0.11 + 0.012, 0.27, 0.236]]);
  return SHARED;
}

export class Blok {
  constructor(opts = {}) {
    const S = shared(), g = S.g;
    this.root = new THREE.Group();
    this.body = new THREE.Group(); this.root.add(this.body);
    this.panelMeshes = PANELS.map(() => []);
    const mk = (geo, panel, parent, x, y, z) => { const m = new THREE.Mesh(geo, S.primer); m.position.set(x, y, z); m.castShadow = true; parent.add(m); if (panel >= 0) this.panelMeshes[panel].push(m); return m; };
    // anchor = where the panel's center is (for camo rays and spotting), independent of how the mesh is merged
    this.anchors = [];
    const anchor = (i, parent, x, y, z) => { const a = new THREE.Object3D(); a.position.set(x, y, z); parent.add(a); this.anchors[i] = a; };
    this.legL = new THREE.Group(); this.legL.position.set(-0.13, 0, 0); this.body.add(this.legL);
    this.legR = new THREE.Group(); this.legR.position.set(0.13, 0, 0); this.body.add(this.legR);
    mk(g.legM, 5, this.legL, 0, 0, 0); anchor(5, this.legL, 0, -0.27, 0);
    mk(g.legM, 6, this.legR, 0, 0, 0); anchor(6, this.legR, 0, -0.27, 0);
    this.torso = new THREE.Group(); this.torso.position.set(0, 0.02, 0); this.body.add(this.torso);
    this.torsoM = mk(g.torso, 1, this.torso, 0, 0.28, 0); anchor(1, this.torso, 0, 0.28, 0);
    this.packM = mk(g.pack, 2, this.torso, 0, 0.3, -0.24); anchor(2, this.torso, 0, 0.3, -0.24);
    this.neck = new THREE.Group(); this.neck.position.set(0, 0.56, 0); this.torso.add(this.neck);
    this.headM = mk(g.headM, 0, this.neck, 0, 0, 0); anchor(0, this.neck, 0, 0.22, 0);
    this.eyes = new THREE.Group(); this.neck.add(this.eyes);
    this.eyes.add(new THREE.Mesh(g.eyesM, S.eye)); this.eyes.add(new THREE.Mesh(g.hiM, S.eyeHi));
    this.armL = new THREE.Group(); this.armL.position.set(-0.36, 0.5, 0); this.torso.add(this.armL);
    this.armR = new THREE.Group(); this.armR.position.set(0.36, 0.5, 0); this.torso.add(this.armR);
    mk(g.armM, 3, this.armL, 0, 0, 0); anchor(3, this.armL, 0, -0.22, 0);
    mk(g.armM, 4, this.armR, 0, 0, 0); anchor(4, this.armR, 0, -0.22, 0);
    this.shadow = new THREE.Mesh(g.shadow, S.shadow); this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = 0.015; this.shadow.renderOrder = 1; this.root.add(this.shadow);
    this.panels = new Array(7).fill(0); this.swatches = null;
    this.pose = 0; this.pp = POSE_T.stand.slice(); this.walk = 0; this.walkAmt = 0; this.paintT = 0; this.eyesOn = 1;
    this.seeker = false; this.hat = null;
  }
  setSwatches(sw) { this.swatches = sw; this.applyPanels(); }
  setPanel(i, id) { this.panels[i] = id; this.applyPanel(i); }
  setPanels(arr) { let ch = false; for (let i = 0; i < 7; i++) if (this.panels[i] !== arr[i]) { this.panels[i] = arr[i]; ch = true; } if (ch) this.applyPanels(); }
  applyPanels() { for (let i = 0; i < 7; i++) this.applyPanel(i); }
  applyPanel(i) {
    const S = shared(); const id = this.panels[i];
    const mat = this.ghosted ? S.ghost : this.seeker ? S.suit : (id && this.swatches && this.swatches[id]) ? this.swatches[id].mat : S.primer;
    for (const m of this.panelMeshes[i]) m.material = mat;
  }
  setSeeker(on) {
    this.seeker = on; const S = shared(), g = S.g;
    if (on && !this.hat) {
      this.hat = new THREE.Group(); this.hat.position.set(0, 0.44, 0); this.neck.add(this.hat);
      const b = new THREE.Mesh(g.brim, S.hat); b.castShadow = true; this.hat.add(b);
      const c = new THREE.Mesh(g.crown, S.hat); c.position.y = 0.1; c.castShadow = true; this.hat.add(c);
      const band = new THREE.Mesh(g.crown, S.band); band.scale.set(1.02, 0.25, 1.02); band.position.y = 0.04; this.hat.add(band);
      this.lamp = new THREE.Mesh(g.lamp, S.lens); this.lamp.rotation.x = Math.PI / 2; this.lamp.position.set(0, -0.56, 0.1); this.armR.add(this.lamp);
    }
    if (this.hat) { this.hat.visible = on; this.lamp.visible = on; }
    this.applyPanels();
  }
  setGhost(on) { this.ghosted = on; this.applyPanels(); this.eyes.visible = !on; this.shadow.visible = !on; for (const p of this.panelMeshes) for (const m of p) m.castShadow = !on; }
  setShadowMode(real) { this.shadow.visible = !real && !this.ghosted; for (const p of this.panelMeshes) for (const m of p) m.castShadow = real && !this.ghosted; }
  // speed: horizontal m/s; dt seconds
  animate(dt, speed, grounded) {
    const T = POSE_T[POSES[this.pose].key], k = 1 - Math.exp(-dt * 14);
    const moving = speed > 0.3;
    const tgt = moving ? POSE_T.stand : T;
    for (let i = 0; i < 14; i++) this.pp[i] += (tgt[i] - this.pp[i]) * k;
    this.walkAmt += ((moving ? Math.min(1, speed / 4) : 0) - this.walkAmt) * k;
    if (moving) this.walk += dt * (4 + speed * 1.6);
    const sw = Math.sin(this.walk) * 0.75 * this.walkAmt, air = grounded ? 0 : 0.5;
    const p = this.pp;
    this.body.position.set(0, p[0] + Math.abs(Math.cos(this.walk)) * 0.05 * this.walkAmt, p[3]);
    this.body.rotation.set(p[1], 0, p[2]);
    this.torso.rotation.x = p[4] + this.walkAmt * 0.06; this.neck.rotation.x = p[5];
    this.armL.rotation.set(p[6] + sw - air, 0, p[7]); this.armR.rotation.set(p[8] - sw - air, 0, p[9]);
    this.legL.rotation.set(p[10] - sw + air * 0.6, 0, p[11]); this.legR.rotation.set(p[12] + sw - air * 0.3, 0, p[13]);
    if (this.paintT > 0) { this.paintT -= dt; this.armR.rotation.x = -1.4 + Math.sin(this.paintT * 30) * 0.3; this.armR.rotation.z = 0.5; }
    this.eyes.visible = !this.ghosted && (this.seeker || this.eyesOn > 0);
  }
  snap() { const T = POSE_T[POSES[this.pose].key]; for (let i = 0; i < 14; i++) this.pp[i] = T[i]; this.walkAmt = 0; this.paintT = 0; this.animate(0, 0, true); }
  // world-space center of a panel (first mesh)
  panelPos(i, out) { return this.anchors[i].getWorldPosition(out); }
}
export { roundedBox };
