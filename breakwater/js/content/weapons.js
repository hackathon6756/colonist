// BREAKWATER content: weapons. Format: DESIGN.md 7.1 (BW.defWeapon) + "Format changes". Sprites: 'w_<id>' side view, pointing right.
// Custom bullet sprites 'b_<shape>' live at the bottom. Keep custom bullet sprites left/right symmetric (the renderer mirrors them).
// onHit / onFire run on the host only (guest bullets are cosmetic), so they may only use the api.
(function () {
  'use strict';
  const BW = window.BW;
  const W = (d, grid, pal) => { BW.defWeapon(d); BW.art.def('w_' + d.id, { grid, pal }); };

  // ---------------- pistols ----------------
  W({ id: 'rivet', name: 'Rivet Pistol', cls: 'pistol', rarity: 'C', dmg: 10, rate: 4, spread: 4, proj: 1, speed: 280, range: 360, ammo: Infinity,
    bullet: { shape: 'orb', r: 3 }, sfx: 'shot_pistol', shake: 0.6, knock: 2, desc: 'Reliable, like a group chat that never replies.' }, [
    '.GGGGGGGW',
    'GgggggggG',
    'GgK.o....',
    'gg.......',
  ], { g: '#5a6478', G: '#a7b2c4', W: '#ffffff', K: '#1d2233', o: '#ff8a3d' });

  W({ id: 'flare', name: 'Flare Pistol', cls: 'pistol', rarity: 'C', dmg: 14, rate: 2.5, spread: 2, proj: 1, speed: 240, range: 340, ammo: 90,
    status: { burn: { dps: 6, t: 2 } }, bullet: { shape: 'orb', r: 3.5, color: '#ffb36a' }, sfx: 'shot_pistol', shake: 0.9, knock: 3,
    desc: 'Signals help. Also fire. Burns for 2 s.' }, [
    '..rrrrrrYY',
    '.rRRRRRRYW',
    '.rRKr.....',
    '.RR.......',
    '.RR.......',
  ], { r: '#ff6a3d', R: '#b8361a', Y: '#ffd34d', W: '#fff2a8', K: '#1d2233' });

  W({ id: 'invoice', name: 'The Final Invoice', cls: 'silly', rarity: 'L', locked: true, dmg: 20, rate: 6, spread: 6, proj: 1, speed: 320, range: 380, ammo: 160,
    bullet: { shape: 'coin', r: 3 }, sfx: 'coin', shake: 0.6, knock: 3, desc: 'Payment is due. Payment is you. Kills pay +1 scrap.',
    onHit(api, b, e) { if (!e.alive && !e.def.isBoss) { api.giveScrap(1); api.sfx('pickup_scrap', 0.5); } } }, [
    '..yyyyyyyyY',
    '.yYYYYYYYyW',
    '.yOkyyy....',
    '.yy........',
    '.OO........',
  ], { y: '#ffd34d', Y: '#fff8c0', O: '#b8860b', k: '#0a0c14', W: '#ffffff' });

  // ---------------- shotguns ----------------
  W({ id: 'bilge', name: 'Bilge Pump', cls: 'shotgun', rarity: 'C', dmg: 7, rate: 1.6, spread: 30, proj: 6, speed: 300, range: 230, ammo: 60,
    falloff: { after: 120, mul: 0.6 }, knock: 6, bullet: { shape: 'orb', r: 2.5 }, sfx: 'shot_shotgun', shake: 2.2, desc: 'Sucks at range. Blows up close.' }, [
    '.OOOOOOOOOOOGG',
    'OyyyyyyyyyyyGW',
    'OyKKKkO.......',
    'yy............',
  ], { O: '#8a5a1a', y: '#d9a441', G: '#8a94a6', W: '#ffffff', K: '#5a3d0a', k: '#2a1a06' });

  W({ id: 'doublebarn', name: 'Double Barnacle', cls: 'shotgun', rarity: 'U', dmg: 8, rate: 0.9, burst: { n: 2, gap: 0.12 }, spread: 24, proj: 5, speed: 320, range: 250, ammo: 50,
    falloff: { after: 140, mul: 0.6 }, knock: 7, bullet: { shape: 'orb', r: 2.5 }, sfx: 'shot_shotgun', shake: 2.6, desc: 'Two barrels, zero chill.' }, [
    '...GGGGGGGGGGW',
    'SSSgggggggggg.',
    'SSSGGGGGGGGGGW',
    '.SSSgggggggg..',
    '..SSKk........',
    '...SS.........',
  ], { S: '#a8693f', g: '#4a5568', G: '#8a94a6', W: '#ffffff', K: '#1d2233', k: '#0a0c14' });

  // ---------------- smgs ----------------
  W({ id: 'squall', name: 'Squall SMG', cls: 'smg', rarity: 'C', dmg: 6, rate: 11, spread: 10, proj: 1, speed: 300, range: 330, ammo: 400,
    knock: 1, bullet: { shape: 'orb', r: 2 }, sfx: 'shot_smg', shake: 0.5, desc: 'Accuracy is a social construct.' }, [
    '..BBBBBBBBW',
    'BBbbbbbbbb.',
    'b.bKb......',
    '...bb......',
    '...b.......',
  ], { b: '#2e6ea8', B: '#5cc8ff', W: '#ffffff', K: '#0d1b2a' });

  W({ id: 'pearl', name: 'Pearl Minigun', cls: 'smg', rarity: 'R', locked: true, dmg: 7, rate: 16, spinUp: 1, spread: 12, proj: 1, speed: 340, range: 340, ammo: 600,
    moveMul: 0.8, knock: 1.5, bullet: { shape: 'orb', r: 2.2, color: '#fff0fb' }, sfx: 'shot_smg', shake: 0.7,
    desc: 'Each pearl is hand-polished. By a minigun. Spins up, slows you down.' }, [
    '.......GGGGGGG.',
    '..gggggwwwwwwwW',
    '.gGGGGgGGGGGGG.',
    'gGGGGGgwwwwwwwW',
    '.gGGGGgGGGGGGG.',
    '..ggKkgwwwwwwwW',
    '....kk.........',
  ], { w: '#f6e8ff', G: '#8a94a6', g: '#4a5568', W: '#ffffff', K: '#1d2233', k: '#0a0c14' });

  // ---------------- rifles ----------------
  W({ id: 'riptide', name: 'Riptide Rifle', cls: 'rifle', rarity: 'U', dmg: 13, rate: 2.2, burst: { n: 3, gap: 0.07 }, spread: 3, proj: 1, speed: 380, range: 420, ammo: 180,
    knock: 2, bullet: { shape: 'needle', r: 2 }, sfx: 'shot_pistol', shake: 0.8, desc: 'Three bullets, one opinion.' }, [
    '.....CCCC.......',
    '..cccccccccccc..',
    'ccCCCCCCCCCCCCWW',
    'cc..Kkc.........',
    'c....k..........',
  ], { c: '#1f8fa8', C: '#4ff0ff', W: '#ffffff', K: '#1d2233', k: '#0a0c14' });

  W({ id: 'harpoon', name: 'Harpoon Gun', cls: 'rifle', rarity: 'U', dmg: 45, rate: 1.1, spread: 0, proj: 1, speed: 420, range: 440, ammo: 40,
    pierce: 3, knock: 10, bullet: { shape: 'needle', r: 3, color: '#e8f4ff' }, sfx: 'harpoon', shake: 1.8, desc: 'Pierces 3 enemies. Personal space? Never heard of it.' }, [
    '.............W..',
    '.SSggggggggggGWW',
    'SSSSKggggggggGWW',
    '.SS.k........W..',
    '.S..............',
  ], { S: '#a8693f', g: '#4a5568', G: '#8a94a6', W: '#e8f4ff', K: '#1d2233', k: '#0a0c14' });

  // Railspike is a charged hitscan beam: laser sight while charging, then a 0.1 s rail that pierces everything.
  // dur 0.09 s with a sub-tick 'tick' = exactly 6 damage ticks of 15 = 90 per enemy (dur is not a multiple of 1/60, so no float edge).
  W({ id: 'railspike', name: 'Railspike', cls: 'rifle', rarity: 'R', dmg: 15, rate: 0.7, charge: 0.35, spread: 0, proj: 1, speed: 900, range: 420, ammo: 30,
    beam: { len: 420, w: 3, dur: 0.09, tick: 0.005, pierce: true, color: '#c9a2ff' }, knock: 8, sfx: 'rail', shake: 2.4,
    desc: 'Hold to charge, pierces everything. Measure twice, delete once.' }, [
    '...vvvvvvvvvvvvv..',
    '.vvVVVVVVVVVVVVVWW',
    'vvVVKkvvvvvvvvv...',
    'vv..k.............',
    'v.................',
  ], { v: '#5a3ab0', V: '#c9a2ff', W: '#ffffff', K: '#1d2233', k: '#0a0c14' });

  // ---------------- beams ----------------
  W({ id: 'eelbeam', name: 'Eel Beam', cls: 'beam', rarity: 'R', dmg: 4, rate: 10, spread: 0, proj: 1, speed: 0, range: 160, ammo: 300,
    beam: { len: 160, w: 3, tick: 0.1, chain: 1, color: '#9ff6ff' }, knock: 1, sfx: 'shot_beam', shake: 0.2,
    desc: 'Chains to a second enemy. Shocking. Literally. We checked.' }, [
    '..cccccc.....',
    '.cCyCyCyccWW.',
    'cCCCCCCCCCWWc',
    'cc.Kk...cc...',
    'c............',
  ], { c: '#1f6f8b', C: '#4ff0ff', y: '#ffe14d', W: '#ffffff', K: '#1d2233', k: '#0a0c14' });

  W({ id: 'lighthouse', name: 'The Lighthouse', cls: 'beam', rarity: 'L', locked: true, dmg: 20, rate: 0.9, charge: 0.6, spread: 0, proj: 1, speed: 0, range: 360, ammo: 30,
    beam: { len: 360, w: 10, dur: 0.49, tick: 0.1, pierce: true, clears: true, color: '#fff2a8' }, knock: 5, sfx: 'shot_beam', shake: 3,
    desc: 'Charge, then sweep. Deletes bullets. Guides ships home. Guides enemies elsewhere.' }, [
    '............YYY..',
    '.rrwwrrwwrrwYWWY.',
    'rRRwwRRwwRRwYWWWW',
    'rRRwwRRwwRRwYWWWW',
    '.rrwwrrwwrrwYWWY.',
    '..KkK.......YYY..',
    '...kk............',
  ], { r: '#e8423f', R: '#b8361a', w: '#f4f1e8', Y: '#ffd34d', W: '#fff2a8', K: '#1d2233', k: '#0a0c14' });

  // ---------------- launchers ----------------
  W({ id: 'depth', name: 'Depth Charger', cls: 'launcher', rarity: 'U', dmg: 40, rate: 1.2, spread: 0, proj: 1, speed: 220, range: 600, ammo: 30,
    lob: true, lobDist: 140, splash: { dmg: 30, r: 40 }, knock: 6, bullet: { shape: 'orb', r: 4, color: '#ffd34d' }, sfx: 'shot_launcher', shake: 1.6,
    desc: 'Lobs 140 px (or at your target). Never hurts divers.' }, [
    '..yyyyyyyyy..',
    '.ykykykykyyY.',
    'yyyyyyyyyyyYk',
    '.ykykykykyyY.',
    '..ggKk.......',
    '...gg........',
  ], { y: '#ffd34d', k: '#2a2410', Y: '#fff2a8', g: '#4a5568', K: '#1d2233' });

  W({ id: 'torpedo', name: 'Torpedo Tube', cls: 'launcher', rarity: 'R', dmg: 55, rate: 0.8, spread: 0, proj: 1, speed: 200, range: 520, ammo: 24,
    homing: 150, splash: { dmg: 25, r: 32 }, knock: 8, bullet: { shape: 'rocket', r: 3.5 }, sfx: 'shot_launcher', shake: 2,
    desc: 'Homing. It knows where you live. Well, them.' }, [
    '..GGGGGGGGGGG..',
    '.GgggggggggggGr',
    'GgggggggggggggR',
    '.GgggggggggggGr',
    '..GGKkGGGGGGG..',
    '....kk.........',
  ], { G: '#c8d0dc', g: '#6a7a8a', r: '#ff5a5a', R: '#e8423f', K: '#1d2233', k: '#0a0c14' });

  W({ id: 'stickymine', name: 'Barnacle Bombs', cls: 'launcher', rarity: 'U', dmg: 10, rate: 1.5, spread: 0, proj: 1, speed: 200, range: 600, ammo: 36,
    lob: true, lobDist: 110, mine: { arm: 0.4, trigger: 28 }, splash: { dmg: 50, r: 44 }, knock: 8, bullet: { shape: 'mine', r: 3 }, sfx: 'shot_launcher', shake: 1,
    desc: 'Sticks, arms, waits. Pops when something walks by.' }, [
    '..nnnn.......',
    '.nNNNNnggggg.',
    'nNlNlNNGGGGGW',
    'nNNNNNnggggg.',
    '.nnnnKk......',
    '.....kk......',
  ], { n: '#2fbf71', N: '#1a6b45', l: '#b4f0a0', g: '#4a5568', G: '#8a94a6', W: '#ffffff', K: '#1d2233', k: '#0a0c14' });

  // ---------------- melee ----------------
  W({ id: 'coral', name: 'Coral Cutter', cls: 'melee', rarity: 'U', dmg: 28, rate: 2.5, spread: 0, proj: 1, speed: 0, range: 34, ammo: Infinity,
    melee: { arc: 110, r: 34, reflect: true }, knock: 26, sfx: 'melee_swish', shake: 1.2,
    desc: 'Swipes delete bullets. Bring a knife to a gunfight. Win, somehow.' }, [
    '.......ppp...',
    '..pPpPPPPPPp.',
    'SSSpPPPPPPPPW',
    '..pPpPPPPPp..',
    '.......pp....',
  ], { p: '#ff8ab0', P: '#ff5a8a', W: '#fff0f5', S: '#a8693f' });

  W({ id: 'flail', name: 'Anchor Flail', cls: 'melee', rarity: 'R', dmg: 60, rate: 1.0, spread: 0, proj: 1, speed: 0, range: 40, ammo: Infinity,
    melee: { arc: 360, r: 40, reflect: true }, knock: 60, sfx: 'melee_swish', shake: 2.8,
    desc: 'Spin to win. Deletes bullets. Heavy metal, in the literal sense.' }, [
    '.........GG..',
    '..........G.G',
    'SSSSg.g.GGGGG',
    'SSSSg.g.GGGGG',
    '..........G.G',
    '.........GG..',
  ], { S: '#a8693f', g: '#8a94a6', G: '#c8d0dc' });

  // ---------------- specials ----------------
  W({ id: 'sonar', name: 'Sonar Pinger', cls: 'special', rarity: 'R', dmg: 18, rate: 2, spread: 0, proj: 1, speed: 180, range: 260, ammo: 120,
    ghost: true, pierce: 5, knock: 4, bullet: { shape: 'ring', r: 4, grow: 18, color: '#4ff0ff' }, sfx: 'shot_beam', shake: 0.8,
    desc: 'Expanding ping that goes through walls. Ping. Ping. Ouch.' }, [
    '.........cc.',
    '........cC..',
    '.gggggggcCcW',
    'gGGGGGGGCCcW',
    '.ggKgggggcCc',
    '..gk.....cC.',
    '..........cc',
  ], { g: '#2e4a6a', G: '#5a7aa8', c: '#4ff0ff', C: '#1f8fa8', W: '#ffffff', K: '#1d2233', k: '#0a0c14' });

  W({ id: 'ink', name: 'Ink Sprayer', cls: 'special', rarity: 'U', dmg: 3, rate: 20, spread: 20, proj: 1, speed: 160, range: 96, ammo: 300,
    status: { slow: { mul: 0.7, t: 1 } }, knock: 0.5, bullet: { shape: 'ink', r: 2.5 }, sfx: 'shot_smg', shake: 0.2,
    desc: 'Short range, slows 30%. Squid-approved. HR-disapproved.' }, [
    '....VVVV....',
    '..VVvvvvVV..',
    '.VvvwkvvvvVV',
    'SSVvvvvvvvVp',
    '.VvvvvvvvVp.',
    '..VpVpVpVp..',
    '...p.p.p....',
  ], { V: '#3a2a80', v: '#7b5cff', w: '#ffffff', k: '#0a0c14', p: '#c07bff', S: '#a8693f' });

  // ---------------- silly ----------------
  W({ id: 'bubble', name: 'Bubble Blaster', cls: 'silly', rarity: 'C', dmg: 6, rate: 5, spread: 14, proj: 1, speed: 120, range: 260, ammo: 200,
    status: { trap: 1.5 }, knock: 0.5, bullet: { shape: 'bubble', r: 3 }, sfx: 'shot_beam', shake: 0.2,
    desc: 'Bubbles trap small enemies. Weaponized bath time.' }, [
    '.......ccc.',
    '..ppppcWccc',
    '.pPPPPPcccc',
    '.pPyPPP.cc.',
    '..pp.......',
    '..pp.......',
  ], { p: '#7b5cff', P: '#b39cff', c: '#9fefff', W: '#ffffff', y: '#ffd34d' });

  W({ id: 'fishcannon', name: 'Fish Cannon', cls: 'silly', rarity: 'U', locked: true, dmg: 22, rate: 3, spread: 8, proj: 1, speed: 220, range: 420, ammo: 120,
    bounce: 2, knock: 5, bullet: { shape: 'fish', r: 3 }, sfx: 'shot_launcher', shake: 1,
    desc: 'Fish bounce off walls twice. Locally sourced. Very angry.',
    onHit(api, b, e) { api.sfx('squish', 0.5); } }, [
    '.....ooooo....',
    '..oOoooooooo..',
    '.oOOOooooookoo',
    'oOOOOooooooooW',
    '.oOOOoooooooO.',
    '..gg.KOOOOO...',
    '..gg..........',
  ], { o: '#ff8a3d', O: '#b35a1f', k: '#0a0c14', W: '#ffffff', g: '#4a5568', K: '#1d2233' });

  W({ id: 'duckly', name: 'Rubber Duck Launcher', cls: 'silly', rarity: 'U', locked: true, dmg: 16, rate: 3, spread: 10, proj: 1, speed: 200, range: 520, ammo: 100,
    bounce: 4, knock: 4, bullet: { shape: 'duck', r: 3 }, sfx: 'shot_launcher', shake: 0.7,
    desc: 'Ducks bounce 4 times. Quack is a valid war cry.',
    onHit(api, b, e) { api.sfx('duck_squeak', 0.7); } }, [
    '.......yy...',
    '......yyky..',
    '......yyyyoo',
    '.bbbbbbyyy..',
    'bBBBBBBBBBBW',
    'bBBBBBBBBBB.',
    '.bb.Kk......',
    '..b.........',
  ], { y: '#ffd34d', o: '#ff8a3d', b: '#2a5fb0', B: '#6aa0ff', W: '#ffffff', K: '#1d2233', k: '#0a0c14' });

  // ---------------- custom bullet sprites (symmetric) ----------------
  BW.art.def('b_mine', { grid: ['..n..', '.nNn.', 'nNlNn', '.nNn.', '..n..'], pal: { n: '#2fbf71', N: '#1a6b45', l: '#d8ffd0' } });
  BW.art.def('b_ink', { grid: ['.pp.', 'pvwp', 'pvvp', '.pp.'], pal: { p: '#5a3ab0', v: '#c07bff', w: '#ffffff' } });
})();
