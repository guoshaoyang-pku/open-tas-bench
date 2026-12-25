# External Real-Repo Smoke Tests — Batch 11

- **Host:** `Mac.lan` (`Darwin arm64`)
- **Tools:** `git`, `node v26.3.0`, `Apple clang`, `python3`
- **Clone Root:** `/tmp/open-tas-ext-batch11`
- **Isolation:** Only `harness/adapters/external_smoke_batch11.json` and `harness/adapters/external_smoke_batch11.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos verified absent from `data/games.json` and `/tmp/open-tas-ext-batch{1..10}/`. (`AgentiLoop/F1` was initially cloned and dropped after confirming no `LICENSE` file; replaced with MIT-licensed `pmndrs/racing-game`.)

## Summary Table

| Repo | Lang | Genre | License | Pinned SHA | Syntax | Smoke Status | Double-Run Match | Position/Seed-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `SMANahian/ssehC` | C | Chess Engine (UCI/XBoard) | MIT (`LICENSE`) | `4576dd02ab2c` | 20/20 passed | `pass_headless_deterministic` | Yes (`8c97ae35...`) | Yes (`45b37d3f...`) |
| `multiplayeragent/mini-rts` | JS | RTS (HTML5 Canvas) | MIT (`LICENSE`) | `321e970832c4` | 1/1 passed (68 KB inline) | `pass_headless_deterministic` | Yes (`5cff8f84...`) | No (initial state) |
| `jakesgordon/javascript-delta` | JS | Shmup / Bullet-Hell (C64 Delta) | MIT (`LICENSE`) | `ef19b22f9afe` | 17/17 passed | `pass_headless_module_deterministic` | Yes (`9e590c48...`) | Yes (`b9299e17...`) |
| `Davidslv/rogue` | C | Classic Roguelike (Rogue 5.4.4) | BSD-3-Clause (`LICENSE.TXT`) | `f4653c2a2ee6` | 32/33 default; 33/33 (`-DNCURSES_OPAQUE=0`) | `pass_clang_syntax_ncurses_opaque` | N/A | N/A |
| `fuboki10/AngryBirds` | JS | Physics Slingshot Puzzle | MIT (`LICENSE`) | `d8b75cb1db52` | 5/5 passed | `pass_syntax_requires_p5_matter_dom` | N/A (p5 + Matter.js) | N/A |
| `pmndrs/racing-game` | JS/TS | 3D Physics Racing (Three.js) | MIT (`LICENSE.md`) | `7816a5d954b7` | 1/1 `.js` passed (49 scanned) | `pass_syntax_requires_vite_threejs` | N/A (Vite + WebGL) | N/A |

## Repo Notes

### 1. `SMANahian/ssehC`
- **SHA:** `4576dd02ab2c34cf8db61ea73c147e8baaff2a37` (MIT)
- **RNG/Clock:** 6 `rand()`, 1 `gettimeofday()`, 0 `srand()`/`time()`/`clock()`/`sleep()`.
- **Build & Syntax:** 20/20 `.c` files pass `clang -fsyntax-only -std=c11 -I src`. Compiled cleanly with `clang -O2` to `/tmp/open-tas-ext-batch11/_ssehc_bin`.
- **Determinism:** Interactive UCI `go depth 5` (`setoption name Book value false`, normalizing `time`/`nps`) matched across both `startpos` runs (`nodes=10419`, `score cp 28`, `pv d2d4 d7d5 c1e3 c8e6 g1f3`, `bestmove d2d4`, `sha256=8c97ae35bbe42d1d385f474503d79cac273ac76365bad46ed21cf26042c98408`) and diverged on `moves e2e4 e7e5 g1f3 b8c6` (`nodes=23397`, `score cp 23`, `pv f1d3 d7d5 e1g1 c8e6 b1c3`, `bestmove f1d3`, `sha256=45b37d3f9afe465050ad76bfecf6ced2081086a00c056db4b3965acc9989401a`). Note: piping `quit` immediately before `go depth 5` finishes causes `bestmove` garbage bytes; wait for `bestmove` before sending `quit`.

### 2. `multiplayeragent/mini-rts`
- **SHA:** `321e970832c4ecce8cc477b2dd4115ebb2d04415` (MIT)
- **RNG/Clock:** 12 `Math.random()`, 7 `Date.now()`, 16 `performance.now()`, 2 `requestAnimationFrame`, 1 timer.
- **Check:** Extracted single inline `<script>` (`68,372` bytes) to `/tmp/open-tas-ext-batch11/_mini_rts_inline.js`; passed `node --check`.
- **Determinism:** Ran 180 rAF frames cleanly in Node VM with `queueMicrotask`, fixed clock, seeded LCG `Math.random`, and Canvas/DOM stubs (`err=null`, `drawCalls=5717`, `rngCalls=2`, `sha256=5cff8f84f3dc19e05cdf13e8063d66fc98e0802f2122097bb96e10574ac542a0`). Matched across both `seed=42` runs and `seed=99` (initial state is not seed-sensitive).

### 3. `jakesgordon/javascript-delta`
- **SHA:** `ef19b22f9afe7f6054dae3fbf7dc8a4510725c88` (MIT)
- **RNG/Clock:** 17 `Math.random()`, 6 `new Date`, 2 `performance.now()`, 8 `requestAnimationFrame`, 10 timers.
- **Check:** 17/17 `.js` files pass `node --check`.
- **Determinism:** Node VM test of `js/game/math.js` (`Game.Math.random` / `Game.Math.randomChoice`) matched across both `seed=42` runs (`rngCalls=30`, `sha256=9e590c481741640e92cfa08b0b051f62f963ad2f141358cf79ef9f62791d01e9`) and diverged on `seed=99` (`sha256=b9299e17d2b98e4557cc1e23d2ae5d0a4a2d63624790015c1345abad83ad3638`). Full loop requires browser Canvas/DOM/Audio.

### 4. `Davidslv/rogue`
- **SHA:** `f4653c2a2ee6981a73abe9dfda055134285e1e79` (BSD-3-Clause, `LICENSE.TXT`)
- **RNG/Clock:** 1 `srand()`, 4 `time()`, 2 `sleep`/`usleep`, 1 `getch()`.
- **Check:** 32/33 `.c` files pass `clang -fsyntax-only -std=gnu89` by default (`main.c:241` hits opaque `struct _win_st` under macOS SDK ncurses 6). Passing `-DNCURSES_OPAQUE=0` makes all **33/33** pass cleanly.

### 5. `fuboki10/AngryBirds`
- **SHA:** `d8b75cb1db52a90449793d30c707f834d0bc0351` (MIT)
- **RNG/Clock:** 0 `Math.random()`, 0 `Date.now()`/`new Date`/`performance.now()`/`rAF`, 1 timer.
- **Check:** 5/5 `.js` files pass `node --check`. Requires p5.js + Matter.js browser DOM runtime.

### 6. `pmndrs/racing-game`
- **SHA:** `7816a5d954b75e6ad853ae4e4f0cbbd628072643` (MIT, `LICENSE.md`)
- **RNG/Clock:** 1 `Math.random()`, 6 `Date.now()`, 1 timer (across 49 `.js`/`.ts`/`.tsx` files).
- **Check:** `vite.config.js` passes `node --check` (1/1 `.js`). Requires Vite + Three.js + cannon-es + React + WebGL to run.
