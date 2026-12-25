# Upstream Metadata: `noiron/tower-defense-js`

- **Repository**: https://github.com/noiron/tower-defense-js
- **Commit**: `b70ccbbb618a46b796d2a89ea92c4e1e4c28b0c0`
- **License**: MIT (`LICENSE`, copied verbatim to `LICENSE.upstream`)
- **Language**: TypeScript + JavaScript (Webpack/Babel/Mocha)
- **Upstream test files discovered**: 3 (`test/babel-register.js`, `test/BreadthFirstSearch.test.js`, `test/EntityCollection.test.js`)
- **Batch 48 status**: `PASS_WITH_SHIM`
- **Adapter ID**: `ext_js_tower_defense_js`

## Headless Deterministic Shim Notes

Upstream `src/Game.ts` couples rendering (`document.getElementById('drawing')`, `CanvasRenderingContext2D`), wall-clock timing (`Date.now()` / `new Date().getTime()`), and unseeded `Math.random()` directly into game loop and entity classes.

`engine.mjs` provides a zero-dependency headless ESM shim preserving upstream mechanics at fixed 60 Hz (`FRAMERATE = 60`):
- Grid: `15 x 11` cells (`GRID_SIZE = 50`, `OFFSET_X = 25`, `OFFSET_Y = 50`, `800 x 650`).
- BFS pathfinding: direct port of upstream `src/utils/BreadthFirstSearch.js` (`Graph` neighbor order `[x+1,y],[x,y-1],[x-1,y],[x,y+1]`, `BreadthFirstSearch`, `findPath`), including upstream `checkPath` blocking prevention for both start-to-end and every live enemy.
- Enemy wave configs: upstream `src/Wave.ts` (`a`: r=10, spd=1, hp=20; `b`: r=8, spd=1.5, hp=16; `c`: r=6, spd=2, hp=12; default `{a:10,b:5,c:10}`, `value=20`, `damage=5`).
- Tower stats & costs: upstream `src/constants.ts` and `src/entities/towers/*.ts`:
  - `BULLET`: cost 200, range 150 (3 cells), damage 5, interval 30 ticks (500 ms), `CircleBullet` speed 5, kill score +100
  - `LASER`: cost 200, range 200 (4 cells), damage 0.1/tick, hitscan, kill score +100
  - `FIRE`: cost 400, range 150 (3 cells), damage 0.05/tick AoE (`FireZone` life 300 ticks, expands 20->150 over 100 ticks), kill score +1
  - `SLOW`: cost 600, range 125 (2.5 cells), `SlowField` life 300 ticks, deceleration 0.35 for 10 ticks
  - `BLOCK`: cost 50, impassable maze wall
- Upgrade cost: uses `BaseTower.upgradeCost = cost * 0.6` (upstream `Game.ts:upgradeTower` left charging as a `TODO`; enforcing `BaseTower.upgradeCost` keeps strategy non-saturated). Up to level 4 (`range *= 1.25`, `damage *= 1.5`).
- Determinism: replaces `Math.random()` with seeded `mulberry32(rng_seed)` and replaces `Date.now()` with monotonic `tick * (1000 / 60)`.
- Upstream `orbit[1..3]` and `MAP_SETTING[3]` are preserved verbatim in `scenarios.mjs`, alongside 3 harder curated scenarios (`stage1_tight_budget`, `stage3_gauntlet`, `maze_blitz`).
