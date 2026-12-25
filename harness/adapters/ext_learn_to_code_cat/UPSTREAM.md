# `ext_learn_to_code_cat` — Headless Deterministic Adapter for `js13kGames/learn-to-code-cat`

- **Upstream repo**: https://github.com/js13kGames/learn-to-code-cat
- **License**: MIT (`LICENSE`, Copyright (c) 2021 Frank Force; includes Box2D zlib notice though Box2D is unused by runtime `index.html`)
- **Pinned commit**: `ce49bf0b2c727d2a372c2be389851c90ccc1350a`
- **Default clone path**: `/tmp/open-tas-ext-batch8/learn-to-code-cat`
- **Simulation step**: Discrete `tick_rate_hz = 2` Hz (`dt = 0.5s`, exact match to `CatScript.commandDelay = 0.5`)
- **RNG & Clock**: Deterministic Mulberry32-seeded `Math.random()` + fixed-epoch `Date.now()` (`1700000000000`, incremented per action); `requestAnimationFrame` manually stepped
- **Seed sensitivity**: Confirmed — `seed = 42` spawns cat at `(45, 45)` facing right (`dir = 1`), `seed = 99` spawns facing left (`dir = 3`); `uiManager.placeBlockOnMap` also calls `Date.now()` and `Math.random()` for `user_*` block IDs
- **Runtime**: Pure Node.js `vm` with minimal Canvas 2D / DOM / `Image` stubs (zero external npm dependencies)

## Upstream Files Loaded Verbatim

Loaded from `/tmp/open-tas-ext-batch8/learn-to-code-cat/` without modifying any upstream file on disk:

1. `grid.js` (`50x50` tile grid, `tileSize = 32`)
2. `blockade.js` (`Blockade`, `createBlockade`, global `blockades[]`)
3. `cat.js` (`Cat`, `CatScript`, `CatManager`, `collision_smart` mode)
4. `levels.js` (`LevelManager`, 1 level: `l1` — *Cat Navigation Challenge*, 27 buildings/smokestacks, 2 parks, goal at `(2, 2)`, cat spawn at `(45, 45)`)
5. `ui.js` (`UIManager`, `simpleBlockType = { id: 'building', gridWidth: 1, gridHeight: 1 }`, `placeBlockOnMap`)
6. `game.js` (`init`, `update`, `gameState`, `goalPosition`)

## Notable Unmodified Upstream Mechanics

- **`Cat.turnRight()` turns counter-clockwise**: `(this.direction + 3) % 4` (`up -> left -> down -> right -> up`) when hitting a `user_*` block.
- **Static building collision reverses direction**: `(this.direction + 2) % 4` (`180°`).
- **Dual update quirk**: `CatManager.update(dt)` runs both `this.script.update(dt, cat)` and `cat.update(dt)` while `cat.isIdle === false`, so the cat's background AI timer (`moveDelay = 1.0–3.0s`, `curiosity`, `laziness`) occasionally triggers extra steps or random direction changes on top of `CatScript`. A naive static pre-planned Dijkstra layout fails when background AI turns the cat off-path (e.g., exiting at `(50, 23)` on `seed = 42`), so the clearing agent uses closed-loop BFS steering.

## Action Encoding

Each entry in `actions[]` is one discrete command:

- `START_GAME`: sets `uiManager.gameState = 'playing'` and runs `update(0)` to spawn the cat
- `PLACE:x,y`: calls `uiManager.placeBlockOnMap(uiManager.simpleBlockType, x, y)` to place a `1x1` `user_*` block
- `START_CAT`: calls `catManager.startEducationalLevel()` to start `CatScript`
- `STEP`: calls `update(0.5)` (`CatScript.commandDelay = 0.5s`)

## Scoring

- `metric_label`: `puzzle_score` (`higher_is_better: true`)
- Cleared (`levelComplete === true`): `1000 - 10 * user_blocks_placed - steps_executed`
- Unsolved: `max(0, start_manhattan_dist - min_manhattan_dist)`

## Verified Double-Run Results (`l1`, `seed = 42`, `2` Hz)

- `baseline_noop` (`submissions/runs/ext_learn_to_code_cat_l1_baseline_noop_seed42.json`): `solved = false`, `game_over = true` (`"Cat went off the screen!"`), `0` blocks, `5` steps, `cat_end = [50, 45, 1]`, `final_score = 0`, `sha256:0889aa072167dff59ed9f8228fd8a45ed757e3afb8c2652fcc4b4f09d00e3b5f` (`verified_double_run = true`)
- `reactive_bfs_block_solver` (`submissions/runs/ext_learn_to_code_cat_l1_reactive_bfs_block_solver_seed42.json`): `solved = true`, `game_over = false`, `5` user blocks, `79` steps, `cat_end = [2, 2, 2]`, `final_score = 871`, `sha256:eb9a7912be657e4c5001b335405b3fbc6ec04521c579a1dfb22a4ef294599af3` (`verified_double_run = true`)

## Reproduce

```bash
node harness/adapters/ext_learn_to_code_cat/run_and_verify.js
python3 scripts/validate_submission.py
```
