// BREAKWATER content (agent B): meta progression (BW.defMeta).
// unlocks: test(save, summary) runs at run end with the updated save + run summary. Each test also checks that its target is
//   actually locked in the registry, so an unlock never announces something the player already had.
// awards: score(playerSummary, runSummary); each player gets the highest scoring award not already given this run,
//   so scores are kept on a similar scale (a strong showing in a category is roughly 10 to 20 points).
// tips: one random line on loading and results screens.
(function () {
  'use strict';
  const BW = window.BW;
  const locked = (table, id) => { const d = BW.reg[table][id]; return !!(d && d.locked); };
  const W = id => locked('weapons', id), I = id => locked('items', id), C = id => locked('characters', id);
  const boss = (s, id) => (s.bossKills && s.bossKills[id]) || 0;

  BW.defMeta({
    unlocks: [
      { id: 'pike', type: 'char', target: 'pike', hint: 'Beat Old Rustjaw', test(s) { return C('pike') && boss(s, 'rustjaw') > 0; } },
      { id: 'sable', type: 'char', target: 'sable', hint: 'Reach floor 3 or revive a partner 10 times', test(s) { return C('sable') && (s.bestFloor >= 3 || s.revives >= 10); } },
      { id: 'pity', type: 'weapon', target: 'fishcannon', hint: 'Die on floor 1 three times. Pity prize!', test(s) { return W('fishcannon') && (s.floor1Deaths || 0) >= 3; } },
      { id: 'duckly', type: 'weapon', target: 'duckly', hint: 'Revive a partner 5 times', test(s) { return W('duckly') && s.revives >= 5; } },
      { id: 'pearl', type: 'weapon', target: 'pearl', hint: 'Beat the Kelp Matron', test(s) { return W('pearl') && boss(s, 'matron') > 0; } },
      { id: 'lighthouse', type: 'weapon', target: 'lighthouse', hint: 'Win a run', test(s) { return W('lighthouse') && s.wins >= 1; } },
      { id: 'invoice', type: 'weapon', target: 'invoice', hint: 'Defeat 500 enemies in total', test(s) { return W('invoice') && s.kills >= 500; } },
      { id: 'ducky', type: 'item', target: 'ducky', hint: 'Finish 5 runs, win or lose', test(s) { return I('ducky') && s.runs >= 5; } },
      { id: 'instinct', type: 'item', target: 'instinct', hint: 'Beat The Wake', test(s) { return I('instinct') && boss(s, 'wake') > 0; } },
      { id: 'glass', type: 'item', target: 'glass', hint: 'Win a run in under 22 minutes', test(s, r) { return I('glass') && !!(r && r.won && r.time < 1320); } },
      { id: 'staticsocks', type: 'item', target: 'staticsocks', hint: 'Defeat 1500 enemies in total', test(s) { return I('staticsocks') && s.kills >= 1500; } },
    ],
    awards: [
      { id: 'reaper', title: 'Reef Reaper', desc: 'Most kills. The fish are filing complaints.', score(ps) { return ps.kills / 8; } },
      { id: 'sponge', title: 'Bullet Sponge', desc: 'Took the most hits. For the team, obviously.', score(ps) { return ps.hitsTaken * 1.2; } },
      { id: 'medic', title: 'Unlicensed Medic', desc: 'Picked a partner off the floor. Twice is a habit.', score(ps) { return ps.revives * 7; } },
      { id: 'goblin', title: 'Scrap Goblin', desc: 'Died rich. Or lived rich. Either way, rich.', score(ps) { return ps.scrap / 30; } },
      { id: 'bignum', title: 'Big Number Enjoyer', desc: 'Dealt the most damage. Math is your love language.', score(ps) { return ps.dmg / 1200; } },
      { id: 'untouch', title: 'Untouchable', desc: 'Zero hits taken. Suspicious. Very suspicious.', score(ps) { return ps.hitsTaken === 0 && ps.kills >= 10 ? 30 : 0; } },
      { id: 'loyal', title: 'Starter Loyalist', desc: 'Rode the Rivet Pistol the whole way. Respect.', score(ps) { return ps.fav === 'Rivet Pistol' ? 9 : 0; } },
      { id: 'magpie', title: 'Shiny Magpie', desc: 'Grabbed everything not nailed down. And some things that were.', score(ps) { return ps.relics * 2.5; } },
      { id: 'robot', title: 'Certified Robot', desc: 'Beep boop. Carried? Allegedly.', score(ps) { return ps.bot ? 99 : 0; } },
      { id: 'tourist', title: 'Sightseer', desc: 'Mostly here for the views.', score(ps) { return ps.kills < 8 ? 14 : 0; } },
      { id: 'speedy', title: 'Speedrunner', desc: 'Won fast. Somebody has a bus to catch.', score(ps, r) { return r && r.won && r.time < 1200 ? 22 : 0; } },
      { id: 'fishfood', title: 'Fish Food', desc: 'Fed the local wildlife. Generously.', score(ps, r) { return r && !r.won && r.floor === 1 ? 5 : 0; } },
    ],
    tips: [
      'Dash through bullets. Not walls. Walls win.',
      'Hold J to fire at your target. L picks a new one.',
      'Scrap is shared. Spending is not. Be nice.',
      'Stand next to a downed partner to revive them.',
      'Arrow keys aim and fire in 8 directions. Aim assist does the rest.',
      'Your hitbox is tiny, just the core of your diver. Squeeze through gaps.',
      'A red line means something is about to come down it. Probably fast.',
      'Pits block feet, not dashes. Dash over them to escape a crowd.',
      'Press C for a Pressure Bomb. It deletes nearby bullets. Panic responsibly.',
      'Crates and barrels break. Barrels break loudly.',
      'Old Rustjaw draws a red lane before it charges. Do not stand in the lane.',
      'The Kelp Matron turns the lights off when she gets mad. Stay near your partner.',
      'The Wake never moves. Its walls do.',
      'Elite enemies glow. Cyan ones have armor, so focus them down.',
      'Gil restocks every floor. Gil also never gives refunds.',
      'Doors stay shut until the room is clear. No take-backsies.',
      'Press F to ping. Press 1 to 4 for quick chat. Teamwork, but lazy.',
      'Swap weapons with R or Tab. Your starter never runs dry.',
      'Each diver has an ability on Q. Cooldown ring around the icon.',
      'Dying early still counts toward unlocks. Failure is progress. Kind of.',
      'Splash damage never hurts divers. Go wild.',
      'Twin drops are tinted in your color. The other one is not yours. Yet.',
    ],
  });
})();
