# External Real-Repo Smoke Tests — Batch 10

- **Host:** `Mac.lan` (`Darwin arm64`, `Darwin 25.5.0 RELEASE_ARM64_T6050`)
- **Tools:** `git`, `node v26.3.0`, `Apple clang 15.0.0`, `python3 3.14.7`
- **Clone Root:** `/tmp/open-tas-ext-batch10`
- **Isolation:** Only `harness/adapters/external_smoke_batch10.json` and `harness/adapters/external_smoke_batch10.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos verified absent from `data/games.json` and `/tmp/open-tas-ext-batch{1..9}/`.

## Summary Table

| Repo | Lang | License | Pinned SHA | Syntax | Smoke Status | Double-Run Match | Seed/Position-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `kz04px/Baislicka` | C | MIT (`LICENSE.txt`) | `2dae4e5bc384` | 25/25 passed | `pass_headless_deterministic` | Yes (`3047cf3d...`) | Yes (`113d5bec...`) |
| `fogleman/MisterQueen` | C | MIT (`LICENSE.md`) | `24c402a8cb31` | 15/15 passed | `pass_headless_deterministic_with_book_rng` | Yes out-of-book (`e4938bf3...`) | Opening book RNG (`e2e4` vs `d2d4`) |
| `stared/quantum-game` | JS | MIT (`LICENSE.md`) | `531710c7b2ef` | 47/47 passed | `pass_syntax_requires_jspm_bundle` | N/A (jspm/lodash) | N/A |
| `eguneys/js2020` | JS | MIT (`LICENSE`) | `616e588e735c` | 43/43 passed | `pass_syntax_requires_webpack_build` | N/A (webpack/poolf) | N/A |
| `jjayeon/bullet-hell-js` | JS | MIT (`LICENSE.md`) | `92a61a72874c` | 10/10 passed | `pass_syntax_requires_npm_build` | N/A (npm/webpack) | N/A |
| `chr15m/roguelike-browser-boilerplate` | JS | MIT (`LICENSE.txt`) | `424ac4588c1e` | 2/2 passed | `pass_syntax_requires_rotjs_cdn_dom` | N/A (rot-js CDN) | N/A |

## Repo Notes

### 1. `kz04px/Baislicka`
- **SHA:** `2dae4e5bc3845303ece38c98f5f5e4d13a05fd19` (MIT, kz04px)
- **RNG/Clock:** 5 `rand()`, 2 `srand()`, 5 `clock()`, 0 `time()`/`gettimeofday()`/`sleep()`.
- **Build & Check:** 25/25 `.c` files pass `clang -fsyntax-only -std=gnu11`. `Makefile` omits `-Isrc`, so direct `clang -O2 -std=gnu11 -Isrc -Isrc/chess -Isrc/eval -Isrc/search -lm` builds cleanly (4 `PRIu64` format warnings in `src/main.c` on arm64).
- **Determinism:** Interactive UCI `go depth 5` on `startpos` matched identically across both runs (`bestmove g1f3`, 6 lines, `sha256=3047cf3d8ee80e8bc9f61815c258461dc6b2a15355faa1dd76c346d491491ad2`, `time`/`nps` stripped) and diverged on Kiwipete `go depth 4` (`bestmove e2a6`, 5 lines, `sha256=113d5becc12fe2eda229135980cd15a399040a9be65614961b47e1ce2282ec1c`).

### 2. `fogleman/MisterQueen`
- **SHA:** `24c402a8cb31c1dfa432c54d60a3b541f1472096` (MIT, Michael Fogleman)
- **RNG/Clock:** 0 `rand()`/`srand()`, 1 `time()`, 1 `clock()`, 1 `gettimeofday()`, 5 `sleep()`.
- **Build & Check:** 15/15 `.c` files pass `clang -fsyntax-only -std=gnu11`. `make -j4` succeeded cleanly into `./main` (1 unused-variable warning in `src/move.c:162`).
- **Determinism:** Out-of-book Kiwipete UCI search matched identically across Run 1 & Run 2 (`bestmove e2a6`, 11 lines, `sha256=e4938bf3204ed3c278d1ef72c5eea3334ab2c1a42f39503d7284dc189ed56289`, `time`/`nps` stripped). `startpos` hit the randomized opening book (`bestmove e2e4` vs `bestmove d2d4`) — adapter integration should start from explicit FEN or disable opening book.

### 3. `stared/quantum-game`
- **SHA:** `531710c7b2eff76f61ea2afc036398abf4741b34` (MIT, Piotr Migdał, Patryk Hes)
- **RNG/Clock:** 12 `Math.random()`, 5 `Date.now()`, 22 `new Date`, 0 `performance.now()`, 3 `requestAnimationFrame`, 27 timers.
- **Check:** 47/47 `.js` files pass `node --check`. `js/tensor/*.js` imports `lodash` via `jspm` (`pass_syntax_requires_jspm_bundle`).

### 4. `eguneys/js2020`
- **SHA:** `616e588e735c186880e29a5ffd29a125e7980ca1` (MIT, eguneys)
- **RNG/Clock:** 24 `Math.random()`, 0 `Date.now()`/`new Date`/`performance.now()`, 1 `requestAnimationFrame`, 2 timers.
- **Check:** 43/43 `.js` files pass `node --check`. Precision Celeste-like platformer with wall jumping, coyote time, 5 levels, and 12 collectibles; requires `poolf`/webpack/babel build (`pass_syntax_requires_webpack_build`).

### 5. `jjayeon/bullet-hell-js`
- **SHA:** `92a61a72874cd513f83a70b262766a46d3795a1e` (MIT, Autumn Chiu)
- **RNG/Clock:** 4 `Math.random()`, 0 `Date.now()`/`new Date`/`performance.now()`/`rAF`/timers.
- **Check:** 10/10 `.js` files pass `node --check`. Requires npm deps (`@jjy/input`, `@jjy/canvas-sprite-animations`, `mainloop.js`) and webpack/babel build (`pass_syntax_requires_npm_build`).

### 6. `chr15m/roguelike-browser-boilerplate`
- **SHA:** `424ac4588c1e86a45b490ad67541506ac166897a` (MIT, Chris McCormick)
- **RNG/Clock:** 0 `Math.random()`/`Date.now()`/`new Date`/`performance.now()`/`rAF`, 5 timers.
- **Check:** 2/2 `.js` files pass `node --check` (`compile.js`, `main.js`). Loads `rot-js@2` and `jsfxr` via CDN `<script>` tags in `index.html` (`pass_syntax_requires_rotjs_cdn_dom`).
