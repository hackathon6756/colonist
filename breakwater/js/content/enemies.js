// BREAKWATER content: enemy patterns (BW.defPattern) and enemies (BW.defEnemy) with sprites 'e_<id>' (frames = walk/idle cycle).
// Patterns must be deterministic: only use the rng passed in (never Math.random). The guest replays them from emitter records.
// Sprites face right (the renderer mirrors them when an enemy walks left).
// Note: attack.spawn is an enemy id string (the engine calls spawnEnemy(a.spawn, ...)).
(function () {
  'use strict';
  const BW = window.BW;
  const TAU = Math.PI * 2;

  // ---- sprite helpers (run once at load) ----
  // frame 2 by shifting the rows from `from` down alternately left/right: wiggling legs, tentacles, fins
  function wig(rows, from) {
    return rows.map((r, i) => {
      if (i < from) return r;
      return (i - from) % 2 === 0 ? '.' + r.slice(0, -1) : r.slice(1) + '.';
    });
  }
  function rep(rows, a, b) { return rows.map(r => r.split(a).join(b)); }
  function mirror(rows) { return rows.map(r => r.split('').reverse().join('')); }
  function swap(rows, a, b) { return rows.map(r => r.split(a).join('\u0001').split(b).join(a).split('\u0001').join(b)); }
  function E(d, frames, pal) { BW.defEnemy(d); BW.art.def('e_' + d.id, { frames, pal }); }

  // ================= patterns =================
  // floor 1
  BW.defPattern({ id: 'polyp3', kind: 'aimed', n: 3, arc: 26, speed: 140, bullet: 'orb' });
  BW.defPattern({ id: 'husk_burst', kind: 'aimed', n: 1, speed: 150, bullet: 'orb', count: 3, interval: 0.15 });
  BW.defPattern({ id: 'puffring', kind: 'ring', n: 8, speed: 90, bullet: 'big', offset: 22.5 });
  // elite 'volatile' death burst (the engine looks this id up)
  BW.defPattern({ id: 'volatile16', kind: 'ring', n: 16, speed: 100, bullet: 'orb' });
  // floor 2
  BW.defPattern({ id: 'jelly_pulse', kind: 'ring', n: 8, speed: 70, bullet: 'spore', life: 3 });
  BW.defPattern({ id: 'sentry_spiral', kind: 'spiral', n: 4, speed: 115, bullet: 'orb', count: 8, interval: 0.25, rotate: 18 });
  BW.defPattern({ id: 'mine6', kind: 'ring', n: 6, speed: 100, bullet: 'orb' });
  BW.defPattern({ id: 'blob_spit', kind: 'aimed', n: 2, arc: 30, speed: 95, bullet: 'big', life: 3 });
  // floor 3
  BW.defPattern({ id: 'lantern_needle', kind: 'aimed', n: 1, speed: 280, bullet: 'needle' });
  // Siren song: a 14 orb ring with a 3 orb gap at a seeded angle, then a second ring half a step over with the gap shifted.
  BW.defPattern({ id: 'siren_ring', kind: 'custom', bullet: 'orb', speed: 90, count: 2, interval: 0.45, fn(api, em, rng, emit, v) {
    const n = 14, step = TAU / n;
    if (v === 0) em.gapI = (rng() * n) | 0; else em.gapI = (em.gapI + (rng() < 0.5 ? 2 : n - 2)) % n;
    const base = em.ang + (v ? step / 2 : 0);
    for (let i = 0; i < n; i++) {
      const d = (i - em.gapI + n) % n; if (d <= 1 || d === n - 1) continue; // gap of 3
      emit(em.x, em.y, base + i * step, 90, 'orb');
    }
  } });
  BW.defPattern({ id: 'siren_wave', kind: 'aimed', n: 3, arc: 36, speed: 105, bullet: 'orb', wobble: 7, wobbleFreq: 5 });
  BW.defPattern({ id: 'angler_shock', kind: 'ring', n: 10, speed: 120, bullet: 'big', life: 3 });
  BW.defPattern({ id: 'warden5', kind: 'aimed', n: 5, arc: 44, speed: 145, bullet: 'orb' });
  BW.defPattern({ id: 'wraith8', kind: 'ring', n: 8, speed: 125, bullet: 'orb', offset: 22.5 });

  // ================= floor 1 =================
  E({ id: 'crab', name: 'Grunt Crab', floor: 1, hp: 30, speed: 70, r: 6, cost: 1, contact: 1, brain: 'chase',
    hurtSfx: 'clank', deathFx: 'pop', deathColor: '#ff8a3d', flavor: 'Pinches first. Apologizes never.' }, [[
    '.oo..........oo.',
    'oOoo........ooOo',
    'oo.o..w..w..o.oo',
    '...ot.k..k.to...',
    '....tttttttt....',
    '...tTttttttTt...',
    '..tttttttttttt..',
    '..tTtTttttTtTt..',
    '...tttttttttt...',
    '..t.t.t..t.t.t..',
    '.t..t......t..t.',
  ], [
    '..o..........o..',
    '.oOo........oOo.',
    '.oo...w..w...oo.',
    '...ot.k..k.to...',
    '....tttttttt....',
    '...tTttttttTt...',
    '..tttttttttttt..',
    '..tTtTttttTtTt..',
    '...tttttttttt...',
    '...t.t.tt.t.t...',
    '..t..t....t..t..',
  ]], { t: '#d0603a', T: '#8a3420', o: '#ff9a5a', O: '#c0562f' });

  const RAT = [
    '.........SS...',
    '...SSSSSSSsS..',
    '..SSsssSSSSrSk',
    'pSSSSSSSSSSSS.',
    'p.SSSSSSSSSS..',
    '.p..S.S..S.S..',
  ];
  E({ id: 'rat', name: 'Bilge Rat', floor: 1, hp: 12, speed: 135, r: 4, cost: 0.8, contact: 1, brain: 'swarm', fodder: true,
    hurtSfx: 'squish', deathFx: 'pop', deathColor: '#c8a08a', flavor: 'Comes in threes. Leaves in pieces.' },
    [RAT, wig(RAT, 5)], { S: '#8a6a5a', s: '#c8a89a', r: '#ff3040', k: '#ff8aa0', p: '#ff8aa0' });

  E({ id: 'polyp', name: 'Spitter Polyp', floor: 1, hp: 40, speed: 0, r: 7, cost: 2, contact: 1, brain: 'turret',
    attacks: [{ pattern: 'polyp3', every: 2.2, telegraph: 0.6, range: 260, needsLOS: true }], hurtSfx: 'squish', deathFx: 'ink', deathColor: '#ff5ad8',
    knockResist: 1, flavor: 'Spits first, asks never.' }, [[
    '.....mmmm.....',
    '...mmMmmMmm...',
    '..mMmkkkkmMm..',
    '..mmkrrrrkmm..',
    '..mMkrRRrkMm..',
    '..mmkrrrrkmm..',
    '...mmkkkkmm...',
    '.m..mMmmMm..m.',
    '.mm..mMMm..mm.',
    '..mm.mMMm.mm..',
    '...mmmMMmmm...',
    '..gGgggggggg..',
    '.gggGgggGgggg.',
  ], [
    '.....mmmm.....',
    '...mmMmmMmm...',
    '..mMmmkkmmMm..',
    '..mmmkrrkmmm..',
    '..mMmkRRkmMm..',
    '..mmmmkkmmmm..',
    '...mmmmmmmm...',
    'm...mMmmMm...m',
    '.m...mMMm...m.',
    '.mmm.mMMm.mmm.',
    '...mmmMMmmm...',
    '..gGgggggggg..',
    '.gggGgggGgggg.',
  ]], { m: '#ff6ab0', M: '#b8327a', k: '#3a0a24', r: '#ff2a5a', R: '#ffd0e0', g: '#3c4a5a', G: '#6a7a8a' });

  E({ id: 'husk', name: 'Diver Husk', floor: 1, hp: 45, speed: 55, r: 6, cost: 2, contact: 1, brain: 'keepAway', brainOpts: { range: 120 },
    attacks: [{ pattern: 'husk_burst', every: 2.5, telegraph: 0.6, range: 240, needsLOS: true }], hurtSfx: 'clank', deathFx: 'pop', deathColor: '#7dff9a',
    flavor: 'Still on shift. Has been since 1987.' }, [[
    '....LLLLL.....',
    '...LlllllL....',
    '..LlCCCCClL...',
    '..LlCYYCClL...',
    '..LlCCCCClL...',
    '...LLlllLL....',
    '..NnnnnnnnN...',
    '.NnnnNnnnnnN..',
    '.snnnnnnnnns..',
    '..nnNnnnNnn...',
    '..nnnnnnnnn...',
    '...nN...Nn....',
    '...NN...NN....',
  ], [
    '....LLLLL.....',
    '...LlllllL....',
    '..LlCCCCClL...',
    '..LlCYYCClL...',
    '..LlCCCCClL...',
    '...LLlllLL....',
    '..NnnnnnnnN...',
    '.NnnnNnnnnnN..',
    '.snnnnnnnnns..',
    '..nnNnnnNnn...',
    '..nnnnnnnnn...',
    '....nN.Nn.....',
    '....NN.NN.....',
  ]], { l: '#b4f0a0', L: '#5d8f4e', C: '#10241a', Y: '#fff2a8', n: '#3f8f5a', N: '#22543a', s: '#8fae9a' });

  E({ id: 'puffer', name: 'Puffer', floor: 1, hp: 25, speed: 80, r: 6, cost: 1.5, contact: 1, brain: 'chase', brainOpts: { explodeAt: 26, telegraph: 0.6 },
    onDeath: { pattern: 'puffring' }, hurtSfx: 'squish', deathFx: 'pop', deathColor: '#ffd34d', flavor: 'Holds its breath. Then yours.' }, [[
    '......y.y.....',
    '...y.yyyyy.y..',
    '....yYYyyyy...',
    '..yyYyyyyyyyy.',
    '...yyywkyywky.',
    '..yyyyyyyyyyy.',
    '...yyyyyOOyy..',
    '..yyyyyyyyyyy.',
    '...yyyyyyyyy..',
    '..y..yyyyy..y.',
    '......y.y.....',
  ], [
    '.....y...y....',
    '..y..yyyyy..y.',
    '....yYYyyyy...',
    '...yYyyyyyyyy.',
    '..yyyywkyywky.',
    '...yyyyyyyyyy.',
    '..yyyyyyOOyy..',
    '...yyyyyyyyyy.',
    '....yyyyyyyy..',
    '...y.yyyyy.y..',
    '.....y...y....',
  ]], { y: '#ffd34d', Y: '#fff2a8', O: '#ff8a3d' });

  // ================= floor 2 =================
  E({ id: 'lamprey', name: 'Lamprey', floor: 2, hp: 50, speed: 60, r: 6, cost: 2, contact: 1, brain: 'charger',
    brainOpts: { chargeSpeed: 320, chargeDist: 200, telegraph: 0.7 }, teleLen: 200, knockResist: 0.3,
    hurtSfx: 'squish', deathFx: 'ink', deathColor: '#b48ad8', flavor: 'All mouth. Zero manners.' }, [[
    '..........MMM...',
    '..vvvvvvvvVVVMm.',
    'vvVVVVVVVVVyVVmW',
    '.vVVvVVvVVVVVVmW',
    '..vvvvvvvvVVVMm.',
    '..........MMM...',
  ], [
    '..........MMM...',
    '.vvvvvvvvvVVVMm.',
    '.vVVVVVVVVVyVVmW',
    'vvVVvVVvVVVVVVmW',
    '..vvvvvvvvVVVMm.',
    '..........MMM...',
  ]], { v: '#7a5a9a', V: '#b48ad8', M: '#9e2a4a', m: '#ff5a7a', W: '#ffffff', y: '#ffe14d' });

  const JELLY = [
    '....ppppp....',
    '..ppPPPPPpp..',
    '.pPPPWPPPPPp.',
    'pPPPWWWPPPPPp',
    'pPPPPWPPPPPPp',
    'pPPPPPPPPPPPp',
    '.ppppppppppp.',
    '.p.p.p.p.p.p.',
    '.p..p.p..p.p.',
    '..p.p..p..p..',
    '..p..p.p.p...',
  ];
  E({ id: 'jelly', name: 'Jelly Medic', floor: 2, hp: 45, speed: 50, r: 7, cost: 2.5, contact: 1, brain: 'healer', brainOpts: { heal: 0.1, every: 3 },
    attacks: [{ pattern: 'jelly_pulse', every: 3.6, telegraph: 0.6, range: 200, needsLOS: false }],
    hurtSfx: 'squish', deathFx: 'ink', deathColor: '#ff8ad8', flavor: 'Heals its friends. Has no friends. Heals anyway.' },
    [JELLY, wig(JELLY, 7)], { p: '#ff8ad8', P: '#ffc4f0', W: '#ffffff' });

  const BLOB = [
    '.....nnnn.....',
    '...nnllnnnn...',
    '..nlllnnnnnn..',
    '.nnlnnnnnnnnn.',
    '.nnnkwnnnkwnn.',
    'nnnnkknnnkknnn',
    'nnnnnnnnnnnnnn',
    'nnnnnNNNNnnnnn',
    '.nnnnnnnnnnnn.',
    '..NNnnnnnnNN..',
    '....NNNNNN....',
  ];
  const BLOB2 = ['..............', '....nnnnnn....', '..nnllnnnnnn..', '.nlllnnnnnnnn.', 'nnnkwnnnnkwnnn', 'nnnkknnnnkknnn', 'nnnnnnnnnnnnnn', 'nnnnnnNNNnnnnn', 'nnnnnnnnnnnnnn', '.NNNnnnnnnNNN.', '...NNNNNNNN...'];
  const BLOBP = { n: '#9be86a', N: '#4a9a3a', l: '#e0ffd0' };
  E({ id: 'blob', name: 'Splitter Blob', floor: 2, hp: 60, speed: 60, r: 8, cost: 2, contact: 1, brain: 'chase',
    attacks: [{ pattern: 'blob_spit', every: 3.2, telegraph: 0.6, range: 180, needsLOS: true }],
    onDeath: { split: 'blobling', n: 2 }, knockResist: 0.2, hurtSfx: 'squish', deathFx: 'ink', deathColor: '#9be86a',
    flavor: 'Kill it once, fight it twice. Math is cruel.' }, [BLOB, BLOB2], BLOBP);
  const BLING = [
    '...nnnn...',
    '.nnllnnnn.',
    'nnlnnnnnnn',
    'nnkwnnkwnn',
    'nnkknnkknn',
    'nnnnNNnnnn',
    '.nnnnnnnn.',
    '..NNNNNN..',
  ];
  E({ id: 'blobling', name: 'Blobling', floor: 2, hp: 20, speed: 75, r: 6, cost: 0, contact: 1, brain: 'chase', sub: true,
    onDeath: { split: 'blobmini', n: 2 }, hurtSfx: 'squish', deathFx: 'ink', deathColor: '#9be86a', flavor: 'Half the blob. All the attitude.' },
    [BLING, ['..........', '..nnnnnn..', '.nllnnnnn.', 'nnkwnnkwnn', 'nnkknnkknn', 'nnnnNNnnnn', 'nnnnnnnnnn', '.NNNNNNNN.']], BLOBP);
  E({ id: 'blobmini', name: 'Blobmini', floor: 2, hp: 8, speed: 95, r: 4, cost: 0, contact: 1, brain: 'swarm', sub: true, fodder: true,
    hurtSfx: 'squish', deathFx: 'pop', deathColor: '#9be86a', flavor: 'Tiny. Furious. Sticky.' },
    [['.nnnn.', 'nlnnnn', 'nwknwk', 'nnnnnn', '.NNNN.'], ['......', '.nnnn.', 'nwknwk', 'nnnnnn', 'NNNNNN']], BLOBP);

  const SENTRY = [
    '......y.......',
    '......G.......',
    '.....GGG......',
    '...gggggggg...',
    '..gGGGGGGGGg..',
    '.gGGkkkkkkGGg.',
    'ogGkyyyyyykGgo',
    'ogGkyYYYYykGgo',
    '.gGkkkkkkkkGg.',
    '..gGGGGGGGGg..',
    '...gggoogggg..',
    '....KKKKKK....',
    '...KKKKKKKK...',
  ];
  E({ id: 'sentry', name: 'Spiral Sentry', floor: 2, hp: 70, speed: 0, r: 7, cost: 3, contact: 1, brain: 'turret', knockResist: 1,
    attacks: [{ pattern: 'sentry_spiral', every: 4.2, telegraph: 0.6, range: 300, needsLOS: true }],
    hurtSfx: 'clank', deathFx: 'pop', deathColor: '#ffe14d', flavor: 'Spins to win. Never wins. Keeps spinning.' },
    [SENTRY, swap(SENTRY, 'y', 'o')], { g: '#3a5a4a', G: '#6a9a7a', y: '#ffe14d', Y: '#fff8c0', o: '#d9a441' });

  const LAYER = [
    '....kk..kk....',
    '...kRRkkRRk...',
    '..gggggggggg..',
    '.gGGGGGGGGGGg.',
    'gGGcGGGGGGcGGg',
    'gGGGGGGGGGGGGg',
    '.gggggggggggg.',
    '..g.g.g..g.g..',
    '.g..g.g..g..g.',
  ];
  E({ id: 'minelayer', name: 'Mine Layer', floor: 2, hp: 55, speed: 70, r: 7, cost: 2, contact: 1, brain: 'wander',
    attacks: [{ spawn: 'seamine', every: 4, telegraph: 0.6, range: 9999, needsLOS: false }],
    hurtSfx: 'clank', deathFx: 'pop', deathColor: '#ff5a5a', flavor: 'Leaves little presents. Do not open them.' },
    [LAYER, wig(LAYER, 7)], { g: '#4a5568', G: '#8a94a6', c: '#ffe14d', R: '#e8423f', k: '#1d2233' });
  // Dropped by the Mine Layer. Arms in 0.6 s, pops into a 6 ring when a diver comes within 32 px. Shoot it to pop it early.
  const MINE = [
    '....k....',
    '..k.g.k..',
    '.kgGGGgk.',
    '..GgGGGk.',
    'kgGGLGGgk',
    '..GGGGGk.',
    '.kgGGGgk.',
    '..k.g.k..',
    '....k....',
  ];
  E({ id: 'seamine', name: 'Sea Mine', floor: 2, hp: 6, speed: 0, r: 4, cost: 0, contact: 0, brain: 'mine', brainOpts: { arm: 0.6, trigger: 32 }, sub: true, fodder: true,
    onDeath: { pattern: 'mine6' }, knockResist: 1, hurtSfx: 'clank', deathFx: 'pop', deathColor: '#ff3040', flavor: 'Personal space, weaponized.' },
    [MINE, rep(MINE, 'L', 'R')], { k: '#1d2233', g: '#3a4258', G: '#5a6478', L: '#ff3040', R: '#6a1020' });

  // ================= floor 3 =================
  const LANTERN = [
    '.........y..',
    '........yYy.',
    '.....KK..y..',
    '....KVVK.K..',
    '...KVVVVK.K.',
    '...VcVVcV...',
    '...VVVVVV...',
    '..VVVVVVVV..',
    '.VVvVVVVvVV.',
    '.V.VVVVVV.V.',
    '...VVVVVV...',
    '...V.VV.V...',
    '..VV....VV..',
  ];
  E({ id: 'lantern', name: 'Lantern Sniper', floor: 3, hp: 50, speed: 40, r: 6, cost: 3, contact: 1, brain: 'keepAway', brainOpts: { range: 220 },
    attacks: [{ pattern: 'lantern_needle', every: 2.8, telegraph: 0.9, lockAt: 0.2, range: 340, needsLOS: true }], teleLine: true, teleLen: 340,
    hurtSfx: 'clank', deathFx: 'pop', deathColor: '#ffe14d', flavor: 'Sees you from across the room. Judges you from closer.' },
    [LANTERN, swap(wig(LANTERN, 11), 'y', 'Y')], { V: '#8a6ad8', v: '#c8b0ff', c: '#4ff0ff', y: '#ffe14d', Y: '#ffffff', K: '#2a1a4a' });

  const SIREN = [
    '...pppppp....',
    '..pPPPPPPp...',
    '.pPssssssPp..',
    '.pPsksskPPp..',
    '.pPssssssPp..',
    '.pPPsmmsPPp..',
    '.pP.ssss.Pp..',
    '.p..cccc..p..',
    '...cCCCCc....',
    '...cCCCCc....',
    '....cCCc.....',
    '....cCCc.....',
    '...cc..cc....',
    '..c......c...',
  ];
  E({ id: 'siren', name: 'Siren', floor: 3, hp: 80, speed: 45, r: 7, cost: 3.5, contact: 1, brain: 'keepAway', brainOpts: { range: 140 },
    attacks: [{ pattern: 'siren_ring', every: 3.6, telegraph: 0.8, range: 260, needsLOS: false }, { pattern: 'siren_wave', every: 2.6, telegraph: 0.6, range: 240, needsLOS: true }],
    hurtSfx: 'squish', deathFx: 'ink', deathColor: '#ff4fd8', flavor: 'Sings one song. It is about you. It is not nice.' },
    [SIREN, wig(swap(SIREN, 'm', 'k'), 12)], { p: '#ff4fd8', P: '#b02a98', s: '#c8f0ff', k: '#0a0c14', m: '#ff2a5a', c: '#4ff0ff', C: '#1f8fa8' });

  // faces left in the grid, mirrored to face right
  const ANGLER = mirror([
    '..........yY........',
    '.........y..y.......',
    '........y...........',
    '....VVVVy...........',
    '...VvvvvVVVVV.......',
    '..VvvvvvvvvvvVVV....',
    '.VvvcCvvvvvvvvvVV...',
    'VvvvCCvvvvvvvvvvVV..',
    'VvvvvvvvvvvvvvvvvVV.',
    'VWvWvWvWvvvvvvvvvvVV',
    '.kkkkkkkkWvvvvvvvVVV',
    'VWvWvWvWvvvvvvvvvVV.',
    'Vvvvvvvvvvvvvvvvvv..',
    '.VVvvvvvvvvvvvvVV...',
    '...VVVVVVVVVVVVV....',
    '....VV.......VV.....',
  ]);
  E({ id: 'angler', name: 'Anglerfish Brute', floor: 3, hp: 220, speed: 45, r: 10, cost: 5, contact: 2, brain: 'charger',
    brainOpts: { chargeSpeed: 260, chargeDist: 220, telegraph: 0.8 }, teleLen: 220, knockResist: 0.8,
    attacks: [{ pattern: 'angler_shock', on: 'chargeEnd' }],
    hurtSfx: 'squish', deathFx: 'ink', deathColor: '#ffe14d', flavor: 'The light is a lure. So is the smile.' },
    [ANGLER, swap(ANGLER, 'y', 'Y')], { V: '#3a2a60', v: '#6a4ab0', c: '#ffe14d', C: '#fff8c0', W: '#ffffff', k: '#0a0c14', y: '#ffe14d', Y: '#ff9a3c' });

  const WARDEN = [
    '.....GGGG.....',
    '...GGggggGG...',
    '..GggggggggG..',
    '.GggKKKKKKggG.',
    '.GgKccccccKgG.',
    'GggKcCWWCcKggG',
    'GggKcWkkWcKggG',
    'GggKcCWWCcKggG',
    '.GgKccccccKgG.',
    '.GggKKKKKKggG.',
    '..GggggggggG..',
    '...GGggggGG...',
    '....y.yy.y....',
    '.....y..y.....',
  ];
  // Shielded lunger. The frontal shield blocks bullets while it lines up (telegraph); it drops during the lunge, and the drone keeps facing
  // its lunge direction afterwards, so its flank and back are open. Ends each lunge with a 5-spread down the lane it charged.
  // (Design had an orbiter, but the orbiter always faces its target, which made the shield unbeatable solo. See NEEDS_A.md.)
  E({ id: 'warden', name: 'Warden Drone', floor: 3, hp: 90, speed: 65, r: 7, cost: 3, contact: 1, brain: 'charger',
    brainOpts: { chargeSpeed: 300, chargeDist: 130, telegraph: 0.7 }, teleLen: 130, shield: true, knockResist: 0.5,
    attacks: [{ pattern: 'warden5', on: 'chargeEnd' }],
    hurtSfx: 'clank', deathFx: 'pop', deathColor: '#ff9a3c', flavor: 'Shield up front. Lunges, then forgets to turn around. Flank it.' },
    [WARDEN, rep(WARDEN, 'y', 'C')], { G: '#c8d0dc', g: '#5a6478', c: '#ff9a3c', C: '#ffd34d', W: '#fff2a8', k: '#0a0c14', K: '#1d2233', y: '#4ff0ff' });

  const WRAITH = [
    '...cccccc...',
    '..cCCCCCCc..',
    '.cCkkCCkkCc.',
    '.cCkWCCkWCc.',
    '.cCCCCCCCCc.',
    '.cCCCkkCCCc.',
    '..cCCCCCCc..',
    '.cCCCCCCCCc.',
    'cCCcCCCCcCCc',
    'cC.cCCCCc.Cc',
    '...cCCCCc...',
    '..cC.CC.Cc..',
    '..c..c..c...',
    '.c...c...c..',
  ];
  E({ id: 'wraith', name: 'Echo Wraith', floor: 3, hp: 60, speed: 0, r: 6, cost: 3, contact: 1, brain: 'teleporter', brainOpts: { every: 3 },
    attacks: [{ pattern: 'wraith8', on: 'arrive' }],
    hurtSfx: 'squish', deathFx: 'pop', deathColor: '#c9a2ff', flavor: 'Was a diver once. Now just a rumor with teeth.' },
    [WRAITH, wig(WRAITH, 10)], { c: '#e0d0ff', C: '#9a7aff', k: '#1a0a3a', W: '#4ff0ff' });
})();
