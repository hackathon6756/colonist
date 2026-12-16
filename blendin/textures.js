// Procedural, seeded paint swatches. Every texture gets the same gouache paper grain so the whole game reads as one
// hand-painted picture book. Each swatch also reports its average color (Lab) and pattern contrast for the camo model.

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

export function hexRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const rgbStr = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
function shade(hex, f) { const [r, g, b] = hexRgb(hex); return f >= 0 ? rgbStr(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f) : rgbStr(r * (1 + f), g * (1 + f), b * (1 + f)); }
function jit(hex, R, amt) { return shade(hex, (R() * 2 - 1) * amt); }
function mixHex(a, b, t) { const A = hexRgb(a), B = hexRgb(b); return rgbStr(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); }

// draw something that must tile seamlessly: repeat it on the wrapped copies when it touches an edge
function wrap(W, H, x, y, m, fn) {
  for (const dx of [0, -W, W]) for (const dy of [0, -H, H]) {
    const xx = x + dx, yy = y + dy;
    if (xx < -m || xx > W + m || yy < -m || yy > H + m) continue;
    fn(xx, yy);
  }
}
function blob(ctx, x, y, r, R, pts = 9) {
  ctx.beginPath();
  for (let i = 0; i <= pts; i++) { const a = i / pts * Math.PI * 2, rr = r * (0.75 + R() * 0.5); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.closePath(); ctx.fill();
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

const P = {};
P.flat = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  // soft mottling like a brushed wall
  for (let i = 0; i < 26; i++) { ctx.fillStyle = jit(d.c, R, 0.05); ctx.globalAlpha = 0.25; const x = R() * W, y = R() * H, r = 20 + R() * 50; wrap(W, H, x, y, r, (a, b) => blob(ctx, a, b, r, R)); }
  ctx.globalAlpha = 1;
};
P.brick = (ctx, W, H, d, R) => {
  const rows = d.rows || 8, cols = d.cols || 4, bh = H / rows, bw = W / cols, m = d.m || 3;
  ctx.fillStyle = d.c2 || '#cfc6b5'; ctx.fillRect(0, 0, W, H);
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * bw / 2;
    for (let i = -1; i <= cols; i++) {
      const x = i * bw + off; ctx.fillStyle = jit(d.c, R, d.var ?? 0.1);
      ctx.fillRect(x + m / 2, r * bh + m / 2, bw - m, bh - m);
      // a few chips and darker edges
      ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(x + m / 2, r * bh + bh - m / 2 - 2, bw - m, 2);
      if (R() < 0.3) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x + m / 2 + R() * bw * 0.6, r * bh + m / 2 + 2, 6 + R() * 10, 3); }
    }
  }
};
P.tiles = (ctx, W, H, d, R) => {
  const n = d.n || 4, s = W / n, g = d.g ?? 2;
  ctx.fillStyle = d.grout || shade(d.c, -0.25); ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const base = d.list ? d.list[Math.floor(R() * d.list.length)] : ((i + j) % 2 ? d.c2 : d.c);
    ctx.fillStyle = jit(base, R, 0.04); ctx.fillRect(i * s + g / 2, j * s + g / 2, s - g, s - g);
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(i * s + g / 2, j * s + g / 2, s - g, (s - g) * 0.12);
  }
};
P.planks = (ctx, W, H, d, R) => {
  const rows = d.rows || 6, h = H / rows;
  for (let r = 0; r < rows; r++) {
    const base = jit(d.c, R, 0.09); ctx.fillStyle = base; ctx.fillRect(0, r * h, W, h);
    ctx.strokeStyle = 'rgba(40,20,10,0.13)'; ctx.lineWidth = 1;
    for (let k = 0; k < 5; k++) { ctx.beginPath(); const y = r * h + 3 + R() * (h - 6); ctx.moveTo(0, y); for (let x = 0; x <= W; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.03 + k + r) * 1.5); ctx.stroke(); }
    ctx.fillStyle = 'rgba(30,15,5,0.35)'; ctx.fillRect(0, r * h, W, 2);
    const seam = R() * W; ctx.fillRect(seam, r * h, 2, h);
    if (R() < 0.4) { ctx.fillStyle = 'rgba(60,30,10,0.25)'; ctx.beginPath(); ctx.ellipse(R() * W, r * h + h / 2, 5, 2.5, 0, 0, 7); ctx.fill(); }
  }
};
P.wood = (ctx, W, H, d, R) => { // furniture grain, vertical-ish, no seams
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 40; k++) { ctx.strokeStyle = R() < 0.5 ? 'rgba(60,30,10,0.12)' : 'rgba(255,240,220,0.08)'; ctx.beginPath(); const y = R() * H; ctx.moveTo(0, y); for (let x = 0; x <= W; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.024 + k) * 3); ctx.stroke(); }
};
P.stripes = (ctx, W, H, d, R) => {
  const list = d.list; const tot = list.reduce((a, s) => a + s[1], 0); let x = 0;
  for (const [c, w] of list) { const px = w / tot * W; ctx.fillStyle = c; if (d.dir === 'h') ctx.fillRect(0, x, W, px + 0.5); else ctx.fillRect(x, 0, px + 0.5, H); x += px; }
};
P.dots = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  const n = d.n || 4, s = W / n, r = s * (d.r || 0.2);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    ctx.fillStyle = d.list ? d.list[(i + j * 3) % d.list.length] : d.c2;
    const x = i * s + s / 2 + (j % 2) * s / 2, y = j * s + s / 2;
    wrap(W, H, x, y, r, (a, b) => { ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.fill(); });
  }
};
P.grass = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 30; i++) { ctx.fillStyle = jit(d.c, R, 0.12); ctx.globalAlpha = 0.35; const x = R() * W, y = R() * H, r = 15 + R() * 30; wrap(W, H, x, y, r, (a, b) => blob(ctx, a, b, r, R)); }
  ctx.globalAlpha = 1; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  for (let i = 0; i < 1300; i++) {
    const x = R() * W, y = R() * H, l = 3 + R() * 7, a = -Math.PI / 2 + (R() - 0.5) * 0.9;
    ctx.strokeStyle = jit(d.c, R, 0.22);
    wrap(W, H, x, y, 10, (px, py) => { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); ctx.stroke(); });
  }
  if (d.flowers) for (let i = 0; i < 26; i++) { ctx.fillStyle = d.flowers[i % d.flowers.length]; const x = R() * W, y = R() * H; wrap(W, H, x, y, 4, (a, b) => { ctx.beginPath(); ctx.arc(a, b, 2.2, 0, 7); ctx.fill(); }); }
};
P.speckle = (ctx, W, H, d, R) => { // asphalt, carpet, gravel, terrazzo
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 20; i++) { ctx.fillStyle = jit(d.c, R, 0.08); ctx.globalAlpha = 0.4; const x = R() * W, y = R() * H, r = 15 + R() * 40; wrap(W, H, x, y, r, (a, b) => blob(ctx, a, b, r, R)); }
  ctx.globalAlpha = 1;
  const n = d.n || 2200, sz = d.sz || 1.6, list = d.list || [shade(d.c, 0.25), shade(d.c, -0.3)];
  for (let i = 0; i < n; i++) { ctx.fillStyle = list[Math.floor(R() * list.length)]; const s = sz * (0.5 + R()); ctx.fillRect(R() * W, R() * H, s, s); }
};
P.concrete = (ctx, W, H, d, R) => {
  P.speckle(ctx, W, H, { c: d.c, n: 900, sz: 1.2 }, R);
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, W - 2, H - 2);
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 1;
  for (let k = 0; k < 2; k++) { ctx.beginPath(); let x = R() * W, y = R() * H; ctx.moveTo(x, y); for (let s = 0; s < 6; s++) { x += (R() - 0.5) * 30; y += R() * 18; ctx.lineTo(x, y); } ctx.stroke(); }
};
P.leaves = (ctx, W, H, d, R) => { // hedges, canopy, ivy
  ctx.fillStyle = shade(d.c, -0.25); ctx.fillRect(0, 0, W, H);
  const list = d.list || [shade(d.c, -0.12), d.c, shade(d.c, 0.12), shade(d.c, 0.25)];
  for (let i = 0; i < (d.n || 700); i++) {
    const x = R() * W, y = R() * H, r = (d.size || 6) * (0.6 + R() * 0.8), a = R() * 3;
    ctx.fillStyle = list[Math.floor(R() * list.length)];
    wrap(W, H, x, y, r * 2, (px, py) => { ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.55, a, 0, 7); ctx.fill(); });
  }
  if (d.blooms) for (let i = 0; i < 40; i++) { ctx.fillStyle = d.blooms[i % d.blooms.length]; const x = R() * W, y = R() * H; wrap(W, H, x, y, 6, (a, b) => { for (let p = 0; p < 5; p++) { ctx.beginPath(); ctx.arc(a + Math.cos(p * 1.26) * 3, b + Math.sin(p * 1.26) * 3, 2.4, 0, 7); ctx.fill(); } ctx.fillStyle = '#f6d65a'; ctx.beginPath(); ctx.arc(a, b, 1.6, 0, 7); ctx.fill(); ctx.fillStyle = d.blooms[i % d.blooms.length]; }); }
};
P.soil = (ctx, W, H, d, R) => { P.speckle(ctx, W, H, { c: d.c, n: 1600, sz: 2.4, list: [shade(d.c, -0.3), shade(d.c, 0.2), shade(d.c, -0.15)] }, R); };
P.board = (ctx, W, H, d, R) => { // chalkboard
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 14; i++) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; blob(ctx, R() * W, R() * H, 30 + R() * 60, R); }
  ctx.strokeStyle = 'rgba(245,245,235,0.75)'; ctx.fillStyle = 'rgba(245,245,235,0.8)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  ctx.font = `bold ${Math.round(H * 0.12)}px "Comic Sans MS", "Chalkboard SE", cursive`;
  const lines = d.text || ['a² + b² = c²', 'Quiz Friday!', 'paint ≠ hide?'];
  lines.forEach((t, i) => ctx.fillText(t, W * 0.06 + R() * 10, H * (0.24 + i * 0.22)));
  ctx.beginPath(); ctx.arc(W * 0.8, H * 0.45, H * 0.15, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W * 0.65, H * 0.75); ctx.lineTo(W * 0.95, H * 0.75); ctx.lineTo(W * 0.8, H * 0.55); ctx.closePath(); ctx.stroke();
};
P.cork = (ctx, W, H, d, R) => {
  P.speckle(ctx, W, H, { c: d.c || '#b98c58', n: 3000, sz: 1.5, list: ['#8a5f34', '#d7b07a', '#6e4a28'] }, R);
  if (d.papers) for (let i = 0; i < d.papers; i++) {
    const w = W * (0.12 + R() * 0.12), h = H * (0.18 + R() * 0.2), x = R() * (W - w), y = R() * (H - h);
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate((R() - 0.5) * 0.2);
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-w / 2 + 2, -h / 2 + 3, w, h);
    ctx.fillStyle = ['#fbf6e9', '#f6d65a', '#9fd0e6', '#f3a0a0', '#bfe3a6'][Math.floor(R() * 5)]; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = 'rgba(40,40,60,0.45)'; for (let l = 0; l < 5; l++) ctx.fillRect(-w / 2 + 4, -h / 2 + 8 + l * h / 7, w * (0.5 + R() * 0.4), 2);
    ctx.fillStyle = ['#d0453a', '#2f6fb0', '#3d9a5b'][Math.floor(R() * 3)]; ctx.beginPath(); ctx.arc(0, -h / 2 + 4, 3, 0, 7); ctx.fill();
    ctx.restore();
  }
};
P.marble = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 10; i++) { ctx.fillStyle = jit(d.c, R, 0.04); ctx.globalAlpha = 0.4; const x = R() * W, y = R() * H, r = 30 + R() * 50; wrap(W, H, x, y, r, (a, b) => blob(ctx, a, b, r, R)); }
  ctx.globalAlpha = 1;
  for (let v = 0; v < 4; v++) {
    ctx.strokeStyle = `rgba(${d.vein || '90,90,100'},${0.06 + R() * 0.1})`; ctx.lineWidth = 0.6 + R() * 1.4;
    let x = R() * W, y = 0; ctx.beginPath(); ctx.moveTo(x, y);
    while (y < H) { x += (R() - 0.5) * 14; y += 10 + R() * 18; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  if (d.grid) { ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, W, H); }
};
P.gingham = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H); const n = d.n || 6, s = W / n; ctx.fillStyle = d.c2; ctx.globalAlpha = 0.55;
  for (let i = 0; i < n; i += 2) { ctx.fillRect(i * s, 0, s, H); ctx.fillRect(0, i * s, W, s); }
  ctx.globalAlpha = 1;
};
P.motif = (ctx, W, H, d, R) => { // damask-ish wallpaper with little flowers on a diamond lattice
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  const n = d.n || 3, s = W / n; ctx.strokeStyle = d.c2; ctx.globalAlpha = 0.45; ctx.lineWidth = 2;
  for (let i = -1; i <= n; i++) { ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s + H, H); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i * s + s, 0); ctx.lineTo(i * s + s - H, H); ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.fillStyle = d.c2;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = i * s + s / 2, y = j * s + s / 2;
    for (let p = 0; p < 6; p++) { ctx.beginPath(); ctx.ellipse(x + Math.cos(p * 1.047) * s * 0.11, y + Math.sin(p * 1.047) * s * 0.11, s * 0.08, s * 0.045, p * 1.047, 0, 7); ctx.fill(); }
    ctx.fillStyle = d.c3 || shade(d.c2, 0.3); ctx.beginPath(); ctx.arc(x, y, s * 0.05, 0, 7); ctx.fill(); ctx.fillStyle = d.c2;
  }
};
P.chevron = (ctx, W, H, d, R) => {
  const list = d.list, n = list.length * (d.rep || 2), h = H / n;
  for (let i = -1; i <= n; i++) {
    ctx.fillStyle = list[((i % list.length) + list.length) % list.length]; ctx.beginPath();
    const seg = W / 4;
    for (let k = 0; k <= 4; k++) ctx.lineTo(k * seg, i * h + (k % 2 ? h * 0.6 : 0));
    for (let k = 4; k >= 0; k--) ctx.lineTo(k * seg, i * h + h + (k % 2 ? h * 0.6 : 0));
    ctx.closePath(); ctx.fill();
  }
};
P.lockers = (ctx, W, H, d, R) => {
  const n = d.n || 2, w = W / n;
  for (let i = 0; i < n; i++) {
    const x = i * w; ctx.fillStyle = jit(d.c, R, 0.04); ctx.fillRect(x, 0, w, H);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x, 0, 3, H);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x + 3, 0, 2, H);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; for (let v = 0; v < 4; v++) ctx.fillRect(x + w * 0.25, H * 0.1 + v * 9, w * 0.5, 4);
    ctx.fillStyle = '#c9c9c9'; ctx.fillRect(x + w * 0.75, H * 0.5, 6, 20); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x + w * 0.75, H * 0.5 + 18, 6, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = 'bold 14px sans-serif'; ctx.fillText(String(100 + Math.floor(R() * 300)), x + w * 0.2, H * 0.92);
  }
};
P.corrugated = (ctx, W, H, d, R) => {
  const n = d.n || 12, w = W / n;
  for (let i = 0; i < n; i++) { const g = ctx.createLinearGradient(i * w, 0, i * w + w, 0); g.addColorStop(0, shade(d.c, -0.18)); g.addColorStop(0.5, shade(d.c, 0.12)); g.addColorStop(1, shade(d.c, -0.18)); ctx.fillStyle = g; ctx.fillRect(i * w, 0, w, H); }
  for (let i = 0; i < 10; i++) { ctx.fillStyle = 'rgba(120,60,30,0.12)'; blob(ctx, R() * W, R() * H, 8 + R() * 20, R); }
};
P.stars = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  const star = (x, y, r) => { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); };
  const n = d.n || 4, s = W / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { ctx.fillStyle = d.list ? d.list[(i * 2 + j) % d.list.length] : d.c2; star(i * s + s / 2 + (j % 2) * s / 2, j * s + s / 2, s * 0.22); }
};
P.bands = P.stripes;
P.metal = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 80; i++) { ctx.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)'; ctx.fillRect(R() * W, 0, 1 + R() * 2, H); }
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, W, 3); ctx.fillRect(0, 0, 3, H);
  ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(3, 3, W, 2);
  if (d.rust) for (let i = 0; i < 12; i++) { ctx.fillStyle = 'rgba(150,80,40,0.18)'; blob(ctx, R() * W, R() * H, 4 + R() * 14, R); }
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; for (const [x, y] of [[10, 10], [W - 10, 10], [10, H - 10], [W - 10, H - 10]]) { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); }
};
P.cardboard = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c || '#c59a62'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(90,60,30,0.12)'; for (let i = 0; i < 40; i++) { ctx.beginPath(); const x = R() * W; ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  ctx.fillStyle = 'rgba(230,210,170,0.55)'; ctx.fillRect(0, H * 0.44, W, H * 0.12);
  ctx.strokeStyle = 'rgba(60,40,20,0.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(W * 0.15, H * 0.2); ctx.lineTo(W * 0.25, H * 0.12); ctx.lineTo(W * 0.35, H * 0.2); ctx.stroke();
  ctx.fillStyle = 'rgba(60,40,20,0.55)'; ctx.font = 'bold 18px sans-serif'; ctx.fillText(d.word || 'FRAGILE', W * 0.5, H * 0.85);
};
P.terracotta = (ctx, W, H, d, R) => { P.speckle(ctx, W, H, { c: d.c || '#c06a43', n: 700, sz: 1.4 }, R); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, 0, W, 6); };
P.water = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) { const x = R() * W, y = R() * H, w = 10 + R() * 30; wrap(W, H, x, y, w, (a, b) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.quadraticCurveTo(a + w / 2, b - 4, a + w, b); ctx.stroke(); }); }
};
P.siding = (ctx, W, H, d, R) => { // clapboard / shed siding
  const rows = d.rows || 8, h = H / rows; ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  for (let r = 0; r < rows; r++) { const g = ctx.createLinearGradient(0, r * h, 0, r * h + h); g.addColorStop(0, shade(d.c, -0.16)); g.addColorStop(0.25, d.c); g.addColorStop(1, shade(d.c, 0.06)); ctx.fillStyle = g; ctx.fillRect(0, r * h, W, h); }
};
P.stone = (ctx, W, H, d, R) => { // irregular stones
  ctx.fillStyle = d.c2 || '#8d8578'; ctx.fillRect(0, 0, W, H);
  const rows = d.rows || 5, h = H / rows;
  for (let r = 0; r < rows; r++) { let x = -R() * 40; while (x < W) { const w = 30 + R() * 50; ctx.fillStyle = jit(d.c, R, 0.12); roundRect(ctx, x + 2, r * h + 2, w - 4, h - 4, 8); ctx.fill(); x += w; } }
};
P.window = (ctx, W, H, d, R) => {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, d.c || '#cfe6ef'); g.addColorStop(1, d.c2 || '#f4efd8'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.moveTo(W * 0.1, H); ctx.lineTo(W * 0.35, 0); ctx.lineTo(W * 0.45, 0); ctx.lineTo(W * 0.2, H); ctx.fill();
  ctx.fillStyle = d.frame || '#f2ede2'; const m = W * 0.05; ctx.fillRect(0, 0, W, m); ctx.fillRect(0, H - m, W, m); ctx.fillRect(0, 0, m, H); ctx.fillRect(W - m, 0, m, H); ctx.fillRect(W / 2 - m / 2, 0, m, H); ctx.fillRect(0, H / 2 - m / 2, W, m);
};
P.ceiling = (ctx, W, H, d, R) => { P.tiles(ctx, W, H, { c: d.c || '#efe9dc', c2: d.c || '#efe9dc', n: 2, g: 3, grout: '#c9c0ae' }, R); P.speckle; };
P.light = (ctx, W, H, d, R) => { ctx.fillStyle = d.c || '#fff8e6'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, 0, W, 6); ctx.fillRect(0, H - 6, W, 6); ctx.fillRect(0, 0, 6, H); ctx.fillRect(W - 6, 0, 6, H); };
P.toybox = (ctx, W, H, d, R) => { // boxed toys on shelves: colored box with a window and a logo stripe
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  const n = d.n || 2, w = W / n;
  for (let i = 0; i < n; i++) {
    const x = i * w; ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x, 0, 2, H);
    ctx.fillStyle = d.c2; ctx.fillRect(x + 4, H * 0.08, w - 8, H * 0.16);
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; roundRect(ctx, x + w * 0.18, H * 0.32, w * 0.64, H * 0.5, 10); ctx.fill();
    ctx.fillStyle = d.c3 || shade(d.c, -0.3); ctx.beginPath(); ctx.arc(x + w / 2, H * 0.57, w * 0.16, 0, 7); ctx.fill();
  }
};
P.plush = (ctx, W, H, d, R) => { P.speckle(ctx, W, H, { c: d.c, n: 4000, sz: 1.1, list: [shade(d.c, 0.12), shade(d.c, -0.1)] }, R); };
P.parquet = (ctx, W, H, d, R) => {
  const n = d.n || 4, s = W / n, k = 4, w = s / k;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let t = 0; t < k; t++) {
    ctx.fillStyle = jit(d.c, R, 0.1);
    if ((i + j) % 2) ctx.fillRect(i * s + t * w, j * s, w - 1, s - 1); else ctx.fillRect(i * s, j * s + t * w, s - 1, w - 1);
  }
};

