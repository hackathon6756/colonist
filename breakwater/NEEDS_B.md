# NEEDS_B: engine requests from content agent B

**Integrator status:** 1, 2, 3, 6, 7 and 8 are done. The Wake now uses `speed: 0` and the Matron's lights-out phase brings two jelly medics. The Matron keeps lights-out on P2, which plays better than a dark frenzy. 4 and 5 (shrink, lane decals) are not done; the bullet workarounds stay. Duel: Title > Duel (Online), or the Mode button in an online lobby. First to 3 rounds, same random weapon at both crates each round, a heart from round 2.

Each item below already has a workaround in the content, so nothing is broken today. If the integrator makes a change, the follow-up line says what to change in B's files afterward.

1. **Boss darkness stays on after the boss dies.**
   - **Problem:** `bossBrain` sets `G.room.dark` every tick from `phase.dark`. Nothing clears it when the boss dies, so if the boss dies in a `dark` phase, the loot room stays dark. Confirmed in a test.
   - **Fix:** in `clearRoom(room)` (engine.js), add `room.dark = 0;`. Also add `G.room.dark = 0;` in `bossDeath(e)`.
   - **Workaround now:** the Kelp Matron's lights-out phase is P2 (60% to 25%). P3 is lit, so she always dies with the lights on.
   - **After the fix:** `dark: true` can move to her final phase to match DESIGN 4.1.

2. **`speed: 0` is treated as 40 in `bossMove`.**
   - **Problem:** `(e.def.speed || 40)` turns 0 into 40. A stationary boss therefore can't declare `speed: 0`. That is also the only way render animates a boss that is standing still (`def.speed === 0`).
   - **Fix:** `const sp = (e.def.speed != null ? e.def.speed : 40) * mul;`
   - **Workaround now:** The Wake uses `speed: 6`. It drifts about 3 px/s while resting, which keeps its 2-frame idle animation running.
   - **After the fix:** The Wake can use `speed: 0`.

3. **The healer brain heals bosses by 10% of max HP.**
   - **Problem:** Jelly Medics heal any ally within 80 px by `maxHp * 0.1` every 3 s. Next to a boss that is +320 HP per pulse per jelly. In a test the Matron went from 60% back up to 70%.
   - **Fix:** in `BRAINS.healer`, skip `f.def.isBoss` or heal bosses by at most 1% per pulse.
   - **Workaround now:** the Matron's phase-2 spawn is `lamprey` x2, not `jelly` x2.
   - **After the fix:** `spawnOnEnter: { id: 'jelly', n: 2 }` gives the design's "kill the medics first" beat.

4. **(Optional) Arena shrink for The Wake P2.**
   - **Design:** "walls push in 3 tiles, telegraphed by flashing edge tiles 1.5 s".
   - **Current:** content can't change tiles, so `wk_walls` fakes it. Columns of bullets peel off both side walls and crawl inward with `accel -40` and `life 4.2`, squeezing the arena by about 4 tiles for about 5 s. It is deterministic and replicates through emitters.
   - **Real version, if wanted:** a phase field `shrink: n`. The host would mark the outer n columns, flash them for 1.5 s, then set them to WALL with `tile` events. Players inside would be pushed inward.

5. **(Optional) Ground lane telegraph.**
   - **Design:** Tentacle Sweep "two lanes marked pink 0.9 s".
   - **Current:** there is no content API for a floor decal, so `km_sweep` relies on the 0.9 s boss telegraph plus the bullet walls entering slowly from the side walls.
   - **Real version, if wanted:** an attack field `lanes` that render draws during `st === 1`.

6. **Duel mode is not in the engine.**
   - The arenas are ready: `duel_docks` and `duel_vault` (size `DUEL`, `types: ['duel']`, `floors: [1]`).
   - `B` marks (4 per arena, mirrored corners) are intended as player and crate spawn spots.
   - `pickTemplate` never returns them for normal floors.

7. **For agent A or the integrator: lock flags.**
   - These meta unlocks only fire if their target is `locked: true` in the registry, so they never announce something the player already has:
     - items `ducky` (finish 5 runs)
     - `instinct` (beat The Wake)
     - `glass` (win in under 22 minutes)
     - `staticsocks` (1500 total kills)
   - No items are locked right now, so these 4 are inactive.
   - The weapons and characters from DESIGN 7.3 are locked and their 7 unlocks work (tested).

8. **Cosmetic: reused enemy slots keep the previous boss's `curAtk` until the first attack.**
   - Only visible in debug reads, not to players.
   - **Fix:** `e.curAtk = null;` in `spawnEnemy`.
