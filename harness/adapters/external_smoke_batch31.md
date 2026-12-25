# External Smoke Test Batch 31 — PURE TRUE-TAS Candidates

- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, Node v22 at `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node`, `g++ 11.4.0`)
- **Clone root**: `/tmp/open-tas-ext-batch31`
- **Dedup baseline**: `data/games.json` (265 games) + 27 existing `external_smoke_batch*.json` files (337 unique GitHub URLs)
- **Result**: **5/6 FULL PASS + 1/6 MODEL BUILD PASS** (all MIT-licensed, zero duplicates, no Snake)

## Ranked Ready-to-Build Candidates

| Rank | Repo | Genre | Lang | Commit SHA | License | Sim Core | RNG/Clock | Smoke Test |
|---|---|---|---|---|---|---|---|---|
| 1 | `craigoley/neon-drift` | Racing / drift (synthwave endless racer) | TS | `ee932cbcdd71` | MIT | `src/game/` (`Replay.ts`, `Bot.ts`, `GameState.ts`, `Road.ts`, `Scoring.ts`, `Powerups.ts`) | CLEAN in `src/game/` (0 RNG/clock calls) | 90/90 files, 769/769 tests (6.94s), `tsc` + build OK (276ms) |
| 2 | `mattias800/pocket-peak` | 3D precision platformer (120 Hz fixed-`dt`) | TS | `0a2737c12a6f` | MIT | `src/physics.ts` + `src/level.ts` | CLEAN in physics/level (FX RNG only in `src/game.ts:356-364`) | 1/1 file, 7/7 tests (195ms), `tsc` + build OK (868ms) |
| 3 | `Minjia-Hu/retro-arcade` | Physics/timing & puzzle-action (Breakout, Tetris, Flappy; **exclude Snake**) | TS | `48894f3846a0` | MIT | `src/games/{breakout,tetris,flappy}/logic.ts` | CLEAN (injectable `rand`, `dt`-driven `tick()`, 0 DOM) | 22/22 files, 269/269 tests (750ms), build OK (125ms) |
| 4 | `okamyuji/space-invaders` | Shmup / timing arcade (Space Invaders, 0 runtime deps) | TS | `5a6993232cca` | MIT | `src/core/` + `src/entities/` | CLEAN in core/entities (`performance.now` only in `src/main.ts:41`) | 9/9 files, 72/72 tests (285ms), `tsc --noEmit` OK |
| 5 | `hayato-kishikawa/3d-shooting-game` | 3D shmup / boss-rush shooter | TS | `a9ecec65293e` | MIT | `src/core/` (`Boss`, `Bullet`, `Collision`, `Enemy`, `Player`, `PartsManager`) | 3 `Math.random` lines (`Enemy.ts:20,46,203`) | 6/6 files, 66/66 tests (357ms), `tsc` + build OK (810ms) |
| 6 | `CrazyFox04/Tetris-cpp` | Puzzle-action (C++20 Tetris model, Qt-free) | C++20 | `2e0417a30dad` | MIT | `src/model/` + `src/tools/` | `std::random_device` in `Bag.cpp:52-53`, `Board.cpp:36-37` | PARTIAL_PASS: `cmake` absent; 11/11 `.cpp` compiled via `g++ -std=c++20 -O2` (0 warnings) |

## Skipped / Rejected
- **Duplicates**: `phaethix/polished-arcade-shooter`, `pacphi/neon-drift`, `Guisardo/arkanoid-multiplayer`, `OBdangshang07/Opus5_rhythm_game`.
- **Previously skipped in Batch 30 (kept Batch 31 strictly fresh)**: `BadCodesGG/pixel-forge`, `j-un/asteroid-weave`.
- **No license (`lic=NONE`)**: `felixcool200/tetris` (`5ee7576ea105`).
- **Smoke FAIL / React-coupled logic**: `conrad1451/arcademaster` (`71bc3663b992`, `rc=1`, Tetris/PingPong inside `.tsx` components).
