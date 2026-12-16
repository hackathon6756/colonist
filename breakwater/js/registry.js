// BREAKWATER registry: content tables, def* functions, validation, finalize().
// Content files only call BW.def* and BW.art.def. See DESIGN.md section 7.1.
(function () {
  'use strict';
  const BW = window.BW = window.BW || {};
  const SIZES = { S: [21, 13], M: [29, 17], L: [37, 23], BOSS: [33, 21], DUEL: [29, 17] };
  const reg = BW.reg = {
    SIZES,
    weapons: {}, items: {}, consumables: {}, patterns: {}, enemies: {}, characters: {},
    floors: {}, rooms: {}, bosses: {}, shop: null, meta: null,
    // filled by finalize(): sorted arrays, every def gets .idx inside its list
    weaponList: [], itemList: [], consList: [], patternList: [], actorList: [], charList: [], floorList: [], roomList: [],
    finalized: false,
  };
  function warn(kind, id, msg) { console.warn('[BREAKWATER] ' + kind + ' "' + id + '": ' + msg); }
  function need(kind, d, keys) {
    if (!d || typeof d.id !== 'string' || !d.id) { warn(kind, '?', 'missing id'); return false; }
    for (const k of keys) if (d[k] === undefined) { warn(kind, d.id, 'missing ' + k); return false; }
    return true;
  }
  const RAR = { C: 1, U: 1, R: 1, L: 1 };

  BW.defWeapon = function (d) {
    if (!need('weapon', d, ['name'])) return;
    const w = Object.assign({
      cls: 'pistol', rarity: 'C', locked: false, dmg: 10, rate: 4, spread: 0, proj: 1, speed: 280, range: 400, ammo: Infinity,
      burst: null, charge: 0, spinUp: 0, pierce: 0, bounce: 0, homing: 0, splash: null, lob: false, melee: null, beam: null,
      status: null, falloff: null, knock: 0, bullet: { shape: 'orb', r: 3 }, sfx: 'shot_pistol', shake: 0.5, kick: 0.3, desc: '',
      sprite: 'w_' + d.id, moveMul: 1, onHit: null, onFire: null,
    }, d);
    if (!RAR[w.rarity]) { warn('weapon', d.id, 'bad rarity ' + w.rarity); w.rarity = 'C'; }
    if (w.ammo == null) w.ammo = Infinity;
    w.bullet = Object.assign({ shape: 'orb', r: 3 }, w.bullet || {});
    reg.weapons[w.id] = w;
  };

  BW.defItem = function (d) {
    if (!need('item', d, ['name'])) return;
    const it = Object.assign({ rarity: 'C', unique: false, locked: false, pool: ['drop', 'shop', 'chest'], mods: {}, desc: '', sprite: 'i_' + d.id, hooks: {} }, d);
    if (!RAR[it.rarity]) { warn('item', d.id, 'bad rarity'); it.rarity = 'C'; }
    reg.items[it.id] = it;
  };

  BW.defConsumable = function (d) {
    if (!need('consumable', d, ['name'])) return;
    reg.consumables[d.id] = Object.assign({ carry: 0, instant: true, sprite: 'c_' + d.id, desc: '', use: null, price: 15 }, d);
  };

  BW.defPattern = function (d) {
    if (!need('pattern', d, ['kind'])) return;
    const p = Object.assign({
      n: 1, arc: 0, speed: 140, accel: 0, bullet: 'orb', color: null, count: 1, interval: 0.15, rotate: 0, offset: 0,
      gapAt: null, gapSize: 0, turn: 0, life: 4, spin: 0, wobble: 0, wobbleFreq: 4, speedStep: 0, dmg: 1, fn: null,
    }, d);
    if (p.kind === 'custom' && typeof p.fn !== 'function') warn('pattern', d.id, 'custom pattern needs fn');
    reg.patterns[p.id] = p;
  };

  BW.defEnemy = function (d) {
    if (!need('enemy', d, ['name', 'hp'])) return;
    const e = Object.assign({
      floor: 1, speed: 60, r: 6, cost: 1, contact: 1, brain: 'chase', brainOpts: {}, attacks: [], onDeath: null, fodder: false,
      sprite: 'e_' + d.id, frames: 2, hurtSfx: 'enemy_hit', deathFx: 'pop', flavor: '', sub: false, isBoss: false, size: 16,
      knockResist: 0,
    }, d);
    e.attacks = (e.attacks || []).map(a => Object.assign({ every: 2, telegraph: 0.6, range: 260, needsLOS: true }, a));
    reg.enemies[e.id] = e;
  };

  BW.defCharacter = function (d) {
    if (!need('character', d, ['name'])) return;
    reg.characters[d.id] = Object.assign({ locked: false, unlockHint: '', line: '', hp: 6, armor: 1, start: 'rivet', mods: {}, ability: null, sprite: 'p_' + d.id, colorAccent: '#ffd166' }, d);
  };

  BW.defFloor = function (d) {
    if (!need('floor', d, ['n', 'palette'])) return;
    reg.floors[d.id] = Object.assign({ name: d.id, music: 'f1', boss: null, baseBudget: 6, waves: [2, 3], combatRooms: 4, hpMul: 1, bulletMul: 1, pool: [], elitePool: [], eliteChance: 0, theme: 'docks' }, d);
  };

  BW.defRoom = function (d) {
    if (!need('room', d, ['size', 'grid'])) return;
    const sz = SIZES[d.size];
    if (!sz) { warn('room', d.id, 'bad size ' + d.size); return; }
    const r = Object.assign({ floors: [1, 2, 3], types: ['combat'], weight: 1 }, d);
    if (r.grid.length !== sz[1]) { warn('room', d.id, 'needs ' + sz[1] + ' rows, has ' + r.grid.length); return; }
    for (let i = 0; i < r.grid.length; i++) if (r.grid[i].length !== sz[0]) { warn('room', d.id, 'row ' + i + ' length ' + r.grid[i].length + ', needs ' + sz[0]); return; }
    reg.rooms[r.id] = r;
  };

  BW.defBoss = function (d) {
    if (!need('boss', d, ['name', 'hp', 'phases'])) return;
    const b = Object.assign({ title: '', floor: 1, r: 20, sprite: 'b_' + d.id, music: 'boss1', intro: '', drops: { items: 1, rarity: { R: 70, L: 30 }, container: true }, size: 64, speed: 40, contact: 1 }, d);
    b.phases = b.phases.map(ph => Object.assign({ until: 0, rest: 1, attacks: [], summon: null }, ph, {
      attacks: (ph.attacks || []).map(a => Object.assign({ telegraph: 0.6, move: 'none', repeat: 1, dur: 0 }, a)),
    }));
    reg.bosses[b.id] = b;
  };

  BW.defShop = function (d) { reg.shop = Object.assign({ keeper: 'Gil', lines: {}, slots: [], prices: { C: 25, U: 45, R: 75, L: 120 }, floorMul: [1, 1.15, 1.3], reroll: { base: 10, mul: 2 } }, d); };
  BW.defMeta = function (d) { reg.meta = Object.assign({ unlocks: [], awards: [], tips: [] }, d); };

  function sortedList(obj) { return Object.keys(obj).sort().map((k, i) => { obj[k].idx = i; return obj[k]; }); }

  reg.finalize = function () {
    if (reg.finalized) return;
    reg.weaponList = sortedList(reg.weapons);
    reg.itemList = sortedList(reg.items);
    reg.consList = sortedList(reg.consumables);
    reg.patternList = sortedList(reg.patterns);
    reg.charList = sortedList(reg.characters);
    reg.floorList = Object.values(reg.floors).sort((a, b) => a.n - b.n);
    reg.roomList = sortedList(reg.rooms);
    // actors: enemies then bosses share one index space (u8 in snapshots)
    const ens = Object.keys(reg.enemies).sort().map(k => reg.enemies[k]);
    const bos = Object.keys(reg.bosses).sort().map(k => reg.bosses[k]);
    reg.actorList = [];
    for (const e of ens) { e.aIdx = reg.actorList.length; reg.actorList.push(e); }
    for (const b of bos) {
      b.isBoss = true; b.brain = 'boss'; b.attacks = []; b.cost = 0; b.fodder = false; b.frames = b.frames || 1;
      b.aIdx = reg.actorList.length; reg.actorList.push(b);
    }
    if (reg.actorList.length > 255) console.warn('[BREAKWATER] too many actor types');
    // validate references
    for (const e of ens) {
      for (const a of e.attacks) if (a.pattern && !reg.patterns[a.pattern]) warn('enemy', e.id, 'unknown pattern ' + a.pattern);
      if (e.onDeath && e.onDeath.pattern && !reg.patterns[e.onDeath.pattern]) warn('enemy', e.id, 'unknown death pattern');
      if (e.onDeath && e.onDeath.split && !reg.enemies[e.onDeath.split]) warn('enemy', e.id, 'unknown split ' + e.onDeath.split);
    }
    for (const b of bos) for (const ph of b.phases) for (const a of ph.attacks) if (a.pattern && !reg.patterns[a.pattern]) warn('boss', b.id, 'unknown pattern ' + a.pattern);
    for (const f of reg.floorList) for (const pe of f.pool) if (!reg.enemies[pe[0]]) warn('floor', f.id, 'unknown enemy ' + pe[0]);
    for (const c of reg.charList) if (!reg.weapons[c.start]) warn('character', c.id, 'unknown start weapon ' + c.start);
    reg.finalized = true;
  };
  reg.actorIdx = id => (reg.enemies[id] || reg.bosses[id] || {}).aIdx;
})();
