// Toss Up: menus, local play, online rooms, HUD and the main loop.
import * as THREE from './three.module.min.js';
import { Renderer, DudeMesh, PALETTE, HATS, FACES, mapThumb } from './render.js';
import { Game } from './game.js';
import { MAPS, buildMap } from './maps.js';
import { Bot } from './bots.js';
import { sfx, unlock, isMuted, setMuted } from './audio.js';
import { initInput, readKeys, readPad, pads, padPressedAny, padStart, initTouch, readTouch, keyListeners } from './input.js';
import { Room, newRoomCode, cleanCode, registerRoom, roomExists, MAX_PLAYERS } from './net.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const SPEED = Math.max(0.1, +params.get('speed') || 1);
const isTouch = matchMedia('(pointer: coarse)').matches && ('ontouchstart' in window);
const R = new Renderer($('c'));
initInput($('c'));
initTouch($('touch'));

// ---------------- looks ----------------
const NAMES = ['Mochi', 'Bao', 'Gyoza', 'Wonton', 'Pierogi', 'Momo', 'Shumai', 'Ravioli', 'Pelmeni', 'Mandu', 'Knish', 'Samosa', 'Tortellini', 'Har Gow', 'Khinkali', 'Empanada'];
const pick = a => a[Math.floor(Math.random() * a.length)];
let usedNames = [];
function randomLook(avoid = []) {
  const cols = PALETTE.map(p => p[1]).filter(c => !avoid.includes(c));
  let names = NAMES.filter(n => !usedNames.includes(n));
  if (!names.length) { usedNames = []; names = NAMES; }
  const name = pick(names); usedNames.push(name);
  return { name, color: pick(cols.length ? cols : PALETTE.map(p => p[1])), hat: pick(HATS)[0], face: pick(FACES)[0] };
}
function load(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
let myLook = load('tossup.look', null) || randomLook();
save('tossup.look', myLook);
const myId = Math.random().toString(36).slice(2, 10);

// ---------------- state ----------------
let mode = 'attract';      // attract | local | host | client
let game = null, seats = [], paused = false, view = null, lastSnap = null;
let localCfg = load('tossup.local', null) || { lvl: 1, wins: 3, map: -1 };
let slots = [{ ctrl: isTouch ? 'touch' : 'kb1', look: myLook }, { ctrl: 'bot' }, { ctrl: 'bot' }, { ctrl: 'bot' }];
let mySeat = -1;
const hud = { feed: [], lastCount: -1, shownResults: false, round: 0, hintT: 0 };

// ---------------- screens ----------------
function show(id) {
  for (const s of ['home', 'local', 'online', 'lobby']) $(s).classList.toggle('hidden', s !== id);
  const inGame = !id;
  $('hud').classList.toggle('hidden', !inGame);
  $('bPause').classList.toggle('hidden', !inGame);
  const touchOn = inGame && isTouch && (mode === 'client' || mode === 'host' || slots.some(s => s.ctrl === 'touch'));
  $('touch').classList.toggle('hidden', !touchOn);
  document.body.classList.toggle('touching', touchOn);
}
function toast(msg, ms = 2400) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), ms); }
function modal(html, onClose) {
  $('modalBody').innerHTML = html; $('modal').classList.remove('hidden');
  modal.onClose = onClose;
  $('modalBody').querySelectorAll('[data-close]').forEach(b => b.onclick = closeModal);
}
function closeModal() { $('modal').classList.add('hidden'); const f = modal.onClose; modal.onClose = null; if (f) f(); }
$('modal').addEventListener('click', e => { if (e.target === $('modal') && !modal.locked) closeModal(); });

function updateMute() { $('bMute').textContent = isMuted() ? '🔇' : '🔊'; }
$('bMute').onclick = () => { unlock(); setMuted(!isMuted()); updateMute(); };
updateMute();
$('bHelp').onclick = () => { sfx.click(); modal(document.getElementById('tplHelp').innerHTML); };
document.addEventListener('pointerdown', unlock, { once: false });
document.addEventListener('keydown', unlock, { once: false });
document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { sfx.click(); show('home'); });
if (isTouch) $('mobileNote').textContent = 'On a phone? Local multiplayer needs a keyboard or controllers, but solo vs bots and online rooms work with on-screen buttons.';

// ---------------- attract mode (bots brawling behind the menu) ----------------
function startAttract() {
  mode = 'attract'; paused = false;
  const looks = [];
  usedNames = [];
  seats = Array.from({ length: 4 }, () => { const l = randomLook(looks.map(x => x.color)); looks.push(l); return { name: l.name, look: l, kind: 'bot', botLevel: 1 }; });
  game = new Game({ seats, map: -1, winsToWin: 999 });
  R.setRoster(seats.map(s => s.look));
  mapReady = -1;
}
let mapReady = -1;

