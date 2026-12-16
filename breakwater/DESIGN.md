# BREAKWATER: Design Doc

2-player online co-op top-down twin-stick shooter roguelite. Plain HTML/CSS/JS, canvas 2D, no build, no CDN, no downloaded assets. Page: `/breakwater/`. This doc is the contract between builders: numbers, ids, formats and file ownership below are final unless the lead changes them.

> Flavor (title screen, one line under the logo): "You and a friend are salvage divers breaking into a flooded, half-alive sea fortress to shut down whatever is waking up at the bottom."

Rule for every user-facing string: no em dashes and no en dashes (rephrase with a period, comma or colon). PG-13, witty, short.

## Format changes (engine build, read this first)

The engine follows this doc. These are the deltas content agents must know. The slice content in `js/content/*.js` shows each one in use.

**Files**
- Extra core file `js/render.js` (world + HUD drawing). Script order: registry, art, audio, content/weapons, items, enemies, characters, floors, bosses, shop, meta, engine, render, net, ui.
- Room templates for the slice are in `content/floors.js` (`f1_*`).

**Patterns** (`BW.defPattern`)
- Custom pattern signature is `fn(api, em, rng, emit, volley)`. `em` is the emitter `{x, y, ang, src}` (not the enemy). Call `emit(x, y, ang, speed, bulletShape, opts)` to fire. Use only `rng()`, never `Math.random`.
- New optional fields: `home` (deg/s turn toward nearest player), `wobble` (px), `wobbleFreq` (Hz), `speedStep` (for `line`: speed added per bullet), `dmg` (default 1).
- Kinds: `aimed`, `burst`, `wave`, `homing`, `ring` (with `gapAt`/`gapSize`), `spiral`, `line`, `scatter`, `custom`.

**Characters**
- `ability.dur` (seconds active) and `ability.activeMods` (stat mods while active, e.g. `{ rateMul: 2, noAmmo: true, moveMul: 1.15 }`).

**Weapons**
- New optional fields: `falloff: { after: px, mul }`, `knock` (px knockback, default 3), `moveMul` (move speed while held), `lobDist` (px for `lob`), `mine: { arm, trigger }`, `ghost` (passes walls), `bullet.grow` (radius/s), `beam: { len, w, dur, pierce, clears, ghost }` (`dur` only for charged beams).

**Enemies**
- `brainOpts.explodeAt` (px; inflate then pop, death pattern via `onDeath`) and `brainOpts.telegraph` (s).
- `teleLine` + `teleLen` (draw an aim line while telegraphing), `shield` (frontal, blocks shots unless stunned), `deathColor`, `knockResist` (0..1).
- `attack.on` (`'chargeEnd'` or `'arrive'`: fire on an event instead of a timer), `attack.spawn` (`{ id, n }` summon), `attack.lockAt` (s of telegraph left when aim freezes).
- Telegraphs are clamped to at least 0.6 s on floor 1 and 0.45 s after.

**Bosses**
- `speed`; attack fields `laser` (`{ len, sweep, dur }`, sweep in degrees), `speed`, `onImpact` (pattern id fired on charge impact), `summon`; phase fields `spawnOnEnter` (`{ id, n }`) and `dark` (lights out).
- Boss `r` must be at most 28 (spatial hash neighborhood).

**Sprites and tiles**
- Consumable pickup sprite is `pk_<id>`. Bullet shapes map to `b_<shape>` (built in: `orb`, `big`, `needle`, `fish`, `duck`, `coin`, `rocket`, `bubble`).
- Room template marks: `C` = treasure chest spot, `S` = shop counter (Gil).

**Net protocol**
- Snapshot header is 6 bytes (`ver, nP, nE, flags, roomIdx, floorN`; flags 1 locked, 2 boss, 4 cleared, 8 dark). Player record 16 bytes, enemy record 12 bytes (see the final engine report for field order).
- Extra reliable host events: `inv`, `tile`, `zone`, `toast`, `fx`. Extra message `full_room`.
- Guest social actions (chat, ping) and guest hurts travel as guest reliable events inside input messages (`r`).

---

## 1. Core loop and numbers

### 1.1 World units and timing
- Fixed simulation tick: **60 Hz** (`DT = 1/60`), accumulator, max 5 ticks per frame, render interpolates.
- Tile = **16 world px**. Sprites are 16x16 art grids drawn at 1 art px = 1 world px. Bosses 48x48 or 64x64.
- Logical view: **480 x 270** world px, scaled to fit the window (integer scale when within 15% of the fit, else fractional), `imageSmoothingEnabled = false`. Letterbox color is the floor's darkest color.
- Room sizes (tiles, including the 1-tile wall border): **S 21x13**, **M 29x17**, **L 37x23**, **Boss 33x21**. Camera follows the midpoint of living players (co-op) clamped to room bounds, 8% lerp per tick, look-ahead 24 px toward aim.

### 1.2 Player
| Stat | Value |
|---|---|
| HP | **6** (3 hearts; 1 HP = half heart). Max 12. |
| Armor | Starts **1** (Rook 2). Each armor point absorbs one whole hit, shown as a blue shell icon. Max 4. |
| Damage taken | Almost every hit = 1 HP. Bosses' heavy attacks and floor 3 elites = 2. Armor absorbs a full hit regardless. |
| Hurt i-frames | **1.0 s** blink after any hit. |
| Move speed | **120 px/s** (accel to full in 0.06 s, decel 0.08 s; snappy). |
| Dash | **72 px over 0.16 s**, i-frames **0.24 s**, cooldown **0.9 s**. Dash goes in move direction, or aim direction if not moving. Passes over pits, not walls. |
| Hitbox | circle r = **4 px** (generous dodging; sprite is 16 px). Pickup radius 14 px, auto-magnet scrap at 40 px. |
| Weapons carried | 2 slots + starter (starter cannot be dropped). Picking a third swaps out the held one (dropped on floor). |
| Revive | Downed partner revived by standing within **40 px** for **2.5 s** (progress ring). Revived at 2 HP. |

Downed state: HP 0 while partner (or AI buddy) is alive = downed. Downed player crawls at 30 px/s, cannot shoot, is untargeted by enemies. If not revived when the room is cleared, auto-revive at 2 HP at room clear. Game over only when all players are downed at the same moment. Solo without buddy: 0 HP = run over (unless Second Wind relic).

### 1.3 Room flow
1. Party enters through a door. Both players always share a room: walking into an open door moves the whole party (partner is pulled along with a 0.4 s "Pulled along!" toast). This removes interest management.
2. Combat room: doors slam **0.5 s** after entry (clang + shake). Spawn telegraph: pulsing circle **0.8 s** before each enemy appears; nothing ever spawns within 64 px of a player.
3. Waves: 2 to 3 per room (see floors). Next wave starts when **2 or fewer** enemies remain or **10 s** passed since the wave started.
4. Clear: last kill triggers slow-mo 0.25 s at 40%, chime, doors open. Reward roll: scrap burst always (8 to 14 scrap at floor 1, +4 per floor), then one of: nothing 55%, heart 15%, ammo crate 20%, pressure bomb 10%.
5. Party picks up, heads to the next door. Cleared rooms stay cleared.

### 1.4 Floor structure (3 floors, 7 to 8 rooms each)
| Room type | Count per floor | Size | Notes |
|---|---|---|---|
| Start | 1 | S | Safe. Floor 1 start has the weapon rack tutorial signs. |
| Combat | 4 (floor 1), 4 (floor 2), 5 (floor 3) | S/M/L | Waves. |
| Elite | 1 | M/L | One or two elite enemies + regulars. Guaranteed rare+ drop per player. Red door frame. |
| Treasure | 1 | S | One chest per player. Gold door frame. No enemies. |
| Shop | 1 | S | Gil the shopkeeper. Teal door frame. |
| Boss | 1 | Boss | Skull door. Boss drop: 1 rare/legendary item per player + heart container (+2 max HP) each + hatch down. |

