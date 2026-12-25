# ext_js_sokobun

Adapter for [`MewesK/sokobun`](https://github.com/MewesK/sokobun) (Batch 48 `PASS_WITH_SHIM`).

## Upstream Metadata
- **Repo**: `MewesK/sokobun`
- **Commit SHA**: `5962930bbbd5e400bb212df788389d1718d5fe44` (`5962930bbb`)
- **License**: MIT (`LICENSE.upstream` bundled verbatim)
- **Language / Runtime**: TypeScript (headless JS shim, zero runtime dependencies, Node.js v22.24.0)
- **RNG / Clock coupling**: Low upstream (`1 Math.random`, `2 Date.now` in renderer/game loop); **zero** in headless puzzle state transition shim
- **Shim**: `adapter.mjs` faithfully replicates `src/engine/level/LevelParser.ts` (scanline floor flood-fill, wall removal, empty row/column trimming, 1-tile void border) and `src/engine/level/Level.ts` (`controlDirection` + `update` win condition) without Webpack/Babel/Canvas DOM coupling.

## Files
- `LICENSE.upstream` — upstream MIT license
- `adapter.mjs` — faithful headless `LevelParser` + `Level` replay engine, canonical SHA-256 hashing, double-run verifier
- `levels.mjs` — 7 curated Sokoban levels across difficulties (4 exact upstream levels from `src/levels/{1,3,Original}.txt` + 3 compact tactical puzzles)
- `solver.mjs` — greedy best-first push-macro baseline vs move-optimal A* (`w=1`, Hungarian pull-distance lower bound, 2x2 deadlock pruning, exact player-cell deduplication, `w=2` fallback if budget exceeded)
- `cli.mjs` — benchmark & replay generator writing canonical open-tas-bench replay JSONs (`metric_label`, `extra.solved`, `determinism_hash`, `actions_sha256`, `state_sha256`)

## Agents Benchmarked
- `baseline_greedy_push_bfs` — greedy best-first push-macro solver using nearest pull-distance heuristic
- `tas_astar_move_optimal` — exact move-optimal push-macro A* (`w=1`, Hungarian bipartite matching pull-distance lower bound; `w=2` fallback on hard levels)

## Reproduce
```bash
node cli.mjs /path/to/out
```
