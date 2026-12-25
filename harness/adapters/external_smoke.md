# External Open-Source Game Smoke Tests & Adapter Specs

Isolated shallow-clone smoke test run performed in `/tmp/open-tas-external-check/` on **2026-12-25** (`Mac.lan`, Darwin 25.5.0 arm64).
Nothing was cloned into `~/Desktop/workdir/open-tas-bench`, and no heavy system packages were installed.

## Host Environment

| Tool | Status |
|---|---|
| `git` | `/usr/bin/git` |
| `python3` | Python 3.14.7 (`/opt/homebrew/bin/python3`) — `pygame` / `pygame-ce` not installed |
| `node` / `npm` | Node v26.3.0 (`/opt/homebrew/bin/node`) |
| `make` / `g++` / `clang++` / `gcc` | Apple clang 15.0.0 (`/usr/bin/make`, `/usr/bin/clang++`, `/usr/bin/gcc`) |
| `go` | not installed |
| `cmake` | not installed |
| `docker` | not installed |
| `php` | not installed |

---

## Summary Matrix

| Repo | Commit SHA | License File | Headless Smoke Status | Primary Blocker / Next Step |
|---|---|---|---|---|
| `tombackert/ninja-game` | `095b9d244dffd9b275c2b43b3fa41fc362af259a` | `LICENSE` (MIT, 2024 Tom Backert) | **Blocked (missing `pygame-ce`)** | Create isolated venv with `pygame-ce==2.5.6`, `numpy==2.2.6`, `certifi` |
| `fogleman/rush` | `3e3b8396891d1802b30cb3129ae31fdedb319480` | `LICENSE.md` (MIT, 2018 Michael Fogleman) | **Blocked (missing `boost` & `go`)** | Install `boost` (for `boost/container/small_vector.hpp`) and/or `go`; provide external `rush.db` dataset |
| `utilForever/baba-is-auto` | `f507131729e8b4a12304a032e28434eb1ea7d5f8` | `LICENSE` (MIT, 2019 Chris Ohk) | **Blocked (missing `cmake` >= 3.31.6 & `vcpkg`)** | Install `cmake>=3.31.6`, `vcpkg` (`doctest`, `pybind11`), or build via repo `Dockerfile` |
| `jakesgordon/javascript-tiny-platformer` | `50cbd06c410efe768b7c76f4458387a194130339` | `LICENSE` (MIT, 2013-2016 Jake Gordon) | **Syntax OK (`node --check platformer.js`)** | Wrap `frame()`/`update(step)` in headless Node VM stub (mock `window`, `document`, `canvas`, `get("level.json")`, `FPSMeter`) |
| `phoboslab/q1k3` | `8ee934856c3f5de3c584724b9dd554314a911694` | `LICENSE.md` (MIT, 2021 Dominic Szablewski; notes modified zlib Sonant-X) | **Syntax OK (`node --check source/game.js source/main.js`)** | Requires WebGL + `php` (for `pack_model.php`) + compiled `pack_map.c` for full build; run headless via Playwright/Chromium with RAF hijack |
| `patronus-ai/speedrun_bench` | `8824f0eac7cc2081c364316a2229d8b85996f0b3` | **None found** (`NO LICENSE FILE`, none mentioned in `README.md`) | **Inspected only (no `docker`)** | Reference-only for architecture/scoring isolation; clarify licensing before vendoring any code |

---

## Per-Repo Findings & `open-tas-bench` Adapter Specs

Schema target: `harness/schema/replay.schema.json` (`schema_version: "1.0"`).

### 1. `tombackert/ninja-game`
- **Commit:** `095b9d244dffd9b275c2b43b3fa41fc362af259a` (`095b9d2`)
- **License:** `LICENSE` — MIT License, Copyright (c) 2024 Tom Backert. (`pyproject.toml` declares `license = "MIT"`, `requires-python = ">=3.10"`, version `3.6.7`.)
- **Actual files verified:** `scripts/training_env.py` (13,423 bytes), `game.py`, `app.py`, `editor.py`, `server.py`, `requirements.txt`, `pyproject.toml`, `docs/rl-env-state.md`, `BENCHMARKS.md`, `data/levels.json`, `data/maps/`.
- **Headless API verified:**
  - `TrainingEnv(seed=42, level_id=0, max_steps=3600, *, headless=True, fast_sim=True, obs_mode="dict", shaped_rewards=False, action_repeat=1, action_space="basic", reward_config=None, enemy_active_radius=480.0)`
  - Sets `SDL_VIDEODRIVER=dummy` and `SDL_AUDIODRIVER=dummy` automatically when `headless=True`.
  - Uses zero-overhead `_SilentAudio` and `_SilentReplay` stubs.
  - Methods: `reset(seed: int | None = None) -> Any`, `step(action_idx: int) -> Tuple[Any, float, bool, Dict[str, Any]]`.
  - Action spaces: `BASIC_ACTIONS` (8) / `EXTENDED_ACTIONS` (12).
