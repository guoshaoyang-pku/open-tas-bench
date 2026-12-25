# External Real-Repo Smoke Tests — Batch 8

- **Host:** `Mac.lan` (`Darwin arm64`, `Darwin 25.5.0 RELEASE_ARM64_T6050`)
- **Tools:** `git 2.39.3 (Apple Git-146)`, `node v26.3.0`, `Apple clang 15.0.0`, `python3 3.14.7`
- **Clone Root:** `/tmp/open-tas-ext-batch8`
- **Isolation:** Only `harness/adapters/external_smoke_batch8.json` and `harness/adapters/external_smoke_batch8.md` written. No changes to `data/`, `site/`, existing adapters, `harness/runner.py`, or `scripts/validate_submission.py`. No git commits or pushes.
- **Deduplication:** All 6 repos verified absent from `data/games.json` and `/tmp/open-tas-ext-batch{1..7}/`.

## Summary Table

| Repo | Lang | License | Pinned SHA | Syntax | Smoke Status | Double-Run Match | Seed-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `js13kGames/only-one` | JS | MIT (`LICENSE`) | `93fa08f5f725` | 2/2 passed | `pass_headless_deterministic` | Yes (`e75cdd48...`) | Yes (`16a21c57...`) |
| `aymanbagabas/jsminesweeper` | JS | MIT (`LICENSE`) | `27eb1d09cf6c` | 1/1 passed | `pass_headless_deterministic` | Yes (`dd549a4c...`) | Yes (`1ec7438f...`) |
| `js13kGames/learn-to-code-cat` | JS | MIT (`LICENSE`) | `ce49bf0b2c72` | 72/72 passed | `pass_headless_deterministic` | Yes (`23ae1c04...`) | No (fixed puzzle) |
| `Sheep42/ncurses-snake` | C | MIT (`LICENSE`) | `0def0d67ee05` | 1/1 + clang build OK | `pass_headless_deterministic` | Yes (`847185f8`) | Yes (`fe459424`) |
| `marianodato/Pacman` | C | MIT (`LICENSE`) | `80794bbc891d` | 1/1 + clang build OK | `pass_headless_deterministic` | Yes (`0b900bf0`) | Yes (`2d39bc4d`) |
| `js13kGames/two-ships-passing-in-the-night` | JS | MIT (`LICENSE`) | `36e94d5b9be2` | 46/46 passed | `pass_syntax_requires_webgl2` | N/A (WebGL2) | N/A |

## Repo Notes

### 1. `js13kGames/only-one`
- **SHA:** `93fa08f5f725388f57a27f762704d524fc017969` (MIT, Cemal Gönültaş)
- **RNG/Clock:** 4 `Math.random()`, 2 `Date.now()`, 2 `performance.now()`, 2 `requestAnimationFrame`, 0 timers.
- **Check:** `main.js` imports external `/kontra.mjs`, while bundled `game.min.js` (19,555 bytes) executes cleanly in Node VM with minimal Canvas/DOM/`Path2D`/`AudioContext` stubs.
- **Determinism:** 300 frames at fixed `1/60s` with `Space`/`KeyD`/`KeyW` produced 17,558 draw calls and 5 RNG calls; `seed=42` matched across both runs (`e75cdd482d263c0c66748754e9e269dda000779ba9799a50625bdc41169c2895`) and diverged on `seed=99` (`16a21c57b46659c1d20e65ea3f2e705b70da61f799dc492c3a3097a42c8f2abb`).

### 2. `aymanbagabas/jsminesweeper`
- **SHA:** `27eb1d09cf6ca06f8a0a160b596a916056f13d44` (MIT, Ayman Bagabas)
- **RNG/Clock:** 2 `Math.random()`, 0 `Date.now()`/`performance.now()`/`rAF`, 1 `setInterval` (HUD timer).
- **Check:** 303-line zero-dependency vanilla JS (`jsminesweeper.js`). Headless VM ran `init()` + `jsminesweeper(9, 9, 11)` with 6 scripted clicks.
- **Determinism:** `seed=42` matched (`revealed=46`, `end=false`, `board_sha256=e945eac8...`, `sha256=dd549a4c804278d38300b53846ec4daf3969f5954cf0370a0ba206981ef84a3b`); `seed=99` hit a mine on click 3 (`revealed=81`, `end=true`, `sha256=1ec7438f1ad987f11b26baa77dc1213a6aedc524583ec952b88e310a2b3ad505`).

### 3. `js13kGames/learn-to-code-cat`
- **SHA:** `ce49bf0b2c727d2a372c2be389851c90ccc1350a` (MIT, Frank Force)
- **RNG/Clock (whole repo incl. bundled libs/examples):** 29 `Math.random()`, 8 `Date.now()`, 7 `requestAnimationFrame`, 9 timers.
- **Check:** Runtime `index.html` loads 6 plain global scripts (`grid.js`, `blockade.js`, `cat.js`, `levels.js`, `ui.js`, `game.js`). Invoking `window.onload()` and stepping 120 rAF frames produced 1,573 draw calls.
- **Determinism:** Identical trace SHA-256 (`23ae1c0431a12985f709a26a4e81bc3c914fd6eff5681b1ad945f63b90ef5106`) across `seed=42` (runs 1 & 2) and `seed=99` (initial level layout is deterministic/fixed).

### 4. `Sheep42/ncurses-snake`
- **SHA:** `0def0d67ee05e7a174e7a7ab636998f71f25f477` (MIT, Dan Shedd)
- **RNG/Clock:** 2 `rand()`, 1 `srand()`, 1 `time()`, 2 `usleep`/`sleep`, 1 `getch()`.
- **Check:** Unmodified `snake.c` (208 lines) compiled natively with `clang -O2 -lncurses` (exit 0) and against a headless `ncurses.h` + `SEED`-overridden `time()` shim in `/tmp/open-tas-ext-batch8/_snake_shim/`.
- **Determinism:** 60 ticks with scripted `j`/`l`/`k`/`h` inputs gave `fnv1a=847185f8` on both `seed=42` runs and `fnv1a=fe459424` on `seed=99`.

### 5. `marianodato/Pacman`
- **SHA:** `80794bbc891da57fa6bd8adcda28538d8a201b03` (MIT, Lucas Cambon / Mariano Dato)
- **RNG/Clock:** 4 `rand()`, 1 `srand()`, 1 `time()`, 0 `usleep`/`sleep`, 2 `getch()`.
- **Check:** Unmodified `Pacman.c` (669 lines) compiled natively with `clang -O2 -lncurses` (exit 0) and against a headless `ncurses.h` + `subwin` + `SEED`-overridden `time()` shim in `/tmp/open-tas-ext-batch8/_pacman_shim/`.
- **Determinism:** Both `seed=42` runs reached `endwin` at tick 42 (`windows=2217`, `fnv1a=0b900bf0`); `seed=99` reached `endwin` at tick 48 (`windows=2565`, `fnv1a=2d39bc4d`).

### 6. `js13kGames/two-ships-passing-in-the-night`
- **SHA:** `36e94d5b9be226ebd483f30ebc68f2d6330a3e0a` (MIT, razh)
- **RNG/Clock:** 8 `Math.random()`, 2 `Date.now()`, 1 `performance.now()`, 1 `requestAnimationFrame`, 3 timers.
- **Check:** All 46/46 `.js` files pass `node --check`. `src/index.js` is an ES module requiring `webgl2` + custom Phong/shadow-map GLSL shaders + Pointer Lock, so full headless execution requires a browser/Playwright or WebGL2 stub (`pass_syntax_requires_webgl2`).
