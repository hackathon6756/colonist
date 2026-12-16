# Lamp Shady (folder: propdrop)

Prop hide and seek. "Be the lamp. Be the lie." Original name, art, maps and characters.

## Roles
- **Shadies** (hiders) start as a goo blob wearing a tiny lampshade. E copies the prop in front of you
  (exact shape, size and colour variant). Size class sets speed, jump and hit points:
  tiny (fast, jumps 1.2 m, 1 zap), small (1 zap), medium (2 zaps), large (slow, 3 zaps).
  L or Shift locks (no idle wobble, no movement). Z/X rotate slowly (also while locked), G copies the
  rotation of the nearest identical twin. T taunts (+20, music notes pop out, everyone hears it).
  Quiet Shadies get forced taunts in the second half of the round. A badge on the role card says how well you
  blend in (moving, floating, wobbling, no twin at the same height, angle off, or "blends right in"): the same cues
  the bot Inspectors use. A heartbeat and red screen edges warn when an Inspector is within about 5 m.
  Disguised Shadies made from solid props block Inspectors, so nobody can "bump test" furniture.
- **Inspectors** (seekers) are blinded and frozen during the hide phase, then zap with Space/J.
  Aim assist picks the best object in a forward cone from the crosshair line (yellow outline).
  Wrong guess: -12 battery, empty battery overheats the zapper for 5 s. A hit cracks the disguise
  (the Shady is jolted loose and gets a speed burst); out of hit points = tagged.
  Tagged Shadies become Inspectors after 2.5 s (infection style, more fun than spectating).

## Round flow
lobby -> hide (20/30/45 s) -> seek (2 to 5 min) -> results (9 s) -> roles rotate -> next round ->
final standings after N rounds. Seekers per round: 1 for up to 4 players, else 2. Roles rotate by
fewest turns as seeker. Points: hit +15, tag +75, Inspector team win +40, Shady +0.5/s alive,
taunt +20 (forced +5), survive +100, last Shady standing +50.

## Files
- `props.js` 80+ procedural low-poly props (merged primitives, vertex colours, baked contact darkening).
- `maps.js` 5 maps: Casa Cozy (house), Floor Nine (office), Bargain Barn (supermarket), Dorm 4B,
  Grease Pit (garage + yard). Seeded builders, so prop indices match on every client.
- `world.js` merges static geometry into a few chunk meshes, blob-shadow decals, AABB colliders in a
  grid, ray casts (camera, line of sight), prop lookup for aim assist.
- `chars.js` Inspector and Shady blob models. `audio.js` WebAudio synth sounds, 8 taunts, lounge loop.
- `bots.js` grid A* (binary heap) and the two brains. `net.js` Supabase presence + broadcast.
- `main.js` renderer, adaptive quality, fixed 60 Hz sim, rounds, online glue, HUD, menus, test hook.

## Online
Room codes `PD` + 5 chars, share link `#room=CODE`. Host = earliest joined present player, so all
clients agree on a new host when the host leaves. Host runs the round clock, bots and resolves zaps
and taunts; every player streams its own body at 15 Hz, host streams bots at 12 Hz and a full
snapshot every second (roles, scores, positions, forms) which any client can take over from.
Player id lives in sessionStorage, so reloading the tab rejoins with the same role and disguise. If the tab was closed or the player comes back on another device, the host gives a newcomer the seat of a dropped-out player with the same name (unnamed players get a stable default name kept in localStorage).
Dropped players get a 15 s grace period. Late joiners spectate until the next round.

## Bots
Hiders: sample props (only ones inside the map they can actually walk to, checked with nav regions) that have identical twins nearby (penalising rooms and types other bots already
use), find a free supported spot next to a twin (shelves and counters included), walk/jump there,
copy, match the twin's rotation (noise by skill) and lock. A progress watchdog drops plans that stall for 3 s, and with 5 s of hiding left a bot
grabs the closest reachable prop and freezes, so nobody is caught as plain goo. They flee and re-hide when cracked and
taunt when no seeker is near. Seekers: patrol rooms, follow taunts, build suspicion from cues
(movement, goo form, wobble, odd one out, wrong rotation, floating) plus occasional hunches about
real props (believable misses), need line of sight to zap.

## Camera and rules safety
- Third-person cameras stay under wall height (no ceilings), so nobody can peek over walls into other rooms.
- Your own Inspector fades out when the camera is squeezed against it.
- Bodies that leave the map bounds or rise above 2.5 m (wall tops) snap back to their last legal spot.
- The host rate-limits zaps from other clients.

## Balance notes (bot vs bot, 2 Inspectors vs 5 Shadies, 3 minute seek)
Chill: Shadies win most rounds. Sharp: Shadies win about 35 to 45 percent. Menace: Inspectors usually sweep.
The main bot clue is a slow "hunch" that builds while an Inspector stays near a disguised Shady (scaled by skill),
plus seeing taunt notes pop out of an object. Tuning knob: the 0.032 hunch constant in bots.js perceive().
