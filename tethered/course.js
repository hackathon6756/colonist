// Tethered course: one long hand-authored spiral climb around "the Spire".
// Every step is placed relative to the previous one along a spiral path:
//   g  = edge-to-edge gap along the path (meters)
//   dy = change in top height from the previous platform (meters)
//   L  = length along the path, W = width (radial), H = thickness
// Special keys: k:'cyl' round platform (diameter L), t: surface type, lift/move/bob/spin/orbit motions,
// hz: attached hazard, wind: gust region, cp: zone checkpoint, ja: explicit angle advance (deg), dr: radius change.

const DEG = Math.PI / 180;

export const ZONES = [
  { name: 'The Drainworks', sub: 'Mind the slime. And the smell.', sky: [0x3d6b6e, 0x0f2427], fog: 0x1d3a3c, sun: 0xcfe9d8, hemi: [0x9fd6cf, 0x2a3328], grav: 1, accent: '#4fe0b0' },
  { name: 'Scrap Heap Heights', sub: 'One person\'s trash is your only staircase.', sky: [0xe39b5b, 0x5b3a2c], fog: 0x8a5c40, sun: 0xffd3a1, hemi: [0xffd2a8, 0x4a3224], grav: 1, accent: '#ffb347' },
  { name: 'Tick Tock Tower', sub: 'Gears, pendulums, and a very rude minute hand.', sky: [0x5a4e8c, 0x231d3d], fog: 0x3a3160, sun: 0xffe2b0, hemi: [0xc9b8ff, 0x3b2a1e], grav: 1, accent: '#ffd166' },
  { name: 'Skyline Gardens', sub: 'Rooftop farms. Bouncy awnings. Zero railings.', sky: [0x67b7ff, 0xbfe6ff], fog: 0xa9d7f5, sun: 0xfff3d6, hemi: [0xd8f1ff, 0x5d7a3a], grav: 1, accent: '#7ddc6a' },
  { name: 'Thunderhead', sub: 'The clouds are load bearing. Mostly.', sky: [0x2b3550, 0x6d7896], fog: 0x58627e, sun: 0xd9e4ff, hemi: [0xbfd0ff, 0x30364a], grav: 1, accent: '#8fb4ff' },
  { name: 'Low Orbit', sub: 'Gravity is optional up here. Teamwork is not.', sky: [0x05040f, 0x1a1640], fog: 0x0d0b24, sun: 0xffffff, hemi: [0x9aa8ff, 0x1a1030], grav: 0.55, accent: '#c48bff' },
];

// ---- authored zones -------------------------------------------------------
// Shorthand: s(g, dy, L, W, extra)
const s = (g, dy, L = 3, W = 3, x = {}) => Object.assign({ g, dy, L, W }, x);

