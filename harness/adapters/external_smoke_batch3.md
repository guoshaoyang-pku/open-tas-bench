# External Real-Repo Smoke Test Report — Batch 3

Generated: `2026-12-25T16:20:00+08:00`  
Host: `Mac.lan` (`Darwin arm64`)  
Clone root: `/tmp/open-tas-ext-batch3/`  
Source catalog: `data/games.json` (read-only)  
Excluded Batch 1: `ninja-game`, `javascript-tiny-platformer`, `q1k3`, `rush`, `baba-is-auto`, `speedrun_bench`  
Excluded Batch 2: `2048`, `PuzzleScript`, `t-rex-runner`, `gym-sokoban`, `Open-Golf`, `noiz2sa`

## Host Toolchain Snapshot

- **Available**: `git`, `python3 3.14.7`, `node v26.3.0`, `npm 11.16.0`, `clang`, `gcc`, `g++`, `make`, `sdl2-config`, `dotnet`
- **Missing**: JDK (`java`/`javac` are macOS stubs only), `mvn`, `gradle`, `ant`, `cmake`, `pkg-config`, `cargo`/`rustc`, `go`, `lua`/`love`, `godot`, `emcc`

## Summary Table

| # | Repo | Language | License (Verified) | Pinned SHA | Smoke Status | Effort |
|---|---|---|---|---|---|---|
| 1 | [`jakesgordon/javascript-racer`](https://github.com/jakesgordon/javascript-racer) | JavaScript/HTML | MIT (`LICENSE`) | `3e8a060b` | `pass_headless_deterministic` | `easy` |
| 2 | [`jakesgordon/javascript-tetris`](https://github.com/jakesgordon/javascript-tetris) | JavaScript/HTML | MIT (`LICENSE`) | `e5c0c42f` | `pass_headless_deterministic` | `easy` |
| 3 | [`phoboslab/underrun`](https://github.com/phoboslab/underrun) | JavaScript | MIT (`LICENSE.md`*) | `f933e291` | `pass_syntax_and_rng_deterministic` | `medium` |
| 4 | [`dmcinnes/HTML5-Asteroids`](https://github.com/dmcinnes/HTML5-Asteroids) | JavaScript | MIT (`LICENSE`) | `930301cb` | `syntax_ok` | `easy` |
| 5 | [`Fragsurf/airaccel`](https://github.com/Fragsurf/airaccel) | TypeScript | MIT (`LICENSE`*) | `09c85458` | `syntax_ok_missing_npm_deps` | `medium` |
| 6 | [`nullpomino/nullpomino`](https://github.com/nullpomino/nullpomino) | Java | BSD-3-Clause (`LICENSE`) | `4de098dd` | `static_ok_blocked_missing_jdk_maven` | `hard` |

*\*Note: `phoboslab/underrun` and `Fragsurf/airaccel` have authoritative MIT license files at repo root (`LICENSE.md` / `LICENSE`), while their `package.json` files contain boilerplate `"license": "ISC"`.*

## Per-Repo Details

### 1. `jakesgordon/javascript-racer`
- **URL**: https://github.com/jakesgordon/javascript-racer
- **Commit SHA**: `3e8a060b5900755db27f899612a74a77427c853e`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: minimal DOM/Canvas/`HTMLElement` stubs for headless VM runs.
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 4/4 `.js` files passed.
  - Headless Node VM (`common.js` + `v4.final.html` inline script, `dt=1/60s`, 300 steps, `keyFaster=true`, seeded LCG):
    - Run 1 (seed 42): `position=21014.333272`, `speed=3208.368762`, `sha256=535d021d0a776eeafee00dcf56a13aa09e26d553ec8c5b4ec1867e1cb3e8fd2e`
    - Run 2 (seed 42): identical SHA-256
    - Run 3 (seed 99): `position=29900`, `speed=12000`, `sha256=a5a8c0c80f01a77289cd27675f476d80af63d33a1e1642b03a232428c118a3be`
- **Determinism notes**: Strictly deterministic when `Math.random` is seeded, `Date.now` is virtualized, and `update(1/60)` is stepped directly. Requires `HTMLElement` and `document.createElement` stubs (used by `common.js` `Dom.get` and `Game.stats`).
- **Integration effort**: `easy`

### 2. `jakesgordon/javascript-tetris`
- **URL**: https://github.com/jakesgordon/javascript-tetris
- **Commit SHA**: `e5c0c42f7dac0f3514a55eff656c6e22e95d68ed`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: minimal DOM/Canvas stubs for headless VM runs.
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 1/1 `.js` file (`stats.js`) and extracted inline `index.html` script (14,629 chars) passed.
  - Headless Node VM (`dt=1/60s`, 180 steps, scripted `DIR` action queue, seeded LCG):
    - Run 1 (seed 42): `current={type: "blue", x: 1, y: 9, dir: 1}`, `next="green"`, `sha256=8b4f4fb871e2a685326eaad47be45d9ef4333b7a87219e07048bf1b4ea5d1ca8`
    - Run 2 (seed 42): identical SHA-256
    - Run 3 (seed 99): `current={type: "blue", x: 2, y: 9, dir: 1}`, `next="green"`, `sha256=51891f54c3d499b4a2800179a46e06caa27f803a0538b874dc4e11348e640a8`
- **Determinism notes**: Only 1 `Math.random()` call and 1 `Date.now()` call in the inline game logic. Driving `update(1/60)` with injected `actions[]` produces bit-exact reproducible state.
- **Integration effort**: `easy`

### 3. `phoboslab/underrun`
- **URL**: https://github.com/phoboslab/underrun
- **Commit SHA**: `f933e29152d7fc1ca61d4b3eaa8b29551d7d7a62`
- **License**: MIT (`LICENSE.md`, 2018 Dominic Szablewski) — verified (`package.json` lists boilerplate `ISC`).
- **Host deps**: Available: `node v26.3.0`. Missing: `node_modules` (`uglify-es` for `build.sh`), WebGL/Audio stubs or headless Chromium.
- **Smoke result (`pass_syntax_and_rng_deterministic`)**:
  - `node --check`: 19/19 `.js` files in `source/` passed.
  - Headless Node VM check of `source/random.js` (64 samples):
    - Seed 42 (run 1 & 2): `first5=[2873, 52, 7290, 3256, 3927]`, `sha256=8b76d5477a27d96b382f3bd97e6d56507b5f5168c03c2b18793978b03a90c484`
    - Seed 99: `first5=[2881, 49, 7283, 3220, 3812]`, `sha256=a96f622c3f7215c21855d6ed0f35a7cbb56ae45d7a48c970e6680f993ec6110a`
  - `build/` contains `dummy.txt` only (unbuilt in upstream repo).
- **Determinism notes**: Zero `Math.random()` calls in `source/`; uses built-in deterministic PRNG `source/random.js`. Loop uses `performance.now()` (`source/game.js:13,180`) and `requestAnimationFrame` (`source/game.js:233`).
- **Integration effort**: `medium`

### 4. `dmcinnes/HTML5-Asteroids`
- **URL**: https://github.com/dmcinnes/HTML5-Asteroids
- **Commit SHA**: `930301cbda83ed3b120f64b801d937d077ee2da0`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: DOM/Canvas/jQuery 1.4.1 stubs (or headless Chromium).
- **Smoke result (`syntax_ok`)**:
  - `node --check`: 4/4 `.js` files passed (`game.js` 1,218 lines, `ipad.js`, `jquery-1.4.1.min.js`, `vector_battle_regular.typeface.js`).
  - Entrypoints identified: `mainLoop` (`game.js:1127`), `requestAnimationFrame` (`game.js:1117`), `setInterval/setTimeout` (`game.js:1123`), `Date.now` (`game.js:942,967,969,974,977`), `Math.random` (`game.js:399,486,493,524,534`), `GridNode` (`game.js:721`).
- **Determinism notes**: Delta-based sprite simulation; requires stubbing Canvas 2D, jQuery bindings, RAF/timers, `Date.now()`, and seeding `Math.random()`.
- **Integration effort**: `easy`

### 5. `Fragsurf/airaccel`
- **URL**: https://github.com/Fragsurf/airaccel
- **Commit SHA**: `09c85458a1989cf57e49152e0603395acac37e50`
- **License**: MIT (`LICENSE`, 2024 Fragsurf) — verified (`package.json` lists boilerplate `ISC`).
- **Host deps**: Available: `node v26.3.0` (native TS type-stripping), `npm 11.16.0`. Missing: `node_modules` (`@babylonjs/core`, `@babylonjs/havok` WASM, `vite`, `vue`, `typescript`, `sass`, `protobufjs`, `pako`).
- **Smoke result (`syntax_ok_missing_npm_deps`)**:
  - `node --check`: 13/13 `.ts`/`.js` files in `src/` passed.
  - Core modules present: `airaccel.ts`, `gameloop.ts`, `gamephysics.ts`, `player/playercontroller.ts`, `player/clientinput.ts`, `map/gbformat.ts`, `map/gbmap.ts`.
- **Determinism notes**: Core movement has zero `Math.random()` calls (only `devtest/havoktest.ts` uses it). Uses `performance.now()` in `gameloop.ts` (lines 33, 38, 49, 84) and BabylonJS/Havok WASM physics.
- **Integration effort**: `medium`

### 6. `nullpomino/nullpomino`
- **URL**: https://github.com/nullpomino/nullpomino
- **Commit SHA**: `4de098dd0b48d991247313d8dba30b9721e6f9d9`
- **License**: BSD-3-Clause (`LICENSE`) — verified
- **Host deps**: Available: none for Java build. Missing: JDK 8+ (macOS `/usr/bin/java` is stub only), Apache Maven (`mvn`).
- **Smoke result (`static_ok_blocked_missing_jdk_maven`)**:
  - 251 `.java` files inspected across Maven multi-module layout (`nullpomino-parent/pom.xml`, `nullpomino-core/pom.xml`, `nullpomino-run/pom.xml`), targeting Java 1.8 (`maven-compiler-plugin 3.1`).
  - First-class replay subsystem confirmed: `ReplayData.java` (145 lines, `DEFAULT_ARRAYLIST_SIZE = 60 * 60 * 10` = 36,000 frames / 10 min at 60 Hz).
- **Determinism notes**: Core engine (`nullpomino-core`) is decoupled from SDL/Slick GUIs and already uses frame-indexed raw input replay data. Very strong TAS benchmark candidate once JDK 8+ and Maven are installed.
- **Integration effort**: `hard` (host toolchain gap; moderate adapter work once JDK/Maven exist)
