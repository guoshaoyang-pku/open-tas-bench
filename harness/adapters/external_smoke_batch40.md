# External Smoke Test — Batch 40

- **Generated**: `2026-12-25T20:28:00Z`
- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, never touched `pro5kvrdma6`)
- **Toolchain**: Node `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node` (`v22.24.0`), `g++`/`gcc 11.4.0`, `Python 3.10.12` (no `cmake`/`cargo`/`pytest` on host)
- **Fetch flow**: Lightweight `git clone --depth 1 --single-branch` on `MacBook-Pro-3.local` → slim tarballs (excluding `.git`, `node_modules`, `*.mp4`, `*.mov`, `*.avi`, `*.webm`) `scp` to `pro5kvrdma2:/tmp/open-tas-ext-batch40` → Mac temp dir deleted immediately.
- **Dedup baseline**: Checked against `data/games.json` and all 36 prior `external_smoke_batch*.json` files (462 unique GitHub `owner/repo` pairs). Strictly excluded Snake.

## Passing Candidates

| Rank | Repo | Commit | License | Language | Genre | Tests / Smoke | Build / Bundle | Determinism Audit Notes |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `battle-slug/ascii-typescript-shooter` | `02f09878` | MIT | TypeScript | 3D ASCII FPS (fixed 60 Hz sim, zero runtime deps) | **3,816 passed, 0 failed** (176/176 files, 359.30s) + `determinism-node` **121 passed** (4/4 files, 92.28s) | `tsc -b` (exit 0) | **CLEAN**: **0** real RNG/clock/DOM hits in `src/core/` (comments/docs only; sin/cos via `+-*/`) |
| 2 | `UBayouski/Grimsheet` | `dd81217e` | MIT | TypeScript | Spreadsheet roguelike dungeon puzzle (zero runtime deps) | **1,901 passed, 0 failed** (78/78 files, 11.84s; prop tests for determinism, undo, totality) | Zero runtime deps | **CLEAN**: **0** `Math.random`/`Date.now` hits in production code (enforced by `module.test.ts`) |
| 3 | `tripodxu/board-games` | `b54445e7` | MIT | TypeScript | 6-game board game engine suite (Go, Xiangqi, Chess, Checkers, Chinese Checkers, Gomoku) | **172/172 cases passed** (54.17s; 1,131 self-play moves + 54 archived games / 4,379 moves) | `tsc --noEmit` (exit 0) | **CLEAN**: **0** RNG/clock/DOM hits in `src/core/engines/` |
| 4 | `tomasz-grzeskowiak/witch-and-whiskers` | `1d09f15b` | MIT | JavaScript | Turn-based roguelike dungeon crawler (`src/engine.js`) | `check_rooms.js` passed + **double-run EXACT_EQ: true** (`hash: 2181fa67f2fd0866`) | Zero-dep Node v22.24.0 | **CLEAN**: **0** clock/DOM hits; injectable `rnd` param (defaults to `Math.random` at lines 223, 240) |
| 5 | `makarov-mm/ai-racing-benchmark` | `3a50cf88` | MIT | C++20 | 3D vehicle racing sim (`Gemini/src/core/`, 120 Hz Pacejka tire + V6) | **600-tick double-run EXACT_EQ: true** (`speed=47.4898 m/s`, free-fall step check) | `g++ -std=c++20 -O2 -c` (zero deps) | **CLEAN**: **0** RNG/clock/platform hits in `Gemini/src/core/` (upstream `RaceSession.cpp:342` uses MSVC `wstring` `ifstream`) |

## Excluded During Screening
- `universe-st/Jieqi` (`e00b667c`, MIT, TS) — `npm install` fails on pnpm `workspace:*` protocol for `@phaser-mvvm/*`; `src/core/` uses extensionless imports under Node `--experimental-strip-types`.
- `faketut/DungeonSpire` (`5d2eec51`, GPL-3.0, C++) — excluded for license (not MIT/Apache-2.0/BSD).
- `mariotristan/super-claude-boy` (`eb82da24`, JS) — no `LICENSE` file or license field in `package.json`/`README.md`.
- `lguibr/tricrack` (`84bd3352`, TS) — no `LICENSE` file (template README placeholders only).
- `total-game-development/TGXngine` (`eef48fa5`, MIT, C++) — `Source/modules/` directly includes `<SFML/Graphics.hpp>`.
- `skoo1/Four-Ball_Billiards_ThreeJS` (`036052d6`, MIT, Python) — `physics.py` requires `numpy` (not installed in system Python 3.10.12 on `pro5kvrdma2`).
- `SimonLucas/planet-wars-rts` (`44d56017`, MIT, Python/Kotlin) — `app/src/main/python/core/game_state.py` requires `pydantic` (not installed in system Python 3.10.12 on `pro5kvrdma2`).
- `facebookexperimental/openbilliards` — shallow clone exceeded 112M mid-fetch (aborted).
- `appleweiping/red-horizon-rts` — `git clone` failed on `MacBook-Pro-3.local`.
- `chris-greening/planetoids` (`16e8fddc`, MIT, Python) — tarball archive truncated during `scp` transfer.
- Duplicates skipped prior to clone: `petsto/towerclaudefence`, `tombackert/ninja-game`, `amandm/mario-play`, `aaajiao/Danmaku`, `cykod/quintus2`, `Jon-Westbrook/pinball`, `Mansour-ElCheikh/StarDefender-Alpha`, `NewKrok/nape-js`, `matheuscamarques/plataformgame`, `Minjia-Hu/retro-arcade`.