const Z1 = [ // The Drainworks: crates, pipes (beams), slime (ice), bobbing barrels, first lifts, first sync gap
  s(0, 0.6, 8, 6, { cp: 1, look: 'dock', start: 1 }),
  s(2.0, 1.1, 3, 3, { look: 'crate' }),
  s(2.0, 1.2, 3, 3, { look: 'brick' }),
  s(2.2, 1.3, 3, 3, { look: 'crate' }),
  s(2.0, 0.8, 4.5, 0.8, { look: 'pipe', sign: 'Narrow pipe. Walk, don\'t strut.' }),
  s(1.2, 0.4, 4.5, 0.8, { look: 'pipe' }),
  s(2.0, 1.3, 3, 3, { look: 'brick' }),
  s(2.4, 1.0, 3.5, 3, { t: 'ice', look: 'slime', sign: 'Slime. It is exactly as slippery as it looks.' }),
  s(2.0, 1.4, 3, 3, { look: 'brick' }),
  s(2.0, 0.6, 2.6, 2.6, { k: 'cyl', bob: { amp: 0.35, period: 2.6 }, look: 'barrel' }),
  s(1.8, 0.7, 2.6, 2.6, { k: 'cyl', bob: { amp: 0.35, period: 2.6, phase: 1.6 }, look: 'barrel' }),
  s(2.0, 1.4, 3.5, 3.5, { look: 'crate' }),
  s(1.5, 0, 2.6, 2.6, { lift: { rise: 6, period: 7 }, look: 'lift', sign: 'Freight lift. Fits two if you hug.' }),
  s(1.5, 0.2, 4, 3, { look: 'brick' }),
  s(2.5, 1.2, 3, 3, { t: 'ice', look: 'slime' }),
  s(2.2, 1.3, 3, 3, { look: 'crate' }),
  s(4.0, 0.2, 4, 3.5, { look: 'brick', sign: 'Big gap. Jump TOGETHER or hang together.' }),
  s(2.0, 1.4, 3, 3, { look: 'crate' }),
  s(1.8, 1.5, 2.5, 2.5, { look: 'brick' }),
  s(2.0, 1.0, 5, 0.7, { look: 'pipe' }),
  s(1.5, 1.3, 3, 3, { look: 'crate' }),
  s(2.0, 1.4, 3, 3, { t: 'ice', look: 'slime' }),
  s(2.2, 1.5, 3, 3, { look: 'brick' }),
  s(2.0, 0.5, 2.6, 2.6, { k: 'cyl', bob: { amp: 0.4, period: 2.2 }, look: 'barrel' }),
  s(2.0, 1.3, 3, 3, { look: 'crate' }),
  s(1.5, 0, 2.6, 2.6, { lift: { rise: 7, period: 7.5, phase: 0.3 }, look: 'lift' }),
  s(1.5, 0.3, 3.5, 3, { look: 'brick' }),
  s(0.5, 3.5, 4.6, 3, { H: 4.4, look: 'brick', sign: 'Too tall to jump. Stand on a friend. Or on Clunk.' }),
  s(2.0, 1.4, 3, 3, { look: 'crate' }),
  s(2.6, 1.2, 3, 3, { t: 'ice', look: 'slime' }),
  s(2.0, 1.5, 3, 3, { look: 'brick' }),
  s(2.0, 1.0, 5, 0.6, { look: 'pipe' }),
  s(1.3, 1.2, 3, 3, { look: 'crate' }),
  s(2.0, 1.5, 3, 3, { look: 'brick' }),
  s(2.0, 1.4, 3, 3, { look: 'crate' }),
  s(2.0, 1.5, 3, 3, { look: 'brick' }),
];

