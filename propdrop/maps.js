// Lamp Shady maps. Each map is a seeded builder: identical on every client, so prop indices match online.
import { PAL } from './props.js';

const PI = Math.PI, HP = PI / 2;
const W_IN = 0.08; // half wall thickness

// --- helpers -------------------------------------------------------------
// a run of identical-width furniture along x (horizontal wall) starting at x0
function runX(M, ids, x0, z, ry, step, v = 0) { return ids.map((id, i) => id ? M.put(id, x0 + step * i, z, ry, v) : null).filter(Boolean); }
function runZ(M, ids, x, z0, ry, step, v = 0) { return ids.map((id, i) => id ? M.put(id, x, z0 + step * i, ry, v) : null).filter(Boolean); }
const chance = (M, p) => M.r() < p;
function counterTop(M, c, list) { // decorate a counter top with a few items spread out
  const n = list.length; list.forEach((it, i) => { if (!it) return; const [id, v = 0, ry = 0] = Array.isArray(it) ? it : [it]; M.on(c, 0, id, (i + 0.5) / n, 0.45 + (M.r() - 0.5) * 0.3, ry + (M.r() - 0.5) * 0.4, v); });
}
function diningSet(M, x, z, opts = {}) {
  const t = M.put(opts.table || 'dtable', x, z, opts.ry || 0);
  const cv = opts.chairV ?? 0;
  if (!opts.round) {
    for (const dx of [-0.6, 0, 0.6]) { M.put(opts.chair || 'chair', x + dx, z - 0.78, 0, cv); M.put(opts.chair || 'chair', x + dx, z + 0.78, PI, cv); }
    if (opts.ends !== false) { M.put(opts.chair || 'chair', x - 1.25, z, HP, cv); M.put(opts.chair || 'chair', x + 1.25, z, -HP, cv); }
  } else {
    for (let i = 0; i < (opts.n || 4); i++) { const a = i * PI * 2 / (opts.n || 4) + 0.4; M.put(opts.chair || 'chair', x + Math.sin(a) * 0.85, z + Math.cos(a) * 0.85, a + PI, cv); }
  }
  return t;
}
function cushionsOnSofa(M, s, n = 3) {
  const offs = n === 2 ? [-0.65, 0.65] : [-0.7, 0, 0.7];
  for (const o of offs) { const [x, z] = M.local(s, o, -0.12); M.put('cushion', x, z, s.ry + (M.r() - 0.5) * 0.3, Math.floor(M.r() * 5), 0.53); }
}
function shelfStuff(M, sh, k, ids, skip = 0.25) { return M.fill(sh, k, ids, { gap: 0.04, skip, mix: true }); }