// ---------- one-off murals, paintings, posters, rugs (mapped once across a single face) ----------
P.graffiti = (ctx, W, H, d, R) => {
  // base wall
  if (d.base === 'brick') P.brick(ctx, W, H, { c: d.bc || '#9b4b37', c2: '#cdbfa8', rows: 14, cols: 6 }, R);
  else { ctx.fillStyle = d.bc || '#cfc7b8'; ctx.fillRect(0, 0, W, H); }
  const pal = d.pal || ['#e2583e', '#f2b134', '#2b9c8e', '#3c5aa6', '#f6efe1', '#7b4ea3'];
  // background splashes
  for (let i = 0; i < 6; i++) { ctx.fillStyle = pal[Math.floor(R() * pal.length)]; ctx.globalAlpha = 0.85; blob(ctx, R() * W, H * (0.25 + R() * 0.5), H * (0.15 + R() * 0.25), R, 12); }
  ctx.globalAlpha = 1;
  // drips
  for (let i = 0; i < 18; i++) { ctx.fillStyle = pal[Math.floor(R() * pal.length)]; const x = R() * W, y = H * (0.3 + R() * 0.4); ctx.fillRect(x, y, 3 + R() * 3, H * (0.05 + R() * 0.25)); }
  // the word
  const word = d.word || 'HUE';
  ctx.save(); ctx.translate(W / 2, H * 0.58); ctx.rotate((R() - 0.5) * 0.12);
  let fs = H * 0.55; ctx.font = `900 ${fs}px "Arial Black", Impact, sans-serif`;
  const tw = ctx.measureText(word).width; if (tw > W * 0.86) { fs *= W * 0.86 / tw; ctx.font = `900 ${fs}px "Arial Black", Impact, sans-serif`; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = fs * 0.2; ctx.strokeStyle = '#2b2622'; ctx.strokeText(word, 4, 6);
  ctx.lineWidth = fs * 0.12; ctx.strokeStyle = pal[4] || '#f6efe1'; ctx.strokeText(word, 0, 0);
  const g = ctx.createLinearGradient(0, -fs / 2, 0, fs / 2); g.addColorStop(0, pal[1]); g.addColorStop(0.55, pal[0]); g.addColorStop(1, pal[5] || pal[3]);
  ctx.fillStyle = g; ctx.fillText(word, 0, 0);
  ctx.restore();
  // small tags
  ctx.font = `bold ${H * 0.07}px "Comic Sans MS", cursive`; ctx.fillStyle = '#2b2622';
  for (let i = 0; i < 3; i++) ctx.fillText(['bloks rule', 'shh', 'u saw nothing', 'was here', 'stay still'][Math.floor(R() * 5)], R() * W * 0.8, H * (0.12 + R() * 0.1));
  // stars + arrow
  ctx.fillStyle = pal[2]; for (let i = 0; i < 4; i++) { const x = R() * W, y = H * (0.1 + R() * 0.8), r = H * 0.05; ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.fill(); }
};
P.painting = (ctx, W, H, d, R) => {
  const pal = d.pal; const st = d.style;
  ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, W, H);
  if (st === 'fields') {
    for (let i = 1; i < pal.length; i++) { ctx.fillStyle = pal[i]; ctx.globalAlpha = 0.92; const y = H * (0.08 + (i - 1) * (0.84 / (pal.length - 1))); blob(ctx, W / 2, y + H * 0.84 / (pal.length - 1) / 2, 0, R); ctx.fillRect(W * 0.08, y + 4, W * 0.84, H * 0.84 / (pal.length - 1) - 10); }
    ctx.globalAlpha = 1;
  } else if (st === 'circles') {
    for (let i = 0; i < 9; i++) { ctx.fillStyle = pal[1 + (i % (pal.length - 1))]; ctx.beginPath(); ctx.arc(R() * W, R() * H, H * (0.06 + R() * 0.22), 0, 7); ctx.fill(); }
    ctx.strokeStyle = '#2b2622'; ctx.lineWidth = 4; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(R() * W, R() * H); ctx.lineTo(R() * W, R() * H); ctx.stroke(); }
  } else if (st === 'grid') {
    const xs = [0, W * (0.2 + R() * 0.2), W * (0.55 + R() * 0.2), W], ys = [0, H * (0.25 + R() * 0.2), H * (0.6 + R() * 0.2), H];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { ctx.fillStyle = R() < 0.55 ? pal[0] : pal[1 + Math.floor(R() * (pal.length - 1))]; ctx.fillRect(xs[i], ys[j], xs[i + 1] - xs[i], ys[j + 1] - ys[j]); }
    ctx.fillStyle = '#2b2622'; for (const x of xs) ctx.fillRect(x - 5, 0, 10, H); for (const y of ys) ctx.fillRect(0, y - 5, W, 10);
  } else if (st === 'waves') {
    for (let i = 1; i < pal.length; i++) { ctx.fillStyle = pal[i]; ctx.beginPath(); const y0 = H * (i / pal.length); ctx.moveTo(0, H); ctx.lineTo(0, y0); for (let x = 0; x <= W; x += 10) ctx.lineTo(x, y0 + Math.sin(x * 0.02 + i * 1.7) * H * 0.05); ctx.lineTo(W, H); ctx.fill(); }
    ctx.fillStyle = pal[1]; ctx.beginPath(); ctx.arc(W * 0.75, H * 0.2, H * 0.09, 0, 7); ctx.fill();
  } else { // blobs
    for (let i = 0; i < 7; i++) { ctx.fillStyle = pal[1 + (i % (pal.length - 1))]; blob(ctx, R() * W, R() * H, H * (0.1 + R() * 0.2), R, 14); }
  }
  // canvas weave + a little impasto
  ctx.globalAlpha = 0.06; ctx.fillStyle = '#000'; for (let x = 0; x < W; x += 4) ctx.fillRect(x, 0, 1, H); for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1); ctx.globalAlpha = 1;
};
P.poster = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = d.c2; ctx.beginPath(); ctx.arc(W / 2, H * 0.42, Math.min(W, H) * 0.28, 0, 7); ctx.fill();
  ctx.fillStyle = d.c3 || '#2b2622'; ctx.font = `900 ${Math.round(W * 0.14)}px "Arial Black", sans-serif`; ctx.textAlign = 'center';
  ctx.fillText(d.word || 'READ!', W / 2, H * 0.86);
  ctx.font = `bold ${Math.round(W * 0.06)}px sans-serif`; ctx.fillText(d.sub || '', W / 2, H * 0.95);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, W - 16, H - 16);
};
P.rug = (ctx, W, H, d, R) => {
  const pal = d.pal; ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, W, H);
  const b = Math.min(W, H) * 0.08;
  ctx.fillStyle = pal[1]; ctx.fillRect(b, b, W - 2 * b, H - 2 * b);
  ctx.fillStyle = pal[2]; ctx.fillRect(b * 1.6, b * 1.6, W - 3.2 * b, H - 3.2 * b);
  ctx.fillStyle = pal[1];
  const n = 6; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const x = b * 2.5 + (W - 5 * b) * (i + 0.5) / n, y = b * 2.5 + (H - 5 * b) * (j + 0.5) / 3; ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x + 10, y); ctx.lineTo(x, y + 14); ctx.lineTo(x - 10, y); ctx.fill(); }
  ctx.fillStyle = pal[3] || pal[0]; ctx.beginPath(); ctx.ellipse(W / 2, H / 2, W * 0.16, H * 0.2, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.2)'; for (let x = 0; x < W; x += 6) ctx.fillRect(x, 0, 2, b * 0.4);
};
P.playmat = (ctx, W, H, d, R) => { // kids' road mat
  ctx.fillStyle = '#7fb069'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#5b5f66'; ctx.lineWidth = H * 0.1; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(W * 0.1, H * 0.2); ctx.lineTo(W * 0.9, H * 0.2); ctx.lineTo(W * 0.9, H * 0.8); ctx.lineTo(W * 0.1, H * 0.8); ctx.closePath(); ctx.moveTo(W * 0.5, H * 0.2); ctx.lineTo(W * 0.5, H * 0.8); ctx.stroke();
  ctx.strokeStyle = '#f2efe4'; ctx.lineWidth = 3; ctx.setLineDash([12, 10]); ctx.stroke(); ctx.setLineDash([]);
  const houses = ['#e2583e', '#f2b134', '#3c5aa6', '#f6efe1'];
  for (let i = 0; i < 8; i++) { ctx.fillStyle = houses[i % 4]; const x = W * (0.15 + R() * 0.7), y = R() < 0.5 ? H * 0.05 : H * (0.4 + R() * 0.15); ctx.fillRect(x, y, 22, 18); ctx.fillStyle = '#7d3b2c'; ctx.beginPath(); ctx.moveTo(x - 3, y); ctx.lineTo(x + 11, y - 10); ctx.lineTo(x + 25, y); ctx.fill(); }
  ctx.fillStyle = '#6fb7d8'; ctx.beginPath(); ctx.ellipse(W * 0.3, H * 0.5, W * 0.1, H * 0.1, 0, 0, 7); ctx.fill();
};
P.worldmap = (ctx, W, H, d, R) => {
  ctx.fillStyle = '#9cc7d6'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; for (let x = 0; x < W; x += W / 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += H / 6) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  const land = ['#a8c686', '#e3c98c', '#d9a46c', '#b5d39a'];
  for (let i = 0; i < 7; i++) { ctx.fillStyle = land[i % 4]; blob(ctx, W * (0.1 + R() * 0.8), H * (0.2 + R() * 0.6), H * (0.08 + R() * 0.14), R, 16); }
  ctx.strokeStyle = '#6e5a44'; ctx.lineWidth = 8; ctx.strokeRect(0, 0, W, H);
};
P.alphabet = (ctx, W, H, d, R) => {
  const L = 'ABCDEFGHIJKLM', cols = ['#e2583e', '#f2b134', '#2b9c8e', '#3c5aa6', '#7b4ea3', '#e48aa0'], w = W / L.length;
  for (let i = 0; i < L.length; i++) { ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(i * w, 0, w, H); ctx.fillStyle = '#fbf6e9'; ctx.fillRect(i * w + 4, 4, w - 8, H - 8); ctx.fillStyle = cols[i % cols.length]; ctx.font = `900 ${H * 0.6}px "Arial Black", sans-serif`; ctx.textAlign = 'center'; ctx.fillText(L[i], i * w + w / 2, H * 0.75); }
};
P.sign = (ctx, W, H, d, R) => {
  ctx.fillStyle = d.c; ctx.fillRect(0, 0, W, H); ctx.strokeStyle = d.c2; ctx.lineWidth = H * 0.08; ctx.strokeRect(H * 0.08, H * 0.08, W - H * 0.16, H - H * 0.16);
  ctx.fillStyle = d.c2; ctx.font = `900 ${H * 0.5}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(d.word, W / 2, H * 0.54);
};

function grain(ctx, W, H, amt, R) {
  const img = ctx.getImageData(0, 0, W, H), a = img.data;
  for (let i = 0; i < a.length; i += 4) { const n = (R() - 0.5) * amt; a[i] += n; a[i + 1] += n; a[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
}

function srgbToLin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
export function rgbToLab(r, g, b) {
  const R = srgbToLin(r), G = srgbToLin(g), B = srgbToLin(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

// def -> { canvas, avg:[r,g,b], lab, contrast }
export function paintSwatch(def, seed) {
  const W = def.w || 256, H = def.h || 256;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const R = rng(seed);
  (P[def.p] || P.flat)(ctx, W, H, def, R);
  ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  if (def.grain !== 0) grain(ctx, W, H, def.grain || 14, R);
  // stats on a 24x24 downsample
  const s = document.createElement('canvas'); s.width = 24; s.height = 24; const sc = s.getContext('2d', { willReadFrequently: true });
  sc.drawImage(cv, 0, 0, 24, 24); const px = sc.getImageData(0, 0, 24, 24).data;
  let r = 0, g = 0, b = 0, l2 = 0, l1 = 0; const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) { r += px[i]; g += px[i + 1]; b += px[i + 2]; const L = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255; l1 += L; l2 += L * L; }
  r /= n; g /= n; b /= n; const mean = l1 / n, sd = Math.sqrt(Math.max(0, l2 / n - mean * mean));
  return { canvas: cv, avg: [r, g, b], lab: rgbToLab(r, g, b), contrast: Math.min(1, sd / 0.22) };
}