Generation: seeded mulberry32 RNG from `seed ^ (floor * 7919)`. 7x7 cell grid, start at center, random walk adds rooms adjacent to existing ones (prefer cells with 1 neighbor to make branches). Boss = farthest dead end (BFS), Treasure and Shop = two other dead ends, Elite = a combat room at BFS distance >= 3. Doors are at the middle of each edge that has a neighbor, 3 tiles wide. Map is identical on host and guest from the seed.

### 1.5 Run length and difficulty
- Target: combat room 45 to 75 s, floor 7 to 8 min, boss 1.5 to 2.5 min, full run **20 to 25 min**. Dying on floor 1 after 6 min still pays out unlock progress and a fun results screen.
- Per floor multipliers: enemy HP **x1.0 / x1.35 / x1.8**, enemy bullet speed **x1.0 / x1.1 / x1.2**, wave budget below.
- Within a floor, wave budget grows per combat room index r (0-based): `budget = floor.baseBudget + 2*r`.
- 2-player scaling (also applies with AI buddy at 0.8 strength): enemy HP **x1.6**, boss HP **x1.75**, wave budget **x1.3** (round), item drops **one per player**.
- Enemy cap: **36** live enemies (wave spawns wait for room).

### 1.6 Economy
Scrap is "shared income": any scrap picked up by anyone is added to **both** wallets in full. Hearts and ammo go to whoever touches them (hearts are not consumed if the toucher is at max HP). Weapon/relic drops are **twin drops**, tinted with each player's color; owner-only for 15 s, then anyone. Floor income target: ~110 scrap per floor per player.

---

## 2. Characters

All divers: 6 HP, 1 armor, Rivet Pistol starter, plus one ability on **Q** and one small passive.

| id | Name | Unlock | Ability (Q) | Passive | One-liner |
|---|---|---|---|---|---|
| `rook` | Rook Okafor | start | **Bulkhead**: drops a 48 px wide steel wall in front (aim dir) that blocks enemy bullets for 4 s. CD 14 s. | +1 starting armor | "Fixes everything by hitting it, including feelings." |
| `juno` | Juno Vale | start | **Overclock**: 4 s of x2 fire rate, no ammo use, faster move (+15%). CD 16 s. | +10% fire rate | "Runs on energy drinks and spite. Mostly spite." |
| `pike` | Pike | beat Old Rustjaw once | **Riptide Anchor**: first press drops an anchor; second press (within 6 s) teleports back to it, clearing enemy bullets in 64 px at both ends and dealing 30 dmg. CD 10 s (starts on teleport). | +10% move speed | "Has never once used the stairs." |
| `sable` | Doc Sable | reach floor 3, or revive a partner 10 times total | **Patch Drone**: drone heals 1 HP to Sable and partner if within 96 px; if partner is downed within 160 px it revives them instantly. CD 22 s. | Revives 40% faster | "Licensed medic. The license is laminated. Don't look closer." |

Colors (player 1 / player 2 tint for twin drops, pings, names): P1 **#ffb347** (amber), P2 **#5ce1ff** (cyan). AI buddy uses P2 color with a "BOT" tag.

---

## 3. Arsenal

### 3.1 Weapons
Columns: dmg per projectile, rate = shots/s, spread = total cone degrees, proj = projectiles per shot, speed px/s, ammo = max pool (inf = unlimited). No reloads (easy to play). Rarity: C common, U uncommon, R rare, L legendary. Ammo pickups restore 40% of each carried weapon's max.

| id | Name | Class | dmg | rate | spread | proj | speed | ammo | rar | Notes / flavor |
|---|---|---|---|---|---|---|---|---|---|---|
| `rivet` | Rivet Pistol | pistol | 10 | 4 | 4 | 1 | 280 | inf | C | Starter. "Reliable, like a group chat that never replies." |
| `flare` | Flare Pistol | pistol | 14 | 2.5 | 2 | 1 | 240 | 90 | C | Burn 3 dmg/0.5 s for 2 s. "Signals help. Also fire." |
| `bilge` | Bilge Pump | shotgun | 7 | 1.6 | 30 | 6 | 300 | 60 | C | Damage falls off 40% after 120 px. "Sucks at range. Blows up close." |
| `doublebarn` | Double Barnacle | shotgun | 8 | 0.9 (2-shot burst 0.12 s) | 24 | 5 | 320 | 50 | U | "Two barrels, zero chill." |
| `squall` | Squall SMG | smg | 6 | 11 | 10 | 1 | 300 | 400 | C | "Accuracy is a social construct." |
| `riptide` | Riptide Rifle | rifle | 13 | 2.2 (3-round burst) | 3 | 1 | 380 | 180 | U | "Three bullets, one opinion." |
| `harpoon` | Harpoon Gun | rifle | 45 | 1.1 | 0 | 1 | 420 | 40 | U | Pierces 3 enemies. "Personal space? Never heard of it." |
| `eelbeam` | Eel Beam | beam | 4 per tick-hit (every 0.1 s) | continuous | 0 | beam 160 px | n/a | 300 (1/tick-hit) | R | Chains to 1 extra enemy within 48 px. "Shocking. Literally. We checked." |
| `depth` | Depth Charger | launcher | 40 + 30 splash (r 40) | 1.2 | 0 | 1 lobbed | 220 | 30 | U | Explodes at aim distance 140 px or on contact. Never hurts players. |
| `torpedo` | Torpedo Tube | launcher | 55 + 25 splash (r 32) | 0.8 | 0 | 1 homing | 200 | 24 | R | Turn rate 150 deg/s. "It knows where you live. Well, them." |
| `coral` | Coral Cutter | melee | 28 | 2.5 | 110 arc | sweep r 34 | n/a | inf | U | Swipe deletes enemy bullets in the arc. "Bring a knife to a gunfight. Win, somehow." |
| `flail` | Anchor Flail | melee | 60 | 1.0 | 360 spin | r 40 | n/a | inf | R | Knockback 60 px, deletes bullets in radius. "Heavy metal, in the literal sense." |
| `bubble` | Bubble Blaster | silly | 6 | 5 | 14 | 1 | 120 | 200 | C | Bubbles trap small enemies for 1.5 s. "Weaponized bath time." |
| `fishcannon` | Fish Cannon | silly | 22 | 3 | 8 | 1 | 220 | 120 | U | Fish bounce off walls twice and flop. "Locally sourced. Very angry." |
| `duckly` | Rubber Duck Launcher | silly | 16 | 3 | 10 | 1 | 200 | 100 | U | Ducks bounce 4 times, squeak on hit. "Quack is a valid war cry." |
| `lighthouse` | The Lighthouse | beam | 120 per sweep | charge 0.6 s then 0.5 s beam | 0 | beam 360 px w 10 | n/a | 30 | L | Pierces everything, deletes bullets on its path. "Guides ships home. Guides enemies elsewhere." |
| `sonar` | Sonar Pinger | special | 18 | 2 | 0 | expanding ring arc 60 deg | 180 | 120 | R | Passes through walls. "Ping. Ping. Ping. Ouch." |
| `railspike` | Railspike | rifle | 90 | 0.7 (charge 0.35 s) | 0 | 1 | 900 | 30 | R | Pierces all. Laser sight while charging. "Measure twice, delete once." |
| `ink` | Ink Sprayer | special | 3 + slow 30% | 20 | 20 | 1 | 160, range 96 | 300 | U | "Squid-approved. HR-disapproved." |
| `pearl` | Pearl Minigun | smg | 7 | spins up 4 to 16 over 1 s | 12 | 1 | 340 | 600 | R | Move speed -20% while firing. "Each pearl is hand-polished. By a minigun." |
| `stickymine` | Barnacle Bombs | launcher | 50 splash (r 44) | 1.5 | 0 | 1 lob, sticks | 200 | 36 | U | Mines arm 0.4 s, trigger on enemy proximity, max 6 out. |
| `invoice` | The Final Invoice | silly | 20 | 6 | 6 | 1 coin | 320 | 160 | L | Kills drop +1 scrap. "Payment is due. Payment is you." |

