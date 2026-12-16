// BREAKWATER art: palettes, string-grid sprites (auto outline + white flash copies), glow sprites, room renderers.
(function () {
  'use strict';
  const BW = window.BW = window.BW || {};
  // Default palette characters. A sprite's pal overrides or extends these. '.' and ' ' are transparent.
  const PAL = {
    k: '#0a0c14', K: '#1d2233', g: '#4a5568', G: '#8a94a6', w: '#f4f1e8', W: '#ffffff',
    r: '#e8423f', R: '#8f1d2c', o: '#ff8a3d', O: '#b35a1f', y: '#ffd34d', Y: '#fff2a8',
    b: '#3b7bff', B: '#1b3a8a', c: '#4ff0ff', C: '#1f8fa8', n: '#2fbf71', N: '#1a6b45',
    p: '#ff5ad8', P: '#8a2f9e', t: '#c0562f', T: '#6e2f1a', s: '#f2c29b', S: '#a8693f',
    m: '#ff5a7a', M: '#9e2a4a', l: '#b4f0a0', L: '#5d8f4e', v: '#7b5cff', V: '#3a2a80',
    a: '#ffb347', A: '#b8742a', // accent (player color), replaced per player
  };
  const defs = {};
  const cache = {};
  const OUTLINE = '#06070c';

  function hex(c) { c = c.replace('#', ''); if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2]; const n = parseInt(c, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgba(c, a) { const h = hex(c); return 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',' + a + ')'; }
  function shade(c, f) { const h = hex(c); const m = v => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f)))); return '#' + ((1 << 24) | (m(h[0]) << 16) | (m(h[1]) << 8) | m(h[2])).toString(16).slice(1); }
  function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; }

  // def(name, { grid: [...rows] | frames: [[...rows], ...], pal:{}, outline:true }) or { w, h, frames:n, draw(ctx, frame, pal) }
  function def(name, d) { defs[name] = d; for (const k in cache) if (k === name || k.indexOf(name + '|') === 0) delete cache[k]; }

  function buildFrame(rows, pal, outline) {
    const h = rows.length, w = rows[0].length, pad = outline ? 1 : 0;
    const c = mkCanvas(w + pad * 2, h + pad * 2), x = c.getContext('2d');
    const solid = new Uint8Array((w + 2) * (h + 2));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const ch = rows[j][i];
      if (ch === '.' || ch === ' ' || ch === undefined) continue;
      const col = pal[ch]; if (!col) continue;
      x.fillStyle = col; x.fillRect(i + pad, j + pad, 1, 1);
      solid[(j + 1) * (w + 2) + i + 1] = 1;
    }
    if (outline) {
      x.fillStyle = OUTLINE;
      for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) {
        if (solid[(j + 1) * (w + 2) + i + 1]) continue;
        let near = false;
        for (let dj = -1; dj <= 1 && !near; dj++) for (let di = -1; di <= 1; di++) {
          if (Math.abs(di) + Math.abs(dj) !== 1) continue;
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
          if (solid[(jj + 1) * (w + 2) + ii + 1]) { near = true; break; }
        }
        if (near && i + pad >= 0 && j + pad >= 0) x.fillRect(i + pad, j + pad, 1, 1);
      }
    }
    return c;
  }
  function whiteCopy(src, color) {
    const c = mkCanvas(src.width, src.height), x = c.getContext('2d');
    x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color || '#ffffff'; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  // get(name, key?, palPatch?) -> { frames:[canvas], flash:[canvas], w, h } (w/h include outline)
  function get(name, key, patch) {
    const ck = key ? name + '|' + key : name;
    let s = cache[ck]; if (s) return s;
    const d = defs[name];
    if (!d) { s = cache[ck] = missing(); return s; }
    const pal = Object.assign({}, PAL, d.pal || {}, patch || {});
    const frames = [];
    if (d.draw) {
      const n = d.frames || 1;
      for (let f = 0; f < n; f++) { const c = mkCanvas(d.w, d.h); const x = c.getContext('2d'); x.imageSmoothingEnabled = false; d.draw(x, f, pal); frames.push(c); }
    } else {
      const fr = d.frames || [d.grid];
      for (const rows of fr) frames.push(buildFrame(rows, pal, d.outline !== false));
    }
    s = cache[ck] = { frames, flash: frames.map(f => whiteCopy(f)), tint: null, w: frames[0].width, h: frames[0].height };
    return s;
  }
  function missing() { const c = mkCanvas(12, 12), x = c.getContext('2d'); x.fillStyle = '#ff00ff'; x.fillRect(0, 0, 12, 12); x.fillStyle = '#000'; x.fillRect(0, 0, 6, 6); x.fillRect(6, 6, 6, 6); return { frames: [c], flash: [whiteCopy(c)], w: 12, h: 12 }; }
  function has(name) { return !!defs[name]; }

  // Draw sprite centered at (x,y). flip: mirror horizontally. flash: 0 none, 1 white.
  function draw(ctx, name, x, y, frame, flip, flash, key, patch, scale) {
    const s = get(name, key, patch); const fr = (frame | 0) % s.frames.length;
    const img = flash ? s.flash[fr] : s.frames[fr];
    const sc = scale || 1, w = s.w * sc, h = s.h * sc;
    if (flip) { ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1); ctx.drawImage(img, -w / 2, -h / 2, w, h); ctx.restore(); }
    else ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  }

  // Glow sprite: soft radial blob, cached. Drawn with 'lighter'.
  function glow(color, r) {
    const k = 'glow|' + color + '|' + r; let c = cache[k]; if (c) return c;
    const R = Math.ceil(r * 2.6), S = R * 2 * 2; c = mkCanvas(S, S); const x = c.getContext('2d');
    const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, rgba(color, 0.85)); g.addColorStop(0.25, rgba(color, 0.45)); g.addColorStop(0.6, rgba(color, 0.12)); g.addColorStop(1, rgba(color, 0));
    x.fillStyle = g; x.fillRect(0, 0, S, S); cache[k] = c; return c;
  }
  // Bullet core sprite (drawn at 4x resolution for smooth scaling): shapes orb, big, needle, spore, ring
  function bullet(shape, r, color, rim) {
    const k = 'b|' + shape + '|' + r + '|' + color + '|' + (rim || ''); let c = cache[k]; if (c) return c;
    const Z = 4, S = Math.ceil((r * 2 + 4) * Z); c = mkCanvas(S, S); const x = c.getContext('2d'); const m = S / 2;
    if (shape === 'needle') {
      x.translate(m, m);
      x.fillStyle = OUTLINE; x.beginPath(); x.ellipse(0, 0, (r * 2.4 + 1) * Z, (r * 0.9 + 1) * Z, 0, 0, 7); x.fill();
      x.fillStyle = color; x.beginPath(); x.ellipse(0, 0, r * 2.4 * Z, r * 0.9 * Z, 0, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.beginPath(); x.ellipse(0, 0, r * 1.3 * Z, r * 0.4 * Z, 0, 0, 7); x.fill();
    } else if (shape === 'ring') {
      x.strokeStyle = OUTLINE; x.lineWidth = 3 * Z; x.beginPath(); x.arc(m, m, r * Z, 0, 7); x.stroke();
      x.strokeStyle = color; x.lineWidth = 1.6 * Z; x.beginPath(); x.arc(m, m, r * Z, 0, 7); x.stroke();
    } else {
      x.fillStyle = OUTLINE; x.beginPath(); x.arc(m, m, (r + 1) * Z, 0, 7); x.fill();
      x.fillStyle = rim || color; x.beginPath(); x.arc(m, m, r * Z, 0, 7); x.fill();
      x.fillStyle = rim ? '#ffffff' : shade(color, 0.55); x.beginPath(); x.arc(m, m, r * (rim ? 0.62 : 0.55) * Z, 0, 7); x.fill();
      if (shape === 'spore') { x.fillStyle = OUTLINE; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; x.fillRect(m + Math.cos(a) * r * Z - Z, m + Math.sin(a) * r * Z - Z, 2 * Z, 2 * Z); } }
    }
    cache[k] = c; return c;
  }

  // Vignette overlay for a view size
  function vignette(w, h, color, strength) {
    const k = 'vig|' + w + '|' + h + '|' + color + '|' + strength; let c = cache[k]; if (c) return c;
    c = mkCanvas(w, h); const x = c.getContext('2d');
    const g = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, rgba(color, 0)); g.addColorStop(1, rgba(color, strength));
    x.fillStyle = g; x.fillRect(0, 0, w, h); cache[k] = c; return c;
  }

  // ---------- Room rendering ----------
  // tiles: Uint8Array codes (engine T.*). Doors are drawn live by the engine, not baked.
  function hash2(i, j, s) { let h = (i * 374761393 + j * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  const THEMES = {};
  // floor detail painter per theme: (x, ctx, px, py, i, j, pal, seed, rnd)
  THEMES.docks = {
    floor(x, px, py, i, j, pal, r) {
      x.fillStyle = ((i >> 1) + (j >> 1)) & 1 ? pal.floor : pal.floorAlt; x.fillRect(px, py, 16, 16);
      // plate seams every 2 tiles
      x.fillStyle = shade(pal.floor, -0.35);
      if ((i & 1) === 0) x.fillRect(px, py, 1, 16);
      if ((j & 1) === 0) x.fillRect(px, py, 16, 1);
      x.fillStyle = shade(pal.floorAlt, 0.12);
      if ((i & 1) === 0 && (j & 1) === 0) { x.fillRect(px + 2, py + 2, 1, 1); x.fillRect(px + 13 + 16 - 16, py + 2, 1, 1); }
      if ((i & 1) === 1 && (j & 1) === 1) { x.fillRect(px + 13, py + 13, 1, 1); x.fillRect(px + 2, py + 13, 1, 1); }
      if (r < 0.06) { x.fillStyle = rgba(pal.water, 0.55); x.fillRect(px + 3, py + 6, 9, 4); x.fillRect(px + 5, py + 5, 5, 6); x.fillStyle = rgba('#bfefff', 0.25); x.fillRect(px + 5, py + 6, 3, 1); }
      else if (r < 0.12) { x.fillStyle = rgba(pal.accent2 || '#c0562f', 0.35); x.fillRect(px + 4 + (r * 100 | 0) % 6, py + 7, 4, 2); x.fillRect(px + 6, py + 6, 2, 4); }
      else if (r < 0.16) { x.fillStyle = rgba('#000', 0.18); x.fillRect(px + 1, py + 9, 14, 1); x.fillRect(px + 3, py + 11, 9, 1); }
    },
    wallFace(x, px, py, i, j, pal, r) {
      x.fillStyle = pal.wall; x.fillRect(px, py, 16, 16);
      x.fillStyle = shade(pal.wall, -0.25); for (let k = 0; k < 16; k += 4) x.fillRect(px + k, py, 1, 16);
      x.fillStyle = shade(pal.wall, 0.18); x.fillRect(px, py, 16, 1);
      if (r < 0.3) { x.fillStyle = rgba(pal.accent2 || '#c0562f', 0.55); x.fillRect(px + 3 + (r * 37 | 0) % 9, py + 2, 2, 7 + (r * 50 | 0) % 6); }
      x.fillStyle = rgba('#000', 0.35); x.fillRect(px, py + 13, 16, 3);
    },
    wallTop(x, px, py, i, j, pal, r) {
      x.fillStyle = pal.wallTop; x.fillRect(px, py, 16, 16);
      x.fillStyle = shade(pal.wallTop, -0.15); x.fillRect(px, py + 15, 16, 1); x.fillRect(px + 15, py, 1, 16);
      x.fillStyle = shade(pal.wallTop, 0.15); x.fillRect(px, py, 16, 1);
      if (r < 0.25) { x.fillStyle = shade(pal.wallTop, -0.25); x.fillRect(px + 4, py + 4, 2, 2); x.fillRect(px + 10, py + 10, 2, 2); }
    },
  };
  THEMES.vaults = {
    floor(x, px, py, i, j, pal, r) {
      x.fillStyle = (i + j) & 1 ? pal.floor : pal.floorAlt; x.fillRect(px, py, 16, 16);
      x.fillStyle = shade(pal.floor, -0.3); x.fillRect(px, py, 16, 1); x.fillRect(px, py, 1, 16);
      x.fillStyle = shade(pal.floorAlt, 0.1); x.fillRect(px + 7, py + 7, 2, 2);
      if (r < 0.1) { x.fillStyle = rgba(pal.accent2 || '#2f7a4a', 0.6); x.fillRect(px + 3, py + 10, 1, 5); x.fillRect(px + 5, py + 8, 1, 7); x.fillRect(px + 9, py + 11, 1, 4); }
    },
    wallFace(x, px, py, i, j, pal, r) {
      x.fillStyle = pal.wall; x.fillRect(px, py, 16, 16);
      x.fillStyle = shade(pal.wall, -0.3); x.fillRect(px, py + 7, 16, 1);
      x.fillStyle = shade(pal.wall, 0.2); x.fillRect(px, py, 16, 1);
      if (r < 0.4) { x.fillStyle = rgba(pal.accent2 || '#2f7a4a', 0.8); const k = (r * 97 | 0) % 12; x.fillRect(px + k, py, 2, 10 + (r * 31 | 0) % 6); x.fillRect(px + k + 1, py + 8, 1, 6); }
      x.fillStyle = rgba('#000', 0.35); x.fillRect(px, py + 13, 16, 3);
    },
    wallTop(x, px, py, i, j, pal, r) {
      x.fillStyle = pal.wallTop; x.fillRect(px, py, 16, 16);
      x.fillStyle = shade(pal.wallTop, -0.2); x.fillRect(px, py + 15, 16, 1); x.fillRect(px + 15, py, 1, 16);
      if (r < 0.2) { x.fillStyle = pal.accent; x.fillRect(px + 7, py + 7, 2, 2); }
    },
  };
  THEMES.abyss = {
    floor(x, px, py, i, j, pal, r) {
      x.fillStyle = (i * 3 + j) % 4 === 0 ? pal.floorAlt : pal.floor; x.fillRect(px, py, 16, 16);
      x.fillStyle = shade(pal.floor, 0.08); x.fillRect(px + (r * 13 | 0), py + 3, 2, 1);
      if (r < 0.12) { x.fillStyle = rgba(pal.accent, 0.35); x.fillRect(px, py + 8, 16, 1); x.fillRect(px + 6, py + 4, 1, 9); }
      if (r > 0.95) { x.fillStyle = rgba(pal.accent2 || '#4ff0ff', 0.7); x.fillRect(px + 8, py + 8, 1, 1); }
    },
    wallFace(x, px, py, i, j, pal, r) {
      x.fillStyle = pal.wall; x.fillRect(px, py, 16, 16);
      x.fillStyle = shade(pal.wall, 0.15); x.fillRect(px, py, 16, 1);
      x.fillStyle = rgba(pal.accent, 0.45); x.fillRect(px + 2 + (r * 11 | 0), py + 3, 1, 9);
      x.fillStyle = rgba('#000', 0.35); x.fillRect(px, py + 13, 16, 3);
    },
    wallTop(x, px, py, i, j, pal, r) {
      x.fillStyle = pal.wallTop; x.fillRect(px, py, 16, 16);
      x.fillStyle = shade(pal.wallTop, -0.2); x.fillRect(px, py + 15, 16, 1);
      if (r < 0.15) { x.fillStyle = rgba(pal.accent2 || '#4ff0ff', 0.6); x.fillRect(px + 5, py + 5, 1, 1); }
    },
  };

  // T codes must match engine: 0 floor, 1 wall, 2 pillar, 3 pit, 4 water, 5 crate, 6 barrel, 7 door
  function renderRoom(tiles, tw, th, floorDef, seed, lights) {
    const pal = Object.assign({ bg: '#0b1622', floor: '#173040', floorAlt: '#1b3a4c', wall: '#3c5a66', wallTop: '#6f8f92', accent: '#ff8a3d', water: '#1f6f8b' }, floorDef.palette);
    const th_ = THEMES[floorDef.theme] || THEMES.docks;
    const c = mkCanvas(tw * 16, th * 16), x = c.getContext('2d');
    x.fillStyle = pal.bg; x.fillRect(0, 0, c.width, c.height);
    const T = (i, j) => (i < 0 || j < 0 || i >= tw || j >= th) ? 1 : tiles[j * tw + i];
    const isWall = t => t === 1 || t === 2 || t === 7;
    for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
      const t = T(i, j), px = i * 16, py = j * 16, r = hash2(i, j, seed);
      if (t === 0 || t === 5 || t === 6 || t === 4) {
        th_.floor(x, px, py, i, j, pal, r);
        if (t === 4) {
          x.fillStyle = rgba(pal.water, 0.75); x.fillRect(px, py, 16, 16);
          x.fillStyle = rgba('#bfefff', 0.18); x.fillRect(px + 2 + (r * 8 | 0), py + 4, 5, 1); x.fillRect(px + 6, py + 11, 6, 1);
        }
        // ambient occlusion under walls
        if (isWall(T(i, j - 1))) { x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(px, py, 16, 4); x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(px, py + 4, 16, 3); }
        if (isWall(T(i - 1, j))) { x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(px, py, 3, 16); }
        if (isWall(T(i + 1, j))) { x.fillStyle = 'rgba(0,0,0,0.15)'; x.fillRect(px + 13, py, 3, 16); }
      } else if (t === 3) {
        // deep shaft: dark water far below, cliff face at the top edge, lips on the sides
        const topEdge = T(i, j - 1) !== 3, top2 = !topEdge && T(i, j - 2) !== 3;
        x.fillStyle = shade(pal.bg, -0.35); x.fillRect(px, py, 16, 16);
        x.fillStyle = rgba(pal.water, 0.10 + 0.05 * (((i + j) & 1))); x.fillRect(px, py, 16, 16);
        if (topEdge) {
          x.fillStyle = shade(pal.wall, -0.25); x.fillRect(px, py, 16, 6);
          x.fillStyle = shade(pal.wall, -0.45); x.fillRect(px, py + 6, 16, 3);
          x.fillStyle = shade(pal.wall, -0.65); x.fillRect(px, py + 9, 16, 2);
          x.fillStyle = rgba('#000000', 0.25); x.fillRect(px + ((r * 12) | 0), py + 1, 1, 5);
        } else if (top2) { x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(px, py, 16, 6); }
        if (T(i - 1, j) !== 3) { x.fillStyle = shade(pal.wall, -0.5); x.fillRect(px, py, 2, 16); }
        if (T(i + 1, j) !== 3) { x.fillStyle = shade(pal.wall, -0.5); x.fillRect(px + 14, py, 2, 16); }
        if (T(i, j + 1) !== 3) { x.fillStyle = shade(pal.floor, 0.18); x.fillRect(px, py + 15, 16, 1); }
        x.fillStyle = rgba('#9fd8ff', 0.18); if (r < 0.35) x.fillRect(px + 4 + ((r * 20) | 0) % 8, py + 11, 2, 1); if (r > 0.8) x.fillRect(px + 10, py + 13, 1, 1);
      } else if (isWall(t)) {
        const below = T(i, j + 1);
        if (!isWall(below) && j + 1 < th) th_.wallFace(x, px, py, i, j, pal, r);
        else th_.wallTop(x, px, py, i, j, pal, r);
        if (t === 2) { // pillar: rounded cap highlight
          x.fillStyle = rgba('#ffffff', 0.08); x.fillRect(px + 2, py + 1, 12, 2);
        }
      }
    }
    // inner rim: draw top faces 6px above wall faces for depth (walls adjacent above floor)
    for (let j = 1; j < th; j++) for (let i = 0; i < tw; i++) {
      const t = T(i, j);
      if (isWall(t) && !isWall(T(i, j + 1)) && j + 1 < th) {
        x.fillStyle = pal.wallTop; x.fillRect(i * 16, j * 16 - 2, 16, 3);
        x.fillStyle = shade(pal.wallTop, 0.25); x.fillRect(i * 16, j * 16 - 2, 16, 1);
      }
    }
    // baked lights (work lamps) along top wall
    if (lights) {
      x.globalCompositeOperation = 'lighter';
      for (let li = 0; li < lights.length; li++) {
        const L = lights[li];
        const g = x.createRadialGradient(L.x, L.y, 0, L.x, L.y, L.r);
        g.addColorStop(0, rgba(L.color, 0.22)); g.addColorStop(1, rgba(L.color, 0));
        x.fillStyle = g; x.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
      }
      x.globalCompositeOperation = 'source-over';
      for (const L of lights) { x.fillStyle = OUTLINE; x.fillRect(L.x - 3, L.y - 3, 6, 5); x.fillStyle = L.color; x.fillRect(L.x - 2, L.y - 2, 4, 3); x.fillStyle = '#fff'; x.fillRect(L.x - 1, L.y - 2, 2, 1); }
    }
    return c;
  }

  // ---------- core UI sprites (HUD icons, generic pickups) ----------
  def('hud_heart', { grid: ['.rr.rr.', 'rWrrrrr', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'], pal: { r: '#ff4d5e', W: '#ffd6da' } });
  def('hud_heart_half', { grid: ['.rr.KK.', 'rWrKKKK', 'rrrKKKK', 'rrrKKKK', '.rrKKK.', '..rKK..', '...K...'], pal: { r: '#ff4d5e', W: '#ffd6da', K: '#2b2f45' } });
  def('hud_heart_empty', { grid: ['.KK.KK.', 'KKKKKKK', 'KKKKKKK', 'KKKKKKK', '.KKKKK.', '..KKK..', '...K...'], pal: { K: '#2b2f45' } });
  def('hud_shell', { grid: ['.bbbbb.', 'bWbbbbb', 'bbBbBbb', 'bbbbbbb', 'bbBbBbb', '.bbbbb.', '..bbb..'], pal: { b: '#5aa9ff', B: '#2a5fb0', W: '#d8ecff' } });
  def('hud_scrap', { grid: ['..y.y..', '.yyyyy.', 'yyOkOyy', '.yk.ky.', 'yyOkOyy', '.yyyyy.', '..y.y..'], pal: { y: '#ffd34d', O: '#b8860b', k: '#5a3d0a' } });
  def('hud_bomb', { grid: ['....yo.', '...k...', '..kkk..', '.kgggk.', '.kgGgk.', '.kgggk.', '..kkk..'], pal: { g: '#3a4560', G: '#8fa4d8', y: '#ffd34d', o: '#ff8a3d' } });

  // ---------- core props, pickups, special bullet shapes (engine depends on these names) ----------
  def('crate', { w: 16, h: 16, draw(x) {
    x.fillStyle = '#06070c'; x.fillRect(0, 1, 16, 15); x.fillStyle = '#7a4a24'; x.fillRect(1, 2, 14, 13);
    x.fillStyle = '#a8693f'; x.fillRect(2, 3, 12, 11); x.fillStyle = '#7a4a24'; for (let i = 0; i < 12; i++) { x.fillRect(2 + i, 3 + i * 11 / 12, 1.5, 1.2); }
    x.fillStyle = '#d9a06a'; x.fillRect(1, 2, 14, 1); x.fillStyle = '#4a2a12'; x.fillRect(1, 14, 14, 1); x.fillStyle = '#c8c8d0'; x.fillRect(2, 3, 1, 1); x.fillRect(13, 3, 1, 1); x.fillRect(2, 13, 1, 1); x.fillRect(13, 13, 1, 1);
  } });
  def('barrel', { w: 16, h: 16, draw(x) {
    x.fillStyle = '#06070c'; x.fillRect(2, 0, 12, 16); x.fillRect(1, 2, 14, 12); x.fillStyle = '#c0362f'; x.fillRect(3, 1, 10, 14); x.fillRect(2, 3, 12, 10);
    x.fillStyle = '#ff6a4a'; x.fillRect(4, 1, 2, 14); x.fillStyle = '#ffd34d'; x.fillRect(2, 6, 12, 3); x.fillStyle = '#1a1a1a'; for (let i = 0; i < 12; i += 3) x.fillRect(2 + i, 6, 1.5, 3);
    x.fillStyle = '#7a1d1a'; x.fillRect(3, 13, 10, 2); x.fillStyle = '#ffffff'; x.fillRect(5, 2, 1, 2);
  } });
  def('skull', { grid: ['.www.', 'wkwkw', 'wwwww', '.w.w.'], pal: { w: '#ffd0d8' } });
  def('pk_scrap', { grid: ['..y..', '.yOy.', 'yOkOy', '.yOy.', '..y..'], pal: { y: '#ffd34d', O: '#d9a441', k: '#6b4a10' } });
  def('pk_scrap5', { grid: ['..yy...', '.yOOy..', 'yOkkOyy', 'yOkkOOy', '.yOOyOy', '..yy.y.'], pal: { y: '#ffe680', O: '#d9a441', k: '#6b4a10' } });
  def('pk_heart', { grid: ['.rr.rr.', 'rWrrrrr', 'rrrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'], pal: { r: '#ff4d5e', W: '#ffd6da' } });
  def('pk_halfheart', { grid: ['.rr', 'rWr', 'rrr', 'rrr', '.rr', '..r'], pal: { r: '#ff4d5e', W: '#ffd6da' } });
  def('pk_armor', { grid: ['.bbbbb.', 'bWbbbbb', 'bbBbBbb', 'bbbbbbb', 'bbBbBbb', '.bbbbb.', '..bbb..'], pal: { b: '#5aa9ff', B: '#2a5fb0', W: '#d8ecff' } });
  def('pk_ammo', { grid: ['.yy.yy.yy.', '.Yy.Yy.Yy.', 'NNNNNNNNNN', 'NnnnnnnnnN', 'NnWWnnnnnN', 'NnnnnnnnnN', 'NNNNNNNNNN'], pal: { N: '#22543a', n: '#3f8f5a', W: '#d8f0d0', y: '#d9a441', Y: '#ffe08a' } });
  def('pk_bomb', { grid: ['.....yo', '....k..', '...kkk.', '..kgggk', '.kgGggk', '.kgggk.', '..kkk..'], pal: { g: '#3a4560', G: '#8fa4d8', y: '#ffd34d', o: '#ff8a3d' } });
  def('pk_medkit', { grid: ['..kkkk..', 'wwwwwwww', 'wwwrrwww', 'wwrrrrww', 'wwwrrwww', 'wwwwwwww'], pal: { w: '#f4f1e8', r: '#e8423f', k: '#8a94a6' } });
  def('pk_container', { grid: ['.yy.yy.', 'yrryrry', 'yrWrrry', 'yrrrrry', '.yrrry.', '..yry..', '...y...'], pal: { r: '#ff4d5e', W: '#ffd6da', y: '#ffd34d' } });
  def('pk_chest', { w: 18, h: 14, draw(x) {
    x.fillStyle = '#06070c'; x.fillRect(0, 1, 18, 13); x.fillStyle = '#7a4a24'; x.fillRect(1, 2, 16, 11); x.fillStyle = '#a8693f'; x.fillRect(1, 2, 16, 4);
    x.fillStyle = '#ffd34d'; x.fillRect(1, 6, 16, 1); x.fillRect(4, 2, 1, 11); x.fillRect(13, 2, 1, 11); x.fillStyle = '#fff2a8'; x.fillRect(8, 6, 2, 3); x.fillStyle = '#06070c'; x.fillRect(8, 7, 2, 1);
  } });
  def('pk_hatch', { w: 24, h: 18, draw(x) {
    x.fillStyle = '#06070c'; x.beginPath(); x.ellipse(12, 9, 12, 9, 0, 0, 7); x.fill();
    x.fillStyle = '#4a5568'; x.beginPath(); x.ellipse(12, 9, 11, 8, 0, 0, 7); x.fill();
    x.fillStyle = '#0a1a2a'; x.beginPath(); x.ellipse(12, 9, 8, 5.5, 0, 0, 7); x.fill();
    x.fillStyle = '#4ff0ff'; x.globalAlpha = 0.6; x.beginPath(); x.ellipse(12, 10, 6, 3.5, 0, 0, 7); x.fill(); x.globalAlpha = 1;
    x.fillStyle = '#ffd34d'; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; x.fillRect(12 + Math.cos(a) * 9.5 - 0.5, 9 + Math.sin(a) * 7 - 0.5, 1.5, 1.5); }
  } });
  def('b_fish', { grid: ['..ooo..o', '.oyoooOo', 'ooooooo.', '.ooooOOo', '..ooo..o'], pal: { o: '#ff8a3d', O: '#b35a1f', y: '#0a0c14' } });
  def('b_duck', { grid: ['..yy...', '.yyky..', '.yyyyoo', 'yyyyy..', 'yYyyyy.', '.yyyy..'], pal: { y: '#ffd34d', Y: '#fff2a8', o: '#ff8a3d' } });
  def('b_coin', { grid: ['.yyy.', 'yYyOy', 'yyOyy', 'yOyyy', '.yyy.'], pal: { y: '#ffd34d', Y: '#fff8c0', O: '#b8860b' } });
  def('b_rocket', { grid: ['gg.....', 'oGGGGWw', 'ygggggW', 'oGGGGWw', 'gg.....'], pal: { g: '#8a94a6', G: '#c8d0dc', W: '#ffffff', w: '#e8423f', o: '#ff8a3d', y: '#ffd34d' } });
  def('b_bubble', { grid: ['.ccc.', 'cW..c', 'c...c', 'c...c', '.ccc.'], pal: { c: '#9fefff', W: '#ffffff' } });

  BW.art = { PAL, def, get, has, draw, glow, bullet, vignette, renderRoom, shade, rgba, hex, mkCanvas, hash2, THEMES };
})();
