# Hide & Hue (folder: blendin)

Paint-to-camouflage hide and seek. Keyboard + touchpad only. Solo vs bots or online (2 to 8, room codes `BI`).

## Pitch
You are a Blok: a little white primer robot with seven paintable panels (head, torso, backpack, two arms, two legs).
Hide phase: run off, sample surfaces (eyedropper), paint your panels, strike a pose, freeze.
Seek phase: seekers walk the map in first person and press Space to spot whatever sits in their crosshair cone.
Wrong spots cost a cooldown and points, so no spam.

## Art direction
"Gouache picture book": warm, slightly muted paint colors, paper-grain on every texture, soft hemisphere light,
gentle fog, cream paper UI with ink outlines and paint-chip cards. No neon, no glow-everything.

## Key tech idea
Every surface texture is mapped in world space (triplanar by dominant normal, face-aware orientation). A body panel
painted with swatch S uses the exact same material, so when you stand flush against that surface the pattern lines up
perfectly from the front. Seen from an angle, parallax gives you away. Moving makes the pattern "swim" across you.

## Systems
- world.js: box/cylinder map DSL, merged per-swatch meshes, ray grid for sampling/LOS/camo, collision, nav grid + A*.
- textures.js: procedural seeded canvas swatches (brick, tiles, planks, stripes, grass, murals, paintings...).
- maps.js: 5 maps (Spraycan Alley, Toybox Emporium, Room 204, Grandma's Garden, The Hue Museum).
- blok.js: character rig, poses (Stand, Crouch, Wall, Curl, T, Rug), panel painting, eyes, seeker livery.
- main.js: fixed-step sim, input, cameras, rounds, bots, scoring, UI, online.
- net.js: Supabase Realtime presence + broadcast (pattern from tethered). Host = earliest joined present player.

## Rounds
lobby -> hide (45 s, seekers blind) -> seek (150 s) -> results (camo rating, points) -> roles rotate -> next round.

## Hider tools
B snaps your back flat to the nearest wall, R "blends in": every panel copies the surface a seeker in front of you
would see right behind it (same planner the bots use), costing paint per changed panel. F/V eyedropper + J paint let
you hand-tune panels. A heartbeat + red screen edges warn you when a seeker is within 10 m and looking your way.

## Camouflage model (bots + rating)
For a viewpoint, each visible panel is compared with the surface behind it (ray continues past the body):
same swatch = near perfect (minus a parallax/silhouette penalty that grows with the gap to the surface and with
pattern contrast), else Lab color distance and pattern contrast difference. A panel also counts as 80% of its match
with the surface it is pressed against (seen from the side, a brick-painted bump on a brick wall still reads as wall).
Rating = average from 8 viewpoints around the hider. Rays hit spheres and cylinders exactly (not their boxes), and
reachable bushes and the ball pit floor are solid, so nobody hides inside geometry.
Seeker bots accumulate suspicion = (1 - camo) x distance falloff + movement, then walk over and spot.

## Online
Host-authoritative round state ('rs' 1 Hz, remaining ms instead of clock sync), each client streams its own body
('st' 12 Hz), host streams bots and away players ('bs'). Away players are puppeted by the host as bots until they
return (rejoin with same link restores control). Late joiners spectate until the next round. Host migration: the next
earliest present player adopts the last round state and takes over the bots.
Same tab reload keeps the session id and gets a 'restore' of position, paint and pose. A new tab or device with the
same name mid-round is re-keyed by the host onto the away player's body ('rekey' event), so it also resumes.
Seeker rotation picks the human who has sought the fewest times (join order breaks ties), stored per roster entry
('sk') so it survives host migration and players leaving. If the host's tab is hidden (no animation frames), a
500 ms timer keeps the host sim, timers and network running. The results screen never auto-focuses a button and
"Leave room" needs a second press, so mashing Space or Enter at the buzzer cannot drop anyone out of the room.