Starter is `rivet` for everyone. Weapon pool for drops excludes locked ones (see meta). Rarity weights for random weapon/relic rolls: C 55, U 30, R 13, L 2 (elite rooms: R 80, L 20 among R+; boss: R 70 L 30).

### 3.2 Relics (passive items, stack unless noted)
| id | Name | rar | Effect | Description |
|---|---|---|---|---|
| `barnacle` | Barnacle Plating | C | +1 armor now and at each new floor | "Ugly, crusty, bulletproof. Like your gym bag." |
| `lungs` | Spare Lungs | U | +2 max HP, heal 2 | "Someone else's. Do not ask." |
| `krill` | Caffeinated Krill | C | +12% move, +10% fire rate | "Legally a snack." |
| `lure` | Lucky Lure | C | +30% scrap from drops | "Fish love it. Accountants love it more." |
| `hottake` | Hollow Points of View | U | +20% damage | "Every bullet has a hot take." |
| `rubber` | Ricochet Rubber | U | Bullets bounce off walls once | "Walls are just suggestions with extra steps." |
| `wake` | Tidal Wake | U | Dash leaves a wake: 15 dmg to enemies crossed | "Make an entrance. Then make it hurt." |
| `secondwind` | Second Wind | R | Once per run, lethal damage leaves you at 2 HP with 2 s i-frames (unique) | "Cheat death once. Death keeps receipts." |
| `subscription` | Magazine Subscription | C | +50% max ammo, ammo pickups +50% | "Auto-renews. Cannot be cancelled." |
| `staticsocks` | Static Socks | R | Every 6th shot chains lightning: 20 dmg to 3 enemies | "Shuffle your feet. Shock your enemies." |
| `valve` | Pressure Valve | U | Getting hit fires 12 bullets (15 dmg) in a ring | "Venting is healthy." |
| `bracelet` | Friendship Bracelet | C | +15% damage for both while within 120 px of partner (solo, no buddy: +5% always) | "Solo? It still works, with yourself. Which is healthy." |
| `instinct` | Homing Instinct | R | Player bullets curve toward enemies (90 deg/s) | "Your bullets finally have a sense of direction. Unlike you." |
| `glass` | Glass Snorkel | R | +40% damage, -2 max HP (min 2) | "Breathe carefully." |
| `fishfinder` | Fish Finder | C | Reveals floor map and room types | "Knows where everything is. Won't shut up about it." |
| `fins` | Overclocked Fins | U | Dash cooldown -35% | "Warranty void if used. Used constantly." |
| `squidink` | Vampire Squid Ink | R | Every 20 kills heal 1 HP | "Spooky, fancy, and weirdly nutritious." |
| `ducky` | Bodyguard Ducky | R | A duck orbits you (r 22) and eats enemy bullets (1 per 1.5 s) | "Small, yellow, absolutely feral." |
| `bigrounds` | Chonky Rounds | C | Projectile size +40%, damage +10% | "Size matters. Physics said so." |
| `panic` | Panic Button | U | First time per room you drop to 2 HP or less, auto Pressure Bomb | "For emergencies. Every room is an emergency." |

### 3.3 Consumables and pickups
| id | Name | Effect | Carry |
|---|---|---|---|
| `scrap` | Scrap (1 / 5 / 10 value sprites) | Currency, shared income | wallet |
| `heart` | Heart | Heal 2 HP (half heart pickup `halfheart` heals 1) | instant |
| `armor` | Armor Shell | +1 armor | instant |
| `ammo` | Ammo Crate | +40% ammo on all carried weapons | instant |
| `bomb` | Pressure Bomb | Key **C**: clears enemy bullets within 160 px, 20 dmg, knockback | max 2 (start with 1) |
| `medkit` | Med Kit | Shop only, heal 4 HP | instant |
| `container` | Heart Container | +2 max HP, full heal | instant (boss) |

---

## 4. Enemies

Every attack has a readable telegraph of **at least 0.45 s** (floor 1: 0.6 s): body flashes and swells, a glow charges at the muzzle, chargers and snipers draw a line. Enemy bullets are bright and saturated with a dark 1 px outline; player bullets are white-cored with the player's tint, so the two never get confused.

Bullet speeds (px/s): slow 90, normal 140, fast 200, needle 280. Bullet radius: orb 3, big 6, needle 2.

| id | Name | Floor | HP | Speed | Cost | Brain | Attack (pattern) | Telegraph |
|---|---|---|---|---|---|---|---|---|
| `crab` | Grunt Crab | 1 | 30 | 70 | 1 | chase | contact | claws snap |
| `rat` | Bilge Rat | 1 | 12 | 135 | 0.5 (spawns in 3s) | swarm | contact | none (fodder) |
| `polyp` | Spitter Polyp | 1 | 40 | 0 | 2 | turret | aimed 3-spread, normal, every 2.2 s | swells + glow 0.6 s |
| `husk` | Diver Husk | 1 | 45 | 55 | 2 | keepAway (range 120) | burst: 3 aimed orbs 0.15 s apart, every 2.5 s | helmet light flashes |
| `puffer` | Puffer | 1 | 25 | 80 | 1.5 | chase | dies in 8-ring (slow) when it reaches 24 px or is killed | inflates 0.6 s |
| `lamprey` | Lamprey | 2 | 50 | 60 (charge 320) | 2 | charger | charge 200 px | red line 0.7 s |
| `jelly` | Jelly Medic | 2 | 45 | 50 | 2.5 | healer | heals allies within 80 px for 10% max HP every 3 s | pink pulse ring |
| `blob` | Splitter Blob | 2 | 60 | 60 | 2 | chase | splits into 2 `blobling` (20 HP) on death, those split into 2 `blobmini` (8 HP) | wobble |
| `sentry` | Spiral Sentry | 2 | 70 | 0 | 3 | turret | spiral: 4 arms, 18 deg per burst, every 0.25 s for 2 s, rest 2 s | antenna spins up 0.6 s |
| `minelayer` | Mine Layer | 2 | 55 | 70 | 2 | wander | drops a mine every 3 s (arms 0.6 s, 6-ring on proximity 32 px) | mine blinks |
| `lantern` | Lantern Sniper | 3 | 50 | 40 | 3 | keepAway (range 220) | needle aimed shot | laser line 0.9 s, locks 0.2 s before firing |
| `siren` | Siren | 3 | 80 | 45 | 3.5 | keepAway (range 140) | ring of 14 with gap toward nearest wall, 2 rings 0.4 s apart | sings, ring of dots grows |
| `angler` | Anglerfish Brute | 3 | 220 | 45 (charge 260) | 5 | charger | charge, then 10-ring shockwave at stop (2 dmg contact) | lure light flicker + line 0.8 s |
| `warden` | Warden Drone | 3 | 90 | 65 | 3 | orbiter (around nearest player, r 110) | aimed 5-spread every 2 s; front shield blocks bullets (hit from sides/back) | shield glows |
| `wraith` | Echo Wraith | 3 | 60 | 0 (teleports) | 3 | teleporter (every 3 s) | 8-way burst on arrival after 0.5 s | arrival shimmer 0.5 s |