- **Throughput (repo-documented, NOT re-measured here due to missing `pygame-ce`):**
  - `BENCHMARKS.md` reports `53,741 steps/s` headless for `TrainingEnv.step()`.
  - `docs/rl-env-state.md` (snapshot `ebd8847`, Apple M1, Python 3.12.8, `pygame-ce` 2.5.6) reports `84,000–92,000 steps/s` on suite sandbox `L0` (`fast_sim=True`, `dict`, 0 enemies), `24,023 steps/s` full RL `L0` (`vector`, `shaped`, `repeat=1`), and `8,666 steps/s` heavy `L9` (48 enemies, `repeat=1`). In-memory resets: `0.09–1.08 ms`.
- **Smoke result:** `python3 -c "import pygame"` failed with `ModuleNotFoundError: No module named 'pygame'`.
- **Adapter spec:**
  - `game_id`: `ninja-game`
  - `tick_rate_hz`: `60`
  - `actions`: array of integer action indices (`0..7` for `basic`, `0..11` for `extended`)
  - `metric_label`: `frames` (`higher_is_better: false`)
  - **Next steps:** Create a Python 3.12 venv (or test Python 3.14 wheel availability), install `pygame-ce==2.5.6`, `numpy==2.2.6`, `certifi`, then run a local `TrainingEnv` throughput + double-run SHA-256 determinism benchmark.

### 2. `fogleman/rush`
- **Commit:** `3e3b8396891d1802b30cb3129ae31fdedb319480` (`3e3b839`)
- **License:** `LICENSE.md` — MIT License, Copyright (C) 2018 Michael Fogleman.
- **Actual files verified:**
  - Go root files: `anneal.go`, `config.go`, `enumerator.go`, `generator.go`, `graph.go`, `memo.go`, `model.go`, `render.go`, `solver.go`, `static.go`, `static_test.go`, `unsolver.go`, `util.go`, plus `cmd/` (`bench`, `canonical`, `enumerate`, `example`, `forty`, `generate`, `graph`, `impossible`, `multi`, `profile`, `render`, `solve`, `solver`, `static`, `universe`, `unsolver`).
  - C++ (`cpp/`): `Makefile`, `src/{bb,board,cluster,enumerator,main,move,piece,solver}.cpp` + headers + `config.h`.
  - Web/server: `server/main.py` (Flask reading `rush.db` via `sqlite3`), `web/{app.js,index.html,style.css}`.
  - **Dataset check:** Zero `.txt`, `.csv`, `.json`, `.dat`, or `.db` dataset files committed in the repo (`rush.db` is NOT bundled).
- **Smoke result:** Ran `make release` in `/tmp/open-tas-external-check/rush/cpp`. Failed compiling `src/board.cpp` with `fatal error: 'boost/container/small_vector.hpp' file not found`. Go is not installed, so Go solver/tests were not run.
- **Adapter spec:**
  - `game_id`: `rush-hour`
  - `tick_rate_hz`: `0` (turn/move-based puzzle)
  - `actions`: discrete move tuples / strings (piece ID + delta)
  - `metric_label`: `moves` (`higher_is_better: false`)
  - **Next steps:** Either install `boost` (`brew install boost`) to compile `cpp/bin/release/main` (note `-std=c++14 -flto -O3 -march=native`), or install `go` to run `solver.go` / `cmd/solve`. Bundle or download a canonical pinned Rush Hour board list / `rush.db`.