const Z2 = [ // Scrap Heap Heights: crane movers, crumbling car roofs, conveyor belts, wrecking balls
  s(2.0, 1.4, 5, 4.5, { cp: 1, look: 'plate' }),
  s(2.0, 1.3, 3, 3, { look: 'rust' }),
  s(2.2, 1.2, 3, 3, { t: 'crumble', look: 'car', sign: 'Rusty roofs. They will not wait for you.' }),
  s(2.0, 1.2, 3, 3, { t: 'crumble', look: 'car' }),
  s(2.2, 1.4, 3.5, 3, { look: 'rust' }),
  s(1.5, 0.3, 2.6, 2.6, { move: { d: 5, period: 7 }, look: 'hook', sign: 'Crane crate. Ride it, then hop.' }),
  s(1.5, 0.6, 3.5, 3, { look: 'plate' }),
  s(2.0, 1.2, 6, 2.2, { t: 'conv', conv: -2.6, look: 'belt', sign: 'Conveyor. It runs the wrong way. Obviously.' }),
  s(1.5, 1.3, 3, 3, { look: 'rust' }),
  s(2.0, 0.4, 5.5, 2.6, { look: 'plate', hz: { type: 'pend', axis: 'r', len: 4.6, r: 0.85, amp: 1.0, period: 3.0 }, sign: 'Wrecking ball. Time it.' }),
  s(2.0, 1.4, 3, 3, { look: 'rust' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 7, period: 7.5 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'plate' }),
  s(2.0, 1.2, 2.6, 2.6, { t: 'crumble', look: 'car' }),
  s(1.8, 0.4, 2.6, 2.6, { t: 'crumble', look: 'car' }),
  s(1.8, 0.4, 2.6, 2.6, { t: 'crumble', look: 'car' }),
  s(2.0, 1.3, 3.5, 3.5, { look: 'rust' }),
  s(4.2, 0.3, 3.5, 3.5, { look: 'plate' }),
  s(1.5, 0.5, 2.6, 2.6, { move: { d: 6, period: 8, phase: 0.5 }, look: 'hook' }),
  s(1.5, 1.0, 3, 3, { look: 'rust' }),
  s(2.0, 1.3, 6, 2.2, { t: 'conv', conv: -3.0, look: 'belt' }),
  s(1.5, 1.4, 3, 3, { look: 'plate' }),
  s(2.0, 0.3, 6.5, 2.6, { look: 'rust', hz: { type: 'pend', axis: 't', len: 4.8, r: 0.85, amp: 0.95, period: 3.2 } }),
  s(2.0, 1.5, 3, 3, { look: 'plate' }),
  s(0.5, 3.5, 4.6, 3, { H: 4.4, look: 'rust', sign: 'Boost wall. Someone has to be the step stool.' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 8, period: 8, phase: 0.6 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'plate' }),
  s(2.0, 1.4, 3, 3, { t: 'crumble', look: 'car' }),
  s(2.0, 1.4, 3, 3, { look: 'rust' }),
  s(2.2, 1.5, 3, 3, { look: 'plate' }),
  s(2.0, 1.2, 6, 2.2, { t: 'conv', conv: 2.5, look: 'belt' }),
  s(1.5, 1.4, 3, 3, { look: 'rust' }),
  s(2.0, 1.4, 3, 3, { look: 'plate' }),
  s(2.0, 1.4, 3, 3, { t: 'crumble', look: 'car' }),
  s(2.0, 1.5, 3, 3, { look: 'rust' }),
];

const Z3 = [ // Tick Tock Tower: spinning gears, pistons, pendulums, the minute hand ride
  s(2.0, 1.5, 5, 4.5, { cp: 1, look: 'stone' }),
  s(2.0, 1.2, 4.2, 4.2, { k: 'cyl', spin: 0.6, look: 'gear', sign: 'Spinning gears. Do not get dizzy. You will.' }),
  s(1.8, 1.2, 3.8, 3.8, { k: 'cyl', spin: -0.8, look: 'gear' }),
  s(2.0, 1.3, 3, 3, { look: 'stone' }),
  s(2.0, 0.4, 2.5, 2.5, { bob: { amp: 1.1, period: 2.4 }, look: 'piston', sign: 'Pistons. Up, down, up, down. Like your grades.' }),
  s(1.6, 0.8, 2.5, 2.5, { bob: { amp: 1.1, period: 2.4, phase: 2.2 }, look: 'piston' }),
  s(2.0, 1.4, 3.5, 3, { look: 'stone' }),
  s(2.0, 0.3, 7, 1.6, { look: 'brass', hz: { type: 'pend', axis: 'r', len: 5, r: 0.7, amp: 1.05, period: 2.8, at: -1.6, disc: 1 }, hz2: { type: 'pend', axis: 'r', len: 5, r: 0.7, amp: 1.05, period: 2.8, at: 1.8, phase: 1.4, disc: 1 }, sign: 'Pendulums. Wait for the gap.' }),
  s(2.0, 1.4, 3, 3, { look: 'stone' }),
  s(2.0, 1.3, 3.5, 3.5, { look: 'stone', sign: 'Ride the minute hand. Hop off at the far ledge.' }),
  s(0, -0.9, 0, 0, { orbit: { r0: 4.8, r1: 8.6, w: 0.42, arms: 2, Wd: 1.6 }, look: 'hand' }),
  s(0, 1.7, 3.5, 3.5, { ja: 100, look: 'stone' }),
  s(2.0, 1.2, 4.2, 4.2, { k: 'cyl', spin: 0.9, look: 'gear' }),
  s(2.0, 1.3, 3, 3, { look: 'stone' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 7, period: 7 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'stone' }),
  s(2.0, 1.4, 4, 4, { k: 'cyl', look: 'gear', hz: { type: 'bar', len: 1.85, w: 1.1 }, sign: 'Sweeper bar. Jump it like a rope.' }),
  s(2.0, 1.4, 3, 3, { look: 'stone' }),
  s(2.0, 0.4, 2.5, 2.5, { bob: { amp: 1.2, period: 2.0 }, look: 'piston' }),
  s(1.6, 0.9, 2.5, 2.5, { bob: { amp: 1.2, period: 2.0, phase: 2.0 }, look: 'piston' }),
  s(1.6, 0.9, 2.5, 2.5, { bob: { amp: 1.2, period: 2.0, phase: 4.0 }, look: 'piston' }),
  s(2.0, 1.4, 3.5, 3, { look: 'stone' }),
  s(4.3, 0.2, 3.5, 3.5, { look: 'stone' }),
  s(2.0, 1.4, 3, 3, { look: 'brass' }),
  s(0.5, 3.5, 4.6, 3, { H: 4.4, look: 'stone', sign: 'Boost wall. Teamwork makes the dream work. Ugh, fine.' }),
  s(2.0, 1.2, 3.8, 3.8, { k: 'cyl', spin: -1.0, look: 'gear' }),
  s(1.8, 1.2, 3.8, 3.8, { k: 'cyl', spin: 1.1, look: 'gear' }),
  s(2.0, 1.3, 3, 3, { look: 'stone' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 8, period: 8 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'stone' }),
  s(2.0, 0.3, 7, 1.4, { look: 'brass', hz: { type: 'pend', axis: 'r', len: 5, r: 0.7, amp: 1.1, period: 2.4, at: 0, disc: 1 } }),
  s(2.0, 1.4, 3, 3, { look: 'stone' }),
  s(2.0, 1.5, 3, 3, { look: 'brass' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 6, period: 7, phase: 0.4 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'stone' }),
];

