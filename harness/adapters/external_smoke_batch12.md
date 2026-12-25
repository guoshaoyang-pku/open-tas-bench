# External Real-Repo Smoke Tests — Batch 12

- **Host:** `Mac.lan` (`Darwin arm64`)
- **Tools:** `git`, `node v26.3.0`, `Apple clang`, `python3`
- **Clone Root:** `/tmp/open-tas-ext-batch12`
- **Isolation:** Only `harness/adapters/external_smoke_batch12.json` and `harness/adapters/external_smoke_batch12.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos verified absent from `data/games.json` and `/tmp/open-tas-ext-batch{1..11}/`. Dropped candidates: `selenebun/bullethell` (duplicate of batch9), `db3108/michi-c2` (no `LICENSE` file), `JerryZ8889/TowerDefense` (no `LICENSE` file), and `IncludeLuisFerreira/Checkers-intelligence` (Java codebase, outside C/JS scope).

## Summary Table

| Repo | Lang | Genre | License | Pinned SHA | Syntax | Smoke Status | Double-Run Match | Position/Seed-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `namanthanki/chal` | C | Single-File NNUE UCI Chess Engine | MIT (`LICENSE`) | `dcf634b00a8d` | 1/1 passed | `pass_headless_deterministic` | Yes (`51fbd663...`) | Yes (`f7f37512...`) |
| `simpleusername96/ink-fill` | JS | Physics Territory-Capture Puzzle-Action | MIT (`LICENSE`) | `9ac8f362e4cf` | 7/7 + 244 KB inline | `pass_headless_deterministic` | Yes (`68370969...`) | Yes (`14f43a80...`) |
| `Wladyslaw13/rogue-2d-game` | JS | 2D Dungeon Roguelike (DOM/JS) | MIT (`LICENSE`) | `8f9ce2c2226d` | 1/1 passed | `pass_headless_deterministic` | Yes (`28c993e9...`) | Yes (`f3b1e119...`) |
| `amitjoshi2724/Spaceship-Flight` | JS | Asteroids Arcade + RL Agent / Asteroidle | MIT (`LICENSE`) | `7e9f4c362b43` | 11/11 passed | `pass_headless_module_deterministic` | Yes (`9e9fe3ce...`) | Yes (`726282d1...`) |
| `vidushisen/Elemental-Tower-Defence` | JS | Elemental Tower Defense (Canvas ES) | MIT (`LICENSE`) | `5df5aa93a724` | 8/8 passed | `pass_syntax_requires_canvas_dom` | N/A | N/A |
| `bibryam/space-shooter` | JS | Retro Space-Shooter / Shmup (p5.js) | MIT (`LICENSE`) | `6cd66acaaa8d` | 6/6 passed | `pass_syntax_requires_p5_dom` | N/A | N/A |

## Repo Notes

### 1. `namanthanki/chal`
- **SHA:** `dcf634b00a8dfd9baea1495fa04d679117a98bdc` (MIT)
- **RNG/Clock:** 7 `clock()`, 0 `rand()`/`srand()`/`time()`/`gettimeofday()`/`sleep()`.
- **Build & Syntax:** 1/1 `.c` file (`src/chal.c`) passes `clang -fsyntax-only -std=c11 -I src`. Compiled cleanly with `clang -O2 -Wno-everything -lm` to `/tmp/open-tas-ext-batch12/_chal_bin`.
- **Perft & Determinism:** `Perft(4) = 197281 nodes in 0.003s (69.76 MNPS)`. UCI `go depth 5` (normalizing `time`/`nps`) matched across both `startpos` runs (`bestmove g1f3`, `score cp 30`, `nodes 894`, `pv g1f3 g8f6 d2d4 d7d5 c2c3`, `sha256=51fbd6633b3d3cd0cfabda5adf797e50b42d70e66b42153a9de37ada315246f0`) and diverged on `moves e2e4 e7e5 g1f3 b8c6` (`bestmove d2d4`, `score cp 60`, `nodes 1511`, `pv d2d4 e5d4 f3d4 c6d4 d1d4`, `sha256=f7f375121593f44c7da3c5cde9625d79a157e021910846a51c8663eee556264f`).

### 2. `simpleusername96/ink-fill`
- **SHA:** `9ac8f362e4cf9a2b215fae2e80adfe26bbecb7e7` (MIT)
- **RNG/Clock:** 0 `Math.random()`/`Date.now()`/`new Date`/`performance.now()`, 2 `requestAnimationFrame`, 1 timer.
- **Check:** 7/7 `.cjs` files and extracted 244,066-byte inline `<script>` (`/tmp/open-tas-ext-batch12/_ink_fill_inline.js`) pass `node --check`.
- **Determinism:** Built-in Node physics verifier `tools/campaign.cjs` (`loadEngine` + `verifyStage`) against `tests/campaign-certificate.json` (52 stages across 7 worlds + bosses) matched across both `first-line` runs (`cases=3`, `par=1`, `sha256=68370969802820dce1f5f3c0cfd6bcb0e131cd2157d9cbc82d2b28e749a77518`) and diverged on `boss-final` (`cases=3`, `par=6`, `sha256=14f43a800e245865e4f57f1517f93862d1a059c52ca04d5d5f5fe0509cdf773b`).

### 3. `Wladyslaw13/rogue-2d-game`
- **SHA:** `8f9ce2c2226d1569f53ae67c83dfd567da8ea0a1` (MIT)
- **RNG/Clock:** 1 `Math.random()` helper call site, 0 clock/rAF/timer calls.
- **Check:** 1/1 `.js` file (`index.js`, 10,880 bytes) passes `node --check`.
- **Determinism:** Node VM test instantiating `new Game()`, calling `game.init()`, and dispatching 30 WASD/Space keydown events with seeded LCG `Math.random` and minimal DOM stubs matched across both `seed=42` runs (`err=null`, `rngCalls=354`, `tiles=22080`, `sha256=28c993e99f4bf07e3a55675767ad476bcdc29dab7fcb94293b033a3cbf50346a`) and diverged on `seed=99` (`rngCalls=463`, `tiles=28800`, `sha256=f3b1e11931e135d771a48daabf6487ddf42bc8f52c7a64b63567af83116d48b6`).

### 4. `amitjoshi2724/Spaceship-Flight`
- **SHA:** `7e9f4c362b43e45856e79f012fa7ebbf91942ab4` (MIT)
- **RNG/Clock:** 65 `Math.random()`, 15 `Date.now()`, 10 `new Date`, 8 `performance.now()`, 8 `requestAnimationFrame`, 17 timers.
- **Check:** 11/11 `.js` files pass `node --check`.
- **Determinism:** Node ESM import of `asteroidle/js/prng.js` (`hashString`, `createMulberry32`, `generateDailyChallenges`) matched across both `2026-12-25` runs (`hash=1294219629`, `challengeCount=5`, `sha256=9e9fe3cedafb33ef17983642696fec2fa3606a1b2d6bc34767f689bace788864`) and diverged on `2026-12-26` (`hash=1243886772`, `challengeCount=5`, `sha256=726282d1d3142ecf91ed3f795a74c6eb6a3917e5b3f8b7a98f3a893a37ad9654`). Full arcade loop requires browser Canvas/DOM/Audio.

### 5. `vidushisen/Elemental-Tower-Defence`
- **SHA:** `5df5aa93a72453eff68a5d2e512ea00636c48d95` (MIT)
- **RNG/Clock:** 16 `Math.random()`, 0 `Date.now()`/`new Date`/`performance.now()`, 2 `requestAnimationFrame`, 5 timers.
- **Check:** 8/8 `.js` ES module files pass `node --check` with zero external npm dependencies. Full loop requires browser Canvas/DOM/WebAudio.

### 6. `bibryam/space-shooter`
- **SHA:** `6cd66acaaa8da45cdb7fd3f32ac392c009d112a2` (MIT)
- **RNG/Clock:** 0 `Math.random()`/`Date.now()`/`new Date`/`performance.now()`/`rAF`, 4 timers (uses p5.js `random()`).
- **Check:** 6/6 `.js` files pass `node --check`. Loads `p5.js 1.7.0` and `p5.sound.min.js` from CDN and requires browser DOM runtime.