### 3. `utilForever/baba-is-auto`
- **Commit:** `f507131729e8b4a12304a032e28434eb1ea7d5f8` (`f507131`)
- **License:** `LICENSE` — MIT License, Copyright (c) 2019 Chris Ohk.
- **Actual files verified:** `CMakeLists.txt`, `CMake/CompileOptions.cmake`, `vcpkg.json`, `Dockerfile`, `setup.py`, `Sources/baba-is-auto`, `Includes/baba-is-auto`, `Tests/UnitTests`, `Tests/PythonTests`, `Extensions/BabaPython`, `Extensions/BabaEditor`, `Extensions/BabaGUI`, `Extensions/BabaRL/{baba-babaisyou-v0,baba-outofreach-v0,baba-volcano-v0}`, `Resources/Maps`, `Medias/Levels/`.
- **Build structure:**
  - Requires `cmake_minimum_required(VERSION 3.31.6 FATAL_ERROR)`.
  - Headless by default: `BABA_BUILD_EDITOR` defaults to `OFF` (only enabling it pulls `glfw3`, `imgui`, `stb`).
  - Core headless dependencies via `vcpkg.json`: `doctest`, `pybind11` (plus `Python3 COMPONENTS Interpreter Development.Module`).
  - `Dockerfile` uses `ubuntu:26.04`, installs `cmake>=3.31.6` in `/opt/cmake-venv`, bootstraps `/opt/vcpkg`, builds Release, and runs `build/bin/UnitTests`.
- **Smoke result:** Not built — `cmake` and `vcpkg` are not installed on `Mac.lan`.
- **Adapter spec:**
  - `game_id`: `baba-is-auto`
  - `tick_rate_hz`: `0` (turn-based grid puzzle)
  - `actions`: discrete directional actions (up/down/left/right/idle via `BabaPython` pybind11 binding)
  - `metric_label`: `moves` (`higher_is_better: false`)
  - **Next steps:** Install `cmake>=3.31.6` + `vcpkg` (with `doctest` and `pybind11`) or build via `setup.py`/Docker, then expose a thin headless Python adapter over `BabaPython` for `Resources/Maps`.

### 4. `jakesgordon/javascript-tiny-platformer`
- **Commit:** `50cbd06c410efe768b7c76f4458387a194130339` (`50cbd06`)
- **License:** `LICENSE` — MIT License, Copyright (c) 2013, 2014, 2015, 2016 Jake Gordon and contributors.
- **Actual files verified:** `index.html`, `platformer.js` (12,175 bytes), `level.json` (16,277 bytes), `level.tmx`, `tiles.png`, `fpsmeter.min.js`, `README.md`.
- **Fixed-dt loop verified in `platformer.js`:**
  - Line 64: `step = 1/fps` (fixed timestep).
  - Lines 360–373: `frame()` accumulates `dt = dt + Math.min(1, (now - last) / 1000)`, steps `while (dt > step) { dt = dt - step; update(step); }`, calls `render(ctx, counter, dt)`, increments `counter`, and schedules `requestAnimationFrame(frame, canvas)`.
  - Loads level via `get("level.json", function(req) { setup(JSON.parse(req.responseText)); frame(); });`.
  - Input handled via `document.addEventListener('keydown'|'keyup', ...)`.
- **Smoke result:** `node --check platformer.js` passed (exit code 0). Full headless execution requires stubbing browser globals (`window`, `document`, `canvas`/2D ctx, `FPSMeter`, `XMLHttpRequest`/`get`).
- **Adapter spec:**
  - `game_id`: `tiny-platformer`
  - `tick_rate_hz`: `60` (matches `step = 1/fps`)
  - `actions`: bitmask or dict of `{left, right, jump}` per tick
  - `metric_label`: `frames` (`higher_is_better: false`) for goal/collect-all-gold, or `score` (`higher_is_better: true`)
  - **Next steps:** Build a minimal Node.js `vm` harness (zero npm deps!) that exposes `setup(levelJson)`, injects per-tick key states, calls `update(step)` directly without `requestAnimationFrame` or rendering, and hashes player/entity state via `crypto.createHash('sha256')`.