`blobling`, `blobmini` are registered sub-enemies (cost 0, not in pools).

**Elite modifiers** (elite room: 1 elite on floor 1, 2 on floors 2 and 3; also 8% chance per non-fodder spawn from floor 2): elites are 1.3x size, HP x3, drop scrap x3, plus one modifier:
- `armored`: takes 50% damage until shell breaks at 50% HP (cyan outline).
- `hasty`: +40% speed and attack rate (yellow outline, speed lines).
- `volatile`: on death fires a 16-ring (orange outline).
- `twin`: on death spawns 2 normal copies (purple outline).
Floor 3 elites deal 2 damage on contact.

### 4.1 Bosses (HP is solo; x1.75 in co-op)
Bosses use brain `boss`; each phase is a list of attacks the engine cycles in order with a rest between. Phase changes at HP thresholds: 0.5 s invulnerable roar, all enemy bullets cleared, screen flash, music layer added. Boss bar top center with phase pips.

**Floor 1: OLD RUSTJAW** (dredger crab machine, 64x48). HP 1800.
- P1 (100 to 60%): *Claw Slam* (raises claw 0.7 s, slam creates two lines of 6 slow orbs along the floor toward players); *Scrap Spray* (3 volleys of aimed 5-spread, 0.3 s apart). Rest 1.2 s.
- P2 (60 to 25%): adds *Scuttle Charge* (red lane 0.8 s, charges wall to wall, 8 bolts shake loose from ceiling at random seeded spots with shadows 0.8 s); summons 3 rats every other cycle.
- P3 (under 25%): *Grinder Spin* (spins in place 3 s firing a 3-arm spiral, rotation 14 deg per burst, bursts every 0.12 s) then Scuttle Charge. Rest 0.9 s.

**Floor 2: THE KELP MATRON** (giant jellyfish wrapped in kelp, 64x64). HP 3200.
- P1: *Bloom* (alternating rings of 18 and 18 offset 10 deg, 4 rings, slow); *Sting Volley* (aimed 7-spread fast).
- P2 (under 60%): *Tentacle Sweep* (two lanes marked pink 0.9 s, then sweeping walls of bullets across the lanes); spawns 2 Jelly Medics once at phase start.
- P3 (under 25%): room darkens to her glow (vignette radius 160 px around each player and boss); *Spore Pods* (5 homing spores, turn 60 deg/s, live 4 s) + Bloom.

**Floor 3: THE WAKE** (heart of the fortress, a giant eye in a ribcage of pipes, 64x64, stationary at top center). HP 5200.
- P1: *Gaze* (laser sweep, 1 s red line telegraph, then sweeps 120 deg over 2 s, 2 dmg); *Pulse* (3 rings of 24 with one 4-bullet gap).
- P2 (under 66%): walls push in 3 tiles (arena shrinks, telegraphed by flashing edge tiles 1.5 s); *Pipe Barrage* (pipes along side walls fire needle lines in alternating order, 0.5 s glow each); adds 2 Echo Wraiths.
- P3 (under 33%): *Undertow* (2 counter-rotating 5-arm spirals, gaps every 72 deg) alternating with Gaze. Death: 3 s slow-mo explosion, white flash, ending card "The fortress goes quiet. For now." then results.

---

## 5. Controls

### 5.1 Keyboard (default, no mouse needed anywhere)
| Action | Keys |
|---|---|
| Move | **WASD** |
| Aim + fire (8 directions, while held) | **Arrow keys** |
| Fire at target (auto-aim) | **J** or **K** (hold) |
| Cycle target lock | **L** |
| Dash | **Space** or **Shift** |
| Interact / pick up / buy | **E** |
| Ability | **Q** |
| Swap weapon | **R** or **Tab** |
| Pressure Bomb | **C** |
| Ping | **F** |
| Quick-chat | **1** Nice!  **2** Help!  **3** This way  **4** Ready? |
| Pause / menu | **Esc** (or P) |

- Aim assist (on by default, setting Off / Low 12 / Normal 22 / High 34 degrees half-cone): when firing from arrows, each shot's angle bends toward the enemy closest to the aim line inside the cone and within 320 px (line of sight). The 8-way input always feels intentional.
- When not firing, facing follows movement. Target lock (for J/K): nearest visible enemy by default, L cycles by distance, a corner-bracket reticle marks it; lock clears on target death and re-acquires.
- Input is a key-state table (keydown/keyup by `e.code`), not key repeat. `preventDefault` for arrows, Space, Tab, and all bound keys while the canvas has focus. On window blur, release all keys. Laptop ghosting: Shift is the alt dash because Space + arrows + WASD can ghost on cheap keyboards.
- Remapping: Settings > Controls lists every action with two slots; press Enter on a slot then a key. Saved to localStorage. Reset to defaults button.
- Pointer: never aims. Touchpad taps/clicks work on all menu buttons only.

### 5.2 Menus
All menus: arrows/WASD move focus, Enter/Space confirm, Esc back. Focused element has a thick amber outline. Every button is also a real `<button>` (touchpad clickable, tab-order sane).

### 5.3 Touch (phones/tablets)
Landscape preferred, portrait shows "Turn your device sideways" overlay with icon. Left half: floating move stick (appears where thumb lands). Right half: floating aim stick, auto-fires while held beyond 30% deflection, aim assist High forced. Buttons right side above the stick: Dash (big), Ability (with cooldown ring), Swap, Bomb; Interact button appears only when near something; top: pause, ping, emote. Buttons 56 px min.

### 5.4 Gamepad
Left stick move, right stick aim + fire (fire beyond 0.5), RT fire at lock, A dash, X interact, Y ability, B bomb, RB swap, LB ping, D-pad quick-chat, Start pause. Menus with D-pad + A/B.

---

## 6. Netcode (Supabase Realtime, host-authoritative)

