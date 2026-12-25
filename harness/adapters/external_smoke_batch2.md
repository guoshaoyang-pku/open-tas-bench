# External Open-Source Game Smoke Tests — Batch 2

Isolated shallow-clone smoke test run performed in `/tmp/open-tas-ext-batch2/` on **2026-12-25** (`Mac.lan`, Darwin arm64).
Strict file isolation: only `harness/adapters/external_smoke_batch2.md` and `harness/adapters/external_smoke_batch2.json` were written in `~/Desktop/workdir/open-tas-bench`.
Batch 1 (`harness/adapters/external_smoke.md`) already covered `ninja-game`, `javascript-tiny-platformer`, `q1k3`, `rush`, `baba-is-auto`, and `speedrun_bench`; all 6 repos below are new selections from `data/games.json`.

## Host Environment

| Tool | Status |
|---|---|
| `git` | `/usr/bin/git` (`2.39.3`, Apple Git-146) |
| `python3` | Python `3.14.7` (`/opt/homebrew/bin/python3`) — `gym`, `gymnasium`, `numpy`, `PIL`, `scipy`, `skimage` missing |
| `node` / `npm` | Node `v26.3.0` (`/opt/homebrew/bin/node`), npm `11.16.0` |
| `clang` / `gcc` / `g++` / `make` | Apple clang `15.0.0` (`/usr/bin/clang`, `/usr/bin/make`) |
| `sdl2-config` | `/opt/homebrew/bin/sdl2-config` (SDL1 `sdl-config` NOT installed) |
| `cmake` | not installed |
| `pkg-config` | not installed |
| `cargo` / `rustc` / `go` | not installed |

---

## Summary Matrix

| Repo | Lang | Pinned Commit SHA | License (Verified in Repo) | Smoke Result | Integration Effort |
|---|---|---|---|---|---|
| `gabrielecirulli/2048` | JS | `478b6ec346e3787f589e4af751378d06ded4cbbc` | `LICENSE.txt` (MIT, 2014 Gabriele Cirulli) | **PASS (headless Node VM + deterministic double-run)** | **easy** |
| `increpare/PuzzleScript` | JS | `8abf7da0ba8a5d183751933387fb23f2be890999` | `LICENSE` (MIT, 2013 Stephen Lavelle) | **PASS (900/900 built-in Node sim tests in 5.94s)** | **easy** |
| `wayou/t-rex-runner` | JS | `5455bfa408ec6b707c7300ff194b7390733a766d` | `LICENSE` (BSD-3-Clause, 2022 牛さん) | **Syntax OK (`node --check index.js`)** | **easy** |
| `mpSchrader/gym-sokoban` | Python | `8e06e44e8bf3bb8bc73eeb1e7f0354508ce3fc89` | `LICENSE` (MIT, 2018 Max-Philipp Schrader) | **AST OK (14/14); import blocked (missing Python deps)** | **easy** |
| `mgerdes/Open-Golf` | C | `b9029f1e80c3110ae3d4fc9300854bdaeef96508` | `LICENSE` (MIT, 2020 Michael Gerdes) | **Syntax OK (8/8 core C files); full build blocked (no `cmake`)** | **medium** |
| `godfryd/noiz2sa` | C++ | `56488e754835bf7f22b4833f5a40c598d1e49360` | `LICENSE` (BSD-2-Clause, 2016 Michal Nowikowski) | **Partial syntax OK (3/4); full build blocked (no SDL1 `sdl-config`)** | **medium** |

> *Note:* `cubeww/imjtool-cpp` was initially attempted as the C++ slot, but its shallow clone repeatedly stalled in `/tmp/open-tas-ext-batch2/imjtool-cpp` with no `HEAD` resolved, so it was terminated and replaced with `godfryd/noiz2sa` from `data/games.json`.

---

## Per-Repo Details