// =========================================================================
export const MAPS = [
  {
    id: 'house', name: 'Casa Cozy', blurb: 'A lived-in family house. Cushions everywhere. Grandma counts the mugs.', seed: 11, sky: 0xcfe3ea, sun: 0xfff1d6,
    build(M) {
      M.bounds = [0, 0, 16, 12]; M.ground = 0x8aa860; M.spawnH = [4.5, 2.2]; M.spawnS = [12.5, 2.2];
      const WALL = 0xeadfca, WALL2 = 0xd9e2d3, WALL3 = 0xf0d9c8, WALLB = 0xd6e4ea;
      M.room('Living room', 0, 0, 9, 7); M.room('Kitchen', 9, 0, 16, 5.5); M.room('Dining room', 9, 5.5, 16, 12); M.room('Bedroom', 0, 7, 5.5, 12); M.room('Bathroom', 5.5, 7, 9, 12);
      M.floor(0, 0, 9, 7, 'planks', PAL.oak); M.floor(9, 0, 16, 5.5, 'check', 0xe9e2d2, 0x7f9a86); M.floor(9, 5.5, 16, 12, 'planks', 0xa8754a);
      M.floor(0, 7, 5.5, 12, 'carpet', 0xb9a4b8); M.floor(5.5, 7, 9, 12, 'tiles', 0xe6ecee, 0xbfc9cc);
      // walls
      M.wall(0, 0, 16, 0, WALL, [{ at: 2.5, w: 1.4, kind: 'window' }, { at: 6.5, w: 1.4, kind: 'window' }, { at: 12.3, w: 1.1, kind: 'window', lo: 1.1 }]);
      M.wall(0, 12, 16, 12, WALL, [{ at: 1.2, w: 1.2, kind: 'window', lo: 1.0 }, { at: 7.2, w: 0.8, kind: 'window', lo: 1.3 }, { at: 12.5, w: 1.8, kind: 'window', lo: 1.0 }]);
      M.wall(0, 0, 0, 12, WALL, [{ at: 3.5, w: 1.4, kind: 'window' }, { at: 9.5, w: 1.2, kind: 'window' }]);
      M.wall(16, 0, 16, 12, WALL, [{ at: 3.0, w: 1.2, kind: 'window', lo: 1.1 }, { at: 9.0, w: 1.6, kind: 'window' }]);
      M.wall(9, 0, 9, 12, WALL2, [{ at: 3.0, w: 1.4, kind: 'door' }, { at: 6.3, w: 1.2, kind: 'door' }]);
      M.wall(9, 5.5, 16, 5.5, WALL2, [{ at: 3.5, w: 3.0, kind: 'door' }]);
      M.wall(0, 7, 9, 7, WALL3, [{ at: 2.5, w: 1.15, kind: 'door' }, { at: 7.2, w: 1.0, kind: 'door' }]);
      M.wall(5.5, 7, 5.5, 12, WALLB);
      // ---- living room
      M.put('rug', 4.5, 3.4, 0, 0);
      const st = M.put('tvstand', 4.5, W_IN + 0.24, 0); M.on(st, 0, 'tv', 0.5, 0.45); M.on(st, 0, 'plant', 0.08, 0.5, 0, 1); M.on(st, 0, 'bookstack', 0.9, 0.5, 0.2, 1); M.on(st, 0, 'console', 0.25, 0.6);
      const sofa = M.put('sofa', 4.5, 5.15, PI, 0); cushionsOnSofa(M, sofa, 3);
      const ct = M.put('coffeetable', 4.5, 3.3, 0); M.on(ct, 0, 'mug', 0.2, 0.3, 0.5, 0); M.on(ct, 0, 'mug', 0.32, 0.7, 2, 2); M.on(ct, 0, 'bookstack', 0.75, 0.5, 0.3, 0); M.on(ct, 0, 'bowl', 0.5, 0.5);
      M.put('armchair', 1.55, 3.2, HP, 0); M.put('armchair', 7.45, 3.2, -HP, 1);
      M.put('cushion', 1.6, 3.25, HP + 0.2, 1, 0.53); M.put('cushion', 7.4, 3.2, -HP - 0.1, 3, 0.53);
      for (const x of [3.0, 6.0]) { const s = M.put('sidetable', x, 5.35, 0); M.on(s, 0, 'tablelamp', 0.5, 0.5, 0, x < 4 ? 0 : 1); }
      const bs1 = M.put('bookshelf', W_IN + 0.17, 1.25, HP, 0), bs2 = M.put('bookshelf', W_IN + 0.17, 5.7, HP, 0);
      M.put('plant', bs1.x, 1.0, 0, 0, 1.8); M.put('plant', bs2.x, 5.9, 0, 2, 1.8); M.put('bookstack', bs2.x, 5.4, 0.3, 2, 1.8);
      M.put('floorlamp', 0.45, 6.55, 0, 0); M.put('floorlamp', 8.5, 4.7, 0, 0); M.put('floorlamp', 8.5, 0.5, 0, 1);
      M.put('bigplant', 0.45, 0.45, 0, 0); M.put('bigplant', 4.9, 6.55, 1.2, 1);
      M.put('clock', 8.72, 1.65, -HP); M.put('magrack', 1.2, 4.5, 0.4);
      M.put('cushion', 3.1, 2.1, 0.3, 2, 0.06); M.put('cushion', 6.1, 2.3, -0.6, 4, 0.06); M.put('cushion', 5.6, 1.8, 1.0, 0, 0.0);
      M.put('book', 6.6, 2.6, 0.5, 1); M.put('mug', 3.6, 4.4, 1.0, 1); M.put('guitar', 8.6, 6.55, -0.5); M.put('laundry', 0.5, 2.6, 0);
      // ---- kitchen
      const kc = runX(M, ['counter', 'counter', 'counter', 'sinkcounter', 'counter', 'stove'], 9 + W_IN + 0.46, W_IN + 0.32, 0, 0.92, 0);
      M.put('fridge', 15.1, W_IN + 0.36, 0, 0); M.put('trash', 15.65, 1.2, 0, 1);
      for (const i of [0, 1, 2]) M.put('upper', kc[i].x, W_IN + 0.18, 0, 0, 1.55);
      M.put('upper', kc[4].x, W_IN + 0.18, 0, 0, 1.55);
      counterTop(M, kc[0], [['jar', 0], ['jar', 1], ['jar', 2]]); counterTop(M, kc[1], ['toaster', null, ['mug', 2]]); counterTop(M, kc[2], [['kettle'], ['mug', 0], ['mug', 1]]);
      counterTop(M, kc[4], [['plate'], ['bowl'], ['bottle', 0]]);
      M.put('pot', kc[5].x - 0.18, kc[5].z + 0.15, 0, 0, 0.912); M.put('kettle', kc[5].x + 0.18, kc[5].z - 0.1, 0.5, 0, 0.912);
      const kr = runZ(M, ['counter', 'counter', 'counter', 'counter'], 16 - W_IN - 0.32, 1.55, -HP, 0.92, 0);
      counterTop(M, kr[0], ['microwave']); counterTop(M, kr[1], [['bottle', 1], ['bottle', 0], ['bottle', 2]]); counterTop(M, kr[2], [['plant', 2], ['mug', 3]]); counterTop(M, kr[3], [['jar', 0], ['jar', 0], ['cereal', 1]]);
      const isl = runX(M, ['counter', 'counter', 'counter'], 11.2, 3.0, PI, 0.92, 2);
      counterTop(M, isl[0], [['bowl'], ['mug', 1]]); counterTop(M, isl[1], [['plate'], ['bread']]); counterTop(M, isl[2], [['cereal', 0], ['mug', 2], ['mug', 0]]);
      for (const i of [0, 1, 2]) M.put('stool', isl[i].x, 3.95, 0);
      // ---- dining
      const dt = diningSet(M, 12.5, 8.8, { chairV: 1 });
      for (const [u, w, id, v] of [[0.15, 0.25, 'plate', 0], [0.85, 0.25, 'plate', 0], [0.15, 0.75, 'plate', 0], [0.85, 0.75, 'plate', 0], [0.5, 0.5, 'bowl', 0], [0.35, 0.5, 'bottle', 1], [0.65, 0.5, 'bottle', 0], [0.3, 0.2, 'mug', 2], [0.7, 0.8, 'mug', 3]]) M.on(dt, 0, id, u, w, M.r() * 3, v);
      const sb = M.put('tvstand', 12.5, 12 - W_IN - 0.24, PI); M.on(sb, 0, 'bottle', 0.1, 0.5, 0, 0); M.on(sb, 0, 'bottle', 0.18, 0.5, 0, 1); M.on(sb, 0, 'plant', 0.5, 0.5, 0, 0); M.on(sb, 0, 'bowl', 0.8, 0.5); M.on(sb, 0, 'tablelamp', 0.95, 0.5, 0, 2);
      M.put('bigplant', 9.5, 11.5, 0.3, 2); M.put('bigplant', 15.5, 11.5, 1.0, 0);
      M.put('bookshelf', 16 - W_IN - 0.17, 6.55, -HP, 1); M.put('armchair', 10.1, 6.6, PI * 0.8, 2); M.put('floorlamp', 9.5, 7.3, 0, 2); M.put('trash', 15.6, 10.3, 0, 0);
      M.put('plant', 15.6, 7.8, 0, 0); M.put('cushion', 10.1, 6.6, PI * 0.8, 0, 0.53);
      // ---- bedroom
      const bed = M.put('bed', 2.7, 12 - W_IN - 1.04, PI, 0);
      M.put('cushion', 2.45, 11.1, PI + 0.2, 4, 0.64); M.put('cushion', 2.95, 11.0, PI - 0.2, 1, 0.64);
      for (const x of [1.75, 3.65]) { const s = M.put('sidetable', x, 11.55, 0); M.on(s, 0, 'tablelamp', 0.5, 0.5, 0, 2); }
      M.put('rug', 2.6, 9.0, 0, 3);
      M.put('laundry', 4.95, 7.5, 0); M.put('clothes', 1.0, 8.2, 0.5); M.put('backpack', 4.8, 9.2, -HP, 0); M.put('sneakers', 3.9, 7.6, 0.4);
      M.put('bookstack', 0.45, 9.0, 0.4, 0); M.put('armchair', 4.75, 10.5, -HP + 0.3, 3); M.put('plant', 0.45, 7.5, 0, 1); M.put('floorlamp', 5.0, 11.6, 0, 2);
      M.put('cushion', 4.7, 10.5, -HP + 0.3, 2, 0.53); M.put('book', 3.3, 8.6, 1.2, 3); M.put('mug', 3.65, 11.45, 0.4, 0, 0.56);
      void bed;
      // ---- bathroom
      M.put('bathtub', 7.25, 12 - W_IN - 0.38, 0); M.put('toilet', 9 - W_IN - 0.27, 9.0, -HP); M.put('bathsink', 5.5 + W_IN + 0.25, 9.2, HP);
      const tt = M.put('sidetable', 5.9, 10.4, 0); M.on(tt, 0, 'towel', 0.5, 0.5, 0, 0);
      M.put('towel', 8.55, 7.45, 0, 1); M.put('towel', 8.55, 7.45, 0.1, 2, 0.21); M.put('laundry', 8.55, 10.4, 0); M.put('trash', 5.85, 7.45, 0, 0); M.put('plant', 6.2, 11.0, 0, 2);
      // ---- garden outside (decor)
      for (const [x, z] of [[-3, 2], [-3.5, 8], [19, 3], [19.5, 10], [5, -3.5], [12, 15], [2, 15.5]]) M.put('tree', x, z, M.r() * 6);
      for (let x = -1; x < 17; x += 1.6) { M.put('bush', x, -0.8, M.r() * 6); M.put('bush', x + 0.5, 12.8, M.r() * 6); }
      for (let x = -4; x < 20; x += 2) { M.put('fence', x + 1, -5, 0); M.put('fence', x + 1, 17, 0); }
    },
  },
  {
    id: 'office', name: 'Floor Nine', blurb: 'Open-plan office. 24 identical desks. Nobody will notice one more monitor.', seed: 22, sky: 0xd6e2ea, sun: 0xffffff,
    build(M) {
      M.bounds = [0, 0, 22, 16]; M.ground = 0x9aa4a8; M.spawnH = [6, 4.5]; M.spawnS = [18, 11];
      const WALL = 0xe8e6e0, WALL2 = 0xcfdbe0, WALL3 = 0xe6d7c2;
      M.room('Open office', 0, 0, 14, 10); M.room('Meeting room', 14, 0, 22, 6); M.room('Break room', 14, 6, 22, 16); M.room('Reception', 0, 10, 7, 16); M.room('Copy room', 7, 10, 14, 16);
      M.floor(0, 0, 14, 10, 'carpet', 0x7f8c95); M.floor(14, 0, 22, 6, 'planks', 0xb08a62); M.floor(14, 6, 22, 16, 'tiles', 0xe8e1d4); M.floor(0, 10, 7, 16, 'planks', 0x9a6c46); M.floor(7, 10, 14, 16, 'concrete', 0xb8b6b0);
      M.wall(0, 0, 22, 0, WALL, [1.5, 4, 6.5, 9, 11.5, 16, 20].map(at => ({ at, w: 1.6, kind: 'window', lo: 0.8 })));
      M.wall(0, 16, 22, 16, WALL, [{ at: 2.0, w: 1.4, kind: 'window' }, { at: 18, w: 1.6, kind: 'window' }]);
      M.wall(0, 0, 0, 16, WALL, [{ at: 5, w: 1.6, kind: 'window', lo: 0.8 }, { at: 13, w: 1.4, kind: 'window' }]);
      M.wall(22, 0, 22, 16, WALL, [{ at: 4.5, w: 1.4, kind: 'window' }, { at: 9, w: 1.4, kind: 'window' }]);
      M.wall(14, 0, 14, 16, WALL2, [{ at: 3, w: 1.4, kind: 'door' }, { at: 8, w: 1.4, kind: 'door' }, { at: 12.5, w: 1.2, kind: 'door' }]);
      M.wall(14, 6, 22, 6, WALL2, [{ at: 6, w: 1.2, kind: 'door' }, { at: 2.5, w: 2.2, kind: 'window', lo: 1.0 }]);
      M.wall(0, 10, 14, 10, WALL3, [{ at: 3.5, w: 2.4, kind: 'door' }, { at: 10.5, w: 1.4, kind: 'door' }]);
      M.wall(7, 10, 7, 16, WALL3, [{ at: 3, w: 1.2, kind: 'door' }]);
      // ---- cubicles
      const cols = [1.6, 3.0, 5.4, 6.8, 9.2, 10.6];
      for (const zc of [2.5, 6.4]) {
        for (const xc of cols) for (const side of [1, -1]) {
          const dz = zc + side * 0.4, ry = side > 0 ? 0 : PI;
          const d = M.put('desk', xc, dz, ry, Math.floor(M.r() * 2));
          M.on(d, 0, 'monitor', 0.45, 0.25); M.on(d, 0, 'keyboard', 0.45, 0.85);
          const extra = [['mug', Math.floor(M.r() * 4)], ['plant', Math.floor(M.r() * 3)], ['lamp_desk', Math.floor(M.r() * 3)], ['book', Math.floor(M.r() * 6)], ['mug', 1], ['laptop'], ['bookstack', 1], ['globe']];
          const a = extra[Math.floor(M.r() * extra.length)], b = extra[Math.floor(M.r() * extra.length)];
          M.on(d, 0, a[0], 0.08, 0.5, M.r() * 2, a[1] || 0); if (chance(M, 0.6)) M.on(d, 0, b[0], 0.88, 0.35, M.r() * 2, b[1] || 0);
          const [cx, cz] = M.local(d, -0.1, 0.75); M.put('officechair', cx, cz, ry + PI + (M.r() - 0.5) * 0.6, Math.floor(M.r() * 2));
          if (chance(M, 0.35)) { const [tx, tz] = M.local(d, -0.55, -0.05); M.put('tower', tx, tz, ry); }
          if (chance(M, 0.25)) { const [tx, tz] = M.local(d, 0.45, 0.62); M.put('trash', tx, tz, 0, 2); }
        }
        for (const xc of [2.3, 6.1, 9.9]) { M.put('partition', xc - 0.72, zc, 0, 0); M.put('partition', xc + 0.72, zc, 0, 0); }
      }
      for (let i = 0; i < 6; i++) { const f = M.put('filecab', 5.3 + i * 0.5, 10 - W_IN - 0.31, PI, 0); if (i % 2 === 0) M.put(i === 2 ? 'plant' : 'paperbox', f.x, f.z, PI, i, 1.3); }
      M.put('bigplant', 0.5, 0.5, 0, 0); M.put('bigplant', 13.5, 0.5, 1, 2); M.put('bigplant', 0.5, 9.4, 2, 0); M.put('bigplant', 13.5, 9.4, 0.5, 0);
      M.put('watercooler', 13.6, 5.0, -HP); M.put('whiteboard', 13.5, 2.6, -HP); M.put('printer', 12.6, 9.4, PI); M.put('coatrack', 1.3, 9.4); M.put('trash', 13.6, 6.0, 0, 2);
      M.put('box_m', 12.3, 6.8, 0.3); M.put('box_m', 12.3, 6.8, -0.1, 0, 0.4); M.put('paperbox', 12.9, 7.5, 0.1); M.put('paperbox', 12.95, 7.5, 0.0, 0, 0.26);
      // ---- meeting room
      const t1 = M.put('dtable', 17.1, 3, 0), t2 = M.put('dtable', 18.9, 3, 0);
      for (let i = 0; i < 5; i++) { const x = 16.6 + i * 0.7; M.put('confchair', x, 2.05, 0); M.put('confchair', x, 3.95, PI); }
      M.put('confchair', 15.65, 3, HP); M.put('confchair', 20.35, 3, -HP);
      for (const t of [t1, t2]) { M.on(t, 0, 'laptop', 0.25, 0.2, 0); M.on(t, 0, 'mug', 0.6, 0.25, 1, 2); M.on(t, 0, 'laptop', 0.7, 0.8, PI); M.on(t, 0, 'mug', 0.3, 0.75, 0, 0); }
      M.on(t1, 0, 'plant', 0.95, 0.5, 0, 1); M.on(t2, 0, 'soda', 0.1, 0.5, 0, 2); M.on(t2, 0, 'soda', 0.16, 0.45, 0, 2);
      const st = M.put('tvstand', 18, 6 - W_IN - 0.24, PI); M.on(st, 0, 'tv', 0.5, 0.5); M.on(st, 0, 'plant', 0.06, 0.5, 0, 2);
      M.put('whiteboard', 21.5, 3, -HP); M.put('bigplant', 14.5, 0.5, 0, 1); M.put('bigplant', 21.5, 0.5, 0, 1); M.put('bigplant', 21.5, 5.4, 0, 1);
      // ---- break room
      const br = runZ(M, ['counter', 'sinkcounter', 'counter', 'counter'], 22 - W_IN - 0.32, 10.6, -HP, 0.92, 1);
      counterTop(M, br[0], ['microwave']); counterTop(M, br[2], [['kettle'], ['mug', 0], ['mug', 1]]); counterTop(M, br[3], [['toaster'], ['jar', 1], ['mug', 2]]);
      M.put('fridge', 22 - W_IN - 0.36, 14.75, -HP, 2); M.put('vending', 22 - W_IN - 0.42, 7.0, -HP); M.put('vending', 22 - W_IN - 0.42, 8.05, -HP);
      for (const [x, z] of [[16.4, 9.0], [16.4, 12.4]]) { const t = diningSet(M, x, z, { table: 'roundtable', round: true, n: 4, chairV: 2 }); M.on(t, 0, 'mug', 0.3, 0.6, 0, 3); M.on(t, 0, 'soda', 0.7, 0.4, 0, 0); }
      const so = M.put('sofa', 18.3, 16 - W_IN - 0.45, PI, 1); cushionsOnSofa(M, so, 2);
      M.put('coffeetable', 18.3, 14.1, 0); M.put('armchair', 15.2, 14.8, PI * 0.75, 2); M.put('watercooler', 19.6, 6.5, PI); M.put('trash', 21.6, 9.6, 0, 1); M.put('trash', 14.5, 6.6, 0, 1);
      M.put('bigplant', 14.5, 15.4, 0.4, 2); M.put('plant', 20.6, 6.5, 0, 0); M.put('magrack', 16.7, 15.4);
      // ---- reception
      runX(M, ['desk', 'desk'], 2.3, 12.4, PI, 1.4, 2).forEach(d => { M.on(d, 0, 'monitor', 0.5, 0.3); M.on(d, 0, 'plant', 0.1, 0.5, 0, 0); M.on(d, 0, 'mug', 0.85, 0.6, 1, 1); });
      M.put('officechair', 2.3, 11.55, 0); M.put('officechair', 3.7, 11.55, 0);
      const rs = M.put('sofa', 3.5, 16 - W_IN - 0.45, PI, 3); cushionsOnSofa(M, rs, 3);
      const rct = M.put('coffeetable', 3.5, 14.0, 0); M.on(rct, 0, 'book', 0.3, 0.5, 0.2, 2); M.on(rct, 0, 'book', 0.6, 0.4, -0.3, 4); M.on(rct, 0, 'plant', 0.85, 0.5, 0, 2);
      M.put('armchair', 0.75, 13.9, HP, 2); M.put('armchair', 6.25, 13.9, -HP, 2); M.put('bigplant', 0.5, 15.45, 0, 1); M.put('bigplant', 6.5, 15.45, 0, 1);
      M.put('coatrack', 6.4, 10.7); M.put('coatrack', 0.6, 10.7); M.put('magrack', 5.4, 15.4); M.put('clock', 0.35, 11.9, HP);
      // ---- copy room
      runX(M, ['printer', 'printer', 'printer'], 8.3, 16 - W_IN - 0.26, PI, 1.1);
      const sr1 = M.put('shelfrack', 13.6, 13.75, -HP, 2), sr2 = M.put('shelfrack', 13.6, 14.95, -HP, 2);
      for (const s of [sr1, sr2]) for (let k = 0; k < 4; k++) shelfStuff(M, s, k, ['paperbox'], 0.2);
      for (let i = 0; i < 4; i++) { M.put('paperbox', 8.0 + i * 0.5, 11.2, 0.05 * i); M.put('paperbox', 8.0 + i * 0.5, 11.2, -0.05 * i, 0, 0.26); }
      M.put('box_m', 11.6, 11.0, 0.2); M.put('box_m', 12.2, 11.0, -0.1); M.put('box_l', 11.9, 14.9, 0); M.put('filecab', 7.4, 14.0, HP, 1); M.put('filecab', 7.4, 14.5, HP, 1); M.put('trash', 10.5, 13.4, 0, 0); M.put('watercooler', 7.5, 11.2, HP);
    },
  },
  {
    id: 'market', name: 'Bargain Barn', blurb: 'A discount supermarket. Aisle 3 has 400 soup cans. One of them is breathing.', seed: 33, sky: 0xd8e6ea, sun: 0xfff6e2,
    build(M) {
      M.bounds = [0, 0, 24, 18]; M.ground = 0x8e959a; M.spawnH = [12, 4.6]; M.spawnS = [20, 16];
      const WALL = 0xeee5d0, WALL2 = 0xd6c6a8;
      M.room('Checkouts', 0, 0, 24, 4.5); M.room('Aisles west', 0, 4.5, 12, 14); M.room('Aisles east', 12, 4.5, 24, 14); M.room('Stock room', 0, 14, 24, 18);
      M.floor(0, 0, 24, 14, 'tiles', 0xe9e6dc, 0xc9c4b6); M.floor(0, 14, 24, 18, 'concrete', 0xa7a39a);
      M.wall(0, 0, 24, 0, WALL, [{ at: 2.5, w: 3, kind: 'window', lo: 0.5 }, { at: 7, w: 3, kind: 'window', lo: 0.5 }, { at: 12, w: 2.4, kind: 'window', lo: 0.3, hi: 2.3 }, { at: 17, w: 3, kind: 'window', lo: 0.5 }, { at: 21.5, w: 3, kind: 'window', lo: 0.5 }]);
      M.wall(0, 18, 24, 18, WALL2, [{ at: 12, w: 3, kind: 'window', lo: 1.4 }]);
      M.wall(0, 0, 0, 18, WALL); M.wall(24, 0, 24, 18, WALL, [{ at: 2.5, w: 2.0, kind: 'window', lo: 0.6 }]);
      M.wall(0, 14, 24, 14, WALL2, [{ at: 3.5, w: 2.0, kind: 'door' }, { at: 12, w: 1.6, kind: 'door' }, { at: 20.5, w: 2.0, kind: 'door' }]);
      // ---- aisles: rows of double-sided shelves along x
      const aisle = [
        { z: 6.2, w: ['can'], e: ['soda'] },
        { z: 8.8, w: ['cereal'], e: ['bread', 'cereal'] },
        { z: 11.4, w: ['tp'], e: ['milk', 'jar'] },
      ];
      for (const a of aisle) {
        for (const [x0, ids] of [[1.9, a.w], [13.6, a.e]]) {
          for (let u = 0; u < 4; u++) {
            const sh = M.put('gshelf', x0 + 1.0 + u * 2.0, a.z, 0, u % 2);
            for (let k = 0; k < 8; k++) { const id = ids[(u + k) % ids.length]; M.fill(sh, k, [id], { gap: 0.025, skip: 0.18, same: true, v: Math.floor(M.r() * 4) }); }
          }
        }
      }
      // aisle-end produce and specials
      for (const [x, z] of [[10.6, 6.2], [10.6, 8.8], [10.6, 11.4]]) { const p = M.put('pallet', x, z, HP); M.fill(p, 0, ['crate'], { same: true, v: Math.floor(M.r() * 4), gap: 0.05, turn: true }); }
      const wp = M.put('pallet', 12.6, 4.8, 0); for (let i = 0; i < 6; i++) M.put('watermelon', 12.2 + (i % 3) * 0.38, 4.6 + Math.floor(i / 3) * 0.4, M.r() * 3, 0, 0.14);
      void wp;
      for (let i = 0; i < 4; i++) M.put('freezer', 0.6 + W_IN, 6.0 + i * 1.75, HP);
      runZ(M, ['crate', 'crate', 'crate', 'crate'], 23.6, 5.6, -HP, 0.55, 0).forEach((c, i) => { c.v = i % 4; });
      for (let i = 0; i < 5; i++) M.put('crate', 23.6, 8.2 + i * 0.55, -HP, (i + 1) % 4);
      for (let i = 0; i < 4; i++) M.put('crate', 23.6, 8.2 + i * 0.55, -HP, (i + 2) % 4, 0.15);
      M.put('bigplant', 23.4, 13.4, 0, 2);
      // ---- checkouts
      for (const x of [6, 9.5, 13]) { M.put('checkout', x, 2.6, HP); M.put('basket', x + 0.75, 1.0, 0.2); }
      for (let i = 0; i < 6; i++) M.put('cart', 18.2 + i * 0.62, 1.2, 0);
      for (let i = 0; i < 3; i++) { M.put('basket', 16.3, 1.0, 0, 0, i * 0.2); M.put('basket', 16.3, 1.6, 0.1, 0, i * 0.2); }
      M.put('sign', 7.8, 7.5, 0.4); M.put('sign', 17, 10.1, -0.3); M.put('trash', 2.6, 1.0, 0, 1); M.put('trash', 22.8, 3.6, 0, 1);
      M.put('bigplant', 0.6, 0.6, 0, 0); M.put('bigplant', 4.4, 0.6, 0, 0); M.put('cart', 3.0, 3.5, 0.8); M.put('cart', 21.0, 12.8, -1.2); M.put('basket', 8.4, 10.1, 0.6); M.put('basket', 15.2, 7.4, -0.3);
      // ---- stock room
      for (const [x, z] of [[1.5, 16.4], [5.8, 16.2], [8.0, 15.4], [15.5, 16.4], [17.8, 15.3]]) {
        const p = M.put('pallet', x, z, 0);
        for (const [u, w] of [[0.27, 0.3], [0.73, 0.3], [0.27, 0.72], [0.73, 0.72]]) { if (chance(M, 0.85)) { const b = M.on(p, 0, chance(M, 0.5) ? 'box_m' : 'box_s', u, w, (M.r() - 0.5) * 0.2); if (chance(M, 0.5)) M.put('box_s', b.x, b.z, b.ry + 0.1, 0, b.y + 0.4); } }
      }
      for (const x of [10.5, 13.6]) { const s = M.put('shelfrack', x, 17.6, PI, 1); for (let k = 0; k < 4; k++) shelfStuff(M, s, k, ['box_s', 'paint', 'bucket', 'tp'], 0.3); }
      { const s3 = M.put('shelfrack', 23.6, 16.0, -HP, 1); for (let k = 0; k < 4; k++) shelfStuff(M, s3, k, ['cereal', 'tp', 'box_s'], 0.3); }
      for (let i = 0; i < 3; i++) M.put('cart', 21.0 + i * 0.6, 17.3, PI);
      M.put('trashbin', 0.5, 14.6, HP, 0); M.put('trashbin', 23.5, 14.6, -HP, 1); M.put('bucket', 9.2, 16.8, 0, 0); M.put('bucket', 9.5, 17.2, 0, 1); M.put('sign', 12.0, 15.3, 0.6);
      M.put('box_l', 3.6, 17.4, 0.1); M.put('box_l', 19.6, 17.4, -0.1); M.put('box_m', 19.4, 16.5, 0.4); M.put('tp', 7.3, 17.5, 0.2); M.put('tp', 7.6, 17.5, 0.1, 0, 0.28);
    },
  },
  {
    id: 'dorm', name: 'Dorm 4B', blurb: 'Four dorm rooms and a lounge. Smells like pizza and poor decisions.', seed: 44, sky: 0xd2dde6, sun: 0xfff0d8,
    build(M) {
      M.bounds = [0, 0, 20, 14]; M.ground = 0x86a05e; M.spawnH = [16.5, 7]; M.spawnS = [6.5, 7];
      const WALL = 0xe4dccc, HALL = 0xc9d3c3, colorsR = [0xd7e3ea, 0xeadad0, 0xe3e6d0, 0xdfd6e6];
      M.room('Hallway', 0, 6, 13, 8); M.room('Room 401', 0, 8, 6.5, 14); M.room('Room 402', 6.5, 8, 13, 14); M.room('Room 403', 0, 0, 6.5, 6); M.room('Room 404', 6.5, 0, 13, 6); M.room('Lounge', 13, 0, 20, 14);
      M.floor(0, 6, 13, 8, 'carpet', 0x8b6f66); M.floor(0, 8, 13, 14, 'planks', 0xb48a5c); M.floor(0, 0, 13, 6, 'planks', 0xa9805a); M.floor(13, 0, 20, 14, 'check', 0xe6dfcf, 0xb5543f);
      M.wall(0, 0, 20, 0, WALL, [{ at: 3.25, w: 1.6, kind: 'window' }, { at: 9.75, w: 1.6, kind: 'window' }, { at: 16.5, w: 2.4, kind: 'window', lo: 0.8 }]);
      M.wall(0, 14, 20, 14, WALL, [{ at: 3.25, w: 1.6, kind: 'window' }, { at: 9.75, w: 1.6, kind: 'window' }, { at: 16.5, w: 2.4, kind: 'window', lo: 0.8 }]);
      M.wall(0, 0, 0, 14, WALL, [{ at: 7, w: 1.2, kind: 'window', lo: 1.0 }]); M.wall(20, 0, 20, 14, WALL, [{ at: 4, w: 1.6, kind: 'window' }, { at: 10, w: 1.6, kind: 'window' }]);
      M.wall(0, 6, 13, 6, HALL, [{ at: 3.25, w: 1.2, kind: 'door' }, { at: 9.75, w: 1.2, kind: 'door' }]);
      M.wall(0, 8, 13, 8, HALL, [{ at: 3.25, w: 1.2, kind: 'door' }, { at: 9.75, w: 1.2, kind: 'door' }]);
      M.wall(6.5, 0, 6.5, 6, colorsR[2]); M.wall(6.5, 8, 6.5, 14, colorsR[0]);
      M.wall(13, 0, 13, 6, HALL); M.wall(13, 8, 13, 14, HALL);
      // ---- dorm rooms (north rooms face +z walls, south rooms mirrored)
      const rooms = [[0, 8, 6.5, 14, 1], [6.5, 8, 13, 14, 1], [0, 0, 6.5, 6, -1], [6.5, 0, 13, 6, -1]];
      rooms.forEach(([x0, z0, x1, z1, dir], ri) => {
        const back = dir > 0 ? z1 - W_IN : z0 + W_IN, front = dir > 0 ? z0 : z1; // back wall away from hall
        const bry = dir > 0 ? PI : 0; // bed headboard toward back wall
        const zb = back - dir * 1.04;
        M.put('bed', x0 + 0.65, zb, bry, ri); M.put('bed', x1 - 0.65, zb, bry, ri + 1);
        M.put('cushion', x0 + 0.65, back - dir * 0.3, bry, ri % 5, 0.64); M.put('cushion', x1 - 0.65, back - dir * 0.3, bry, (ri + 2) % 5, 0.64);
        // desks against side walls near the hall
        const zd = front + dir * 1.1;
        const d1 = M.put('desk', x0 + W_IN + 0.36, zd, HP, 0), d2 = M.put('desk', x1 - W_IN - 0.36, zd, -HP, 0);
        for (const d of [d1, d2]) {
          M.on(d, 0, 'laptop', 0.5, 0.55, 0); M.on(d, 0, 'lamp_desk', 0.1, 0.3, 0, ri % 3);
          M.on(d, 0, M.pick(['mug', 'soda', 'bookstack', 'plant', 'speaker']), 0.88, 0.45, M.r() * 3, Math.floor(M.r() * 3));
          const [cx, cz] = M.local(d, 0, 0.75); M.put(ri % 2 ? 'deskchair' : 'officechair', cx, cz, d.ry + PI + (M.r() - 0.5) * 0.5, ri % 3);
        }
        const mf = M.put('minifridge', (x0 + x1) / 2, back - dir * 0.35, bry, ri % 3); M.on(mf, 0, M.pick(['pizzabox', 'speaker', 'plant']), 0.5, 0.5, M.r(), 1);
        M.put('rug', (x0 + x1) / 2, (z0 + z1) / 2, 0, ri);
        // floor clutter
        const cl = ['clothes', 'pizzabox', 'pizzastack', 'backpack', 'sneakers', 'beanbag', 'cone', 'guitar', 'dumbbell', 'bookstack', 'laundry', 'speaker', 'easel', 'soda'];
        M.scatter(cl, x0 + 1.5, Math.min(z0, z1) + 1.3, x1 - 1.5, Math.max(z0, z1) - 1.3, 6);
        M.put('trash', x1 - 1.4, front + dir * 0.35, 0, ri % 3); M.put('cone', x0 + 1.45, back - dir * 0.3, M.r() * 6);
      });
      // hallway: a few things
      M.put('trashbin', 12.5, 6.45, 0, 1); M.put('bigplant', 0.45, 7.0, 0, 1); M.put('cone', 6.5, 7.0, 0.3); M.put('backpack', 8.2, 6.4, 0.2, 2); M.put('sneakers', 4.6, 7.6, 1.2);
      // ---- lounge
      const so1 = M.put('sofa', 16.5, 13.95 - 0.5, PI, 2), so2 = M.put('sofa', 13.6, 11.0, HP, 0); cushionsOnSofa(M, so1); cushionsOnSofa(M, so2, 2);
      const tvs = M.put('tvstand', 16.5, 9.3, 0); M.on(tvs, 0, 'tv', 0.5, 0.5); M.on(tvs, 0, 'console', 0.15, 0.6, 0.2); M.on(tvs, 0, 'console', 0.85, 0.6, -0.2); M.on(tvs, 0, 'speaker', 0.05, 0.5);
      const ct = M.put('coffeetable', 16.5, 11.6, 0); M.on(ct, 0, 'pizzabox', 0.3, 0.5, 0.3); M.on(ct, 0, 'soda', 0.7, 0.3, 0, 0); M.on(ct, 0, 'soda', 0.8, 0.7, 0, 1);
      for (const [x, z, v] of [[19.2, 12.8, 0], [19.3, 11.2, 1], [15.0, 9.5, 2]]) M.put('beanbag', x, z, M.r() * 6, v);
      const pp = M.put('pingpong', 16.5, 4.6, 0); M.on(pp, 0, 'soda', 0.1, 0.2, 0, 2); M.on(pp, 0, 'pizzabox', 0.9, 0.8, 0.4);
      M.put('vending', 19.45, 1.0, -HP); M.put('vending', 19.45, 2.05, -HP); M.put('trash', 19.6, 3.0, 0, 1); M.put('trash', 13.5, 0.5, 0, 0);
      const bs = M.put('bookshelf', 20 - W_IN - 0.17, 7.0, -HP, 2); void bs;
      M.put('pizzastack', 14.0, 2.0, 0.4); M.put('pizzastack', 14.5, 2.3, -0.2); M.put('cone', 18.6, 7.0, 0); M.put('cone', 13.6, 5.3, 0); M.put('cone', 14.2, 13.4, 0);
      for (const [x, z, i] of [[14.3, 0.8, 0], [15.3, 0.8, 1], [19.2, 8.7, 2], [18.2, 13.3, 3]]) M.put('beanbag', x, z, i, i);
      M.put('armchair', 19.3, 5.6, -HP, 0); M.put('bigplant', 19.5, 13.5, 0, 0); M.put('guitar', 13.4, 8.6, 0.6); M.put('dumbbell', 18.2, 2.6, 0.7); M.put('dumbbell', 18.4, 2.9, 0.4);
    },
  },
  {
    id: 'garage', name: 'Grease Pit', blurb: 'A two-car garage, a workshop and a yard full of gnomes. The gnomes are watching.', seed: 55, sky: 0xd5e5ec, sun: 0xfff1d0, outdoor: true,
    build(M) {
      M.bounds = [0, 0, 20, 16]; M.ground = 0x7fa055; M.spawnH = [10, 12.5]; M.spawnS = [16, 4.5];
      const WALL = 0xd8d2c4, WALL2 = 0xb9c4c8;
      M.room('Garage', 0, 0, 12, 9); M.room('Workshop', 12, 0, 20, 9); M.room('Driveway', 0, 9, 8, 16); M.room('Yard', 8, 9, 20, 16);
      M.floor(0, 0, 12, 9, 'concrete', 0xa8a69e); M.floor(12, 0, 20, 9, 'planks', 0x9c7a55); M.floor(1.5, 9, 7.5, 16, 'concrete', 0xb9b6ad);
      M.wall(0, 0, 20, 0, WALL, [{ at: 6, w: 1.6, kind: 'window', lo: 1.4 }, { at: 16, w: 1.6, kind: 'window', lo: 1.1 }]);
      M.wall(0, 0, 0, 9, WALL, [{ at: 4.5, w: 1.4, kind: 'window', lo: 1.2 }]); M.wall(20, 0, 20, 9, WALL, [{ at: 4.5, w: 1.4, kind: 'window', lo: 1.0 }]);
      M.wall(0, 9, 20, 9, WALL, [{ at: 4.5, w: 4.6, kind: 'door' }, { at: 10, w: 1.2, kind: 'door' }, { at: 16, w: 1.2, kind: 'door' }]);
      M.wall(12, 0, 12, 9, WALL2, [{ at: 6.5, w: 1.2, kind: 'door' }]);
      // ---- garage
      M.put('car', 4.5, 4.6, 0);
      const wb = M.put('workbench', 9.5, W_IN + 0.38, 0);
      for (const [u, id, v] of [[0.08, 'toolbox', 0], [0.3, 'paint', 1], [0.36, 'paint', 1], [0.55, 'bucket', 1], [0.75, 'gascan', 0], [0.93, 'paint', 3]]) M.on(wb, 0, id, u, 0.55, (M.r() - 0.5) * 0.4, v);
      M.put('toolchest', 11.5, 1.8, -HP); M.put('toolchest', 11.5, 2.65, -HP);
      M.on(M.props[M.props.length - 1], 0, 'toolbox', 0.5, 0.5, 0.2);
      for (let i = 0; i < 3; i++) { const s = M.put('shelfrack', W_IN + 0.26, 0.8 + i * 1.25, HP, i); for (let k = 0; k < 4; k++) shelfStuff(M, s, k, ['paint', 'box_s', 'bucket', 'gascan', 'paint'], 0.25); }
      M.put('tirestack', 8.2, 7.9, 0); M.put('tirestack', 8.8, 8.3, 0.4); M.put('tire', 7.7, 8.5, 0); M.put('tire', 7.65, 8.45, 0.2, 0, 0.2);
      for (const [x, z, v] of [[11.4, 4.6, 0], [10.9, 8.45, 1], [11.5, 8.45, 0]]) M.put('drum', x, z, 0, v);
      M.put('mower', 1.3, 6.4, 0.4); M.put('bike', 1.0, 8.3, 0.1); M.put('gascan', 2.3, 6.0, 0.3); M.put('gascan', 9.0, 3.4, 1.4);
      M.put('box_l', 9.2, 6.5, 0.1); M.put('box_m', 9.2, 6.5, -0.1, 0, 0.65); M.put('box_m', 8.6, 5.5, 0.3); M.put('box_s', 8.6, 5.5, 0.6, 0, 0.4);
      M.put('cone', 3.2, 8.4, 0); M.put('cone', 5.9, 8.4, 0); M.put('bucket', 6.8, 1.2, 0, 0); M.put('trash', 7.6, 0.5, 0, 0); M.put('paint', 7.2, 6.0, 0, 2); M.put('paint', 7.4, 6.2, 0, 0);
      // ---- workshop
      const wb2 = M.put('workbench', 16, W_IN + 0.38, 0);
      for (const [u, id, v] of [[0.1, 'lamp_desk', 2], [0.35, 'toolbox', 0], [0.6, 'paint', 2], [0.68, 'paint', 2], [0.88, 'bucket', 2]]) M.on(wb2, 0, id, u, 0.55, (M.r() - 0.5) * 0.4, v);
      for (let i = 0; i < 2; i++) { const s = M.put('shelfrack', 20 - W_IN - 0.26, 3.0 + i * 1.3, -HP, 0); for (let k = 0; k < 4; k++) shelfStuff(M, s, k, ['box_s', 'paint', 'box_s', 'tp'], 0.25); }
      for (let i = 0; i < 3; i++) { const s = M.put('shelfrack', 14.0 + i * 1.3, 8.55, PI, 2); for (let k = 0; k < 4; k++) shelfStuff(M, s, k, ['bucket', 'paint', 'box_s', 'gascan'], 0.3); }
      for (const [x, z] of [[13.0, 2.0], [13.0, 3.2], [13.6, 4.5]]) { M.put('box_m', x, z, M.r() * 0.4); if (chance(M, 0.6)) M.put('box_s', x, z, M.r(), 0, 0.4); }
      M.put('drum', 18.4, 6.8, 0, 2); M.put('drum', 19.2, 7.2, 0, 2); M.put('tire', 15.6, 5.2, 0); M.put('tirestack', 16.6, 5.6, 0.2);
      M.put('stool', 16.2, 1.3, 0); M.put('trash', 12.6, 0.6, 0, 0); M.put('easel', 15.0, 3.0, 0.4); M.put('bike', 17.8, 2.4, -0.4);
      // ---- driveway + yard (outdoors)
      for (let i = 0; i < 3; i++) M.put('trashbin', 0.55, 10.3 + i * 0.8, HP, i);
      const gn = [[9.4, 11.0], [10.4, 10.1], [12.8, 11.8], [14.9, 10.4], [17.6, 12.3], [18.9, 10.0], [11.1, 14.7], [15.6, 15.1], [19.0, 15.2]];
      gn.forEach(([x, z], i) => M.put('gnome', x, z, M.r() * 6, i));
      M.put('planter', 10.6, 15.4, 0); M.put('planter', 13.6, 15.4, 0); M.put('planter', 19.4, 13.2, HP);
      for (const [x, z] of [[8.6, 15.2], [16.8, 15.3], [19.3, 9.9], [8.7, 12.6]]) M.put('bush', x, z, M.r() * 6);
      M.put('tree', 15.0, 12.8, 0.4); M.put('tree', 10.4, 12.6, 2.1);
      M.put('cone', 2.0, 15.2, 0); M.put('cone', 7.0, 15.2, 0); M.put('cone', 4.5, 15.4, 0); M.put('tire', 1.0, 15.3, 0); M.put('bucket', 7.6, 10.2, 0, 2); M.put('mower', 12.0, 13.6, 2.4);
      const pt = M.put('dtable', 16.6, 13.6, 0); M.on(pt, 0, 'soda', 0.2, 0.4, 0, 0); M.on(pt, 0, 'soda', 0.28, 0.6, 0, 1); M.on(pt, 0, 'bowl', 0.6, 0.5); M.on(pt, 0, 'pizzabox', 0.85, 0.5, 0.2);
      for (const dx of [-0.6, 0.6]) { M.put('chair', 16.6 + dx, 12.85, 0, 2); M.put('chair', 16.6 + dx, 14.35, PI, 2); }
      for (let x = -3; x < 23; x += 2) M.put('fence', x + 1, 16.4, 0);
      for (let z = 9.6; z < 16; z += 2) { M.put('fence', -0.4, z + 1, HP); M.put('fence', 20.4, z + 1, HP); }
      for (const [x, z] of [[-3, 4], [23, 3], [6, -3], [15, -3.5], [-3, 13], [23, 12]]) M.put('tree', x, z, M.r() * 6);
    },
  },
];
export const MAP_BY_ID = Object.fromEntries(MAPS.map(m => [m.id, m]));
