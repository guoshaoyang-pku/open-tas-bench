# External Real-Repo Smoke Test Report — Batch 6

Generated: `2026-12-25T17:06:00+08:00`  
Host: `Mac.lan` (`Darwin arm64`, `Darwin 25.5.0 RELEASE_ARM64_T6050`)  
Clone root: `/tmp/open-tas-ext-batch6/`  
Source catalog: `data/games.json` (read-only, 219 entries, 0 overlaps verified)

## Host Toolchain Snapshot

- **Available**: `git` (`/usr/bin/git`), `python3` (`/opt/homebrew/bin/python3`), `node v26.3.0` (`/opt/homebrew/bin/node`), `clang` (`Apple clang version 15.0.0`)

## Summary Table

| # | Repo | Language | License (Verified) | Pinned SHA | Smoke Status | Effort |
|---|---|---|---|---|---|---|
| 1 | [`abagames/crisp-game-lib-portable`](https://github.com/abagames/crisp-game-lib-portable) | C | MIT (`LICENSE.txt`) | `7c318dc8` | `pass_headless_deterministic` | `easy` |
| 2 | [`jakesgordon/javascript-pong`](https://github.com/jakesgordon/javascript-pong) | JavaScript | MIT (`LICENSE`) | `ca324053` | `pass_headless_deterministic` | `easy` |
| 3 | [`jakesgordon/javascript-snakes`](https://github.com/jakesgordon/javascript-snakes) | JavaScript | MIT (`LICENSE`) | `4ed98daa` | `syntax_ok` | `easy` |
| 4 | [`jakesgordon/javascript-gauntlet`](https://github.com/jakesgordon/javascript-gauntlet) | JavaScript | MIT (`LICENSE`) | `2f9020dc` | `syntax_ok` | `medium` |
| 5 | [`coding-pelican/game2048-c`](https://github.com/coding-pelican/game2048-c) | C | MIT (`LICENSE`) | `900a6338` | `syntax_partial_fail` | `easy` |
| 6 | [`svedev0/tetris-c`](https://github.com/svedev0/tetris-c) | C | MIT (`LICENSE`) | `a43f5bb5` | `syntax_fail_windows_only` | `medium` |

## Per-Repo Details

### 1. `abagames/crisp-game-lib-portable`
- **URL**: https://github.com/abagames/crisp-game-lib-portable
- **Commit SHA**: `7c318dc87f1f6fb8cc03449613d8fdba73b380e9`
- **License**: MIT (`LICENSE.txt`) — verified
- **Smoke result (`pass_headless_deterministic`)**:
  - `clang -fsyntax-only -std=c11`: passed on 8/8 `src/lib/*.c` and 17/17 `src/games/*.c`.
  - Compiled headless binary (`/tmp/cglp_smoke`) with `clang -std=c11 -O2` linking all `src/lib/*.c` + `src/games/*.c` + 9-function `machineDependent.h` HAL stub hashing all draw/clear calls across 180 frames with fixed `time()=1700000000`:
    - Run 1 (`mode=0`): `ticks=44`, `draws=3421`, `fnv1a64=4a7e0c84804ae7c5`
    - Run 2 (`mode=0`): `ticks=44`, `draws=3421`, `fnv1a64=4a7e0c84804ae7c5` (exact match)
    - Run 3 (`mode=1`): `ticks=170`, `draws=4027`, `fnv1a64=c4f224b4ac25c0ae` (diverged)
- **Determinism notes**: Built-in XorShift32 PRNG (`setRandomSeed`), zero RNG/clock calls across all 17 game files (only 1 `time()` call in `src/lib/random.c:setRandomSeedWithTime()`). Best Batch 6 candidate — exposes 16 classic arcade games through one clean C HAL.
- **Integration effort**: `easy`

### 2. `jakesgordon/javascript-pong`
- **URL**: https://github.com/jakesgordon/javascript-pong
- **Commit SHA**: `ca3240536e4f79ab7144388e56ed19de715b6662`
- **License**: MIT (`LICENSE`) — verified
- **Smoke result (`pass_headless_deterministic`)**:
  - `node --check`: 2/2 core `.js` files passed (`game.js`, `pong.js`).
  - Headless Node VM (seeded LCG `Math.random` seed 42, virtualized `Date`, stubbed `Game.loadImages` and runner, `pong.start(1)`, 120 ticks at `dt=1/60`):
    - Run 1 (`mode=0`): `leftY=243`, `rightY=157.2`, `ball={x: 336, y: 460.5459}`, `sha256=c6399d0ff653cffbabb54a66bc6fbf3588318596a4350149226f1006726780bd`
    - Run 2 (`mode=0`): identical SHA-256
    - Run 3 (`mode=1`): `leftY=210`, `rightY=157.2`, `ball={x: 336, y: 460.5459}`, `sha256=0869521feb1288460be1cbb87e20172f9db896205b5148abc612f914721574ff` (diverged)
- **Determinism notes**: Only 1 `Math.random()` and 1 `new Date()` across `game.js` + `pong.js`.
- **Integration effort**: `easy`

### 3. `jakesgordon/javascript-snakes`
- **URL**: https://github.com/jakesgordon/javascript-snakes
- **Commit SHA**: `4ed98daa36d1c219576dabd3e67bc19236ab2b0b`
- **License**: MIT (`LICENSE`) — verified
- **Smoke result (`syntax_ok`)**:
  - `node --check`: 9/9 non-vendor `.js` files passed.
  - Static scan: 14 `Math.random()`, 7 `new Date`, 10 `requestAnimationFrame`, 7 timers.
- **Determinism notes**: Note README specifies graphics/sounds are licensed only for the original project; run logic-only/headless without redistributing media assets.
- **Integration effort**: `easy`

### 4. `jakesgordon/javascript-gauntlet`
- **URL**: https://github.com/jakesgordon/javascript-gauntlet
- **Commit SHA**: `2f9020dc642ba3bf98fd20a55015699a46e05f37c`
- **License**: MIT (`LICENSE`) — verified
- **Smoke result (`syntax_ok`)**:
  - `node --check`: 8/8 non-vendor `.js` files passed.
  - Static scan: 6 `Math.random()`, 2 `new Date`, 8 `requestAnimationFrame`, 5 timers.
- **Determinism notes**: Note README specifies third-party music/SFX/sprites are not MIT-redistributable; use stubbed assets for headless simulation.
- **Integration effort**: `medium`

### 5. `coding-pelican/game2048-c`
- **URL**: https://github.com/coding-pelican/game2048-c
- **Commit SHA**: `900a6338618a8d6a5983117cbe8a507b68c94537`
- **License**: MIT (`LICENSE`) — verified
- **Smoke result (`syntax_partial_fail`)**:
  - `clang -fsyntax-only -std=c11`: `main.c` passed; `game2048.c` failed at line 94 (`call to undeclared function 'memcpy_s'`).
  - Static scan: 0 `rand`, 2 `srand`, 4 `time`, 4 `clock`, 0 Windows headers.
- **Determinism notes**: Simple 2-file C puzzle repo; replacing Annex-K `memcpy_s` with `memcpy` unblocks Darwin arm64 builds.
- **Integration effort**: `easy`

### 6. `svedev0/tetris-c`
- **URL**: https://github.com/svedev0/tetris-c
- **Commit SHA**: `a43f5bb592aa691da0fdc188bdbaaab18ca2e3da`
- **License**: MIT (`LICENSE`) — verified
- **Smoke result (`syntax_fail_windows_only`)**:
  - `clang -fsyntax-only -std=c11`: 0/2 passed (`tetris.c:1` and `tetris-ext.c:1`: `'conio.h' file not found`).
  - Static scan: 2 `rand`, 4 `clock`, 4 `<conio.h>`/`<windows.h>` includes.
- **Determinism notes**: Windows-console-only; requires POSIX/headless input-timing shim before Darwin arm64 compilation.
- **Integration effort**: `medium`