const Z4 = [ // Skyline Gardens: bouncy awnings, I-beams, swinging logs, water towers
  s(2.0, 1.5, 5, 4.5, { cp: 1, look: 'roof' }),
  s(2.0, 0.2, 2.8, 2.8, { t: 'bounce', look: 'awning', sign: 'Awning trampoline. Boing responsibly.' }),
  s(2.0, 3.0, 3.5, 3.5, { look: 'garden' }),
  s(2.0, 1.0, 5.5, 0.55, { look: 'ibeam', sign: 'I-beam. Thin. Do not look down. Okay look down a little.' }),
  s(1.4, 0.6, 5.5, 0.55, { look: 'ibeam' }),
  s(1.8, 1.2, 3.2, 3.2, { k: 'cyl', look: 'tower' }),
  s(2.0, 1.3, 3, 3, { look: 'garden' }),
  s(2.0, 0.3, 6, 2.6, { look: 'roof', hz: { type: 'pend', axis: 'r', len: 4.6, r: 0.5, amp: 1.0, period: 2.9, log: 1 }, sign: 'Swinging log. Nature is healing. Violently.' }),
  s(2.0, 0.2, 2.8, 2.8, { t: 'bounce', look: 'awning' }),
  s(1.8, 3.1, 3.5, 3.5, { look: 'garden' }),
  s(4.2, 0.2, 3.5, 3.5, { look: 'roof' }),
  s(2.0, 1.4, 3, 3, { look: 'garden' }),
  s(2.0, 1.0, 6, 0.55, { look: 'ibeam' }),
  s(1.5, 1.2, 3, 3, { t: 'crumble', look: 'planter', sign: 'Flimsy planters. Keep moving.' }),
  s(1.8, 0.5, 3, 3, { t: 'crumble', look: 'planter' }),
  s(2.0, 1.3, 3.2, 3.2, { k: 'cyl', look: 'tower' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 7, period: 7 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'roof' }),
  s(2.0, 0.2, 2.8, 2.8, { t: 'bounce', look: 'awning' }),
  s(2.0, 3.0, 3, 3, { look: 'garden' }),
  s(2.0, 0.3, 6.5, 2.4, { look: 'roof', hz: { type: 'pend', axis: 't', len: 4.6, r: 0.5, amp: 0.9, period: 3.1, log: 1 } }),
  s(2.0, 1.4, 3, 3, { look: 'garden' }),
  s(2.0, 1.0, 5.5, 0.55, { look: 'ibeam' }),
  s(1.5, 1.0, 5.5, 0.55, { look: 'ibeam' }),
  s(1.5, 1.3, 3, 3, { look: 'garden' }),
  s(0.5, 3.5, 4.6, 3, { H: 4.4, look: 'roof', sign: 'Boost wall. Hoist the smallest one. Kidding. Mostly.' }),
  s(2.0, 0.2, 2.8, 2.8, { t: 'bounce', look: 'awning' }),
  s(1.8, 3.0, 3.5, 3.5, { look: 'garden' }),
  s(2.0, 1.4, 3, 3, { t: 'crumble', look: 'planter' }),
  s(2.0, 1.3, 3.2, 3.2, { k: 'cyl', look: 'tower' }),
  s(2.2, 1.4, 3, 3, { look: 'garden' }),
  s(2.0, 1.5, 3, 3, { look: 'roof' }),
  s(2.0, 0.2, 2.8, 2.8, { t: 'bounce', look: 'awning' }),
  s(1.8, 3.0, 3.5, 3.5, { look: 'garden' }),
];

