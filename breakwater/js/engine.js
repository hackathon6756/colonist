// BREAKWATER engine: fixed 60 Hz sim, input, pools, spatial hash, floors, rooms, AI brains, patterns, players, loot, test hooks.
// Rendering lives in render.js, netcode in net.js, menus in ui.js. Shared state: BW.G. Internal helpers for net/ui/render: BW.E.
(function () {
  'use strict';
  const BW = window.BW, reg = BW.reg, art = BW.art;
  const sfx = (n, v, pan) => BW.audio && BW.audio.sfx(n, v, pan);
  const DT = 1 / 60, TILE = 16, VW = 480, VH = 270;
  const T = { FLOOR: 0, WALL: 1, PILLAR: 2, PIT: 3, WATER: 4, CRATE: 5, BARREL: 6, DOOR: 7 };
  const BTN = { FIRE: 1, DASH: 2, INTERACT: 4, ABILITY: 8, SWAP: 16, BOMB: 32, LOCKFIRE: 64, CYCLE: 128, PING: 256, CHAT1: 512, CHAT2: 1024, CHAT3: 2048, CHAT4: 4096 };
  const EDGE_MASK = BTN.DASH | BTN.INTERACT | BTN.ABILITY | BTN.SWAP | BTN.BOMB | BTN.CYCLE | BTN.PING | BTN.CHAT1 | BTN.CHAT2 | BTN.CHAT3 | BTN.CHAT4;
  const COLORS = ['#ffb347', '#5ce1ff'], COLORS_DARK = ['#b8742a', '#2a8fb0'];
  const TAU = Math.PI * 2;
  const DIRS = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }, OPP = { n: 's', s: 'n', e: 'w', w: 'e' };
  const BULLET_KIND = { orb: 0, big: 1, needle: 2, spore: 3 }, BULLET_R = [3, 6, 2, 4];

  if (!reg.patterns.volatile16) BW.defPattern({ id: 'volatile16', kind: 'ring', n: 16, speed: 110, bullet: 'orb' });

  // ---------- utils ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
  function q8(a) { return ((Math.round(a / TAU * 256) % 256) + 256) % 256; }
  function dq8(v) { return v / 256 * TAU; }
  function mulberry(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function weighted(rng, list, wfn) { let tot = 0; for (const x of list) tot += wfn(x); let r = rng() * tot; for (const x of list) { r -= wfn(x); if (r <= 0) return x; } return list[list.length - 1]; }

  // ---------- settings + save ----------
  const DEFAULT_KEYS = {
    up: ['KeyW', ''], down: ['KeyS', ''], left: ['KeyA', ''], right: ['KeyD', ''],
    aimUp: ['ArrowUp', ''], aimDown: ['ArrowDown', ''], aimLeft: ['ArrowLeft', ''], aimRight: ['ArrowRight', ''],
    fireLock: ['KeyJ', 'KeyK'], cycleLock: ['KeyL', ''], dash: ['Space', 'ShiftLeft'], interact: ['KeyE', ''], ability: ['KeyQ', ''],
    swap: ['KeyR', 'Tab'], bomb: ['KeyC', ''], ping: ['KeyF', ''], chat1: ['Digit1', ''], chat2: ['Digit2', ''], chat3: ['Digit3', ''], chat4: ['Digit4', ''],
    pause: ['Escape', 'KeyP'], mute: ['KeyM', ''],
  };
  const ACTION_LABELS = { up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', aimUp: 'Aim + fire up', aimDown: 'Aim + fire down', aimLeft: 'Aim + fire left', aimRight: 'Aim + fire right', fireLock: 'Fire at target', cycleLock: 'Cycle target', dash: 'Dash', interact: 'Interact / buy', ability: 'Ability', swap: 'Swap weapon', bomb: 'Pressure Bomb', ping: 'Ping', chat1: 'Chat: Nice!', chat2: 'Chat: Help!', chat3: 'Chat: This way', chat4: 'Chat: Ready?', pause: 'Pause', mute: 'Mute' };
  const SET_KEY = 'breakwater.settings.v1', SAVE_KEY = 'breakwater.save.v1';
  function loadJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } }
  const settings = Object.assign({ master: 0.8, music: 0.6, sfx: 0.9, mute: false, shake: true, aimAssist: 'normal', showFps: false, quality: 'auto', autoAimHint: true, dmgNums: true, keys: {} }, loadJSON(SET_KEY, {}));
  for (const a in DEFAULT_KEYS) if (!Array.isArray(settings.keys[a]) || settings.keys[a].length !== 2) settings.keys[a] = DEFAULT_KEYS[a].slice();
  function saveSettings() { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (e) { } applyAudio(); rebuildKeyMap(); }
  function applyAudio() { if (BW.audio) BW.audio.setVolume({ master: settings.master, music: settings.music, sfx: settings.sfx, mute: settings.mute }); }
  const SAVE_DEFAULT = () => ({ v: 1, name: '', runs: 0, wins: 0, bestFloor: 0, bestTimeMs: 0, fastestWinMs: 0, kills: 0, revives: 0, deaths: 0, bossKills: {}, unlocked: { chars: [], weapons: [], items: [] }, seen: { weapons: [], items: [], enemies: [] }, lastChar: 'rook', floor1Deaths: 0 });
  const save = Object.assign(SAVE_DEFAULT(), loadJSON(SAVE_KEY, {}));
  function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } }
  const AIM_CONE = { off: 0, low: 12, normal: 22, high: 34 };

  // ---------- global state ----------
  const G = BW.G = {
    state: 'title', role: 'solo', mode: 'solo', tick: 0, time: 0, me: 0, frame: 0,
    run: null, floor: null, map: null, room: null, players: [], buddy: false,
    simPaused: false, testPaused: false, waitNet: false, slowmo: 0, trauma: 0, flash: 0, flashColor: '#fff',
    cam: { x: 0, y: 0, tx: 0, ty: 0 }, god: false, seedNext: null, inputOverride: [null, null],
    toasts: [], banner: null, bossRef: null, fps: 60, renderTick: 0, alpha: 0, pings: [], hostRng: Math.random,
    nextNetId: 1, nextPickupId: 1, nextEmId: 1, lastEvents: [], dark: 0, hitstop: 0, kickX: 0, kickY: 0, stamp: null,
  };

  // ---------- pools ----------
  function pool(n, mk) { const a = new Array(n); for (let i = 0; i < n; i++) { a[i] = mk(i); a[i].alive = false; } return a; }
  const EB = pool(1200, () => ({ x: 0, y: 0, vx: 0, vy: 0, spd: 0, ang: 0, accel: 0, turn: 0, home: 0, life: 0, r: 3, kind: 0, color: '#ff5a7a', dmg: 1, wobA: 0, wobF: 0, t: 0, src: 0 }));
  const PB = pool(600, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, r: 3, dmg: 0, owner: 0, pierce: 0, bounce: 0, homing: 0, splash: null, lob: 0, dist: 0, mine: null, armT: 0, status: null, shape: 'orb', color: '#fff', w: null, real: true, hits: new Int16Array(6), nh: 0, falloff: null, ghost: false, grow: 0, size: 3, spin: 0, z: 0 }));
  const PT = pool(1500, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, color: '#fff', grav: 0, drag: 0, kind: 0, ang: 0, r2: 0, ref: null }));
  const EN = pool(64, i => ({ slot: i, netId: 0, def: null, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, kx: 0, ky: 0, r: 6, dnP: null, hp: 1, maxHp: 1, state: 0, st: 0, t: 0, atk: new Float32Array(6), tele: 0, teleMax: 0, teleAtk: -1, aim: 0, flip: false, flash: 0, elite: false, mod: 0, shell: false, spawnT: 0, slowT: 0, slowMul: 1, burnT: 0, burnDps: 0, burnAcc: 0, trapT: 0, target: 0, retarget: 0, ox: 0, oy: 0, phase: 0, cycle: 0, aIdx: 0, laser: false, laserLen: 0, prog: 0, wx: 0, wy: 0, cdx: 0, cdy: 0, sumN: 0, invT: 0, hpMul: 1, anim: 0, deadFx: false, chargeLeft: 0, lastHitBy: 0, flipT: 0, net: null }));
  const PK = pool(128, () => ({ id: 0, kind: 'scrap', ref: null, value: 1, x: 0, y: 0, vx: 0, vy: 0, owner: -1, ownerT: 0, price: 0, t: 0, bob: 0, opened: false }));
  const EM = pool(96, () => { const e = { id: 0, pat: null, x: 0, y: 0, ang: 0, seed: 0, tick0: 0, v: 0, nextTick: 0, src: 0, rs: 1, mul: 1, color: null }; e.rnd = function () { let a = e.rs = (e.rs + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return e; });
  const ZN = pool(16, () => ({ kind: 'wall', x: 0, y: 0, ang: 0, len: 48, life: 0, max: 1, owner: 0, ax: 0, ay: 0, bx: 0, by: 0 }));
  function alloc(arr) { for (let i = 0; i < arr.length; i++) if (!arr[i].alive) { arr[i].alive = true; return arr[i]; } return null; }
  // faster ring allocator for big pools
  const cursors = new Map();
  function allocRing(arr) { let c = cursors.get(arr) || 0; const n = arr.length; for (let k = 0; k < n; k++) { const i = (c + k) % n; if (!arr[i].alive) { cursors.set(arr, (i + 1) % n); arr[i].alive = true; return arr[i]; } } return null; }
  function clearPool(arr) { for (let i = 0; i < arr.length; i++) arr[i].alive = false; }
  function countAlive(arr) { let n = 0; for (let i = 0; i < arr.length; i++) if (arr[i].alive) n++; return n; }
  const netSlot = new Int16Array(65536); // netId -> enemy slot+1

  // ---------- spatial hash (enemies) ----------
  const HC = 32, HW = 24, HH = 16; const hHead = new Int16Array(HW * HH), hNext = new Int16Array(64);
  function rebuildHash() {
    hHead.fill(-1);
    for (let i = 0; i < EN.length; i++) {
      const e = EN[i]; if (!e.alive || e.spawnT > 0) continue;
      const cx = clamp((e.x / HC) | 0, 0, HW - 1), cy = clamp((e.y / HC) | 0, 0, HH - 1), c = cy * HW + cx;
      hNext[i] = hHead[c]; hHead[c] = i;
    }
  }
  // calls fn(e) for enemies whose cell is within 1 of (x,y); returns first truthy result
  function queryHash(x, y, fn, a, b) {
    const cx = (x / HC) | 0, cy = (y / HC) | 0;
    for (let j = cy - 1; j <= cy + 1; j++) { if (j < 0 || j >= HH) continue; for (let i = cx - 1; i <= cx + 1; i++) { if (i < 0 || i >= HW) continue; let k = hHead[j * HW + i]; while (k >= 0) { const r = fn(EN[k], a, b); if (r) return r; k = hNext[k]; } } }
    return null;
  }

  // ---------- input ----------
  const keys = Object.create(null); const edges = Object.create(null); let keyMap = {};
  function rebuildKeyMap() { keyMap = {}; for (const a in settings.keys) for (const c of settings.keys[a]) if (c) (keyMap[c] = keyMap[c] || []).push(a); }
  rebuildKeyMap();
  const act = Object.create(null); // action -> held
  function actHeld(a) { const k = settings.keys[a]; return !!((k[0] && keys[k[0]]) || (k[1] && keys[k[1]])); }
  const touch = { move: { x: 0, y: 0, on: false }, aim: { x: 0, y: 0, on: false }, edges: {}, used: false };
  let lastGamepadBtns = [];
  function onKeyDown(e) {
    if (BW.ui && BW.ui.captureKey && BW.ui.captureKey(e)) return;
    const tag = e.target && e.target.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const acts = keyMap[e.code];
    if (G.state === 'play' && acts) { e.preventDefault(); }
    if (e.repeat) return;
    keys[e.code] = true;
    if (acts && touch.used && !touch.move.on && !touch.aim.on) touch.used = false; // a keyboard player on a touchscreen laptop: hide the thumb controls
    if (acts) for (const a of acts) edges[a] = true;
    if (acts && acts.indexOf('mute') >= 0) { settings.mute = !settings.mute; saveSettings(); toast(settings.mute ? 'Sound off' : 'Sound on', 1); }
    if (G.state === 'play' && acts && acts.indexOf('pause') >= 0 && BW.ui) BW.ui.openPause();
  }
  function onKeyUp(e) { keys[e.code] = false; }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  function takeEdge(a) { const v = !!edges[a]; edges[a] = false; return v; }
  function clearEdges() { for (const a in edges) edges[a] = false; for (const a in touch.edges) touch.edges[a] = false; }

  // aim assist: bend angle toward enemy nearest the aim line within cone + 320 px + LOS
  function assist(p, ang, coneDeg) {
    if (!coneDeg) return ang;
    const cone = coneDeg * Math.PI / 180; let best = null, bestScore = 1e9;
    for (let i = 0; i < EN.length; i++) {
      const e = EN[i]; if (!e.alive || e.spawnT > 0 || e.state === 4) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy); if (d > 320 || d < 1) continue;
      const da = Math.abs(angDiff(ang, Math.atan2(dy, dx))); if (da > cone) continue;
      const score = da * 120 + d * 0.15; if (score < bestScore && los(p.x, p.y, e.x, e.y)) { bestScore = score; best = e; }
    }
    if (G.duel) { const o = G.players[p.idx ^ 1]; if (o && !o.downed) { const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy), da = Math.abs(angDiff(ang, Math.atan2(dy, dx))); if (d < 320 && da < cone && los(p.x, p.y, o.x, o.y)) best = o; } }
    if (!best) return ang;
    return Math.atan2(best.y - p.y, best.x - p.x);
  }
  function nearestEnemy(x, y, maxD, skipNet) {
    let best = null, bd = maxD * maxD;
    for (let i = 0; i < EN.length; i++) { const e = EN[i]; if (!e.alive || e.spawnT > 0 || e.state === 4 || e.netId === skipNet) continue; const dx = e.x - x, dy = e.y - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = e; } }
    return best;
  }
  function enemyByNet(id) { const s = netSlot[id]; if (!s) return null; const e = EN[s - 1]; return e.alive && e.netId === id ? e : null; }
  function cycleLock(p) {
    // sort visible enemies by distance, pick the next one after the current lock
    const list = []; for (const e of EN) if (e.alive && e.spawnT <= 0) list.push(e);
    if (!list.length) { p.lockId = 0; return; }
    list.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    const i = list.findIndex(e => e.netId === p.lockId);
    p.lockId = list[(i + 1) % list.length].netId; sfx('menu_move', 0.6);
  }

  // Input struct (quantized like the network so host and guest movement match exactly)
  function mkInput() { return { mx: 0, my: 0, aim: 0, btn: 0 }; }
  const localIn = mkInput();
  function sampleLocal(p) {
    const inp = localIn; inp.mx = 0; inp.my = 0; inp.btn = 0;
    if (G.inputBlocked) { inp.aim = q8(p.aim); clearEdges(); return inp; }
    let mx = (actHeld('right') ? 1 : 0) - (actHeld('left') ? 1 : 0), my = (actHeld('down') ? 1 : 0) - (actHeld('up') ? 1 : 0);
    let ax = (actHeld('aimRight') ? 1 : 0) - (actHeld('aimLeft') ? 1 : 0), ay = (actHeld('aimDown') ? 1 : 0) - (actHeld('aimUp') ? 1 : 0);
    let fire = false, aim = p.aim, cone = AIM_CONE[settings.aimAssist] || 0;
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && pads[0];
    let gpFireLock = false;
    if (gp && gp.connected) {
      const dz = v => Math.abs(v) < 0.22 ? 0 : v;
      const lx = dz(gp.axes[0] || 0), ly = dz(gp.axes[1] || 0), rx = gp.axes[2] || 0, ry = gp.axes[3] || 0;
      if (lx || ly) { mx = lx; my = ly; }
      if (Math.hypot(rx, ry) > 0.5) { ax = rx; ay = ry; }
      const B = i => gp.buttons[i] && gp.buttons[i].pressed;
      const ed = (i, a) => { if (B(i) && !lastGamepadBtns[i]) edges[a] = true; };
      ed(0, 'dash'); ed(2, 'interact'); ed(3, 'ability'); ed(1, 'bomb'); ed(5, 'swap'); ed(4, 'ping'); ed(12, 'chat1'); ed(13, 'chat2'); ed(14, 'chat3'); ed(15, 'chat4');
      if (B(9) && !lastGamepadBtns[9] && BW.ui) BW.ui.openPause();
      gpFireLock = !!(gp.buttons[7] && gp.buttons[7].value > 0.4);
      lastGamepadBtns = gp.buttons.map(b => b.pressed);
    }
    if (touch.move.on) { mx = touch.move.x; my = touch.move.y; }
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    if (ax || ay) { aim = Math.atan2(ay, ax); fire = true; }
    else if (touch.aim.on && Math.hypot(touch.aim.x, touch.aim.y) > 0.3) { aim = Math.atan2(touch.aim.y, touch.aim.x); fire = true; cone = AIM_CONE.high; }
    else if (actHeld('fireLock') || gpFireLock) {
      let t = G.duel ? G.players[p.idx ^ 1] : p.lockId ? enemyByNet(p.lockId) : null;
      if (!t) { t = nearestEnemy(p.x, p.y, 400, -1); p.lockId = t ? t.netId : 0; }
      if (t) aim = Math.atan2(t.y - p.y, t.x - p.x); fire = true; cone = 0; inp.btn |= BTN.LOCKFIRE;
    } else if (ml > 0.2) aim = Math.atan2(my, mx);
    if (fire && cone) aim = assist(p, aim, cone);
    if (p.lockId && !enemyByNet(p.lockId)) p.lockId = 0;
    if (takeEdge('cycleLock')) { cycleLock(p); inp.btn |= BTN.CYCLE; }
    inp.mx = Math.round(mx * 100) / 100; inp.my = Math.round(my * 100) / 100; inp.aim = q8(aim);
    if (fire) inp.btn |= BTN.FIRE;
    const te = touch.edges;
    if (takeEdge('dash') || te.dash) inp.btn |= BTN.DASH;
    if (takeEdge('interact') || te.interact) inp.btn |= BTN.INTERACT;
    if (takeEdge('ability') || te.ability) inp.btn |= BTN.ABILITY;
    if (takeEdge('swap') || te.swap) inp.btn |= BTN.SWAP;
    if (takeEdge('bomb') || te.bomb) inp.btn |= BTN.BOMB;
    if (takeEdge('ping') || te.ping) inp.btn |= BTN.PING;
    if (takeEdge('chat1') || te.chat1) inp.btn |= BTN.CHAT1;
    if (takeEdge('chat2') || te.chat2) inp.btn |= BTN.CHAT2;
    if (takeEdge('chat3') || te.chat3) inp.btn |= BTN.CHAT3;
    if (takeEdge('chat4') || te.chat4) inp.btn |= BTN.CHAT4;
    for (const k in te) te[k] = false;
    const ov = G.inputOverride[p.idx];
    if (ov) { inp.mx = ov.mx || 0; inp.my = ov.my || 0; if (ov.aim != null) inp.aim = q8(ov.aim); inp.btn = (ov.fire ? BTN.FIRE : 0) | (ov.dash ? BTN.DASH : 0) | (ov.interact ? BTN.INTERACT : 0) | (ov.ability ? BTN.ABILITY : 0) | (ov.swap ? BTN.SWAP : 0) | (ov.bomb ? BTN.BOMB : 0); if (ov.once) G.inputOverride[p.idx] = Object.assign({}, ov, { dash: 0, interact: 0, ability: 0, swap: 0, bomb: 0, once: 0 }); }
    return inp;
  }

  // ---------- run / floors ----------
  function newRun(opts) {
    const seed = (opts.seed != null ? opts.seed : (G.seedNext != null ? G.seedNext : (Math.random() * 2 ** 31) | 0)) >>> 0;
    G.seedNext = null;
    G.run = { seed, floorN: 0, roomIdx: 0, cleared: {}, visited: {}, roomState: {}, time: 0, startMs: Date.now(), over: false, won: false, mode: opts.mode || 'coop', kills: 0, evLog: [], chars: opts.chars };
    G.hostRng = mulberry(seed ^ 0x5bd1e995);
    G.nextNetId = 1; G.nextPickupId = 1; G.nextEmId = 1;
  }
  function floorDefN(n) { return reg.floorList.find(f => f.n === n) || null; }
  // Floor layout: deterministic from seed + floor number
  function genFloor(seed, n) {
    const fd = floorDefN(n);
    const rng = mulberry((seed ^ (n * 7919)) >>> 0);
    const combat = fd ? fd.combatRooms : 4, want = combat + 4; // start + combat + treasure + shop + boss
    let cells, rooms;
    for (let attempt = 0; attempt < 200; attempt++) {
      cells = new Int16Array(49).fill(-1); rooms = [];
      const add = (cx, cy) => { const r = { idx: rooms.length, cx, cy, type: 'combat', size: 'M', tpl: null, nb: { n: -1, e: -1, s: -1, w: -1 }, dist: 0 }; rooms.push(r); cells[cy * 7 + cx] = r.idx; return r; };
      add(3, 3);
      let guard = 0;
      while (rooms.length < want && guard++ < 500) {
        const cand = rooms.filter(r => nbCount(cells, r.cx, r.cy) <= 1 || rng() < 0.35);
        const base = cand.length ? cand[(rng() * cand.length) | 0] : rooms[(rng() * rooms.length) | 0];
        const dk = ['n', 'e', 's', 'w'][(rng() * 4) | 0], dv = DIRS[dk];
        const nx = base.cx + dv[0], ny = base.cy + dv[1];
        if (nx < 0 || ny < 0 || nx > 6 || ny > 6 || cells[ny * 7 + nx] >= 0) continue;
        if (nbCount(cells, nx, ny) > 1) continue;
        add(nx, ny);
      }
      if (rooms.length < want) continue;
      for (const r of rooms) for (const dk in DIRS) { const nx = r.cx + DIRS[dk][0], ny = r.cy + DIRS[dk][1]; if (nx >= 0 && ny >= 0 && nx < 7 && ny < 7 && cells[ny * 7 + nx] >= 0) r.nb[dk] = cells[ny * 7 + nx]; }
      // BFS
      const q = [0]; const seen = new Set([0]); rooms[0].dist = 0;
      while (q.length) { const r = rooms[q.shift()]; for (const dk in r.nb) { const k = r.nb[dk]; if (k >= 0 && !seen.has(k)) { seen.add(k); rooms[k].dist = r.dist + 1; q.push(k); } } }
      const ends = rooms.filter(r => r.idx !== 0 && Object.values(r.nb).filter(v => v >= 0).length === 1).sort((a, b) => b.dist - a.dist || a.idx - b.idx);
      if (ends.length < 3 || ends[0].dist < 3) continue;
      ends[0].type = 'boss';
      const rest = ends.slice(1); const ti = (rng() * rest.length) | 0; rest[ti].type = 'treasure'; rest.splice(ti, 1); rest[(rng() * rest.length) | 0].type = 'shop';
      rooms[0].type = 'start';
      const combats = rooms.filter(r => r.type === 'combat');
      const far = combats.filter(r => r.dist >= 3); const el = far.length ? far[(rng() * far.length) | 0] : combats.sort((a, b) => b.dist - a.dist)[0];
      if (el) el.type = 'elite';
      break;
    }
    // sizes + templates
    for (const r of rooms) {
      if (r.type === 'boss') r.size = 'BOSS';
      else if (r.type === 'start' || r.type === 'shop' || r.type === 'treasure') r.size = 'S';
      else if (r.type === 'elite') r.size = rng() < 0.5 ? 'M' : 'L';
      else { const x = rng(); r.size = x < 0.3 ? 'S' : x < 0.75 ? 'M' : 'L'; }
      r.tpl = pickTemplate(rng, n, r.type, r.size);
      if (r.tpl) r.size = r.tpl.size;
      r.seed = (rng() * 2 ** 31) | 0;
    }
    return { n, def: fd, cells, rooms };
  }
  function nbCount(cells, x, y) { let c = 0; for (const dk in DIRS) { const nx = x + DIRS[dk][0], ny = y + DIRS[dk][1]; if (nx >= 0 && ny >= 0 && nx < 7 && ny < 7 && cells[ny * 7 + nx] >= 0) c++; } return c; }
  function pickTemplate(rng, floorN, type, size) {
    const ok = t => t.floors.indexOf(floorN) >= 0 && t.types.indexOf(type) >= 0;
    let list = reg.roomList.filter(t => ok(t) && t.size === size);
    if (!list.length) list = reg.roomList.filter(ok);
    if (!list.length && type === 'elite') list = reg.roomList.filter(t => t.floors.indexOf(floorN) >= 0 && t.types.indexOf('combat') >= 0);
    if (!list.length) return null;
    return weighted(rng, list, t => t.weight || 1);
  }
  function fallbackGrid(size) {
    const [w, h] = reg.SIZES[size] || reg.SIZES.M; const g = [];
    for (let j = 0; j < h; j++) { let s = ''; for (let i = 0; i < w; i++) s += (i === 0 || j === 0 || i === w - 1 || j === h - 1) ? '#' : '.'; g.push(s); }
    return g;
  }

  // ---------- rooms ----------
  function loadRoom(idx) {
    const map = G.map, rd = map.rooms[idx], fd = map.def || { palette: {}, theme: 'docks' };
    const grid = rd.tpl ? rd.tpl.grid : fallbackGrid(rd.size);
    const tw = grid[0].length, th = grid.length;
    let st = G.run.roomState[idx];
    const fresh = !st;
    if (fresh) {
      const tiles = new Uint8Array(tw * th), hp = new Float32Array(tw * th);
      const marks = { e: [], T: [], B: [], C: [], S: [] };
      for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
        const ch = grid[j][i]; let t = T.FLOOR;
        if (ch === '#') t = T.WALL; else if (ch === 'o') t = T.PILLAR; else if (ch === 'p') t = T.PIT; else if (ch === 'w') t = T.WATER;
        else if (ch === 'c') { t = T.CRATE; hp[j * tw + i] = 30; } else if (ch === 'X') { t = T.BARREL; hp[j * tw + i] = 20; }
        else if (ch === 'S') { t = T.PILLAR; marks.S.push([i, j]); }
        else if (marks[ch]) marks[ch].push([i, j]);
        tiles[j * tw + i] = t;
      }
      // carve doors + lanes
      const cx = (tw / 2) | 0, cy = (th / 2) | 0;
      for (const dk in rd.nb) {
        if (rd.nb[dk] < 0) continue;
        for (let k = -1; k <= 1; k++) for (let d = 0; d < 4; d++) {
          let i, j;
          if (dk === 'n') { i = cx + k; j = d; } else if (dk === 's') { i = cx + k; j = th - 1 - d; } else if (dk === 'w') { i = d; j = cy + k; } else { i = tw - 1 - d; j = cy + k; }
          tiles[j * tw + i] = d === 0 ? T.DOOR : (tiles[j * tw + i] === T.WATER ? T.WATER : T.FLOOR);
        }
      }
      st = G.run.roomState[idx] = { tiles, hp, marks, tw, th, pickups: [], stocked: false, cleared: rd.type === 'start' || rd.type === 'shop' || rd.type === 'treasure' || !!G.run.cleared[idx] };
    }
    const lights = [];
    const theme = fd.theme || 'docks';
    const lc = theme === 'vaults' ? '#7dff9a' : theme === 'abyss' ? (fd.palette.accent2 || '#4ff0ff') : (fd.palette.accent || '#ff8a3d');
    for (let i = 3; i < st.tw - 2; i += 6) if (st.tiles[i] === T.WALL && st.tiles[st.tw + i] !== T.WALL) lights.push({ x: i * 16 + 8, y: 9, r: 70, color: lc });
    const room = {
      idx, rd, tiles: st.tiles, hp: st.hp, marks: st.marks, tw: st.tw, th: st.th, w: st.tw * 16, h: st.th * 16, st,
      type: rd.type, cleared: st.cleared, locked: false, lockT: -1, wave: -1, waves: 0, waveT: 0, queue: [], bossSpawned: false, dark: 0,
      canvas: art.renderRoom(st.tiles, st.tw, st.th, fd, rd.seed, lights), lights, enteredAt: G.tick, panicUsed: [false, false],
    };
    return room;
  }
  function tileAt(px, py) { const r = G.room; const i = Math.floor(px / 16), j = Math.floor(py / 16); if (i < 0 || j < 0 || i >= r.tw || j >= r.th) return T.WALL; return r.tiles[j * r.tw + i]; }
  function solidMove(px, py, pit) {
    const t = tileAt(px, py);
    return t === T.WALL || t === T.PILLAR || t === T.CRATE || t === T.BARREL || (t === T.DOOR && (G.room.locked || G.state !== 'play')) || (t === T.PIT && !pit);
  }
  function solidBullet(px, py) { const t = tileAt(px, py); return t === T.WALL || t === T.PILLAR || t === T.CRATE || t === T.BARREL || (t === T.DOOR && G.room.locked); }
  function moveBody(o, dx, dy, r, pit) {
    let hit = 0;
    if (dx) {
      o.x += dx; const sx = dx > 0 ? o.x + r : o.x - r;
      if (solidMove(sx, o.y - r + 0.5, pit) || solidMove(sx, o.y + r - 0.5, pit) || solidMove(sx, o.y, pit)) { o.x = dx > 0 ? Math.floor(sx / 16) * 16 - r - 0.01 : (Math.floor(sx / 16) + 1) * 16 + r + 0.01; hit |= 1; }
    }
    if (dy) {
      o.y += dy; const sy = dy > 0 ? o.y + r : o.y - r;
      if (solidMove(o.x - r + 0.5, sy, pit) || solidMove(o.x + r - 0.5, sy, pit) || solidMove(o.x, sy, pit)) { o.y = dy > 0 ? Math.floor(sy / 16) * 16 - r - 0.01 : (Math.floor(sy / 16) + 1) * 16 + r + 0.01; hit |= 2; }
    }
    return hit;
  }
  function los(x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy), n = Math.ceil(d / 8);
    for (let i = 1; i < n; i++) { const t = i / n; if (solidBullet(x0 + dx * t, y0 + dy * t)) return false; }
    return true;
  }
  function randomFloorSpot(rng, minPlayerDist, margin) {
    const r = G.room;
    for (let k = 0; k < 200; k++) {
      const i = 2 + ((rng() * (r.tw - 4)) | 0), j = 2 + ((rng() * (r.th - 4)) | 0);
      if (r.tiles[j * r.tw + i] !== T.FLOOR && r.tiles[j * r.tw + i] !== T.WATER) continue;
      const x = i * 16 + 8, y = j * 16 + 8;
      if (margin && (solidMove(x + margin, y) || solidMove(x - margin, y) || solidMove(x, y + margin) || solidMove(x, y - margin))) continue;
      let ok = true; for (const p of G.players) if (p && Math.hypot(p.x - x, p.y - y) < minPlayerDist) ok = false;
      if (ok) return [x, y];
    }
    return [r.w / 2, r.h / 2];
  }

  // ---------- players ----------
  const STAT_KEYS_MUL = ['dmgMul', 'rateMul', 'moveMul', 'ammoMul', 'scrapMul', 'dashCdMul', 'projSizeMul', 'reviveMul'];
  const STAT_KEYS_ADD = ['bounce', 'homing', 'pierce'];
  function computeStats(p) {
    const st = p.st || (p.st = {});
    for (const k of STAT_KEYS_MUL) st[k] = 1; for (const k of STAT_KEYS_ADD) st[k] = 0;
    const apply = m => { if (!m) return; for (const k of STAT_KEYS_MUL) if (m[k]) st[k] *= m[k]; for (const k of STAT_KEYS_ADD) if (m[k]) st[k] += m[k]; };
    apply(p.char.mods);
    for (const id of p.relics) { const it = reg.items[id]; if (it) apply(it.mods); }
    for (const w of p.weapons) w.max = w.def.ammo === Infinity ? Infinity : Math.round(w.def.ammo * st.ammoMul);
  }
  function newWeapon(id) { const def = reg.weapons[id] || reg.weapons.rivet || reg.weaponList[0]; return { id: def.id, def, ammo: def.ammo, max: def.ammo, cd: 0, burst: 0, burstT: 0, charge: 0, spin: 0, beamT: 0, beamDur: 0, beamLen: 0, beamAng: 0, beamOn: false, mines: 0, chargeShown: 0 }; }
  function makePlayer(idx, charId, name) {
    const ch = reg.characters[charId] || reg.charList[0];
    const p = {
      idx, char: ch, name: name || (idx ? 'Diver 2' : 'Diver 1'), color: COLORS[idx], colorDark: COLORS_DARK[idx],
      x: 0, y: 0, vx: 0, vy: 0, aim: 0, flip: false, hp: ch.hp, maxHp: ch.hp, armor: ch.armor,
      iframes: 0, dashT: 0, dashI: 0, dashCd: 0, dvx: 0, dvy: 0, downed: false, reviveProg: 0,
      weapons: [newWeapon(ch.start)], slot: 0, relics: [], bombs: 1, scrap: 0, st: null,
      abilityCd: 0, abilityT: 0, ab: {}, firing: false, lockId: 0, bot: false, remote: false, local: false, connected: true,
      kills: 0, dmgDealt: 0, hitsTaken: 0, revives: 0, shots: {}, chatT: 0, chatN: 0, walkT: 0, safeX: 0, safeY: 0, hurtT: 0,
      in: mkInput(), lastIn: mkInput(), secondWind: false, shotCount: 0, killStreak: 0, panic: false, smx: 0, smy: 0, muzzle: 0, interactT: 0, emote: 0,
    };
    computeStats(p);
    return p;
  }
  function curWeapon(p) { return p.weapons[p.slot] || p.weapons[0]; }
  function abilityMods(p) { return p.abilityT > 0 && p.char.ability && p.char.ability.activeMods ? p.char.ability.activeMods : null; }

  // movement (shared by host sim and guest prediction): uses only p state + input
  function movePlayer(p, inp, dt) {
    const am = abilityMods(p);
    { const ct = tileAt(p.x, p.y); if (ct === T.WALL || ct === T.PILLAR || ct === T.CRATE || ct === T.BARREL || (ct === T.DOOR && G.room.locked)) { if (p.safeX || p.safeY) { p.x = p.safeX; p.y = p.safeY; } else unstickFromDoor(p, G.room); } }
    if (p.dashCd > 0) p.dashCd -= dt;
    if (p.dashI > 0) p.dashI -= dt;
    if (p.downed) {
      const sp = 30; p.vx = inp.mx * sp; p.vy = inp.my * sp;
      moveBody(p, p.vx * dt, 0, 5, false); moveBody(p, 0, p.vy * dt, 5, false); p.dashT = 0; return;
    }
    if ((inp.btn & BTN.DASH) && p.dashCd <= 0 && p.dashT <= 0) {
      let dx = inp.mx, dy = inp.my; const l = Math.hypot(dx, dy);
      if (l < 0.2) { dx = Math.cos(dq8(inp.aim)); dy = Math.sin(dq8(inp.aim)); } else { dx /= l; dy /= l; }
      p.dvx = dx * 450; p.dvy = dy * 450; p.dashT = 0.16; p.dashI = 0.24; p.dashCd = 0.9 * p.st.dashCdMul;
      p.justDashed = true;
    }
    if (p.dashT > 0) {
      p.dashT -= dt; moveBody(p, p.dvx * dt, 0, 5, true); moveBody(p, 0, p.dvy * dt, 5, true);
      p.vx = p.dvx * 0.4; p.vy = p.dvy * 0.4;
      if (p.dashT <= 0 && tileAt(p.x, p.y) === T.PIT) { p.x = p.safeX; p.y = p.safeY; p.fellInPit = true; }
      return;
    }
    const w = curWeapon(p);
    let speed = 120 * p.st.moveMul * (am && am.moveMul ? am.moveMul : 1);
    if ((inp.btn & BTN.FIRE) && w.def.moveMul !== 1) speed *= w.def.moveMul;
    if (tileAt(p.x, p.y) === T.WATER) speed *= 0.7;
    const tx = inp.mx * speed, ty = inp.my * speed;
    const moving = inp.mx !== 0 || inp.my !== 0;
    const rate = (moving ? speed / 0.06 : speed / 0.08) * dt;
    const dvx = tx - p.vx, dvy = ty - p.vy, dl = Math.hypot(dvx, dvy);
    if (dl <= rate) { p.vx = tx; p.vy = ty; } else { p.vx += dvx / dl * rate; p.vy += dvy / dl * rate; }
    const hit = moveBody(p, p.vx * dt, 0, 5, false); if (hit & 1) p.vx = 0;
    const hit2 = moveBody(p, 0, p.vy * dt, 5, false); if (hit2 & 2) p.vy = 0;
    const t = tileAt(p.x, p.y); if (t === T.FLOOR || t === T.WATER) { p.safeX = p.x; p.safeY = p.y; }
  }
  function playerAimUpdate(p, inp) {
    const a = dq8(inp.aim);
    p.firing = !!(inp.btn & BTN.FIRE) && !p.downed;
    p.aim = a;
    if (Math.abs(Math.cos(a)) > 0.2) p.flip = Math.cos(a) < 0;
  }

  // ---------- weapons ----------
  function fireRate(p, w) { const am = abilityMods(p); let r = w.def.rate * p.st.rateMul * (am && am.rateMul ? am.rateMul : 1); if (w.def.spinUp) r *= 0.25 + 0.75 * Math.min(1, w.spin / w.def.spinUp); return r; }
  // per tick weapon logic. real = spawns damaging bullets (host/solo), else cosmetic only
  function updateWeapon(p, inp, real, dt) {
    const w = curWeapon(p), d = w.def;
    if (w.cd > 0) w.cd -= dt;
    const want = p.firing;
    w.beamOn = false;
    if (d.spinUp) w.spin = want ? Math.min(d.spinUp, w.spin + dt) : Math.max(0, w.spin - dt * 2);
    const am = abilityMods(p);
    const hasAmmo = w.ammo > 0 || (am && am.noAmmo) || !real;
    // burst continuation
    if (w.burst > 0) { w.burstT -= dt; if (w.burstT <= 0) { w.burst--; w.burstT = d.burst.gap; shoot(p, w, p.aim, real); } return; }
    // beam (continuous or charged with duration)
    if (d.beam) {
      if (w.beamDur > 0) { w.beamDur -= dt; beamTick(p, w, real, dt); return; }
      if (d.charge) {
        if (want && !hasAmmo) { outOfAmmo(p, real); return; }
        if (want && hasAmmo && w.cd <= 0) { w.charge += dt; if (w.charge >= d.charge) { w.charge = 0; w.beamT = 0; w.beamDur = d.beam.dur || 0.5; w.cd = 1 / fireRate(p, w); useAmmo(p, w, real); sfx(d.sfx || 'shot_beam', 1); kick(p, d); } }
        else w.charge = 0;
        return;
      }
      if (want && hasAmmo) beamTick(p, w, real, dt);
      else if (want) outOfAmmo(p, real);
      return;
    }
    if (d.charge) {
      if (want && !hasAmmo) { outOfAmmo(p, real); return; }
      if (want && hasAmmo && w.cd <= 0) { w.charge += dt; if (w.charge >= d.charge) { w.charge = 0; w.cd = 1 / fireRate(p, w); shoot(p, w, p.aim, real); useAmmo(p, w, real); } }
      else if (!want) w.charge = 0;
      return;
    }
    if (want && w.cd <= 0) {
      if (!hasAmmo) { outOfAmmo(p, real); return; }
      w.cd = Math.max(0, w.cd) + 1 / fireRate(p, w);
      shoot(p, w, p.aim, real); useAmmo(p, w, real);
      if (d.burst && d.burst.n > 1) { w.burst = d.burst.n - 1; w.burstT = d.burst.gap; }
    }
  }
  function outOfAmmo(p, real) { if (real && p.slot !== 0) { p.slot = 0; curWeapon(p).charge = 0; toast(p.local ? 'Out of ammo' : '', 0); invChanged(p); } }
  function useAmmo(p, w, real) { const am = abilityMods(p); if (w.ammo !== Infinity && !(am && am.noAmmo)) w.ammo = Math.max(0, w.ammo - 1); }
  function kick(p, d) { if (p.local) { addTrauma(d.shake * 0.05); camKick(p.aim, 1 + d.shake * 1.3); } }
  // camera recoil (visual only; render decays it)
  function camKick(ang, px) { if (!settings.shake) return; G.kickX = clamp(G.kickX - Math.cos(ang) * px, -6, 6); G.kickY = clamp(G.kickY - Math.sin(ang) * px, -6, 6); }
  // freeze frame on big moments. Solo only: online the host's clock must keep ticking for the partner.
  function hitStop(s) { if (G.role === 'solo' && !G.duel) G.hitstop = Math.min(0.14, Math.max(G.hitstop || 0, s)); }
  // muzzle glow + ejected casing (visual only, culled off screen)
  function shotFx(p, d, ang) {
    const mx = p.x + Math.cos(ang) * 11, my = p.y - 1 + Math.sin(ang) * 11;
    if (mx < G.cam.x - 20 || mx > G.cam.x + VW + 20 || my < G.cam.y - 20 || my > G.cam.y + VH + 20) return;
    spawnParticle(mx, my, 0, 0, 0.07, 3 + Math.min(4, d.shake * 1.5), d.bullet && d.bullet.color || '#ffe9a8', 0, 0, 2);
    const snd = d.sfx || '';
    if (snd === 'shot_launcher' || snd === 'shot_beam' || snd === 'coin' || d.beam || settings.quality === 'low') return;
    const side = Math.cos(ang) >= 0 ? -1 : 1, pa = ang + side * Math.PI / 2;
    const c = spawnParticle(p.x + Math.cos(ang) * 3, p.y + Math.sin(ang) * 3, Math.cos(pa) * (35 + Math.random() * 25) - Math.cos(ang) * 18, Math.sin(pa) * (35 + Math.random() * 25) - Math.sin(ang) * 18, 0.9 + Math.random() * 0.3, snd === 'shot_shotgun' ? 2 : 1, snd === 'shot_shotgun' ? '#e0503a' : '#f0c25a', 0, 1.5, 7, 70 + Math.random() * 40, 3);
    if (c) c.ref = null;
  }
  // floating damage numbers; hits on the same enemy within a moment merge into one number
  function dmgNum(e, dmg, owner, kill) {
    if (!settings.dmgNums || dmg <= 0 || G.duel) return;
    const mine = owner === G.me;
    let q = e.dnP;
    if (q && q.alive && q.kind === 8 && q.ref === e && q.max - q.life < 0.3 && G.frame - q.ang < 75) { q.r2 += dmg; q.life = q.max - 0.02; q.size = kill ? 1.6 : 1.25; q.x = e.x; q.y = e.y - e.r - 3; q.vy = -24; if (kill) q.color = '#ffd34d'; return; }
    if (e.x < G.cam.x - 10 || e.x > G.cam.x + VW + 10 || e.y < G.cam.y - 10 || e.y > G.cam.y + VH + 10) return;
    q = spawnParticle(e.x + (Math.random() - 0.5) * 6, e.y - e.r - 3, (Math.random() - 0.5) * 24, -34, 0.75, kill ? 1.6 : 1.25, kill ? '#ffd34d' : mine ? '#ffffff' : '#9fdcff', 0, 3.5, 8, G.frame, dmg);
    if (q) { q.ref = e; e.dnP = q; }
  }
  const scratchHits = [];
  function shoot(p, w, ang, real) {
    const d = w.def;
    p.muzzle = 3; p.shotCount++;
    if (real) p.shots[d.id] = (p.shots[d.id] || 0) + 1;
    sfx(d.sfx, p.idx === G.me ? 0.8 : 0.35, (p.x - G.cam.x - VW / 2) / VW);
    if (p.local) { addTrauma(d.shake * 0.04); camKick(ang, 0.6 + d.shake * 1.1); }
    if (d.melee) { meleeSwing(p, w, ang, real); return; }
    shotFx(p, d, ang);
    const n = d.proj, spread = d.spread * Math.PI / 180;
    for (let i = 0; i < n; i++) {
      let a = ang;
      if (n > 1) a += (i / (n - 1) - 0.5) * spread + (Math.random() - 0.5) * spread * 0.15;
      else a += (Math.random() - 0.5) * spread;
      spawnPB(p, w, a, real);
    }
    if (real && d.onFire) { try { d.onFire(api, p, ang); } catch (e) { console.warn(e); } }
    if (real) for (const id of p.relics) { const h = reg.items[id] && reg.items[id].hooks; if (h && h.onFire) try { h.onFire(api, p, ang); } catch (e) { console.warn(e); } }
  }
  function spawnPB(p, w, a, real) {
    const d = w.def, b = allocRing(PB); if (!b) return null;
    const bb = d.bullet, st = p.st;
    const spd = d.speed * (0.96 + Math.random() * 0.08);
    b.x = p.x + Math.cos(a) * 9; b.y = p.y - 2 + Math.sin(a) * 9; b.vx = Math.cos(a) * spd; b.vy = Math.sin(a) * spd;
    b.life = d.range / d.speed; b.size = (bb.r || 3) * st.projSizeMul; b.r = b.size;
    b.dmg = d.dmg * st.dmgMul * (p.bot ? 0.7 : 1) * bracelet(p); b.owner = p.idx; b.pierce = d.pierce + st.pierce; b.bounce = d.bounce + st.bounce; b.homing = (d.homing + st.homing) * Math.PI / 180;
    b.splash = d.splash; b.lob = d.lob ? (d.lobDist || 140) : 0; b.dist = 0; b.mine = d.mine || null; b.armT = 0; b.status = d.status; b.shape = bb.shape || 'orb';
    b.color = bb.color || p.color; b.w = d; b.real = real; b.nh = 0; b.falloff = d.falloff; b.ghost = !!d.ghost; b.grow = bb.grow || 0; b.spin = 0; b.z = 0; b.ang = a; b.fresh = !b.lob; b.ox = p.x; b.oy = p.y - 2;
    if (b.lob && p.lockId) { const t = enemyByNet(p.lockId); if (t) b.lob = clamp(Math.hypot(t.x - p.x, t.y - p.y), 40, 220); }
    if (b.mine) { const max = b.mine.max || 6; let n = 0, old = null; for (let i = 0; i < PB.length; i++) { const q = PB[i]; if (q.alive && q.mine && q !== b && q.owner === b.owner) { n++; if (!old || q.life < old.life) old = q; } } if (n >= max && old) pbEnd(old, true); }
    return b;
  }
  function bracelet(p) { if (p.relics.indexOf('bracelet') < 0) return 1; const o = partnerOf(p); if (!o) return 1.05; return Math.hypot(o.x - p.x, o.y - p.y) < 120 ? 1.15 : 1; }
  function meleeSwing(p, w, ang, real) {
    const m = w.def.melee, arc = m.arc * Math.PI / 180, r = m.r;
    spawnParticle(p.x, p.y, 0, 0, 0.14, r, p.color, 0, 0, 5, ang, arc);
    sfx('melee_swish', 0.8);
    // delete enemy bullets in arc (both sides; guest does it locally on its own timeline)
    if (m.reflect !== false) for (let i = 0; i < EB.length; i++) {
      const b = EB[i]; if (!b.alive) continue; const dx = b.x - p.x, dy = b.y - p.y; const dd = Math.hypot(dx, dy);
      if (dd < r + 4 && (arc >= TAU - 0.01 || Math.abs(angDiff(ang, Math.atan2(dy, dx))) < arc / 2)) { b.alive = false; spawnSpark(b.x, b.y, '#ffffff', 3); }
    }
    if (!real) return;
    const dmg = w.def.dmg * p.st.dmgMul * bracelet(p) * (p.bot ? 0.7 : 1);
    for (let i = 0; i < EN.length; i++) {
      const e = EN[i]; if (!e.alive || e.spawnT > 0 || e.state === 4) continue;
      const dx = e.x - p.x, dy = e.y - p.y, dd = Math.hypot(dx, dy);
      if (dd < r + e.r && (arc >= TAU - 0.01 || Math.abs(angDiff(ang, Math.atan2(dy, dx))) < arc / 2 + 0.2)) {
        const kn = (w.def.knock || 20) / Math.max(1, dd);
        damageEnemy(e, dmg, p.idx, dx * kn, dy * kn, w.def);
      }
    }
    crateHitsArc(p.x, p.y, r, ang, arc, dmg);
  }
  function beamTick(p, w, real, dt) {
    const d = w.def, bm = d.beam; w.beamOn = true; w.beamAng = p.aim;
    const ca = Math.cos(p.aim), sa = Math.sin(p.aim);
    // raycast against walls
    let len = 0; const step = 4; const pierceAll = bm.pierce || d.pierce >= 99;
    let hitE = null;
    while (len < bm.len) {
      len += step; const x = p.x + ca * len, y = p.y - 2 + sa * len;
      if (!bm.ghost && solidBullet(x, y)) break;
      if (!pierceAll && !hitE) { const e = queryHash(x, y, beamProbe, x, y); if (e) { hitE = e; break; } }
    }
    w.beamLen = len;
    if (bm.clears) clearBulletsLine(p.x, p.y, ca, sa, len, (bm.w || 4) + 4);
    w.beamT -= dt;
    if (w.beamT > 0) return;
    w.beamT = bm.tick || 0.1;
    if (!real) return;
    const am = abilityMods(p);
    if (w.ammo !== Infinity && !(am && am.noAmmo) && !w.beamDur) { if (w.ammo <= 0) return; w.ammo--; }
    const dmg = d.dmg * p.st.dmgMul * bracelet(p) * (p.bot ? 0.7 : 1);
    if (pierceAll) {
      for (let i = 0; i < EN.length; i++) { const e = EN[i]; if (!e.alive || e.spawnT > 0) continue; const ex = e.x - p.x, ey = e.y - p.y; const along = ex * ca + ey * sa; if (along < 0 || along > len) continue; const perp = Math.abs(-ex * sa + ey * ca); if (perp < e.r + (bm.w || 4) / 2) damageEnemy(e, dmg, p.idx, ca * 4, sa * 4, d); }
    } else if (hitE) {
      damageEnemy(hitE, dmg, p.idx, ca * 2, sa * 2, d);
      let prev = hitE; for (let c = 0; c < (bm.chain || 0); c++) { const n2 = nearestEnemy(prev.x, prev.y, 48, prev.netId); if (!n2 || n2 === hitE) break; damageEnemy(n2, dmg, p.idx, 0, 0, d); spawnParticle(prev.x, prev.y, n2.x, n2.y, 0.12, 1, '#9ff6ff', 0, 0, 6, 0, 0); prev = n2; }
    }
  }
  function beamProbe(e, x, y) { if (!e.alive || e.spawnT > 0 || e.state === 4) return null; const dx = e.x - x, dy = e.y - y; return dx * dx + dy * dy < (e.r + 2) * (e.r + 2) ? e : null; }

  // ---------- player bullets ----------
  function pbHitProbe(e, b) {
    if (!e.alive || e.spawnT > 0 || e.state === 4) return null;
    for (let i = 0; i < b.nh; i++) if (b.hits[i] === e.netId) return null;
    const dx = e.x - b.x, dy = e.y - b.y, rr = e.r + b.r;
    return dx * dx + dy * dy < rr * rr ? e : null;
  }
  function updatePB(dt) {
    for (let i = 0; i < PB.length; i++) {
      const b = PB[i]; if (!b.alive) continue;
      b.life -= dt; if (b.life <= 0) { pbEnd(b, false); continue; }
      if (b.mine) { // armed mine waiting
        if (b.dist >= b.lob) { b.armT += dt; if (b.armT > b.mine.arm) { const e = nearestEnemy(b.x, b.y, b.mine.trigger || 24, -1); if (e) pbEnd(b, true); } continue; }
      }
      if (b.homing) { const e = nearestEnemy(b.x, b.y, 160, -1); if (e) { const a = Math.atan2(b.vy, b.vx), ta = Math.atan2(e.y - b.y, e.x - b.x), sp = Math.hypot(b.vx, b.vy); const na = a + clamp(angDiff(a, ta), -b.homing * dt, b.homing * dt); b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp; } }
      if (b.grow) b.r += b.grow * dt;
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      b.dist += Math.hypot(b.vx, b.vy) * dt;
      if (b.lob) { b.z = Math.sin(Math.min(1, b.dist / b.lob) * Math.PI) * 18; if (b.dist >= b.lob) { b.x = nx; b.y = ny; if (b.mine) { b.vx = 0; b.vy = 0; b.life = 20; continue; } pbEnd(b, true); continue; } }
      if (G.duel && zoneBlocks(nx, ny, b.r)) { spawnSpark(b.x, b.y, b.color, 3); pbEnd(b, true); continue; }
      if (!b.ghost && solidBullet(nx, ny)) {
        if (b.real) hitTile(nx, ny, b.dmg);
        if (b.bounce > 0) {
          b.bounce--;
          if (solidBullet(nx, b.y)) b.vx = -b.vx; if (solidBullet(b.x, ny)) b.vy = -b.vy;
          if (b.w && b.w.bullet.shape === 'duck') sfx('duck_squeak', 0.5);
          continue;
        }
        spawnSpark(b.x, b.y, b.color, 3); pbEnd(b, true); continue;
      }
      b.x = nx; b.y = ny; b.spin += dt * 12;
      if (b.lob && b.z > 6) continue; // in the air
      if (G.duel && duelHit(b)) continue;
      let e = null;
      if (b.fresh) { // point blank: sweep from the diver to the muzzle so hugging enemies still get hit
        b.fresh = false; const ex = b.x, ey = b.y;
        for (let k = 0; k < 3 && !e; k++) { b.x = b.ox + (ex - b.ox) * k / 3; b.y = b.oy + (ey - b.oy) * k / 3; e = queryHash(b.x, b.y, pbHitProbe, b); }
        if (!e) { b.x = ex; b.y = ey; }
      }
      if (!e) e = queryHash(b.x, b.y, pbHitProbe, b);
      if (e) {
        // warden style frontal shield
        if (e.def.shield && e.state !== 2 && e.state !== 1) { const fa = e.aim, ba = Math.atan2(-b.vy, -b.vx); if (Math.abs(angDiff(fa, ba)) < 1.0) { spawnSpark(b.x, b.y, '#9ff6ff', 4); sfx('clank', 0.4); if (b.splash) pbEnd(b, true); else b.alive = false; continue; } }
        if (b.real) {
          let dmg = b.dmg; if (b.falloff && b.dist > b.falloff.after) dmg *= b.falloff.mul;
          const sp = Math.hypot(b.vx, b.vy) || 1;
          damageEnemy(e, dmg, b.owner, b.vx / sp * (b.w.knock || 3), b.vy / sp * (b.w.knock || 3), b.w);
          if (b.status) applyStatus(e, b.status);
          if (b.w.onHit) { try { b.w.onHit(api, b, e); } catch (er) { console.warn(er); } }
        } else { e.flash = Math.max(e.flash, 2); if (b.owner === G.me) dmgNum(e, b.dmg, b.owner, false); }
        spawnSpark(b.x, b.y, b.color, 4);
        if (b.mine || b.lob) { pbEnd(b, true); continue; }
        if (b.pierce > 0) { b.pierce--; if (b.nh < 6) b.hits[b.nh++] = e.netId; continue; }
        if (b.splash) { pbEnd(b, true); continue; }
        b.alive = false;
      }
    }
  }
  function pbEnd(b, explode) {
    b.alive = false;
    if (explode && b.splash) {
      spawnBoom(b.x, b.y, b.splash.r, b.color);
      if (b.real) { const dmg = b.splash.dmg * (b.dmg / Math.max(1, b.w.dmg)); for (let i = 0; i < EN.length; i++) { const e = EN[i]; if (!e.alive || e.spawnT > 0) continue; const dx = e.x - b.x, dy = e.y - b.y, d = Math.hypot(dx, dy); if (d < b.splash.r + e.r) damageEnemy(e, dmg, b.owner, dx / (d || 1) * 6, dy / (d || 1) * 6, b.w); } crateHitsRadius(b.x, b.y, b.splash.r, dmg); }
    }
  }
  function applyStatus(e, s) {
    if (s.burn) { e.burnT = s.burn.t; e.burnDps = s.burn.dps; }
    if (s.slow) { e.slowT = s.slow.t || 1; e.slowMul = s.slow.mul; }
    if (s.trap && e.def.r <= 8 && !e.def.isBoss) e.trapT = s.trap;
  }
  function hitTile(x, y, dmg) {
    const r = G.room, i = Math.floor(x / 16), j = Math.floor(y / 16); if (i < 0 || j < 0 || i >= r.tw || j >= r.th) return;
    const k = j * r.tw + i, t = r.tiles[k]; if (t !== T.CRATE && t !== T.BARREL) return;
    r.hp[k] -= dmg; if (r.hp[k] > 0) { spawnSpark(x, y, '#c8a06a', 2); return; }
    breakTile(i, j, true);
  }
  function breakTile(i, j, auth) {
    const r = G.room, k = j * r.tw + i, t = r.tiles[k]; if (t !== T.CRATE && t !== T.BARREL) return;
    r.tiles[k] = T.FLOOR; const x = i * 16 + 8, y = j * 16 + 8;
    if (t === T.CRATE) { sfx('crate_break', 0.8); for (let n = 0; n < 10; n++) spawnParticle(x, y, (Math.random() - 0.5) * 120, (Math.random() - 0.7) * 120, 0.5, 2, n & 1 ? '#a8693f' : '#6e4520', 300, 2, 0, 0, 0); }
    else { spawnBoom(x, y, 40, '#ff9a3c'); if (auth) for (const e of EN) if (e.alive && e.spawnT <= 0 && Math.hypot(e.x - x, e.y - y) < 40 + e.r) damageEnemy(e, 40, -1, 0, 0, null); }
    if (auth && isAuth()) { emitEv('tile', i, j); if (t === T.CRATE && G.hostRng() < 0.35) spawnPickup('scrap', null, x, y, -1, 0, 1 + ((G.hostRng() * 3) | 0)); }
  }
  function crateHitsRadius(x, y, r, dmg) { const R = G.room; for (let j = Math.max(0, Math.floor((y - r) / 16)); j <= Math.min(R.th - 1, Math.floor((y + r) / 16)); j++) for (let i = Math.max(0, Math.floor((x - r) / 16)); i <= Math.min(R.tw - 1, Math.floor((x + r) / 16)); i++) { const t = R.tiles[j * R.tw + i]; if ((t === T.CRATE || t === T.BARREL) && Math.hypot(i * 16 + 8 - x, j * 16 + 8 - y) < r + 8) hitTile(i * 16 + 8, j * 16 + 8, dmg); } }
  function crateHitsArc(x, y, r, ang, arc, dmg) { crateHitsRadius(x + Math.cos(ang) * r * 0.5, y + Math.sin(ang) * r * 0.5, r * 0.6, dmg); }

  // ---------- enemy bullets + emitters ----------
  function spawnEB(x, y, ang, spd, kind, o, mul) {
    const b = allocRing(EB); if (!b) return null;
    b.x = x; b.y = y; b.ang = ang; b.spd = spd * (mul || 1); b.vx = Math.cos(ang) * b.spd; b.vy = Math.sin(ang) * b.spd;
    b.kind = kind; b.r = BULLET_R[kind]; b.accel = 0; b.turn = 0; b.home = 0; b.life = 6; b.wobA = 0; b.wobF = 0; b.t = 0; b.dmg = 1; b.color = G.floor && G.floor.def ? G.floor.def.palette.bullet : '#ff5a7a';
    if (o) { if (o.accel) b.accel = o.accel; if (o.turn) b.turn = o.turn * Math.PI / 180; if (o.home) b.home = o.home * Math.PI / 180; if (o.life) b.life = o.life; if (o.wobble) { b.wobA = o.wobble; b.wobF = o.wobbleFreq || 4; } if (o.color) b.color = o.color; if (o.dmg) b.dmg = o.dmg; if (o.r) b.r = o.r; }
    return b;
  }
  function stepEB(b, dt) {
    b.t += dt; b.life -= dt;
    if (b.accel) { b.spd = Math.max(10, b.spd + b.accel * dt); }
    if (b.turn) b.ang += b.turn * dt;
    if (b.home) { const p = nearestPlayer(b.x, b.y); if (p) { const ta = Math.atan2(p.y - b.y, p.x - b.x); b.ang += clamp(angDiff(b.ang, ta), -b.home * dt, b.home * dt); } }
    let vx = Math.cos(b.ang) * b.spd, vy = Math.sin(b.ang) * b.spd;
    if (b.wobA) { const w = b.wobA * b.wobF * Math.cos(b.t * b.wobF); vx += -Math.sin(b.ang) * w; vy += Math.cos(b.ang) * w; }
    b.vx = vx; b.vy = vy; b.x += vx * dt; b.y += vy * dt;
  }
  function updateEB(dt) {
    const guest = G.role === 'guest';
    for (let i = 0; i < EB.length; i++) {
      const b = EB[i]; if (!b.alive) continue;
      stepEB(b, dt);
      if (b.life <= 0) { b.alive = false; continue; }
      if (solidBullet(b.x, b.y) || zoneBlocks(b.x, b.y, b.r)) { b.alive = false; spawnSpark(b.x, b.y, b.color, 3); continue; }
      // vs players
      for (let k = 0; k < G.players.length; k++) {
        const p = G.players[k]; if (!p || p.downed) continue;
        const victim = guest ? (k === G.me) : !p.remote;
        if (!victim) { // cosmetic: absorb on remote player when they are visibly vulnerable
          if (guest && p.iframes <= 0 && p.dashI <= 0 && !p.downed) { const dx = p.x - b.x, dy = p.y - 2 - b.y; if (dx * dx + dy * dy < (b.r + 4) * (b.r + 4)) { /* leave it to the owner; hits are victim-side */ } }
          continue;
        }
        const dx = p.x - b.x, dy = p.y - 2 - b.y, rr = b.r + 4;
        if (dx * dx + dy * dy < rr * rr) { G.lastHitSrc = b.srcName || 'bullet'; if (hurtPlayer(p, b.dmg, 0)) { b.alive = false; spawnSpark(b.x, b.y, b.color, 6); } break; }
      }
    }
  }
  function nearestPlayer(x, y) { let best = null, bd = 1e18; for (const p of G.players) { if (!p || p.downed) continue; const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p; } } return best; }
  function startEmitter(pat, x, y, ang, seed, tick0, src, id) {
    const em = alloc(EM); if (!em) return null;
    em.pat = pat; em.x = x; em.y = y; em.ang = ang; em.seed = seed; em.rs = seed | 0 || 1; em.tick0 = tick0; em.v = 0; em.nextTick = tick0; em.src = src; em.id = id || 0;
    em.mul = G.floor && G.floor.def ? G.floor.def.bulletMul || 1 : 1;
    const se = src ? enemyByNet(src) : null; em.srcName = se ? se.def.id + (se.def.isBoss && se.curAtk ? ':' + (se.curAtk.pattern || (se.curAtk.laser ? 'laser' : se.curAtk.move)) + ':p' + se.phase : '') : pat.id;
    return em;
  }
  const emitScratch = { em: null, late: 0 };
  function emitFn(x, y, ang, speed, bullet, opts) {
    const b = spawnEB(x, y, ang, speed, BULLET_KIND[bullet] != null ? BULLET_KIND[bullet] : 0, opts, emitScratch.em.mul);
    if (b) b.srcName = emitScratch.em.srcName;
    if (b && emitScratch.em.pat.color && !(opts && opts.color)) b.color = emitScratch.em.pat.color;
    if (b && emitScratch.late > 0) for (let k = 0; k < emitScratch.late; k++) stepEB(b, DT);
    return b;
  }
  function fireVolley(em, v, late) {
    const P = em.pat, kind = BULLET_KIND[P.bullet] || 0, base = em.ang + (P.rotate * v + P.offset) * Math.PI / 180;
    emitScratch.em = em; emitScratch.late = late;
    const o = (P.accel || P.turn || P.wobble || P.life !== 4 || P.dmg !== 1 || P.home) ? P : null;
    const optsFor = o ? { accel: P.accel, turn: P.turn, home: P.kind === 'homing' ? (P.turn || 90) : P.home, life: P.life, wobble: P.wobble, wobbleFreq: P.wobbleFreq, dmg: P.dmg } : null;
    if (optsFor && P.kind === 'homing') optsFor.turn = 0;
    switch (P.kind) {
      case 'ring': {
        const n = P.n, step = TAU / n, gap = P.gapAt != null ? em.ang + P.gapAt * Math.PI / 180 : null;
        for (let i = 0; i < n; i++) { const a = base + i * step; if (gap != null && Math.abs(angDiff(a, gap)) < (P.gapSize / 2) * step + 0.001) continue; emitFn(em.x, em.y, a, P.speed, P.bullet, optsFor); }
        break;
      }
      case 'spiral': { for (let i = 0; i < P.n; i++) emitFn(em.x, em.y, base + i * TAU / P.n, P.speed, P.bullet, optsFor); break; }
      case 'line': { for (let i = 0; i < P.n; i++) emitFn(em.x, em.y, base, P.speed + i * (P.speedStep || 20), P.bullet, optsFor); break; }
      case 'scatter': { const arc = P.arc * Math.PI / 180; for (let i = 0; i < P.n; i++) emitFn(em.x, em.y, base + (em.rnd() - 0.5) * arc, P.speed * (0.75 + em.rnd() * 0.5), P.bullet, optsFor); break; }
      case 'custom': { try { P.fn(api, em, em.rnd, emitFn, v); } catch (e) { console.warn(e); } break; }
      default: { // aimed, burst, wave, homing
        const n = P.n, arc = P.arc * Math.PI / 180;
        for (let i = 0; i < n; i++) emitFn(em.x, em.y, n > 1 ? base + (i / (n - 1) - 0.5) * arc : base, P.speed, P.bullet, optsFor);
      }
    }
  }
  function updateEmitters(nowTick) {
    for (let i = 0; i < EM.length; i++) {
      const em = EM[i]; if (!em.alive) continue;
      let guard = 0;
      while (em.alive && em.nextTick <= nowTick && guard++ < 50) {
        fireVolley(em, em.v, Math.max(0, nowTick - em.nextTick));
        em.v++;
        if (em.v >= em.pat.count) { em.alive = false; break; }
        em.nextTick = em.tick0 + Math.round(em.v * em.pat.interval * 60);
      }
    }
  }
  // host: emit a pattern (network-replicated as an emitter record)
  function emitPattern(patId, x, y, ang, src) {
    const pat = typeof patId === 'string' ? reg.patterns[patId] : patId; if (!pat) return;
    const seed = (G.hostRng() * 2147483647) | 0, id = G.nextEmId = (G.nextEmId % 60000) + 1;
    startEmitter(pat, x, y, ang, seed, G.tick, src || 0, id);
    if (G.role === 'host' && BW.net) BW.net.queueEmitter(id, G.tick, src || 0, pat.idx, x, y, ang, seed);
    if (src) sfx('enemy_shot', 0.35);
  }
  function clearBullets(x, y, r) { if (r <= 0) for (let i = 0; i < EM.length; i++) EM[i].alive = false; for (let i = 0; i < EB.length; i++) { const b = EB[i]; if (b.alive && (r <= 0 || (b.x - x) ** 2 + (b.y - y) ** 2 < r * r)) { b.alive = false; if (r > 0 && r < 400) spawnSpark(b.x, b.y, '#ffffff', 2); } } }
  function clearBulletsLine(x, y, ca, sa, len, w) { for (let i = 0; i < EB.length; i++) { const b = EB[i]; if (!b.alive) continue; const ex = b.x - x, ey = b.y - y, al = ex * ca + ey * sa; if (al < 0 || al > len) continue; if (Math.abs(-ex * sa + ey * ca) < w) b.alive = false; } }
  // host-side clear that also replicates
  function clearBulletsNet(x, y, r) { clearBullets(x, y, r); if (G.role === 'host') emitEv('bc', G.tick, Math.round(x), Math.round(y), Math.round(r)); }

  // zones (Bulkhead walls etc.)
  function spawnZone(kind, x, y, ang, len, life, owner) {
    const z = alloc(ZN); if (!z) return null;
    z.kind = kind; z.x = x; z.y = y; z.ang = ang; z.len = len; z.life = life; z.max = life; z.owner = owner;
    const ca = Math.cos(ang + Math.PI / 2), sa = Math.sin(ang + Math.PI / 2);
    z.ax = x - ca * len / 2; z.ay = y - sa * len / 2; z.bx = x + ca * len / 2; z.by = y + sa * len / 2;
    return z;
  }
  function zoneBlocks(x, y, r) {
    for (let i = 0; i < ZN.length; i++) {
      const z = ZN[i]; if (!z.alive || z.kind !== 'wall') continue;
      const dx = z.bx - z.ax, dy = z.by - z.ay, l2 = dx * dx + dy * dy; let t = ((x - z.ax) * dx + (y - z.ay) * dy) / l2; t = clamp(t, 0, 1);
      const px = z.ax + dx * t - x, py = z.ay + dy * t - y; if (px * px + py * py < (r + 3) * (r + 3)) return true;
    }
    return false;
  }
  function endMarker(kind, owner) { for (let i = 0; i < ZN.length; i++) { const z = ZN[i]; if (z.alive && z.kind === kind && z.owner === (owner || 0)) z.alive = false; } }
  function updateZones(dt) { for (const z of ZN) if (z.alive) { z.life -= dt; if (z.life <= 0) z.alive = false; } }

  // ---------- particles / fx ----------
  function spawnParticle(x, y, vx, vy, life, size, color, grav, drag, kind, ang, r2) {
    const p = allocRing(PT); if (!p) return null;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.max = life; p.size = size; p.color = color; p.grav = grav || 0; p.drag = drag || 0; p.kind = kind || 0; p.ang = ang || 0; p.r2 = r2 || 0;
    return p;
  }
  function spawnSpark(x, y, color, n) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = 40 + Math.random() * 90; spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.12 + Math.random() * 0.15, 1 + (Math.random() < 0.3 ? 1 : 0), color, 0, 4); } }
  function spawnBoom(x, y, r, color) {
    spawnParticle(x, y, 0, 0, 0.3, r, '#ffffff', 0, 0, 1);
    spawnParticle(x, y, 0, 0, 0.45, r * 0.9, color || '#ff9a3c', 0, 0, 2);
    for (let i = 0; i < 16; i++) { const a = Math.random() * TAU, s = 60 + Math.random() * r * 3; spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.3 + Math.random() * 0.3, 2, i & 1 ? '#ffd34d' : (color || '#ff9a3c'), 0, 3); }
    sfx('explosion', 0.7); addTrauma(0.3);
  }
  function fx(name, x, y, color) {
    switch (name) {
      case 'pop': case 'ink': {
        const c = color || (name === 'ink' ? '#3a2a80' : '#ffffff');
        spawnParticle(x, y, 0, 0, 0.25, 10, '#ffffff', 0, 0, 1);
        for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, s = 30 + Math.random() * 110; spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.3 + Math.random() * 0.4, 2, i % 3 ? c : '#ffffff', 0, 3); }
        break;
      }
      case 'boom': spawnBoom(x, y, 40, color); break;
      case 'heal': for (let i = 0; i < 10; i++) spawnParticle(x + (Math.random() - 0.5) * 14, y + (Math.random() - 0.5) * 10, 0, -30 - Math.random() * 30, 0.6, 2, '#7dff9a', 0, 1); break;
      case 'shimmer': for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; spawnParticle(x + Math.cos(a) * 14, y + Math.sin(a) * 14, -Math.cos(a) * 30, -Math.sin(a) * 30, 0.5, 1, color || '#c9a2ff', 0, 1); } break;
      case 'ring': spawnParticle(x, y, 0, 0, 0.4, 30, color || '#ffffff', 0, 0, 1); break;
      case 'dust': for (let i = 0; i < 6; i++) spawnParticle(x + (Math.random() - 0.5) * 8, y + 4, (Math.random() - 0.5) * 40, -10 - Math.random() * 20, 0.35, 2, '#8a94a6', 0, 3); break;
      case 'bubbles': for (let i = 0; i < 6; i++) spawnParticle(x + (Math.random() - 0.5) * 10, y, (Math.random() - 0.5) * 10, -20 - Math.random() * 30, 1 + Math.random(), 1.5, '#bfefff', -10, 0.5, 3); break;
      default: spawnSpark(x, y, color || '#ffffff', 8);
    }
  }
  function updateParticles(dt) {
    for (let i = 0; i < PT.length; i++) {
      const p = PT[i]; if (!p.alive) continue;
      p.life -= dt; if (p.life <= 0) { p.alive = false; continue; }
      if (p.kind === 6) continue;
      if (p.kind === 7) { // casing: fake height in ang (z velocity) and r2 (z), bounces on the floor
        p.ang -= 420 * dt; p.r2 += p.ang * dt; if (p.r2 <= 0) { p.r2 = 0; p.ang = -p.ang * 0.35; p.vx *= 0.5; p.vy *= 0.5; if (p.ang < 12) p.ang = 0; }
        if (p.r2 === 0 && p.ang === 0) { p.vx *= 0.85; p.vy *= 0.85; }
        p.x += p.vx * dt; p.y += p.vy * dt; continue;
      }
      if (p.drag) { const f = Math.max(0, 1 - p.drag * dt); p.vx *= f; p.vy *= f; }
      p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    }
  }
  function addTrauma(a) { if (!settings.shake) return; G.trauma = Math.min(1, G.trauma + a); }
  function toast(text, kind, dur) { if (!text) return; G.toasts.push({ text, kind: kind || 0, t: dur || 2.2, max: dur || 2.2 }); if (G.toasts.length > 4) G.toasts.shift(); }

  // ---------- enemies ----------
  function spawnEnemy(id, x, y, opts) {
    const def = reg.enemies[id] || reg.bosses[id]; if (!def) { console.warn('[BREAKWATER] unknown enemy ' + id); return null; }
    const e = alloc(EN); if (!e) return null;
    const floorMul = G.floor && G.floor.def ? G.floor.def.hpMul : 1;
    const coop = activePlayers() >= 2;
    let pm = coop ? (def.isBoss ? 1.75 : 1.6) : 1;
    if (coop && G.buddy) pm = 1 + (pm - 1) * 0.8; // AI buddy counts at 0.8 strength
    const hpMul = (def.isBoss ? 1 : floorMul) * pm; // boss hp in its def is already per floor
    e.def = def; e.aIdx = def.aIdx; e.x = x; e.y = y; e.vx = 0; e.vy = 0; e.kx = 0; e.ky = 0; e.r = def.r;
    e.elite = !!(opts && opts.elite); e.mod = opts && opts.mod ? opts.mod : 0; e.shell = e.elite && e.mod === 1;
    e.maxHp = e.hp = Math.round(def.hp * hpMul * (e.elite ? 3 : 1)); e.hpMul = hpMul;
    e.state = 0; e.st = 0; e.t = 0; e.tele = 0; e.teleMax = 0; e.teleAtk = -1; e.flash = 0; e.slowT = 0; e.slowMul = 1; e.burnT = 0; e.burnAcc = 0; e.trapT = 0;
    e.spawnT = opts && opts.noTele ? 0 : 0.8 + (opts && opts.delay || 0); e.target = 0; e.retarget = 0; e.phase = 0; e.cycle = 0; e.laser = false; e.prog = 0; e.invT = 0; e.sumN = 0; e.deadFx = false;
    e.aim = Math.random() * TAU; e.ox = x; e.oy = y; e.chargeLeft = 0; e.lastHitBy = -1; e.curAtk = null; e.rep = 0;
    for (let i = 0; i < e.atk.length; i++) e.atk[i] = (def.attacks[i] ? def.attacks[i].every * (0.5 + G.hostRng() * 0.7) : 0);
    e.netId = G.nextNetId = (G.nextNetId % 65000) + 1; netSlot[e.netId] = e.slot + 1;
    e.size = def.size || 16; if (e.elite) e.r = Math.round(def.r * 1.3);
    if (def.isBoss) { G.bossRef = e; e.atkIdx = 0; e.restT = 1.5; e.st = 0; e.spawnT = opts && opts.noTele ? 0 : 1.2; }
    return e;
  }
  function activePlayers() { let n = 0; for (const p of G.players) if (p && (p.connected || p.bot)) n++; return n; }
  function targetOf(e) {
    e.retarget -= DT;
    let p = G.players[e.target];
    if (e.retarget <= 0 || !p || p.downed) {
      e.retarget = 0.5; let best = -1, bd = 1e18;
      for (let k = 0; k < G.players.length; k++) { const q = G.players[k]; if (!q || q.downed || (!q.connected && !q.bot)) continue; const d = (q.x - e.x) ** 2 + (q.y - e.y) ** 2; if (d < bd) { bd = d; best = k; } }
      e.target = best < 0 ? 0 : best; p = G.players[e.target];
    }
    return p && !p.downed ? p : null;
  }
  function moveEnemy(e, vx, vy, dt) {
    const sm = e.slowT > 0 ? e.slowMul : 1, hm = e.elite && e.mod === 2 ? 1.4 : 1;
    vx *= sm * hm; vy *= sm * hm;
    e.vx = vx; e.vy = vy;
    const h = moveBody(e, (vx + e.kx) * dt, 0, Math.min(e.r, 7), false) | moveBody(e, 0, (vy + e.ky) * dt, Math.min(e.r, 7), false);
    if (Math.abs(vx) > 2) e.flip = vx < 0;
    return h;
  }
  const HEALER_KEEP = { range: 90 };
  const BRAINS = {
    chase(e, p, dt, o) {
      if (o.explodeAt) { // inflate, then pop (death pattern)
        if (e.state === 1) { e.tele -= dt; e.prog = 1 - e.tele / e.teleMax; e.vx = e.vy = 0; if (e.tele <= 0) killEnemy(e, -1); return; }
        if (p && Math.hypot(p.x - e.x, p.y - e.y) < o.explodeAt) { e.state = 1; e.tele = e.teleMax = teleTime(o.telegraph || 0.6); sfx('telegraph_charge', 0.6); return; }
      }
      if (!p) return; const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1; const sp = e.tele > 0 ? e.def.speed * 0.3 : e.def.speed; moveEnemy(e, dx / d * sp, dy / d * sp, dt);
    },
    swarm(e, p, dt, o) { if (!p) return; e.t += dt; const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1; const wob = Math.sin(e.t * 6 + e.netId) * 0.8; const ax = dx / d - dy / d * wob, ay = dy / d + dx / d * wob, l = Math.hypot(ax, ay) || 1; moveEnemy(e, ax / l * e.def.speed, ay / l * e.def.speed, dt); },
    keepAway(e, p, dt, o) {
      if (!p) return; const range = o.range || 120; const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
      let sp = e.def.speed * (e.tele > 0 ? 0.2 : 1), mx = 0, my = 0;
      if (d < range * 0.8) { mx = -dx / d; my = -dy / d; } else if (d > range * 1.2) { mx = dx / d; my = dy / d; } else { const s = (e.netId & 1) ? 1 : -1; mx = -dy / d * s * 0.7; my = dx / d * s * 0.7; }
      const h = moveEnemy(e, mx * sp, my * sp, dt); if (h) e.netId ^= 0; // slide along walls
    },
    turret(e, p, dt, o) { e.vx = 0; e.vy = 0; if (e.kx || e.ky) moveEnemy(e, 0, 0, dt); },
    wander(e, p, dt, o) {
      e.t -= dt; if (e.t <= 0 || Math.hypot(e.wx - e.x, e.wy - e.y) < 8) { const s = randomFloorSpot(G.hostRng, 0, 6); e.wx = s[0]; e.wy = s[1]; e.t = 2 + G.hostRng() * 2; }
      const dx = e.wx - e.x, dy = e.wy - e.y, d = Math.hypot(dx, dy) || 1; if (moveEnemy(e, dx / d * e.def.speed, dy / d * e.def.speed, dt)) e.t = 0;
    },
    orbiter(e, p, dt, o) {
      if (!p) return; const R = o.range || 110; e.t += dt * (e.def.speed / R) * ((e.netId & 1) ? 1 : -1);
      const tx = p.x + Math.cos(e.t) * R, ty = p.y + Math.sin(e.t) * R; const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 1;
      const sp = Math.min(e.def.speed * 1.3, d * 4); moveEnemy(e, dx / d * sp, dy / d * sp, dt); e.aim = Math.atan2(p.y - e.y, p.x - e.x);
    },
    charger(e, p, dt, o) {
      const cs = o.chargeSpeed || 320, cd = o.chargeDist || 200;
      if (e.state === 2) { // charging
        const step = cs * dt; e.chargeLeft -= step;
        const h = moveEnemy(e, e.cdx * cs, e.cdy * cs, dt);
        if (h || e.chargeLeft <= 0) { e.state = 3; e.st = o.recover || 0.6; if (h) { addTrauma(0.15); fx('dust', e.x, e.y); } attackHook(e, 'chargeEnd'); }
        return;
      }
      if (e.state === 3) { e.st -= dt; if (e.st <= 0) e.state = 0; e.vx = 0; e.vy = 0; if (e.kx || e.ky) moveEnemy(e, 0, 0, dt); return; }
      if (e.state === 1) { // telegraph line
        e.tele -= dt; e.prog = 1 - e.tele / e.teleMax;
        if (p && e.tele > 0.2) { e.aim = Math.atan2(p.y - e.y, p.x - e.x); }
        if (e.tele <= 0) { e.state = 2; e.cdx = Math.cos(e.aim); e.cdy = Math.sin(e.aim); e.chargeLeft = cd; e.tele = 0; sfx('dash', 0.6); }
        return;
      }
      if (!p) return;
      const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
      e.t -= dt;
      if (d < cd * 1.2 && e.t <= 0 && los(e.x, e.y, p.x, p.y)) { e.state = 1; e.tele = e.teleMax = teleTime(o.telegraph || 0.7); e.aim = Math.atan2(dy, dx); e.t = 2 + G.hostRng(); sfx('laser_warn', 0.5); return; }
      moveEnemy(e, dx / d * e.def.speed, dy / d * e.def.speed, dt);
    },
    healer(e, p, dt, o) {
      BRAINS.keepAway(e, p, dt, HEALER_KEEP);
      e.t += dt; const every = o.every || 3;
      if (e.t > every - 0.6) e.prog = (e.t - (every - 0.6)) / 0.6;
      if (e.t >= every) { e.t = 0; e.prog = 0; let healed = false; for (const f of EN) if (f.alive && f !== e && f.spawnT <= 0 && Math.hypot(f.x - e.x, f.y - e.y) < 80 && f.hp < f.maxHp) { f.hp = Math.min(f.maxHp, f.hp + f.maxHp * (f.def.isBoss ? 0.01 : (o.heal || 0.1))); healed = true; } fx('ring', e.x, e.y, '#ff8ad8'); if (healed) fx('heal', e.x, e.y); }
    },
    teleporter(e, p, dt, o) {
      e.t += dt; e.vx = 0; e.vy = 0;
      if (e.state === 4) { e.prog = e.t / 0.5; if (e.t >= 0.5) { e.state = 0; e.t = 0; attackHook(e, 'arrive'); } return; }
      if (e.t >= (o.every || 3) && p) { const s = randomFloorSpot(G.hostRng, 64, 6); fx('shimmer', e.x, e.y); e.x = s[0]; e.y = s[1]; e.state = 4; e.t = 0; fx('shimmer', e.x, e.y); }
    },
    mine(e, p, dt, o) { e.t += dt; e.vx = e.vy = 0; if (e.t > (o.arm || 0.6) && p && Math.hypot(p.x - e.x, p.y - e.y) < (o.trigger || 32)) killEnemy(e, -1); },
    boss(e, p, dt, o) { bossBrain(e, p, dt); },
  };
  function teleTime(t) { const f = G.floor ? G.floor.n : 1; return Math.max(f === 1 ? 0.6 : 0.45, t); }
  // generic attack scheduler (non-boss)
  function updateAttacks(e, p, dt) {
    const atks = e.def.attacks; if (!atks.length || e.state === 2 || e.state === 3 || e.state === 4) return;
    const hm = e.elite && e.mod === 2 ? 1.4 : 1;
    if (e.tele > 0 && e.def.brain !== 'charger') {
      e.tele -= dt; e.prog = 1 - e.tele / e.teleMax;
      const a = atks[e.teleAtk];
      if (p && (!a.lockAt || e.tele > a.lockAt)) e.aim = Math.atan2(p.y - e.y, p.x - e.x);
      if (e.tele <= 0) { e.tele = 0; e.prog = 0; e.state = 0; fireAttack(e, a); }
      return;
    }
    for (let i = 0; i < atks.length; i++) {
      const a = atks[i]; if (a.on) continue; // event-driven attacks (chargeEnd, arrive, death)
      e.atk[i] -= dt * hm;
      if (e.atk[i] > 0 || !p) continue;
      const d = Math.hypot(p.x - e.x, p.y - e.y);
      if (d > a.range || (a.needsLOS && !los(e.x, e.y, p.x, p.y))) { e.atk[i] = 0.3; continue; }
      e.atk[i] = a.every; e.teleAtk = i; e.tele = e.teleMax = teleTime(a.telegraph); e.state = 1; e.aim = Math.atan2(p.y - e.y, p.x - e.x);
      if (a.telegraph >= 0.8) sfx('laser_warn', 0.3); else sfx('telegraph_charge', 0.5);
      break;
    }
  }
  function attackHook(e, on) { const atks = e.def.attacks; for (let i = 0; i < atks.length; i++) if (atks[i].on === on) fireAttack(e, atks[i]); }
  function fireAttack(e, a) {
    if (a.spawn) { const sid = typeof a.spawn === 'string' ? a.spawn : a.spawn.id, sn = typeof a.spawn === 'string' ? 1 : (a.spawn.n || 1); for (let k = 0; k < sn; k++) { if (countAlive(EN) >= 36) break; const m = spawnEnemy(sid, e.x + (k - (sn - 1) / 2) * 8, e.y, { noTele: true }); if (m) m.t = 0; } return; }
    if (a.pattern) emitPattern(a.pattern, e.x + Math.cos(e.aim) * 6, e.y + Math.sin(e.aim) * 6, e.aim, e.netId);
  }
  function updateEnemies(dt) {
    let alive = 0;
    for (let i = 0; i < EN.length; i++) {
      const e = EN[i]; if (!e.alive) continue; alive++;
      if (e.flash > 0) e.flash--;
      if (e.spawnT > 0) { e.spawnT -= dt; e.prog = 1 - e.spawnT / 0.8; if (e.spawnT <= 0) { sfx('spawn', 0.3); if (e.def.isBoss) bossIntro(e); } continue; }
      if (e.invT > 0) e.invT -= dt;
      if (e.burnT > 0) { e.burnT -= dt; e.burnAcc += e.burnDps * dt; if (e.burnAcc >= 3) { damageEnemy(e, e.burnAcc, e.lastHitBy, 0, 0, null); e.burnAcc = 0; if (!e.alive) continue; if (Math.random() < 0.5) spawnParticle(e.x, e.y - 4, 0, -30, 0.4, 2, '#ff9a3c', 0, 0); } }
      if (e.slowT > 0) e.slowT -= dt;
      e.kx *= 0.82; e.ky *= 0.82; if (Math.abs(e.kx) < 0.5) e.kx = 0; if (Math.abs(e.ky) < 0.5) e.ky = 0;
      if (e.trapT > 0) { e.trapT -= dt; if (e.kx || e.ky) moveEnemy(e, 0, 0, dt); continue; }
      const p = targetOf(e);
      const br = BRAINS[e.def.brain] || BRAINS.chase;
      br(e, p, dt, e.def.brainOpts || {});
      if (!e.alive) continue;
      if (e.def.brain !== 'boss') updateAttacks(e, p, dt);
      if (e.state === 0 && p && e.def.brain !== 'orbiter' && e.def.brain !== 'charger' && e.tele <= 0) { e.aim = Math.atan2(p.y - e.y, p.x - e.x); }
      // contact damage (host-side victims only)
      if (e.def.contact > 0 && e.state !== 4) for (let k = 0; k < G.players.length; k++) {
        const q = G.players[k]; if (!q || q.downed || q.remote) continue;
        const dx = q.x - e.x, dy = q.y - e.y, rr = e.r + 4;
        if (dx * dx + dy * dy < rr * rr) hurtPlayer(q, contactDmg(e), e.netId);
      }
    }
    // separation
    rebuildHash();
    for (let i = 0; i < EN.length; i++) { const e = EN[i]; if (!e.alive || e.spawnT > 0 || e.def.speed === 0 || e.def.isBoss) continue; queryHash(e.x, e.y, sepProbe, e); }
    return alive;
  }
  function contactDmg(e) { return (e.def.contact || 1) * ((G.floor && G.floor.n >= 3 && e.elite) ? 2 : 1); }
  function sepProbe(o, e) {
    if (o === e || o.spawnT > 0) return null; const dx = e.x - o.x, dy = e.y - o.y, d2 = dx * dx + dy * dy, rr = e.r + o.r;
    if (d2 < rr * rr && d2 > 0.01) { const d = Math.sqrt(d2), push = (rr - d) * 0.25; moveBody(e, dx / d * push, dy / d * push, Math.min(e.r, 7), false); }
    return null;
  }
  function damageEnemy(e, dmg, src, kx, ky, wdef) {
    if (!e.alive || e.spawnT > 0 || e.invT > 0 || dmg <= 0) return false;
    if (e.shell) { dmg *= 0.5; }
    e.hp -= dmg; e.flash = 3; e.lastHitBy = src;
    if (e.shell && e.hp < e.maxHp * 0.5) { e.shell = false; sfx('armor_break', 0.6); spawnSpark(e.x, e.y, '#9ff6ff', 10); }
    const kr = e.def.isBoss ? 0 : (1 - (e.def.knockResist || 0));
    e.kx += kx * 10 * kr; e.ky += ky * 10 * kr;
    if (src >= 0 && G.players[src]) G.players[src].dmgDealt += dmg;
    sfx(e.def.hurtSfx || 'enemy_hit', 0.5);
    if (src >= 0) dmgNum(e, dmg, src, e.hp <= 0);
    if (e.hp <= 0) { if (e.elite) hitStop(0.06); else if (e.maxHp >= 90 && !e.def.isBoss) hitStop(0.03); killEnemy(e, src); return true; }
    if (e.def.isBoss) bossCheckPhase(e);
    return false;
  }
  function killEnemy(e, src) {
    if (!e.alive) return;
    const def = e.def, x = e.x, y = e.y;
    e.alive = false; netSlot[e.netId] = 0;
    deathFx(def, x, y, e.elite);
    if (G.role !== 'guest') {
      G.run.kills++;
      const killer = src >= 0 ? G.players[src] : null;
      if (killer) { killer.kills++; for (const id of killer.relics) { const h = reg.items[id] && reg.items[id].hooks; if (h && h.onKill) try { h.onKill(api, killer, e); } catch (er) { console.warn(er); } } }
      if (def.onDeath) {
        if (def.onDeath.pattern) emitPattern(def.onDeath.pattern, x, y, e.aim, 0);
        if (def.onDeath.split) for (let k = 0; k < (def.onDeath.n || 2); k++) { const c = spawnEnemy(def.onDeath.split, x + (k ? 6 : -6), y, { noTele: true }); if (c) { c.kx = (k ? 1 : -1) * 40; } }
      }
      if (e.elite && e.mod === 3) emitPattern(VOLATILE_PAT, x, y, 0, 0);
      if (e.elite && e.mod === 4) for (let k = 0; k < 2; k++) spawnEnemy(def.id, x + (k ? 10 : -10), y, { noTele: true });
      // drops
      if (!def.isBoss) {
        const chance = def.fodder ? 0.2 : 0.5;
        if (G.hostRng() < chance * (e.elite ? 3 : 1)) spawnPickup('scrap', null, x, y, -1, 0, e.elite ? 5 : 1);
        if (G.hostRng() < 0.025) spawnPickup('halfheart', null, x, y, -1, 0, 1);
      } else bossDeath(e);
    }
  }
  function deathFx(def, x, y, elite) {
    const n = def.deathFx || 'pop';
    fx(n === 'ink' ? 'ink' : 'pop', x, y, def.deathColor || null);
    if (elite || def.isBoss) { spawnBoom(x, y, def.isBoss ? 70 : 30, '#ffd34d'); }
    sfx('enemy_die', 0.6); addTrauma(def.isBoss ? 0.8 : 0.08);
  }
  let VOLATILE_PAT = null;

  // ---------- boss ----------
  function bossIntro(e) {
    const b = e.def; G.banner = { title: b.name, sub: b.title, line: b.intro, t: 2.7, max: 2.7 };
    sfx('boss_roar', 1); addTrauma(0.6); if (BW.audio && BW.audio.duck) BW.audio.duck(0.6, 1.0);
    if (BW.audio) BW.audio.music(b.music || 'boss1');
  }
  function bossCheckPhase(e) {
    const b = e.def, frac = e.hp / e.maxHp, ph = b.phases[e.phase];
    if (ph && frac < ph.until && e.phase < b.phases.length - 1) {
      e.phase++; e.atkIdx = 0; e.st = 0; e.restT = 0.8; e.invT = 0.5; e.tele = 0; e.laser = false; e.cycle = 0;
      clearBulletsNet(0, 0, 0); G.flash = 0.25; G.flashColor = '#ffffff'; sfx('boss_roar', 0.8); addTrauma(0.5); hitStop(0.12); if (BW.audio && BW.audio.duck) BW.audio.duck(0.5, 0.8);
      if (BW.audio) BW.audio.setBossLayer(e.phase);
      const nph = b.phases[e.phase];
      if (nph.spawnOnEnter) for (let k = 0; k < nph.spawnOnEnter.n; k++) { const s = randomFloorSpot(G.hostRng, 64, 6); spawnEnemy(nph.spawnOnEnter.id, s[0], s[1]); }
      if (G.role === 'host') emitEv('boss', e.phase);
      toast('Phase ' + (e.phase + 1), 2, 1.5);
    }
  }
  function bossBrain(e, p, dt) {
    const b = e.def, ph = b.phases[e.phase]; if (!ph) return;
    G.room.dark = ph.dark ? 1 : 0;
    if (e.invT > 0) { e.vx = e.vy = 0; return; }
    // st: 0 rest, 1 telegraph, 2 attacking
    if (e.st === 0) {
      e.restT -= dt;
      bossMove(e, p, dt, 'strafe', 0.5);
      if (e.restT <= 0) {
        if (!ph.attacks.length) { e.restT = 1; return; }
        const a = ph.attacks[e.atkIdx % ph.attacks.length]; e.curAtk = a;
        e.st = 1; e.tele = e.teleMax = teleTime(a.telegraph); e.state = 1; e.rep = 0;
        if (p) e.aim = Math.atan2(p.y - e.y, p.x - e.x);
        if (a.move === 'charge' && p) { e.cdx = Math.cos(e.aim); e.cdy = Math.sin(e.aim); }
        sfx(a.laser ? 'laser_warn' : 'telegraph_charge', 0.8);
      }
      return;
    }
    const a = e.curAtk;
    if (e.st === 1) {
      e.tele -= dt; e.prog = 1 - e.tele / e.teleMax;
      if (p && a.move !== 'charge' && !a.laser && e.tele > 0.15) e.aim = Math.atan2(p.y - e.y, p.x - e.x);
      if (a.move === 'center') bossMove(e, p, dt, 'center', 1.5);
      if (e.tele <= 0) {
        e.st = 2; e.state = a.move === 'charge' ? 2 : 0; e.tele = 0; e.prog = 0;
        const pat = a.pattern ? reg.patterns[a.pattern] : null;
        e.atkT = a.dur || (pat ? Math.max(0.3, pat.count * pat.interval + 0.2) : 0.5);
        if (a.laser) { e.laser = true; e.laserA0 = e.aim - (a.laser.sweep || 120) * Math.PI / 360; e.laserLen = a.laser.len || 400; e.atkT = a.laser.dur || 2; e.laserT = 0; e.aim = e.laserA0; }
        if (a.move === 'teleport') { const s = randomFloorSpot(G.hostRng, 96, 16); fx('shimmer', e.x, e.y); e.x = s[0]; e.y = s[1]; fx('shimmer', e.x, e.y); }
        if (pat) emitPattern(pat, e.x, e.y, e.aim, e.netId);
        if (a.summon) bossSummon(a.summon);
      }
      return;
    }
    if (e.st === 2) {
      e.atkT -= dt;
      if (e.laser) {
        const L = a.laser; e.laserT += dt; const span = (L.sweep || 120) * Math.PI / 180;
        e.aim = e.laserA0 + span * Math.min(1, e.laserT / (L.dur || 2));
        laserHits(e, L.w || 8, L.dmg || 2);
      }
      if (a.move === 'charge') {
        const cs = a.speed || 300; const h = moveEnemy(e, e.cdx * cs, e.cdy * cs, dt);
        if (h) { e.atkT = 0; addTrauma(0.5); fx('dust', e.x, e.y); sfx('door_slam', 0.6); if (a.onImpact) emitPattern(a.onImpact, e.x, e.y, 0, e.netId); }
      } else if (a.move !== 'none') bossMove(e, p, dt, a.move, 1);
      if (e.atkT <= 0) {
        e.rep++;
        if (e.rep < (a.repeat || 1)) { e.st = 1; e.tele = e.teleMax = Math.max(0.3, teleTime(a.telegraph) * 0.6); return; }
        e.laser = false; e.st = 0; e.state = 0; e.atkIdx++;
        if (e.atkIdx % ph.attacks.length === 0) {
          e.cycle++;
          if (ph.summon && e.cycle % (ph.summon.every || 2) === 0) bossSummon(ph.summon);
        }
        e.restT = ph.rest;
      }
    }
  }
  function bossSummon(s) { for (let k = 0; k < (s.n || 2); k++) { if (countAlive(EN) >= 36) break; const sp = randomFloorSpot(G.hostRng, 64, 6); spawnEnemy(s.id, sp[0], sp[1], { delay: k * 0.1 }); } }
  function bossMove(e, p, dt, mode, mul) {
    const sp = (e.def.speed != null ? e.def.speed : 40) * mul, R = G.room;
    if (mode === 'none') { e.vx = e.vy = 0; return; }
    let tx = e.x, ty = e.y;
    if (mode === 'center') { tx = R.w / 2; ty = R.h / 2 - 16; }
    else if (mode === 'chase' && p) { tx = p.x; ty = p.y; }
    else if (mode === 'strafe') { e.t += dt; tx = R.w / 2 + Math.sin(e.t * 0.7) * (R.w / 2 - 70); ty = e.oy; }
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
    if (d < 2) { e.vx = e.vy = 0; return; }
    moveEnemy(e, dx / d * Math.min(sp, d * 3), dy / d * Math.min(sp, d * 3), dt);
  }
  function laserHits(e, w, dmg) {
    const ca = Math.cos(e.aim), sa = Math.sin(e.aim);
    // length to wall
    let len = 0; while (len < e.laserLen) { len += 6; if (solidBullet(e.x + ca * len, e.y + sa * len) && tileAt(e.x + ca * len, e.y + sa * len) === T.WALL) break; }
    e.laserCur = len; e.prog = Math.min(255, len / 4) / 255;
    clearBulletsLine(e.x, e.y, ca, sa, len, w * 0);
    for (let k = 0; k < G.players.length; k++) {
      const q = G.players[k]; if (!q || q.downed || q.remote) continue;
      if (laserHitsPlayer(e.x, e.y, e.aim, len, w, q)) hurtPlayer(q, dmg, e.netId);
    }
  }
  function laserHitsPlayer(x, y, ang, len, w, q) { const ca = Math.cos(ang), sa = Math.sin(ang); const ex = q.x - x, ey = q.y - y, al = ex * ca + ey * sa; if (al < 0 || al > len) return false; return Math.abs(-ex * sa + ey * ca) < w / 2 + 4; }
  function bossDeath(e) {
    const b = e.def; G.bossRef = null; if (G.room) G.room.dark = 0;
    save.bossKills[b.id] = (save.bossKills[b.id] || 0) + 1; writeSave();
    G.run.bossKilled = b.id;
    clearBulletsNet(0, 0, 0); G.flash = 0.3; G.flashColor = '#ffffff'; addTrauma(1); hitStop(0.14); if (G.role === 'solo') G.slowmo = 1.1;
    bossDownFx(e.x, e.y, b.name);
    for (let k = 0; k < 6; k++) setTimeoutTick(k * 8, () => spawnBoom(e.x + (Math.random() - 0.5) * 50, e.y + (Math.random() - 0.5) * 40, 30, '#ffd34d'));
    for (const q of EN) if (q.alive) killEnemy(q, -1);
  }
  // the big moment, shared by host/solo (bossDeath) and guest ('clear' of a boss room)
  function bossDownFx(x, y, name) {
    sfx('boss_down', 1); if (BW.audio && BW.audio.duck) BW.audio.duck(0.75, 1.6);
    spawnParticle(x, y, 0, 0, 0.9, 140, '#ffffff', 0, 0, 1); spawnParticle(x, y, 0, 0, 1.2, 220, '#ffd34d', 0, 0, 1);
    for (let i = 0; i < 40; i++) { const a = Math.random() * TAU, s = 60 + Math.random() * 220; spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.6 + Math.random() * 0.8, 2 + (i % 3), i % 4 ? '#ffd34d' : '#ffffff', 0, 2.2); }
    G.stamp = { text: (name || 'BOSS').toUpperCase() + ' IS DOWN', sub: 'Grab the loot. Hatch is open.', t: 2.6, max: 2.6, col: '#ffd34d' };
  }
  function roomClearFx() {
    if (BW.audio && BW.audio.duck) BW.audio.duck(0.35, 0.6);
    for (const p of G.players) if (p && !p.downed && (p.connected || p.bot)) spawnParticle(p.x, p.y, 0, 0, 0.6, 90, p.idx === G.me ? '#7dff9a' : '#9fdcff', 0, 0, 1);
    if (!G.stamp || G.stamp.t <= 0) G.stamp = { text: 'ROOM CLEAR', sub: '', t: 1.4, max: 1.4, col: '#7dff9a' };
  }
  const tickTimers = [];
  function setTimeoutTick(n, fn) { tickTimers.push({ at: G.tick + n, fn }); }
  function runTickTimers() { for (let i = tickTimers.length - 1; i >= 0; i--) if (tickTimers[i].at <= G.tick) { const t = tickTimers[i]; tickTimers.splice(i, 1); try { t.fn(); } catch (e) { console.warn(e); } } }

  // ---------- player damage / revive ----------
  // returns true if the hit landed (bullet consumed)
  function hurtPlayer(p, dmg, src) {
    if (src) { const se = enemyByNet(src); G.lastHitSrc = se ? se.def.id + (se.laser ? ':laser' : ':touch') : 'enemy'; }
    if (G.god === true || p.downed || p.iframes > 0 || p.dashI > 0 || G.state !== 'play') return false;
    if (G.role === 'guest') { // victim-side: predict locally and tell the host
      if (p.idx !== G.me) return false;
      p.iframes = 1.0; p.hurtT = 0.3; hurtFx(p, p.armor > 0);
      if (G.hitLog) { G.hitLog.push([G.floor ? G.floor.n : 0, G.room ? G.room.type : '', p.idx, G.lastHitSrc || '?']); G.lastHitSrc = null; }
      if (BW.net) BW.net.guestHurt(dmg, src);
      return true;
    }
    applyHurt(p, dmg);
    return true;
  }
  function hurtFx(p, armor) {
    if (armor) { sfx('armor_break', 1); spawnSpark(p.x, p.y, '#5aa9ff', 10); }
    else { sfx('player_hurt', 1); spawnSpark(p.x, p.y, '#ff4d5e', 10); }
    if (p.idx === G.me) { addTrauma(0.45); G.flash = 0.12; G.flashColor = '#ff2040'; hitStop(0.07); if (BW.audio && BW.audio.duck) BW.audio.duck(0.45, 0.35); }
  }
  // authoritative hurt (host or solo)
  function applyHurt(p, dmg) {
    if (p.downed) return;
    for (const id of p.relics) { const h = reg.items[id] && reg.items[id].hooks; if (h && h.onHurt) { try { const r = h.onHurt(api, p, dmg); if (typeof r === 'number') dmg = r; } catch (e) { console.warn(e); } } }
    p.hitsTaken++; p.iframes = 1.0; p.hurtT = 0.3;
    if (G.hitLog) { G.hitLog.push([G.floor ? G.floor.n : 0, G.room ? G.room.type : '', p.idx, G.lastHitSrc || '?']); G.lastHitSrc = null; } // test hook (enabled by tests)
    const armor = p.armor > 0;
    if (armor) p.armor--; else p.hp = Math.max(0, p.hp - dmg);
    if (G.god === 'soft' && p.hp <= 0) { const o = partnerOf(p); if (!o || o.downed) { p.hp = p.maxHp; G.softSaves = (G.softSaves || 0) + 1; } } // test hook: never lose the run, count would-be game overs
    if (!p.remote) hurtFx(p, armor);
    if (G.role === 'host') emitEv('hurt', p.idx, dmg, p.hp, p.armor);
    if (p.hp <= 0) {
      if (p.relics.indexOf('secondwind') >= 0 && !p.secondWind) { p.secondWind = true; p.hp = 2; p.iframes = 2; toast('Second Wind!', 1); fx('ring', p.x, p.y, '#7dff9a'); return; }
      downPlayer(p);
    }
  }
  function downPlayer(p) {
    p.downed = true; p.hp = 0; p.reviveProg = 0; p.firing = false; sfx('downed', 1);
    toast((p.local ? 'You are' : p.name + ' is') + ' down!', 2);
    if (G.role === 'host') emitEv('down', p.idx);
    save.deaths++;
  }
  function revivePlayer(p, by) {
    p.downed = false; p.hp = Math.max(2, Math.min(p.maxHp, 2)); p.iframes = 1.5; p.reviveProg = 0; sfx('revive_done', 1); fx('heal', p.x, p.y);
    if (by) { by.revives++; save.revives++; }
    toast(p.name + ' is back up!', 1);
    if (G.role === 'host') emitEv('revive', p.idx);
  }
  function updateRevives(dt) {
    if (G.duel) return;
    for (const p of G.players) {
      if (!p || !p.downed) continue;
      const o = partnerOf(p);
      if (o && !o.downed && Math.hypot(o.x - p.x, o.y - p.y) < 40) {
        const prev = p.reviveProg; p.reviveProg += dt / 2.5 * (o.st.reviveMul || 1);
        if (Math.floor(prev * 8) !== Math.floor(p.reviveProg * 8)) sfx('revive_tick', 0.6);
        if (p.reviveProg >= 1) revivePlayer(p, o);
      } else p.reviveProg = Math.max(0, p.reviveProg - dt * 0.2);
    }
  }
  function partnerOf(p) { const o = G.players[p.idx ^ 1]; return o && (o.connected || o.bot) ? o : null; }
  function allDown() { let any = false; for (const p of G.players) { if (!p || (!p.connected && !p.bot)) continue; any = true; if (!p.downed) return false; } return any; }

  // ---------- pickups ----------
  function spawnPickup(kind, ref, x, y, owner, price, value, idForce) {
    const k = alloc(PK); if (!k) return null;
    k.id = idForce || (G.nextPickupId = (G.nextPickupId % 60000) + 1); k.kind = kind; k.ref = ref; k.x = x; k.y = y; k.owner = owner == null ? -1 : owner; k.ownerT = owner >= 0 && !price && kind !== 'chest' ? 15 : 0;
    k.price = price || 0; k.value = value || 1; k.t = 0; k.bob = Math.random() * TAU; k.opened = false;
    const a = Math.random() * TAU, s = kind === 'scrap' ? 40 + Math.random() * 80 : (price || kind === 'chest' || kind === 'hatch' ? 0 : 30);
    k.vx = Math.cos(a) * s; k.vy = Math.sin(a) * s;
    if (G.role === 'host' && !idForce) emitEv('spawnP', k.id, kind, ref || '', Math.round(x), Math.round(y), k.owner, k.price, k.value);
    return k;
  }
  function pickupLabel(k) {
    if (k.kind === 'weapon') { const w = reg.weapons[k.ref]; return w ? { name: w.name, rar: w.rarity, desc: w.desc } : null; }
    if (k.kind === 'item') { const it = reg.items[k.ref]; return it ? { name: it.name, rar: it.rarity, desc: it.desc } : null; }
    if (k.kind === 'cons') { const c = reg.consumables[k.ref]; return c ? { name: c.name, rar: 'C', desc: c.desc } : null; }
    if (k.kind === 'chest') return { name: 'Salvage Chest', rar: 'U', desc: 'Finders keepers.' };
    if (k.kind === 'hatch') return { name: 'Dive deeper', rar: 'R', desc: 'Both divers go down together.' };
    return null;
  }
  function needsInteract(k) { return k.kind === 'weapon' || k.kind === 'item' || k.kind === 'chest' || k.kind === 'hatch' || k.price > 0 || k.kind === 'cons'; }
  // the pickup a player could interact with right now (or null)
  function interactTarget(p) {
    let best = null, bd = 20 * 20;
    for (let i = 0; i < PK.length; i++) {
      const k = PK[i]; if (!k.alive || !needsInteract(k)) continue;
      if (k.owner >= 0 && k.owner !== p.idx && (k.price > 0 || k.ownerT > 0 || k.kind === 'chest')) continue;
      if (k.opened) continue;
      const d = (k.x - p.x) ** 2 + (k.y - p.y) ** 2; if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  function updatePickups(dt, auth) {
    for (let i = 0; i < PK.length; i++) {
      const k = PK[i]; if (!k.alive) continue;
      k.t += dt; if (k.ownerT > 0) k.ownerT -= dt;
      k.vx *= 0.9; k.vy *= 0.9;
      if (k.kind === 'scrap' || k.kind === 'heart' || k.kind === 'halfheart' || k.kind === 'armor' || k.kind === 'ammo' || k.kind === 'bomb') {
        // magnet (scrap only) toward nearest player
        if (k.kind === 'scrap' && k.t > 0.3) { const p = nearestPlayer(k.x, k.y); if (p) { const dx = p.x - k.x, dy = p.y - k.y, d = Math.hypot(dx, dy); if (d < 40) { k.vx += dx / d * 900 * dt; k.vy += dy / d * 900 * dt; } } }
        if (auth && k.t > 0.25) for (const p of G.players) {
          if (!p || p.downed || (!p.connected && !p.bot)) continue;
          if ((k.x - p.x) ** 2 + (k.y - p.y) ** 2 > 14 * 14) continue;
          if (p.bot && k.kind !== 'scrap') continue;
          if (takeAuto(p, k)) break;
        }
      }
      if (k.vx || k.vy) { const ox = k.x, oy = k.y; k.x += k.vx * dt; k.y += k.vy * dt; if (solidMove(k.x, k.y, false)) { k.x = ox; k.y = oy; k.vx = -k.vx * 0.5; k.vy = -k.vy * 0.5; } }
    }
  }
  function takeAuto(p, k) {
    switch (k.kind) {
      case 'scrap': { p.scrapFrac = (p.scrapFrac || 0) + k.value * p.st.scrapMul; const v = Math.floor(p.scrapFrac + 1e-6); p.scrapFrac -= v; for (const q of G.players) if (q) q.scrap += v; sfx('pickup_scrap', 0.6); break; }
      case 'heart': case 'halfheart': { if (p.hp >= p.maxHp) return false; p.hp = Math.min(p.maxHp, p.hp + (k.kind === 'heart' ? 2 : 1)); sfx('pickup_heart', 0.8); fx('heal', p.x, p.y); break; }
      case 'armor': { if (p.armor >= 4) return false; p.armor++; sfx('pickup_heart', 0.8); break; }
      case 'ammo': { let any = false; for (const w of p.weapons) if (w.max !== Infinity && w.ammo < w.max) { w.ammo = Math.min(w.max, w.ammo + Math.ceil(w.max * 0.4 * (p.relics.indexOf('subscription') >= 0 ? 1.5 : 1))); any = true; } if (!any) return false; sfx('pickup_item', 0.5); break; }
      case 'bomb': { if (p.bombs >= 2) return false; p.bombs++; sfx('pickup_heart', 0.6); break; }
    }
    takePickup(k, p);
    return true;
  }
  function takePickup(k, p) {
    k.alive = false;
    if (G.role === 'host') emitEv('takeP', k.id, p ? p.idx : -1);
    if (k.kind === 'scrap') spawnParticle(k.x, k.y, 0, -20, 0.3, 2, '#ffd34d', 0, 0);
  }
  // E pressed (host-authoritative)
  function interact(p) {
    const k = interactTarget(p); if (!k) return;
    if (k.price > 0) {
      if (p.scrap < k.price) { sfx('broke', 0.8); shopLine(p, 'broke'); return; }
      p.scrap -= k.price; sfx('buy', 0.9); shopLine(p, 'buy');
    }
    switch (k.kind) {
      case 'weapon': giveWeapon(p, k.ref, k); break;
      case 'item': giveItem(p, k.ref); takePickup(k, p); break;
      case 'cons': giveCons(p, k.ref); takePickup(k, p); break;
      case 'chest': openChest(p, k); break;
      case 'hatch': takePickup(k, p); collectLeftovers(); nextFloor(); break;
      default: if (k.price > 0) { takeAuto(p, k); }
    }
  }
  // the hatch takes both divers down: relics and consumables still waiting for their owner are collected on the way
  function collectLeftovers() {
    for (let i = 0; i < PK.length; i++) {
      const k = PK[i]; if (!k.alive || k.price > 0 || k.owner < 0) continue;
      const q = G.players[k.owner]; if (!q || (!q.connected && !q.bot)) continue;
      if (k.kind === 'item') { giveItem(q, k.ref); takePickup(k, q); }
      else if (k.kind === 'cons') { giveCons(q, k.ref); takePickup(k, q); }
    }
  }
  function giveWeapon(p, id, k) {
    const def = reg.weapons[id]; if (!def) return;
    const nw = newWeapon(id); nw.max = def.ammo === Infinity ? Infinity : Math.round(def.ammo * p.st.ammoMul); nw.ammo = nw.max;
    let dropped = null;
    if (p.weapons.length < 3) { p.weapons.push(nw); p.slot = p.weapons.length - 1; }
    else { const s = p.slot === 0 ? 1 : p.slot; dropped = p.weapons[s]; p.weapons[s] = nw; p.slot = s; }
    if (k) takePickup(k, p);
    if (dropped) { const d = spawnPickup('weapon', dropped.id, p.x, p.y + 6, -1, 0, 1); }
    sfx('pickup_item', 0.9); toast(p.local ? 'Got ' + def.name : '', 1);
    markSeen('weapons', id);
    invChanged(p);
  }
  function giveItem(p, id) {
    const it = reg.items[id]; if (!it) return;
    p.relics.push(id); computeStats(p);
    if (it.mods && it.mods.maxHp) { p.maxHp = Math.max(2, Math.min(12, p.maxHp + it.mods.maxHp)); if (it.mods.maxHp > 0) p.hp = Math.min(p.maxHp, p.hp + it.mods.maxHp); p.hp = Math.min(p.hp, p.maxHp); }
    if (it.mods && it.mods.armor) p.armor = Math.min(4, p.armor + it.mods.armor);
    if (it.hooks && it.hooks.onPickup) try { it.hooks.onPickup(api, p); } catch (e) { console.warn(e); }
    sfx('pickup_item', 1); if (p.local) toast(it.name + ': ' + it.desc, 1, 3);
    markSeen('items', id);
    invChanged(p);
  }
  function giveCons(p, id) {
    const c = reg.consumables[id]; if (!c) return;
    if (id === 'bomb') p.bombs = Math.min(2, p.bombs + 1);
    else if (id === 'medkit') { p.hp = Math.min(p.maxHp, p.hp + 4); fx('heal', p.x, p.y); }
    else if (id === 'ammo') { for (const w of p.weapons) if (w.max !== Infinity) w.ammo = Math.min(w.max, w.ammo + Math.ceil(w.max * 0.4)); }
    else if (id === 'heart') p.hp = Math.min(p.maxHp, p.hp + 2);
    else if (id === 'armor') p.armor = Math.min(4, p.armor + 1);
    else if (id === 'container') { p.maxHp = Math.min(12, p.maxHp + 2); p.hp = p.maxHp; }
    if (c.use) try { c.use(api, p); } catch (e) { console.warn(e); }
    sfx('pickup_heart', 0.8); invChanged(p);
  }
  function openChest(p, k) {
    k.opened = true; takePickup(k, p); sfx('door_open', 0.6); fx('pop', k.x, k.y, '#ffd34d');
    const r = G.hostRng();
    if (r < 0.5) { const w = rollWeapon(G.hostRng, null); if (w) spawnPickup('weapon', w.id, k.x, k.y + 4, p.idx, 0, 1); }
    else { const it = rollItem(G.hostRng, 'chest', null); if (it) spawnPickup('item', it.id, k.x, k.y + 4, p.idx, 0, 1); }
    for (let i = 0; i < 4; i++) spawnPickup('scrap', null, k.x, k.y, -1, 0, 1);
  }
  function markSeen(kind, id) { const l = save.seen[kind]; if (l && l.indexOf(id) < 0) { l.push(id); } }
  function invChanged(p) { computeStats(p); if (G.role === 'host') emitEv('inv', p.idx, invPack(p)); }
  function invPack(p) { return { w: p.weapons.map(w => [w.id, w.ammo === Infinity ? -1 : Math.round(w.ammo)]), s: p.slot, r: p.relics.slice(), b: p.bombs, hp: p.hp, mh: p.maxHp, ar: p.armor, sc: p.scrap }; }
  function invApply(p, d) {
    const old = p.weapons;
    p.weapons = d.w.map(([id, am]) => { const prev = old.find(w => w.id === id); const w = prev || newWeapon(id); w.ammo = am < 0 ? Infinity : am; return w; });
    p.slot = Math.min(d.s, p.weapons.length - 1); p.relics = d.r.slice(); p.bombs = d.b; p.hp = d.hp; p.maxHp = d.mh; p.armor = d.ar; p.scrap = d.sc;
    computeStats(p);
  }
  function rarityRoll(rng, weights) { const w = weights || { C: 55, U: 30, R: 13, L: 2 }; const list = Object.keys(w); return weighted(rng, list, k => w[k]); }
  function unlockedWeapon(w) { return !w.locked || save.unlocked.weapons.indexOf(w.id) >= 0; }
  function rollWeapon(rng, weights, exclude) {
    const rar = rarityRoll(rng, weights);
    let list = reg.weaponList.filter(w => w.rarity === rar && w.id !== 'rivet' && unlockedWeapon(w) && (!exclude || exclude.indexOf(w.id) < 0));
    if (!list.length) list = reg.weaponList.filter(w => w.id !== 'rivet' && unlockedWeapon(w));
    return list.length ? list[(rng() * list.length) | 0] : null;
  }
  function rollItem(rng, pool, weights, exclude) {
    const rar = rarityRoll(rng, weights);
    const ok = it => (!it.locked || save.unlocked.items.indexOf(it.id) >= 0) && it.pool.indexOf(pool) >= 0 && (!exclude || exclude.indexOf(it.id) < 0) && !(it.unique && G.players.some(q => q && q.relics.indexOf(it.id) >= 0));
    let list = reg.itemList.filter(it => it.rarity === rar && ok(it));
    if (!list.length) list = reg.itemList.filter(ok);
    return list.length ? list[(rng() * list.length) | 0] : null;
  }
  function twinDrop(x, y, weights, kindPref) {
    const n = G.players.length;
    for (let i = 0; i < n; i++) {
      const p = G.players[i]; if (!p || (!p.connected && !p.bot)) continue;
      const ox = n > 1 ? (i ? 14 : -14) : 0;
      const useWeapon = kindPref ? kindPref === 'weapon' : G.hostRng() < 0.5;
      if (p.bot) { // the bot's copy auto-applies
        const it = rollItem(G.hostRng, 'drop', weights, p.relics); if (it) giveItem(p, it.id); continue;
      }
      if (useWeapon) { const w = rollWeapon(G.hostRng, weights, p.weapons.map(q => q.id)); if (w) spawnPickup('weapon', w.id, x + ox, y, i, 0, 1); }
      else { const it = rollItem(G.hostRng, 'drop', weights, p.relics.filter(r => reg.items[r] && reg.items[r].unique)); if (it) spawnPickup('item', it.id, x + ox, y, i, 0, 1); }
    }
  }

  // ---------- shop ----------
  function stockShop(room) {
    const sh = reg.shop; if (!sh || room.st.stocked) return; room.st.stocked = true;
    const fm = sh.floorMul[(G.floor.n - 1)] || 1;
    const slots = sh.slots.slice(0, 6), n = slots.length;
    const cy = room.h / 2 + 8, gap = 44, x0 = room.w / 2 - (n - 1) * gap / 2;
    for (let pi = 0; pi < G.players.length; pi++) {
      const p = G.players[pi]; if (!p || p.bot || !p.connected) continue;
      for (let s = 0; s < n; s++) {
        const sl = slots[s], x = x0 + s * gap, y = cy;
        if (sl.fixed) { const c = reg.consumables[sl.fixed]; if (c) spawnPickup('cons', sl.fixed, x, y, pi, Math.round((sl.price || c.price || 15) * fm), 1); }
        else if (sl.kind === 'weapon') { const w = rollWeapon(G.hostRng, null, ['rivet']); if (w) spawnPickup('weapon', w.id, x, y, pi, Math.round(sh.prices[w.rarity] * fm), 1); }
        else { const it = rollItem(G.hostRng, 'shop', null); if (it) spawnPickup('item', it.id, x, y, pi, Math.round(sh.prices[it.rarity] * fm), 1); }
      }
    }
  }
  function shopLine(p, kind) {
    const sh = reg.shop; if (!sh || !sh.lines[kind] || !p.local) return;
    const l = sh.lines[kind]; G.shopSay = { text: l[(Math.random() * l.length) | 0], t: 2.5 };
  }

  // ---------- room flow (host / solo) ----------
  function enterRoom(idx, fromDir, silent) {
    const prev = G.room;
    if (prev && G.role !== 'guest') { // persist pickups left behind
      const keep = []; for (const k of PK) if (k.alive) keep.push([k.kind, k.ref, k.x, k.y, k.owner, k.price, k.value, k.opened]);
      prev.st.pickups = keep;
    }
    clearPool(EB); clearPool(PB); clearPool(EN); clearPool(EM); clearPool(ZN); clearPool(PK); netSlot.fill(0);
    G.bossRef = null;
    const room = G.room = loadRoom(idx); G.run.roomIdx = idx; G.run.visited[idx] = 1;
    // place players at the entry door
    const pos = entryPositions(room, fromDir);
    for (let i = 0; i < G.players.length; i++) { const p = G.players[i]; if (!p) continue; p.x = pos[i][0]; p.y = pos[i][1]; p.vx = p.vy = 0; p.dashT = 0; p.safeX = p.x; p.safeY = p.y; }
    G.cam.x = clamp((pos[0][0] + pos[1][0]) / 2 - VW / 2, Math.min(0, (room.w - VW) / 2), Math.max(0, room.w - VW)); G.cam.y = clamp((pos[0][1] + pos[1][1]) / 2 - VH / 2, Math.min(0, (room.h - VH) / 2), Math.max(0, room.h - VH));
    if (G.role === 'guest') return room;
    if (!room.cleared && (room.type === 'combat' || room.type === 'elite' || room.type === 'boss')) room.lockT = 0.5;
    if (room.type === 'shop') stockShop(room);
    if (room.type === 'treasure' && !room.st.stocked) { room.st.stocked = true; const c = room.marks.C; for (let i = 0; i < G.players.length; i++) { const p = G.players[i]; if (!p || p.bot || !p.connected) continue; const at = c[i] || c[0] || [((room.tw / 2) | 0) + (i ? 2 : -2), (room.th / 2) | 0]; spawnPickup('chest', null, at[0] * 16 + 8, at[1] * 16 + 8, i, 0, 1, 0); } }
    if (G.role === 'host') emitEv('room', idx, fromDir || '', Math.round(pos[0][0]), Math.round(pos[0][1]), Math.round(pos[1][0]), Math.round(pos[1][1]));
    // respawn persisted pickups
    const saved = room.st.pickups || []; room.st.pickups = [];
    for (const s of saved) { const k = spawnPickup(s[0], s[1], s[2], s[3], s[4], s[5], s[6]); if (k) { k.vx = k.vy = 0; k.ownerT = 0; k.t = 1; } }
    if (room.type === 'shop' && !silent) { G.shopSay = null; shopLine(G.players[G.me], 'enter'); }
    musicForRoom(room);
    if (!silent && prev) sfx('door_open', 0.4);
    if (G.role === 'host') saveCheckpoint();
    return room;
  }
  function musicForRoom(room) {
    if (!BW.audio) return;
    if (room.type === 'shop') { BW.audio.music('shop'); BW.audio.setLayers(3); return; }
    if (room.type === 'boss' && !room.cleared) return; // boss music starts at intro
    BW.audio.music(G.floor && G.floor.def ? G.floor.def.music : 'f1');
    BW.audio.setLayers(room.cleared ? 1 : 2);
  }
  function entryPositions(room, fromDir) {
    const cx = room.w / 2, cy = room.h / 2;
    let x = cx, y = cy, ox = 12, oy = 0;
    if (fromDir === 'n') { y = 16 * 2.5; } else if (fromDir === 's') { y = room.h - 16 * 2.5; } else if (fromDir === 'w') { x = 16 * 2.5; ox = 0; oy = 12; } else if (fromDir === 'e') { x = room.w - 16 * 2.5; ox = 0; oy = 12; }
    else { y = cy + 8; }
    return [[x - ox, y - oy], [x + ox, y + oy]];
  }
  function updateRoomFlow(dt) {
    const room = G.room;
    if (room.lockT > 0) {
      room.lockT -= dt;
      if (room.lockT <= 0) {
        room.locked = true; sfx('door_slam', 1); addTrauma(0.35); toast('Doors sealed', 2, 1.4);
        for (const p of G.players) if (p) unstickFromDoor(p, room);
        if (BW.audio) BW.audio.setLayers(3);
        if (room.type === 'boss') spawnBoss(room);
        else { room.waves = waveCount(room); room.wave = -1; nextWave(room); }
      }
      return;
    }
    if (!room.locked) return;
    let alive = 0; for (const e of EN) if (e.alive) alive++;
    if (room.type === 'boss') { if (room.bossSpawned && alive === 0) clearRoom(room); return; }
    room.waveT += dt;
    // queued spawns (enemy cap)
    if (room.queue.length && alive < 36) { const q = room.queue.shift(); spawnWaveEnemy(q[0], q[1]); }
    if (room.wave < room.waves - 1 && (alive <= 2 || (room.waveT >= 12 && alive <= 5) || room.waveT >= 25) && !room.queue.length) nextWave(room);
    else if (room.wave >= room.waves - 1 && alive === 0 && !room.queue.length) clearRoom(room);
  }
  // a diver standing in a doorway when the doors seal is moved just inside, never shut in the wall
  function unstickFromDoor(p, room) {
    const i = Math.floor(p.x / 16), j = Math.floor(p.y / 16);
    let onDoor = false; for (let k = 0; k < 4; k++) if (tileAt(p.x + (k & 1 ? 6 : -6), p.y + (k & 2 ? 6 : -6)) === T.DOOR) onDoor = true;
    if (!onDoor && tileAt(p.x, p.y) !== T.WALL) return;
    if (i <= 1) p.x = 16 * 2.5; else if (i >= room.tw - 2) p.x = room.w - 16 * 2.5;
    if (j <= 1) p.y = 16 * 2.5; else if (j >= room.th - 2) p.y = room.h - 16 * 2.5;
    if (solidMove(p.x, p.y, false)) { p.x = room.w / 2; p.y = room.h / 2; }
    p.safeX = p.x; p.safeY = p.y; p.dashT = 0;
  }
  function waveCount(room) { const fd = G.floor.def; const w = fd ? fd.waves : [2, 3]; return room.type === 'elite' ? 2 : w[0] + ((G.hostRng() * (w[1] - w[0] + 1)) | 0); }
  function nextWave(room) {
    room.wave++; room.waveT = 0;
    const fd = G.floor.def; if (!fd) return;
    const combatIdx = Object.keys(G.run.cleared).filter(k => G.run.cleared[k] && G.map.rooms[k] && (G.map.rooms[k].type === 'combat' || G.map.rooms[k].type === 'elite')).length;
    let budget = Math.round(fd.baseBudget + 1.5 * combatIdx);
    if (activePlayers() >= 2) budget = Math.round(budget * 1.3);
    if (room.wave > 0) toast('Wave ' + (room.wave + 1) + '/' + room.waves, 2, 1.4);
    if (G.role === 'host') emitEv('wave', room.wave, room.waves);
    const list = [];
    if (room.type === 'elite' && room.wave === 0) {
      const ne = G.floor.n === 1 ? 1 : 2;
      for (let k = 0; k < ne; k++) { const id = fd.elitePool[(G.hostRng() * fd.elitePool.length) | 0] || fd.pool[0][0]; list.push([id, { elite: true, mod: 1 + ((G.hostRng() * 4) | 0) }]); budget -= 4; }
    }
    let guard = 0;
    while (budget > 0 && guard++ < 60) {
      const pe = weighted(G.hostRng, fd.pool, x => x[1]); const def = reg.enemies[pe[0]]; if (!def) break;
      const cost = def.cost || 1; if (cost > budget + 0.5 && guard > 10) break;
      budget -= cost;
      const n = def.id === 'rat' || def.fodder ? 3 : 1;
      const elite = G.floor.n >= 2 && !def.fodder && G.hostRng() < 0.08;
      for (let k = 0; k < n; k++) list.push([def.id, elite && k === 0 ? { elite: true, mod: 1 + ((G.hostRng() * 4) | 0) } : null]);
    }
    let delay = 0;
    for (const it of list) { if (countAlive(EN) >= 36) { room.queue.push(it); continue; } spawnWaveEnemy(it[0], it[1], delay); delay += 0.06; }
  }
  function spawnWaveEnemy(id, opts, delay) {
    const room = G.room, def = reg.enemies[id]; let at = null;
    const marks = def && def.speed === 0 && room.marks.T.length ? room.marks.T : room.marks.e;
    for (let k = 0; k < 8 && marks.length; k++) { const m = marks[(G.hostRng() * marks.length) | 0]; const x = m[0] * 16 + 8, y = m[1] * 16 + 8; let ok = true; for (const p of G.players) if (p && Math.hypot(p.x - x, p.y - y) < 64) ok = false; if (ok) { at = [x + (G.hostRng() - 0.5) * 8, y + (G.hostRng() - 0.5) * 8]; break; } }
    if (!at) at = randomFloorSpot(G.hostRng, 64, 6);
    const o = Object.assign({ delay: delay || 0 }, opts || {});
    return spawnEnemy(id, at[0], at[1], o);
  }
  function spawnBoss(room) {
    const fd = G.floor.def; const bid = fd && fd.boss; const bd = reg.bosses[bid];
    room.bossSpawned = true;
    if (!bd) { room.bossSpawned = true; return; }
    const m = room.marks.B[0]; const x = m ? m[0] * 16 + 8 : room.w / 2, y = m ? m[1] * 16 + 8 : 16 * 5;
    const e = spawnEnemy(bid, x, y, {}); if (e) { e.oy = y; e.restT = 3.0; } // first attack waits for the intro banner to clear
  }
  function clearRoom(room) {
    room.locked = false; room.cleared = true; room.st.cleared = true; G.run.cleared[room.idx] = 1; room.dark = 0; G.run.roomsCleared = (G.run.roomsCleared || 0) + 1;
    sfx('room_clear', 1); sfx('door_open', 0.7); if (room.type !== 'boss') roomClearFx();
    if (G.role === 'solo' && room.type !== 'boss') G.slowmo = 0.25;
    if (BW.audio) { BW.audio.setLayers(1); if (room.type === 'boss') BW.audio.music(G.floor.def ? G.floor.def.music : 'f1'); }
    for (const p of G.players) { if (p && p.downed && (p.connected || p.bot)) revivePlayer(p, null); if (p) { p.panic = false; for (const id of p.relics) { const h = reg.items[id] && reg.items[id].hooks; if (h && h.onRoomClear) try { h.onRoomClear(api, p); } catch (e) { console.warn(e); } } } }
    if (G.role === 'host') emitEv('clear', room.idx);
    // rewards
    const cx = room.w / 2, cy = room.h / 2;
    const anchor = G.players[G.me] || { x: cx, y: cy };
    const rx = clamp((anchor.x + cx) / 2, 40, room.w - 40), ry = clamp((anchor.y + cy) / 2, 40, room.h - 40);
    let scrap = 8 + ((G.hostRng() * 7) | 0) + 4 * (G.floor.n - 1);
    while (scrap > 0) { const v = scrap >= 10 && G.hostRng() < 0.3 ? 5 : 1; spawnPickup('scrap', null, rx, ry, -1, 0, v); scrap -= v; }
    if (room.type === 'elite') twinDrop(rx, ry + 12, { R: 80, L: 20 });
    else if (room.type === 'boss') {
      const bd = reg.bosses[G.floor.def && G.floor.def.boss];
      twinDrop(cx, cy, bd ? bd.drops.rarity : { R: 70, L: 30 });
      if (!bd || bd.drops.container !== false) for (let i = 0; i < G.players.length; i++) { const p = G.players[i]; if (p && p.connected && !p.bot) spawnPickup('cons', 'container', cx + (i ? 14 : -14), cy + 22, i, 0, 1); else if (p && p.bot) { p.maxHp = Math.min(12, p.maxHp + 2); p.hp = p.maxHp; } }
      spawnPickup('hatch', null, cx, cy - 26, -1, 0, 1);
    } else {
      const r = G.hostRng();
      if (r < 0.15) spawnPickup('heart', null, rx + 10, ry, -1, 0, 1);
      else if (r < 0.35) spawnPickup('ammo', null, rx + 10, ry, -1, 0, 1);
      else if (r < 0.45) spawnPickup('bomb', null, rx + 10, ry, -1, 0, 1);
    }
    if (G.role === 'host') saveCheckpoint();
  }
  function checkDoors() {
    const room = G.room; if (room.locked || room.lockT > 0 && !room.cleared) return;
    for (const p of G.players) {
      if (!p || p.downed || (!p.connected && !p.bot) || p.remote && false) continue;
      if (tileAt(p.x, p.y) !== T.DOOR) continue;
      const i = Math.floor(p.x / 16), j = Math.floor(p.y / 16);
      const dir = j === 0 ? 'n' : j === room.th - 1 ? 's' : i === 0 ? 'w' : 'e';
      const nb = room.rd.nb[dir]; if (nb < 0) continue;
      if (G.players.some(q => q && q !== p && (q.connected || q.bot))) toast('Pulled along!', 0, 0.8);
      enterRoom(nb, OPP[dir]);
      return;
    }
  }
  function nextFloor() {
    const n = G.floor.n + 1; const fd = floorDefN(n);
    if (!fd) { endRun(true); return; }
    startFloor(n);
  }
  function startFloor(n) {
    G.map = genFloor(G.run.seed, n); G.floor = { n, def: G.map.def }; G.run.floorN = n;
    G.run.cleared = {}; G.run.visited = {}; G.run.roomState = {};
    G.room = null;
    for (const p of G.players) if (p) { for (const id of p.relics) { const h = reg.items[id] && reg.items[id].hooks; if (h && h.onFloor) try { h.onFloor(api, p); } catch (e) { console.warn(e); } if (reg.items[id] && reg.items[id].id === 'barnacle') p.armor = Math.min(4, p.armor + 1); } }
    if (G.role === 'host') emitEv('floor', n);
    enterRoom(0, '');
    const fd = G.floor.def; G.banner = { title: 'FLOOR ' + n, sub: fd ? fd.name : '', line: '', t: 2.6, max: 2.6 };
    if (n >= 3 && save.unlocked.chars.indexOf('sable') < 0) { /* meta unlock evaluated at run end */ }
  }

  // ---------- run end ----------
  function endRun(won) {
    if (!G.run || G.run.over) return;
    G.run.over = true; G.run.won = won; G.run.time = (G.tick - G.run.startTick) / 60;
    const summary = runSummary();
    if (G.role === 'host') emitEv('end', summary);
    finishRun(summary);
  }
  function runSummary() {
    const r = G.run;
    const ps = G.players.filter(Boolean).map(p => {
      let fav = null, fn = 0; for (const k in p.shots) if (p.shots[k] > fn) { fn = p.shots[k]; fav = k; }
      return { idx: p.idx, name: p.name, char: p.char.id, kills: p.kills, dmg: Math.round(p.dmgDealt), hitsTaken: p.hitsTaken, revives: p.revives, fav: fav ? (reg.weapons[fav] || {}).name : 'Rivet Pistol', bot: p.bot, scrap: p.scrap, relics: p.relics.length };
    });
    if (G.duel) return { duel: true, won: true, score: G.duel.score.slice(), winner: G.duel.winner, floor: 1, time: Math.round(r.time || 0), kills: 0, players: ps, boss: null, mode: G.role };
    return { won: r.won, floor: G.floor ? G.floor.n : 1, time: Math.round(r.time || (G.tick - r.startTick) / 60), kills: r.kills, rooms: r.roomsCleared || 0, players: ps, boss: r.bossKilled || null, mode: G.role };
  }
  function finishRun(summary) {
    G.state = 'results';
    if (summary.duel) { if (BW.audio) BW.audio.music('results'); G.lastSummary = summary; clearCheckpoint(); if (BW.ui) BW.ui.showResults(summary); return; }
    // meta (records are measured against the save before this run)
    summary.rec = { floor: save.runs > 0 && summary.floor > save.bestFloor, fastest: summary.won && save.fastestWinMs > 0 && summary.time * 1000 < save.fastestWinMs, firstWin: summary.won && !save.wins };
    save.runs++; if (summary.won) { save.wins++; if (!save.fastestWinMs || summary.time * 1000 < save.fastestWinMs) save.fastestWinMs = summary.time * 1000; }
    save.bestFloor = Math.max(save.bestFloor, summary.floor); save.kills += summary.players.reduce((a, p) => a + (p.idx === G.me ? p.kills : 0), 0);
    if (!summary.won && summary.floor === 1) save.floor1Deaths = (save.floor1Deaths || 0) + 1;
    if (summary.time * 1000 > save.bestTimeMs) save.bestTimeMs = summary.time * 1000;
    const newly = [];
    const meta = reg.meta;
    if (meta) for (const u of meta.unlocks) {
      const list = u.type === 'char' ? save.unlocked.chars : u.type === 'weapon' ? save.unlocked.weapons : save.unlocked.items;
      if (list.indexOf(u.target) >= 0) continue;
      let ok = false; try { ok = !!u.test(save, summary); } catch (e) { }
      if (ok) { list.push(u.target); newly.push(u); }
    }
    summary.unlocks = newly.map(u => ({ id: u.id, type: u.type, target: u.target, hint: u.hint }));
    if (meta && meta.awards.length) {
      const used = new Set();
      for (const ps of summary.players) {
        let best = null, bs = -1e9;
        for (const a of meta.awards) { if (used.has(a.id)) continue; let s = 0; try { s = a.score(ps, summary); } catch (e) { } if (s > bs) { bs = s; best = a; } }
        if (best) { used.add(best.id); ps.award = { title: best.title, desc: best.desc }; }
      }
    }
    writeSave();
    if (newly.length) sfx('unlock', 1);
    if (BW.audio) BW.audio.music('results');
    G.lastSummary = summary;
    clearCheckpoint();
    if (BW.ui) BW.ui.showResults(summary);
  }

  // ---------- events (host -> guest reliable stream) ----------
  function emitEv(type, ...args) { if (G.role !== 'host' || !BW.net) return; BW.net.pushEvent(type, args); }
  function isAuth() { return G.role !== 'guest'; }
  // applied on the guest, in order
  function applyEvent(type, a) {
    const me = G.players[G.me];
    switch (type) {
      case 'room': {
        enterRoom(a[0], a[1], false);
        const p0 = G.players[0], p1 = G.players[1];
        if (p0) { p0.x = a[2]; p0.y = a[3]; } if (p1) { p1.x = a[4]; p1.y = a[5]; p1.safeX = a[4]; p1.safeY = a[5]; }
        musicForRoom(G.room); sfx('door_open', 0.4);
        if (BW.net) BW.net.onRoomChange();
        break;
      }
      case 'wave': toast('Wave ' + (a[0] + 1) + '/' + a[1], 2, 1.4); if (a[0] === 0) { sfx('door_slam', 1); addTrauma(0.35); toast('Doors sealed', 2, 1.4); if (BW.audio) BW.audio.setLayers(3); } break;
      case 'clear': { G.run.cleared[a[0]] = 1; if (G.room && G.room.idx === a[0]) { G.room.cleared = true; G.room.st.cleared = true; G.room.locked = false; } sfx('room_clear', 1); if (G.room && G.room.type === 'boss') { G.flash = 0.3; G.flashColor = '#ffffff'; addTrauma(1); const bid = G.floor.def && G.floor.def.boss, bd = reg.bosses[bid]; if (bid && G.run.bkMark !== bid + ':' + G.floor.n) { G.run.bkMark = bid + ':' + G.floor.n; G.run.bossKilled = bid; save.bossKills[bid] = (save.bossKills[bid] || 0) + 1; writeSave(); } bossDownFx(G.room.w / 2, G.room.h / 2 - 30, bd ? bd.name : 'BOSS'); } else roomClearFx(); if (BW.audio) { BW.audio.setLayers(1); if (G.room && G.room.type === 'boss') BW.audio.music(G.floor.def ? G.floor.def.music : 'f1'); } break; }
      case 'spawnP': { const k = spawnPickup(a[1], a[2] || null, a[3], a[4], a[5], a[6], a[7], a[0]); break; }
      case 'takeP': { for (const k of PK) if (k.alive && k.id === a[0]) { k.alive = false; if (k.kind === 'scrap') sfx('pickup_scrap', 0.5); else if (a[1] === G.me && (k.kind === 'heart' || k.kind === 'halfheart')) { sfx('pickup_heart', 0.8); fx('heal', me.x, me.y); } else if (a[1] === G.me) sfx('pickup_item', 0.8); } break; }
      case 'inv': { const p = G.players[a[0]]; if (p) { const prevSlot = p.slot; invApply(p, a[1]); if (p.idx === G.me && BW.net) BW.net.onInv(prevSlot); } break; }
      case 'hurt': { const p = G.players[a[0]]; if (p) { p.hp = a[2]; p.armor = a[3]; p.hitsTaken++; if (p.idx !== G.me || G.duel) { hurtFx(p, false); p.iframes = G.duel ? 0.6 : 1; } } break; }
      case 'down': { const p = G.players[a[0]]; if (p) { p.downed = true; p.hp = 0; sfx('downed', 1); toast((p.idx === G.me ? 'You are' : p.name + ' is') + ' down!', 2); } break; }
      case 'revive': { const p = G.players[a[0]]; if (p) { p.downed = false; p.hp = 2; p.iframes = 1.5; sfx('revive_done', 1); fx('heal', p.x, p.y); toast(p.name + ' is back up!', 1); } break; }
      case 'boss': { G.flash = 0.25; G.flashColor = '#fff'; sfx('boss_roar', 0.8); addTrauma(0.5); if (BW.audio && BW.audio.duck) BW.audio.duck(0.5, 0.8); toast('Phase ' + (a[0] + 1), 2, 1.5); if (BW.audio) BW.audio.setBossLayer(a[0]); break; }
      case 'floor': { G.map = genFloor(G.run.seed, a[0]); G.floor = { n: a[0], def: G.map.def }; G.run.floorN = a[0]; G.run.cleared = {}; G.run.visited = {}; G.run.roomState = {}; const fd = G.floor.def; G.banner = { title: 'FLOOR ' + a[0], sub: fd ? fd.name : '', line: '', t: 2.6, max: 2.6 }; break; }
      case 'chat': showChat(G.players[a[0]], a[1]); break;
      case 'pingM': addPing(a[0], a[1], a[2]); break;
      case 'bc': if (BW.net) BW.net.queueClear(a[0], a[1], a[2], a[3]); break;
      case 'tile': breakTile(a[0], a[1], false); break;
      case 'zone': if (BW.net) BW.net.queueZone(a); break;
      case 'zoneEnd': if (BW.net) BW.net.dropZone(a[0], a[1]); endMarker(a[0], a[1]); break;
      case 'toast': toast(a[0], a[1] || 0); break;
      case 'end': finishRun(a[0]); break;
      case 'duel': if (G.duel) { G.duel.score[0] = a[1]; G.duel.score[1] = a[2]; clearPool(PK); duelReset(a[0]); if (BW.net) BW.net.onRoomChange(); } break;
      case 'duelPt': if (G.duel) { G.duel.score[0] = a[1]; G.duel.score[1] = a[2]; G.duel.phase = 'over'; const wn = G.players[a[0]] ? G.players[a[0]].name : 'Diver'; G.banner = { title: wn.toUpperCase() + ' TAKES IT', sub: a[1] + '  -  ' + a[2], line: '', t: 2.4, max: 2.4 }; sfx('room_clear', 1); } break;
      case 'fx': fx(a[0], a[1], a[2]); break;
    }
  }

  // ---------- chat / ping ----------
  const CHATS = ['', 'Nice!', 'Help!', 'This way', 'Ready?'];
  function showChat(p, n) { if (!p) return; p.chatT = 2; p.chatN = n; sfx('chat_blip', 0.8); }
  function addPing(pi, x, y) { G.pings.push({ p: pi, x, y, t: 3 }); if (G.pings.length > 6) G.pings.shift(); sfx('ping', 0.8); }
  function doSocial(p, inp) {
    for (let n = 1; n <= 4; n++) if (inp.btn & (BTN.CHAT1 << (n - 1))) {
      showChat(p, n);
      if (G.role === 'host') emitEv('chat', p.idx, n); else if (G.role === 'guest' && p.idx === G.me && BW.net) BW.net.guestEvent('chat', n);
    }
    if (inp.btn & BTN.PING) {
      let x = p.x + Math.cos(p.aim) * 90, y = p.y + Math.sin(p.aim) * 90;
      const t = p.lockId ? enemyByNet(p.lockId) : null; if (t) { x = t.x; y = t.y; }
      x = Math.round(clamp(x, 8, G.room.w - 8)); y = Math.round(clamp(y, 8, G.room.h - 8));
      addPing(p.idx, x, y);
      if (G.role === 'host') emitEv('pingM', p.idx, x, y); else if (G.role === 'guest' && p.idx === G.me && BW.net) BW.net.guestEvent('ping', x, y);
    }
  }

  // ---------- per-player tick (host/solo authoritative) ----------
  function stepPlayerAuth(p, inp, dt) {
    p.in.mx = inp.mx; p.in.my = inp.my; p.in.aim = inp.aim; p.in.btn = inp.btn;
    if (p.iframes > 0) p.iframes -= dt; if (p.hurtT > 0) p.hurtT -= dt; if (p.chatT > 0) p.chatT -= dt; if (p.muzzle > 0) p.muzzle--;
    if (p.abilityCd > 0) p.abilityCd -= dt; if (p.abilityT > 0) p.abilityT -= dt;
    playerAimUpdate(p, inp);
    p.justDashed = false;
    movePlayer(p, inp, dt);
    if (p.justDashed) { sfx('dash', p.local ? 0.8 : 0.4); fx('dust', p.x, p.y); for (const id of p.relics) { const h = reg.items[id] && reg.items[id].hooks; if (h && h.onDash) try { h.onDash(api, p); } catch (e) { console.warn(e); } } }
    if (p.fellInPit) { p.fellInPit = false; if (!p.remote) applyHurt(p, 1); }
    if (p.downed) return;
    if (inp.btn & BTN.SWAP && p.weapons.length > 1) { p.slot = (p.slot + 1) % p.weapons.length; sfx('swap', 0.7); invChanged(p); }
    if (inp.btn & BTN.INTERACT) interact(p);
    if (inp.btn & BTN.ABILITY) useAbility(p);
    if (inp.btn & BTN.BOMB) useBomb(p, true);
    doSocial(p, inp);
    updateWeapon(p, inp, true, dt);
    const ab = p.char.ability; if (ab && ab.tick) try { ab.tick(api, p, dt); } catch (e) { console.warn(e); }
    for (const id of p.relics) { const h = reg.items[id] && reg.items[id].hooks; if (h && h.onTick) h.onTick(api, p, dt); }
    if (!p.panic && p.hp <= 2 && p.relics.indexOf('panic') >= 0) { p.panic = true; useBomb(p, false); }
  }
  function useAbility(p) {
    const ab = p.char.ability; if (!ab || p.abilityCd > 0) return;
    p.abilityCd = ab.cd; sfx('ability', 0.9); fx('ring', p.x, p.y, p.color);
    if (ab.dur) p.abilityT = ab.dur;
    if (ab.use) try { ab.use(api, p); } catch (e) { console.warn(e); }
  }
  function useBomb(p, consume) {
    if (consume) { if (p.bombs <= 0) return; p.bombs--; invChanged(p); }
    bombFx(p.x, p.y);
    if (isAuth()) { clearBullets(p.x, p.y, 160); for (const e of EN) if (e.alive && e.spawnT <= 0) { const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy); if (d < 160) damageEnemy(e, 20, p.idx, dx / (d || 1) * 12, dy / (d || 1) * 12, null); } }
  }
  function bombFx(x, y) { spawnParticle(x, y, 0, 0, 0.5, 160, '#bfefff', 0, 0, 1); spawnParticle(x, y, 0, 0, 0.3, 60, '#ffffff', 0, 0, 2); sfx('bomb', 1); addTrauma(0.6); hitStop(0.06); if (BW.audio && BW.audio.duck) BW.audio.duck(0.5, 0.5); }

  // ---------- AI buddy ----------
  const botIn = mkInput();
  function botInput(b) {
    const me = G.players[b.idx ^ 1]; const inp = botIn; inp.btn = 0; inp.mx = 0; inp.my = 0;
    b.botT = (b.botT || 0) - DT;
    let tx = b.x, ty = b.y;
    if (me && me.downed) { tx = me.x; ty = me.y; }
    else if (me) {
      const d = Math.hypot(me.x - b.x, me.y - b.y);
      if (d > 140) { tx = me.x; ty = me.y; } else if (d < 50) { tx = b.x + (b.x - me.x); ty = b.y + (b.y - me.y); }
      else { b.wob = (b.wob || 0) + DT; tx = b.x + Math.cos(b.wob) * 20; ty = b.y + Math.sin(b.wob * 1.3) * 20; }
      // go to the door the leader is heading to is handled by party pull
    }
    // dodge
    if (b.botT <= 0) {
      b.botT = 0.2; b.dodge = null;
      for (let i = 0; i < EB.length; i++) { const e = EB[i]; if (!e.alive) continue; const fx2 = e.x + e.vx * 0.4, fy2 = e.y + e.vy * 0.4; const dx = b.x - e.x, dy = b.y - e.y; const along = (dx * e.vx + dy * e.vy) / (e.spd || 1); if (along < 0 || along > e.spd * 0.4) continue; const perp = Math.abs(-dx * e.vy + dy * e.vx) / (e.spd || 1); if (perp < 12) { const s = (-dx * e.vy + dy * e.vx) > 0 ? 1 : -1; b.dodge = [-e.vy / e.spd * s, e.vx / e.spd * s]; if (b.dashCd <= 0 && perp < 6 && Math.random() < 0.5) inp.btn |= BTN.DASH; break; } }
    }
    let mx = tx - b.x, my = ty - b.y; const ml = Math.hypot(mx, my);
    if (ml > 4) { mx /= ml; my /= ml; } else { mx = 0; my = 0; }
    if (b.dodge) { mx = b.dodge[0]; my = b.dodge[1]; }
    inp.mx = Math.round(mx * 100) / 100; inp.my = Math.round(my * 100) / 100;
    const t = nearestEnemy(b.x, b.y, 300, -1);
    if (t && !(me && me.downed) && los(b.x, b.y, t.x, t.y)) { inp.aim = q8(Math.atan2(t.y - b.y, t.x - b.x) + (Math.random() - 0.5) * 0.28); inp.btn |= BTN.FIRE; }
    else inp.aim = q8(Math.atan2(my || 0.001, mx || 1));
    // ability use
    if (b.abilityCd <= 0 && t) { let near = 0; for (const e of EN) if (e.alive && Math.hypot(e.x - b.x, e.y - b.y) < 120) near++; if (near >= 3 || (G.bossRef && b.char.id === 'juno')) inp.btn |= BTN.ABILITY; }
    if (b.weapons.length > 1 && b.slot === 0 && Math.random() < 0.01) inp.btn |= BTN.SWAP;
    return inp;
  }

  // ---------- main sim tick ----------
  function hostTick() {
    G.tick++; G.time += DT;
    runTickTimers();
    const room = G.room;
    for (let i = 0; i < G.players.length; i++) {
      const p = G.players[i]; if (!p) continue;
      if (p.remote) {
        if (!p.connected || !BW.net) continue;
        const steps = BW.net.guestBacklog() > 6 ? 2 : 1; // catch up when the guest's input buffer grows
        for (let s = 0; s < steps; s++) { const gi = BW.net.nextGuestInput(); if (gi) stepPlayerAuth(p, gi, DT); else { if (p.iframes > 0) p.iframes -= DT; break; } }
        continue;
      }
      let inp;
      if (p.local) inp = sampleLocal(p);
      else if (p.bot) inp = botInput(p);
      else continue;
      stepPlayerAuth(p, inp, DT);
    }
    updateRevives(DT);
    rebuildHash();
    updateEmitters(G.tick);
    updatePB(DT);
    updateEnemies(DT);
    updateEB(DT);
    updateZones(DT);
    updatePickups(DT, true);
    updateParticles(DT);
    updateRoomFlow(DT);
    checkDoors();
    if (G.duel) duelTick(DT);
    else if (allDown() && !G.run.over) { G.downT = (G.downT || 0) + DT; if (G.downT > 1.2) endRun(false); } else G.downT = 0;
    commonTick(DT);
    if (G.role === 'host' && BW.net) BW.net.hostTick();
  }
  function commonTick(dt) {
    if (G.trauma > 0) G.trauma = Math.max(0, G.trauma - 1.6 * dt);
    if (G.flash > 0) G.flash -= dt;
    for (let i = G.toasts.length - 1; i >= 0; i--) { G.toasts[i].t -= dt; if (G.toasts[i].t <= 0) G.toasts.splice(i, 1); }
    if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
    if (G.shopSay) { G.shopSay.t -= dt; if (G.shopSay.t <= 0) G.shopSay = null; }
    for (let i = G.pings.length - 1; i >= 0; i--) { G.pings[i].t -= dt; if (G.pings[i].t <= 0) G.pings.splice(i, 1); }
    if (G.run) G.run.time += dt;
    // camera
    const room = G.room; if (!room) return;
    let sx = 0, sy = 0, n = 0;
    for (const p of G.players) if (p && (p.connected || p.bot) && !p.downed) { sx += p.x; sy += p.y; n++; }
    if (!n) for (const p of G.players) if (p) { sx += p.x; sy += p.y; n++; }
    const me = G.players[G.me];
    const bz = G.bossRef; if (bz && bz.alive !== false && bz.hp > 0) { sx = sx / n * 0.7 + bz.x * 0.3; sy = sy / n * 0.7 + bz.y * 0.3; n = 1; }
    let tx = sx / n - VW / 2 + Math.cos(me.aim) * (me.firing ? 24 : 10), ty = sy / n - VH / 2 + Math.sin(me.aim) * (me.firing ? 24 : 10);
    if (room.w <= VW) tx = (room.w - VW) / 2; else tx = clamp(tx, -8, room.w - VW + 8);
    if (room.h <= VH) ty = (room.h - VH) / 2; else ty = clamp(ty, -8, room.h - VH + 8);
    G.cam.x += (tx - G.cam.x) * 0.08; G.cam.y += (ty - G.cam.y) * 0.08;
    // ambient bubbles
    if (Math.random() < 0.08) spawnParticle(G.cam.x + Math.random() * VW, G.cam.y + VH + 4, 0, -12 - Math.random() * 12, 6, 1 + (Math.random() < 0.3 ? 1 : 0), '#9fd8ff', 0, 0, 3);
  }
  function tick() {
    if (G.state !== 'play' && G.state !== 'pause') return;
    if (G.simPaused || G.waitNet) { commonPausedTick(); return; }
    if (G.state === 'pause' && G.role === 'solo') return;
    if (G.role === 'guest') { if (BW.net) BW.net.guestTick(); }
    else hostTick();
  }
  function commonPausedTick() { for (let i = G.toasts.length - 1; i >= 0; i--) { G.toasts[i].t -= DT; if (G.toasts[i].t <= 0) G.toasts.splice(i, 1); } }

  // ---------- loop ----------
  let acc = 0, last = 0, fpsAcc = 0, fpsN = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!last) last = now;
    let dt = (now - last) / 1000; last = now; if (dt > 0.25) dt = 0.25;
    fpsAcc += dt; fpsN++; if (fpsAcc >= 0.5) { G.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
    G.frame++;
    if (G.stamp) { G.stamp.t -= dt; if (G.stamp.t <= 0) G.stamp = null; }
    if (G.hitstop > 0) { G.hitstop -= dt; if (G.role === 'solo' && G.state === 'play') dt = 0; else G.hitstop = 0; }
    if (G.slowmo > 0) { G.slowmo -= dt; dt *= 0.4; }
    if (!G.testPaused) {
      acc += dt; let n = 0;
      while (acc >= DT && n < 5) { tick(); acc -= DT; n++; }
      if (n >= 5) acc = 0;
    }
    G.alpha = acc / DT;
    if (BW.net && BW.net.frame) BW.net.frame(dt);
    if (BW.render) BW.render.frame(dt);
    if (BW.ui && BW.ui.frame) BW.ui.frame(dt);
  }

  // ---------- starting runs ----------
  // opts: { char, buddy, seed, floor, room, mode, names:[..], chars:[c0,c1], role }
  function startRun(opts) {
    opts = opts || {};
    G.role = opts.role || 'solo'; G.me = G.role === 'guest' ? 1 : 0;
    newRun(opts);
    G.run.startTick = G.tick;
    G.buddy = G.role === 'solo' && !!opts.buddy;
    const chars = opts.chars || [opts.char || save.lastChar || 'rook', null];
    const p0 = makePlayer(0, chars[0], (opts.names && opts.names[0]) || save.name || 'You');
    G.players = [p0];
    if (G.role === 'solo') {
      p0.local = true;
      if (G.buddy) { const pick = reg.charList.filter(c => c.id !== p0.char.id && (!c.locked || save.unlocked.chars.indexOf(c.id) >= 0)); const bc = pick.length ? pick[(Math.random() * pick.length) | 0] : p0.char; const b = makePlayer(1, bc.id, 'Buddy'); b.bot = true; G.players.push(b); }
    } else {
      const p1 = makePlayer(1, chars[1] || 'rook', (opts.names && opts.names[1]) || 'Partner');
      G.players.push(p1);
      if (G.role === 'host') { p0.local = true; p1.remote = true; p1.connected = !opts.noPartner; }
      else { p1.local = true; p0.remote = true; }
    }
    if (G.players.length < 2) G.players.push(null);
    G.state = 'play'; G.toasts.length = 0; G.pings.length = 0; G.banner = null; G.trauma = 0; G.downT = 0;
    save.lastChar = p0.char.id; writeSave();
    G.duel = null;
    if (opts.mode === 'duel') { startDuel(); return; }
    const floorN = opts.floor || 1;
    if (G.role === 'guest') { G.map = genFloor(G.run.seed, floorN); G.floor = { n: floorN, def: G.map.def }; G.run.floorN = floorN; enterRoom(0, ''); musicForRoom(G.room); return; }
    startFloor(floorN);
    if (opts.room && opts.room !== 'start') gotoType(floorN, opts.room);
  }
  function gotoType(floorN, type) {
    if (G.role === 'guest') return false;
    if (!G.floor || G.floor.n !== floorN) startFloor(floorN);
    const r = G.map.rooms.find(r => r.type === type); if (!r) return false;
    enterRoom(r.idx, 's'); return true;
  }

  // ---------- duel (2-player online bonus mode) ----------
  // One arena, first to 3 rounds. Host-authoritative: player bullets that touch the other diver cost 1 heart.
  function startDuel() {
    const rng = mulberry((G.run.seed ^ 0xd0e1) >>> 0);
    const list = reg.roomList.filter(t => t.types.indexOf('duel') >= 0);
    const tpl = list.length ? list[(rng() * list.length) | 0] : null;
    const rd = { idx: 0, cx: 3, cy: 3, type: 'duel', size: 'DUEL', tpl, nb: { n: -1, e: -1, s: -1, w: -1 }, dist: 0, seed: (rng() * 2 ** 31) | 0 };
    G.map = { n: 1, def: floorDefN(1), cells: new Int16Array(49).fill(-1), rooms: [rd] }; G.map.cells[24] = 0;
    G.floor = { n: 1, def: G.map.def }; G.run.floorN = 1; G.run.mode = 'duel';
    G.duel = { score: [0, 0], round: 0, target: 3, phase: 'fight', t: 0, winner: -1 };
    G.room = null; enterRoom(0, '', true);
    if (BW.audio) { BW.audio.music('boss1'); BW.audio.setLayers(3); }
    if (G.role !== 'guest') duelRound();
  }
  function duelSpots() {
    const m = G.room.marks.B.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const pt = k => m[k] ? [m[k][0] * 16 + 8, m[k][1] * 16 + 8] : [G.room.w / 2 + (k & 1 ? 120 : -120), G.room.h / 2 + (k & 2 ? 60 : -60)];
    return [pt(0), pt(3), pt(1), pt(2)]; // diver spots are opposite corners, loot goes in the other two
  }
  function duelReset(round) {
    clearPool(EB); clearPool(PB); clearPool(EM); clearPool(ZN);
    const sp = duelSpots();
    for (let i = 0; i < 2; i++) {
      const p = G.players[i]; if (!p) continue;
      p.x = sp[i][0]; p.y = sp[i][1]; p.safeX = p.x; p.safeY = p.y; p.vx = p.vy = 0; p.dashT = 0;
      p.downed = false; p.reviveProg = 0; p.maxHp = 6; p.hp = 6; p.armor = 1; p.iframes = 1.5; p.abilityT = 0;
      if (isAuth()) { p.weapons = [newWeapon(p.char.start)]; p.slot = 0; p.abilityCd = 0; p.bombs = 0; computeStats(p); }
    }
    G.duel.round = round; G.duel.phase = 'fight'; G.duel.t = 0;
    G.banner = { title: 'ROUND ' + round, sub: G.duel.score[0] + '  -  ' + G.duel.score[1], line: 'First to ' + G.duel.target + '. Bullets hurt your partner now.', t: 2, max: 2 };
    sfx('door_slam', 0.8);
  }
  function duelRound(replay) {
    const round = G.duel.round + (replay ? 0 : 1);
    clearPool(PK);
    duelReset(round);
    for (const p of G.players) if (p) invChanged(p);
    // the same random gun waits in both free corners, a medkit in the middle on later rounds
    const sp = duelSpots(), w = rollWeapon(G.hostRng, { U: 50, R: 40, L: 10 });
    if (w) { spawnPickup('weapon', w.id, sp[2][0], sp[2][1], -1, 0, 1); spawnPickup('weapon', w.id, sp[3][0], sp[3][1], -1, 0, 1); }
    if (round > 1) spawnPickup('heart', null, G.room.w / 2, G.room.h / 2, -1, 0, 1);
    for (const k of PK) if (k.alive) { k.vx = k.vy = 0; }
    if (G.role === 'host') emitEv('duel', round, G.duel.score[0], G.duel.score[1]);
  }
  function duelHit(b) {
    for (let i = 0; i < G.players.length; i++) {
      const q = G.players[i]; if (!q || i === b.owner || q.downed || !(q.connected || q.bot)) continue;
      const dx = q.x - b.x, dy = q.y - 2 - b.y, rr = b.r + 4;
      if (dx * dx + dy * dy > rr * rr) continue;
      spawnSpark(b.x, b.y, b.color, 5);
      if (b.real && q.iframes <= 0 && q.dashI <= 0 && G.duel.phase === 'fight') { applyHurt(q, 1); q.iframes = 0.6; }
      if (b.splash) pbEnd(b, true); else b.alive = false;
      return true;
    }
    return false;
  }
  function duelTick(dt) {
    const D = G.duel;
    if (D.phase === 'fight') {
      for (let i = 0; i < 2; i++) {
        const p = G.players[i]; if (!p || !p.downed) continue;
        const w = i ^ 1; D.score[w]++; D.phase = 'over'; D.t = 2.6; D.last = w;
        const wn = G.players[w] ? G.players[w].name : 'Diver';
        G.banner = { title: wn.toUpperCase() + ' TAKES IT', sub: D.score[0] + '  -  ' + D.score[1], line: '', t: 2.4, max: 2.4 };
        if (G.role === 'host') emitEv('duelPt', w, D.score[0], D.score[1]);
        sfx('room_clear', 1);
        break;
      }
      // a disconnected opponent forfeits the round after the wait screen ends the run
    } else if (D.phase === 'over') {
      D.t -= dt;
      if (D.t <= 0) {
        if (D.score[0] >= D.target || D.score[1] >= D.target) { D.winner = D.score[0] >= D.target ? 0 : 1; D.phase = 'done'; endRun(true); }
        else duelRound();
      }
    }
  }

  // ---------- checkpoints (host refresh) ----------
  function fullState() {
    const r = G.run;
    return { seed: r.seed, floor: G.floor.n, room: G.room.idx, cleared: Object.keys(r.cleared).map(Number), visited: Object.keys(r.visited).map(Number), kills: r.kills, time: r.time, startTick: r.startTick,
      players: G.players.map(p => p ? { char: p.char.id, name: p.name, inv: invPack(p), x: Math.round(p.x), y: Math.round(p.y), downed: p.downed, kills: p.kills, dmg: Math.round(p.dmgDealt), hits: p.hitsTaken, rev: p.revives, sw: p.secondWind } : null),
      pickups: PK.filter(k => k.alive).map(k => [k.id, k.kind, k.ref || '', Math.round(k.x), Math.round(k.y), k.owner, k.price, k.value]),
      tiles: brokenTiles(), roomCleared: G.room.cleared, locked: G.room.locked };
  }
  function brokenTiles() { const out = []; const st = G.run.roomState; for (const k in st) { /* crates in other rooms are not tracked across refresh */ } return out; }
  function applyFull(f) {
    // guest builds (or rebuilds) the mirrored run
    if (!G.run || G.run.seed !== f.seed) { newRun({ seed: f.seed }); G.run.startTick = G.tick - Math.round((f.time || 0) * 60); }
    G.run.kills = f.kills; G.run.time = f.time;
    if (!G.floor || G.floor.n !== f.floor || !G.map) { G.map = genFloor(f.seed, f.floor); G.floor = { n: f.floor, def: G.map.def }; G.run.roomState = {}; }
    G.run.floorN = f.floor; G.run.cleared = {}; for (const c of f.cleared) G.run.cleared[c] = 1; G.run.visited = {}; for (const c of f.visited) G.run.visited[c] = 1;
    for (let i = 0; i < 2; i++) {
      const d = f.players[i]; if (!d) continue;
      let p = G.players[i];
      if (!p || p.char.id !== d.char) { const keep = p; p = makePlayer(i, d.char, d.name); if (keep) { p.local = keep.local; p.remote = keep.remote; } G.players[i] = p; }
      p.name = d.name; invApply(p, d.inv); p.downed = d.downed; p.kills = d.kills; p.dmgDealt = d.dmg; p.hitsTaken = d.hits; p.revives = d.rev; p.secondWind = d.sw;
    }
    for (const c of f.cleared) { const st = G.run.roomState[c]; if (st) st.cleared = true; }
    enterRoom(f.room, '');
    G.room.cleared = !!f.roomCleared; G.room.locked = !!f.locked;
    for (let i = 0; i < 2; i++) { const d = f.players[i], p = G.players[i]; if (d && p) { p.x = d.x; p.y = d.y; p.safeX = d.x; p.safeY = d.y; } }
    clearPool(PK); for (const k of f.pickups) spawnPickup(k[1], k[2] || null, k[3], k[4], k[5], k[6], k[7], k[0]);
    for (const k of PK) if (k.alive) { k.vx = k.vy = 0; k.t = 1; }
    musicForRoom(G.room);
  }
  function saveCheckpoint() { if (G.role !== 'host' || !BW.net || !BW.net.code || G.duel) return; try { sessionStorage.setItem('bw.ckpt.' + BW.net.code, JSON.stringify(fullState())); } catch (e) { } }
  function clearCheckpoint() { try { if (BW.net && BW.net.code) sessionStorage.removeItem('bw.ckpt.' + BW.net.code); } catch (e) { } }
  // host restores from a checkpoint after a refresh: restart the current room from its entrance
  function restoreCheckpoint(f, names) {
    startRun({ role: 'host', seed: f.seed, chars: [f.players[0].char, f.players[1] ? f.players[1].char : 'rook'], names, floor: f.floor, noPartner: true });
    G.run.cleared = {}; for (const c of f.cleared) G.run.cleared[c] = 1; G.run.kills = f.kills; G.run.roomState = {};
    for (let i = 0; i < 2; i++) { const d = f.players[i], p = G.players[i]; if (d && p) { invApply(p, d.inv); p.kills = d.kills; p.dmgDealt = d.dmg; p.hitsTaken = d.hits; p.revives = d.rev; p.downed = false; p.hp = Math.max(p.hp, 2); } }
    G.room = null; enterRoom(f.room, '');
  }

  // ---------- host api for content hooks ----------
  const api = {
    get time() { return G.time; }, get tick() { return G.tick; }, get floor() { return G.floor ? G.floor.n : 1; }, get room() { return G.room; },
    rng: () => G.hostRng(),
    spawnBullet(x, y, ang, speed, bullet, opts) { return spawnEB(x, y, ang, speed, BULLET_KIND[bullet] || 0, opts, 1); },
    emitPattern(id, x, y, ang) { emitPattern(id, x, y, ang, 0); },
    damage(e, dmg, src) { return damageEnemy(e, dmg, src == null ? -1 : (src.idx != null ? src.idx : src), 0, 0, null); },
    heal(p, n) { p.hp = Math.min(p.maxHp, p.hp + n); fx('heal', p.x, p.y); if (G.role === 'host') emitEv('inv', p.idx, invPack(p)); },
    addArmor(p, n) { p.armor = Math.min(4, p.armor + n); if (G.role === 'host') emitEv('inv', p.idx, invPack(p)); },
    giveScrap(n) { for (const q of G.players) if (q) q.scrap += n; },
    spawnEnemy(id, x, y, opts) { return spawnEnemy(id, x, y, opts || { noTele: true }); },
    enemiesNear(x, y, r, out) { out = out || []; out.length = 0; for (const e of EN) if (e.alive && e.spawnT <= 0 && Math.hypot(e.x - x, e.y - y) < r + e.r) out.push(e); return out; },
    clearBullets(x, y, r) { clearBulletsNet(x, y, r); },
    fx(name, x, y, color) { fx(name, x, y, color); if (G.role === 'host') emitEv('fx', name, Math.round(x), Math.round(y)); },
    sfx(name, v) { sfx(name, v); },
    shake(a) { addTrauma(a); },
    toast(text) { toast(text, 0); if (G.role === 'host') emitEv('toast', text, 0); },
    partner(p) { return partnerOf(p); },
    spawnWall(x, y, ang, len, life, owner) { spawnZone('wall', x, y, ang, len, life, owner || 0); if (G.role === 'host') emitEv('zone', G.tick, 'wall', Math.round(x), Math.round(y), Math.round(ang * 1000), len, Math.round(life * 100), owner || 0); },
    revive(p, by) { if (p && p.downed) revivePlayer(p, by); },
    players() { return G.players.filter(Boolean); },
    nearestEnemy(x, y, r) { return nearestEnemy(x, y, r || 9999, -1); },
    get bossActive() { return !!G.bossRef; },
    giveItem(p, id) { giveItem(p, id); },
    spawnMarker(kind, x, y, life, owner) { endMarker(kind, owner); spawnZone(kind, x, y, 0, 0, life, owner || 0); if (G.role === 'host') emitEv('zone', G.tick, kind, Math.round(x), Math.round(y), 0, 0, Math.round(life * 100), owner || 0); },
    endMarker(kind, owner) { endMarker(kind, owner); if (G.role === 'host') emitEv('zoneEnd', kind, owner || 0); },
    giveWeapon(p, id) { giveWeapon(p, id, null); },
  };

  // ---------- test hooks ----------
  function give(id) {
    const p = G.players[G.me]; if (!p) return false;
    if (G.role === 'guest') return false;
    if (reg.weapons[id]) { giveWeapon(p, id, null); return true; }
    if (reg.items[id]) { giveItem(p, id); return true; }
    if (reg.consumables[id]) { giveCons(p, id); return true; }
    return false;
  }
  function skipRoom() {
    if (G.role === 'guest' || !G.room) return;
    for (const e of EN) if (e.alive) { e.alive = false; netSlot[e.netId] = 0; }
    clearPool(EB); G.room.queue.length = 0; G.room.lockT = -1; G.room.wave = G.room.waves; G.room.bossSpawned = true;
    clearRoom(G.room);
  }
  window.__bw = {
    get state() { return G.state; },
    get net() { return BW.net ? BW.net.info() : { role: 'solo', code: null, connected: false, rtt: 0, partner: null, lastSnapBytes: 0 }; },
    startSolo(opts) { startRun(Object.assign({ role: 'solo' }, opts || {})); if (BW.ui) BW.ui.hideAll(); return true; },
    host(opts) { return BW.ui.hostOnline(opts || {}); },
    join(code, opts) { return BW.ui.joinOnline(code, opts || {}); },
    get seed() { return G.run ? G.run.seed : G.seedNext; }, set seed(v) { G.seedNext = v; },
    god(on) { G.god = on === 'soft' ? 'soft' : on !== false; return G.god; },
    skipRoom, give, step(n) { for (let i = 0; i < (n || 1); i++) tick(); return G.tick; },
    pause(on) { G.testPaused = on !== false; },
    goto(floor, type) { return gotoType(floor || (G.floor ? G.floor.n : 1), type); },
    setInput(i, inp) { G.inputOverride[i] = inp; },
    get run() { return G.run; }, get players() { return G.players; }, get enemies() { return EN.filter(e => e.alive); },
    get room() { return G.room; }, get map() { return G.map; }, get G() { return G; },
    counts() { return { enemies: countAlive(EN), eBullets: countAlive(EB), pBullets: countAlive(PB), particles: countAlive(PT), pickups: countAlive(PK) }; },
    pickups() { return PK.filter(k => k.alive).map(k => ({ id: k.id, kind: k.kind, ref: k.ref, x: k.x, y: k.y, owner: k.owner, price: k.price })); },
    spawn(id, x, y, opts) { return spawnEnemy(id, x, y, opts || { noTele: true }); },
    emit(id, x, y, ang) { emitPattern(id, x, y, ang || 0, 0); },
  };

  // ---------- exports ----------
  BW.E = {
    DT, TILE, VW, VH, T, BTN, EDGE_MASK, COLORS, TAU, CHATS, DEFAULT_KEYS, ACTION_LABELS, AIM_CONE,
    EB, PB, PT, EN, PK, EM, ZN, netSlot, settings, save, keys, touch, api,
    saveSettings, writeSave, applyAudio, rebuildKeyMap, clamp, angDiff, q8, dq8, mulberry,
    startRun, enterRoom, loadRoom, genFloor, tileAt, solidMove, solidBullet, los, makePlayer, computeStats, curWeapon, newWeapon,
    movePlayer, playerAimUpdate, updateWeapon, updatePB, updateEB, updateEmitters, updateParticles, updatePickups, updateZones, commonTick, rebuildHash,
    startEmitter, spawnEnemy, killEnemy, deathFx, spawnZone, clearBullets, spawnPickup, interactTarget, pickupLabel, fx, toast, addTrauma, sfx,
    applyEvent, applyFull, fullState, invPack, invApply, hurtPlayer, applyHurt, downPlayer, revivePlayer, endRun, finishRun, runSummary, restoreCheckpoint,
    sampleLocal, doSocial, useBomb, bombFx, stepPlayerAuth, laserHitsPlayer, enemyByNet, nearestEnemy, alloc, clearPool, countAlive, showChat, addPing,
    duelRound, hurtFx, abilityMods, floorDefN, gotoType, saveCheckpoint, clearCheckpoint, takeEdge, clearEdges, actHeld, frame, bossIntro, contactDmg, BULLET_KIND, CHATS_N: 4, partnerOf,
  };
  BW.engineBoot = function () {
    applyAudio();
    VOLATILE_PAT = reg.patterns.volatile16;
    requestAnimationFrame(frame);
  };
})();
