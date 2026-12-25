# External Real-Repo Smoke Test Report — Batch 7

Generated: `2026-12-25T17:17:00+08:00`  
Host: `Mac.lan` (`Darwin arm64`, `Darwin 25.5.0 RELEASE_ARM64_T6050`)  
Clone root: `/tmp/open-tas-ext-batch7/`  
Source catalog: `data/games.json` (read-only, 219 entries, 0 overlaps verified across `data/games.json` and Batches 1–6)

## Host Toolchain Snapshot

- **Available**: `git` (`/usr/bin/git`), `python3` (`/opt/homebrew/bin/python3`), `node v26.3.0` (`/opt/homebrew/bin/node`), `clang` (`Apple clang version 15.0.0`)

## Summary Table

| # | Repo | Language | License (Verified) | Pinned SHA | Smoke Status | Effort |
|---|---|---|---|---|---|---|
| 1 | [`js13kGames/out-of-office`](https://github.com/js13kGames/out-of-office) | JavaScript | Apache-2.0 (`LICENSE`) | `85075a69` | `pass_headless_deterministic` | `easy` |
| 2 | [`js13kGames/rainbowball-2`](https://github.com/js13kGames/rainbowball-2) | JavaScript | Apache-2.0 (`LICENSE`) | `c206d73c` | `pass_headless_deterministic` | `easy` |
| 3 | [`kereszteszsolt/clear-field`](https://github.com/kereszteszsolt/clear-field) | JavaScript | MIT (`LICENSE`) | `edd9b1a4` | `pass_headless_deterministic` | `easy` |
| 4 | [`jvns/snake`](https://github.com/jvns/snake) | C | MIT (`LICENSE`) | `7b900e73` | `pass_headless_deterministic` | `easy` |
| 5 | [`JoshuaS3/ncurses-minesweeper`](https://github.com/JoshuaS3/ncurses-minesweeper) | C | MIT (`LICENSE`) | `48085a20` | `syntax_ok` | `medium` |
| 6 | [`vicentebolea/Pong-curses`](https://github.com/vicentebolea/Pong-curses) | C | MIT (`LICENSE`) | `49176bc8` | `syntax_fail_legacy_c` | `easy` |

*Screened out before Batch 7 finalization*: `gamersi/jspong` (`79bd2614`) — README claims MIT license, but the repository contains no `LICENSE` file.

## Per-Repo Details

### 1. `js13kGames/out-of-office`
- **URL**: https://github.com/js13kGames/out-of-office
- **Commit SHA**: `85075a690e4096dbb7cdd37fc8fbe76ad53d6835`
- **License**: Apache-2.0 (`LICENSE`) — verified
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 23/23 `.js` files passed (`17 src/*.js` + `6 tools/*.js`).
  - Static scan: 1 `Math.random()`, 0 `Date.now()`, 0 `new Date`, 0 `performance.now()`, 6 `requestAnimationFrame`, 0 timers.
  - Headless Node VM (minimal Canvas/DOM Proxy stubs, no `node-canvas` needed, `seed=42`, `dif=1`, `newGame()`, `fire=1`, 120 `tick()` calls):
    - Run 1 (`mode=0`): `px=1454, py=720, enemies=12, bullets=28, sha256=d44506799a69581df93931aacff687dd1c3999e5bb2af08287fca90d47d10a6a`
    - Run 2 (`mode=0`): identical SHA-256
    - Run 3 (`mode=1`): `px=1106, py=720, enemies=12, bullets=28, sha256=5c75fe2c1a1772983384dca531225251d5202c5b2ddcff9491bf536405f184d7` (diverged)
- **Determinism notes**: Fixed-tick arena survival shooter with built-in Lehmer PRNG and an existing headless `tools/sim.js` bot harness.
- **Integration effort**: `easy`

### 2. `js13kGames/rainbowball-2`
- **URL**: https://github.com/js13kGames/rainbowball-2
- **Commit SHA**: `c206d73c1282f97bd2804a4bee883038c26e8595`
- **License**: Apache-2.0 (`LICENSE`) — verified
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 25/25 `.js` files passed (`20 src/*.js` + `5 tools/*.js`).
  - Static scan: 0 `Math.random()`, 0 `Date.now()`, 0 `new Date`, 0 `performance.now()`, 4 `requestAnimationFrame`, 0 timers, 0 `crypto.getRandomValues`.
  - Headless Node VM (`seed=1337`, `tutSeen=1`, `tipI=-1`, `newSquad()`, `newMatch()`, `st='play'`, 120 `tick()` calls):
    - Run 1 (`mode=0`): `ball=(247.3992, 236.4101), hero=(242.4495, 241.3598), sha256=3e44940829557a0426a43a5503d6db40ecc402e874fbeba326a1d97390ec7b24`
    - Run 2 (`mode=0`): identical SHA-256
    - Run 3 (`mode=1`): `ball=(156.804, 451.2192), hero=(93.515, 444.8994), sha256=c485bd9946fd59c26b72e2dca7d3ffd1ee01b9e6f9d2455204290803818af48a` (diverged)
- **Determinism notes**: Zero ambient RNG/clock calls across all 25 JS files; uses built-in Lehmer PRNG (`seed = seed * 16807 % 2147483647`).
- **Integration effort**: `easy`

### 3. `kereszteszsolt/clear-field`
- **URL**: https://github.com/kereszteszsolt/clear-field
- **Commit SHA**: `edd9b1a4d2144e4f626f76995b7e27ad8b761635`
- **License**: MIT (`LICENSE`) — verified
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 2/2 `.js` files passed (`js/app.js`, `js/game.js`).
  - Direct CommonJS `require('./js/game.js')` (zero DOM stubs, injectable `random: mulberry32(42)`, `9x9` board with 10 mines):
    - Run 1 (`mode=0`): `status=playing, revealed=63, flagged=0, sha256=051f19f85ef4decec9859a8129218ce66725ce5b1a33ef20955d166829944fd8`
    - Run 2 (`mode=0`): identical SHA-256
    - Run 3 (`mode=1`): `status=playing, revealed=63, flagged=1, sha256=6c7c6f854466359ccd9974221138985a029b142d9c5801cbfb21a8263469c582` (diverged)
- **Determinism notes**: Exports `{ Game, STATUS }` via `module.exports` with built-in RNG dependency injection (`random` option defaulting to `Math.random`).
- **Integration effort**: `easy`

### 4. `jvns/snake`
- **URL**: https://github.com/jvns/snake
- **Commit SHA**: `7b900e732b39c58bccfa8fab9fef9a36d4161392`
- **License**: MIT (`LICENSE`) — verified
- **Smoke result (`pass_headless_deterministic`)**:
  - `clang -fsyntax-only -std=c11`: 3/3 `.c` files passed.
  - Headless C binary (`/tmp/snake_smoke`) linking `src/backend.c` directly (zero `ncurses` dependency), `srand(42)`, 18 `move_snake()` steps on `40x20` board:
    - Run 1 (`mode=0`): `steps=18, head=(5,6), fnv1a64=e2a0e162ecad5f57`
    - Run 2 (`mode=0`): identical FNV-1a64
    - Run 3 (`mode=1`): `steps=18, head=(8,4), fnv1a64=76268989a2067109` (diverged)
- **Determinism notes**: Real-repo gotcha found: `src/backend.h` declares `create_board(PointList* foods, PointList* snake, ...)` while `src/backend.c` defines `create_board(PointList* snake, PointList* foods, ...)` (swapped argument order).
- **Integration effort**: `easy`

### 5. `JoshuaS3/ncurses-minesweeper`
- **URL**: https://github.com/JoshuaS3/ncurses-minesweeper
- **Commit SHA**: `48085a200e5ba1b0431b64474d1c19da5226db1d`
- **License**: MIT (`LICENSE`) — verified
- **Smoke result (`syntax_ok`)**:
  - `clang -fsyntax-only -std=c11`: 20/20 `.c` files passed.
  - Static scan: 1 `rand`, 1 `srand`, 1 `gettimeofday`, 1 platform-guarded `<windows.h>` (`src/time.c:26`), 14 `ncurses` includes.
- **Determinism notes**: Clean C11 syntax on Darwin arm64; modular game logic under `src/game/*.c`.
- **Integration effort**: `medium`

### 6. `vicentebolea/Pong-curses`
- **URL**: https://github.com/vicentebolea/Pong-curses
- **Commit SHA**: `49176bc88439d461289737c74a7bb1f22948ac05`
- **License**: MIT (`LICENSE`) — verified
- **Smoke result (`syntax_fail_legacy_c`)**:
  - `clang -fsyntax-only -std=c11`: failed on `pong.c:4:1` (`implicit int`).
  - `clang -fsyntax-only -std=c89`: failed on `pong.c:25:33` (`implicit declaration of 'usleep'`).
  - Static scan: 0 RNG/clock calls, 1 `ncurses` include.
- **Determinism notes**: Tiny ~71-line legacy-C Pong; trivial modernization (explicit `int` + `#include <unistd.h>`) plus an `ncurses` stub makes it deterministic.
- **Integration effort**: `easy`