// ---------------- local setup ----------------
function ctrlLabel(c) {
  return { kb1: 'Keyboard 1 (WASD)', kb2: 'Keyboard 2 (Arrows)', touch: 'Touch buttons', bot: 'Bot' }[c] || ('Controller ' + (+c.slice(3) + 1));
}
function renderSlots() {
  const opts = ['kb1', 'kb2', 'pad0', 'pad1', 'pad2', 'pad3', ...(isTouch ? ['touch'] : []), 'bot'];
  $('slots').innerHTML = slots.map((s, i) => {
    const look = s.ctrl === 'bot' ? null : s.look;
    return `<div class="slot"><div class="who"><span class="dot" style="background:${look ? look.color : '#666'}"></span><span>${look ? esc(look.name) : 'Bot ' + (i + 1)}</span><span style="flex:1"></span>${i > 0 ? `<button class="small" data-rm="${i}">✕</button>` : ''}</div>
      <select data-ctrl="${i}">${opts.map(o => `<option value="${o}" ${o === s.ctrl ? 'selected' : ''}>${ctrlLabel(o)}</option>`).join('')}</select>
      ${look ? `<button class="small" data-cust="${i}">Customize</button>` : '<span class="note">Random look, questionable morals</span>'}</div>`;
  }).join('');
  $('slots').querySelectorAll('[data-ctrl]').forEach(el => el.onchange = () => {
    const i = +el.dataset.ctrl, v = el.value;
    for (const s of slots) if (s !== slots[i] && s.ctrl === v && v !== 'bot') s.ctrl = 'bot';
    slots[i].ctrl = v;
    if (v !== 'bot' && !slots[i].look) slots[i].look = randomLook(slots.filter(s => s.look).map(s => s.look.color));
    renderSlots();
  });
  $('slots').querySelectorAll('[data-rm]').forEach(el => el.onclick = () => { slots.splice(+el.dataset.rm, 1); renderSlots(); });
  $('slots').querySelectorAll('[data-cust]').forEach(el => el.onclick = () => { const i = +el.dataset.cust; customize(slots[i].look, () => { if (i === 0) { myLook = slots[0].look; save('tossup.look', myLook); } renderSlots(); }); });
  $('bAddBot').disabled = slots.length >= 8;
}
$('bAddBot').onclick = () => { if (slots.length < 8) { slots.push({ ctrl: 'bot' }); renderSlots(); } };
$('bFillBots').onclick = () => { while (slots.length < 6) slots.push({ ctrl: 'bot' }); renderSlots(); };
function segBind(id, get, set) {
  const el = $(id);
  const paint = () => el.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.v === get()));
  el.querySelectorAll('button').forEach(b => b.onclick = () => { sfx.click(); set(+b.dataset.v); paint(); });
  paint(); return paint;
}
segBind('lvlSeg', () => localCfg.lvl, v => { localCfg.lvl = v; save('tossup.local', localCfg); });
segBind('winSeg', () => localCfg.wins, v => { localCfg.wins = v; save('tossup.local', localCfg); });

function mapCards(container, selected, onPick, votes) {
  const cards = [`<button class="map rand ${selected === -1 ? 'on' : ''}" data-m="-1">🎲<span class="lbl">Random<small>A new arena every round</small></span>${votes ? `<span class="votes">${(votes[-1] || []).map(c => `<i style="background:${c}"></i>`).join('')}</span>` : ''}</button>`];
  MAPS.forEach((m, i) => cards.push(`<button class="map ${selected === i ? 'on' : ''}" data-m="${i}" title="${esc(m.blurb)}"><img alt="" data-thumb="${i}"><span class="lbl">${esc(m.name)}<small>${esc(m.hazard)}</small></span>${votes ? `<span class="votes">${(votes[i] || []).map(c => `<i style="background:${c}"></i>`).join('')}</span>` : ''}</button>`));
  container.innerHTML = cards.join('');
  container.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { sfx.click(); onPick(+b.dataset.m); });
  fillThumbs(container);
}
function fillThumbs(container) {
  const imgs = [...container.querySelectorAll('img[data-thumb]')];
  let k = 0;
  const step = () => { if (k >= imgs.length) return; const im = imgs[k++]; im.src = mapThumb(+im.dataset.thumb); setTimeout(step, 30); };
  step();
}
function renderLocalMaps() { mapCards($('localMaps'), localCfg.map, m => { localCfg.map = m; save('tossup.local', localCfg); renderLocalMaps(); }); }

$('bLocal').onclick = () => { sfx.click(); unlock(); if (slots[0]) slots[0].look = myLook; renderSlots(); renderLocalMaps(); $('touchWarn').classList.toggle('hidden', !isTouch); show('local'); };
$('bStart').onclick = () => { sfx.click(); startLocal(); };

function startLocal(cfg) {
  if (cfg) { if (cfg.slots) slots = cfg.slots; Object.assign(localCfg, cfg); }
  const humans = slots.filter(s => s.ctrl !== 'bot');
  usedNames = humans.map(s => s.look.name);
  const kbHumans = humans.filter(s => s.ctrl === 'kb1' || s.ctrl === 'kb2');
  const used = humans.map(s => s.look.color);
  seats = slots.map((s, i) => {
    if (s.ctrl === 'bot') { const l = randomLook(used); used.push(l.color); l.name = l.name + ' Bot'; return { name: l.name, look: l, kind: 'bot', botLevel: localCfg.lvl }; }
    return { name: s.look.name, look: s.look, kind: 'local', ctrl: kbHumans.length === 1 && kbHumans[0] === s ? 'kbAll' : s.ctrl, human: true };
  });
  if (seats.length < 2) { toast('You need at least two Dumplings. Add a bot.'); return; }
  mode = 'local'; paused = false;
  game = new Game({ seats, map: localCfg.map, winsToWin: localCfg.wins, botLevel: localCfg.lvl });
  game.maxTicks = 8 * Math.ceil(SPEED);
  R.setRoster(seats.map(s => s.look)); mapReady = -1;
  resetHud(); show(null);
  const h = seats.filter(s => s.kind === 'local');
  hud.hint = h.length ? h.map(s => s.ctrl === 'kbAll' ? `${s.name}: WASD or arrows move, Space jump, G punch, hold H grab (or mouse)` : s.ctrl === 'kb1' ? `${s.name}: WASD, Space/F jump, G punch, H grab` : s.ctrl === 'kb2' ? `${s.name}: Arrows, RCtrl/L jump, K punch, J grab` : s.ctrl === 'touch' ? `${s.name}: stick to move, hold Grab, then Jump to lift` : `${s.name}: stick, A jump, X punch, hold B/RB grab`).join(' · ') : 'Bots only. Grab some popcorn.';
}