const Z5 = [ // Thunderhead: vanishing clouds, hail ice, wind gusts
  s(2.0, 1.5, 5, 4.5, { cp: 1, look: 'cloudrock' }),
  s(2.0, 1.2, 3.4, 3.4, { t: 'vanish', vanish: { period: 5, on: 0.62, phase: 0 }, look: 'cloud', sign: 'Pop clouds. Here, then very much not here.' }),
  s(1.8, 1.1, 3.4, 3.4, { t: 'vanish', vanish: { period: 5, on: 0.62, phase: -1.2 }, look: 'cloud' }),
  s(2.0, 1.3, 3.5, 3.5, { look: 'cloudrock' }),
  s(2.2, 1.0, 3.5, 3, { t: 'ice', look: 'hail', sign: 'Hail crust. Skate at your own risk.' }),
  s(2.2, 1.2, 3, 3, { t: 'ice', look: 'hail' }),
  s(2.0, 1.3, 3.5, 3.5, { look: 'cloudrock' }),
  s(2.0, 0.4, 6.5, 2.4, { look: 'cloudrock', wind: { dir: 'out', f: 9, period: 4, duty: 0.5 }, sign: 'Gusts push you off the edge. Lean in. Hold hands. Metaphorically.' }),
  s(2.0, 1.3, 3, 3, { look: 'cloudrock' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 7, period: 7 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'cloudrock' }),
  s(2.0, 1.2, 3.2, 3.2, { t: 'vanish', vanish: { period: 4.5, on: 0.6, phase: 0.5 }, look: 'cloud' }),
  s(1.8, 1.1, 3.2, 3.2, { t: 'vanish', vanish: { period: 4.5, on: 0.6, phase: -0.6 }, look: 'cloud' }),
  s(1.8, 1.1, 3.2, 3.2, { t: 'vanish', vanish: { period: 4.5, on: 0.6, phase: -1.7 }, look: 'cloud' }),
  s(2.0, 1.3, 3.5, 3.5, { look: 'cloudrock' }),
  s(4.2, 0.2, 3.5, 3.5, { look: 'cloudrock', wind: { dir: 'back', f: 6, period: 5, duty: 0.4 } }),
  s(2.0, 1.4, 3, 3, { t: 'ice', look: 'hail' }),
  s(2.0, 1.0, 5.5, 0.7, { t: 'ice', look: 'hail' }),
  s(1.5, 1.3, 3.5, 3.5, { look: 'cloudrock' }),
  s(0.5, 3.5, 4.6, 3, { H: 4.4, look: 'cloudrock', sign: 'Boost wall, but make it stormy.' }),
  s(2.0, 0.4, 6.5, 2.4, { look: 'cloudrock', wind: { dir: 'out', f: 10, period: 3.6, duty: 0.5 } }),
  s(2.0, 1.3, 3, 3, { look: 'cloudrock' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 8, period: 8 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'cloudrock' }),
  s(2.0, 1.2, 3.2, 3.2, { t: 'vanish', vanish: { period: 4, on: 0.6, phase: 0 }, look: 'cloud' }),
  s(1.8, 1.2, 3.2, 3.2, { t: 'vanish', vanish: { period: 4, on: 0.6, phase: -1.3 }, look: 'cloud' }),
  s(2.0, 1.3, 3.5, 3, { t: 'ice', look: 'hail' }),
  s(2.0, 1.4, 3.5, 3.5, { look: 'cloudrock' }),
  s(2.2, 1.5, 3, 3, { look: 'cloudrock' }),
  s(2.0, 1.4, 3, 3, { look: 'cloudrock' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 7, period: 7.5, phase: 0.5 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'cloudrock' }),
];

