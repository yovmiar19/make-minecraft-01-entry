# Fulcrum Isle

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/yovmiar19/make-minecraft-01-entry/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/yovmiar19/make-minecraft-01-entry/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

A voxel island floats on a single crystal pivot, and it knows its own weight.

You are a small walker on the shelf. The next **beacon socket** is marked with a gold ring: stack
blocks on it until the tower reaches the target height and the beacon lights. Every block you add
pulls the island toward that socket, and every block you dig shifts its centre of mass. Dig heavy
stone from the high side, carry it across the pivot, and stack it as counterweight before the tilt
passes **35°** and the island turns turtle.

![The island tilted with two lit beacons](screenshots/1-cover.jpg)

## Playing

```bash
npm run serve
# http://localhost:8080
```

The game is static files with no build step and no network request: `game/index.html` plus the ES
modules beside it, with three.js vendored at `game/vendor/three.min.js`.

| Control | Action |
| --- | --- |
| `WASD` | walk |
| `Space` | jump |
| Mouse | look (click the scene to capture the pointer) |
| `LMB` | mine the block you are aiming at |
| `RMB` | place the selected block |
| `1`–`5` / wheel | choose a block |
| `C` | orbit overview of the island; `C` again to return |
| `R` | restart on a fresh island |
| `M` | mute |

The pivot crystal cannot be mined. Your initial twelve blocks are Turf; everything else has to come
out of the island.

## Blocks

Weight is the game: a block's weight times its distance from the pivot is the torque that leans the
isle.

| Block | Weight | Where it comes from |
| --- | --- | --- |
| Turf | 1 | the green crust you walk on |
| Clay | 1 | the shallow layers, and patches of bare rim |
| Basalt | 2 | the solid core |
| Leadstone | 4 | deep pockets near the rim — prize and hazard |
| Puffstone | 0.25 | cloud rock under the cone: build tall for almost nothing |
| Pivot Crystal | 0 | the fulcrum; unbreakable |

## The run

- Light 8 beacons for **Steady Hand**; after that the runs keep going for score.
- A beacon is scored on its tower height and its distance from the pivot, plus a calm bonus for the
  seconds you spent under 10° during that beacon.
- From the third beacon on, gusts arrive: a warning, then a shove that rolls the isle.
- Past 15° loose blocks start sliding off the downhill side; past 25° you skid; past 35° held for a
  moment, the island capsizes and the run ends. So does falling off the rim.

![The underside of the island and its crystal fulcrum](screenshots/2-underside.jpg)

## Tests

```bash
npm test
```

`tests/game.test.mjs` runs headless checks against the real game modules: seeded world generation,
weight and torque bookkeeping, the tilt → capsize rule, beacon towers and score, the socket's pull,
mining and building, the unbreakable crystal and the fall limit. Rendering and the HUD are not
covered by these tests.

## Hand-in

```bash
npm run dossier   # node main.ts --out out
```

This copies `game/` and `screenshots/` into `out/` and writes `out/dossier.json` using
`vendor/makefun-game.ts`. The screenshots are real renders of staged scenes, recorded in
`shots.json`; `?shot=cover|under|title|capsized&seed=7` stages them and sets `window.__shotReady`.

## Layout

```
game/
  index.html        the page: canvas, HUD markup, title and capsized screens
  src/main.js       the run: title/play/capsize states, input wiring, the frame loop
  src/world.js      the seeded island, its mass and torque, raycasts and spawn spots
  src/balance.js    centre of mass → tilt, loose-block slides, the capsize check
  src/beacons.js    sockets, tower targets, scoring, wind gusts
  src/player.js     first-person movement, collision, mining and building
  src/render.js     sky, cloud sea, the meshed island, crystal, beams and debris
  src/hud.js        score, objective, bubble-level gimbal, hotbar, vignette
  src/input.js      keyboard, mouse and pointer lock
  src/audio.js      all sound, synthesised with WebAudio
  src/shots.js      the four staged screenshot scenes
  src/blocks.js     the six block kinds and their weights
  src/config.js     every tuning number in one place
  src/random.js     seeded noise and hashing
  vendor/three.min.js
screenshots/        the four renders; the first by name is the cover
tests/              headless Node tests
main.ts             the hand-in program
serve.ts            the local static server
shots.json          the scene behind each screenshot
```

## Credits

Built with [three.js](https://threejs.org/) (MIT, vendored) for rendering. Everything else — world,
art, sound, name — is original to this entry.
