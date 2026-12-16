// BREAKWATER content: divers (BW.defCharacter). Sprite 'p_<id>' uses palette chars 'a'/'A' for the player color (amber/cyan), swapped per player.
// ability: { id, name, cd, dur (optional seconds the ability is "active"), activeMods (optional mods while active: moveMul, rateMul, noAmmo),
//            desc, use(api, p), tick(api, p, dt) } . use/tick run on the host only. Ability state lives in p.ab.
// The engine sets p.abilityCd = cd before use(); use() may override it (Pike's two-press anchor does).
(function () {
  'use strict';
  const BW = window.BW;
  const HELMET = { O: '#8a5a1a', y: '#d9a441', Y: '#ffe08a', C: '#123040', w: '#bff6ff', g: '#5a6478', K: '#1d2233', k: '#0a0c14' };
  const near = [];
  // two-frame walk: frame 2 swaps the last two rows (legs)
  function walk(rows, legA, legB) { const f2 = rows.slice(); f2[f2.length - 2] = legA; f2[f2.length - 1] = legB; return [rows, f2]; }

  // ---------------- Rook ----------------
  BW.defCharacter({ id: 'rook', name: 'Rook Okafor', locked: false, unlockHint: 'Start', hp: 6, armor: 2, start: 'rivet',
    line: 'Fixes everything by hitting it, including feelings.', passive: '+1 starting armor',
    ability: { id: 'bulkhead', name: 'Bulkhead', cd: 14, desc: 'Drops a steel wall in front of you that blocks enemy bullets for 4 s.',
      use(api, p) { const d = 20; api.spawnWall(p.x + Math.cos(p.aim) * d, p.y + Math.sin(p.aim) * d, p.aim, 48, 4, p.idx); api.sfx('door_slam', 0.6); api.shake(0.2); } },
    colorAccent: '#ffd166' });
  BW.art.def('p_rook', { frames: walk([
    '....OOOOO.....',
    '...OyYYyyO....',
    '..OyYyyyyyO...',
    '..OyCCCCCyO...',
    '..OyCwwCCyO...',
    '..OyCwCCCyO...',
    '..OOyyyyyOO...',
    '..gAaaaaaaAg..',
    '.ggaaaaaaaaag.',
    '.gaKKKkKKKaag.',
    '.gaaaaaaaaaag.',
    '..Aaaaaaaaaa..',
    '...aaA..Aaa...',
    '...KKK..KKK...',
  ], '....aA..Aaa...', '....KK...KK...'), pal: HELMET });

  // ---------------- Juno ----------------
  BW.defCharacter({ id: 'juno', name: 'Juno Vale', locked: false, unlockHint: 'Start', hp: 6, armor: 1, start: 'rivet', mods: { rateMul: 1.1 },
    line: 'Runs on energy drinks and spite. Mostly spite.', passive: '+10% fire rate',
    ability: { id: 'overclock', name: 'Overclock', cd: 16, dur: 4, activeMods: { rateMul: 2, noAmmo: true, moveMul: 1.15 },
      desc: '4 s of double fire rate, free ammo and +15% speed.', use(api, p) { api.fx('ring', p.x, p.y, '#ff5ad8'); } },
    colorAccent: '#ff5ad8' });
  BW.art.def('p_juno', { frames: walk([
    '.......p......',
    '....GGGpG.....',
    '...GWGGGGG....',
    '..GGCCCCCGG...',
    '..GCpwCCCCG...',
    '..GCCCCCCCG...',
    '..GGGGGGGGGpp.',
    '...AaaaaaA..p.',
    '..gaaaaaaag...',
    '..gaKpppKag...',
    '..gaaaaaaag...',
    '...Aaaaaaa....',
    '...aA...Aa....',
    '...KK...KK....',
  ], '....aA.Aa.....', '....KK.KK.....'), pal: Object.assign({}, HELMET, { G: '#c8d0dc', W: '#ffffff', p: '#ff5ad8' }) });

  // ---------------- Pike ----------------
  // Riptide Anchor: press once to drop an anchor (6 s), press again to snap back to it. Both ends clear bullets in 64 px and hit for 30.
  function anchorBlast(api, p, x, y) {
    api.clearBullets(x, y, 64);
    api.enemiesNear(x, y, 64, near);
    for (let i = 0; i < near.length; i++) api.damage(near[i], 30, p);
    api.fx('pop', x, y, '#4ff0ff'); api.fx('ring', x, y, '#4ff0ff');
  }
  // api.spawnMarker / api.endMarker are optional (requested in NEEDS_A.md): a replicated 'anchor' zone drawn with sprite 'z_anchor'.
  // Without them the anchor spot pulses with a shimmer fx every 0.5 s (fx events replicate to the guest).
  function dropAnchor(api, p, cd) { const s = p.ab; s.anchor = false; p.abilityT = 0; p.abilityCd = cd; if (api.endMarker) api.endMarker('anchor', p.idx); }
  BW.defCharacter({ id: 'pike', name: 'Pike', locked: true, unlockHint: 'Beat Old Rustjaw', hp: 6, armor: 1, start: 'rivet', mods: { moveMul: 1.1 },
    line: 'Has never once used the stairs.', passive: '+10% move speed',
    ability: { id: 'anchor', name: 'Riptide Anchor', cd: 10,
      desc: 'Press to drop an anchor, press again within 6 s to snap back. Both ends blast bullets and enemies.',
      use(api, p) {
        const s = p.ab;
        if (s.anchor && s.room === api.room) {
          const fx0 = p.x, fy0 = p.y;
          anchorBlast(api, p, fx0, fy0);
          p.x = s.ax; p.y = s.ay; p.safeX = s.ax; p.safeY = s.ay; p.vx = 0; p.vy = 0; p.dashT = 0;
          anchorBlast(api, p, s.ax, s.ay);
          api.sfx('anchor', 1); api.shake(0.3);
          dropAnchor(api, p, 10);
          return;
        }
        // drop: use the last safe tile so a mid-dash press over a pit never anchors into the pit
        s.anchor = true; s.room = api.room; s.ax = p.safeX || p.x; s.ay = p.safeY || p.y; s.t = 6; s.fxT = 0;
        p.abilityT = 6; p.abilityCd = 0.3;
        api.fx('shimmer', s.ax, s.ay, '#4ff0ff');
        if (api.spawnMarker) api.spawnMarker('anchor', s.ax, s.ay, 6, p.idx);
      },
      tick(api, p, dt) {
        const s = p.ab; if (!s.anchor) return;
        if (s.room !== api.room || p.downed) { dropAnchor(api, p, 3); return; }
        s.t -= dt; s.fxT -= dt;
        if (s.fxT <= 0 && !api.spawnMarker) { s.fxT = 0.5; api.fx('shimmer', s.ax, s.ay, '#4ff0ff'); }
        if (s.t <= 0) dropAnchor(api, p, 6);
      } },
    colorAccent: '#4ff0ff' });
  BW.art.def('z_anchor', { frames: [[
    '....ccc....',
    '....cWc....',
    '.....G.....',
    '..GGGGGGG..',
    '.....G.....',
    '.....G.....',
    'G....G....G',
    'GG...G...GG',
    '.GG..G..GG.',
    '..GGGGGGG..',
    '....GGG....',
  ], [
    '....CCC....',
    '....CcC....',
    '.....G.....',
    '..GGGGGGG..',
    '.....G.....',
    '.....G.....',
    'G....G....G',
    'GG...G...GG',
    '.GG..G..GG.',
    '..GGGGGGG..',
    '....GGG....',
  ]], pal: { G: '#5cc8ff', c: '#4ff0ff', C: '#1f8fa8', W: '#ffffff' } });
  BW.art.def('p_pike', { frames: walk([
    '......NN......',
    '....GGNNGG....',
    '...GgggggGG...',
    '..GgCCCCCCgG..',
    '..GgCwcCCCgG..',
    '..GgCCCCCCgG..',
    '...GGggggGG...',
    '...AaaaaaaA...',
    '..AaaaGaaaaA..',
    '.gaaaGGGaaaag.',
    '.gAaaaGaaaaAg.',
    '...aaaaaaaa...',
    '...aA...Aa....',
    '..KKK...KKK...',
  ], '....aA.Aa.....', '...KKK.KKK....'), pal: Object.assign({}, HELMET, { N: '#4ff0ff', G: '#2e6ea8', g: '#5cc8ff', c: '#4ff0ff' }) });

  // ---------------- Doc Sable ----------------
  // Patch Drone: heals Sable and a partner within 96 px for 1. A downed partner within 160 px is revived on the spot.
  BW.defCharacter({ id: 'sable', name: 'Doc Sable', locked: true, unlockHint: 'Reach floor 3, or revive a partner 10 times', hp: 6, armor: 1, start: 'rivet',
    mods: { reviveMul: 1.4 }, line: 'Licensed medic. The license is laminated. Don\'t look closer.', passive: 'Revives 40% faster',
    ability: { id: 'drone', name: 'Patch Drone', cd: 22, dur: 1.5,
      desc: 'Heals you and a nearby partner for 1. Revives a downed partner within 160 px instantly.',
      use(api, p) {
        if (p.hp < p.maxHp) api.heal(p, 1);
        api.fx('heal', p.x, p.y); api.fx('ring', p.x, p.y, '#7dff9a');
        const o = api.partner(p); if (!o) return;
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (o.downed && d < 160) { api.revive(o, p); api.fx('heal', o.x, o.y); }
        else if (!o.downed && d < 96 && o.hp < o.maxHp) { api.heal(o, 1); api.fx('heal', o.x, o.y); }
      } },
    colorAccent: '#7dff9a' });
  BW.art.def('p_sable', { frames: walk([
    '....WWWWW.....',
    '...WwwrwwW....',
    '..WwwrrrwwW...',
    '..WCCCCCCCW...',
    '..WCcwCCCCW...',
    '..WCCCCCCCW...',
    '..WWwwwwwWW...',
    '..gAaaaaaaAg..',
    '.gaaaWWWaaaag.',
    '.gaaaWrWaaaag.',
    '.gaaaWWWaaaag.',
    '..Aaaaaaaaaa..',
    '...aA...Aa....',
    '...KK...KK....',
  ], '....aA.Aa.....', '....KK.KK.....'), pal: Object.assign({}, HELMET, { W: '#e8eef4', w: '#ffffff', r: '#e8423f', c: '#4ff0ff' }) });
})();
