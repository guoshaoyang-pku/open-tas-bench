# External Real-Repo Smoke Tests — Batch 16

- **Host:** `Mac.lan` (`Darwin arm64`)
- **Tools:** `git`, `node v26.3.0`, `Apple clang / clang++ 15.0.0`, `Python 3.14.7` (`zig` not installed)
- **Clone Root:** `/tmp/open-tas-ext-batch16`
- **Isolation:** Only `harness/adapters/external_smoke_batch16.json` and `harness/adapters/external_smoke_batch16.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos verified absent from `data/games.json` (219 entries) and `external_smoke*.json` (batches 1–15). Backup candidate `patrikpentikainen/space-shooter` (`7059efd4315c`, MIT) was cloned cleanly but unused.

## Summary Table

| Repo | Lang | Genre | License | Pinned SHA | Syntax | Smoke Status | Double-Run Match | Position/Input-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `sen-ltd/gomoku-ai` | JS | 15x15 Gomoku AI (Minimax + Alpha-Beta + Move Ordering) | MIT (`LICENSE`) | `e24995dad2f0` | 6/6 passed (42/42 tests) | `pass_headless_deterministic` | Yes (`946ec11a...`) | Yes (`f5cab1cd...`) |
| `1liale/BitboardChess` | C++ | Magic Bitboard Chess Engine (C++17 + Alpha-Beta + optional NNUE) | MIT (`LICENSE`) | `145848ebd4e5` | 15/15 passed (arm64 bin) | `pass_headless_deterministic` | Yes (`50950fd8...`) | Yes (`3b51058c...`) |
| `7affer/asteroids-html5` | JS | Arcade Asteroids Shooter (HTML5 Canvas) | MIT (`LICENSE`) | `ae7ac445c8a4` | 3/3 passed | `pass_headless_deterministic` | Yes (`22b070d9...`) | Yes (`867a0ab4...`) |
| `victorqribeiro/towerDefense` | JS | Tower Defense (Vanilla HTML5 Canvas) | MIT (`LICENSE`) | `32267a82d277` | 19/19 passed | `pass_syntax_requires_browser_dom` | N/A (async asset/onload) | N/A |
| `Jafnee/Generic-Space-Shooter` | JS | Side-Scrolling Space Shooter (Canvas + RequireJS AMD) | MIT (`LICENSE`) | `c4763e722bac` | 17/17 passed | `pass_syntax_requires_browser_dom` | N/A (RequireJS AMD) | N/A |
| `jabolcni/Lambergar` | C/Zig | Fast Bitboard Chess Engine (Zig + Fathom C) | MIT (`LICENSE`) | `ef59e8c4b102` | 0/4 `.c` (needs Zig) | `fail_missing_zig_toolchain` | N/A (missing `zig`) | N/A |

## Repo Notes

### 1. `sen-ltd/gomoku-ai`
- **SHA:** `e24995dad2f010a4420190433171907cb1099bd0` (MIT, `LICENSE`)
- **RNG/Clock:** 1 `Math.random()`, 1 timer, 0 `Date.now`/`new Date`/`performance.now`/`requestAnimationFrame`.
- **Check:** 6/6 `.js` files pass `node --check`; `node --test tests/*.test.js` passes **42/42** (12 suites, 0 fail).
- **Determinism:** Imported `src/gomoku.js` + `src/ai.js` directly in Node ESM. Strict move-only SHA-256 matched across both vertical 4-threat `posA` runs (`move=[6, 7]`, `sha256=946ec11a25d8ec678f5b4ed3ceb77c3f2ff2fbabe01e03070c3cc2f60dc619cb`), and diverged on horizontal 4-threat `posB` (`move=[4, 3]`, `sha256=f5cab1cd0e1bb451c2bcdb4962b4beb71f90575bf48aa4024fa815890d9ef882`).

### 2. `1liale/BitboardChess`
- **SHA:** `145848ebd4e5934c34826d43f681aba425e50560` (MIT, `LICENSE`)
- **RNG/Clock:** 2 `rand()`, 2 `srand()`, 3 `chrono::`, 2 `time()`, 0 `mt19937`/`random_device`/`clock`/`sleep`.
- **Check:** 15/15 `.cpp`/`.cc` files pass `clang++ -fsyntax-only -std=c++17 -Isrc`. Compiled cleanly to `/tmp/open-tas-ext-batch16/_bitboardchess_bin` (185,232 bytes, arm64 Mach-O).
- **Determinism:** Headless stdin replay using `game human sequential` mode. Both `e2e4` runs matched byte-for-byte (`653 bytes`, `sha256=50950fd81da3a678fc7c762255c67510293571ed7a71e5c995ee6d460bb08c5a`), while `d2d4` diverged (`647 bytes`, `sha256=3b51058cb8ea6e6153ce33452f5ead0e8b6c88c79064301d839a1a86f890adc6`).

### 3. `7affer/asteroids-html5`
- **SHA:** `ae7ac445c8a48292313e09a22f6def15c8a3d57e` (MIT, `LICENSE`)
- **RNG/Clock:** 27 `Math.random()`, 4 `new Date`, 1 `requestAnimationFrame`, 5 timers, 0 `Date.now`/`performance.now`.
- **Check:** 3/3 `.js` files (`underscore.js`, `sounds.js`, `script.js`) pass `node --check`.
- **Determinism:** Ran 120-frame Node VM `rAF` loop calling `init()` with seeded LCG `Math.random` (`seed=12345`), mocked `Date` (+16ms/frame), Canvas/DOM/Audio stubs, and `play_multi_sound` no-op. Both Trace A runs matched (`rngCalls=195`, `drawCalls=5579`, `finalSeed=3150413782`, `sha256=22b070d9d7c2c9d9d17b3606f65ce5ca2bd239d2d944827f2bbe0de67f2ab93e`), while Trace B diverged (`rngCalls=229`, `drawCalls=6241`, `finalSeed=3204328984`, `sha256=867a0ab4eabe63edbeeb7f9abd86f140753e7e8766775ff3556e753c7d02099b`).

### 4. `victorqribeiro/towerDefense`
- **SHA:** `32267a82d2777b566338304ddf6d997c07b0ed31` (MIT, `LICENSE`)
- **RNG/Clock:** 10 `Math.random()`, 9 `performance.now()`, 3 `requestAnimationFrame`, 2 timers, 0 `Date.now`/`new Date`.
- **Check:** 19/19 `.js` files pass `node --check`. All 16 core `<script>` files loaded in Node VM; async `texture.onload` threw `TypeError: Cannot read properties of undefined (reading 'length')` at `js/main.js:73:35` without real map/texture assets.

### 5. `Jafnee/Generic-Space-Shooter`
- **SHA:** `c4763e722bacaaaa0af40f77527937e86734f1f5` (MIT, `LICENSE`)
- **RNG/Clock:** 7 `Math.random()`, 1 `Date.now()`, 2 `new Date`, 5 `requestAnimationFrame`, 12 timers, 0 `performance.now`.
- **Check:** 17/17 `.js` files pass `node --check`. Entrypoint `js/main.js` uses RequireJS AMD modules (`js/require.js`, `data-main="js/main"`), Howler audio, Mousetrap, and `localStorage`.

### 6. `jabolcni/Lambergar`
- **SHA:** `ef59e8c4b102473749027ef0299298aaedcdd80d` (MIT, `LICENSE`)
- **RNG/Clock:** 0 `rand`/`srand`/`random`/`time`/`gettimeofday`/`clock`/`sleep` in `.c` files.
- **Check:** 0/4 `.c` files pass `clang -fsyntax-only -std=c11` (`src/fathom/*.c` missing `int32_t`, `src/windows_large_pages.c` missing `windows.h`). Primary engine is Zig (`src/*.zig`), and `zig` is not installed on `Mac.lan`.
