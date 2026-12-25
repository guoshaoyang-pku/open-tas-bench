# ext_js_alvenze_sokoban

Adapter for [`alvenze/sokoban-solver`](https://github.com/alvenze/sokoban-solver) (Batch 47 `PASS_WITH_SHIM`).

## Upstream Metadata
- **Repo**: `alvenze/sokoban-solver`
- **Commit SHA**: `8cd7dc33550be020dc91b0746a63506722f42417` (`8cd7dc3355`)
- **License**: MIT (`LICENSE.upstream` bundled verbatim)
- **Language / Runtime**: TypeScript, zero dependencies, Node.js v22.24.0 (`--experimental-strip-types`)
- **RNG / Clock coupling**: Zero (`0 Math.random`, `0 Date.now`)
- **Shim**: `upstream_main.ts` reads XSB instances from `MAKEFUN_INPUT_DIR` (default `/input`) and writes solutions to `MAKEFUN_OUTPUT_DIR` (default `/output`). `adapter.mjs:runUpstreamAlvenzeShim()` provides a clean env-dir CLI shim that materializes `level.txt` directories and executes unmodified `upstream_main.ts`.

## Files
- `upstream_main.ts` — unmodified copy of upstream `main.ts` (MIT)
- `LICENSE.upstream` — upstream MIT license
- `adapter.mjs` — exact upstream XSB parser/replay engine, canonical SHA-256 hashing, double-run verifier, and env-dir CLI shim
- `solver.mjs` — exact move-optimal push-macro A* TAS solver (`weight=1`, admissible pull-distance lower bound, exact player position state key)
- `levels.mjs` — 7 curated XSB Sokoban levels (easy → hard; includes 1-room, 2-room, and 3-room hallway decomposition cases plus detour and 4-box cross-vault puzzles)
- `cli.mjs` — benchmark & replay generator writing canonical open-tas-bench replay JSONs (`metric_label`, `extra.solved`, `determinism_hash`, `actions_sha256`, `state_sha256`)

## Agents Benchmarked
- `baseline_alvenze_push_optimal` — unmodified upstream `alvenze/sokoban-solver/main.ts` via env-dir CLI shim (optimizes pushes, not total moves)
- `tas_astar_move_optimal` — exact move-optimal push-macro A* (`w=1`, proves minimum total player moves)

## Reproduce
```bash
node cli.mjs /path/to/out /path/to/work_dir
```