### 6.1 Transport
- Reuse the site pattern (see `../slipstream/net.js`, `../tossup/js/net.js`): lazy-load `../hexhaven/supabase.js`, `createClient(SB_URL, SB_KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 40 } } })` (noodletag raises it to 60; default 10 would throttle us). Channel `breakwater:<CODE>`, `broadcast: { self: false, ack: false }`, `presence: { key: myId }`, one broadcast event name `m`, payload `{ t, from, ...}`.
- Register the room row like tossup: `rpc('hex_create', { p_room: code, p_state: { game: 'breakwater', host: hostId, created } })` so a mistyped code says "No room called BWXXXXX". Join checks `hex_games` row with `state.game === 'breakwater'`. Lookup failure (null) is not fatal: try to join anyway.
- Room code: `BW` + 5 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`. `cleanCode` accepts 5 chars (adds BW) or 7. Share link: `<page>?room=BWXXXXX`. Max 2 players; a third joiner gets "Room is full" and leaves.
- Player id: random 10 chars, stored in `sessionStorage['bw.id']` so a refresh keeps the id. Host is `state.host` from the room row (creator), not presence order.
- Message budget per room: host sends ~15 to 17 msgs/s, guest ~20 msgs/s. Never send per bullet. Payload is JSON; hot data is binary packed into base64.

### 6.2 Rates and clock
- Sim 60 Hz on both. Guest samples input every tick, **sends every 3 ticks (20 Hz)**; each message carries the last 6 ticks of input (3 new + 3 redundant), so one lost packet costs nothing. Effective input resolution is 60 Hz.
- Host snapshot every **4 ticks (15 Hz)** in combat; every 6 ticks (10 Hz) when the room has no enemies.
- Clock: every snapshot carries host tick `k`. Guest keeps `hostTickEst` (smoothed: `est += (k + rtt/2*60 - est) * 0.1` per snapshot, `rtt` from ping/pong every 2 s, lowest-recent wins). Render time for remote entities = `hostTickEst - interpDelay`, `interpDelay` = **6 ticks (100 ms)**, adapts 6 to 12 by measured snapshot jitter.

### 6.3 Message types
| t | Dir | Fields | Notes |
|---|---|---|---|
| `hello` | G to H | `name, char, pv` (protocol version int, start at 1) | on join and on rejoin. Version mismatch: both see "Different game versions. Refresh both pages." |
| `lobby` | H to G | `p: [[id,name,char,ready],...], mode, locks` | on any lobby change and every 2 s |
| `pick` | G to H | `char, ready` | |
| `start` | H to G | `seed, mode, chars:[c1,c2], buddy:false, pv` | both build the run and floor 1 from the seed |
| `i` | G to H | `s` (seq of last entry), `d: [[mx,my,aim,btn],...]` (oldest first, up to 6), `ea` (last host event seq received), `r: [[seq,type,...args]]` (unacked guest events, max 6) | 20 Hz. mx,my ints -100..100; aim 0..255 (256 steps); btn bits below |
| `s` | H to G | `k` tick, `a` last guest input seq applied, `ra` last guest event seq applied, `b` base64 binary block, `ev: [[seq,type,...]]` reliable events with seq > guest's `ea` (max 10), `em: [[id,tick,src,pat,x,y,ang,seed],...]` bullet emitters from the last 2 snapshots | 15 Hz |
| `full` | H to G | `run` (run state JSON: seed, floor, roomId, cleared room ids, both players' loadouts/HP/armor/scrap/bombs, unlock flags), `evSeq` | on hello during a run and on `need` |
| `need` | G to H | `what: 'full'` | guest detected a gap it cannot fix (missed event seq > 10 behind) |
| `ping`/`pong` | both | `t0`, `th` | every 2 s |
| `pause` | H to G | `why: 'partner'|'host'`, `until` | disconnect flows |
| `bye` | both | | on clean leave |

Button bits in `btn`: 1 fire (arrow or stick), 2 dash, 4 interact, 8 ability, 16 swap, 32 bomb, 64 fireAtLock, 128 cycleLock. Edge actions (dash, interact, ability, swap, bomb, cycleLock) are "pressed this tick" flags; the host processes each seq exactly once, so redundancy never double-dashes.

Reliable host events (`ev`, each `[seq, type, ...]`): `room` (roomId, doors locked bool), `wave` (n), `clear` (roomId), `spawnP` (pickupId, kind, x, y, owner), `takeP` (pickupId, byPlayer), `give` (player, kind, id) for weapons/relics/consumables, `buy` (player, slot), `hurt` (player, dmg, newHp, armor), `down`/`revive` (player), `boss` (phase), `floor` (n), `chat` (player, n), `pingM` (player, x, y, kind), `bc` (x, y, r: bullet clear circle), `end` (result summary). Host keeps an outgoing ring of the last 64 events; any event with seq > guest `ea` is re-sent in every snapshot until acked (cap 10 per snapshot, oldest first). Guest applies in order, ignores seq <= applied.

Reliable guest events (`r`): `hurt` (dmg, srcNetId), `chat` (n), `ping` (x, y), `emote`. Pickups need no guest event: the host decides from the guest position plus the interact bit. Host acks via `ra`.

### 6.4 Binary snapshot block `b` (little endian DataView, base64)
```
u8  version(1)  u8 nPlayers  u8 nEnemies  u8 flags(bit0 doorsLocked, bit1 bossRoom, bit2 paused)
per player (16 B): i16 x*2, i16 y*2, u8 aim, u8 hp, u8 maxHp, u8 armor,
                   u8 flags(1 firing,2 dashing,4 downed,8 iframes,16 abilityActive,32 bot),
                   u8 weaponIdx, u8 ammoFrac(0..255), u8 abilityCd(0..255 frac), u8 reviveProg(0..255),
                   u8 bombs, u16 scrap
per enemy (11 B):  u16 netId, u8 typeIdx, i16 x*2, i16 y*2, u8 hpFrac, u8 anim(state 0..15 <<4 | facing 0..15),
                   u8 flags(1 hitFlash,2 telegraph,4 elite,8 shielded, bits 4..5 eliteMod), u8 extra(boss phase / charge progress)
