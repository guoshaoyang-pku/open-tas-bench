# External Smoke Test — Batch 36

- **Generated**: `2026-12-25T19:12:30Z`
- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, never touched `pro5kvrdma6`)
- **Node**: `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node` (`v22.24.0`), `g++`/`gcc 11.4.0`, `Python 3.10.12`
- **Fetch flow**: Lightweight `git clone --depth 1` on `MacBook-Pro-3.local` → slim tarball (40M, excluding `.git`, `node_modules`, `*.mp4`, `*.mov`, `*.avi`) `scp` to `pro5kvrdma2:/tmp/open-tas-ext-batch36` → Mac temp deleted.
- **Dedup baseline**: Checked against `data/games.json` (288 entries) and 32 prior `external_smoke_batch*.json` files (934 unique identifiers). Strictly excluded Snake.

## Passing Candidates

| Rank | Repo | Commit | License | Language | Genre | Tests | Build | Determinism Audit Notes |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `hellojanpacan/hayao-js` | `2522b8bc` | MIT | TypeScript | Headless-native 2D game/sim engine (roguelike, tactics, puzzle, physics) | 952/952 (105 files, 31.88s) | `check && build` (0, 1.86s) | **CLEAN**: bans `Math.random`/`Date.now` engine-wide; `world.ts` wraps them as a dev guard; seeded `world.rng` & fixed step |
| 2 | `cykod/quintus2` | `0334c785` | MIT | TypeScript | 2D/3D engine + 15+ examples (`platformer`, `dungeon`, `breakout`, `artillery`, `sokoban`, `space-shooter`) | 2,788/2,788 (165 root + 6 platformer + 11 dungeon) | `pnpm build` (0) | **CLEAN** in `@quintus/headless` & `@quintus/test`; seeded RNG (`options.seed`) & fixed timestep InputScript replay |
| 3 | `NewKrok/nape-js` | `b6b0e867` | MIT | TypeScript | 2D rigid-body physics engine + replay recorder | 7,643 passed (core 7,564 / 15 exp. fail + `nape-pixi` 79/79) | `build` (0) | Supports `space.deterministic = true` + snapshot/input-log `Recorder`/`Player`; 434 repo-wide hits (docs/benchmarks/emitters) |
| 4 | `deadronos/asteroid-fleet` | `f3716470` | MIT | TypeScript | 3D asteroid mining / tactical fleet sim | 603/603 (70 files, 1 skipped, 14.26s) | `pnpm build` (0, 446ms) | **CLEAN** in `src/sim/`: 1 `Math.random` repo-wide; pure TS, fixed 10 Hz tick, seeded RNG; 8 hits in tests/harness/`savedAt` |
| 5 | `sbiermanlytle/iioengine` | `f63fac4d` | MIT | TypeScript | 2D game engine (`platformer`, `racer`, `scrollshooter`, `billiards`, `box2d`; exclude `snake`) | 570/570 (27 files, 2.95s) | `typecheck && build` (0, 110ms) | **CLEAN** in `src/`: 1 `Math.random` (`colorMath.ts:65`) + injectable `now`/`request` in `core/loop.ts` |
| 6 | `petsto/towerclaudefence` | `c023de11` | MIT | TypeScript | Sci-fi RTS tower defense | 398/399 (9/10 files; 1 bot-victory assertion failed) | `build` (0, 235ms) | **CLEAN**: **0** RNG/clock hits in `src/sim/` (100% pure deterministic headless sim; 48 hits all in UI/audio) |
| 7 | `RomaRogov/scenoco-three` | `b3e893a7` | MIT | TypeScript | Unity-style Three.js engine (`breakout`, `race`, `td`, `eggy`) | 185/186 (33/35 files, 13 skipped; 1 Chrome-launch test failed) | `build` (0) | **CLEAN**: **0** `Math.random` in `packages/core/` & `examples/`; 10 clock/rAF hits (loading fade, camera drag timing) |

## Excluded or Blocked During Screening
- `amandm/mario-play` (`a00f78c0`, MIT, Python) — blocked on host deps (`numpy`, `pytest`, `gymnasium`, `torch` absent globally on `pro5kvrdma2`). Very clean RNG audit (`1` `random.Random(seed)` in `engine.py`).
- `Sabofxx/pac-man-42` (`1649611c`, MIT, Python) — blocked on host deps (`pytest`, `pygame`, `mazegenerator` absent globally on `pro5kvrdma2`). Clean engine/UI separation (`1` RNG/clock hit).
- `ashvyagni/echorunner` (`356ec632`, Python) — excluded: no top-level `LICENSE` file.
- `deanqkhanhcoder/Deterministic-CS2-Engine` — `git clone` failed (Repository not found).
- `Blizzeq/neuro-racer-lab`, `TMHSDigital/GH-Arcade`, `tombackert/ninja-game` — already present in `data/games.json` or prior batch JSONs.
