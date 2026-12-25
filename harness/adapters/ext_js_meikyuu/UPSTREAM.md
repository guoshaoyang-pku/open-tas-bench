# Upstream Provenance: `ext_js_meikyuu`

- **Repository**: `https://github.com/johnmorrisdotca/meikyuu`
- **Version**: `3.5.0`
- **Commit**: `f8d26f545b07b25d4fc3bff07c46b4e0dfbb40e5` (`2026-12-24`)
- **License**: MIT (`LICENSE`)
- **Batch**: Batch 44 #1 (previously screened `PASS_CORE`)
- **Engine used (unmodified headless TS)**: `src/index.ts`, `src/solid-entry.ts`, `src/levels.ts`, `src/levels-solid.ts`, `src/levels-solid-shapes.ts` (loaded directly via Node.js v22.24.0 `--experimental-strip-types` — zero `npm install`, zero bundler, zero runtime dependencies).
- **Determinism note**: Zero `Math.random` / clock / DOM usage in `src/` (only a JSDoc comment in `src/random.ts`). Every maze, arrow board, mixed puzzle, and 3D solid surface maze is generated purely deterministically from its seeded recipe code.

## Usage (on `pro5kvrdma2`)

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" \
  nice -n 10 node --experimental-strip-types \
  /dev/shm/meikyuu_work/adapter.mjs \
  /dev/shm/meikyuu_work/meikyuu \
  /dev/shm/meikyuu_work/runs \
  /dev/shm/meikyuu_work/summary.json
```

## Curated Levels (8 Official Levels, 16 Verified Runs)

| Level ID | Kind | Official Code | Cells / Arrows | Rating |
|---|---|---|---:|---:|
| `maze_hex_med` | Flat Maze (Hex) | `hex:15x11:hunt:centre-out:6790` | 165 cells | 43 |
| `maze_circle_med` | Flat Maze (Circle) | `circle:8:kruskal:centre-out:28873` | 187 cells | 37 |
| `maze_square_large` | Flat Maze (Square) | `square:49x31:kruskal:centre-out:30595` | 1,519 cells | 67 |
| `maze_keys_hard` | Flat Maze (Hex, 5 Keys) | `hex:46x83:kruskal:keys-5:47008` | 3,818 cells | 85 |
| `arrows_diamond_med` | Arrow Puzzle (Diamond) | `diamond:14:6:2830` | 43 arrows | 49 |
| `mixed_ring_hard` | Mixed (Locked Arrows + Maze) | `ring:30:9:1276:4\|square:22x22:prim:to-goal:1426` | locked arrows + 484 cells | 73 |
| `solid_icosahedron_large` | 3D Solid Maze (Icosahedron) | `icosahedron:6:hunt:3434934144` | 720 cells | 63 |
| `solid_torus_med` | 3D Solid Maze (Torus) | `torus:10:wilson:3010953223` | 300 cells | 52 |

## Policy Comparison

- **Mazes & 3D Solids (`higher_is_better: false`, metric: `total_cell_steps`)**:
  - `baseline_dfs_explorer`: Deterministic local DFS explorer traversing `maze.links` with backtracking (finishes with BFS tail only if `goal` was already visited/popped before all keys were collected).
  - `tas_exact_optimal_bfs`: Exact shortest-path BFS from `start` to `goal`.
  - `tas_exact_held_karp_keys`: Exact Held-Karp dynamic programming tour over all $2^k \cdot k$ states using all-pairs BFS distances to collect every key and end at `goal`.
- **Arrows (`higher_is_better: false`, metric: `cumulative_blocked_arrow_steps`, 0 mistakes)**:
  - `baseline_lowest_id_free_tap`: Deterministically taps the lowest-ID free arrow.
  - `tas_max_unlock_hint_peel`: Upstream `hintArrow()` selecting the free arrow holding the most remaining arrows back.
- **Mixed (`higher_is_better: false`, metric: `total_maze_steps_plus_arrow_taps`, 0 mistakes)**:
  - `baseline_dfs_plus_lowest_id_tap`: Phase 1 lowest-ID free arrow taps, Phase 2 DFS maze solve to unlock button, Phase 3 lowest-ID free arrow taps.
  - `tas_exact_bfs_plus_max_unlock_peel`: Phase 1 `hintArrow` peel, Phase 2 exact shortest-path BFS maze solve, Phase 3 `hintArrow` peel.
- **Verification**: Every run executes twice from scratch (`build` + `solve` + upstream `pressMaze`/`dragMaze`/`liftMaze` or `tapArrow`/`unlockArrows`) verifying identical `determinism_hash`, `actions_sha256`, `state_sha256`, `solved`, and `final_score`, plus an independent action-by-action replay through the unmodified upstream TS engine.
