# NEEDS_A: engine changes requested by content agent A

Everything below already works without the change (content has a workaround).
Each item says what to change, where, and what the content will do once it lands.
All content hooks that use new api functions feature-detect them (`if (api.spawnMarker)`), so the engine can add them in any order.

## Integrator status

- Done in engine: 1 (shield open during telegraph and charge; warden stays a shielded charger), 2 (charger recover timer `e.st`, `brain.recover`), 3 (`p.scrapFrac`), 4 (unique skip), 5 (vertical flip, except rocket/coin/duck/fish), 6 (`api.spawnMarker` / `api.endMarker`, replicated with `zone` / `zoneEnd`; `z_` zones drawn; ducky orbit sprite), 8 (beam and charged weapons swap to the starter when empty), 9 (`w.beamT = 0` on release), 10 (splash pops on the shield), 11 (oldest mine removed past `mine.max || 6`), 12 (`attack.spawn` accepts a string or `{id, n}`), 13 (`HEALER_KEEP` constant), 14 (diver cards show the passive), 15 (all five SFX added and wired).
- Not done: 7 (`spawnPlayerBullet`, `bulletsNear`). The valve and ducky workarounds play fine, so they stay.

## 1. Warden: shield needs a vulnerable window (design deviation)

DESIGN lists the warden as an orbiter with a frontal shield. In engine.js the shield blocks player bullets unless `e.state === 2`, and the orbiter brain always faces its target, so a solo player could never hit it.
Workaround in `js/content/enemies.js`: warden is a **shielded charger** (`brain: 'charger'`, chargeSpeed 300, chargeDist 130, telegraph 0.7, `on: 'chargeEnd'` fires `warden5`). It is hittable from the front while charging (state 2) and from behind any time. Solo kill with the starter pistol takes about 9 s.
Optional engine change if the orbiter version is wanted back: in the shield check, also let bullets through while `e.state === 1` (telegraph), or for non-charger brains while the enemy is firing (`e.aimT > 0`). Then set warden back to `brain: 'orbiter'` with `attack: { pattern: 'warden5', every: 2.2, tele: 0.6 }`.

## 2. Charger has no recovery time

In the charger brain, state 3 (recover) reuses `e.t`, which the timed-attack code and state 0 also write, so chargers lunge back to back with almost no pause.
Fix: use a separate timer, e.g. when the charge ends `e.state = 3; e.st = d.brain.recover || 0.6;` and in state 3 `e.st -= dt; if (e.st <= 0) e.state = 0;`. Lamprey, angler and warden all use the charger brain and would read better with the pause.
Also: timed `attack.every` on a charger conflicts with its state 1, so all my chargers only use `on: 'chargeEnd'`.

## 3. scrapMul rounding

`Math.round(1 * 1.3) === 1`, so scrap multipliers do nothing for 1-value drops. Lure is implemented with hooks instead (30% chance of +1 scrap on kill, +3 on room clear), so nothing is blocked. Suggest accumulating the fraction per player (`p.scrapFrac`) if any other relic uses scrapMul.

## 4. rollItem ignores `unique`

`secondwind` has `unique: true` but can roll again. Suggest skipping items with `unique` that any player already holds in `rollItem`.

## 5. Render: custom bullet shapes drawn backward when moving left

After rotating to the velocity angle, render.js flips custom bullet sprites horizontally when `vx < 0`, which mirrors them twice. Use `ctx.scale(1, -1)` (vertical flip after rotation) instead. My custom bullets (`b_mine`, `b_ink`) are symmetric so nothing looks wrong today.

## 6. Ability / relic markers (nice to have)

Pike's anchor is shown with a shimmer fx every 0.5 s. A proper marker would be nicer:
- `api.spawnMarker(kind, x, y, life, owner)` adds a zone `{kind, x, y, life, owner}` and replicates it with the existing `'zone'` event.
- `api.endMarker(kind, owner)` removes it (also replicated).
- render.js draws zones whose kind is not `'wall'` with sprite `'z_' + kind` (frame by time). `z_anchor` (2 frames) is already defined in characters.js. `zoneBlocks` should keep checking only `'wall'`.
characters.js already calls both when they exist and skips the shimmer.
Also nice: draw a small `i_ducky` orbiting players that hold the `ducky` relic.

## 7. Player bullets from relics

- `api.spawnPlayerBullet(p, x, y, angle, def)` would let Pressure Valve fire its 12-bullet ring as designed. Workaround: valve deals 15 damage to enemies within 96 px plus ring/pop fx.
- `api.bulletsNear(x, y, r)` (or `api.clearBullets(x, y, r, max)`) would let Ducky eat exactly one bullet. Workaround: `api.clearBullets(p.x, p.y, 26)` every 1.5 s in combat.

## 8. Empty beam/charged weapons do not auto-swap

When a limited-ammo charged or beam weapon (railspike, lighthouse, eelbeam) hits 0 ammo it stays selected and silent. Suggest the same auto-swap to the starter that normal guns get.

## 9. Reset beamT when a charged beam fires

Leftover `w.beamT` from the previous shot carries into the next one, so tick-based damage drifts. Railspike works around it with `tick: 0.005, dur: 0.09` (exactly 6 ticks of 15 = 90 per target). Fix: set `w.beamT = 0` when a charged beam is released.

## 10. Shield deletes splash bullets without exploding

The shield check removes lob/splash bullets silently. Suggest `pbEnd(b, true)` when `b.splash` so depth charges and torpedoes still pop on the warden's shield.

## 11. Stickymine cap

DESIGN says "max 6 out" for the sticky mine launcher. `w.mines` is never read. Suggest counting live player mines per owner and removing the oldest past `def.mine.max || 6`.

## 12. DESIGN text mismatch

DESIGN "Format changes" says `attack.spawn` is `{id, n}`; the engine expects a string id. Minelayer uses `spawn: 'seamine'`. Please update DESIGN or accept both.

## 13. healer brain allocates every tick

The healer brain builds a new `{range: 90}` object per tick. Hoist it to a constant (small GC win, jellies are common on floor 2).

## 14. Character `passive` text

Each character now has a `passive` string (for example Pike: "+10% move speed"). The diver select UI can show it under the ability text if wanted.

## 15. Optional SFX

If the audio owner adds them, I will switch to: `harpoon`, `rail`, `coin`, `zap`, `anchor`. Until then the content uses existing names (unknown names are silent anyway).