// ---------------- customize ----------------
let prevR = null, prevScene = null, prevMesh = null, prevRaf = 0;
function customize(look, done) {
  const draft = { ...look };
  modal(`<button class="x" data-close>✕</button><h2>Dress up your Dumpling</h2>
    <div class="cust"><canvas class="prev" id="prevCv" width="480" height="560"></canvas>
    <div><h3 style="margin-top:0">Name</h3><input type="text" id="cuName" maxlength="14" value="${esc(draft.name)}" style="width:100%">
    <h3>Color</h3><div class="swatches" id="cuCol">${PALETTE.map(([n, c]) => `<button title="${n}" style="background:${c}" data-c="${c}"></button>`).join('')}</div>
    <h3>Hat</h3><div class="opts" id="cuHat">${HATS.map(([k, n]) => `<button data-h="${k}">${n}</button>`).join('')}</div>
    <h3>Face</h3><div class="opts" id="cuFace">${FACES.map(([k, n]) => `<button data-f="${k}">${n}</button>`).join('')}</div>
    <div class="row" style="margin-top:18px"><button class="big" id="cuSave" style="min-width:160px">Looking good</button><button class="small" id="cuRand">Surprise me</button></div></div></div>`, () => { cancelAnimationFrame(prevRaf); });
  const paint = () => {
    $('cuCol').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c === draft.color));
    $('cuHat').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.h === draft.hat));
    $('cuFace').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.f === draft.face));
    buildPreview(draft);
  };
  $('cuCol').querySelectorAll('button').forEach(b => b.onclick = () => { sfx.click(); draft.color = b.dataset.c; paint(); });
  $('cuHat').querySelectorAll('button').forEach(b => b.onclick = () => { sfx.click(); draft.hat = b.dataset.h; paint(); });
  $('cuFace').querySelectorAll('button').forEach(b => b.onclick = () => { sfx.click(); draft.face = b.dataset.f; paint(); });
  $('cuRand').onclick = () => { sfx.click(); const r = randomLook(); draft.color = r.color; draft.hat = r.hat; draft.face = r.face; paint(); };
  $('cuSave').onclick = () => { sfx.click(); draft.name = ($('cuName').value.trim() || draft.name).slice(0, 14); Object.assign(look, draft); closeModal(); done && done(); };
  paint();
}
function buildPreview(look) {
  const cv = $('prevCv'); if (!cv) return;
  if (!prevR) {
    prevR = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    prevScene = new THREE.Scene();
    prevScene.add(new THREE.HemisphereLight('#ffffff', '#443355', 1.4));
    const d = new THREE.DirectionalLight('#ffffff', 1.6); d.position.set(2, 4, 5); prevScene.add(d);
  } else if (prevR.domElement !== cv) {
    prevR.dispose(); prevR = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  }
  prevR.setSize(240, 280, false); prevR.setPixelRatio(2);
  if (prevMesh) prevMesh.dispose(prevScene);
  prevMesh = new DudeMesh(look, prevScene);
  const cam = new THREE.PerspectiveCamera(35, 240 / 280, 0.1, 50); cam.position.set(0, 1.4, 4.6); cam.lookAt(0, 1.05, 0);
  cancelAnimationFrame(prevRaf);
  const base = [0, 1.78, 0, 0, 1.28, 0, 0, 0.8, 0, -0.5, 0.95, 0.1, 0.5, 0.95, 0.1, -0.2, 0.15, 0, 0.2, 0.15, 0];
  const loop = (now) => {
    const t = now / 1000, y = Math.sin(t * 0.8) * 0.7;
    const pts = base.slice(); pts[1] += Math.sin(t * 3) * 0.02; pts[10] += Math.sin(t * 2) * 0.05; pts[13] += Math.sin(t * 2 + 1) * 0.05;
    const c = Math.cos(y), s = Math.sin(y);
    for (let i = 0; i < 7; i++) { const x = pts[i * 3], z = pts[i * 3 + 2]; pts[i * 3] = x * c + z * s; pts[i * 3 + 2] = -x * s + z * c; }
    prevMesh.update({ alive: true, f: 0, yaw: y, pts }, t, 1 / 60);
    prevR.render(prevScene, cam);
    if (!$('modal').classList.contains('hidden') && $('prevCv')) prevRaf = requestAnimationFrame(loop);
  };
  prevRaf = requestAnimationFrame(loop);
}
$('bCustom').onclick = () => { sfx.click(); unlock(); customize(myLook, () => { save('tossup.look', myLook); if (slots[0]) slots[0].look = myLook; }); };

// ---------------- HUD ----------------
function resetHud() {
  hud.feed = []; hud.lastCount = -1; hud.shownResults = false; hud.round = 0; hud.hintT = 12;
  $('feed').innerHTML = ''; $('banner').innerHTML = ''; $('tags').innerHTML = ''; hud.tags = [];
  $('chips').innerHTML = seats.map((s, i) => `<div class="chip ${i === mySeat || s.human ? 'me' : ''}" style="--c:${s.look.color}" id="chip${i}"><b>${esc(s.name)}</b><div class="pips"></div><div class="stun"><span></span></div></div>`).join('');
  hud.tags = seats.map((s, i) => { const d = document.createElement('div'); d.className = 'tagname' + (s.human || i === mySeat ? ' me' : ''); d.style.setProperty('--c', s.look.color); d.textContent = s.name; $('tags').appendChild(d); return d; });
}
function banner(html, cls = 'pop') { const b = $('banner'); if (b.dataset.html === html) return; b.dataset.html = html; b.innerHTML = html ? `<div class="${cls}">${html}</div>` : ''; }
function popWord(p, text, color) {
  if (!p) return;
  const [x, y, vis] = R.project(p); if (!vis) return;
  const d = document.createElement('div'); d.className = 'popword'; d.textContent = text; d.style.left = x + 'px'; d.style.top = y + 'px'; if (color) d.style.setProperty('--c', color);
  $('hud').appendChild(d); setTimeout(() => d.remove(), 950);
}
function addFeed(msg) {
  const d = document.createElement('div'); d.textContent = msg; $('feed').prepend(d);
  while ($('feed').children.length > 5) $('feed').lastChild.remove();
  setTimeout(() => d.remove(), 6000);
}
let hudTick = 0;
function updateHud(s, dt) {
  if (!s || mode === 'attract') return;
  const def = MAPS[s.m];
  // banners from phase
  if (s.ph === 'count') {
    const n = Math.ceil(s.pt);
    if (n !== hud.lastCount && n <= 3 && n > 0) { hud.lastCount = n; sfx.count(n); }
    banner(n > 3 ? `Round ${s.r}<small>${esc(def.name)}: ${esc(def.blurb)}</small>` : `${n}<small>Round ${s.r} · ${esc(def.name)}</small>`);
  } else if (s.ph === 'play') {
    hud.lastCount = -1;
    banner(s.t < 0.9 ? 'TOSS!' : '');
  } else if (s.ph === 'end') {
    const w = s.rw >= 0 ? seats[s.rw] : null;
    banner(w ? `<span style="color:${w.look.color}">${esc(w.name)}</span> takes the round!` : 'Nobody wins. Impressive.');
  } else if (s.ph === 'match' && !hud.shownResults) { hud.shownResults = true; banner(''); setTimeout(() => showResults(s), 1600); }
  // timer
  const tm = $('timer');
  if (s.ph === 'play') { tm.classList.toggle('sd', !!s.sd); tm.textContent = s.sd ? 'SUDDEN TOSS' : `${def.name} · ${Math.floor(s.t)}s`; }
  else tm.textContent = `Round ${s.r} · first to ${game ? game.winsToWin : clientWins}`;
  // wind
  const wind = $('wind');
  if (s.ws && s.ws[0]) {
    const ang = Math.atan2(s.ws[2], s.ws[1]) * 180 / Math.PI;
    wind.classList.remove('hidden');
    wind.innerHTML = `<span class="arrow" style="transform:rotate(${ang}deg)">➜</span> ${s.ws[0] === 1 ? 'Gust incoming, grab something!' : 'HOLD ON!'}`;
  } else wind.classList.add('hidden');
  // chips (10 Hz)
  hudTick -= dt;
  if (hudTick <= 0) {
    hudTick = 0.1;
    const wins = game ? game.winsToWin : clientWins;
    s.d.forEach((d, i) => {
      const c = $('chip' + i); if (!c) return;
      c.classList.toggle('out', !d[0]);
      const pips = c.querySelector('.pips');
      const html = Array.from({ length: wins }, (_, k) => `<i class="${k < s.w[i] ? 'on' : ''}"></i>`).join('');
      if (pips.dataset.h !== html) { pips.innerHTML = html; pips.dataset.h = html; }
      c.querySelector('.stun span').style.width = ((d[1] & 1) ? 100 : Math.min(100, d[3])) + '%';
    });
  }
  // hint
  if (hud.hintT > 0) { hud.hintT -= dt; $('hint').textContent = hud.hint || ''; $('hint').style.opacity = hud.hintT > 1 ? 1 : Math.max(0, hud.hintT); }
}
function updateTags(v) {
  if (!hud.tags || !v) return;
  v.d.forEach((d, i) => {
    const el = hud.tags[i]; if (!el) return;
    if (!d.alive || mode === 'attract') { el.style.display = 'none'; return; }
    const [x, y, vis] = R.project([d.pts[0], d.pts[1] + 0.85, d.pts[2]]);
    el.style.display = vis ? '' : 'none'; el.style.left = x + 'px'; el.style.top = y + 'px';
  });
}

