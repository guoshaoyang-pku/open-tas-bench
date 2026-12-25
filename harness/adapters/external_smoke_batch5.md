# External Real-Repo Smoke Test Report — Batch 5

Generated: `2026-12-25T16:59:00+08:00`  
Host: `Mac.lan` (`Darwin arm64`)  
Clone root: `/tmp/open-tas-ext-batch5/`  
Source catalog: `data/games.json` (read-only)  
Excluded Batch 1: `ninja-game`, `javascript-tiny-platformer`, `q1k3`, `rush`, `baba-is-auto`, `speedrun_bench`  
Excluded Batch 2: `2048`, `PuzzleScript`, `t-rex-runner`, `gym-sokoban`, `Open-Golf`, `noiz2sa`  
Excluded Batch 3: `javascript-racer`, `javascript-tetris`, `underrun`, `HTML5-Asteroids`, `airaccel`, `nullpomino`  
Excluded Batch 4: `taniarascia/sokoban`, `javascript-breakout`, `ghewgill/puzzles`, `JavaScript-Snake`, `tower_game`, `13th-floor`

## Host Toolchain Snapshot

- **Available**: `git`, `python3 3.14.7`, `node v26.3.0`, `npm 11.16.0`, `clang`, `gcc`, `g++`, `make`, `sdl2-config`, `dotnet`
- **Missing**: JDK (`java`/`javac` are macOS stubs only), `mvn`, `gradle`, `ant`, `cmake`, `pkg-config`, `cargo`/`rustc`, `go`, `lua`/`love`, `godot`, `emcc`

## Summary Table