### 5. `phoboslab/q1k3`
- **Commit:** `8ee934856c3f5de3c584724b9dd554314a911694` (`8ee9348`)
- **License:** `LICENSE.md` — MIT License, Copyright (c) 2021 Dominic Szablewski. `README.md` notes modified Sonant-X audio code is zlib-licensed.
- **Actual files verified:** `index.html`, `build.sh`, `pack_map.c`, `pack_model.php`, `pack_js.php`, `assets/{maps,models,textures}/`, `source/` (42 files including `main.js`, `game.js`, `renderer.js`, `input.js`, `map.js`, `entity_player.js`, `weapons.js`, etc.).
- **Build & RAF / WebGL entry points verified:**
  - `build.sh` compiles `gcc -std=c99 pack_map.c -lm -o pack_map`, packs `assets/maps/m1.map` & `m2.map` to `build/l`, and runs `php pack_model.php` for 3D `.obj` models.
  - `source/main.js:62` initializes WebGL renderer (`r_init()`).
  - `source/main.js:123` starts `requestAnimationFrame(run_frame)`; line 155–156 swaps `run_frame = game_run` after `game_init(0)`.
  - `source/game.js:3-6` tracks `game_tick`, `game_time`, `game_real_time_last`, `game_message_timeout` (note `setTimeout` at line 40 for HUD messages).
- **Smoke result:** `node --check source/game.js` and `node --check source/main.js` passed (exit code 0). `php` is not installed, so `build.sh` was not executed.
- **Adapter spec:**
  - `game_id`: `q1k3`
  - `tick_rate_hz`: `60` (virtualized `requestAnimationFrame` delta)
  - `actions`: per-frame movement/look/fire/jump/weapon input state
  - `metric_label`: `frames` (`higher_is_better: false`)
  - **Next steps:** Install `php` (or commit prebuilt `build/` assets separately in the adapter container) to execute `build.sh` with `gcc`. Drive `index.html` inside headless Chromium (Playwright) with WebGL enabled (SwiftShader) and an injected hook replacing `requestAnimationFrame` / `performance.now` / input listeners so `game_run(time_now)` steps deterministically.

### 6. `patronus-ai/speedrun_bench`
- **Commit:** `8824f0eac7cc2081c364316a2229d8b85996f0b3` (`8824f0e`)
- **License:** **NO LICENSE FILE** at repo root and no license statement in `README.md`. Treat as reference-only / all-rights-reserved unless clarified with upstream.
- **Actual files verified:**
  - `games.lock` pins 3 external game repos:
    - `supertux`: `patronus-ai/supertux-speedrun` @ `13986ddd56fe73dada6eeacf5f5b1eb2397f50d3` (`speedrun-bench`)
    - `tuxemon`: `patronus-ai/tuxemon-speedrun` @ `7eec88e9ad120fc85c4174324966fdef02eded89` (`speedrun-bench`)
    - `stk`: `patronus-ai/stk-ghosts` @ `339cfeb6624669ed6a84a7e2f61801643fa09ebe` (`speedrun-bench`)
  - Container/isolation stack: `sandbox/docker-compose.base.yml` defines internal `agentnet` (`internal: true`, default `172.18.0.0/16`) + `netout` egress only via `proxy` (`Dockerfile.proxy` + `tinyproxy.conf` + `sandbox/filter`). Per-game compose files for `{stk,supertux,tuxemon}-{scratch,seeded}`.
  - Scorer adapter protocol: `scripts/scorers/_lib.sh` defines a 4-verb stdout `KEY=value` protocol (`vocab`, `score <cand>`, `verify <path>`, `post`) for `supertux.sh`, `supertuxkart.sh`, `tuxemon.sh`.
  - Eval HTTP services: `scripts/{stk,stx,tux}_eval_service.py` run `ThreadingHTTPServer` enforcing:
    - `EVAL_BUDGET` cap (with `EVAL_BUDGET=0` disabling agent self-scoring).
    - `X-Eval-Secret` header matched against `EVAL_RESET_SECRET` (popped from env at startup so only the orchestrator holds it) for `POST /reset_turn` and privileged oracle calls.
    - Anti-cheat validation (e.g., `stk_eval_service.py` `_reject_header` and `_reject_warps` to block rescue/teleport cheats).
- **Smoke result:** Static inspection only (`docker` not installed; repo also notes ~15 GB disk + `emsdk 6.0.8` + `vcpkg` + `uv` required).
- **Adapter spec (pattern reference, NOT a direct game):**
  - Mirror the **scorer isolation** pattern in `open-tas-bench`: separate oracle HTTP/subprocess evaluator, `EVAL_RESET_SECRET`-gated privileged re-verification, and anti-warp tape validation before scoring.
  - **Next steps:** Do NOT vendor code until upstream adds an explicit license; adopt the architectural contract (`vocab` / `score` / `verify`) independently in `harness/runner.py` when ready.
