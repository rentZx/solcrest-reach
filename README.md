# Solcrest Reach

<!-- Before submitting a GitHub repository entry to make.fun, replace {owner} and {repo} below with your public GitHub username and repository name (required by the repo_readme check). -->

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/{owner}/{repo}/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/{owner}/{repo}/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An original, offline-playable 3D WebGL2 open-world exploration game built from scratch with zero external dependencies for the **make.fun** *Make the best open world game* bounty (`best-open-world-game-20261224-0000`).

Explore **Solcrest Reach**—a sunlit 1.5 km coastal basin spanning six readable biomes (Azure Bay, Salt Flats, Terracotta Canyon, Solis Valley, Highland Pine Ridge, and Solcrest Caldera)—on foot, by 4x4 **Trail Rover**, or across the bay by **Harbor Skiff**. Follow interconnected stone highways or forge off-road and sea shortcuts, plot custom routes on the live topographic **World Atlas**, collect **8 Supply Relics** to upgrade stamina and turbo capacity, log **6 Overlook Vistas**, and awaken all **5 Signal Relays** culminating at **Solcrest Spire**.

## Screenshots

| Cover — Crossroads Overlook | Trail Rover — Terracotta Canyon |
| --- | --- |
| ![Crossroads Overlook](screenshots/1-cover.jpg) | ![Terracotta Canyon Drive](screenshots/2-rover-drive.jpg) |

| Interactive Regional World Atlas | Harbor Skiff — Cape Aurelia Bay |
| --- | --- |
| ![Regional World Atlas](screenshots/3-world-atlas.jpg) | ![Cape Aurelia Skiff Approach](screenshots/4-harbor-vista.jpg) |

## Controls

- `W A S D` / Arrow Keys — Move, drive, or steer
- `Shift` — Sprint (on foot) / Turbo boost (Trail Rover & Harbor Skiff)
- `Space` — Jump (on foot) / Handbrake drift (Trail Rover)
- `E` — Board/exit Trail Rover or Harbor Skiff, or activate Signal Relay
- `M` — Toggle Full Regional World Atlas (click anywhere to plot custom routes)
- `Tab` — Cycle tracked Signal Relay objective
- `T` — Advance sun / time-of-day lighting
- `V` — Toggle chase / vista camera distance
- `Mouse Drag` / `Scroll` — Orbit and zoom camera

## Run it

Requires Node.js 22.18+ (no `npm install`, no build step, zero network requests):

```sh
node serve.ts
```

Then open `http://localhost:8080` in a desktop browser.

## Build & verify dossier locally

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Architecture (`game/`)

- `game/index.html`, `game/styles.css` — Offline shell, editorial HUD, and World Atlas modal
- `game/src/math.js` — Deterministic PRNG, 2D FBM/ridge noise, Catmull-Rom splines, and matrix math
- `game/src/roads.js` — Spline road & maritime lane graph, spatial index, and Dijkstra route planner
- `game/src/terrain.js` — Multi-biome heightfield, river/bay carving, roadbeds, and biome coloration
- `game/src/landmarks.js` — 7 horizon landmarks, 5 Signal Relays, 8 Supply Relics, 6 Vistas, and props
- `game/src/character.js` — Weighted third-person Courier locomotion, sprinting, jumping, and footsteps
- `game/src/vehicles.js` — 4x4 Trail Rover (suspension lean, drift, boost) and coastal Harbor Skiff
- `game/src/quests.js` — Signal Relay network progression, relic upgrades, and live waypoint routing
- `game/src/world.js` — Fixed-timestep simulation loop, day/time cycle, camera framing, and particles
- `game/src/gl/shaders.js` — Custom WebGL2 GLSL 300 es shaders (sky, terrain, meshes, water, beams, FX)
- `game/src/gl/geometry.js` — Procedural 3D meshes for terrain, draped roads, landmarks, bridge, and rigs
- `game/src/gl/renderer.js` — Zero-dependency WebGL2 renderer with dynamic atmosphere & contact shadows
- `game/src/map.js` — Topographic World Atlas & live minimap baked directly from the 3D terrain & roads
- `game/src/hud.js` — Compass ribbon, objective card, contextual prompt, mode dock, and Atlas sidebar
- `game/src/audio.js` — Procedural Web Audio API soundscape (wind, engine, water wake, footsteps, chimes)
- `game/src/input.js`, `game/src/shots.js`, `game/src/main.js` — Input, deterministic shot staging, and loop

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