```
Budget: header 4 + 2 players 32 + 36 enemies 396 = 432 B, base64 576 chars. JSON envelope + ack fields ~70, typical `ev` 0 to 200, `em` ~30 chars each x 3 to 8 = up to 240. Typical snapshot **~0.7 KB**, worst case **~1.2 KB**. Hard cap: if the serialized string exceeds 1400 chars, defer extra `ev` and `em` entries to the next snapshot (they are re-sent anyway). Enemies beyond 36 are impossible (cap). Pickups are not in snapshots (events only).

### 6.5 Simulation authority
- **Host owns**: enemies, enemy AI, damage to enemies, loot rolls, pickups, doors, waves, room flow, bosses, scrap, run state, and the guest's authoritative position.
- **Guest movement**: guest predicts its own movement locally from its inputs (same movement code, same tile collision). Host applies guest inputs one per tick from a buffer (if buffer > 6 entries, apply 2 per tick to catch up; if empty, repeat last move with edge flags cleared). Snapshot gives `a` (last applied seq) and guest position; guest stores its predicted states by seq, compares, and if error > 2 px rewinds to the host position and replays unacked inputs; visual error is smoothed out over 6 ticks. Error > 48 px snaps.
- **Guest shooting**: guest spawns its own bullets locally immediately (cosmetic plus local hit sparks). Host spawns the real ones from the guest's fire input and resolves damage. Enemy HP bars on the guest come from snapshots.
- **Host's shooting on guest screen**: cosmetic bullets spawned locally from the host player's `firing` flag, aim and weapon (same fire rate), no damage.
- **Enemy bullets**: deterministic. The host broadcasts emitters (`em`): pattern index, origin, angle, seed, tick. Guest queues each emitter and fires it when its render timeline reaches that tick, so bullets leave enemies where the guest sees them. Pattern code must be pure (seeded RNG only, no Math.random). Bullet clears (`bc` events, bomb, melee, phase change) apply on both sides.
- **Damage to the guest is victim-side**: the guest checks enemy bullets and interpolated enemy bodies against its own predicted position, applies i-frames locally and sends `hurt` (reliable). Host applies it to HP/armor and echoes the authoritative `hurt` event. The host ignores its own collisions for the guest. This makes dodges on the guest screen always honest. (Co-op only; Duel uses host-side hits for both.)
- **Interpolation**: everything not owned by the guest (host player, enemies, boss) is linearly interpolated between the two snapshots around render time; if render time runs past the newest snapshot, extrapolate up to 4 ticks then freeze.
- Particles, shake, damage numbers, sounds are local and derived from events/flags.

### 6.6 Lobby flow
1. Title > Online Co-op > **Host** or **Join**. Host: creates code, registers row, joins channel, shows big code, "Copy link" button, and the link text. Join: text field (auto-uppercase, accepts BWXXXXX or XXXXX or a pasted link) + Join button. Opening a `?room=` link goes straight into joining with name prompt prefilled from localStorage.
2. Lobby screen: two player cards (name, diver, ready). Diver select with left/right. Both pick (same diver allowed, partner is tinted). Host's Start button enables when guest is ready; host can also start solo from the lobby ("Start without partner"). A guest joining mid-lobby just appears; a guest arriving during a run gets `full` and drops in at the current room door with half HP if they were not in the run (late join allowed until floor 2 starts).
3. `start` sent; both show a 3-2-1 dive transition and generate floor 1.

### 6.7 Disconnect flows
- Detection: presence leave, or no messages for **3 s** (shaky icon from 1.5 s).
- **Guest drops (host view)**: simulation pauses, overlay "Partner lost connection. Waiting... 45" with buttons **Keep waiting**, **Continue solo** (guest's diver becomes an AI buddy if they are expected back, else removed; enemy HP scaling switches to solo at the next room), **End run** (results). If the guest returns (same id, `hello`), host sends `full` + resumes after 3-2-1.
- **Host drops (guest view)**: guest freezes, overlay "Host lost connection. Waiting... 30" with **Continue solo from here** (guest promotes: rebuilds the run from its mirrored run state + last snapshot; enemies restored from the snapshot, all enemy bullets cleared, 2 s i-frames, becomes solo, offline) and **End run** (results using mirrored stats). The guest mirrors run state from `full` + events, so promotion needs no extra data.
- **Refresh / rejoin by link**: the id survives in sessionStorage. Host saves a checkpoint to `sessionStorage['bw.ckpt.<code>']` at every room clear and floor start (the `full` run JSON). A refreshing host reloads the checkpoint, rejoins the channel, restarts the current room from its entrance and sends `full`. A refreshing guest sends `hello` and receives `full`.
- Online pause: Esc opens the menu but the game keeps running for both, except during the disconnect waits.

### 6.8 Duel (bonus, cheap)
Host-authoritative 1v1 in a duel arena template, same transport. Best of 5 rounds, each player 6 HP, 1 armor, Rivet + one random C/U weapon (same for both) per round, plus 2 weapon crates spawn at 10 s. Round ends on a KO, 3 s break. Hits are host-side for both players. Pick Duel in the lobby mode toggle.

---

## 7. Files and ownership

All scripts are classic scripts (no modules), each wrapped in an IIFE with `'use strict'`, sharing one global `window.BW`. Load order in index.html (all `defer`):
`registry.js, art.js, audio.js, content/weapons.js, content/items.js, content/enemies.js, content/characters.js, content/floors.js, content/bosses.js, content/shop.js, content/meta.js, engine.js, net.js, ui.js`. `ui.js` calls `BW.reg.finalize()` then `BW.ui.boot()` on DOMContentLoaded.

| File | Owner | Contents |
|---|---|---|
| `index.html` | core | Shell, CSS, `<canvas id="game">`, DOM overlays (menus are DOM, HUD is canvas), touch control layer, rotate hint, script tags. |
| `js/registry.js` | core | `BW.reg` tables, `def*` functions, validation (console.warn on bad defs), `finalize()` assigns numeric indexes by sorted id. |
| `js/art.js` | core | Palettes, `BW.art.def(name, {grid, pal})`, sprite cache to offscreen canvases with white hit-flash copies, tile renderers per floor theme, bullet glow sprites, player sprites. |
| `js/audio.js` | core | WebAudio SFX (`BW.audio.sfx(name, vol, pan)`), music sequencer (`BW.audio.music(trackId)`), master/sfx/music volume, mute. |
| `js/engine.js` | core | Loop, input (keys, touch, gamepad, remap), camera, render, collision, pools, spatial hash, rooms, floors gen, AI brains, pattern runner, player logic, AI buddy, test hooks `window.__bw`. |
| `js/net.js` | core | Room class, codes, presence, message pack/unpack, snapshots, prediction/reconcile, interpolation buffers, disconnect flows. |
| `js/ui.js` | core | Title, mode select, settings, controls remap, lobby, diver select, HUD drawing helpers, pause, shop UI, results, toasts. |
| `js/content/weapons.js, items.js, enemies.js, characters.js` | content A | weapons, relics + consumables, enemies + their patterns + sprites, divers + sprites. |
| `js/content/floors.js, bosses.js, shop.js, meta.js` | content B | floor themes, room templates, wave tables, duel arena; bosses + patterns + sprites; shop config + Gil lines; unlocks, stats, awards. |

Content files may only call `BW.def*` and `BW.art.def`, and define hook functions that use the `api` object passed in at runtime. They never touch the DOM or other files' globals.

### 7.1 Registry API and data formats
```js
BW.defWeapon({ id:'squall', name:'Squall SMG', cls:'smg', rarity:'C'|'U'|'R'|'L', locked:false,
  dmg:6, rate:11, spread:10, proj:1, speed:300, range:400, ammo:400 /* or Infinity */,
  burst:{n:3, gap:0.06} /* optional */, charge:0 /* s */, spinUp:0 /* s */,
  pierce:0, bounce:0, homing:0 /* deg/s */, splash:{dmg:30, r:40} /* optional */, lob:false,
  melee:{arc:110, r:34, reflect:true} /* optional, replaces bullets */,
  beam:{len:160, w:4, tick:0.1, chain:1} /* optional */,
  status:{burn:{dps:6, t:2}} | {slow:{mul:0.7,t:1}} | {trap:1.5} /* optional */,
  bullet:{shape:'orb'|'needle'|'fish'|'duck'|'coin'|'bubble'|'rocket'|'ring', r:3, color:'#fff'},
  sfx:'shot_smg', shake:1, kick:0.4, desc:'Accuracy is a social construct.',
  sprite:'w_squall', onHit(api, bullet, enemy){}, onFire(api, player, angle){} /* optional */ });

BW.defItem({ id:'krill', name:'Caffeinated Krill', rarity:'C', unique:false, locked:false, pool:['drop','shop','chest'],
  mods:{ moveMul:1.12, rateMul:1.10 }, desc:'Legally a snack.', sprite:'i_krill',
  hooks:{ onPickup(api,p){}, onKill(api,p,e){}, onHurt(api,p,dmg){ return dmg; }, onFire(api,p,b){},
          onDash(api,p){}, onRoomClear(api,p){}, onFloor(api,p){}, onTick(api,p,dt){} } });
// mods keys (multiply or add, engine sums): dmgMul, rateMul, moveMul, maxHp(+), armor(+), ammoMul,
// scrapMul, dashCdMul, projSizeMul, bounce(+), homing(+deg/s), pierce(+), reviveMul

BW.defConsumable({ id:'bomb', name:'Pressure Bomb', carry:2, instant:false, sprite:'c_bomb', desc:'...', use(api,p){} });

BW.defPattern({ id:'polyp3', kind:'aimed'|'ring'|'spiral'|'burst'|'wave'|'line'|'scatter'|'homing'|'custom',
  n:3, arc:24, speed:140, accel:0, bullet:'orb'|'big'|'needle'|'spore', color:'#ff5a7a',
  count:1, interval:0.15, rotate:0, offset:0, gapAt:null, gapSize:0, turn:0, life:4,
  fn(api, e, rng, emit){} /* only for kind 'custom'; deterministic, emit(x,y,angle,speed,bulletType,opts) */ });

BW.defEnemy({ id:'polyp', name:'Spitter Polyp', floor:1, hp:40, speed:0, r:6, cost:2, contact:1,
  brain:'chase'|'swarm'|'keepAway'|'turret'|'charger'|'healer'|'wander'|'orbiter'|'teleporter'|'boss',
  brainOpts:{ range:120, chargeSpeed:320, chargeDist:200, heal:0.1, every:3 },
  attacks:[{ pattern:'polyp3', every:2.2, telegraph:0.6, range:260, needsLOS:true }],
  onDeath:{ pattern:'puffring' } | { split:'blobling', n:2 } | null, fodder:false,
  sprite:'e_polyp', frames:2, hurtSfx:'squish', deathFx:'ink', flavor:'Spits first, asks never.' });

BW.defCharacter({ id:'rook', name:'Rook Okafor', locked:false, unlockHint:'Start',
  line:'Fixes everything by hitting it, including feelings.', hp:6, armor:2, start:'rivet',
  mods:{}, ability:{ id:'bulkhead', name:'Bulkhead', cd:14, desc:'...', use(api,p){} , tick(api,p,dt){} },
  sprite:'p_rook', colorAccent:'#ffd166' });

