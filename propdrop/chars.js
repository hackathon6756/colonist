// Lamp Shady characters: the Inspector (seeker) and the Shady goo blob (undisguised hider).
import * as THREE from './three.module.min.js';
import { B, PAL } from './props.js';

export const COLORS = ['#d9583b', '#2f8a8c', '#e0a83a', '#7d5a8a', '#6f9a5a', '#4f6d93', '#e07a6a', '#9a8a3a'];
const SKIN = [0xf1c7a5, 0xd9a07a, 0xa8714f, 0x7a4f35, 0xe8b894, 0xc58b64];

let MAT = null;
export function charMat() { return MAT || (MAT = new THREE.MeshLambertMaterial({ vertexColors: true })); }

function shade(hex, k) { return new THREE.Color(hex).multiplyScalar(k).getHex(); }

// Inspector: trench coat in the player's colour, bucket hat, a chunky "Truth Zapper".
export function makeInspector(colorHex, seed = 0) {
  const c = new THREE.Color(colorHex).getHex(), skin = SKIN[seed % SKIN.length];
  const g = new THREE.Group();
  const body = new B();
  body.rbox(0.5, 0.72, 0.34, 0.12, c, 0, 0.68, 0); // coat
  body.rbox(0.52, 0.12, 0.36, 0.05, shade(c, 0.7), 0, 0.86, 0); // belt
  body.box(0.06, 0.05, 0.02, PAL.brass, 0, 0.89, 0.18);
  body.box(0.03, 0.5, 0.02, shade(c, 0.8), 0, 0.72, 0.172); // coat seam
  body.rbox(0.42, 0.14, 0.3, 0.06, shade(c, 0.85), 0, 1.33, 0.0); // collar
  body.sph(0.2, skin, 0, 1.56, 0.01, 1, 1.05, 1, 12, 9); // head
  body.sph(0.035, shade(skin, 0.9), 0, 1.54, 0.2, 1, 1, 1, 6, 5); // nose
  body.sph(0.028, PAL.ink, -0.075, 1.6, 0.175, 1, 1.2, 0.6, 6, 5); body.sph(0.028, PAL.ink, 0.075, 1.6, 0.175, 1, 1.2, 0.6, 6, 5);
  body.box(0.09, 0.018, 0.02, PAL.ink, -0.075, 1.665, 0.18, 0, 0, 0.15); body.box(0.09, 0.018, 0.02, PAL.ink, 0.075, 1.665, 0.18, 0, 0, -0.15);
  body.cyl(0.31, 0.31, 0.025, shade(c, 0.55), 0, 1.68, 0, 16); body.cyl(0.18, 0.21, 0.16, shade(c, 0.55), 0, 1.69, 0, 14); // hat
  body.cyl(0.215, 0.215, 0.04, PAL.cream, 0, 1.7, 0, 14); // hat band
  body.rbox(0.12, 0.42, 0.12, 0.05, c, -0.3, 0.86, 0, 0, 0, 0.12); // left arm
  const bm = new THREE.Mesh(body.build({ ao: false }), charMat()); bm.castShadow = true; g.add(bm);
  const legs = [];
  for (const s of [-1, 1]) {
    const lg = new B(); lg.rbox(0.15, 0.62, 0.16, 0.06, 0x3a3532, 0, -0.62, 0); lg.rbox(0.17, 0.09, 0.27, 0.04, 0x2a2420, 0, -0.66, 0.05);
    const m = new THREE.Mesh(lg.build({ ao: false }), charMat()); m.position.set(s * 0.12, 0.66, 0); m.castShadow = true; g.add(m); legs.push(m);
  }
  // right arm + zapper, pivot at shoulder
  const arm = new B();
  arm.rbox(0.12, 0.38, 0.12, 0.05, c, 0, -0.36, 0); arm.sph(0.07, skin, 0, -0.4, 0.02, 1, 1, 1, 8, 6);
  arm.rbox(0.09, 0.12, 0.34, 0.03, PAL.char, 0, -0.47, 0.14); arm.cylZ(0.035, 0.18, PAL.steel, 0, -0.43, 0.38, 10);
  arm.box(0.05, 0.12, 0.06, PAL.tomato, 0, -0.6, 0.06);
  const am = new THREE.Mesh(arm.build({ ao: false }), charMat()); am.position.set(0.31, 1.22, 0); am.rotation.x = -0.9; am.castShadow = true; g.add(am);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd36b })); tip.position.set(0, -0.43, 0.48); am.add(tip);
  g.userData = { legs, arm: am, tip, body: bm, kind: 'inspector' };
  return g;
}

// Shady: a goo blob wearing a tiny lampshade. Wobbles.
export function makeBlob(colorHex) {
  const c = new THREE.Color(colorHex).getHex();
  const g = new THREE.Group();
  const b = new B();
  b.sph(0.27, c, 0, 0.24, 0, 1, 0.9, 1, 14, 10);
  b.sph(0.18, shade(c, 1.15), -0.08, 0.34, 0.08, 1, 0.8, 0.8, 8, 6);
  b.sph(0.075, PAL.white, -0.09, 0.32, 0.22, 1, 1.2, 0.6, 8, 6); b.sph(0.075, PAL.white, 0.09, 0.32, 0.22, 1, 1.2, 0.6, 8, 6);
  b.sph(0.035, PAL.ink, -0.085, 0.31, 0.26, 1, 1.2, 0.6, 6, 5); b.sph(0.035, PAL.ink, 0.095, 0.31, 0.26, 1, 1.2, 0.6, 6, 5);
  b.lathe([[0.08, 0], [0.17, -0.16], [0.16, -0.16], [0.075, 0]], PAL.cream, 0, 0.62, 0, 12); // lampshade hat
  b.cyl(0.06, 0.06, 0.02, PAL.brass, 0, 0.6, 0, 8);
  const m = new THREE.Mesh(b.build({ ao: false }), charMat()); m.castShadow = true; g.add(m);
  g.userData = { body: m, kind: 'blob' };
  return g;
}
