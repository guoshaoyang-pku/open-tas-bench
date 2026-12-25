# External Smoke Test — Batch 39

- **Generated**: `2026-12-25T20:04:00Z`
- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, never touched `pro5kvrdma6`)
- **Toolchain**: Node `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node` (`v22.24.0`), `g++`/`gcc 11.4.0`, `Python 3.10.12` (no `cmake`/`cargo`/`pytest` on host)
- **Fetch flow**: Lightweight `git clone --depth 1 --single-branch` on `MacBook-Pro-3.local` → slim tarballs (excluding `.git`, `node_modules`, `*.mp4`, `*.mov`, `*.avi`, `*.webm`) `scp` to `pro5kvrdma2:/tmp/open-tas-ext-batch39` → Mac temp dirs and tarballs deleted immediately.
- **Dedup baseline**: Checked against `data/games.json` and all prior `external_smoke_batch*.json` files (386 unique GitHub `owner/repo` pairs). Strictly excluded Snake.

## Passing Candidates

| Rank | Repo | Commit | License | Language | Genre | Tests / Smoke | Build / Bundle | Determinism Audit Notes |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `soham2008xyz/cs2-clone` | `2372c670` | MIT | TypeScript | CS2D 2D top-down tactical shooter (`@cs2d/shared` 60 Hz sim) | **206 passed, 0 failed** (13/13 files, 466ms) | `tsc --noEmit` (exit 0) | **CLEAN**: **0** RNG/clock/DOM hits in `packages/shared/src/` (root `engines` warns `>=24`, `@cs2d/shared` passes under Node `v22.24.0` with `--engine-strict=false`) |
| 2 | `kusum-bhattarai/Clash-Royale-Clone` | `11f872cd` | MIT | C++20 | Headless Clash Royale sim library (A*, flow-field, strategic AI) | **120s match double-run EXACT_EQ PASS** (`P1 7000, P2 5168`, `9 def / 3 off`) | `g++ -std=c++20 -O2` (zero deps) | **CLEAN**: **0** RNG/clock hits in `src/core`, `src/sim`, `src/path`, `src/ai` |
| 3 | `tetsuya-dev-jp/jev-pacman` | `e364d2ee` | MIT | TypeScript | Deterministic Pac-Man engine (`lib/game/`) | **92 passed, 0 failed, 3 skipped** (9/11 files, 599ms) | `tsc --noEmit` (exit 0) | **CLEAN**: **0** real RNG/clock hits in `lib/game/` (1 DOM hit isolated in `render.ts:84`) |
| 4 | `mreinhofferxd-pixel/Ghostline2DRacerRL` | `bb3d1c53` | MIT | Python | Deterministic 2D top-down time-trial racing sim (`momentum_lab/core/`) | **600-tick double-run EXACT_EQ PASS** (`state_hash: 57d45210dcf32fad`) | Zero-dep Python 3.10.12 | **CLEAN**: **0** real RNG/clock/`pygame` hits in `core/`, `tracks/`, `replay/` |
| 5 | `fchange/tetris_for_laya` | `700826f4` | MIT | Python | Deterministic single-step Tetris engine (`game.py`) | **150-step double-run EXACT_EQ PASS** (`score=28, lines=0, game_over=False`) | Zero-dep Python 3.10.12 | **CLEAN**: per-game `random.Random(seed)` (`game.py:131`) |
| 6 | `h8man/Load-n-Lock` | `17feb4be` | MIT | C++17 | Sokoban with decoupled `src/game/GameLogic.cpp` core | `GameLogic.o` standalone compile | `g++ -std=c++17 -O2 -c` (OK) | **CLEAN**: **0** RNG/clock/`raylib` hits in `src/game/` |

## Excluded During Screening
- `danjdewhurst/simwren` (`29d3bc67`, MIT, TS) — requires Node `>= 24` and `typescript@^7.0.2`.
- `comp110/formula110` (`3c916049`, MIT, Python) — `racing/physics/engine.py` imports `panda3d.bullet` / `panda3d.core` (not installed on `pro5kvrdma2`).
- `jeremystevens/pure-python-game-engine` (`4f96c14a`, MIT, Python) — `engine/core/window.py` imports `tkinter` (not installed; 33 errors).
- `bnomei/moirai` (`3eff7add`, MIT, Rust) — no `cargo` toolchain on `pro5kvrdma2`.
- `js13kGames/technicolor-tilt` (`83cdab2a`, TS) — no `LICENSE` file or license field in `package.json`/`README.md`.
- `KaustubhLall/ai-bomber` (`2083abdf`, C17) — no `LICENSE` file or license mention in `README.md`.
- `yanzhao77/silent-depth` — shallow clone exceeded 96M mid-fetch.
- `francoomichaeltech/four-oh-four` — repository not found.
- Duplicates skipped prior to clone: `BadCodesGG/pixel-forge`, `Guisardo/arkanoid-multiplayer`, `VictorZakharov/supaplex-deepseek-v4-f`.
