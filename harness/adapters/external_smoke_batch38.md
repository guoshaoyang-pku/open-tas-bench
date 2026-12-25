# External Smoke Test — Batch 38

- **Generated**: `2026-12-25T19:51:30Z`
- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, never touched `pro5kvrdma6`)
- **Toolchain**: Node `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node` (`v22.24.0`), `g++`/`gcc 11.4.0`, `Python 3.10.12` (no `cmake`/`cargo`/`pytest` on host)
- **Fetch flow**: Lightweight `git clone --depth 1 --single-branch` on `MacBook-Pro-3.local` → slim tarball (21M, excluding `.git`, `node_modules`, `*.mp4`, `*.mov`, `*.avi`, `*.webm`) `scp` to `pro5kvrdma2:/tmp/open-tas-ext-batch38` → Mac temp dir and tarball deleted immediately. Also completed pending Batch 37 checks for `andymai/ecsia` and `braedonsaunders/parlour` already staged under `pro5kvrdma2:/tmp/open-tas-ext-batch37/`.
- **Dedup baseline**: Checked against `data/games.json` (305 entries) and 34 prior `external_smoke_batch*.json` files (402 unique GitHub `owner/repo` pairs). Strictly excluded Snake.

## Passing Candidates

| Rank | Repo | Commit | License | Language | Genre | Tests / Smoke | Build / Bundle | Determinism Audit Notes |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `andymai/ecsia` | `66c01811` | MIT | TypeScript | Deterministic ECS + Echo Survivors demo *(B37 deferred)* | **1,461 passed, 0 failed, 5 skipped** (195/196 files, 11.92s) | `tsc -b` (exit 0) | **CLEAN**: 4 grep hits in `packages/core/src/`; no unseeded RNG in step loop |
| 2 | `braedonsaunders/parlour` | `e0e38e96` | MIT | TypeScript | Deterministic card-game engine (23 games) *(B37 deferred)* | **1,406 passed, 0 failed, 17 skipped** (24/24 pkgs, 85.87s) | N/A (`vitest` per pkg) | **CLEAN**: **0** real RNG/clock hits in `packages/engine/src/` (uses `pure-rand`) |
| 3 | `eozgit/footballsim` | `ea35bbd3` | MIT | TypeScript | Headless football match simulation engine | **563 passed, 0 failed, 2 skipped** (16/16 files, 1.01s) | N/A (`vitest` only) | **CLEAN**: 1 seedable `matchRNG` default (`src/lib/common.ts:9`); 0 DOM/clock hits |
| 4 | `masabinhok/lettermancer` | `77462744` | MIT | TypeScript | Typing roguelike (seed+action replay engine) | **94/94** in `packages/engine` (8/8 files, 1.70s; 1 transform error in `apps/web/.../snapshot.test.ts`) | `tsc -p packages/engine` (0) + `esbuild --platform=neutral` (232.8kb, 8ms) | **CLEAN**: **0** RNG/clock/DOM hits across all of `packages/` |
| 5 | `forbiddenlink/briarwake` | `c47bf1cc` | MIT | TypeScript | Apeiron / Breakout remake (`rootwyrm`, fixed-timestep) | **115 passed, 0 failed, 2 skipped** (27/28 files, 28.80s) | `tsc --noEmit` (exit 0) | **AUDIT**: 71 hits in `src/game/` (injectable `rand` in `PowerUp`/`UFO`; DOM/RAF in FX/Engine) |
| 6 | `hakan-gecili/pacman-arena` | `93ab708d` | MIT | Python | Headless seeded Pac-Man arena | **200-step double-run exact-eq PASS** (`tick=115, score=50, pellets=5, lives=0, pac=(6,7), done=True`) | Zero-dep Python 3.10.12 | **CLEAN**: per-game `random.Random(seed)` (`pacman_arena/game.py:95`) |

## Excluded During Screening
- `mattcone/air-honcho` (`19210f35`, MIT, TS) — requires Node `>= 23` (vitest hangs under host `v22.24.0`) and `tsc --noEmit` fails on missing build-time `src/data/world-110m.geo.json`. (`src/sim/` itself is pure with 0 `Math.random` hits.)
- `EyalShahaf/SkyRoadsDuplicate` (`ab0de40d`, MIT, C++20) — `sim/Level.hpp:3` includes `<raylib.h>` (not installed on `pro5kvrdma2`); compile exited 2.
- `mmank/jimbot-sim` (`d9cf8240`, MIT, Python) — requires `lupa` (`luajit21`) to import headless Balatro runtime.
- `OmriL997/RenderLoopLab` (`552c526d`, MIT, C++) — game-loop lab requiring `glm/glm.hpp`.
- `sv-tmueller/pitfall` (`7b562e2f`) — non-permissive license (`All rights reserved`).
- `killian01/claude-of-legends` — shallow clone exceeded 144M (host `/tmp` had 6.1G free).
- Duplicates skipped prior to clone: `tombackert/ninja-game`, `Mansour-ElCheikh/StarDefender-Alpha`, `petsto/towerclaudefence`, `phaethix/polished-arcade-shooter`.
