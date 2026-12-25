# External Smoke Test Batch 29 — PURE TRUE-TAS Candidates

- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, Node v22 at `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node`)
- **Clone root**: `/tmp/open-tas-ext-batch29`
- **Dedup baseline**: `data/games.json` (254 games) + 24 existing `external_smoke_batch*.json` files (666 seen entries)
- **Result**: **6/6 PASS**, all MIT-licensed, zero duplicates, clean RNG/clock in simulation cores.

## Ranked Ready-to-Build Candidates

| Rank | Repo | Genre | Lang | Commit SHA | License | Sim Core | RNG/Clock | Smoke Test |
|---|---|---|---|---|---|---|---|---|
| 1 | `cschweda/slotcarsim` | Racing / slot-car (120 Hz fixed-`dt`) | TS | `a92a13b83783` | MIT | `src/sim/` + `src/game/replay.ts` | CLEAN (`purity.test.ts`) | 549/549 tests (1.45s), build OK |
| 2 | `Guisardo/arkanoid-multiplayer` | Physics/timing arcade (Arkanoid, 60 Hz) | TS | `d10b0dee708a` | MIT | `src/sim/` (`roundSim.ts`, `collision.ts`, `boss.ts`) | CLEAN (seeded LCG) | 2,024/2,024 tests (46.36s) |
| 3 | `ZoliQua/Space-Invaders-Game` | Shmup / pixel-exact arcade (60 Hz) | TS | `747c27359380` | MIT | `src/logic/` (`game.ts`, `rng.ts`, `bunkers.ts`) | CLEAN | 87/87 tests (2.49s), build OK |
| 4 | `fazal305/raceforge` | Racing / drift arcade | JS | `6a8a74989115` | MIT | `src/game/` (`physics.js`, `collision.js`, `opponentAI.js`) | CLEAN | 44/44 tests (0.79s), build OK |
| 5 | `m2-md/canvas-side-scroller-from-scratch` | Precision platformer / 2D side-scroller | TS | `2186b9f4a02c` | MIT | `src/logic.ts` + `src/engine/` (0 runtime deps) | CLEAN | 18/18 tests (1.16s), build OK |
| 6 | `ishanmanjrekar/topdown-2d-car-engine` | Racing / drift 2D vehicle physics | TS | `6e0abd3895b7` | MIT | `src/engine/CarPhysics.ts`, `Track.ts` | CLEAN (FX-only RNG) | 15/15 tests (0.22s), tsc + build OK |

## Skipped / Rejected
- `moinsen-dev/blockris` (`a0b0de8b6a44`) — no `LICENSE` file (`lic=NONE`).
- `manuel-palacio/brickstorm` (`90673e144734`) — no `LICENSE` file (`lic=NONE`).
- `NyuxRGB/Touhou-Tales-of-Danmaku` (`166d57edb42e`) — MIT, but tarball download timed out (curl exit 28).
- `Minjia-Hu/retro-arcade` (`48894f3846a0`) — MIT, initial tarball truncated; retry skipped due to tool URL policy.
