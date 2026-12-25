# External Smoke Test — Batch 35 (PURE TRUE-TAS)

- **Generated**: `2026-12-25T18:52:00Z`
- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, never touched `pro5kvrdma6`)
- **Node**: `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node` (v22.24.0)
- **Fetch flow**: Lightweight `git clone --depth 1` on `MacBook-Pro-3.local` → slim tarball (9.3M, excluding `.git`, `node_modules`, `shots`, `*.mp4`, `*.mov`) `scp` to `pro5kvrdma2:/tmp/open-tas-ext-batch35` → Mac temp deleted.
- **Dedup baseline**: Checked against `data/games.json` (285 entries) and 31 prior `external_smoke_batch*.json` files (807 unique identifiers). Strictly excluded Snake.

## Ranked Summary

| Rank | Repo | Genre | License | HEAD SHA | Smoke | Tests | Build | RNG/Clock Audit |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `BadCodesGG/pixel-forge` | Precision 2D platformer engine | MIT | `c657f9c5` | **PASS** | 525/525 (30 files, 981ms) | `typecheck:engine` + `next build` (0) | **CLEAN** in `src/engine/` (fixed-point 1/4096 px, seeded PRNG, zero DOM/float/clock; 12 hits all in host/persistence/UI) |
| 2 | `Sunwood-ai-labs/jev-flight-combat` | 3D arcade flight combat | MIT | `1abc9449` | **PASS** | 18/18 (618ms) | `tsc --noEmit && vite build` (0, 798ms) | **CLEAN** in sim (`src/simulation.ts`, 0 `Math.random`, 8 hits all in `main.ts`/diagnostics) |
| 3 | `depixeled-chris/gta7` | 3D arcade driving/vehicle physics | MIT | `bd5ee61a` | **PASS** | 164/164 (17 files) | `tsc --noEmit && vite build` (0, 1.20s) | Decoupled sim (`src/vehicles/`, `src/core/rng.ts`); 46 hits in audio/smoke/UI/rAF |
| 4 | `ZoliQua/Arcade-Game-Center` | Multi-game arcade suite (21 games; exclude `snake`) | MIT | `a5d01e45` | **PASS** | 2,792/2,792 (330 files, 30.04s) | `npm run build` (0, 3.41s) | 484 hits mostly in `packages/kit` stats/session/hooks; audit individual target app (`pacman`, `breakout`, `invaders`, `tetris`) |
| 5 | `davidgtonge/redux-tetris` | Pure Redux/Ramda Tetris | MIT | `c55c6c84` | **PASS** | 36/36 (4 files, 431ms) | `tsc -b && vite build` (0, 196ms) | **1 hit** (`src/tetris/tetris.ts:34` `Math.random()`), trivial to seed |
| 6 | `dante01yoon/codex-3d-racing-game-new` | 3D arcade racing prototype | MIT | `14ffe692` | **PASS (no test script)** | — | `tsc && vite build` (0, 921ms) | 7 hits (3 prop rotations/offsets, 1 AI `jitterPhase`, 3 `core/Loop.ts`) |

## Excluded During Discovery
- `hardikkaurani/N8-Lightning` — no top-level `LICENSE` file.
- `receptron/MulmoGames` — no top-level `LICENSE` file.
- `craigoley/neon-drift`, `ishanmanjrekar/topdown-2d-car-engine`, `phaethix/polished-arcade-shooter`, `Minjia-Hu/retro-arcade`, `religa/stepfever`, `hayato-kishikawa/3d-shooting-game`, `stevederico/rockstar-hero`, `OBdangshang07/Opus5_rhythm_game`, `abhas9/neon-roads`, `mattias800/pocket-peak`, `okamyuji/space-invaders` — already present in `games.json` or prior batches.
