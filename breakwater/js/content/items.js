// BREAKWATER content: relics (BW.defItem) and consumables (BW.defConsumable). Relic sprite 'i_<id>', consumable pickup sprite 'pk_<id>'.
// Hooks run on the host only and may only use the api. Per-player relic counters live in p.ab (keys prefixed by relic id).
// No per-tick allocation: scratch arrays are module level.
(function () {
  'use strict';
  const BW = window.BW;
  const near = [];
  const I = (d, grid, pal) => { BW.defItem(d); BW.art.def('i_' + d.id, { grid, pal }); };
  function byDist(px, py) { near.sort((a, b) => ((a.x - px) ** 2 + (a.y - py) ** 2) - ((b.x - px) ** 2 + (b.y - py) ** 2)); }

  // ---------------- stat relics ----------------
  I({ id: 'krill', name: 'Caffeinated Krill', rarity: 'C', mods: { moveMul: 1.12, rateMul: 1.10 }, desc: '+12% move, +10% fire rate. Legally a snack.' },
    ['...pp....', '..pPPp...', '.pPwkPp..', 'pPPPPPPp.', '.pPPPPPPp', '..p.p.pPp', '.......pp'], { p: '#ff8aa8', P: '#ff5a7a' });

  I({ id: 'lungs', name: 'Spare Lungs', rarity: 'U', mods: { maxHp: 2 }, desc: '+2 max HP. Someone else\'s. Do not ask.' },
    ['...gg...', '.rrggrr.', 'rRrggrRr', 'rRrrrrRr', 'rRrrrrRr', '.rr..rr.'], { r: '#ff8aa0', R: '#c0405a', g: '#c8d0dc' });

  // +1 armor now; the engine adds +1 more at each new floor for this id.
  I({ id: 'barnacle', name: 'Barnacle Plating', rarity: 'C', mods: { armor: 1 }, desc: '+1 armor now and every floor. Ugly, crusty, bulletproof. Like your gym bag.' },
    ['..gGGg..', '.gwGgGg.', 'gGgbbgGg', 'gbbBbbgG', 'gGbbbbGg', '.gGggGg.'], { g: '#8a94a6', G: '#c8d0dc', b: '#5aa9ff', B: '#2a5fb0' });

  I({ id: 'hottake', name: 'Hollow Points of View', rarity: 'U', mods: { dmgMul: 1.2 }, desc: '+20% damage. Every bullet has a hot take.' },
    ['..oo..', '.oyyo.', '.oyyo.', 'oyYYyo', 'oyYYyo', 'gGGGGg', 'gggggg'], { o: '#ff8a3d', y: '#ffd34d', Y: '#fff2a8' });

  // Damage bonus is computed by the engine for this id (+15% near partner, +5% solo).
  I({ id: 'bracelet', name: 'Friendship Bracelet', rarity: 'C', desc: '+15% damage near your partner. Solo? It still works, with yourself. Which is healthy.' },
    ['.pyc.', 'n...p', 'c...y', 'y...n', '.cnp.'], { p: '#ff5ad8', y: '#ffd34d', c: '#4ff0ff', n: '#2fbf71' });

  I({ id: 'rubber', name: 'Ricochet Rubber', rarity: 'U', mods: { bounce: 1 }, desc: 'Bullets bounce off walls once. Walls are just suggestions with extra steps.' },
    ['..rrrr..', '.rRRRRr.', 'rRWrrRRr', 'rRrrrrRr', 'rRrrrrRr', '.rRRRRr.', '..rrrr..'], { r: '#ff5a5a', R: '#a8202a', W: '#ffd6da' });

  I({ id: 'subscription', name: 'Magazine Subscription', rarity: 'C', mods: { ammoMul: 1.5 }, desc: '+50% max ammo, ammo pickups +50%. Auto-renews. Cannot be cancelled.' },
    ['bbbbbbb', 'bWWWWWb', 'bWrrrWb', 'bWWWWWb', 'bWkkkWb', 'bWkkkWb', 'bbbbbbb'], { b: '#3b7bff', W: '#f4f1e8', r: '#e8423f', k: '#8a94a6' });

  I({ id: 'instinct', name: 'Homing Instinct', rarity: 'R', locked: true, mods: { homing: 90 }, desc: 'Your bullets curve toward enemies. Finally, a sense of direction. Unlike you.' },
    ['...c...', '..cCc..', '.c.C.c.', 'c..C..c', '...C...', '..yCy..', '..yyy..'], { c: '#4ff0ff', C: '#1f8fa8', y: '#ffd34d' });

  // Negative maxHp is clamped by the engine to a minimum of 2.
  I({ id: 'glass', name: 'Glass Snorkel', rarity: 'R', locked: true, mods: { dmgMul: 1.4, maxHp: -2 }, desc: '+40% damage, -2 max HP. Breathe carefully.' },
    ['.....cc', '....cWc', '.cccc.c', 'cWcccc.', 'ccccccc', '.cWWc..', '..cc...'], { c: '#9fefff', W: '#ffffff' });

  // The minimap reads this id to reveal the floor.
  I({ id: 'fishfinder', name: 'Fish Finder', rarity: 'C', desc: 'Reveals the floor map and room types. Won\'t shut up about it.' },
    ['GGGGGGG', 'GknkkkG', 'GkknkkG', 'GknnnkG', 'GkkkknG', 'GGGGGGG', '.gg.gg.'], { G: '#8a94a6', k: '#0a1a2a', n: '#2fbf71', g: '#4a5568' });

  I({ id: 'fins', name: 'Overclocked Fins', rarity: 'U', mods: { dashCdMul: 0.65 }, desc: 'Dash cooldown -35%. Warranty void if used. Used constantly.' },
    ['y.....y', 'yy...yy', 'yYy.yYy', 'yYYyYYy', '.yYYYy.', '..ooo..', '..o.o..'], { y: '#ffd34d', Y: '#ff8a3d', o: '#8a94a6' });

  I({ id: 'bigrounds', name: 'Chonky Rounds', rarity: 'C', mods: { projSizeMul: 1.4, dmgMul: 1.1 }, desc: 'Bigger bullets, +10% damage. Size matters. Physics said so.' },
    ['..yyy..', '.yYYYy.', 'yYYWYYy', 'yYYYYYy', 'yYYYYYy', '.OOOOO.', '.OOOOO.'], { y: '#ffd34d', Y: '#ffe680', W: '#ffffff', O: '#b8860b' });

  // ---------------- hook relics ----------------
  I({ id: 'lure', name: 'Lucky Lure', rarity: 'C', desc: '+30% scrap. Fish love it. Accountants love it more.',
    hooks: {
      onKill(api, p, e) { if (api.rng() < 0.3) api.giveScrap(e.elite ? 3 : 1); },
      onRoomClear(api, p) { api.giveScrap(3); },
    } },
    ['....k..', '....k..', '..rrk..', '.rWrr..', '.rrrr..', '..ww.y.', '...yyy.'], { r: '#ff4d5e', W: '#ffd6da', w: '#f4f1e8', y: '#ffd34d', k: '#c8d0dc' });

  I({ id: 'wake', name: 'Tidal Wake', rarity: 'U', desc: 'Dashing through enemies deals 15 damage. Make an entrance. Then make it hurt.',
    hooks: {
      onDash(api, p) {
        const l = Math.hypot(p.dvx, p.dvy) || 1, dx = p.dvx / l, dy = p.dvy / l, mx = p.x + dx * 36, my = p.y + dy * 36;
        api.enemiesNear(mx, my, 48, near);
        for (let i = 0; i < near.length; i++) {
          const e = near[i], ex = e.x - p.x, ey = e.y - p.y, al = Math.max(0, Math.min(72, ex * dx + ey * dy));
          if (Math.hypot(ex - dx * al, ey - dy * al) < e.r + 10) api.damage(e, 15, p);
        }
        api.fx('bubbles', mx, my);
      },
    } },
    ['.......', '..cc...', '.c..c.c', 'c.cc.c.', '.c..c..', 'CCCCCCC', '.CCCCC.'], { c: '#9fefff', C: '#1f8fa8' });

  // The engine applies the save (2 HP + 2 s i-frames) by id. unique: only one per run.
  I({ id: 'secondwind', name: 'Second Wind', rarity: 'R', unique: true, desc: 'Once per run, lethal damage leaves you at 2 HP. Death keeps receipts.' },
    ['..nnn..', '.nWWWn.', 'nWnnnWn', 'nnnWnnn', 'nWnnnWn', '.nWWWn.', '..nnn..'], { n: '#2fbf71', W: '#d8ffd0' });

  I({ id: 'staticsocks', name: 'Static Socks', rarity: 'R', locked: true, desc: 'Every 6th shot zaps 3 nearby enemies for 20. Shuffle your feet. Shock your enemies.',
    hooks: {
      onFire(api, p) {
        const s = p.ab; s.socksN = (s.socksN || 0) + 1;
        if (s.socksN < 6 || (s.socksT || 0) > api.time) return;
        s.socksN = 0; s.socksT = api.time + 0.35;
        api.enemiesNear(p.x, p.y, 150, near); if (!near.length) return;
        byDist(p.x, p.y);
        for (let i = 0; i < near.length && i < 3; i++) { const e = near[i]; api.fx('zap', e.x, e.y, '#9ff6ff'); api.damage(e, 20, p); }
        api.sfx('zap', 0.8);
        api.sfx('shot_beam', 0.8);
      },
    } },
    ['..yy...', '..wwy..', '..ww...', '.yww...', '..wwww.', '..wwwwy', '..y....'], { w: '#f4f1e8', y: '#ffe14d' });

  // Workaround until the api can spawn player bullets: a 96 px pressure burst for 15 damage (see NEEDS_A.md).
  I({ id: 'valve', name: 'Pressure Valve', rarity: 'U', desc: 'Getting hit blasts everything near you for 15. Venting is healthy.',
    hooks: {
      onHurt(api, p, dmg) {
        api.enemiesNear(p.x, p.y, 96, near);
        for (let i = 0; i < near.length; i++) api.damage(near[i], 15, p);
        api.fx('ring', p.x, p.y); api.fx('pop', p.x, p.y); api.shake(0.3);
        return dmg;
      },
    } },
    ['...G...', '..GGG..', '.ggGgg.', 'gGrrrGg', 'gGrWrGg', 'gGrrrGg', '.ggggg.'], { g: '#4a5568', G: '#8a94a6', r: '#e8423f', W: '#ffd6da' });

  I({ id: 'squidink', name: 'Vampire Squid Ink', rarity: 'R', desc: 'Every 20 kills heals 1 HP. Spooky, fancy, and weirdly nutritious.',
    hooks: {
      onKill(api, p) { const s = p.ab; s.squidN = (s.squidN || 0) + 1; if (s.squidN >= 20) { s.squidN = 0; if (p.hp < p.maxHp) { api.heal(p, 1); api.fx('heal', p.x, p.y); } } },
    } },
    ['..vvv..', '.vVVVv.', 'vVrVrVv', 'vVVVVVv', '.vVVVv.', 'v.v.v.v', '.v.v.v.'], { v: '#8a2f9e', V: '#c07bff', r: '#ff2a5a' });

  // Workaround until relic orbitals can be drawn (see NEEDS_A.md): every 1.5 s in combat the duck snaps up bullets within 26 px.
  I({ id: 'ducky', name: 'Bodyguard Ducky', rarity: 'R', locked: true, desc: 'Every 1.5 s, eats enemy bullets right next to you. Small, yellow, absolutely feral.',
    hooks: {
      onTick(api, p, dt) {
        const s = p.ab; s.duckT = (s.duckT || 0) - dt;
        if (s.duckT > 0 || p.downed) return;
        s.duckT = 1.5;
        if (!api.nearestEnemy(p.x, p.y, 320)) return;
        api.clearBullets(p.x, p.y, 26);
      },
    } },
    ['..yy...', '.yyky..', '.yyyyoo', 'yyyyy..', 'yYyyyy.', '.yyyy..'], { y: '#ffd34d', Y: '#fff2a8', o: '#ff8a3d', k: '#0a0c14' });

  // The engine fires a free Pressure Bomb by id the first time per room you drop to 2 HP or less.
  I({ id: 'panic', name: 'Panic Button', rarity: 'U', desc: 'At 2 HP or less, a free Pressure Bomb, once per room. Every room is an emergency.' },
    ['.......', '..rrr..', '.rRRRr.', 'rRWRRRr', 'rRRRRRr', 'gggggggg', 'GGGGGGG'], { r: '#ff4d5e', R: '#e8423f', W: '#ffd6da', g: '#4a5568', G: '#8a94a6' });

  // ---------------- consumables (pickup sprites 'pk_<id>', engine-built ones live in art.js) ----------------
  const C = d => BW.defConsumable(Object.assign({ sprite: 'pk_' + d.id }, d));
  C({ id: 'bomb', name: 'Pressure Bomb', carry: 2, instant: false, price: 25, desc: 'Press C: clears nearby bullets, 20 damage. Also feelings.' });
  C({ id: 'medkit', name: 'Med Kit', price: 20, desc: 'Heals 4 HP. Tastes like pennies.' });
  C({ id: 'ammo', name: 'Ammo Crate', price: 15, desc: 'Refills 40% of every gun. Bullets not included. Wait, yes they are.' });
  C({ id: 'heart', name: 'Heart', price: 15, desc: 'Heals 2 HP. Pre-owned.' });
  C({ id: 'halfheart', name: 'Half Heart', price: 8, desc: 'Heals 1 HP. The other half is in a better place.', use(api, p) { api.heal(p, 1); } });
  C({ id: 'armor', name: 'Armor Shell', price: 30, desc: 'Absorbs one whole hit. Crab-certified.' });
  C({ id: 'container', name: 'Heart Container', desc: '+2 max HP and a full heal. Bigger heart, same feelings.' });
})();
