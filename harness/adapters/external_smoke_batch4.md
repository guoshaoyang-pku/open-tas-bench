# External Real-Repo Smoke Test Report — Batch 4

Generated: `2026-12-25T16:31:00+08:00`  
Host: `Mac.lan` (`Darwin arm64`)  
Clone root: `/tmp/open-tas-ext-batch4/`  
Source catalog: `data/games.json` (read-only)  
Excluded Batch 1: `ninja-game`, `javascript-tiny-platformer`, `q1k3`, `rush`, `baba-is-auto`, `speedrun_bench`  
Excluded Batch 2: `2048`, `PuzzleScript`, `t-rex-runner`, `gym-sokoban`, `Open-Golf`, `noiz2sa`  
Excluded Batch 3: `javascript-racer`, `javascript-tetris`, `underrun`, `HTML5-Asteroids`, `airaccel`, `nullpomino`

## Host Toolchain Snapshot

- **Available**: `git`, `python3 3.14.7`, `node v26.3.0`, `npm 11.16.0`, `clang`, `gcc`, `g++`, `make`, `sdl2-config`, `dotnet`
- **Missing**: JDK (`java`/`javac` are macOS stubs only), `mvn`, `gradle`, `ant`, `cmake`, `pkg-config`, `cargo`/`rustc`, `go`, `lua`/`love`, `godot`, `emcc`

## Summary Table