### 1. `gabrielecirulli/2048`
- **URL:** `https://github.com/gabrielecirulli/2048`
- **Commit SHA:** `478b6ec346e3787f589e4af751378d06ded4cbbc`
- **License (verified):** `LICENSE.txt` — MIT License, Copyright (c) 2014 Gabriele Cirulli.
- **Host dependencies:** Available: `node` v26.3.0 (zero external dependencies needed). Missing: none.
- **Actual test result:**
  - `node --check` passed on all 10 files in `js/`.
  - Executed real headless Node.js `vm` simulation loading `tile.js`, `grid.js`, `game_manager.js` with stubbed `Input`/`Actuator`/`Storage` and a seeded LCG replacing `Math.random`:
    - `seed=42`, 20-move tape `[0,1,2,3,0,2,1,3,0,1,2,3,2,2,1,0,3,1,0,2]` → `score=80`, `over=false`, `won=false`, SHA-256 `babad7134942b0038ea21a3912538194c41db4d5327a48485a35275e543c3c2e` (reproduced identically on run 2).
    - `seed=99`, same tape → `score=76`, SHA-256 `b92057d0ec0bc99bf23ac480eadc5689d8275ec12494a3933a3efdc5be2c0747`.
- **Determinism notes:** Strictly deterministic once `Math.random` is overridden with a seeded PRNG. No DOM, RAF, or clock dependencies in core logic (`Tile`, `Grid`, `GameManager`).
- **Integration effort:** **`easy`** — ~60-line Node.js VM adapter wrapping `GameManager.move(dir)` and `serialize()`.

### 2. `increpare/PuzzleScript`
- **URL:** `https://github.com/increpare/PuzzleScript`
- **Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **License (verified):** `LICENSE` — MIT License, Copyright (c) 2013 Stephen Lavelle.
- **Host dependencies:** Available: `node` v26.3.0 (no `npm install` needed to run simulation tests). Missing for `npm run build` bundling only: `node_modules` (`@swc/core`, `lightningcss`, etc.).
- **Actual test result:**
  - `node --check compile.js` and all 33 files in `src/js/*.js` passed (exit code 0).
  - Ran upstream test runner `node src/tests/run_tests_node.js`:
    - `Running 530 game simulation tests... Done in 5.94s`
    - `Passed: 900, Failed: 0, Errors: 0, Total: 900 tests in 5.94s (Simulation: 5.59s | Error messages: 0.35s)`.
- **Determinism notes:** Ships a dedicated seeded PRNG in `src/js/rng.js` (`new RNG(seed)`, `nextByte()`, `uniform()`, `random(n, m)`). Passing an explicit seed avoids the default `(Math.random() + Date.now()).toString()` fallback at line 92. Discrete grid rule engine with built-in undo stack.
- **Integration effort:** **`easy`** — Reuse the headless engine harness inside `src/tests/run_tests_node.js` to accept a PuzzleScript level + discrete input sequence and emit move count / win state / state hash.

### 3. `wayou/t-rex-runner`
- **URL:** `https://github.com/wayou/t-rex-runner`
- **Commit SHA:** `5455bfa408ec6b707c7300ff194b7390733a766d`
- **License (verified):** `LICENSE` — BSD 3-Clause License, Copyright (c) 2022, 牛さん.
- **Host dependencies:** Available: `node` v26.3.0 (zero npm dependencies). Missing: DOM/canvas stubs for headless execution (or Playwright/Chromium for browser execution).
- **Actual test result:**
  - `node --check index.js` passed (exit code 0; 90,241 bytes single-file engine).
  - Static entrypoint inspection identified `requestAnimationFrame` at line 765, wall-clock helper (`IS_IOS ? new Date().getTime() : performance.now()`) at line 1028, and `Math.random()` calls at lines 971, 1358, 1762, 2461, and 2621.
- **Determinism notes:** Straightforward to make deterministic in a Node.js `vm` sandbox by stubbing `requestAnimationFrame` (fixed 16.666 ms step), `performance.now()` / `Date.now()`, and `Math.random()` with a seeded PRNG.
- **Integration effort:** **`easy`** — Small Node.js VM harness stubbing canvas context, keyboard events (jump/duck), fixed `dt` clock, and seeded RNG.

### 4. `mpSchrader/gym-sokoban`
- **URL:** `https://github.com/mpSchrader/gym-sokoban`
- **Commit SHA:** `8e06e44e8bf3bb8bc73eeb1e7f0354508ce3fc89`
- **License (verified):** `LICENSE` — MIT License, Copyright (c) 2018 Max-Philipp Schrader.
- **Host dependencies:** Available: `python3` 3.14.7. Missing: `gym`, `gymnasium`, `numpy`, `PIL`, `scipy`, `skimage` (package `setup.py` declares `install_requires=['gym>=0.2.3', 'numpy>=1.14.1', 'tqdm>=4.32.1', 'imageio>=2.3.0', 'requests>=2.22.0']`).
- **Actual test result:**
  - Python AST parse check passed on `14/14` `.py` files.
  - Runtime import blocked by missing `gym` / `numpy` / `imageio` / `tqdm` / `requests` in system Python 3.14.7.
