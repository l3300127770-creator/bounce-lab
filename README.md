# bounce-lab

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/l3300127770-creator/bounce-lab/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/l3300127770-creator/bounce-lab/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

Bounce Lab — an original 2D physics sandbox playground: stack towers, run dominoes, swing a wrecking boulder, with a hand-written rigid-body engine and twelve tools.

## Run it

```sh
node serve.ts            # serves game/ at http://localhost:8080
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>

# Bounce Lab — Physics Playground

An original 2D physics sandbox for desktop browsers. Build towers, domino
runs, pyramids and Newton's cradles out of balls, crates, planks, wedges and
boulders; join them with pins, ropes, rods and springs; then knock it all
down with bombs and vortexes. Everything runs from a hand-written rigid-body
engine — no libraries, no network, just open the page and play.

## Run it

```
node serve.ts          # then open http://localhost:8080
```

Or serve the `game/` folder with any static file server and open
`game/index.html`.

## How to play

Pick a tool from the toolbar (or press its shortcut key), then use the mouse
on the bench:

| Tool | Key | What it does |
| --- | --- | --- |
| Drag | 1 | Grab any piece, swing it around, let go to fling it |
| Ball | 2 | Drag to choose the size, release to drop a bouncy ball |
| Crate | 3 | Drag to size a wooden crate |
| Plank | 4 | Drag for length and angle of a wooden plank |
| Wedge | 5 | Drag to size a ramp wedge (drag left to flip it) |
| Rock | 6 | Drag to size a heavy boulder |
| Pin | 7 | Click a piece to pin it to the room so it swings; click the pin again to remove it |
| Rope | 8 | Click two points (on pieces or in mid-air) to tie a rope between them |
| Spring | 9 | Click two points to join them with a spring |
| Bomb | 0 | Click to detonate — radial blast, particles, screen shake |
| Vortex | Q | Hold the mouse to stir everything nearby into a swirl |
| Erase | E | Click a piece or joint to remove it (drag to sweep) |

While spawning, a dashed ghost preview shows exactly what will appear.

The other controls:

- **Scenes** — Tower (with a crane-suspended wrecking boulder), Domino (a
  ramp, a ball, fifteen dominoes and a prize pyramid), Pyramid (28 crates),
  and Cradle (Newton's cradle, already swinging).
- **Gravity** — point gravity down, left, up or right, or switch it off for
  zero-G. The arrows in the toolbar set the direction.
- **Pause** (Space), **Slow** (slow motion), **Clear** (remove everything
  dynamic and start the bench fresh), **Sound on/off** (all sound effects
  are synthesized live with WebAudio — pops, clicks, thuds and booms; there
  are no audio files).
- The chip at the bottom left always shows the live object and joint count
  and the current tool. Bodies that come to rest fall asleep (they render
  slightly washed out) and wake when something bumps into them.

## How it works

`game/src/` is split by job: `engine.js` is the rigid-body engine (circles
and convex polygons, spatial-hash broadphase, sequential-impulse solver with
warm starting, friction, restitution, sleeping, and pin/rope/rod/spring
joints), `pieces.js` and `scenes.js` define the parts and the four preset
scenes, `tools.js` is the mouse/tool layer, `render.js` draws the lab,
`particles.js` and `audio.js` are the cosmetic effects, `shots.js` stages
the deterministic frames used for the screenshots, and `main.js` wires the
toolbar and the fixed-step frame loop.

## Hand it in

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into `out/` and writes the
`dossier.json` summary there with the vendored make.fun library.
