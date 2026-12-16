// BREAKWATER render: canvas 2D world, bullets, particles, HUD, title backdrop. Reads BW.G and BW.E; never mutates sim state.
(function () {
  'use strict';
  const BW = window.BW, reg = BW.reg, art = BW.art;
  let E, G, cv, ctx, S = 2, OX = 0, OY = 0, W = 960, H = 540, DPR = 1;
  const VW = 480, VH = 270, TAU = Math.PI * 2;
  const FONT = "'Trebuchet MS', 'Segoe UI', system-ui, sans-serif";
  const RAR_COL = { C: '#d8dde8', U: '#6cf08a', R: '#5cc8ff', L: '#ffb020' };
  const RAR_NAME = { C: 'Common', U: 'Uncommon', R: 'Rare', L: 'Legendary' };

  function keyLabel(code) {
    if (!code) return '';
    if (code.indexOf('Key') === 0) return code.slice(3);
    if (code.indexOf('Digit') === 0) return code.slice(5);
    const m = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc', Tab: 'Tab', Enter: 'Enter', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', Backquote: '`', Slash: '/', Period: '.', Comma: ',', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=' };
    return m[code] || code.replace('Numpad', 'Num ');
  }
  function actionKey(a) { const k = E.settings.keys[a]; return keyLabel(k[0] || k[1]); }

  function init() {
    E = BW.E; G = BW.G;
    cv = document.getElementById('game'); ctx = cv.getContext('2d', { alpha: false });
    window.addEventListener('resize', resize); resize();
  }
  function resize() {
    const cw = window.innerWidth, ch = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    const q = E.settings.quality, rs = q === 'low' ? 0.5 : q === 'high' ? 1 : autoScale; DPR *= rs; // fewer pixels on slow machines; pixel art stays crisp (CSS pixelated)
    let bw = Math.round(cw * DPR), bh = Math.round(ch * DPR);
    const cap = 2200; if (bw > cap) { const f = cap / bw; bw = cap; bh = Math.round(bh * f); DPR *= f; }
    cv.width = bw; cv.height = bh; W = bw; H = bh;
    let s = Math.min(W / VW, H / VH); const si = Math.floor(s);
    if (si >= 1 && (s - si) / s < 0.15) s = si;
    S = s; OX = Math.round((W - VW * S) / 2); OY = Math.round((H - VH * S) / 2);
  }

  // ---------- helpers ----------
  function text(str, x, y, size, color, align, outline, weight) {
    ctx.font = (weight || 'bold') + ' ' + size + 'px ' + FONT; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    if (outline !== false) { ctx.lineWidth = Math.max(2, size / 4); ctx.strokeStyle = 'rgba(4,6,12,0.9)'; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y); }
    ctx.fillStyle = color || '#fff'; ctx.fillText(str, x, y);
  }
  function panel(x, y, w, h, a) { ctx.fillStyle = 'rgba(6,10,20,' + (a == null ? 0.62 : a) + ')'; roundRect(x, y, w, h, 3); ctx.fill(); }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  // HUD corners fade when a diver or an enemy is underneath, so nothing hides behind them
  function covered(x, y, w, h) {
    const cx = G.cam.x, cy = G.cam.y, pad = 8;
    for (const p of G.players) if (p && p.alive !== false) { const sx = p.x - cx, sy = p.y - cy; if (sx > x - pad && sx < x + w + pad && sy > y - pad && sy < y + h + pad) return true; }
    for (const e of E.EN) if (e.alive) { const sx = e.x - cx, sy = e.y - cy; if (sx > x - pad && sx < x + w + pad && sy > y - pad && sy < y + h + pad) return true; }
    return false;
  }
  function world() { ctx.setTransform(S, 0, 0, S, OX, OY); }

  // ---------- frame ----------
  let tTitle = 0, autoScale = 1, slowT = 0, lastQ = null;
  function adapt(dt) {
    const q = E.settings.quality; if (q !== lastQ) { lastQ = q; resize(); }
    if (q !== 'auto' || G.state !== 'play' || autoScale <= 0.5) { slowT = 0; return; }
    if (G.fps < 48) slowT += dt; else slowT = Math.max(0, slowT - dt);
    if (slowT > 3) { autoScale = autoScale > 0.8 ? 0.75 : 0.5; slowT = -4; resize(); E.toast('Running slow: lowered resolution. Settings > Graphics.', 0, 3); }
  }
  function frame(dt) {
    if (!ctx) return;
    tTitle += dt; adapt(dt);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bg = G.floor && G.floor.def ? G.floor.def.palette.bg : '#05080f';
    const inGame = (G.state === 'play' || G.state === 'pause' || G.state === 'results' || G.state === 'waiting') && G.room;
    ctx.fillStyle = inGame ? bg : '#03060c'; ctx.fillRect(0, 0, W, H);
    if (!inGame) { drawTitle(dt); return; }
    drawWorld(dt);
    drawHUD(dt);
  }

  // ---------- title backdrop ----------
  const fishes = []; for (let i = 0; i < 14; i++) fishes.push({ x: Math.random() * VW, y: 60 + Math.random() * 190, s: 0.5 + Math.random() * 1.2, v: 6 + Math.random() * 14, d: Math.random() < 0.5 ? 1 : -1 });
  const bubbles = []; for (let i = 0; i < 60; i++) bubbles.push({ x: Math.random() * VW, y: Math.random() * VH, r: 0.5 + Math.random() * 1.8, v: 8 + Math.random() * 20 });
  let titleBg = null;
  function buildTitleBg() {
    const c = art.mkCanvas(VW, VH), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, '#0d3550'); g.addColorStop(0.45, '#08203a'); g.addColorStop(1, '#03060f');
    x.fillStyle = g; x.fillRect(0, 0, VW, VH);
    // fortress silhouette
    x.fillStyle = '#04101d';
    const towers = [[40, 150, 40], [95, 120, 26], [150, 170, 60], [230, 100, 34], [290, 140, 50], [360, 115, 30], [420, 160, 44]];
    for (const [tx, ty, tw] of towers) { x.fillRect(tx - tw / 2, ty, tw, VH - ty); x.fillRect(tx - tw / 2 - 4, ty, tw + 8, 5); x.fillRect(tx - 2, ty - 18, 4, 18); }
    x.fillRect(0, 205, VW, 70);
    x.fillStyle = '#06182a'; for (let i = 0; i < 50; i++) x.fillRect((i * 97) % VW, 200 + (i * 37) % 30, 2 + (i % 4), 1);
    // windows
    for (const [tx, ty, tw] of towers) for (let k = 0; k < 4; k++) { const wx = tx - tw / 2 + 5 + (k * 9) % (tw - 8), wy = ty + 12 + k * 14; x.fillStyle = k % 2 ? '#ff8a3d' : '#2a5470'; x.fillRect(wx, wy, 3, 4); }
    return c;
  }
  function drawTitle(dt) {
    if (!titleBg) titleBg = buildTitleBg();
    world();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(titleBg, 0, 0);
    // light shafts
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const x0 = 60 + i * 95 + Math.sin(tTitle * 0.3 + i) * 20;
      const gr = ctx.createLinearGradient(0, 0, 0, VH); gr.addColorStop(0, 'rgba(120,220,255,0.10)'); gr.addColorStop(1, 'rgba(120,220,255,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0 + 26, 0); ctx.lineTo(x0 + 70, VH); ctx.lineTo(x0 + 20, VH); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // something is waking up at the bottom: a slow, huge eye glow in the depths
    const eye = 0.5 + 0.5 * Math.sin(tTitle * 0.7), blink = (tTitle % 9) < 0.18 ? 0.15 : 1;
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
    const eg = art.glow('#ff3b5c', 22); ctx.globalAlpha = (0.2 + 0.3 * eye) * blink; ctx.drawImage(eg, VW / 2 - 80, 250 - 34, 160, 68);
    ctx.globalAlpha = (0.35 + 0.3 * eye) * blink; ctx.fillStyle = '#ff6a4a'; ctx.fillRect(VW / 2 - 1, 250 - 5 * blink, 2, 10 * blink);
    ctx.strokeStyle = 'rgba(255,90,90,' + (0.18 + 0.15 * eye) * blink + ')'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(VW / 2, 250, 22, 6 * blink + 0.5, 0, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
    // the two divers, sinking in with headlamps
    if (reg.characters && window.innerHeight > 480 && window.innerWidth > 700) { // skipped on phones, where the menu fills the screen
      const ds = [['rook', 0, 64, 0], ['juno', 1, VW - 64, 2.1]];
      for (const [id, idx, x0, ph] of ds) {
        const c = reg.characters[id]; if (!c) continue;
        const x = x0 + Math.sin(tTitle * 0.5 + ph) * 6, y = 118 + Math.sin(tTitle * 0.8 + ph) * 5;
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createLinearGradient(x, y, x + (idx ? -40 : 40), y + 120); gr.addColorStop(0, 'rgba(255,230,160,0.22)'); gr.addColorStop(1, 'rgba(255,230,160,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(x + (idx ? -3 : 3), y - 2); ctx.lineTo(x + (idx ? -70 : 10), y + 130); ctx.lineTo(x + (idx ? -10 : 70), y + 130); ctx.closePath(); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        art.draw(ctx, c.sprite, x, y, ((tTitle * 3) | 0) % 2, !!idx, 0, 'p' + idx, { a: idx ? '#5ce1ff' : '#ffb347', A: idx ? '#2a8fb0' : '#b8742a' }, 1.5);
      }
    }
    for (const f of fishes) {
      f.x += f.v * f.d * dt; if (f.x < -20) f.x = VW + 20; if (f.x > VW + 20) f.x = -20;
      ctx.fillStyle = 'rgba(6,24,40,0.9)'; const s = f.s * 4;
      ctx.beginPath(); ctx.ellipse(f.x, f.y + Math.sin(tTitle + f.y) * 2, s * 1.6, s * 0.7, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(f.x - f.d * s * 1.4, f.y); ctx.lineTo(f.x - f.d * s * 2.6, f.y - s); ctx.lineTo(f.x - f.d * s * 2.6, f.y + s); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(170,230,255,0.45)'; ctx.lineWidth = 0.6;
    for (const b of bubbles) { b.y -= b.v * dt; b.x += Math.sin(tTitle * 2 + b.y * 0.05) * 0.1; if (b.y < -4) { b.y = VH + 4; b.x = Math.random() * VW; } ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.stroke(); }
    ctx.drawImage(art.vignette(VW, VH, '#000000', 0.7), 0, 0);
  }

  // ---------- world ----------
  function drawWorld(dt) {
    const room = G.room, me = G.players[G.me];
    world();
    ctx.imageSmoothingEnabled = false;
    let cx = G.cam.x, cy = G.cam.y;
    if (G.trauma > 0 && E.settings.shake) { const t = G.trauma * G.trauma * 6; cx += (Math.random() * 2 - 1) * t; cy += (Math.random() * 2 - 1) * t; }
    if (G.kickX || G.kickY) { cx += G.kickX; cy += G.kickY; const k = Math.exp(-dt * 16); G.kickX *= k; G.kickY *= k; if (Math.abs(G.kickX) + Math.abs(G.kickY) < 0.05) G.kickX = G.kickY = 0; }
    cx = Math.round(cx * S) / S; cy = Math.round(cy * S) / S; camRX = cx; camRY = cy;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VW, VH); ctx.clip();
    ctx.translate(-cx, -cy);
    ctx.drawImage(room.canvas, 0, 0);
    const T = E.T, pal = (G.floor.def || {}).palette || {};
    // dynamic tiles: crates, barrels, doors
    for (let j = 0; j < room.th; j++) for (let i = 0; i < room.tw; i++) {
      const t = room.tiles[j * room.tw + i]; const x = i * 16, y = j * 16;
      if (t === T.CRATE) art.draw(ctx, 'crate', x + 8, y + 8, 0, false, 0);
      else if (t === T.BARREL) art.draw(ctx, 'barrel', x + 8, y + 8, 0, false, 0);
      else if (t === T.DOOR) drawDoor(room, i, j, x, y, pal);
    }
    drawZones();
    drawPickups(me);
    drawEnemyUnder();
    drawEnemies();
    drawPlayers();
    drawBeams();
    drawBullets();
    drawParticles();
    drawPings();
    drawWorldUI(me);
    ctx.restore();
    // darkness (boss phase), vignette, flash
    if (room.dark) drawDark(cx, cy);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(art.vignette(VW, VH, pal.bg || '#000000', 0.55), 0, 0);
    lowHp(me, dt);
    if (G.flash > 0) { ctx.globalAlpha = Math.min(0.6, G.flash * 2.5); ctx.fillStyle = G.flashColor; ctx.fillRect(0, 0, VW, VH); ctx.globalAlpha = 1; }
  }
  // low health: red edge pulse + heartbeat
  let beatT = 0;
  function lowHp(me, dt) {
    if (!me || me.downed || me.maxHp < 4 || me.hp > 2 || G.state !== 'play' || G.duel) { beatT = 0; return; }
    const period = me.hp <= 1 ? 0.7 : 0.95;
    beatT -= dt; if (beatT <= 0) { beatT = period; if (BW.audio) BW.audio.sfx('heartbeat', me.hp <= 1 ? 1 : 0.75); }
    const ph = 1 - beatT / period, pulse = ph < 0.12 ? ph / 0.12 : ph < 0.3 ? 1 - (ph - 0.12) / 0.18 * 0.6 : 0.4 * (1 - (ph - 0.3) / 0.7);
    ctx.globalAlpha = 0.25 + 0.5 * pulse; ctx.drawImage(art.vignette(VW, VH, '#ff1030', 0.9), 0, 0); ctx.globalAlpha = 1;
  }
  let darkC = null;
  function drawDark(cx, cy) {
    if (!darkC) darkC = art.mkCanvas(VW, VH);
    const d = darkC.getContext('2d'); d.globalCompositeOperation = 'source-over'; d.fillStyle = 'rgba(0,0,0,0.88)'; d.fillRect(0, 0, VW, VH);
    d.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r) => { const g = d.createRadialGradient(x - cx, y - cy, r * 0.3, x - cx, y - cy, r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = g; d.fillRect(x - cx - r, y - cy - r, r * 2, r * 2); };
    for (const p of G.players) if (p) hole(p.x, p.y, 160);
    for (const e of E.EN) if (e.alive && e.def.isBoss) hole(e.x, e.y, 130);
    ctx.drawImage(darkC, 0, 0);
  }
  function drawDoor(room, i, j, x, y, pal) {
    const locked = room.locked;
    const type = (() => { const dir = j === 0 ? 'n' : j === room.th - 1 ? 's' : i === 0 ? 'w' : 'e'; const nb = room.rd.nb[dir]; return nb >= 0 ? G.map.rooms[nb].type : 'combat'; })();
    const frame = type === 'boss' ? '#ff3b5c' : type === 'elite' ? '#ff6a3d' : type === 'treasure' ? '#ffd34d' : type === 'shop' ? '#3ee6c8' : (pal.accent || '#ff8a3d');
    if (locked) {
      ctx.fillStyle = '#1a1f2e'; ctx.fillRect(x, y, 16, 16);
      ctx.fillStyle = '#3a4258'; for (let k = 0; k < 16; k += 4) ctx.fillRect(x + k, y, 2, 16);
      ctx.fillStyle = '#ffd34d'; ctx.fillRect(x, y + 6, 16, 1); ctx.fillStyle = '#111'; for (let k = 0; k < 16; k += 4) ctx.fillRect(x + k + 1, y + 6, 2, 1);
    } else {
      ctx.fillStyle = '#05070d'; ctx.fillRect(x, y, 16, 16);
      const pulse = 0.35 + 0.25 * Math.sin(G.frame * 0.08);
      ctx.globalAlpha = pulse; ctx.fillStyle = frame; ctx.fillRect(x + 2, y + 2, 12, 12); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = frame; ctx.fillRect(x, y, 16, 1); ctx.fillRect(x, y + 15, 16, 1);
    if (type === 'boss' && (i === ((room.tw / 2) | 0) || j === ((room.th / 2) | 0))) art.draw(ctx, 'skull', x + 8, y + 8, 0, false, 0);
  }
  function drawZones() {
    for (const z of E.ZN) {
      if (!z.alive) continue;
      if (z.kind !== 'wall') { const a = Math.min(1, z.life * 3); ctx.globalAlpha = a; art.draw(ctx, 'z_' + z.kind, z.x, z.y, (G.frame >> 4) & 1, false, 0); ctx.globalAlpha = 1; continue; }
      const a = Math.min(1, z.life * 3);
      ctx.globalAlpha = a; ctx.lineCap = 'butt';
      ctx.strokeStyle = '#0b0d14'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(z.ax, z.ay); ctx.lineTo(z.bx, z.by); ctx.stroke();
      ctx.strokeStyle = '#8fa4b8'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = '#d6e4f0'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#ffd34d'; const n = 5; for (let k = 0; k <= n; k++) { const t = k / n; ctx.fillRect(z.ax + (z.bx - z.ax) * t - 1, z.ay + (z.by - z.ay) * t - 1, 2, 2); }
      ctx.globalAlpha = 1;
    }
  }
  function drawPickups(me) {
    for (const k of E.PK) {
      if (!k.alive) continue;
      if (k.price > 0 && k.owner >= 0 && k.owner !== G.me) continue; // other player's shop stock is invisible to you
      const bob = Math.sin(G.frame * 0.08 + k.bob) * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(k.x, k.y + 6, 5, 2, 0, 0, TAU); ctx.fill();
      let spr = 'pk_' + k.kind, scale = 1;
      if (k.kind === 'scrap') spr = k.value >= 5 ? 'pk_scrap5' : 'pk_scrap';
      if (k.kind === 'weapon') spr = 'w_' + k.ref;
      if (k.kind === 'item') spr = 'i_' + k.ref;
      if (k.kind === 'cons') spr = 'pk_' + k.ref;
      if (k.kind === 'chest' || k.kind === 'hatch') { art.draw(ctx, spr, k.x, k.y, 0, false, 0); continue; }
      const own = k.owner >= 0 && (k.ownerT > 0 || k.price > 0);
      if (k.kind === 'weapon' || k.kind === 'item' || k.kind === 'cons') {
        const rar = k.kind === 'weapon' ? (reg.weapons[k.ref] || {}).rarity : k.kind === 'item' ? (reg.items[k.ref] || {}).rarity : 'C';
        const col = own ? E.COLORS[k.owner] : (RAR_COL[rar] || '#fff');
        ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
        const g = art.glow(col, 6); ctx.globalAlpha = 0.55 + 0.2 * Math.sin(G.frame * 0.1 + k.bob); ctx.drawImage(g, k.x - g.width / 4, k.y + bob - g.height / 4, g.width / 2, g.height / 2); ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
        // pedestal ring
        ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(k.x, k.y + 6, 8, 3, 0, 0, TAU); ctx.stroke();
      }
      art.draw(ctx, spr, k.x, k.y + bob, 0, false, 0, null, null, scale);
      if (k.price > 0) { text(String(k.price), k.x, k.y + 13, 6, '#ffd34d', 'center'); }
    }
  }
  function drawEnemyUnder() {
    for (const e of E.EN) {
      if (!e.alive) continue;
      if (e.spawnT > 0 || e.state === 5) { // spawn telegraph
        const p = Math.max(0, Math.min(1, e.prog || 0)), r = 4 + (e.def.isBoss ? 26 : e.r + 6) * (1 - p) + 2;
        ctx.strokeStyle = 'rgba(255,90,122,' + (0.4 + 0.5 * p) + ')'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(255,90,122,' + (0.15 + 0.25 * p) + ')'; ctx.beginPath(); ctx.arc(e.x, e.y, 5 * p + 1, 0, TAU); ctx.fill();
        continue;
      }
      ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.9, e.r * 1.1, e.r * 0.45, 0, 0, TAU); ctx.fill();
      // telegraph lines
      const lp = e.laserPending || (e.def.isBoss && e.st === 1 && e.curAtk && e.curAtk.laser);
      if (lp) { // boss laser warning: the whole sweep area, a bright start edge and an arrow showing which way it turns
        const L = (e.curAtk && e.curAtk.laser) || laserOf(e.def), half = (L.sweep || 120) * Math.PI / 360, len = Math.min(L.len || 400, 520);
        const a0 = e.aim - half, a1 = e.aim + half, pr = Math.max(0, Math.min(1, e.prog || 0)), fl = (G.frame >> 3) & 1;
        ctx.fillStyle = 'rgba(255,40,60,' + (0.06 + 0.1 * pr) + ')'; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.arc(e.x, e.y, len, a0, a1); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,60,80,' + (0.55 + 0.4 * pr * fl) + ')'; ctx.lineWidth = 2 + 2 * pr;
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(a0) * len, e.y + Math.sin(a0) * len); ctx.stroke();
        ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(e.x, e.y, 70, a0, a1); ctx.stroke(); ctx.setLineDash([]);
        const ah = a0 + (a1 - a0) * (0.25 + 0.5 * ((G.frame % 40) / 40)), ax = e.x + Math.cos(ah) * 70, ay = e.y + Math.sin(ah) * 70, tx = -Math.sin(ah), ty = Math.cos(ah);
        ctx.fillStyle = 'rgba(255,90,110,0.9)'; ctx.beginPath(); ctx.moveTo(ax + tx * 6, ay + ty * 6); ctx.lineTo(ax - tx * 2 + Math.cos(ah) * 4, ay - ty * 2 + Math.sin(ah) * 4); ctx.lineTo(ax - tx * 2 - Math.cos(ah) * 4, ay - ty * 2 - Math.sin(ah) * 4); ctx.closePath(); ctx.fill();
      } else if (e.state === 1 && (e.def.teleLine || e.def.brain === 'charger')) {
        const len = e.def.teleLen || 240, ca = Math.cos(e.aim), sa = Math.sin(e.aim);
        const a = 0.3 + 0.6 * (e.prog || 0);
        ctx.strokeStyle = 'rgba(255,40,60,' + a + ')'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + ca * len, e.y + sa * len); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  }
  const LASER_DEF = { sweep: 120, len: 400 };
  function laserOf(def) { if (def._laser) return def._laser; let L = LASER_DEF; for (const ph of def.phases || []) for (const a of ph.attacks || []) if (a.laser && L === LASER_DEF) L = a.laser; def._laser = L; return L; }
  const ELITE_COL = ['#ffffff', '#4ff0ff', '#ffe14d', '#ff9a3c', '#c07bff'];
  function drawEnemies() {
    for (const e of E.EN) {
      if (!e.alive || e.spawnT > 0 || e.state === 5) continue;
      const def = e.def; let sc = e.elite ? 1.3 : 1;
      if (e.state === 1) sc *= 1 + 0.12 * (e.prog || 0);
      if (e.state === 4) { ctx.globalAlpha = 0.3 + 0.7 * (e.prog || 0); }
      const moving = Math.abs(e.vx) + Math.abs(e.vy) > 2 || def.speed === 0;
      const fr = moving ? ((G.frame / 9 + e.slot) | 0) : 0;
      if (e.elite) { ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true; const g = art.glow(ELITE_COL[e.mod] || '#fff', e.r); ctx.globalAlpha = 0.6; ctx.drawImage(g, e.x - g.width / 4, e.y - g.height / 4, g.width / 2, g.height / 2); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false; }
      const flash = e.flash > 0 || (e.state === 1 && ((G.frame >> 2) & 1) && (e.prog || 0) > 0.5);
      art.draw(ctx, def.sprite, e.x, e.y - (def.isBoss ? 0 : 2), fr, e.flip, flash ? 1 : 0, null, null, sc);
      ctx.globalAlpha = 1;
      if (e.shell) { ctx.strokeStyle = 'rgba(79,240,255,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(e.x, e.y - 2, e.r + 4, 0, TAU); ctx.stroke(); }
      if (def.shield) { ctx.strokeStyle = 'rgba(159,246,255,0.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 4, e.aim - 0.9, e.aim + 0.9); ctx.stroke(); }
      if (e.state === 1 && !def.isBoss) { // muzzle charge glow
        ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
        const g = art.glow(G.floor.def ? G.floor.def.palette.bullet : '#ff5a7a', 2 + 3 * (e.prog || 0)); ctx.drawImage(g, e.x + Math.cos(e.aim) * 7 - g.width / 4, e.y - 2 + Math.sin(e.aim) * 7 - g.height / 4, g.width / 2, g.height / 2);
        ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
      }
      if (e.trapT > 0) { ctx.strokeStyle = 'rgba(190,240,255,0.8)'; ctx.beginPath(); ctx.arc(e.x, e.y - 2, e.r + 3, 0, TAU); ctx.stroke(); }
      if (e.burnT > 0 && (G.frame & 3) === 0) { /* burn flicker handled by particles */ }
      // hp bar for damaged non-boss enemies
      if (!def.isBoss && e.hp < e.maxHp && e.hp > 0) { const w = Math.max(10, e.r * 2); ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(e.x - w / 2 - 1, e.y - e.r - 8, w + 2, 3); ctx.fillStyle = e.elite ? '#ffd34d' : '#ff5a7a'; ctx.fillRect(e.x - w / 2, e.y - e.r - 7, w * (e.hp / e.maxHp), 1); }
      // boss laser
      if (e.laser) {
        const len = e.laserCur || e.laserLen || 300, ca = Math.cos(e.aim), sa = Math.sin(e.aim);
        ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,40,80,0.35)'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + ca * len, e.y + sa * len); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,120,150,0.9)'; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    // target lock reticle (local)
    const me = G.players[G.me];
    if (me && me.lockId) { const t = E.enemyByNet(me.lockId); if (t) { const r = t.r + 5 + Math.sin(G.frame * 0.15); ctx.strokeStyle = me.color; ctx.lineWidth = 1.2; for (let k = 0; k < 4; k++) { const sx = k & 1 ? 1 : -1, sy = k & 2 ? 1 : -1; ctx.beginPath(); ctx.moveTo(t.x + sx * r, t.y + sy * (r - 4)); ctx.lineTo(t.x + sx * r, t.y + sy * r); ctx.lineTo(t.x + sx * (r - 4), t.y + sy * r); ctx.stroke(); } } }
  }
  function drawPlayers() {
    for (const p of G.players) {
      if (!p || (!p.connected && !p.bot)) continue;
      const pk = 'p' + p.idx, patch = { a: p.color, A: p.colorDark };
      const x = p.rx != null ? p.rx : p.x, y = p.ry != null ? p.ry : p.y;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, y + 7, 6, 2.5, 0, 0, TAU); ctx.fill();
      if (p.downed) {
        ctx.save(); ctx.translate(x, y + 3); ctx.rotate(Math.PI / 2 * (p.flip ? -1 : 1)); ctx.globalAlpha = 0.85;
        art.draw(ctx, p.char.sprite, 0, 0, 0, false, (G.frame >> 3) & 1, pk, patch); ctx.restore(); ctx.globalAlpha = 1;
        // revive ring
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.stroke();
        ctx.strokeStyle = '#7dff9a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 14, -Math.PI / 2, -Math.PI / 2 + TAU * (p.reviveProg || 0)); ctx.stroke();
        if ((G.frame >> 4) & 1) text('DOWN', x, y - 16, 6, '#ff4d5e', 'center');
        continue;
      }
      const moving = Math.abs(p.vx) + Math.abs(p.vy) > 10;
      const fr = moving ? ((G.frame / 7) | 0) % 2 : 0;
      // dash afterimages
      if (p.dashT > 0 || (p.dashI > 0.08 && p.dashing)) { ctx.globalAlpha = 0.35; art.draw(ctx, p.char.sprite, x - p.vx * 0.05, y - 2 - p.vy * 0.05, fr, p.flip, 1, pk, patch); ctx.globalAlpha = 0.18; art.draw(ctx, p.char.sprite, x - p.vx * 0.1, y - 2 - p.vy * 0.1, fr, p.flip, 1, pk, patch); ctx.globalAlpha = 1; }
      const blink = p.iframes > 0 && ((G.frame >> 2) & 1);
      if (blink) ctx.globalAlpha = 0.4;
      const aimUp = Math.sin(p.aim) < -0.3;
      if (aimUp) drawGun(p, x, y);
      art.draw(ctx, p.char.sprite, x, y - 2 + (moving && fr ? -1 : 0), fr, p.flip, p.hurtT > 0.15 ? 1 : 0, pk, patch);
      if (!aimUp) drawGun(p, x, y);
      ctx.globalAlpha = 1;
      if (p.abilityT > 0) { ctx.strokeStyle = p.color; ctx.globalAlpha = 0.5 + 0.3 * Math.sin(G.frame * 0.3); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y - 2, 11, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
      if (p.relics.indexOf('ducky') >= 0) { const da = G.frame * 0.05 + p.idx * 3; art.draw(ctx, 'i_ducky', x + Math.cos(da) * 13, y - 2 + Math.sin(da) * 9, 0, Math.sin(da) > 0, 0, null, null, 0.6); }
      // name tag for partner
      if (p.idx !== G.me) text((p.bot ? 'BOT ' : '') + p.name, x, y - 16, 5.5, p.color, 'center');
    }
  }
  function drawGun(p, x, y) {
    const w = E.curWeapon(p); if (!w) return;
    const a = p.aim, left = Math.cos(a) < 0;
    const s = art.get(w.def.sprite);
    ctx.save(); ctx.translate(x + Math.cos(a) * 3, y + 1 + Math.sin(a) * 3); ctx.rotate(a); if (left) ctx.scale(1, -1);
    ctx.drawImage(s.frames[0], -2, -s.h / 2, s.w, s.h);
    if (p.muzzle > 0 && !w.def.melee && !w.def.beam) { // star flash: bright core, colored spikes, shrinks over 3 frames
      const m = p.muzzle / 3, L = 3 + 4 * m, mx = s.w - 1;
      ctx.fillStyle = p.color; ctx.fillRect(mx, -0.5, L + 2, 1); ctx.fillRect(mx + 1, -L * 0.5, 1, L);
      ctx.fillStyle = '#fff6c0'; ctx.fillRect(mx - 1, -1.5 * m - 0.5, 3 * m + 1, 3 * m + 1); ctx.fillRect(mx, -0.5, L, 1);
    }
    ctx.restore();
  }
  let camRX = 0, camRY = 0;
  function drawBeams() {
    for (const p of G.players) {
      if (!p || p.downed) continue; const w = E.curWeapon(p); if (!w || !w.def.beam) continue;
      if (w.charge > 0 && w.def.charge) { const ca = Math.cos(p.aim), sa = Math.sin(p.aim); ctx.strokeStyle = 'rgba(255,255,255,' + (0.2 + 0.6 * w.charge / w.def.charge) + ')'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(p.x, p.y - 2); ctx.lineTo(p.x + ca * 300, p.y - 2 + sa * 300); ctx.stroke(); }
      if (!w.beamOn) continue;
      const len = w.beamLen || w.def.beam.len, ca = Math.cos(w.beamAng), sa = Math.sin(w.beamAng), bw = w.def.beam.w || 4;
      const x0 = p.x + ca * 8, y0 = p.y - 2 + sa * 8, x1 = p.x + ca * len, y1 = p.y - 2 + sa * len;
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      ctx.strokeStyle = E.COLORS[p.idx] + '55'; ctx.lineWidth = bw * 2.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = (w.def.beam.color || '#9ff6ff'); ctx.lineWidth = bw; ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, bw / 3); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  function drawBullets() {
    const EB = E.EB, PB = E.PB;
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = 'lighter';
    // view culling + adaptive glow: past ~280 enemy bullets the soft halo pass is skipped (cores keep their rim)
    const x0 = camRX - 12, y0 = camRY - 12, x1 = camRX + VW + 12, y1 = camRY + VH + 12;
    let nEB = 0; for (let i = 0; i < EB.length; i++) if (EB[i].alive) nEB++;
    const halo = nEB < 280;
    for (let i = 0; i < PB.length; i++) { const b = PB[i]; if (!b.alive || b.x < x0 || b.x > x1 || b.y < y0 || b.y > y1) continue; const g = art.glow(b.color, 3); const s = g.width / 2 * (b.size / 3); ctx.drawImage(g, b.x - s / 2, b.y - b.z - s / 2, s, s); }
    if (halo) for (let i = 0; i < EB.length; i++) { const b = EB[i]; if (!b.alive || b.x < x0 || b.x > x1 || b.y < y0 || b.y > y1) continue; const g = art.glow(b.color, b.r); const s = g.width / 2; ctx.drawImage(g, b.x - s / 2, b.y - s / 2, s, s); }
    ctx.globalCompositeOperation = 'source-over';
    // player bullet trails: short additive streaks, length capped by distance flown so they start at the muzzle
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < PB.length; i++) {
      const b = PB[i]; if (!b.alive || b.lob || b.mine || b.x < x0 || b.x > x1 || b.y < y0 || b.y > y1) continue;
      const sh = b.shape; if (sh !== 'orb' && sh !== 'needle' && sh !== 'big' && sh !== 'coin' && sh !== 'rocket' && sh !== 'ink') continue;
      const sp = Math.abs(b.vx) + Math.abs(b.vy); if (sp < 120) continue;
      const f = Math.min(0.035, b.dist / (sp * 0.8 + 1));
      ctx.strokeStyle = sh === 'rocket' ? '#ffb347' : b.color; ctx.globalAlpha = 0.38; ctx.lineWidth = Math.max(1, b.size * 0.9);
      ctx.beginPath(); ctx.moveTo(b.x - b.vx * f, b.y - b.z - b.vy * f); ctx.lineTo(b.x, b.y - b.z); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    // player bullet cores
    for (let i = 0; i < PB.length; i++) {
      const b = PB[i]; if (!b.alive || b.x < x0 || b.x > x1 || b.y < y0 || b.y > y1) continue;
      const shape = b.shape;
      if (shape === 'orb' || shape === 'big' || shape === 'needle' || shape === 'ring' || shape === 'spore') {
        if (b.lob) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(b.x, b.y + 2, b.size, b.size * 0.5, 0, 0, TAU); ctx.fill(); }
        const img = art.bullet(shape === 'big' ? 'orb' : shape === 'needle' ? 'needle' : shape, shape === 'ring' ? Math.max(2, b.r) | 0 : Math.round(b.size), b.color, shape === 'orb' || shape === 'big' ? b.color : null);
        const sz = img.width / 4;
        if (shape === 'needle') { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx)); ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz); ctx.restore(); }
        else ctx.drawImage(img, b.x - sz / 2, b.y - b.z - sz / 2, sz, sz);
      } else {
        ctx.imageSmoothingEnabled = false;
        ctx.save(); ctx.translate(b.x, b.y - b.z); ctx.rotate(shape === 'coin' || shape === 'duck' || shape === 'fish' ? b.spin : Math.atan2(b.vy, b.vx));
        if (b.vx < 0 && shape !== 'rocket' && shape !== 'coin' && shape !== 'duck' && shape !== 'fish') ctx.scale(1, -1);
        art.draw(ctx, 'b_' + shape, 0, 0, 0, false, 0); ctx.restore(); ctx.imageSmoothingEnabled = true;
      }
    }
    // enemy bullet cores (outlined, bright)
    for (let i = 0; i < EB.length; i++) {
      const b = EB[i]; if (!b.alive || b.x < x0 || b.x > x1 || b.y < y0 || b.y > y1) continue;
      if (b.kind === 2) { const img = art.bullet('needle', b.r, b.color); const sz = img.width / 4; const ca = Math.cos(b.ang), sa = Math.sin(b.ang); ctx.setTransform(S * ca, S * sa, -S * sa, S * ca, OX + (b.x - camRX) * S, OY + (b.y - camRY) * S); ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz); ctx.setTransform(S, 0, 0, S, OX - camRX * S, OY - camRY * S); continue; }
        const img = art.bullet(b.kind === 3 ? 'spore' : 'orb', b.r, b.color); const sz = img.width / 4; ctx.drawImage(img, b.x - sz / 2, b.y - sz / 2, sz, sz);
    }
    ctx.imageSmoothingEnabled = false;
  }
  function drawParticles() {
    const PT = E.PT;
    const x0 = camRX - 40, y0 = camRY - 40, x1 = camRX + VW + 40, y1 = camRY + VH + 40;
    let n = 0; for (let i = 0; i < PT.length; i++) if (PT[i].alive) n++;
    const busy = n > 260;
    for (let i = 0; i < PT.length; i++) {
      const p = PT[i]; if (!p.alive || (p.kind !== 6 && (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1)) || (busy && p.kind === 3)) continue;
      const f = p.life / p.max;
      switch (p.kind) {
        case 0: ctx.fillStyle = p.color; const s = p.size * (f > 0.5 ? 1 : 0.5 + f); ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s); break;
        case 1: ctx.strokeStyle = p.color; ctx.globalAlpha = f; ctx.lineWidth = 1.5 * f + 0.5; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - f * f), 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; break;
        case 2: { ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true; const g = art.glow(p.color, 8); ctx.globalAlpha = f; const sz = p.size * 2.5 * (1.2 - f * 0.4); ctx.drawImage(g, p.x - sz / 2, p.y - sz / 2, sz, sz); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false; break; }
        case 3: ctx.strokeStyle = p.color; ctx.globalAlpha = Math.min(1, f * 2) * 0.6; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; break;
        case 5: { ctx.strokeStyle = p.color; ctx.globalAlpha = f; ctx.lineWidth = 3 * f + 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.7 + 0.3 * (1 - f)), p.ang - p.r2 / 2, p.ang + p.r2 / 2); ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1; break; }
        case 7: { if (busy) break; ctx.globalAlpha = Math.min(1, p.life * 4); ctx.fillStyle = p.color; const lw = p.size === 2 ? 3 : 2, lh = p.size === 2 ? 2 : 1; if ((G.frame + i) & 4 && p.r2 > 0) ctx.fillRect(p.x - lh / 2, p.y - p.r2 - lw / 2, lh, lw); else ctx.fillRect(p.x - lw / 2, p.y - p.r2 - lh / 2, lw, lh); ctx.globalAlpha = 1; break; }
        case 8: { const age = p.max - p.life, sc = age < 0.1 ? p.size * (1.5 - age * 5) : p.size; ctx.globalAlpha = Math.min(1, p.life * 3.5); text(String(Math.max(1, Math.round(p.r2))), p.x, p.y, Math.round(6 * sc * 2) / 2, p.color, 'center'); ctx.globalAlpha = 1; break; }
        case 6: { ctx.strokeStyle = p.color; ctx.globalAlpha = f; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); const mx = (p.x + p.vx) / 2 + (Math.random() - 0.5) * 8, my = (p.y + p.vy) / 2 + (Math.random() - 0.5) * 8; ctx.lineTo(mx, my); ctx.lineTo(p.vx, p.vy); ctx.stroke(); ctx.globalAlpha = 1; break; }
      }
    }
  }
  function drawPings() {
    for (const pg of G.pings) {
      const col = E.COLORS[pg.p] || '#fff', f = pg.t / 3, pulse = (3 - pg.t) % 1;
      ctx.strokeStyle = col; ctx.globalAlpha = Math.min(1, f * 2); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(pg.x, pg.y - 7); ctx.lineTo(pg.x + 5, pg.y); ctx.lineTo(pg.x, pg.y + 7); ctx.lineTo(pg.x - 5, pg.y); ctx.closePath(); ctx.stroke();
      ctx.globalAlpha = (1 - pulse) * f; ctx.beginPath(); ctx.arc(pg.x, pg.y, 6 + pulse * 18, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  function drawWorldUI(me) {
    // chat bubbles
    for (const p of G.players) {
      if (!p || p.chatT <= 0) continue;
      const str = E.CHATS[p.chatN] || ''; ctx.font = 'bold 7px ' + FONT; const w = ctx.measureText(str).width + 8;
      const x = p.x, y = p.y - 24;
      ctx.fillStyle = '#f4f1e8'; roundRect(x - w / 2, y - 6, w, 11, 3); ctx.fill(); ctx.beginPath(); ctx.moveTo(x - 2, y + 5); ctx.lineTo(x + 2, y + 5); ctx.lineTo(x, y + 8); ctx.fill();
      text(str, x, y, 7, '#141824', 'center', false);
    }
    // interact prompt
    if (me && !me.downed && G.state === 'play') {
      const k = E.interactTarget(me);
      if (k) {
        const lab = E.pickupLabel(k); if (lab) {
          const key = E.touch.used ? '' : actionKey('interact') + ': ';
          const verb = k.price > 0 ? 'Buy ' : k.kind === 'chest' ? 'Open ' : k.kind === 'hatch' ? '' : 'Take ';
          const l1 = key + verb + lab.name + (k.price > 0 ? ' (' + k.price + ' scrap)' : '');
          ctx.font = 'bold 7px ' + FONT; const w1 = ctx.measureText(l1).width; ctx.font = '6px ' + FONT; const w2 = ctx.measureText(lab.desc).width;
          const w = Math.max(w1, w2) + 12, x = Math.max(G.cam.x + w / 2 + 4, Math.min(G.cam.x + VW - w / 2 - 4, k.x)), y = k.y - 30;
          panel(x - w / 2, y - 8, w, 22, 0.85);
          ctx.fillStyle = RAR_COL[lab.rar] || '#fff'; ctx.fillRect(x - w / 2, y - 8, 2, 22);
          text(l1, x, y - 2, 7, RAR_COL[lab.rar] || '#fff', 'center', false);
          text(lab.desc, x, y + 7, 6, '#c9d2e3', 'center', false, 'normal');
        }
      }
    }
    if (G.shopSay && G.room && G.room.type === 'shop') { const s = G.room.marks.S[0]; const x = s ? s[0] * 16 + 8 : G.room.w / 2, y = s ? s[1] * 16 - 14 : 40; ctx.font = 'bold 7px ' + FONT; const w = ctx.measureText(G.shopSay.text).width + 10; ctx.fillStyle = '#f4f1e8'; roundRect(x - w / 2, y - 6, w, 12, 3); ctx.fill(); text(G.shopSay.text, x, y, 7, '#141824', 'center', false); }
    if (G.room && G.room.type === 'shop') { const s = G.room.marks.S[0]; if (s) art.draw(ctx, 'gil', s[0] * 16 + 8, s[1] * 16 - 2, ((G.frame / 30) | 0) % 2, false, 0); }
  }

  // ---------- HUD ----------
  function drawHUD(dt) {
    world(); ctx.imageSmoothingEnabled = false;
    const me = G.players[G.me]; if (!me) return;
    // hearts
    let x = 6, y = 6;
    const hearts = Math.ceil(me.maxHp / 2);
    for (let i = 0; i < hearts; i++) { const v = me.hp - i * 2; art.draw(ctx, v >= 2 ? 'hud_heart' : v === 1 ? 'hud_heart_half' : 'hud_heart_empty', x + 5 + i * 10, y + 5, 0, false, me.hurtT > 0.1 ? 1 : 0, null, null, 1.15); }
    for (let i = 0; i < me.armor; i++) art.draw(ctx, 'hud_shell', x + 5 + hearts * 10 + 2 + i * 10, y + 5, 0, false, 0, null, null, 1.15);
    y += 14;
    for (let i = 0; i < me.bombs; i++) art.draw(ctx, 'hud_bomb', x + 5 + i * 10, y + 4, 0, false, 0);
    art.draw(ctx, 'hud_scrap', x + 5 + Math.max(1, me.bombs) * 10 + 4, y + 4, 0, false, 0);
    text(String(me.scrap), x + Math.max(1, me.bombs) * 10 + 16, y + 4.5, 8, '#ffd34d');
    y += 12;
    if (G.duel) { const D = G.duel; panel(VW / 2 - 34, 4, 68, 15, 0.7); text(String(D.score[0]), VW / 2 - 14, 12, 10, E.COLORS[0], 'center', true); text('-', VW / 2, 12, 9, '#c9d2e3', 'center'); text(String(D.score[1]), VW / 2 + 14, 12, 10, E.COLORS[1], 'center', true); }
    // partner panel
    const o = G.players[G.me ^ 1];
    if (o && (o.connected || o.bot || G.role !== 'solo')) {
      panel(x - 2, y, 74, 16, 0.5);
      text((o.bot ? 'BOT ' : '') + o.name.slice(0, 12), x + 2, y + 5, 6, o.color);
      const hs = Math.ceil(o.maxHp / 2);
      for (let i = 0; i < hs; i++) { const v = o.hp - i * 2; art.draw(ctx, v >= 2 ? 'hud_heart' : v === 1 ? 'hud_heart_half' : 'hud_heart_empty', x + 5 + i * 7, y + 12, 0, false, 0, null, null, 0.75); }
      for (let i = 0; i < o.armor; i++) art.draw(ctx, 'hud_shell', x + 5 + hs * 7 + i * 7, y + 12, 0, false, 0, null, null, 0.75);
      if (o.downed && (G.frame >> 4) & 1) text('DOWN', x + 52, y + 11, 6, '#ff4d5e');
      if (!o.connected && !o.bot) text('OFFLINE', x + 44, y + 11, 5.5, '#8a94a6');
    }
    drawMinimap();
    drawWeaponPanel(me);
    drawAbility(me);
    drawBossBar();
    drawToasts();
    drawBanner();
    drawStamp();
    drawTutorial(me, dt);
    drawOffscreenPartner(me);
    if (E.settings.showFps) { const c = window.__bw.counts(); text(G.fps + ' fps  e' + c.enemies + ' b' + c.eBullets + ' p' + c.pBullets, VW - 6, 62, 6, '#9fd8ff', 'right'); }
    if (BW.net && BW.net.badge) BW.net.badge(ctx, text);
  }
  function drawMinimap() {
    if (!G.map) return;
    const cs = 6, ox = VW - 6 - 7 * cs, oy = 6;
    if (covered(ox - 3, oy - 3, 7 * cs + 6, 7 * cs + 6)) ctx.globalAlpha = 0.3;
    panel(ox - 3, oy - 3, 7 * cs + 6, 7 * cs + 6, 0.45);
    const vis = G.run.visited, known = {};
    for (const r of G.map.rooms) if (vis[r.idx]) { known[r.idx] = 1; for (const d in r.nb) if (r.nb[d] >= 0) known[r.nb[d]] = known[r.nb[d]] || 2; }
    const reveal = G.players.some(p => p && p.relics.indexOf('fishfinder') >= 0);
    for (const r of G.map.rooms) {
      const k = reveal ? (known[r.idx] || 2) : known[r.idx]; if (!k) continue;
      const x = ox + r.cx * cs, y = oy + r.cy * cs;
      const cur = G.room && G.room.idx === r.idx;
      ctx.fillStyle = cur ? '#ffffff' : (G.run.cleared[r.idx] || r.type === 'start' || r.type === 'shop' || r.type === 'treasure') && vis[r.idx] ? '#6b7a94' : k === 1 ? '#3c4760' : 'rgba(120,140,170,0.25)';
      ctx.fillRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
      const ic = r.type === 'boss' ? '#ff3b5c' : r.type === 'shop' ? '#3ee6c8' : r.type === 'treasure' ? '#ffd34d' : r.type === 'elite' ? '#ff6a3d' : null;
      if (ic && (k === 1 || k === 2)) { ctx.fillStyle = ic; ctx.fillRect(x + 2, y + 2, 2, 2); }
      ctx.fillStyle = 'rgba(160,180,210,0.5)';
      if (r.nb.e >= 0 && known[r.nb.e]) ctx.fillRect(x + cs - 0.5, y + 2.5, 1, 1);
      if (r.nb.s >= 0 && known[r.nb.s]) ctx.fillRect(x + 2.5, y + cs - 0.5, 1, 1);
    }
    ctx.globalAlpha = 1;
  }
  function drawWeaponPanel(me) {
    const w = E.curWeapon(me); if (!w) return;
    const x = 6, y = VH - 34;
    const fade = covered(x, y, 120 + 22 * (me.weapons.length - 1) + 8, 28); if (fade) ctx.globalAlpha = 0.3;
    panel(x, y, 120, 28, 0.6);
    const s = art.get(w.def.sprite); const sc = Math.min(2, 22 / Math.max(s.w, s.h) * 1.4);
    art.draw(ctx, w.def.sprite, x + 18, y + 14, 0, false, 0, null, null, sc);
    text(w.def.name, x + 36, y + 8, 7, RAR_COL[w.def.rarity] || '#fff');
    const am = w.ammo === Infinity || w.max === Infinity ? '∞' : Math.round(w.ammo) + ' / ' + w.max;
    text(am, x + 36, y + 19, 7, '#e8eefc');
    // other slots
    let k = 0; for (let i = 0; i < me.weapons.length; i++) { if (i === me.slot) continue; const ow = me.weapons[i]; art.draw(ctx, ow.def.sprite, x + 132 + k * 22, y + 19, 0, false, 0, null, null, 0.9); k++; }
    if (me.weapons.length > 1) text(E.touch.used ? '' : actionKey('swap'), x + 132, y + 6, 6, '#9fb1d0');
    ctx.globalAlpha = 1;
  }
  function drawAbility(me) {
    const ab = me.char.ability; const cx = VW / 2, y = VH - 18;
    // dash pip
    const dashF = me.dashCd > 0 ? 1 - me.dashCd / (0.9 * me.st.dashCdMul) : 1;
    if (covered(cx - 40, y - 10, 80, 20)) ctx.globalAlpha = 0.3;
    panel(cx - 40, y - 10, 80, 20, 0.55);
    ctx.fillStyle = '#1c2438'; ctx.fillRect(cx - 34, y + 2, 26, 4); ctx.fillStyle = dashF >= 1 ? '#5ce1ff' : '#3a6a88'; ctx.fillRect(cx - 34, y + 2, 26 * dashF, 4);
    text(E.touch.used ? 'DASH' : 'DASH ' + actionKey('dash'), cx - 21, y - 4, 5.5, '#cfe8ff', 'center');
    if (ab) {
      const f = me.abilityCd > 0 ? 1 - me.abilityCd / ab.cd : 1, ax = cx + 18;
      ctx.fillStyle = '#1c2438'; ctx.beginPath(); ctx.arc(ax, y, 8, 0, TAU); ctx.fill();
      ctx.fillStyle = f >= 1 ? me.color : '#55607a'; ctx.beginPath(); ctx.moveTo(ax, y); ctx.arc(ax, y, 8, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0b0f1a'; ctx.beginPath(); ctx.arc(ax, y, 5.5, 0, TAU); ctx.fill();
      text(E.touch.used ? '' : actionKey('ability'), ax, y + 0.5, 6.5, f >= 1 ? '#fff' : '#8090a8', 'center', false);
      if (me.abilityT > 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ax, y, 9.5, 0, TAU); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }
  function drawBossBar() {
    let b = null; for (const e of E.EN) if (e.alive && e.def.isBoss && e.spawnT <= 0) { b = e; break; }
    if (!b) return;
    const w = 200, x = VW / 2 - w / 2, y = E.touch.used ? 44 : 10; // below the thumb buttons on touch
    text(b.def.name, VW / 2, y, 8, '#ffd0d8', 'center');
    panel(x - 2, y + 6, w + 4, 8, 0.8);
    const f = Math.max(0, b.hp / b.maxHp);
    ctx.fillStyle = '#5a1020'; ctx.fillRect(x, y + 8, w, 4); ctx.fillStyle = b.invT > 0 ? '#ffffff' : '#ff3b5c'; ctx.fillRect(x, y + 8, w * f, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x, y + 8, w * f, 1);
    const ph = b.def.phases; for (let i = 0; i < ph.length - 1; i++) { const px = x + w * ph[i].until; ctx.fillStyle = '#0b0d14'; ctx.fillRect(px - 0.5, y + 7, 1.5, 6); }
    for (let i = 0; i < ph.length; i++) { ctx.fillStyle = i <= b.phase ? '#ff3b5c' : '#3a2030'; ctx.fillRect(VW / 2 - ph.length * 5 + i * 10 + 2, y + 16, 6, 2); }
  }
  function drawToasts() {
    let y = (G.bossRef || E.EN.some(e => e.alive && e.def.isBoss) ? 42 : 24) + (E.touch.used ? 34 : 0);
    for (const t of G.toasts) {
      const a = Math.min(1, t.t * 3, (t.max - t.t) * 8 + 0.2);
      ctx.globalAlpha = a; const col = t.kind === 1 ? '#7dff9a' : t.kind === 2 ? '#ffd34d' : '#f4f1e8';
      text(t.text, VW / 2, y, 8, col, 'center'); y += 11; ctx.globalAlpha = 1;
    }
  }
  function drawBanner() {
    const b = G.banner; if (!b) return;
    const a = Math.min(1, b.t * 2, (b.max - b.t) * 3);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(4,6,12,0.7)'; ctx.fillRect(0, VH / 2 - 30, VW, 52);
    ctx.fillStyle = '#ff8a3d'; ctx.fillRect(0, VH / 2 - 30, VW, 1); ctx.fillRect(0, VH / 2 + 21, VW, 1);
    const sl = (1 - a) * 30;
    text(b.title, VW / 2 - sl, VH / 2 - 14, 18, '#fff4e0', 'center');
    if (b.sub) text(b.sub, VW / 2 + sl, VH / 2 + 4, 9, '#ffb347', 'center');
    if (b.line) text(b.line, VW / 2, VH / 2 + 15, 7, '#c9d2e3', 'center', true, 'normal');
    ctx.globalAlpha = 1;
  }
  // ROOM CLEAR / BOSS IS DOWN: slams in big, settles, fades
  function drawStamp() {
    const st = G.stamp; if (!st || G.banner) return;
    const age = st.max - st.t, a = Math.min(1, st.t * 3), pop = age < 0.14 ? 1.8 - age / 0.14 * 0.8 : 1;
    const y = VH * 0.3;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(VW / 2, y); ctx.rotate(-0.04); ctx.scale(pop, pop);
    const big = st.text.length > 12 ? 15 : 20;
    ctx.font = 'bold ' + big + 'px ' + FONT; const w = ctx.measureText(st.text).width + 26;
    ctx.fillStyle = 'rgba(4,8,16,0.72)'; ctx.fillRect(-w / 2, -big * 0.8, w, big * 1.6);
    ctx.fillStyle = st.col; ctx.fillRect(-w / 2, -big * 0.8, w, 1.5); ctx.fillRect(-w / 2, big * 0.8 - 1.5, w, 1.5);
    text(st.text, 0, 0, big, st.col, 'center');
    ctx.restore();
    if (st.sub && age > 0.5) { ctx.globalAlpha = Math.min(a, (age - 0.5) * 3); text(st.sub, VW / 2, y + 20, 7, '#e8eefc', 'center'); ctx.globalAlpha = 1; }
  }
  // ---------- onboarding: contextual tips in the first rooms, until the player has done each thing once ----------
  const TUT = { step: 0, acc: 0, shots: -1, roomIdx: -1, combatT: 0, combatStep: 0, hide: 0 };
  const ARROWS = { Up: '\u2191', Down: '\u2193', Left: '\u2190', Right: '\u2192' };
  function keycap(label, x, y) {
    label = ARROWS[label] || label;
    ctx.font = 'bold 6.5px ' + FONT; const w = Math.max(10, ctx.measureText(label).width + 6);
    ctx.fillStyle = '#0a0f1c'; roundRect(x, y - 5, w, 11, 2); ctx.fill();
    ctx.fillStyle = '#25324d'; roundRect(x, y - 6, w, 10, 2); ctx.fill();
    ctx.strokeStyle = '#5a6f96'; ctx.lineWidth = 0.6; roundRect(x + 0.3, y - 5.7, w - 0.6, 9.4, 2); ctx.stroke();
    text(label, x + w / 2, y - 1, 6.5, '#ffffff', 'center', false);
    return w;
  }
  function tipLine(keys, msg, sub) {
    ctx.font = 'bold 7.5px ' + FONT; const mw = ctx.measureText(msg).width;
    let kw = 0; ctx.font = 'bold 6.5px ' + FONT; for (const k of keys) kw += Math.max(10, ctx.measureText(k).width + 6) + 2;
    const w = kw + mw + (keys.length ? 8 : 0) + 18, x = VW / 2 - w / 2, hh = sub ? 26 : 18;
    if (TUT.top ? covered(x, 60 - 9, w, hh) : false) TUT.top = false; else if (!TUT.top && covered(x, VH - 52 - 9, w, hh)) TUT.top = true; // never sit on top of the diver
    const y = TUT.top ? 60 : VH - 52;
    const pulse = 0.5 + 0.5 * Math.sin(G.frame * 0.12);
    panel(x, y - 9, w, sub ? 26 : 18, 0.82);
    ctx.strokeStyle = 'rgba(255,179,71,' + (0.45 + 0.4 * pulse) + ')'; ctx.lineWidth = 1; roundRect(x + 0.5, y - 8.5, w - 1, (sub ? 26 : 18) - 1, 3); ctx.stroke();
    let cx = x + 9; for (const k of keys) cx += keycap(k, cx, y) + 2;
    text(msg, cx + (keys.length ? 6 : 0), y - 0.5, 7.5, '#ffe2b0', 'left');
    if (sub) text(sub, VW / 2, y + 10, 6, '#aebad2', 'center', true, 'normal');
  }
  function drawTutorial(me, dt) {
    if (E.save.tutDone || !G.room || !G.floor || G.floor.n !== 1 || G.duel || G.state !== 'play' || me.downed) return;
    const touch = E.touch.used, K = actionKey, room = G.room;
    if (room.type === 'start') {
      if (TUT.shots < 0) TUT.shots = me.shotCount;
      if (TUT.step === 0) { if (Math.abs(me.vx) + Math.abs(me.vy) > 20) TUT.acc += dt; if (TUT.acc > 0.5) { TUT.step = 1; BW.audio && BW.audio.sfx('menu_move', 0.6); } }
      else if (TUT.step === 1) { if (me.shotCount - TUT.shots >= 5) { TUT.step = 2; BW.audio && BW.audio.sfx('menu_move', 0.6); } }
      else if (TUT.step === 2) { if (me.dashT > 0 || me.dashing) { TUT.step = 3; BW.audio && BW.audio.sfx('menu_ok', 0.6); } }
      if (TUT.step === 0) tipLine(touch ? [] : [K('up'), K('left'), K('down'), K('right')], touch ? 'Left thumb: move' : 'Move', null);
      else if (TUT.step === 1) tipLine(touch ? [] : [K('aimUp'), K('aimLeft'), K('aimDown'), K('aimRight')], touch ? 'Right thumb: aim and fire' : 'Hold to aim and fire', touch ? 'Aim assist bends shots toward enemies' : '8 directions. Aim assist bends shots toward enemies.');
      else if (TUT.step === 2) tipLine(touch ? [] : [K('dash')], touch ? 'Tap DASH to roll through bullets' : 'Dash. You cannot be hit mid-dash.', null);
      else tipLine([], 'Walk into a glowing door to dive in', 'Doors seal until every wave is gone');
      return;
    }
    if (room.type === 'combat' || room.type === 'elite') {
      if (TUT.roomIdx < 0) TUT.roomIdx = room.idx;
      if (room.idx !== TUT.roomIdx || TUT.combatStep >= 2) { E.save.tutDone = true; E.writeSave(); return; }
      TUT.combatT += dt;
      if (TUT.combatStep === 0 && TUT.combatT > 6) { TUT.combatStep = 1; TUT.combatT = 0; }
      if (TUT.combatStep === 1 && TUT.combatT > 6) { TUT.combatStep = 2; return; }
      if (touch) { if (TUT.combatStep === 0) tipLine([], 'Hold the right thumb to auto-fire', 'Release to stop. Tap SKILL for your ability.'); else tipLine([], 'Downed partner? Stand next to them', 'Reviving takes a few seconds.'); return; }
      if (TUT.combatStep === 0) tipLine([K('fireLock')], 'Hold: auto-aim at the nearest enemy', K('cycleLock') + ' switches target. Arrows still work.');
      else tipLine([K('ability')], 'Ability: ' + (me.char.ability ? me.char.ability.name : 'special'), (me.char.ability ? me.char.ability.desc : ''));
    }
  }
  function drawOffscreenPartner(me) {
    const o = G.players[G.me ^ 1]; if (!o || (!o.connected && !o.bot)) return;
    const sx = o.x - G.cam.x, sy = o.y - G.cam.y;
    if (sx > 4 && sx < VW - 4 && sy > 4 && sy < VH - 4) return;
    const cx = VW / 2, cy = VH / 2, a = Math.atan2(sy - cy, sx - cx);
    const x = E.clamp(sx, 10, VW - 10), y = E.clamp(sy, 10, VH - 10);
    ctx.fillStyle = o.color; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6); ctx.lineTo(x + Math.cos(a + 2.4) * 5, y + Math.sin(a + 2.4) * 5); ctx.lineTo(x + Math.cos(a - 2.4) * 5, y + Math.sin(a - 2.4) * 5); ctx.fill();
  }

  BW.render = { init, frame, resize, keyLabel, actionKey, RAR_COL, RAR_NAME, get scale() { return S; }, text: (...a) => text(...a) };
})();