// ---------------- events -> sound and fx ----------------
const HIT_WORDS = ['BONK', 'WHAP', 'POW', 'BOOP', 'SMACK', 'THWACK'];
function handleEvents(evs, quiet) {
  for (const e of evs) {
    const p = e.p, col = e.a >= 0 && seats[e.a] ? seats[e.a].look.color : null;
    switch (e.type) {
      case 'hit': if (!quiet) sfx.hit(e.s); R.puff(p, 0.35, '#ffffff', 4, 2); R.sparks(p, e.s > 1 ? 10 : 5); R.shake(0.05 * e.s); if (e.s > 1 && Math.random() < 0.6) popWord(p, pick(HIT_WORDS) + '!', col); break;
      case 'swing': if (!quiet) sfx.swing(); break;
      case 'jump': if (!quiet) sfx.jump(); if (p) R.puff([p[0], p[1] - 1.2, p[2]], 0.3, '#ffffff', 3, 1.2); break;
      case 'grab': case 'grabw': if (!quiet) sfx.grab(); break;
      case 'lift': if (!quiet) sfx.lift(); break;
      case 'toss': if (!quiet) sfx.toss(); break;
      case 'yeet': if (!quiet) sfx.yeet(); R.shake(0.12); popWord(p, pick(['YEET!', 'BYE!', 'TOSSED!', 'SEE YA!']), col); break;
      case 'ko': if (!quiet) sfx.ko(); R.sparks(p, 12); popWord(p, 'KO!', '#ffd23f'); break;
      case 'wake': if (!quiet) sfx.wake(); break;
      case 'thud': if (!quiet) sfx.thud(e.s); R.puff(p, 0.4 + e.s * 0.15, '#f4efe6', 5, 2); if (e.s > 1.6) R.shake(0.08 * e.s); break;
      case 'thudp': if (!quiet) sfx.thud(0.7); break;
      case 'bonk': if (!quiet) sfx.bonk(); R.sparks(p, 10, '#ffffff'); R.shake(0.1 * (e.s || 1)); popWord(p, 'BONK!', '#ffffff'); break;
      case 'out': {
        if (!quiet) sfx.out(e.how);
        const c = e.how === 'splash' ? '#bfe6ff' : e.how === 'burn' ? '#ff8a2a' : '#ffffff';
        R.puff(p, 1.0, c, 12, 5); R.shake(0.15);
        if (e.msg && mode !== 'attract') addFeed(e.msg);
        popWord([p[0], p[1] + 1, p[2]], e.how === 'splash' ? 'SPLASH!' : e.how === 'burn' ? 'TOASTY!' : 'OUT!', c);
        break;
      }
      case 'splashp': R.puff(p, 0.6, '#bfe6ff', 6, 3); break;
      case 'go': if (!quiet) sfx.count(0); break;
      case 'roundend': if (!quiet) sfx.roundEnd(); if (e.w >= 0) { const v = view && view.d[e.w]; if (v && v.alive) R.confetti([v.pts[0], v.pts[1] + 1, v.pts[2]]); } break;
      case 'match': if (!quiet) { sfx.win(); sfx.cheer(); } if (e.w >= 0) { const v = view && view.d[e.w]; if (v && v.alive) R.confetti([v.pts[0], v.pts[1] + 1, v.pts[2]]); else R.confetti([R.camTgt.x, R.camTgt.y + 2, R.camTgt.z]); } break;
      case 'slowmo': if (!quiet) sfx.slowmo(); R.focusSeat = e.a; R.focusT = 1.5; break;
      case 'wind': if (!quiet) sfx.wind(); R.shake(0.06); break;
      case 'windwarn': if (!quiet) sfx.windwarn(); break;
      case 'crack': if (!quiet) sfx.crack(); if (p) R.puff([p[0], p[1] + 0.5, p[2]], 0.4, '#c8a070', 4, 1.5); break;
      case 'crumble': if (!quiet) sfx.crumble(); if (p) R.puff([p[0], p[1] + 0.3, p[2]], 0.8, '#8a6a4a', 8, 2.5); break;
      case 'hatch': if (!quiet) sfx.hatch(); if (p) R.puff([p[0], p[1] + 0.3, p[2]], 0.7, '#ffb040', 8, 4); break;
      case 'slip': if (!quiet) sfx.slip(); break;
      case 'climb': if (!quiet) sfx.climb(); break;
      case 'sudden': if (!quiet) sfx.sudden(); break;
      case 'round': break;
    }
  }
}