const Z6 = [ // Low Orbit: low gravity, spinning solar panels, drifting pods, orbiting debris, the beacon
  s(2.0, 1.5, 5, 4.5, { cp: 1, look: 'deck' }),
  s(2.5, 2.4, 3, 3, { look: 'deck', sign: 'Low gravity. Floaty jumps, big gaps, bigger egos.' }),
  s(3.0, 2.4, 3, 3, { look: 'panel' }),
  s(2.0, 1.6, 7, 1.2, { spin: 0.5, look: 'solar', sign: 'Spinning solar array. Stay near the middle.' }),
  s(2.5, 2.0, 3, 3, { look: 'deck' }),
  s(2.0, 0.5, 2.6, 2.6, { move: { d: 6, period: 8 }, look: 'pod' }),
  s(2.0, 1.4, 3, 3, { look: 'deck' }),
  s(2.0, 0.3, 4.2, 4.2, { k: 'cyl', look: 'deck', hz: { type: 'orb', rad: 2.4, r: 0.6, w: 1.6 }, sign: 'Space junk in orbit. Duck. Well, jump.' }),
  s(3.0, 2.5, 3, 3, { look: 'panel' }),
  s(5.5, 0.5, 3.5, 3.5, { look: 'deck', sign: 'Huge gap. All together now: three, two, one.' }),
  s(2.0, 2.2, 3, 3, { look: 'panel' }),
  s(2.0, 1.6, 7, 1.2, { spin: -0.6, look: 'solar' }),
  s(2.5, 2.2, 3, 3, { t: 'crumble', look: 'panel' }),
  s(2.5, 2.2, 3, 3, { t: 'crumble', look: 'panel' }),
  s(2.5, 2.0, 3.5, 3.5, { look: 'deck' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 9, period: 8 }, look: 'lift' }),
  s(1.5, 0.3, 3, 3, { look: 'deck' }),
  s(2.0, 0.5, 2.6, 2.6, { move: { d: 7, period: 8, phase: 0.3 }, look: 'pod' }),
  s(2.0, 2.0, 3, 3, { look: 'panel' }),
  s(2.0, 0.3, 4.2, 4.2, { k: 'cyl', look: 'deck', hz: { type: 'orb', rad: 2.4, r: 0.6, w: -1.9 } }),
  s(3.0, 2.4, 3, 3, { look: 'panel' }),
  s(1.5, 0, 2.8, 2.8, { lift: { rise: 9, period: 8, phase: 0.2 }, look: 'lift', sign: 'Last lift. Squeeze in. Nobody breathe.' }),
  s(1.5, 0.3, 3.5, 3.5, { look: 'deck' }),
  s(2.0, 1.6, 7, 1.2, { spin: 0.7, look: 'solar' }),
  s(2.5, 2.2, 3, 3, { look: 'panel' }),
  s(5.0, 0.6, 3.5, 3.5, { look: 'deck' }),
  s(2.5, 2.4, 3, 3, { look: 'panel' }),
  s(2.5, 2.4, 3, 3, { look: 'deck' }),
  s(2.5, 2.4, 3, 3, { look: 'panel' }),
  s(3.0, 2.4, 3, 3, { look: 'deck' }),
  s(2.5, 2.0, 9, 7, { look: 'summit', summit: 1 }),
];