BW.defFloor({ id:'f1', n:1, name:'The Drowned Docks', palette:{ bg:'#0b1622', floor:'#173040', floorAlt:'#1b3a4c',
  wall:'#3c5a66', wallTop:'#6f8f92', accent:'#ff8a3d', water:'#1f6f8b', bullet:'#ff5a7a' },
  music:'f1', boss:'rustjaw', baseBudget:6, waves:[2,3], combatRooms:4, hpMul:1.0, bulletMul:1.0,
  pool:[ ['crab',5], ['rat',3], ['polyp',3], ['husk',3], ['puffer',2] ], elitePool:['crab','husk','polyp'] });

BW.defRoom({ id:'f1_m_pillars', floors:[1,2], size:'S'|'M'|'L'|'BOSS'|'DUEL',
  types:['combat','elite','start','shop','treasure','boss','duel'], weight:1,
  grid:[ '#############################', '#...........................#', /* ... exact size rows */ ] });
// Grid legend: '#' wall, '.' floor, 'o' pillar (blocks movement and bullets), 'p' pit (blocks movement only),
// 'w' shallow water (move x0.7, cosmetic ripples), 'c' crate (destructible 30 HP, may drop scrap),
// 'e' preferred spawn point, 'T' turret-only spawn, 'S' shop counter, 'C' chest spot, 'B' boss spawn,
// 'X' explosive barrel (40 splash r 40, hurts enemies only). Door lanes (3 tiles at each edge middle)
// must be '.' for 3 tiles inward. Row lengths must equal the size width; engine validates.

BW.defBoss({ id:'rustjaw', name:'OLD RUSTJAW', title:'The Dredger', floor:1, hp:1800, r:22, sprite:'b_rustjaw',
  music:'boss1', intro:'It was decommissioned. It did not agree.',
  phases:[ { until:0.6, rest:1.2, attacks:[ { pattern:'claw_slam', telegraph:0.7, move:'none' },
                                           { pattern:'scrap_spray', telegraph:0.5, move:'strafe' } ] },
           { until:0.25, rest:1.0, summon:{ id:'rat', n:3, every:2 /* cycles */ }, attacks:[ ... ] },
           { until:0, rest:0.9, attacks:[ ... ] } ],
  drops:{ items:1, rarity:{R:70, L:30}, container:true } });
// attack.move: 'none' | 'strafe' | 'chase' | 'charge' | 'center' | 'teleport'; attack may set dur, repeat.

BW.defShop({ keeper:'Gil', lines:{ enter:[...], buy:[...], broke:[...], leave:[...] },
  slots:[ {kind:'weapon'}, {kind:'item'}, {kind:'item'}, {fixed:'medkit', price:20}, {fixed:'bomb', price:25}, {fixed:'ammo', price:15} ],
  prices:{ C:25, U:45, R:75, L:120 }, floorMul:[1, 1.15, 1.3], reroll:{ base:10, mul:2 } });
// Shop stock is rolled per player (each player sees and buys from their own stock; same slots).

BW.defMeta({ unlocks:[ { id:'pike', type:'char', target:'pike', hint:'Beat Old Rustjaw', test(stats, run){ return stats.bossKills.rustjaw > 0; } }, ... ],
  awards:[ { id:'sponge', title:'Bullet Sponge', desc:'Took the most hits. For the team, obviously.', score(ps){ return ps.hitsTaken; } }, ... ],
  tips:[ 'Dash through bullets. Not walls. Walls win.', ... ] });
```
`api` (engine, host-side only, passed to hooks): `api.rng()`, `api.spawnBullet(...)`, `api.emitPattern(id, x, y, angle)`, `api.damage(enemy, dmg, src)`, `api.heal(p, n)`, `api.addArmor(p, n)`, `api.giveScrap(n)`, `api.spawnEnemy(id, x, y, opts)`, `api.enemiesNear(x, y, r, out)`, `api.clearBullets(x, y, r)`, `api.fx(name, x, y)`, `api.sfx(name)`, `api.shake(amount)`, `api.toast(text)`, `api.partner(p)`, `api.time`. Hooks must not allocate per tick in `onTick` (reuse module-level scratch arrays).

### 7.2 Initial content counts (minimums)
- A: 22 weapons, 20 relics, 7 consumables, 17 enemies (15 + 2 sub-enemies), ~25 patterns, 4 characters, all sprites.
- B: 3 floors, per floor at least 4 S, 4 M, 3 L combat templates (shared templates allowed across floors), 1 start, 1 shop, 1 treasure, 1 boss arena per floor, 2 duel arenas; 3 bosses with ~16 patterns; shop config + 10 Gil lines per category; meta: 8+ unlocks, 10 awards, 20 tips.

### 7.3 Meta and saves
`localStorage['breakwater.save.v1']`: `{ v:1, name, runs, wins, bestFloor, bestTimeMs, fastestWinMs, kills, revives, deaths, bossKills:{rustjaw,matron,wake}, unlocked:{chars:[], weapons:[], items:[]}, seen:{weapons:[], items:[], enemies:[]}, lastChar }`.
`localStorage['breakwater.settings.v1']`: `{ master:0.8, music:0.6, sfx:0.9, mute:false, shake:true, aimAssist:'normal', showFps:false, autoAimHint:true, keys:{ action:[code,code] } }`.
Starting unlocks: rook, juno; weapons locked at start: `lighthouse`, `invoice`, `fishcannon`, `duckly`, `pearl` (unlocked by meta milestones such as "Kill 500 enemies", "Win a run", "Revive 5 times", "Beat the Kelp Matron", "Die on floor 1 three times" (the pity unlock)). Results screen: run time, floor reached, per-player kills, damage dealt, hits taken, revives, favorite weapon, one award each, new unlocks with a fanfare, buttons Retry (same mode) / Title.

---

## 8. Art direction

Crisp pixel art from string grids (16x16 actors, 8x8 bullets/pickups when sprited, 48-64 px bosses), drawn on dark backgrounds with bright projectiles. Dark 1 px outlines on all actors. Hit flash: 2 ticks pure white sprite + 1 tick tint. Particles: square 1-2 px chips, ink puffs, bubbles rising (constant ambient). Shake: trauma model (0..1, decays 1.6/s, offset = trauma^2 * 6 px), off in settings. Muzzle flashes 2 ticks. Damage numbers small, optional. Scanline-free; a subtle vignette per floor. Doors glow when open.

| Floor | Name | Look | Palette notes | Enemy bullet color |
|---|---|---|---|---|
| 1 | The Drowned Docks | Rusted steel plates, rivets, puddles, hanging chains, orange work lights | teal-navy floor `#173040`, rust `#c0562f`, amber lights `#ff8a3d` | hot pink `#ff5a7a` |
| 2 | The Kelp Vaults | Overgrown vault halls, kelp curtains, glass tanks, green emergency lamps | deep green `#0f2a22`, kelp `#2f7a4a`, brass `#d9a441` | electric yellow `#ffe14d` |
| 3 | The Abyss Core | Bioluminescent organic machinery, pulsing veins, black water | near-black violet `#120c1f`, magenta `#ff4fd8`, cyan glow `#4ff0ff` | bright orange `#ff9a3c` (contrasts violet) |

Player bullets: white core with P1 amber / P2 cyan rim. Pickups bob 2 px. Hearts red `#ff4d5e`, armor blue `#5aa9ff`, scrap gold `#ffd34d`.

