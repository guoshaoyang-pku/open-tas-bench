# Upstream Metadata: `NOSOLUTIONLOVE/Web_Game_06_Tower_Defense`

- **Repository**: https://github.com/NOSOLUTIONLOVE/Web_Game_06_Tower_Defense
- **Commit**: `f2eb082a21bd42ed37794ba6eea766610080f2f9`
- **License**: MIT (`LICENSE`, Copyright (c) 2026 Carl Shen, copied verbatim to `LICENSE.upstream`)
- **Language**: TypeScript (React/Vite/Vitest in `tower-defense/`)
- **Upstream test files discovered**: 7 (`CombatSystem.test.ts`, `EconomySystem.test.ts`, `Enemy.test.ts`, `MapGrid.test.ts`, `PathFinder.test.ts`, `Tower.test.ts`, `WaveSystem.test.ts`)
- **Batch 49 status**: `PASS_WITH_SHIM`
- **Adapter ID**: `ext_js_web_game_td`

## Headless Deterministic Shim Notes

Upstream `tower-defense/src/engine/` separates simulation systems cleanly from `Renderer.ts` and React UI components, but uses:
- `Date.now()` (3 sites: enemy/tower/projectile ID suffixes)
- `performance.now()` (4 sites: RAF loop & FPS counter in `GameEngine.ts`)
- `requestAnimationFrame` / `localStorage` (`ProgressManager`) / `AudioSystem`
- `zod` runtime config validation import in `src/config/index.ts`

`engine.mjs` is a zero-dependency headless ESM shim porting upstream mechanics verbatim at fixed 60 Hz (`FRAMERATE = 60`):
- **Grid**: `16 x 12` cells (`CELL_SIZE = 40`, `640 x 480 px`).
- **Pathfinding**: Direct port of upstream `PathFinder.findPath` (8-directional A* with diagonal corner-cut prevention and octile heuristic, checking `grid.isPassable(cell)` where any non-`'blocked'` cell is passable, matching upstream exactly).
- **Towers** (`src/config/towers.ts`):
  - `archer`: cost 50 (upg 100 / 200), dmg 20/30/40, range 100/120/140, atkSpd 1.0/1.2/1.5, effect `none`
  - `frost`: cost 75 (upg 100 / 200), dmg 10/15/20, range 90/108/126, atkSpd 1.0/1.2/1.5, effect `slow` (0.5/0.4/0.3 for 1000/1500/2000 ms)
  - `cannon`: cost 100 (upg 100 / 200), dmg 30/45/60, range 80/96/112, atkSpd 0.5/0.6/0.75, effect `splash` (radius 50/60/70)
  - Sell refund: `Math.floor(totalInvested * 0.7)`
- **Enemies** (`src/config/enemies.ts`):
  - `normal` (hp 100, spd 60, reward 10), `fast` (hp 60, spd 100, reward 15), `heavy` (hp 300, spd 30, reward 25), `flying` (hp 80, spd 80, reward 20), `boss` (hp 1000, spd 25, reward 100)
- **Wave progression**: Preserves all 5 built-in levels × 10 waves verbatim (`builtinMaps.ts` & `builtinWaves.ts`), plus 1 curated hard variant (`lv5_tight_budget`: Boss Arena with 100 starting gold and 10 starting lives). In `betweenWaves`, `betweenTimer` counts down deterministically so waves advance without stalling.
- **Determinism**: Replaces `Date.now()` with monotonic integer sequence counters (`enemy_1`, `tower_1`, `proj_1`), replaces `performance.now()`/`RAF` with fixed `dt = 1 / 60` (`gameTime = tick / 60`), and seeds solver PRNG via `mulberry32(rng_seed)`.
