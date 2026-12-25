# External Smoke Test — Batch 37

- **Generated**: `2026-12-25T19:35:00Z`
- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, never touched `pro5kvrdma6`)
- **Toolchain**: Node `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node` (`v22.24.0`), `g++`/`gcc 11.4.0`, `make`, `Python 3.10.12` (no `cmake`/`cargo` on host)
- **Fetch flow**: Lightweight `git clone --depth 1` on `MacBook-Pro-3.local` → slim tarball (77M, excluding `.git`, `node_modules`, `*.mp4`, `*.mov`, `*.avi`, `simonw__battledrones/art`, `simonw__battledrones/progress-shots`, `simonw__battledrones/public/assets`) `scp` to `pro5kvrdma2:/tmp/open-tas-ext-batch37` → Mac temp deleted immediately.
- **Dedup baseline**: Checked against `data/games.json` (298 entries) and prior `external_smoke_batch*.json` files (374 unique GitHub `owner/repo` pairs). Zero collision with Wave 24 additions. Strictly excluded Snake.

## Passing Candidates

| Rank | Repo | Commit | License | Language | Genre | Tests / Smoke | Build | Determinism Audit Notes |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `Bharath2/fx2d-physics-engine` | `5aa472d9` | BSD-3-Clause | C++20 | 2D rigid-body physics engine (SAT, XPBD, motorized joints, CCD, headless) | **600-frame double-run `memcmp` bit-identical PASS** (`box=(4.54618,1.49992)`, `ball=(6.90664,1.4498)`) | 8/8 core `.cpp` via `g++ -std=c++20 -O2` (0 errors, no `cmake`) | **CLEAN**: **0** RNG/clock hits in `src/` (1 repo-wide); pure fixed-timestep C++20 solver |
| 2 | `ErikHellman/Fimbulvetr` | `6e2b2d46` | MIT | TypeScript | Top-down Norse action-adventure (v1.0.0, 8 regions, 8 dungeons, seasons, solver) | **4,898/4,898** (314/314 files, 104.15s) | `typecheck && build` (0, 20s) | **CLEAN**: **0** RNG/clock hits in `src/core/` (enforced by `tsconfig.pure.json` & eslint boundaries) |
| 3 | `OMerkel/pebble_blaster` | `647df998` | MIT | C++20 | Arcade fixed-shooter / asteroids-style shmup | **600-frame double-run exact-equality PASS** (`seed=42`, `score=880`, `wave=1`, `rocks=9`) | `src/core.cpp` via `g++ -std=c++20 -O2` (0 errors, 2 narrowing warnings) | **CLEAN**: **0** RNG/clock hits in `core.hpp`/`core.cpp`; seeded `mt19937` passed to `Game(seed)` |
| 4 | `ersingvn/ludra` | `2787bb9a` | MIT | TypeScript | Deterministic Rapier game engine + headless CLI & 5 examples (`clockwork-keep`, `coin-climb`, `key-quest`, `moonlit-shrine`, `slime-valley`) | **709 passed, 0 failed, 10 skipped** (186 suites, 29.67s) | `tsc -b` (0, 5s) | **CLEAN** in sim core (`world.seed` RNG); 11 hits in `packages/core/src/` are `browser.ts`/`audio.ts`/comments |
| 5 | `simonw/battledrones` | `ca4f13b3` | Apache-2.0 | TypeScript | Web RTS (10 Hz fixed tick, AI commander, fog-of-war, replayable battles) | **1,566/1,568** (78/79 files, 88.50s; 2 fails in `portraits.test.ts` due to excluded `public/assets`) | `tsc --noEmit` (0, 12.02s; vite build needs `public/assets`) | **CLEAN** in step loop (`src/sim/rand.ts` hash); 2 optional non-step defaults (`commander.ts:260`, `mapgen.ts:81`) |
| 6 | `Jeevan-0508/ruleshift` | `d72a59f8` | MIT | TypeScript | Rule-discovery grid puzzle (`mulberry32`, `replayRun()`) | **27/27** (7/7 files, 489ms) | `tsc -b && vite build` (0, 160ms) | **CLEAN**: **0** `Math.random` in `src/engine/`; 7 hits are `Date.now()`/`new Date()` UI timer/dailySeed defaults |
| 7 | `mdkess/claude-game` | `8b02fe3d` | MIT | TypeScript | Tower defense with decoupled `GameCore` & `HeadlessGame.ts` | **50/51** (3/4 files, 1.20s; 1 `warnSpy` assertion mismatch in `GameCore.test.ts:81`) | N/A (Next.js app) | **CLEAN** in `src/simulator/` (0 hits); 37 hits in `src/game/` require audit when adapting |

## Pending / Deferred (Fetched, Audit Complete, Full Suite Not Yet Finished)
- `andymai/ecsia` (`66c01811`, MIT, TypeScript) — deterministic ECS with byte-for-byte replay & Echo Survivors demo; **0** RNG/clock hits in `packages/core/src/`; `pnpm install` passed (10.4s, pnpm v11.2.2), full `vitest` suite still running at report finalization.
- `braedonsaunders/parlour` (`e0e38e96`, MIT, TypeScript) — deterministic card-game engine (22 game packages); **0** actual RNG/clock hits in `packages/engine/src/` (2 grep hits are eslint purity comments); queued behind `ecsia`.

## Excluded During Screening
- `openfrontio/OpenFrontIO` — skipped during fetch (no top-level `LICENSE` file verified).
- `cschweda/slotcarsim` — already present in `data/games.json` or prior batch JSONs.