export const ZONE_STEPS = [Z1, Z2, Z3, Z4, Z5, Z6];

// ---- builder ---------------------------------------------------------------
export function buildCourse() {
  const plats = [], hazards = [], winds = [], signs = [], cps = [], zoneY = [], route = [];
  let th = -Math.PI / 2, R = 11, top = 0, prevHalf = 0;
  let id = 0;
  const add = (p) => { p.id = id++; plats.push(p); return p; };
  ZONE_STEPS.forEach((steps, zi) => {
    steps.forEach((st, si) => {
      R += st.dr || 0;
      const H = st.H || (st.L > 0 ? 0.7 : 0.4);
      if (st.orbit) {
        // minute hand ride: arms orbit the spire at this height; not part of the spiral spacing
        const o = st.orbit, yTop = top + st.dy;
        for (let a = 0; a < o.arms; a++) {
          const len = o.r1 - o.r0, rc = (o.r0 + o.r1) / 2;
          const p = add({ kind: 'box', hx: len / 2, hy: 0.25, hz: (o.Wd || 1.5) / 2, bx: rc, by: yTop - 0.25, bz: 0, byaw: 0, zone: zi, look: st.look, t: null,
            motion: { type: 'orbit', rc, w: o.w, a0: th + a * Math.PI }, main: a === 0 });
          if (a === 0) { p.route = true; route.push(p.id); p.orbitRide = true; }
        }
        top = yTop; // next step measures dy from the hand top
        return;
      }
      const L = st.L, W = st.W;
      const half = st.k === 'cyl' ? L / 2 : L / 2;
      if (st.ja != null) th += st.ja * DEG;
      else if (si === 0 && zi === 0) th += 0;
      else th += (prevHalf + st.g + half) / R;
      const yTop = top + st.dy;
      const p = {
        kind: st.k === 'cyl' ? 'cyl' : 'box', hx: L / 2, hy: H / 2, hz: W / 2, r: L / 2,
        bx: R * Math.cos(th), by: yTop - H / 2, bz: R * Math.sin(th), byaw: -th - Math.PI / 2,
        zone: zi, look: st.look || 'plain', t: st.t || null, th, R, route: true, cp: !!st.cp, summit: !!st.summit, start: !!st.start,
      };
      if (st.conv) p.conv = st.conv;
      if (st.vanish) p.vanish = st.vanish;
      if (st.lift) {
        p.motion = { type: 'lift', ax: [0, 1, 0], d: st.lift.rise, period: st.lift.period, phase: st.lift.phase || 0 };
      } else if (st.move) {
        // move along the chord so both ends sit on the spiral
        const th2 = th + st.move.d / R, ex = R * Math.cos(th2) - p.bx, ez = R * Math.sin(th2) - p.bz, el = Math.hypot(ex, ez);
        p.motion = { type: 'lift', ax: [ex / el, 0, ez / el], d: el, period: st.move.period, phase: st.move.phase || 0 };
      } else if (st.bob) {
        p.motion = { type: 'bob', ax: [0, 1, 0], amp: st.bob.amp, period: st.bob.period, phase: st.bob.phase || 0 };
      } else if (st.spin) {
        p.motion = { type: 'spin', w: st.spin };
      }
      add(p); route.push(p.id);
      if (st.cp) { cps.push({ id: p.id, x: p.bx, y: yTop, z: p.bz, zone: zi, th }); zoneY.push(yTop - 0.5); }
      if (st.sign) signs.push({ text: st.sign, pid: p.id });
      for (const hk of ['hz', 'hz2']) if (st[hk]) {
        const h = Object.assign({}, st[hk]);
        h.pid = p.id; h.cx = p.bx; h.cz = p.bz; h.top = yTop; h.th = th; h.zone = zi;
        // offset along the platform
        const at = h.at || 0; h.cx += -Math.sin(th) * at; h.cz += Math.cos(th) * at;
        hazards.push(h);
      }
      if (st.wind) {
        const w = st.wind;
        const dir = w.dir === 'out' ? [Math.cos(th), 0, Math.sin(th)] : [Math.sin(th), 0, -Math.cos(th)];
        winds.push({ x: p.bx, z: p.bz, y0: yTop - 1, y1: yTop + 6, rad: Math.max(L, W) / 2 + 2.5, dir, f: w.f, period: w.period, duty: w.duty, phase: si * 0.7 });
      }
      top = yTop;
      if (st.lift) top = yTop + st.lift.rise;
      if (st.move) th += st.move.d / R;
      prevHalf = half;
    });
  });
  const summit = plats.find(p => p.summit);
  const nets = addSafetyNets(plats, hazards, zoneY, summit.by + summit.hy, add);
  return { plats, hazards, winds, signs, cps, zoneY, route, nets, summitId: summit.id, summitY: summit.by + summit.hy, zones: ZONES };
}

