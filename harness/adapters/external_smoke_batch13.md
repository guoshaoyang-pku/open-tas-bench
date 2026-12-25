# External Real-Repo Smoke Tests — Batch 13

- **Host:** `Mac.lan` (`Darwin arm64`)
- **Tools:** `git`, `node v26.3.0`, `Apple clang`, `python3`
- **Clone Root:** `/tmp/open-tas-ext-batch13`
- **Isolation:** Only `harness/adapters/external_smoke_batch13.json` and `harness/adapters/external_smoke_batch13.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos verified absent from `data/games.json` and `/tmp/open-tas-ext-batch{1..12}/`. (`js13kGames/rainweaver` was cloned initially and dropped due to missing `LICENSE` file; replaced with MIT-licensed `jubelcassio/js13kGames-Entry`.)

## Summary Table

| Repo | Lang | Genre | License | Pinned SHA | Syntax / Build | Smoke Status | Double-Run Match | Position/Seed-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `kigster/gomoku-ansi-c` | C | Gomoku AI Engine (Gomocup) | MIT (`LICENSE`) | `8c72aa931c51` | 14/41 C syntax; `_gomocup_bin` built (`-DNO_JSON`) | `pass_headless_deterministic` | Yes (`9348507e...`) | Yes (`16a13802...`) |
| `js13kGames/roygbiv` | JS | Action Roguelike Shooter (js13k 2026) | MIT (`LICENSE`) | `21f7817c4104` | 4/4 `.js` + 1/1 inline (59 KB) passed | `pass_headless_deterministic` | Yes (`5099f321...`) | No (0 RNG calls) |
| `Sourdface/example-retro-3d` | JS | 3D Retro Platformer (AABB Physics) | MIT (`LICENSE.md`) | `42542436a6e7` | 15/15 `.js` passed | `pass_headless_module_deterministic` | Yes (`fdd6b49c...`) | Yes (`753529b3...`) |
| `jubelcassio/js13kGames-Entry` | JS | Roguelike Dungeon Crawler (BSP) | MIT (`LICENSE.md`) | `efdc2aff1fae` | 10/10 `.js` passed | `pass_headless_module_deterministic` | Yes (`a6e93292...`) | Yes (`ca2ec381...`) |
| `TheTrustedComputer/Four-The-Win` | C | Connect Four Exact Solver | MIT (`LICENSE`) | `cf11cba968a3` | Unity build `_ftw_bin` passed (`rc=0`) | `pass_clang_build_interactive_tty` | N/A (TTY loop) | N/A |
| `js13kGames/spectral-horn` | TS | 2D Optical Physics Puzzle (Raytracer) | MIT (`LICENSE`) | `6ea3aecd766f` | 8/9 `src/*.ts` passed `node --check` | `pass_syntax_requires_ts_bundler` | N/A (TS bundler) | N/A |

## Repo Notes

### 1. `kigster/gomoku-ansi-c`
- **SHA:** `8c72aa931c5190e4e35732d4ebf5c864f46ad7d9` (MIT)
- **RNG/Clock (41 `.c` files):** 4 `rand()`, 2 `srand()`, 6 `time()`, 2 `gettimeofday()`, 5 `sleep`/`usleep`.
- **Build & Syntax:** 14/41 `.c` files pass standalone `clang -fsyntax-only` (daemon/TUI require Linux `sys/epoll.h` and `json-c`). The tournament Gomocup AI brain compiles cleanly on macOS arm64 with `-DNO_JSON` (`clang -O2 -DNO_JSON -Wno-everything -o /tmp/open-tas-ext-batch13/_gomocup_bin ... -lm`, `rc=0`).
- **Determinism:** Tested via Gomocup protocol (`START 15`, `INFO timeout_turn 2000`, `INFO max_depth 3`, `BOARD ... DONE`, `END`). Both `posA` runs returned `OK\n6,7` (`sha256=9348507ec3973696eac27095ed0c7f41b57e9e4f0fcef6d32c64e4fb202a2ab2`); `posB` diverged to `OK\n8,7` (`sha256=16a138024f13bdec8af0c88c12b4bda22da0932e49ef53be76178ca0cc410feb`).

### 2. `js13kGames/roygbiv`
- **SHA:** `21f7817c41045a93187375176d0a4f9f3050055b` (MIT)
- **RNG/Clock (inline script):** 0 `Math.random()`, 0 `Date.now()`, 0 `performance.now()`, 2 `requestAnimationFrame`, 1 timer.
- **Check:** 4/4 repo `.js` files and extracted 59,333-byte inline script (`/tmp/open-tas-ext-batch13/_roygbiv_inline.js`) pass `node --check`.
- **Determinism:** Stepped 120 rAF frames cleanly in Node VM with fixed clock and Canvas/DOM/Audio stubs (`err=null`, `drawCalls=259352`, `rngCalls=0`, `sha256=5099f32183947ba132db8be8ee09fcaa298949fbf03350847c2980589c37e52f`). Matched across `seed=42` x2 and `seed=99`.

### 3. `Sourdface/example-retro-3d`
- **SHA:** `42542436a6e7a135725e159adb4c6e6032dce976` (MIT, `LICENSE.md`)
- **RNG/Clock:** 1 `Math.random()`, 1 `requestAnimationFrame`, 0 timers/Date/perf.
- **Check:** 15/15 `.js` files pass `node --check`.
- **Determinism:** Node ESM test importing `src/rand.js` (`arrayPick`) and `src/geom.js` with seeded LCG `Math.random` matched across `seed=42` x2 (`sha256=fdd6b49c95e794db3543c2b627e39a3fe8a44887c62b371988682a6502c20f78`) and diverged on `seed=99` (`sha256=753529b34a49a3871972e4ab04e7d1ca4eca628c45b5382844bbf90986577280`).

### 4. `jubelcassio/js13kGames-Entry`
- **SHA:** `efdc2aff1faec568ed4d9df57b2507803d839f84` (MIT, `LICENSE.md`)
- **RNG/Clock:** 14 `Math.random()`, 1 timer, 0 Date/perf/rAF.
- **Check:** 10/10 `.js` files pass `node --check`.
- **Determinism:** Node VM test loading `util.js` + `BSP.js` (`randint`) with seeded LCG `Math.random` matched across `seed=42` x2 (`ints=[25,8,57,22,37,2,44,11]`, `sha256=a6e93292789344e96fe108093b6862db7c84268d9f775908d21900104738d156`) and diverged on `seed=99` (`ints=[27,25,60,33,36,64,1,33]`, `sha256=ca2ec3816b65bdee704e8cac9ee94d869e32c0cb13fdf2d0d0cd664c7fbbff75`).

### 5. `TheTrustedComputer/Four-The-Win`
- **SHA:** `cf11cba968a356505428811b0a44ca4f5e75a702` (MIT)
- **RNG/Clock:** 2 `time()`, 8 `clock()`, 0 `rand()`/`srand()`/`sleep()`.
- **Build & CLI:** Unity-builds cleanly on macOS arm64 via `clang -O2 -Wno-everything -o /tmp/open-tas-ext-batch13/_ftw_bin main.c` (`rc=0`). `--help` prints full variant/size options (4x4 to 16x16). Launching `-s 4x4 -t 1 -B` initializes a 67,108,859-entry transposition table and outputs live `Current best: 3 (n)` progress, requiring a small CLI/TTY wrapper for clean non-interactive exit.

### 6. `js13kGames/spectral-horn`
- **SHA:** `6ea3aecd766f4082af8cb79a5ffdfc0f4df14ef3` (MIT)
- **RNG/Clock (13 `.ts` files):** 0 `Math.random()`, 4 `Date.now()`, 5 `performance.now()`, 1 `requestAnimationFrame`, 3 timers.
- **Check:** 8/9 `src/*.ts` files pass `node --check` natively in Node v26.3.0 (`audio.ts` has TS annotation syntax rejected by `--check`). Direct Node ESM execution hits extensionless `./types` imports, requiring TS/bundler build.
