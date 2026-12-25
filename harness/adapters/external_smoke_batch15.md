# External Real-Repo Smoke Tests — Batch 15

- **Host:** `Mac.lan` (`Darwin arm64`)
- **Tools:** `git`, `node v26.3.0`, `Apple clang 15.0.0`, `Homebrew g++-15 (GCC 15.1.0)`, `python3`
- **Clone Root:** `/tmp/open-tas-ext-batch15`
- **Isolation:** Only `harness/adapters/external_smoke_batch15.json` and `harness/adapters/external_smoke_batch15.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos verified absent from `data/games.json` (219 entries) and `external_smoke*.json` (batches 1–14). Note: `klevze/sokoban` is distinct from batch 4's `taniarascia/sokoban` (only shares directory basename `sokoban` inside separate batch clone roots). Backup candidates `msaqib/frogger` and `carbonvibes/Connect4` were not needed because all 6 primary shortlisted repos passed clone, license, and dedup checks.

## Summary Table

| Repo | Lang | Genre | License | Pinned SHA | Syntax | Smoke Status | Double-Run Match | Position/Input-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `deluf/codfish-2000` | JS | Chess Engine (Minimax + Alpha-Beta + PeSTO) | MIT (`LICENSE.md`) | `fe22a1d3bffd` | 9/9 passed | `pass_headless_deterministic` | Yes (`01895bc3...`) | Yes (`d25eb776...`) |
| `ZeroDayArcade/HTML5_Platformer` | JS | 2D Side-Scrolling Platformer (Vanilla Canvas) | MIT (`LICENSE`) | `4053301fe54f` | 1/1 passed | `pass_headless_deterministic` | Yes (`c301f4e6...`) | Yes (`770a2f5c...`) |
| `jakesgordon/javascript-tower-platformer` | JS | Rotating-Tower Platformer (Nebulus-inspired) | MIT (`license`) | `d242450d05af` | 3/3 passed | `pass_syntax_requires_browser_dom` | N/A (async XHR/rAF) | N/A |
| `klevze/sokoban` | JS | 50-Level Sokoban Puzzle (Canvas + Vite) | MIT (`LICENSE`) | `210957e734e3` | 32/32 passed | `pass_syntax_requires_browser_dom` | N/A (ES modules/Vite) | N/A |
| `hansbinderup/meltdown-chess-engine` | C++ | C++23 UCI Chess Engine | Apache-2.0 (`LICENSE`) | `7d30556aea09` | 0/16 (`magic_enum.hpp`) | `fail_missing_meson_subprojects` | N/A (subprojects) | N/A |
| `OXiDE-dev/rogue-engine` | C | C Roguelike Engine (ncursesw UTF-8) | MIT (`LICENSE`) | `4f281f9e698c` | 1/5 (`ncursesw/ncurses.h`) | `fail_missing_ncursesw_header` | N/A (ncursesw) | N/A |

## Repo Notes

### 1. `deluf/codfish-2000`
- **SHA:** `fe22a1d3bffd900744bc24a3c9a1327b58a96320` (MIT, `LICENSE.md`)
- **RNG/Clock:** 1 `Math.random()`, 8 `Date.now()`, 4 timers, 0 `new Date`/`performance.now()`/`requestAnimationFrame`.
- **Check:** 9/9 `.js` files pass `node --check`.
- **Determinism:** Ran `game.js` + `move_generation.js` + `engine.js` in Node VM with mocked `Date.now`, seeded LCG `Math.random`, and a `getKeyByValue` stub. Both startpos `depth=2` runs matched (`eval=0`, `minimax=[0, [739676, 983040], "Nc3"]`, `rngCalls=0`, `sha256=01895bc33b5d34918774c2701bc61501be03c4b2ded1831dcfdc1fead9431f97`), while Kiwipete `depth=2` diverged (`eval=0.54999999999999`, `minimax=[-0.45000000000000995, [4991317, 983040], "Bxa6"]`, `rngCalls=0`, `sha256=d25eb7769557a1bfa7eb5ad5623ebdb724fc95793f6e0e10e30abeccfcfe3449`).

### 2. `ZeroDayArcade/HTML5_Platformer`
- **SHA:** `4053301fe54fdf77f274f55140eb6ae000ab9037` (MIT, `LICENSE`)
- **RNG/Clock:** 0 `Math.random()`, 10 `Date.now()`, 1 timer (`setInterval`), 0 `new Date`/`performance.now()`/`requestAnimationFrame`.
- **Check:** 1/1 `.js` file (`main.js`) passes `node --check`.
- **Determinism:** Ran 180 frames in Node VM via captured `setInterval` callback with mocked `Date.now` (+16ms/frame) and Canvas/DOM/Audio stubs. Trace A (Right + Jump) matched across both runs (`levelX=592`, `levelY=484`, `renderX=358`, `dir=1`, `gameOver=true`, `drawCalls=19350`, `sha256=c301f4e6d56bcaa5ffee76d13dde4d08503563abe2143f10d38eb013fb67e39a`), while Trace B (Left) diverged (`levelX=68`, `levelY=389`, `renderX=68`, `dir=0`, `gameOver=false`, `drawCalls=29880`, `sha256=770a2f5c75ab6ccb75239ce594c44c2292c62923dea5af18a62aed524b0b00d9`).

### 3. `jakesgordon/javascript-tower-platformer`
- **SHA:** `d242450d05af9e43c5901f8797935228d5f8ee6b` (MIT, `license`)
- **RNG/Clock:** 2 `Math.random()`, 2 `new Date`, 1 `performance.now()`, 4 `requestAnimationFrame`, 3 timers.
- **Check:** 3/3 `.js` files (`common.js`, `fpsmeter.min.js`, `tower.js`) pass `node --check`. Loads cleanly in Node VM with `HTMLElement`/Canvas/XHR/Image stubs, but `Game.Load` async asset/XHR pipeline did not kick off rAF loop frames headless (`frames=0`).

### 4. `klevze/sokoban`
- **SHA:** `210957e734e379ded0b6544f099abf99f5555055` (MIT, `LICENSE`)
- **RNG/Clock:** 9 `Math.random()`, 19 `Date.now()`, 1 `new Date`, 9 `performance.now()`, 9 `requestAnimationFrame`, 16 timers.
- **Check:** 32/32 `.js` files pass `node --check`. Uses ES modules + Vite bundler + browser Canvas/DOM/Firebase modules.

### 5. `hansbinderup/meltdown-chess-engine`
- **SHA:** `7d30556aea09207736a612650c1cd77d38ab1228` (Apache-2.0, `LICENSE`)
- **RNG/Clock:** 1 `chrono::`, 0 `rand()`/`srand()`/`mt19937`/`random_device`/`time()`/`clock()`/`sleep()`.
- **Check:** Apple clang 15.0.0 rejects `-std=c++23`. With Homebrew `g++-15 -std=c++23`: 0/16 `.cpp` files passed due to missing Meson subproject header `magic_enum/magic_enum.hpp` (15 files) and `tuner/traces.h` (`tuner/src/main.cpp`).

### 6. `OXiDE-dev/rogue-engine`
- **SHA:** `4f281f9e698c8d6064521a7ad3108f84ac126d94` (MIT, `LICENSE`)
- **RNG/Clock:** 2 `getch()`, 0 `rand()`/`srand()`/`random()`/`time()`/`gettimeofday()`/`clock()`/`sleep()`.
- **Check:** 1/5 `.c` file (`arraycheck.c`) passes `clang -fsyntax-only -std=c11`; 4/5 fail on missing `ncursesw/ncurses.h` (`collision.c`, `main.c`, `mapparser.c`, `stats.c`).