// ---------------- snapshot <-> view ----------------
function toView(s) {
  return {
    t: s.t, ct: s.ct, m: s.m, r: s.r, tl: s.tl, ws: s.ws,
    d: s.d.map(a => ({ alive: !!a[0], f: a[1], yaw: a[2] / 100, stun: a[3], pts: a[0] ? Float32Array.from(a.slice(4, 25), v => v / 100) : null })),
    p: s.p.map(q => q ? [q[0] / 100, q[1] / 100, q[2] / 100] : 0),
  };
}
function lerpView(a, b, k) {
  const out = { t: a.t + (b.t - a.t) * k, ct: a.ct + (b.ct - a.ct) * k, m: b.m, tl: b.tl, ws: b.ws, d: [], p: [] };
  b.d.forEach((db, i) => {
    const da = a.d[i];
    if (!db.alive || !da || !da.alive) { out.d.push(db); return; }
    const pts = new Float32Array(21);
    for (let j = 0; j < 21; j++) pts[j] = da.pts[j] + (db.pts[j] - da.pts[j]) * k;
    let dy = db.yaw - da.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    out.d.push({ alive: true, f: db.f, stun: db.stun, yaw: da.yaw + dy * k, pts });
  });
  b.p.forEach((pb, i) => { const pa = a.p[i]; out.p.push(pb && pa ? [pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k, pa[2] + (pb[2] - pa[2]) * k] : pb); });
  return out;
}

// ---------------- local input ----------------
function readCtrl(ctrl) {
  if (ctrl === 'kb1' || ctrl === 'kb2') return readKeys(ctrl, false);
  if (ctrl === 'kbAll') {
    // the lone keyboard player may also use controller 1, unless that controller has its own seat
    const k = mergeInp(readKeys('kbAll', true), readTouch());
    return seats.some(s => s.ctrl === 'pad0') ? k : mergeInp(k, readPad(0));
  }
  if (ctrl === 'touch') return readTouch();
  if (ctrl && ctrl.startsWith('pad')) return readPad(+ctrl.slice(3));
  return { mx: 0, mz: 0, jump: false, punch: false, grab: false };
}
function mergeInp(a, b) {
  const useB = Math.hypot(b.mx, b.mz) > Math.hypot(a.mx, a.mz);
  return { mx: useB ? b.mx : a.mx, mz: useB ? b.mz : a.mz, jump: a.jump || b.jump, punch: a.punch || b.punch, grab: a.grab || b.grab };
}

// ---------------- results / pause ----------------
function showResults(s) {
  const order = seats.map((x, i) => ({ x, i, w: s.w[i] })).sort((a, b) => b.w - a.w);
  const w = s.mw >= 0 ? seats[s.mw] : null;
  const rows = order.map((o, k) => `<tr class="${o.i === s.mw ? 'win' : ''}"><td>${o.i === s.mw ? '👑' : k + 1}</td><td><span class="dot" style="background:${o.x.look.color};display:inline-block;vertical-align:middle;margin-right:8px"></span>${esc(o.x.name)}</td><td style="text-align:right">${o.w} ${o.w === 1 ? 'win' : 'wins'}</td></tr>`).join('');
  let btns;
  if (mode === 'local') btns = `<button class="big hot" id="rsAgain">Rematch</button><button class="big alt" id="rsSetup">Change setup</button><button class="small" id="rsMenu">Main menu</button>`;
  else if (mode === 'host') btns = `<button class="big hot" id="rsAgain">Rematch</button><button class="big alt" id="rsLobby">Back to lobby</button>`;
  else btns = `<p class="note">Waiting for the host to start the next one...</p><button class="small" id="rsLeave">Leave room</button>`;
  const quips = ['Physics has a new favorite.', 'Undisputed champion of yeet.', 'Nobody saw that coming. Everybody saw them go.', 'Gravity filed a complaint.', 'Certified throw-er of hands.'];
  modal.locked = true;
  modal(`<div class="results"><h2 style="text-align:center;font-size:34px">${w ? `<span style="color:${w.look.color}">${esc(w.name)}</span> wins the match!` : 'Match over'}</h2><p class="note" style="text-align:center">${pick(quips)}</p><table>${rows}</table><div class="row" style="justify-content:center">${btns}</div></div>`, () => { modal.locked = false; });
  const on = (id, f) => { const el = $(id); if (el) el.onclick = () => { sfx.click(); modal.locked = false; closeModal(); f(); }; };
  on('rsAgain', () => mode === 'host' ? hostStart() : startLocal());
  on('rsSetup', () => { startAttract(); $('bLocal').onclick(); });
  on('rsMenu', () => { startAttract(); show('home'); });
  on('rsLobby', () => { room.send('lobby', {}); toLobby(); });
  on('rsLeave', () => leaveRoom());
}
function togglePause() {
  if (mode !== 'local' && mode !== 'host' && mode !== 'client') return;
  if (!$('modal').classList.contains('hidden')) { if (paused) { paused = false; closeModal(); } return; }
  if (mode === 'local') paused = true;
  modal(`<button class="x" data-close>✕</button><h2>${mode === 'local' ? 'Paused' : 'Menu'}</h2><p class="note">${mode === 'local' ? 'Take a breath. The Dumplings will wait.' : 'The match keeps going while this is open.'}</p>
    <div class="menu" style="margin-top:10px"><button class="big" id="psResume">Resume</button><button class="big alt" id="psHelp">How to play</button>
    ${mode === 'local' ? '<button class="big alt" id="psRestart">Restart match</button>' : ''}<button class="big hot" id="psQuit">${mode === 'local' ? 'Quit to menu' : 'Leave room'}</button></div>`, () => { paused = false; });
  $('psResume').onclick = () => closeModal();
  $('psHelp').onclick = () => { modal(document.getElementById('tplHelp').innerHTML, () => { paused = false; }); };
  if ($('psRestart')) $('psRestart').onclick = () => { closeModal(); startLocal(); };
  $('psQuit').onclick = () => { paused = false; closeModal(); if (mode === 'local') { startAttract(); show('home'); } else leaveRoom(); };
}
$('bPause').onclick = () => togglePause();
keyListeners.push(e => {
  if (e.code === 'Escape') { if (!$('modal').classList.contains('hidden') && !paused && !modal.locked) closeModal(); else togglePause(); }
  if (e.code === 'KeyM' && !(document.activeElement && document.activeElement.tagName === 'INPUT')) { setMuted(!isMuted()); updateMute(); }
});

