# External Smoke Test Batch 30 — PURE TRUE-TAS Candidates

- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, Node v22 at `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node`)
- **Clone root**: `/tmp/open-tas-ext-batch30`
- **Dedup baseline**: `data/games.json` (259 games) + 26 existing `external_smoke_batch*.json` files (391 unique repos)
- **Result**: **4/4 PASS** (all MIT-licensed, zero duplicates, unit tests + production builds verified)

## Ranked Ready-to-Build Candidates

| Rank | Repo | Genre | Lang | Commit SHA | License | Sim Core | RNG/Clock | Smoke Test |
|---|---|---|---|---|---|---|---|---|
| 1 | `sebayaki/roadster` | Racing / stunt-car physics (240 Hz fixed-`dt`) | TS | `8486687c6c88` | MIT | `src/physics/` + `src/tests/sim.ts` | CLEAN (`substep: 1/240`) | 112/112 tests (1.26s), `tsc` + build OK (279ms) |
| 2 | `JotJunior/space-pinball` | Physics/timing arcade (pinball, 0 runtime deps) | TS | `cd39a2fd9e1f` | MIT | `src/physics/` + `src/config/physics.ts` + `src/game/` | 2 `Math.random` lines (`PhysicsEngine.ts:362,372`) | 102/102 tests (456ms exec), `tsc` OK |
| 3 | `donth77/vibez.surf` | Rhythm / spline-track surf arcade | TS | `4dd7af691aef` | MIT | `src/track/`, `src/blocks/`, `src/points/` | CLEAN in sim/track/blocks/points | 20/20 tests (65ms exec), `tsc -b` + build OK (1.15s) |
| 4 | `franzenzenhofer/pong-in-a-favicon` | Physics/timing arcade (minimal Pong, 0 runtime deps) | JS | `86f4968b6f01` | MIT | `src/engine.js` + `src/settings.js` | 2 `Math.random` lines (`engine.js:34,48`) | 18/18 tests (789ms), build OK (87ms) |

## Skipped / Rejected
- **Duplicates**: `matheuscamarques/plataformgame`, `ricardo-foundry/canvas-vampire-survivors`, `aaajiao/Danmaku`, `religa/stepfever`.
- **No license (`lic=NONE`)**: `atxlya/escape-the-college` (`a80bab484960`), `arifism1/crowd-nav-doors` (`98d3742f5de2`), `luyao618/breakout-maker` (`d6f5d0d8a23c`).
- **Large tarball / codeload timeout (~50 KB/s)**: `neha-cz/google-fly-runner` (`93b9a821c964`, 16.5 MB, timed out), `TMHSDigital/GH-Arcade` (`e0d932011289`, 33 MB, timed out), `Horsti95/Flappy-Remix` (`4df97bd27f32`, 64 MB, skipped), `GareBear99/Neolution` (`9970587121ba`, 74 MB, skipped).
- **GitHub REST API rate-limited (not smoke-tested)**: `ghazlabs/sir-flaps-a-lot` (`4e4ae21c70a9`), `BadCodesGG/pixel-forge`, `j-un/asteroid-weave`, `calimero-network/merraria`, `ZoliQua/Arcade-Game-Center`.
