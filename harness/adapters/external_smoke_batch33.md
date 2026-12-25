# External Smoke Test Batch 33 — PURE TRUE-TAS Candidates

- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, never touched `pro5kvrdma6`, Node v22 at `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node`, `gcc/g++ 11.4.0`, `cmake=NONE`)
- **Clone root**: `/tmp/open-tas-ext-batch33`
- **Fetch note**: Lightweight `git clone --depth 1` on `MacBook-Pro-3.local` -> tarball `scp` to `pro5kvrdma2` -> Mac temp removed. All installs, tests, builds, and RNG/clock audits ran on `pro5kvrdma2`.
- **Dedup baseline**: `data/games.json` (273 games) + 29 existing `external_smoke_batch*.json` files (673 unique lowercased identifiers)
- **Result**: **5/6 FULL PASS, 1/6 BLOCKED_MISSING_HOST_DEPS** (all 6 MIT-licensed, zero duplicates, no Snake)

## Ranked Candidates

| Rank | Repo | Genre | Lang | Commit SHA | License | Sim Core | RNG/Clock | Smoke Test |
|---|---|---|---|---|---|---|---|---|
| 1 | `adonis-singh/TMNF-C` | Deterministic racing physics (TrackMania Forever) | C | `eb6be045970e` | MIT | `src/*.c` (`physics`, `collision`, `hms_dyna`, `gm`) | CLEAN in `src/` (0 RNG/clock/DOM calls; bit-exact FP flags) | **PASS** — 29/29 `.c` objects compiled via `gcc`, `physics_smoke` + `vehicle_{compute,curve,aux}_smoke` + `x87_fp_identity` (4,194,304 sqrt samples) exit 0 |
| 2 | `VictorZakharov/supaplex-deepseek-v4-f` | Puzzle-action (deterministic Supaplex clone) | TS | `d8ddeb630ecc` | MIT | `src/core/` (`engine`, `game`, `grid`, `input`, `level`, `tiles`) | CLEAN in `src/core/` (0 RNG/clock/DOM calls; 0 runtime deps) | **PASS** — `npm install` (pnpm lock), 5/5 files, 36/36 tests (2s), webpack 5 build OK (1.22s) |
| 3 | `mbutler/pirate-cup` | Racing (seeded track graph + AI simulation) | TS | `989fb7bbd40c` | MIT | `src/core/` (`actions`, `ai`, `engine`, `rng`, `rules`, `state`, `track`) | CLEAN gameplay (`Date.now()` only for `elapsedMs` telemetry in `ai/simulate.ts`) | **PASS** — `npm ci`, 17/17 files, 112/112 tests (4s), build OK (8s) |
| 4 | `Jeevan-0508/ruleshift` | Puzzle-action (deterministic event log + rule inference) | TS | `d72a59f88e25` | MIT | `src/engine/` (`replay`, `ruleEngine`, `seededRandom`, `validator`, `inferenceEngine`) | MOSTLY CLEAN (injectable `Date.now()`/`new Date()` defaults; UI timers in `gameStore.ts`) | **PASS** — `npm install` (bun lock), 7/7 files, 27/27 tests (1s), `tsc -b` + build OK (125ms) |
| 5 | `zhangxiaohe-2016/pocket-turbo-kingdom` | 3D arcade racing (RC toy car, Rapier3D + Three.js) | TS | `f1dadd1434cf` | MIT | `src/core/FixedStep.ts`, `src/core/Game.ts` | PARTIAL (`FixedStep.ts` clean; `Game.ts` wraps Three.js + DOM + `rAF` + `performance.now()`) | **PASS** — `npm ci`, 6/6 files, 29/29 tests (7s), `tsc` + build OK (1.09s) |
| 6 | `hamzafaisalahmed/Rapid_Racing` | 2D top-down racing (physics + AI opponents) | C++17 | `0e042cc91b29` | MIT | `src/{Car,CollisionHandler,WaypointHandler,AIController}.cpp` | COUPLED (`std::random_device`/`std::srand(std::time(0))` in `Game.cpp`; SFML in core headers) | **BLOCKED_MISSING_HOST_DEPS** — missing `cmake`, `SFML/Graphics.hpp`, `Catch2` |

## Notes
- `adonis-singh/TMNF-C`: `crt_math_test` failed compilation due to missing `MAP_ANONYMOUS` feature-test macro; `collision_acceleration` requires a `TRACK` CLI argument.
- Skipped as duplicates of existing `games.json` / batches 2–32: `ishanmanjrekar/topdown-2d-car-engine`, `religa/stepfever`, `JotJunior/space-pinball`, `xnt/luna-adventures`, `phaethix/polished-arcade-shooter`, `Guisardo/arkanoid-multiplayer`, `BadCodesGG/pixel-forge`, `mattias800/pocket-peak`, `donth77/vibez.surf`.
- Clone failed: `celaldrg/space-shooter` (`Repository not found`).
