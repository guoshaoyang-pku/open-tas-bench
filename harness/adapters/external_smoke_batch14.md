# External Real-Repo Smoke Tests — Batch 14

- **Host:** `Mac.lan` (`Darwin arm64`)
- **Tools:** `git`, `node v26.3.0`, `Apple clang`, `python3`
- **Clone Root:** `/tmp/open-tas-ext-batch14`
- **Isolation:** Only `harness/adapters/external_smoke_batch14.json` and `harness/adapters/external_smoke_batch14.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos verified absent from `data/games.json` (219 entries) and `/tmp/open-tas-ext-batch{1..13}/` with zero substring collisions. (`aftongauntlett/js13k-demo`, `jakesgordon/javascript-boulderdash`, `danjdewhurst/tower-def-js`, and `juliensimon/browser-games` were cloned and dropped after confirming no `LICENSE` file.)

## Summary Table

| Repo | Lang | Genre | License | Pinned SHA | Syntax | Smoke Status | Double-Run Match | Position/Seed/Input-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `jonicho/chess` | C | UCI Chess Engine (Zobrist + PCG) | MIT (`LICENSE`) | `0ddc7a2a4c16` | 14/14 passed | `pass_headless_deterministic` | Yes (`24435121...`) | Yes (`9e62faff...`) |
| `gregfrazier/gakaga` | JS | Galaga-style Arcade Shmup (2D Canvas) | MIT (`LICENSE`) | `3758225c7d6f` | 1/1 passed | `pass_headless_deterministic` | Yes (`7d0ff780...`) | Yes (`c5309ac9...`) |
| `roscalabrin/bomberman` | JS | Bomberman Arcade / Tactical Maze | MIT (`LICENSE`) | `c0718cc7aaef` | 32/32 passed | `pass_headless_module_deterministic` | Yes (`4bd48e4a...`) | Yes (`ee860bc8...`) |
| `paulpekkarinen/Agduria` | C++ | ASCII Curses Roguelike | MIT (`LICENSE.md`) | `92c20b10724d` | 50/54 (`c++17`); 54/54 (`c++20`) | `pass_clang_syntax_cpp20` | N/A | N/A |
| `xc2f/PuzzleLite` | JS | HTML5 Canvas Jigsaw Puzzle | MIT (`LICENSE`) | `055e0d144e58` | 5/5 passed | `pass_syntax_requires_browser_dom` | N/A (DOM/Drag&Drop) | N/A |
| `im0qianqian/Reversi` | C++ | Reversi / Othello + Minimax AI | MIT (`LICENSE`) | `eb034cf2b14f` | 0/1 (`graphics.h`) | `fail_missing_windows_easyx` | N/A (Windows EasyX) | N/A |

## Repo Notes

### 1. `jonicho/chess`
- **SHA:** `0ddc7a2a4c16b64e65011333734a488ed43e5825` (MIT)
- **RNG/Clock:** 31 `pcg32_` calls (bundled `pcg_basic`), 3 `time()`, 4 `gettimeofday()`, 2 `sleep`/`usleep`, 0 `rand()`/`srand()`.
- **Build & Syntax:** 14/14 `.c` files pass `clang -fsyntax-only -std=c11`. Compiled cleanly with `clang -O2` to `/tmp/open-tas-ext-batch14/_chess_bin` (71,608 bytes).
- **Determinism:** CLI `perft 4` matched across both startpos runs (`Nodes searched: 197281`, `sha256=2443512126a979934c5b35b557d6a9a4bd6028f74f34e48b19c6d50dc52d4496`) and diverged on Kiwipete `perft 3` (`Nodes searched: 97862`, `sha256=9e62faff9176abea6dfe5d49ee9cb349ea95c4030f9596341ef01243b31245d1`). Built-in `test` mode passed `110/110 (100.00%)`.

### 2. `gregfrazier/gakaga`
- **SHA:** `3758225c7d6f31203f3baee3e5ed0c0cf3ca892d` (MIT)
- **RNG/Clock:** 3 `Math.random()`, 1 `requestAnimationFrame`, 0 `Date.now()`/`new Date`/`performance.now()`/timers.
- **Check:** 1/1 `.js` file (`gakaga.js`) passes `node --check`.
- **Determinism:** Ran 240 full `updateFrame()` + `renderFrame()` ticks in Node VM with seeded LCG `Math.random`, deterministic input schedule, and Canvas/DOM/Image stubs. Both `seed=42` runs matched (`score=100`, `enemiesLeft=8`, `bulletsLeft=22`, `drawCalls=6306`, `sha256=7d0ff7805c77cdcaf3d2e7ed9fd885083705db8d441980a5908e0447ba2e7106`), while `seed=99` diverged (`score=150`, `enemiesLeft=7`, `bulletsLeft=17`, `drawCalls=5609`, `sha256=c5309ac94e1d61332758fe6aaac474ac258c1fb49295b762a3b604ab3b44dc22`).

### 3. `roscalabrin/bomberman`
- **SHA:** `c0718cc7aaefb34ec62a83a93d2de2f258a2034c` (MIT)
- **RNG/Clock:** 0 `Math.random()`, 11 `new Date`, 2 `requestAnimationFrame`, 63 timers.
- **Check:** 32/32 `.js` files (excluding `node_modules`) pass `node --check`.
- **Determinism:** Headless Node module test exercising `lib/defaultMap.js` + `lib/player.js` + `CollisionEngine` across 10-step traces matched on repeated Trace A (`finalPos=[79,79]`, `mapSpeed=3`, `sha256=4bd48e4a566a6b64c0d0ba9185e168f024d8f7cf3bf343998d86eb1d7386dbed`) and diverged on Trace B (`sha256=ee860bc8233071d1c4fa08e213822e28e7e2f2daa5e2ec6b996ec667a9d06106`).

### 4. `paulpekkarinen/Agduria`
- **SHA:** `92c20b10724dcd7ba6ca3ccbf794600d8df01b7c` (MIT, `LICENSE.md`)
- **RNG/Clock:** 1 `rand()`, 5 `getch()`, 0 `srand()`/`time()`/`clock()`/`sleep()`.
- **Check:** 50/54 `.cpp` files pass `clang++ -fsyntax-only -std=c++17`; all **54/54** pass with `-std=c++20` (`debug.cpp`, `display.cpp`, `gameview.cpp`, `test.cpp` use `std::format`).

### 5. `xc2f/PuzzleLite`
- **SHA:** `055e0d144e58329a5cd5d13cf987a096dd507735` (MIT)
- **RNG/Clock:** 1 `Math.random()`, 8 `new Date`, 4 timers.
- **Check:** 5/5 `.js` files (`src/` + webpack/postcss configs) pass `node --check`. Requires browser DOM/Canvas/Drag&Drop API.

### 6. `im0qianqian/Reversi`
- **SHA:** `eb034cf2b14fe1bf197cd56b01414554354b0fd3` (MIT)
- **RNG/Clock:** 0 RNG/clock calls in `rusi/main.cpp`.
- **Check:** 0/1 `.cpp` file passed `clang++ -fsyntax-only -std=c++17` (`fatal error: 'graphics.h' file not found` — Windows EasyX dependency).