| # | Repo | Language | License (Verified) | Pinned SHA | Smoke Status | Effort |
|---|---|---|---|---|---|---|
| 1 | [`taniarascia/sokoban`](https://github.com/taniarascia/sokoban) | JavaScript | MIT (`LICENSE`) | `23ee71c4` | `pass_headless_deterministic` | `easy` |
| 2 | [`jakesgordon/javascript-breakout`](https://github.com/jakesgordon/javascript-breakout) | JavaScript | MIT (`LICENSE`) | `eed59e2a` | `pass_headless_deterministic` | `easy` |
| 3 | [`ghewgill/puzzles`](https://github.com/ghewgill/puzzles) | C | MIT (`LICENCE`) | `01c3e382` | `pass_native_build_and_deterministic` | `easy` |
| 4 | [`patorjk/JavaScript-Snake`](https://github.com/patorjk/JavaScript-Snake) | JavaScript | MIT (`LICENSE`) | `3243086c` | `syntax_ok` | `easy` |
| 5 | [`iamkun/tower_game`](https://github.com/iamkun/tower_game) | JavaScript | MIT (`LICENSE`*) | `c6fa84af` | `syntax_ok_missing_npm_deps` | `medium` |
| 6 | [`js13kGames/13th-floor`](https://github.com/js13kGames/13th-floor) | TypeScript | MIT (`LICENSE`) | `21c2274b` | `syntax_ok_missing_npm_deps` | `medium` |

*\*Note: `iamkun/tower_game` has an authoritative MIT `LICENSE` at repo root (2018 BMQB, Inc), while `package.json` contains boilerplate `"license": "ISC"`.*

## Per-Repo Details

### 1. `taniarascia/sokoban`
- **URL**: https://github.com/taniarascia/sokoban
- **Commit SHA**: `23ee71c46566506d85445130c78dfae2b6347792`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: minimal `document.querySelector('canvas')` 2D context stub.
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 4/4 `.js` files passed.
  - Headless Node ES module run (`Sokoban.js`, stepping `move(findPlayerCoords(), dir)`):
    - Run 1 (`['right', 'right', 'down', 'right', 'down']`): `player={x: 5, y: 4}`, `sha256=590c9e4382e2a773bd9fdfa6444446eff5cfbaf3073ef9ed55f6744cabffc840`
    - Run 2 (same moves): identical SHA-256
    - Run 3 (`['left', 'right', 'right']`): `player={x: 3, y: 2}`, `sha256=c6e37c8147c94a80b8e06ac99cfe1e0d80a82a3ca906e96476360e2f841e753e`
- **Determinism notes**: Zero `Math.random()`, `Date.now()`, `performance.now()`, `requestAnimationFrame`, or timer calls anywhere in the repo. Pure discrete grid state machine.
- **Integration effort**: `easy`

### 2. `jakesgordon/javascript-breakout`
- **URL**: https://github.com/jakesgordon/javascript-breakout
- **Commit SHA**: `eed59e2affa9423b93d2ac8ff93061bb88b33284`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: minimal DOM/Canvas/`soundManager` stubs.
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 7/7 `.js` files passed.
  - Headless Node VM (`game.js` + `breakout.js` + `levels.js`, fixed `dt=1/60s`, 300 steps after `court.reset(0)`, `court.resize()`, `paddle.reset()`, `ball.reset({launch: false})`, `ball.launchNow()`):
    - Run 1 (seed 42, seq A): `score=75`, `lives=2`, `paddle_x=110`, `ball_x=152`, `numhits=1`, `sha256=8144384f385f275fa398e88f515a27e147d15a2a5c4a3034e5391cbf7d4bc73a`
    - Run 2 (seed 42, seq A): identical SHA-256
    - Run 3 (seed 99, seq B): `score=75`, `lives=2`, `paddle_x=446`, `ball_x=488`, `numhits=1`, `sha256=bfa67be7d253807bedb912b7a021e2ee81d8347f097073beb1f3698c75a5ac1c`
- **Determinism notes**: Same `Game`/`update(dt)` architecture as `javascript-racer` and `javascript-tetris`. Only 1 `Math.random()` (`game.js:320`) and 1 game `Date.now()` (`game.js:332`; the other 4 are inside vendored `soundmanager2`).
- **Integration effort**: `easy`

### 3. `ghewgill/puzzles`
- **URL**: https://github.com/ghewgill/puzzles
- **Commit SHA**: `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- **License**: MIT (`LICENCE`) — verified
- **Host deps**: Available: `clang`, `make`. Missing: GTK/Cocoa GUI (not needed for headless `STANDALONE_SOLVER` or `nullfe.c` builds).
- **Smoke result (`pass_native_build_and_deterministic`)**:
  - Compiled `puzzles_lightup_solver` cleanly (89K Darwin arm64 binary) with:
    `clang -O2 -DSTANDALONE_SOLVER -o /tmp/open-tas-ext-batch4/puzzles_lightup_solver lightup.c random.c malloc.c misc.c dsf.c combi.c nullfe.c -lm`
  - Determinism verification:
    - Run 1 (`3x3:c1aBa2a`): `rc=0`, `sha256=957a24a5ca06ab3a4954333ccc31f57f0842aef7d242fd7300e2423b257149f7`
    - Run 2 (`3x3:c1aBa2a`): identical SHA-256
    - Run 3 (`3x3:a2aBa1c`): `rc=0`, `sha256=51dab5e32611b15ad7d626ea6472a1b5662e24cdf9f55fced1d0ef401f246476`
- **Determinism notes**: Pure C puzzle engine (66 `.c` files, 18 `.h` files) decoupled cleanly via `nullfe.c` and built-in `random.c`. Zero external dependencies beyond `libm`.
- **Integration effort**: `easy`

### 4. `patorjk/JavaScript-Snake`
- **URL**: https://github.com/patorjk/JavaScript-Snake
- **Commit SHA**: `3243086c0badb4b4c6bedfe6d95d5a52a7caaa88`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`, `npm 11.16.0`. Missing: DOM/CSS stubs (or headless Chromium); `parcel` only if bundling.
- **Smoke result (`syntax_ok`)**:
  - `node --check`: 3/3 `.js` files passed (`src/js/snake.js` 1,606 lines, `src/js/init.js`, `src/js/ai-init.js`).
  - Ships with `src/ai-example.html` and `src/js/ai-init.js`.
- **Determinism notes**: Only 1 `Math.random()` call (`src/js/snake.js:634`), 0 `Date.now()`/`performance.now()`/`requestAnimationFrame`, and 4 DOM timers (`src/js/snake.js:242,405,457,470`).
- **Integration effort**: `easy`

### 5. `iamkun/tower_game`
- **URL**: https://github.com/iamkun/tower_game
- **Commit SHA**: `c6fa84afe179b661fa71cf7cc8788d0c47ca2875`
- **License**: MIT (`LICENSE`, 2018 BMQB, Inc) — verified (`package.json` lists boilerplate `ISC`).
- **Host deps**: Available: `node v26.3.0`, `npm 11.16.0`. Missing: `node_modules` (`cooljs`, `webpack 4`, `babel-loader`).
- **Smoke result (`syntax_ok_missing_npm_deps`)**:
  - `node --check`: 13/13 `.js` files passed.
  - Core logic modules inspected: `src/utils.js` (swing/land velocity equations, scoring, failure rules), `src/constant.js`, `src/block.js`, `src/hook.js`.
- **Determinism notes**: Core physics/scoring functions in `src/utils.js` are pure deterministic functions of `(successCount, time)`. Only decorative clouds call `Math.random()` (`src/cloud.js:8`); `hardMode` calls `engine.utils.random(0.35, 0.55)` for rope height.
- **Integration effort**: `medium`

### 6. `js13kGames/13th-floor`
- **URL**: https://github.com/js13kGames/13th-floor
- **Commit SHA**: `21c2274be34e97c309db0d396f4caf56fbd5f270`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0` (native TS type-stripping), `npm 11.16.0`. Missing: `node_modules` (`vite`, `typescript`, `roadroller`, etc.), WebGL/DOM stubs or headless Chromium.
- **Smoke result (`syntax_ok_missing_npm_deps`)**:
  - `node --check`: 43/44 `.ts`/`.js` files passed (only ambient `src/vite-game.d.ts` failed as expected under Node type-stripping).
  - Subsystems inspected: `src/core/first-person-player.ts`, `src/core/controls.ts`, `src/core/state-machine.ts`, `src/engine/physics/surface-collision.ts`, `src/ai/enemy-ai.ts`, `src/ai/ai-nav-points.ts`.
- **Determinism notes**: Zero `Date.now()` or `performance.now()` calls; single `requestAnimationFrame` loop (`src/index.ts:30`). 14 `Math.random()` calls and 5 gameplay timers require seeding/virtualization alongside WebGL stubs or headless Chromium.
- **Integration effort**: `medium`
