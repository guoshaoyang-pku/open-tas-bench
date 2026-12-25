# External Real-Repo Smoke Tests — Batch 17

- **Host:** `Mac.lan` (`Darwin arm64`)
- **Tools:** `git` (`/usr/bin/git`), `node v26.3.0`, `Apple clang / clang++ 15.0.0`, `Python 3.14.7`
- **Clone Root:** `/tmp/open-tas-ext-batch17`
- **Isolation:** Only `harness/adapters/external_smoke_batch17.json` and `harness/adapters/external_smoke_batch17.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos (plus unused backup `cosinekitty/flywheel` at `feae32e0bb14`, MIT) verified absent from `data/games.json` (219 entries) and `external_smoke*.json` (batches 1–16, 96 URLs).

## Summary Table

| Repo | Lang | Genre | License | Pinned SHA | Syntax / Build | Smoke Status | Double-Run Match | Input/Pos/Seed-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `yunusemreyldz07/SoloEngine` | C++ | UCI Chess Engine (3100+ CCRL, Magic Bitboards + 512HL NNUE) | MIT (`LICENSE`) | `a1df7595d970` | 11/11 passed (arm64 bin) | `pass_headless_deterministic` | Yes (`6e5184c4...`) | Yes (`cc369ca2...`) |
| `arakan94/othello` | C++ | Othello / Reversi Board Game with AI (C++11 CLI) | MIT (`LICENSE`) | `ada654e337cb` | 11/11 passed (arm64 bin) | `pass_headless_deterministic` | Yes (`8bdb1cd6...`) | Yes (`af3a4fe8...`) |
| `ehgzao/DungeonScoundrel` | JS | Roguelike Deck-Building Card Game (6 Classes, Procedural Map) | MIT (`LICENSE`) | `ea1642b5b0e0` | 38/38 passed (`unit.mjs` OK) | `pass_headless_deterministic` | Yes (`75fdc3d6...`) | Yes (`ad00a04e...`) |
| `chatton/Pacman` | JS | Arcade Pac-Man Clone (Canvas + BFS Ghost Pathfinding) | MIT (`LICENSE`) | `127d13545f0b` | 1/1 passed | `pass_headless_deterministic` | Yes (`4b7c61f9...`) | Yes (`b3d27bf6...`) |
| `manursutil/space-invaders` | JS | Arcade Space Invaders Shooter (Canvas + Levels & Power-Ups) | MIT (`LICENSE`) | `b9fecd6daa62` | 1/1 passed | `pass_headless_deterministic` | Yes (`ea1ab74e...`) | Yes (`91b0eb13...`) |
| `duanegoodner/xiangqigame` | C++ | Xiangqi (Chinese Chess) AI Engine (C++20 + Zobrist TT) | MIT (`LICENSE.txt`) | `95f8da5c8b64` | 0/22 `.cpp` (needs CMake deps) | `fail_missing_cmake_deps` | N/A | N/A |

## Repo Notes

### 1. `yunusemreyldz07/SoloEngine`
- **SHA:** `a1df7595d970247f541db9df4cab7f6cb218c5f4` (MIT, `LICENSE`)
- **RNG/Clock (excluding `nnue_data.h`):** 2 `mt19937`, 7 `chrono::`, 1 `clock()`, 0 `rand`/`srand`/`random_device`/`time`/`sleep`.
- **Check:** 11/11 `.cpp` files pass `clang++ -fsyntax-only -std=c++20`. Compiled cleanly to `/tmp/open-tas-ext-batch17/_solo_bin` (1,013,096 bytes, arm64 Mach-O) with embedded 512HL NNUE.
- **Determinism:** Headless UCI stdin replay (`go depth 7`), hashing `id` + `bestmove` lines. Both `posA` (`e2e4 e7e5 g1f3 b8c6`) runs matched (`bestmove d2d4`, `sha256=6e5184c4571a81362bbb433eb1cfc8504cf70e0313bb544ab12fafc690da2266`), while `posB` (`d2d4 d7d5 c2c4 e7e6`) diverged (`bestmove g1f3`, `sha256=cc369ca2da2f0f5a2e858b83a458b6faad0a843ce4b0f5647676ff5ef3cf12c7`).

### 2. `arakan94/othello`
- **SHA:** `ada654e337cbee5928185d4fcf8bd45da9b4d63b` (MIT, `LICENSE`)
- **RNG/Clock:** 1 `rand()`, 1 `srand()`, 1 `time()`, 0 `mt19937`/`random_device`/`chrono`/`clock`/`sleep`.
- **Check:** 11/11 CLI `.cc` files pass `clang++ -fsyntax-only -std=c++11 -Isrc`. Compiled cleanly to `/tmp/open-tas-ext-batch17/_othello_cli` (109,456 bytes, arm64 Mach-O) with zero Qt5 dependency.
- **Determinism:** Headless stdin replay against `_othello_cli`. Both `posA` (`start / d3 / c3 / exit / exit`) runs matched (`3,143 bytes`, `sha256=8bdb1cd6f3b56e278d42bfd0a0d31dd1d0a8550ea145e7440d030565ce5d6d9a`), while `posB` (`start / c4 / c5 / exit / exit`) diverged (`3,143 bytes`, `sha256=af3a4fe874384fd57a43c2bd990b16a5f9eabd6e51a11d49267693c09edde6fa`).

### 3. `ehgzao/DungeonScoundrel`
- **SHA:** `ea1642b5b0e094d887abc5e5508c24969ca23cc0` (MIT, `LICENSE`)
- **RNG/Clock:** 31 `Math.random()`, 19 `Date.now()`, 12 `new Date`, 2 `performance.now()`, 2 `requestAnimationFrame`, 71 timers.
- **Check:** 38/38 `.js` files pass `node --check`. `node tests/unit.mjs` passes all unit checks (`ascensionEffects`, `runRand`, `economy`, `RC=0`); `tests/smoke.mjs` requires Playwright.
- **Determinism:** Imported `public/src/js/modules/game-state.js` directly in Node ESM. Both `seed=12345, A10` runs matched (`sha256=75fdc3d64505fd43c72f9330d992c03a57d84455baac4d311cea284aaec89ad8`), while `seed=54321, A10` diverged (`sha256=ad00a04ea13c62736e6ed8222bc2fa112cc63dca254b93249d56033298c16b87`).

### 4. `chatton/Pacman`
- **SHA:** `127d13545f0b171d74d15f0f39e48b6c3e62ba8a` (MIT, `LICENSE`)
- **RNG/Clock:** 2 `Math.random()`, 1 `requestAnimationFrame`, 3 timers, 0 `Date.now`/`new Date`/`performance.now`.
- **Check:** 1/1 `.js` file (`js/script.js`) passes `node --check`.
- **Determinism:** 90-frame Node VM `rAF` loop with seeded LCG `Math.random` (`seed=12345`), mocked `Date`/`performance` (+16ms/frame), and Canvas/DOM/Audio stubs. Both Trace A runs matched (`drawCalls=1890`, `rngCalls=0`, `sha256=4b7c61f9b28374d2b8cbbabb733a67ab789d84db494401a475bd39f95b90115d`), while Trace B diverged (`drawCalls=1830`, `sha256=b3d27bf69f3ddbe024a09a0a9f4413eb870a3831ca16181dfc6530b81b6b0196`).

### 5. `manursutil/space-invaders`
- **SHA:** `b9fecd6daa626a0f02c7f22ae399676d26d74daa` (MIT, `LICENSE`)
- **RNG/Clock:** 17 `Math.random()`, 1 `new Date`, 2 `requestAnimationFrame`, 15 timers, 0 `Date.now`/`performance.now`.
- **Check:** 1/1 `.js` file (`index.js`) passes `node --check`.
- **Determinism:** 120-frame Node VM `rAF` loop after clicking `#start` with seeded LCG `Math.random` (`seed=12345`), mocked `Date`/`performance` (+16ms/frame), and Canvas/DOM/Audio stubs. Both Trace A runs matched (`drawCalls=112268`, `rngCalls=1664`, `finalSeed=3007974073`, `sha256=ea1ab74ea68ec62656e930b3528afed71f7efc712c8298afe709aaed43c01932`), while Trace B diverged (`sha256=91b0eb131f7d2e6c615308db874eac0b50a2d15cb872f6677267d7665811f444`).

### 6. `duanegoodner/xiangqigame`
- **SHA:** `95f8da5c8b64712ab44a177d13bcbbb550070940` (MIT, `LICENSE.txt`)
- **RNG/Clock:** 13 `mt19937`, 27 `random_device`, 15 `chrono::`, 1 `time()`, 2 `sleep`.
- **Check:** 0/22 `src/*.cpp` files pass standalone `clang++ -fsyntax-only -std=c++20` due to missing CMake-fetched dependencies (`pybind11`, `nlohmann/json`, `json-schema-validator`); 6/6 `.js` files pass `node --check`.