## 9. Audio direction
- Procedural WebAudio only. Music: step sequencer (16th notes) with bass (saw/square + lowpass), drums (noise snare, sine-drop kick, hats), lead/arp (square/triangle). Layers: base in rooms, +drums/lead when doors lock, boss tracks separate.
- F1 "Dock Work": 128 bpm, A minor pentatonic, driving 8th bass, chain-clank percussion.
- F2 "Vault Bloom": 138 bpm, D dorian, bubbly arps, syncopated bass.
- F3 "Deep Pulse": 148 bpm, E phrygian, heavy sub bass, heartbeat kick.
- Boss: 160 bpm, same key as floor, distorted square lead, +1 layer per phase. Shop: 96 bpm lounge (Gil's elevator jazz). Title: slow 100 bpm theme.
- SFX list: shot_pistol, shot_shotgun, shot_smg, shot_beam (loop), shot_launcher, explosion, melee_swish, enemy_hit, enemy_die, player_hurt, armor_break, dash, pickup_scrap (pitch rises in quick succession), pickup_heart, pickup_item (fanfare), door_slam, door_open, room_clear, telegraph_charge, laser_warn, boss_roar, revive_tick, revive_done, downed, ping, chat_blip, menu_move, menu_ok, menu_back, buy, broke, duck_squeak, unlock.
- Mute toggle: M key and a speaker button on title/pause/HUD corner. AudioContext resumed on the first key or tap.

## 10. UI layout

**Title (DOM over animated canvas)**: logo "BREAKWATER", flavor line, buttons: Solo, Online Co-op, Duel (Online), Settings, How to Play, and a top-left back link `<a href="../">Arcade</a>`. Solo submenu: diver select + "AI buddy: On/Off". Best run stats line at the bottom. Version tag bottom-right.

**HUD desktop (canvas, 480x270 logical, 6 px margins)**:
- Top-left: hearts row, armor shells after them; below it bombs icons + scrap counter. Under that, partner panel: colored name, small hearts, "DOWN" flashing red with revive ring when downed, "BOT" tag for buddy.
- Top-right: minimap (5 px per room cell, current room white, cleared grey, unexplored dim outline, icons for shop/treasure/boss/elite when known), FPS under it if enabled.
- Top-center: boss bar with name and phase pips (boss rooms only); room toast area under it ("Doors sealed", "Wave 2/3", "Room clear").
- Bottom-left: weapon panel (icon, name, ammo count or infinity sign, small icon of the other weapon slots), swap hint key.
- Bottom-center: dash pips and ability icon with cooldown sweep and key hint (Q). Interact prompt appears above the player ("E: Pick up Squall SMG (C)" with rarity color and the one-line description).
- Off-screen partner: arrow at screen edge with their color. Pings: diamond marker + 3 s pulse + chime, arrow if off-screen. Quick-chat: speech bubble above the player 2 s.

**Phone**: same HUD scaled with larger hearts; minimap smaller and semi-transparent; weapon panel moves top-center-left; sticks and buttons described in 5.3 sit in the bottom corners; Interact button appears at right above Dash.

**Pause/menus**: Resume, Settings, Controls, Quit run (confirm). Settings: master/music/sfx sliders (arrow keys change by 10%), mute, screen shake on/off, aim assist (Off/Low/Normal/High), show FPS, controls remap, reset save (confirm twice).

## 11. Performance rules
- Pools preallocated at boot: enemy bullets 1200, player bullets 600, particles 1500, enemies 64, pickups 128, damage numbers 64, beams 8. Struct-of-objects with `alive` flags and free-index stacks; never `push`/`splice` arrays in the hot loop.
- Spatial hash (cell 32 px) rebuilt for enemies each tick (typed arrays: head/next). Player bullets query it. Enemy bullets only test against the 2 players (circle vs circle) and the tile grid (single lookup per tick).
- Rendering: rooms pre-rendered once to an offscreen canvas on entry; sprites pre-rendered (plus white flash copies); bullets drawn with cached glow sprites via `drawImage` (no `shadowBlur`, no per-frame gradients); HUD text cached when unchanged. Particles use `fillRect`.
- No closures or object literals created per entity per tick; scratch vectors at module scope.
- Target 60 fps on a weak Chromebook with 600 bullets on screen. Show FPS option draws FPS + bullet/enemy counts.

## 12. Solo AI buddy
Host-side bot using the second diver (random from unlocked, not the player's). Behaviors: stay 60 to 160 px from player; dodge: each 0.2 s, if an enemy bullet is predicted within 12 px in the next 0.4 s, dash or strafe perpendicular; shoot the target-locked or nearest enemy with 8 degrees random error; uses ability when 3+ enemies within 120 px (Rook/Pike) or when the player is hurt/downed (Sable) or on bosses (Juno); revives the player when downed (walks over, ignores enemies). Never picks up items (twin drops still spawn so the human gets theirs; the bot's copy auto-applies). Strength 0.8: bot deals 70% damage.

## 13. Test hooks (`window.__bw`, defined in engine.js, net fields filled by net.js)
```js
window.__bw = {
  get state(),          // 'title'|'menu'|'lobby'|'play'|'pause'|'shop'|'results'|'waiting'
  get net(),            // { role:'solo'|'host'|'guest', code, connected, rtt, partner:{id,name,char}|null, lastSnapBytes }
  startSolo(opts),      // opts: { char:'rook', buddy:false, seed, floor:1, room:'start'|'combat'|'shop'|'boss'|..., mode:'coop'|'duel' }
  host(opts),           // Promise<code>, goes to lobby as host
  join(code, opts),     // Promise<void>, joins as guest
  seed,                 // get/set (set applies to the next run)
  god(on),              // players take no damage; god('soft') = damage applies, but a would-be game over refills HP and counts G.softSaves
  skipRoom(),           // kill all enemies (no drops), open doors, mark cleared
  give(id),             // weapon, relic or consumable id to local player
  step(n),              // run n fixed ticks synchronously; usable with pause(true)
  pause(on),            // stop the rAF loop advancing the sim (rendering continues)
  goto(floor, roomType),// teleport party to the first room of that type on that floor (host/solo only)
  setInput(i, inp),     // override player i input {mx,my,aim,fire,dash,...} until cleared with null
  run, players, enemies,// live references (read-only by convention)
  counts(),             // { enemies, eBullets, pBullets, particles, pickups }
};
```

## 14. Build checklist (for testers)
Title loads with no console errors; keyboard-only path: title, solo, diver, play a room, swap, dash, ability, shop purchase, boss, results. Two browser contexts: host + join by link, both move, guest prediction smooth at 200 ms artificial latency, snapshot `lastSnapBytes` under 1.5 KB, guest disconnect and rejoin, host disconnect and guest continues solo. 60 fps with `counts().eBullets > 500` on throttled CPU x4.

## 15. Integration notes
- Duel (bonus): Title > Duel (Online), or the lobby Mode button (click or left/right). One room from `types: ['duel']`, first to 3 rounds, 6 HP and 1 armor per round, same random weapon at both crates, a heart from round 2. Host resolves PvP hits. No meta progress, no checkpoint. `G.duel` holds score, round and phase.
- Settings > Graphics: Auto (default; drops render resolution to 75% then 50% after 3 s under 48 fps in play and shows a toast), Sharp, Fast (50%). Enemy bullet glow is skipped above 280 bullets; bullets and particles off screen are culled.
- Doors: a diver standing in a doorway when the room seals is moved just inside. A diver whose center ends in a solid tile goes back to the last safe spot.
- Hatch: unclaimed loot owned by a diver goes to that diver when the floor changes.
- Waves: the next wave comes when 2 or fewer enemies remain, or after 12 s with 5 or fewer, or after 25 s. Budget grows 1.5 per cleared combat room on the floor (x1.3 with two divers).
- Content api: `spawnMarker(kind, x, y, life, owner)` and `endMarker(kind, owner)` draw sprite `z_<kind>` and replicate.