// ---- safety nets -------------------------------------------------------------
// Wide catch nets ring the spire every so often, wherever they do not get in the way of the climb.
// A fall off the side of the path usually lands on one, costing a chunk of height instead of the whole run.
// Gaps in each ring (where the path passes through it) mean some falls still go all the way. That is the drama.
export const NET = { every: 26, first: 22, rIn: 4.6, rOut: 15.5, step: 15 };
function addSafetyNets(plats, hazards, zoneY, topY, add) {
  const blockers = plats.map(p => {
    const r = Math.hypot(p.bx, p.bz), ang = Math.atan2(p.bz, p.bx);
    let y0 = p.by - p.hy, y1 = p.by + p.hy, reach = (p.kind === 'cyl' ? p.r : Math.hypot(p.hx, p.hz)) + 0.6;
    const m = p.motion;
    if (m && m.type === 'orbit') return { all: true, y0, y1 };
    if (m && m.type === 'lift') { if (m.ax[1] > 0.5) y1 += m.d; else reach += m.d; }
    if (m && m.type === 'bob') { y0 -= m.amp; y1 += m.amp; }
    const haz = hazards.some(h => h.pid === p.id);
    return { ang, span: Math.atan2(reach, Math.max(1, r - reach * 0.5)), y0, y1, haz };
  });
  const nets = [];
  const stepR = NET.step * DEG;
  for (let H = NET.first; H < topY - 12; H += NET.every) {
    const lowG = H >= zoneY[5] - 0.5;
    const jumpRoom = lowG ? 6.6 : 4.6;
    for (let k = 0; k < 360 / NET.step; k++) {
      const phi = k * stepR;
      let ok = true;
      for (const b of blockers) {
        if (b.all) { if (Math.abs(H - b.y1) < 7) { ok = false; break; } continue; }
        let d = Math.abs(phi - b.ang) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d;
        if (d > b.span + stepR / 2 + 0.06) continue;
        if (b.y1 <= H + 0.01) { if (b.y1 > H - (b.haz ? 7.5 : jumpRoom)) { ok = false; break; } }
        else if (b.y0 < H + 2.4) { ok = false; break; }
      }
      if (!ok) continue;
      const rc = (NET.rIn + NET.rOut) / 2;
      const p = add({
        kind: 'box', hx: NET.rOut * Math.tan(stepR / 2) + 0.05, hy: 0.12, hz: (NET.rOut - NET.rIn) / 2,
        bx: rc * Math.cos(phi), by: H - 0.12, bz: rc * Math.sin(phi), byaw: -phi - Math.PI / 2,
        zone: Math.max(0, zoneY.filter(z => z <= H).length - 1), look: 'net', t: null, th: phi, R: rc, net: true,
      });
      nets.push(p.id);
    }
  }
  return nets;
}
