# External Smoke Test Batch 32 — PURE TRUE-TAS Candidates

- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, Node v22 at `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node`, `g++ 11.4.0`, `cmake=NONE`)
- **Clone root**: `/tmp/open-tas-ext-batch32`
- **Fetch note**: Option 1 — lightweight `git clone --depth 1` on `MacBook-Pro-3.local` -> tarball `scp` to `pro5kvrdma2` -> Mac temp removed (`pro5kvrdma2` GitHub `curl` timed out exit 28). All installs, tests, builds, and RNG/clock audits ran on `pro5kvrdma2`.
- **Dedup baseline**: `data/games.json` (265 games) + 28 existing `external_smoke_batch*.json` files (487 unique lowercased identifiers)
- **Result**: **6/6 FULL PASS** (all MIT-licensed, zero duplicates, no Snake)

## Ranked Ready-to-Build Candidates

| Rank | Repo | Genre | Lang | Commit SHA | License | Sim Core | RNG/Clock | Smoke Test |
|---|---|---|---|---|---|---|---|---|
| 1 | `abhas9/neon-roads` | Arcade platform-racer (Skyroads reimagined) | TS | `42d689d5a437` | MIT | `src/sim/` (`collision`, `replay`, `ship`, `solver`, `types`) | CLEAN in `src/sim/` (0 RNG/clock calls) | 5/5 files, 63/63 tests (5.02s, incl. solver replay tape test), `tsc` + build OK (276ms) |
| 2 | `stevederico/rockstar-hero` | Rhythm / VSRG (5-lane synthesized rock songs, 0 runtime deps) | TS | `9d4fc1f1291d` | MIT | `src/game/` (`chart`, `judge`, `scoring`, `timing`, `songs/`) | CLEAN in `src/game/` (`?headless=1` + `bot.ts`) | 12/12 files, 372/372 tests (467ms), `tsc` + build OK (87ms) |
| 3 | `Horsti95/Flappy-Remix` | Physics / timing arcade (deterministic replay) | TS | `4df97bd27f32` | MIT | `src/game/{sim,rng,pillars,replay,config}.ts` | CLEAN in sim core (FX/SFX/render/loop isolated) | 37/37 files, 350/350 tests (1.30s, incl. `sim.determinism` + `replay.validator`), `tsc` + build OK |
| 4 | `jeiel85/drift-duel` | 3D 1:1 drift racing duel | JS | `d2e3fc1e606d` | MIT | `src/game/{physics,race,ai,track,tracks,cars,math}.js` | CLEAN in core sim modules | 10/10 files, 117/117 tests (967ms), build OK (217ms) |
| 5 | `xnt/luna-adventures` | Seeded procedural platformer (Phaser 3) | TS | `b4b2ac0baea5` | MIT | `src/game/logic/` (`random`, `levelGenerator`, `runController`) | CLEAN in `src/game/logic/` (`Date.now()` only in `LunaScene.ts:82,112`) | `npm install` (lockfile drift), 6/6 files, 49/49 tests (578ms), `tsc` + build OK (638ms) |
| 6 | `bridge-mind/claude-opus-5.5-zombies-game` | 3D FPS extraction shooter (`dead-signal-exclusion-zone`) | TS | `9805c3ef6297` | MIT | `src/{player,world,mission}/` + `Game`/`enemies`/`weapons` | PARTIAL (~25+ `Math.random`/`performance.now` in `Game`/`enemies`/`weapons`) | `npm install` (pnpm lock), 4/4 files, 36/36 tests (254ms), `tsc` + build OK (201ms) |

## Skipped / Rejected
- **Duplicate**: `religa/stepfever`.
- **SDL-coupled C++ / missing `cmake`**: `thep1ckaxe91/Sandtris` (`3424e4a892a9`, MIT).
- **Library backend (no standalone game loop)**: `lguibr/trianglengin` (`a98ec2bcff95`, MIT).
- **No unit tests / single-file Phaser app**: `v1br/on-my-way-up` (`de7fb38cc1f8`, MIT).