| # | Repo | Language | License (Verified) | Pinned SHA | Smoke Status | Effort |
|---|---|---|---|---|---|---|
| 1 | [`js13kGames/xx142-b2exe`](https://github.com/js13kGames/xx142-b2exe) | JavaScript | MIT (`LICENSE`) | `e85923f5` | `pass_headless_deterministic` | `easy` |
| 2 | [`giotiskl/Canvas-Bird`](https://github.com/giotiskl/Canvas-Bird) | JavaScript | MIT (`LICENSE`) | `9337781a` | `pass_headless_deterministic` | `easy` |
| 3 | [`ctbot000/rhythm-game`](https://github.com/ctbot000/rhythm-game) | JavaScript | MIT (`LICENSE`) | `1a42d2e0` | `pass_headless_deterministic` | `easy` |
| 4 | [`StrykerKKD/SpaceInvaders`](https://github.com/StrykerKKD/SpaceInvaders) | JavaScript | MIT (`LICENSE`) | `6de3f7cf` | `syntax_ok` | `medium` |
| 5 | [`js13kGames/radius-raid`](https://github.com/js13kGames/radius-raid) | JavaScript | MIT (`LICENSE.md`) | `556f01b1` | `syntax_ok` | `easy` |
| 6 | [`fabiottini/ricochet-robot`](https://github.com/fabiottini/ricochet-robot) | JavaScript | MIT (`LICENSE.txt`) | `345679d1` | `syntax_ok` | `medium` |

## Per-Repo Details

### 1. `js13kGames/xx142-b2exe`
- **URL**: https://github.com/js13kGames/xx142-b2exe
- **Commit SHA**: `e85923f5728742cd462c958a7b25f72ec385d7ca`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`, `npm 11.16.0`. Missing: WebGL/Canvas `Draw` and `Sounds` stubs (or headless Chromium) for full rendering.
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 26/26 `.js` files passed.
  - Headless Node VM (`settings.js`, `math.js`, `vectors.js`, `collision.js`, `levels.js`, `level.js`, `player.js`, `ghost.js`, `game.js`, stepping `p.move(btn)` for 120 ticks on `levels[0]`):
    - Run 1 (`inpA`): `pos={x: 501.9, y: 716}`, `sha256=b4b4193c476fe54c735d1360a17a814b31dfba7d9583c75078204fabb1a4d6d8`
    - Run 2 (`inpA`): identical SHA-256
    - Run 3 (`inpB`): `pos={x: 501.9, y: 708.0471}`, `sha256=3fefe8f1e86e946d848b83c5b1dcd670727fb36bac0045e2ce8a43de080b6bdf`
- **Determinism notes**: Fixed-tick (`settings_tps`) simulation with built-in `Ghost` replay history (`history[currentTick] = player.move(buttons)`). Zero `Math.random()`, `Date.now()`, or `performance.now()` calls in `src/` (excluding `jsfxr.min.js`, `scripts/`, `levels-compiler/`).
- **Integration effort**: `easy`

### 2. `giotiskl/Canvas-Bird`
- **URL**: https://github.com/giotiskl/Canvas-Bird
- **Commit SHA**: `9337781a4d4f9da7aa9d6c652bd559f5df907a68`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: minimal DOM/Canvas/`Image`/`Audio` stubs for headless runs.
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 1/1 `.js` file passed (`app.js`, 315 lines).
  - Headless Node VM (seeded LCG `Math.random`, virtualized `Date.now` advancing +34ms/frame, manual `rAF` stepping for 90 frames):
    - Run 1 (seed 42, jumps `[10, 30, 50, 70]`): `player_y=-125.75`, `player_v=3`, `sha256=e48426f9aabfe5d555f206fe7d59443ff67e0843e3828f54798848ee91d4d7f1`
    - Run 2 (seed 42, jumps `[10, 30, 50, 70]`): identical SHA-256
    - Run 3 (seed 99, jumps `[15, 45]`): `player_y=-157`, `player_v=0.75`, `sha256=4677610abb764d9fb5bd7fb737e0744145808485bfff2fe4242a8079fa09495a`
- **Determinism notes**: Single 315-line file with 1 `Math.random()` (`app.js:23`), 4 `Date.now()` (`app.js:85,88,109,149`), and 1 `requestAnimationFrame` (`app.js:208`). Note: `player` is implicitly global.
- **Integration effort**: `easy`

### 3. `ctbot000/rhythm-game`
- **URL**: https://github.com/ctbot000/rhythm-game
- **Commit SHA**: `1a42d2e082cdf3890b4fca886484973db49df0e2`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: Web Audio API and DOM stubs (or headless Chromium) for the live audio/UI loop in `js/audio.js` and `js/game.js`.
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 6/6 `.js` files passed.
  - Native Node ES module test (`renderSong` from `js/songs.js` + `buildChart` from `js/chart.js`; 4 songs: `cherry-byte`, `neon-drive`, `glass-rain`, `midnight-protocol`; 3 difficulties: `easy`, `normal`, `hard`):
    - Run 1 (`cherry-byte`, `hard`, 100 BPM): `note_count=432`, `sha256=43d645d61b2bc6cbdc8758c587ec27cbc40f8fd6a845841f82b453f928711f82`
    - Run 2 (`cherry-byte`, `hard`, 100 BPM): identical SHA-256
    - Run 3 (`cherry-byte`, `normal`, 100 BPM): `note_count=243`, `sha256=0bdcc290ef893b020390e8226a38a23bb2aa22e4134bff640010344649ad1487`
- **Determinism notes**: Zero RNG/clock/timer calls in `js/chart.js` and `js/songs.js`; scoring helpers (`judgeFor`, `comboMultiplier`, `noteValue`, `gradeFor`) are pure functions.
- **Integration effort**: `easy`

### 4. `StrykerKKD/SpaceInvaders`
- **URL**: https://github.com/StrykerKKD/SpaceInvaders
- **Commit SHA**: `6de3f7cfe5ec0cc07e8a437bd80af7b6246c3c1d`
- **License**: MIT (`LICENSE`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: headless Chromium or Phaser/DOM/Canvas/AMD shims for vendored `phaser-no-physics.min.js`.
- **Smoke result (`syntax_ok`)**:
  - `node --check`: 16/16 `.js` files passed.
  - Clean modular layout under `assets/javascript/module/` (`Aliens.js`, `Player.js`, `Bullets.js`, `Explosions.js`, `HUD.js`, `Level.js`).
- **Determinism notes**: Zero `Math.random()`, `Date.now()`, `performance.now()`, `rAF`, or timer calls in game modules; all 22/14/0/20/14 hits live inside vendored Phaser/RequireJS/built bundles.
- **Integration effort**: `medium`

### 5. `js13kGames/radius-raid`
- **URL**: https://github.com/js13kGames/radius-raid
- **Commit SHA**: `556f01b1fe8162d435729640e5e6c9e1d9363dc1`
- **License**: MIT (`LICENSE.md`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: DOM/Canvas/Audio/`localStorage` stubs (or headless Chromium).
- **Smoke result (`syntax_ok`)**:
  - `node --check`: 17/17 `.js` files passed.
  - Vanilla global-namespace (`$`) modular shooter with zero build step or npm dependencies.
- **Determinism notes**: Excluding vendored `jsfxr.js`, game code has 6 `Math.random()` (`js/util.js:14`, `js/definitions.js:345,441`, `js/game.js:926`, `js/particleemitter.js:10,11`), 2 `Date.now()` (`js/game.js:759,1069`), 1 `rAF` (`js/util.js:4`), and 1 timer (`js/util.js:4`).
- **Integration effort**: `easy`

### 6. `fabiottini/ricochet-robot`
- **URL**: https://github.com/fabiottini/ricochet-robot
- **Commit SHA**: `345679d179020e06381f28c9a86580777d7656de`
- **License**: MIT (`LICENSE.txt`) — verified
- **Host deps**: Available: `node v26.3.0`. Missing: jQuery/DOM stubs (or headless Chromium) and decoupling from `timerManager.js` UI timers.
- **Smoke result (`syntax_ok`)**:
  - `node --check`: 12/12 `.js` files passed.
  - Puzzle board/robot state lives in `js/robotManager.js` and `js/tableManager.js`.
- **Determinism notes**: Zero `Date.now()`, `performance.now()`, or `rAF` calls in game code (excluding vendored `jquery.js`); 2 `Math.random()` (`js/generic.js:197,207`) and 13 timers (mostly `js/robotComunication.js`).
- **Integration effort**: `medium`