// ---------------- online ----------------
let room = null, inLobby = false, clientBuf = [], clientClock = 0, lastSend = 0, lastInp = '', matchId = 0, hostSeats = null, hostSendT = 0, pendingEvents = [];
let hostCfg = load('tossup.hostcfg', null) || { bots: 2, lvl: 1, wins: 3 };
const me = { id: myId, name: myLook.name, look: myLook, vote: -1 };
function lobbyCfg() { const h = room && room.players[0]; return (h && h.cfg) || hostCfg; }

$('bOnline').onclick = () => { sfx.click(); unlock(); $('onName').value = myLook.name; show('online'); };
$('onName').onchange = () => { myLook.name = $('onName').value.trim().slice(0, 14) || myLook.name; save('tossup.look', myLook); };
$('bOnCustom').onclick = () => customize(myLook, () => { save('tossup.look', myLook); $('onName').value = myLook.name; });
$('bCreate').onclick = async () => {
  sfx.click(); $('bCreate').disabled = true;
  const code = newRoomCode();
  await registerRoom(code);
  $('bCreate').disabled = false;
  enterRoom(code);
};
$('bJoin').onclick = async () => {
  sfx.click();
  const code = cleanCode($('joinCode').value);
  if (!code) { toast('Room codes look like TU + 5 letters'); return; }
  $('bJoin').disabled = true;
  const ok = await roomExists(code);
  $('bJoin').disabled = false;
  if (ok === false) { toast(`No room called ${code}. Typo?`); return; }
  enterRoom(code);
};
$('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('bJoin').onclick(); });

async function enterRoom(code) {
  if (room) await leaveRoom(true);
  me.name = myLook.name; me.look = myLook; me.vote = -1; me.cfg = hostCfg;
  room = new Room(code, me, {
    onPlayers: (list, hostChanged) => onPlayers(list, hostChanged),
    onMsg: m => onMsg(m),
    onStatus: st => { if (st !== 'online' && room) toast('Connection hiccup: ' + st); },
  });
  history.replaceState(null, '', '#room=' + code);
  inLobby = true; show('lobby'); renderLobby();
  $('lobbyNote').textContent = 'Connecting...';
  try { await room.join(); $('lobbyNote').textContent = ''; }
  catch (e) { console.warn(e); toast(e.message || 'Could not join'); room = null; inLobby = false; show('online'); return; }
  if (room.players.length > MAX_PLAYERS && !room.isHost) toast('Room is full, you can watch from the stands');
  // a match may already be running: ask the host for the roster
  setTimeout(() => { if (room && !room.isHost) room.send('hello', {}); }, 600);
}
async function leaveRoom(silent) {
  const r = room; room = null; inLobby = false;
  if (r) await r.leave();
  history.replaceState(null, '', location.pathname + location.search);
  if (!silent) { closeModal(); startAttract(); show('home'); }
}
$('bLeave').onclick = () => { sfx.click(); leaveRoom(); };
$('bCopy').onclick = async () => {
  const link = location.href.split('#')[0] + '#room=' + (room ? room.code : '');
  try { await navigator.clipboard.writeText(link); toast('Invite link copied. Go recruit victims.'); } catch (e) { toast(link, 5000); }
};
$('bLobbyCustom').onclick = () => customize(myLook, () => { save('tossup.look', myLook); if (room) room.update({ name: myLook.name, look: { ...myLook } }); renderLobby(); });
segBind('onBots', () => hostCfg.bots, v => { hostCfg.bots = v; save('tossup.hostcfg', hostCfg); if (room && room.isHost) room.update({ cfg: { ...hostCfg } }); });
segBind('onLvl', () => hostCfg.lvl, v => { hostCfg.lvl = v; save('tossup.hostcfg', hostCfg); if (room && room.isHost) room.update({ cfg: { ...hostCfg } }); });
segBind('onWins', () => hostCfg.wins, v => { hostCfg.wins = v; save('tossup.hostcfg', hostCfg); if (room && room.isHost) room.update({ cfg: { ...hostCfg } }); });

function onPlayers(list, hostChanged) {
  if (!room) return;
  if (inLobby) renderLobby();
  if (mode === 'client' && hostChanged) { toast('The host left. Back to the lobby.'); toLobby(); }
  if (mode === 'host' && game) {
    // someone left mid-match: a bot takes over their Dumpling
    seats.forEach((s, i) => { if (s.kind === 'remote' && !list.some(p => p.id === s.id) && !game.bots[i]) { game.bots[i] = new Bot(hostCfg.lvl); s.kind = 'bot'; addFeed(`${s.name} left. A bot took the wheel.`); } });
  }
}
function renderLobby() {
  if (!room) return;
  $('roomCode').textContent = room.code;
  const list = room.players.length ? room.players : [me];
  $('plist').innerHTML = list.map((p, i) => `<span><span class="dot" style="background:${esc(p.look && p.look.color)}"></span>${esc(p.name)}${i === 0 ? ' 👑' : ''}${p.id === me.id ? ' (you)' : ''}${i >= MAX_PLAYERS ? ' (watching)' : ''}</span>`).join('');
  const host = room.isHost;
  $('hostCtl').querySelectorAll('button').forEach(b => b.disabled = !host);
  $('hostNote').textContent = host ? '(you are the host)' : '(the host decides)';
  const cfg = lobbyCfg();
  for (const [id, k] of [['onBots', 'bots'], ['onLvl', 'lvl'], ['onWins', 'wins']]) $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.v === cfg[k]));
  const votes = {};
  for (const p of list.slice(0, MAX_PLAYERS)) { const v = p.vote ?? -1; (votes[v] = votes[v] || []).push(p.look ? p.look.color : '#fff'); }
  const html = JSON.stringify(votes) + me.vote;
  if ($('voteMaps').dataset.h !== html) { $('voteMaps').dataset.h = html; mapCards($('voteMaps'), me.vote, m => { me.vote = m; room.update({ vote: m }); renderLobby(); }, votes); }
  $('bOnStart').disabled = !host;
  $('bOnStart').textContent = host ? 'Start the match' : 'Waiting for the host';
  const humans = Math.min(list.length, MAX_PLAYERS), total = Math.min(MAX_PLAYERS, humans + cfg.bots);
  $('lobbyNote').textContent = total < 2 ? 'Need at least 2 Dumplings. Invite a friend or add a bot.' : `${humans} ${humans === 1 ? 'human' : 'humans'} + ${total - humans} ${total - humans === 1 ? 'bot' : 'bots'} ready to brawl.`;
}
$('bOnStart').onclick = () => { sfx.click(); hostStart(); };
function pickVoted(list) {
  const count = {};
  for (const p of list) { const v = p.vote ?? -1; count[v] = (count[v] || 0) + 1; }
  let best = [], bc = 0;
  for (const k in count) { if (count[k] > bc) { bc = count[k]; best = [+k]; } else if (count[k] === bc) best.push(+k); }
  return best.length ? pick(best) : -1;
}
function hostStart() {
  if (!room || !room.isHost) return;
  const humans = room.players.slice(0, MAX_PLAYERS);
  const total = Math.min(MAX_PLAYERS, humans.length + hostCfg.bots);
  if (total < 2) { toast('Need at least 2 Dumplings. Add a bot.'); return; }
  const used = humans.map(p => p.look.color);
  usedNames = humans.map(p => p.name);
  const seen = {};
  const uniq = n => { n = String(n || 'Dumpling').slice(0, 14); seen[n] = (seen[n] || 0) + 1; return seen[n] > 1 ? n + ' ' + seen[n] : n; };
  const st = humans.map(p => ({ id: p.id, name: uniq(p.name), look: { ...p.look, name: undefined }, kind: p.id === me.id ? 'local' : 'remote', ctrl: 'kbAll', human: p.id === me.id }));
  st.forEach(s => s.look.name = s.name);
  while (st.length < total) { const l = randomLook(used); used.push(l.color); l.name += ' Bot'; st.push({ id: 'bot' + st.length, name: l.name, look: l, kind: 'bot', botLevel: hostCfg.lvl }); }
  const map = pickVoted(humans);
  matchId = Date.now();
  hostSeats = { mid: matchId, seats: st.map(s => ({ id: s.id, name: s.name, look: s.look, bot: s.kind === 'bot' })), map, wins: hostCfg.wins };
  room.send('start', hostSeats);
  room.update({ ingame: true });
  mode = 'host'; inLobby = false; mySeat = 0;
  seats = st;
  game = new Game({ seats, map, winsToWin: hostCfg.wins, botLevel: hostCfg.lvl });
  game.maxTicks = 8 * Math.ceil(SPEED);
  R.setRoster(seats.map(s => s.look)); mapReady = -1;
  resetHud(); show(null); closeModal();
  hud.hint = 'WASD or arrows move, Space jump, G punch, hold H grab. Jump while grabbing to lift.';
}
function startClient(msg) {
  if (mode === 'client' && matchId === msg.mid) return;
  matchId = msg.mid; mode = 'client'; inLobby = false;
  seats = msg.seats.map(s => ({ ...s, kind: s.bot ? 'bot' : 'remote', human: s.id === me.id }));
  mySeat = seats.findIndex(s => s.id === me.id);
  game = null; clientBuf = []; lastSnap = null; view = null;
  R.setRoster(seats.map(s => s.look)); mapReady = -1;
  resetHud(); show(null); closeModal();
  hud.hint = mySeat >= 0 ? 'WASD or arrows move, Space jump, G punch, hold H grab. Jump while grabbing to lift.' : 'Spectating this match. You are in the next one.';
  clientWins = msg.wins;
}
let clientWins = 3;
function toLobby() {
  mode = 'attract'; game = null; inLobby = true; hostSeats = null; mySeat = -1;
  closeModal(); modal.locked = false;
  if (room && room.isHost) room.update({ ingame: false });
  startAttract(); show('lobby'); renderLobby();
}
function onMsg(m) {
  if (!room) return;
  const fromHost = m.from === room.hostId;
  switch (m.t) {
    case 'start': if (fromHost && !room.isHost) startClient(m); break;
    case 'hello': if (room.isHost && mode === 'host' && hostSeats) room.send('start', hostSeats); break;
    case 'lobby': if (fromHost && mode === 'client') toLobby(); break;
    case 's':
      if (!fromHost) return;
      if (mode !== 'client') {
        // a match is running but we missed its start message: ask the host again (throttled)
        if (!room.isHost && inLobby && performance.now() - (onMsg.helloT || 0) > 2000) { onMsg.helloT = performance.now(); room.send('hello', {}); }
        return;
      }
      if (clientBuf.length) { const g = m.s.ct - clientBuf[clientBuf.length - 1].ct; if (g > 0 && g < 1) snapGap += (g - snapGap) * 0.1; }
      clientBuf.push(toView(m.s)); lastSnap = m.s;
      while (clientBuf.length > 30) clientBuf.shift();
      if (m.e && m.e.length) handleEvents(m.e, false);
      break;
    case 'i':
      if (mode !== 'host' || !game) return;
      { const i = seats.findIndex(s => s.id === m.from); if (i < 0 || seats[i].kind !== 'remote') return;
        const k = m.k; game.setInput(i, { mx: k[0] / 100, mz: k[1] / 100, jump: !!(k[2] & 1), punch: !!(k[2] & 2), grab: !!(k[2] & 4) }); }
      break;
  }
}