- **Determinism notes:** `gym_sokoban/envs/sokoban_env.py` uses `from gym.utils import seeding` and `def seed(self, seed=None): self.np_random, seed = seeding.np_random(seed)`. Note that legacy `gym` API differs from modern `gymnasium` (`reset(seed=...)` returning `(obs, info)` and 5-tuple `step`).
- **Integration effort:** **`easy`** — Create an isolated venv (Python 3.12 recommended for legacy `gym`/`numpy` compatibility) or wrap the pure room generator + `step()` transition logic with a thin `gymnasium` compatibility shim.

### 5. `mgerdes/Open-Golf`
- **URL:** `https://github.com/mgerdes/Open-Golf`
- **Commit SHA:** `b9029f1e80c3110ae3d4fc9300854bdaeef96508`
- **License (verified):** `LICENSE` — MIT License, Copyright (c) 2020 Michael Gerdes.
- **Host dependencies:** Available: Apple clang `15.0.0`, `make`, and all vendored third-party libraries in `src/3rd_party/` (`cimgui`, `fast_obj`, `glad`, `glfw`, `lightmapper`, `mattiasgustavsson_libs`, `miniz`, `parson`, `sokol`, `stb`, `xatlas`). Missing: `cmake` (>= 3.12 required by `CMakeLists.txt`).
- **Actual test result:**
  - `clang -fsyntax-only -Isrc -isystem src/3rd_party -DGOLF_PLATFORM_LINUX` passed on **8/8** core logic C files: `src/common/maths.c`, `src/common/bvh.c`, `src/common/json.c`, `src/common/base64.c`, `src/common/vec.c`, `src/common/map.c`, `src/golf/golf.c`, `src/golf/game.c`.
  - Full binary build not attempted because `cmake` is not installed.
- **Determinism notes:** Very clean C99 codebase with only a single `rand()` usage found across `src/golf/` and `src/common/` (`src/common/maths.c:34`). Fixed physics step over level files bundled in `data/levels/`.
- **Integration effort:** **`medium`** — Install `cmake` (or add a tiny headless `Makefile` compiling only `src/common/` + `src/golf/golf.c` without `sokol`/`glfw`/`cimgui`) to drive ball physics headlessly and log stroke count / hole completion.

### 6. `godfryd/noiz2sa`
- **URL:** `https://github.com/godfryd/noiz2sa`
- **Commit SHA:** `56488e754835bf7f22b4833f5a40c598d1e49360`
- **License (verified):** `LICENSE` — BSD 2-Clause License, Copyright (c) 2016, Michal Nowikowski.
- **Host dependencies:** Available: Apple clang `15.0.0`, `make`, `/opt/homebrew/bin/sdl2-config`, vendored `src/bulletml/` and `src/bulletml/boost/`. Missing: SDL1 (`sdl-config` not found), `SDL_mixer`, `GLUT`, `pkg-config`.
- **Actual test result:**
  - `clang -fsyntax-only` passed on pure C utility/math files: `src/rand.c`, `src/vector.c`, `src/degutil.c`.
  - `clang -fsyntax-only src/clrtbl.c` failed with `fatal error: 'SDL.h' file not found`.
  - Full build blocked due to legacy SDL1 `sdl-config` / `SDL_mixer` / `GLUT` flags in `src/makefile.lin`.
- **Determinism notes:** Ships a deterministic 32-bit LCG in `src/rand.c`: `nextRandInt(unsigned int *v)` computes `*v = *v * 8513 + 179`. Ideal deterministic bullet-hell simulation once decoupled from SDL1 rendering/audio.
- **Integration effort:** **`medium`** — Either install SDL1 compat (`sdl12-compat` + `sdl_mixer`) or compile the headless simulation loop (`foe.c`, `shot.c`, `ship.c`, `bulletml/`, `rand.c`) with stubbed `screen`/`soundmanager` interfaces.