// ---------------- main loop ----------------
let last = performance.now(), lightningT = 6, snapGap = 0.05;
// one simulation step for local / host / attract; also driven by a worker timer while the host tab is hidden
function simStep(dt, hidden) {
  if (!paused) {
    seats.forEach((s, i) => { if (s.kind === 'local') game.setInput(i, hidden ? { mx: 0, mz: 0, jump: false, punch: false, grab: false } : readCtrl(s.ctrl)); });
    game.update(dt * (mode === 'attract' ? 1 : SPEED));
  }
  const snap = game.snapshot();
  const evs = game.drainEvents();
  if (mode === 'host') pendingEvents.push(...evs);
  view = toView(snap);
  handleEvents(evs, mode === 'attract' || hidden);
  // host broadcast at ~20 Hz
  if (mode === 'host' && room) {
    hostSendT -= dt;
    if (hostSendT <= 0) { hostSendT = 0.05; room.send('s', { s: snap, e: pendingEvents.splice(0, 40) }); }
  }
  return snap;
}
// Background tabs stop requestAnimationFrame, which would freeze the match for every guest.
// A worker timer keeps the host simulating (without rendering) while its tab is hidden.
let bgTick = null, bgLast = 0;
function hostBackground() {
  if (document.hidden && mode === 'host' && !bgTick) {
    try {
      const src = 'let h=setInterval(()=>postMessage(0),1000/30);onmessage=()=>{clearInterval(h);close()}';
      bgTick = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      bgLast = performance.now();
      bgTick.onmessage = () => {
        if (!document.hidden || mode !== 'host' || !game) return;
        const now = performance.now(), d = Math.min(0.1, (now - bgLast) / 1000); bgLast = now;
        simStep(d, true); last = now;
      };
    } catch (e) { bgTick = null; }
  } else if ((!document.hidden || mode !== 'host') && bgTick) { bgTick.postMessage(0); bgTick = null; }
}
document.addEventListener('visibilitychange', hostBackground);
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  // gamepad join / start on local setup
  if (!$('local').classList.contains('hidden')) {
    pads().forEach(p => {
      const id = 'pad' + p.index;
      if (padPressedAny(p.index) && !slots.some(s => s.ctrl === id) && slots.length <= 8) {
        const bi = slots.findIndex(s => s.ctrl === 'bot');
        const s = bi >= 0 ? slots[bi] : (slots.length < 8 ? (slots.push({ ctrl: 'bot' }), slots[slots.length - 1]) : null);
        if (s) { s.ctrl = id; s.look = s.look || randomLook(slots.filter(x => x.look).map(x => x.look.color)); sfx.click(); renderSlots(); toast(`Controller ${p.index + 1} joined as ${s.look.name}`); }
      }
    });
  }
  if ((mode === 'local') && pads().some(p => padStart(p.index))) { if (!frame.startHeld) togglePause(); frame.startHeld = true; } else frame.startHeld = false;

  let snap = null;
  if (game && (mode === 'attract' || mode === 'local' || mode === 'host')) {
    if (bgTick && document.hidden) snap = game.snapshot(); // the background worker is driving the sim
    else snap = simStep(dt, false);
  } else if (mode === 'client') {
    if (clientBuf.length) {
      const newest = clientBuf[clientBuf.length - 1];
      // interpolation delay adapts to how often snapshots really arrive (20 Hz ideal, slower on a busy host)
      const target = newest.ct - Math.min(0.45, Math.max(0.11, snapGap * 1.7));
      clientClock += dt;
      if (Math.abs(target - clientClock) > 0.5) clientClock = target; else clientClock += (target - clientClock) * Math.min(1, dt * 2);
      let a = clientBuf[0], b = newest;
      for (let i = 0; i < clientBuf.length - 1; i++) if (clientBuf[i].ct <= clientClock && clientBuf[i + 1].ct >= clientClock) { a = clientBuf[i]; b = clientBuf[i + 1]; break; }
      if (a.m !== b.m || a.r !== b.r || clientClock >= b.ct) view = b; // never blend across a new round
      else if (clientClock <= a.ct) view = a;
      else view = lerpView(a, b, (clientClock - a.ct) / Math.max(1e-4, b.ct - a.ct));
      snap = lastSnap;
    }
    // send inputs
    if (mySeat >= 0 && room) {
      const inp = readCtrl('kbAll');
      const k = [Math.round(inp.mx * 100), Math.round(inp.mz * 100), (inp.jump ? 1 : 0) | (inp.punch ? 2 : 0) | (inp.grab ? 4 : 0)];
      const key = k.join(',');
      lastSend -= dt;
      if (key !== lastInp || lastSend <= 0) { if (key !== lastInp || lastSend <= 0) { room.send('i', { k }); lastInp = key; lastSend = 0.25; } }
    }
  }
  if (view) {
    if (mapReady !== view.m) { mapReady = view.m; R.setMap(view.m); R.setProps(buildMap(view.m).props); }
    // slow-mo camera focus
    if (R.focusT > 0) { R.focusT -= dt; const d = view.d[R.focusSeat]; if (d && d.alive) R.focus = [d.pts[3], d.pts[4], d.pts[5]]; if (R.focusT <= 0) R.focus = null; }
    // storm flavour
    if (MAPS[view.m].rain) { lightningT -= dt; if (lightningT <= 0) { lightningT = 7 + Math.random() * 9; R.flash(); if (mode !== 'attract') setTimeout(() => sfx.thunder(), 300); } }
  }
  R.render(view, dt);
  updateTags(view);
  updateHud(snap, dt);
}

// ---------------- boot ----------------
startAttract();
show('home');
requestAnimationFrame(frame);
const hashRoom = (location.hash.match(/room=([A-Za-z0-9]+)/) || [])[1];
if (hashRoom) { const c = cleanCode(hashRoom); if (c) { $('onName').value = myLook.name; $('joinCode').value = c; show('online'); setTimeout(() => $('bJoin').onclick(), 50); } }

// test hooks
window.TU = {
  get game() { return game; }, get mode() { return mode; }, get view() { return view; }, get seats() { return seats; },
  get room() { return room; }, get mySeat() { return mySeat; }, R, MAPS,
  startLocal(cfg) { startLocal(cfg); }, hostStart, toLobby, enterRoom,
};
