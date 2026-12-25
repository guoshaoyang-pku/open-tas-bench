# External Real-Repo Smoke Tests — Batch 21 (PURE TRUE-TAS)

- **Host:** `MacBook-Pro-3.local` (`Darwin arm64`)
- **Tools:** `git` (`/usr/bin/git`), `node v26.3.0`, `Apple clang 15.0.0`, `Python 3.14.7`
- **Clone Root:** `/tmp/open-tas-ext-batch21`
- **Isolation:** Only `harness/adapters/external_smoke_batch21.json` and `harness/adapters/external_smoke_batch21.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos (plus unused backup `Nyuke235/Touhou-Tales-of-Danmaku` at `166d57edb42e`, MIT) verified absent (`0` duplicates) from all `308` known GitHub repo slugs across `data/*.json` and `harness/adapters/external_smoke*.json` (note: batch 18–20 JSON files were not present in `harness/adapters/` on this host).

## Summary Table

| Repo | Lang | Genre | License | Pinned SHA | Syntax / Build | Smoke Status | Double-Run Match | Input-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `jcaldwell-labs/tario` | C99 | Precision ASCII Platformer (60 FPS, Coyote Time, Jump Buffer) | MIT (`LICENSE`) | `391cdd616ff2` | 7/7 `clang` + 12/12 tests | `pass_headless_deterministic` | Yes (`4f6d4705...`) | Yes (`3f51eece...`) |
| `ZazaGdev/night-rally` | JS | Custom-Physics 120 Hz Rally Racer (Seeded Stages, Input Replay) | MIT (`LICENSE`) | `53938e3e8af0` | 239/239 `node --check` | `pass_headless_deterministic` | Yes (`463b76e3...`) | Yes (`3bf7697b...`) |
| `jplenio/skybobble` | JS | One-Button Rhythm & Timing Game (19 JS Modules, Web Audio) | MIT (`LICENSE`) | `676f1d81173c` | 19/19 `node --check` | `pass_headless_deterministic` | Yes (`c00d5446...`) | Yes (`b50da3e8...`) |
| `Tombarr/kaios-frogger` | JS | Retro Arcade Frogger Speedrun (Canvas, Grid Timing) | MIT (`LICENSE.md`) | `b8bce62cbeea` | 1/1 `node --check` | `pass_headless_deterministic` | Yes (`3a58f94b...`) | Yes (`bde7ed25...`) |
| `WXFffff666/stg-game` | TS/JS | Bullet-Hell Danmaku STG (Star Domain STG, Bosses, 200+ Skills) | MIT (`LICENSE`) | `5b8418b9e064` | 207/208 `node --check` | `partial_needs_vite_tsc_build` | N/A | N/A |
| `mrigankad/saltline` | HTML/JS | Cel-Shaded Physics Time-Trial Racer (Single-File, Ghost Replay) | MIT (`LICENSE`) | `1ec73a93b18b` | 1/1 inline `node --check` | `pass_syntax_needs_threejs_webgl` | N/A | N/A |

## Repo Notes

### 1. `jcaldwell-labs/tario`
- **SHA:** `391cdd616ff295a63a64883bc42790a25ecfd235` (MIT, `LICENSE`)
- **RNG/Clock:** `0 rand`, `0 srand`, `1 time`, `1 clock_gettime`, `0 gettimeofday`, `1 sleep`.
- **Check:** 7/7 `src/*.c` pass `clang -fsyntax-only -std=c99 -D_POSIX_C_SOURCE=200809L -Iinclude`. `make` builds cleanly with zero warnings (`tario`, 37,064 bytes arm64 Mach-O), and `make test` passes 12/12 unit tests.
- **Determinism:** 180-frame fixed-dt (`1/60s`) C harness linked against `build/player.o`. Both Trace A runs matched (`sha256=4f6d4705a7d071e19271134bb1a4a76433ae1416b703bb1584a36a21ca2ae4bf`), while Trace B diverged (`sha256=3f51eecec352798f8e5600c14c209846eba8ed41f65e4c26960b14963be4f376`).

### 2. `ZazaGdev/night-rally`
- **SHA:** `53938e3e8af0fa0f9cc7a5b9d014ea293bc2288d` (MIT, `LICENSE`)
- **RNG/Clock:** `0 Math.random()`, `0 Date.now()`, `0 new Date`, `30 performance.now()`, `1 requestAnimationFrame`, `10 timers`.
- **Check:** 239/239 `.js/.mjs` files pass `node --check`. Pure physics engine (`src/handling/car.js`, `DT = 1/120`, quantized input recording/playback in `src/handling/run.js`) and seeded stage generator (`src/stage/stage.js`) import directly in Node ESM with zero npm dependencies.
- **Determinism:** 600-step Node ESM replay on `createStage(12345)` with `defaultParams()`. Both Trace A runs matched (`final=600:5.891048,0.382428,-27.157872|...`, `sha256=463b76e3b6be77f097328dc389e933019a50a453b1f18d0edc1608eb3d6ab416`), while Trace B diverged (`final=600:-8.754807,0.412669,-33.665616|...`, `sha256=3bf7697b24be3d4188a00978c539aee7e0bc8b542c603a0302285e241d6604de`).

### 3. `jplenio/skybobble`
- **SHA:** `676f1d81173ccfbed1400baf5d56f851323a9f89` (MIT, `LICENSE`)
- **RNG/Clock:** `68 Math.random()`, `1 Date.now()`, `2 new Date`, `0 performance.now()`, `1 requestAnimationFrame`, `3 timers`.
- **Check:** 19/19 `.js` files pass `node --check`.
- **Determinism:** 120-frame Node VM loop loading `index.html` init script + all 19 `src/**/*.js` modules with seeded LCG `Math.random` (`seed=12345`), mocked `Date` (+16ms/frame), and Canvas/DOM/WebAudio stubs. Both Trace A runs matched (`drawCalls=42735`, `rngCalls=579`, `finalSeed=3691887446`, `birdY=265.5104`, `sha256=c00d5446127963d047b624a9d39d9dc09a9bdf533d100efa385c9ff4e59c45e0`), while Trace B diverged (`drawCalls=40905`, `rngCalls=567`, `finalSeed=2074371610`, `birdY=982.3846`, `sha256=b50da3e82582f04045999e1631afa42b6035649163ef4cebae1601b3b5d54387`).

### 4. `Tombarr/kaios-frogger`
- **SHA:** `b8bce62cbeea05727a754d8daa22e21342079fbc` (MIT, `LICENSE.md`)
- **RNG/Clock:** `1 Math.random()`, `0 Date.now()`, `2 new Date`, `0 performance.now()`, `3 requestAnimationFrame`, `9 timers`.
- **Check:** 1/1 `.js` file (`scripts/main.js`) passes `node --check`.
- **Determinism:** 120-frame Node VM `rAF` + deterministic `setInterval` driver (without pressing `Enter`, which toggles pause). Both Trace A runs matched (`drawCalls=1763`, `rngCalls=0`, `sha256=3a58f94bb5b9fa739e09dd3be48865aee3415e08f459dca12ce67b91b4591696`), while Trace B diverged (`drawCalls=1763`, `rngCalls=0`, `sha256=bde7ed2575f7f81b7544e38e8697f18b1130fbaba42934e0a8d13115b6048cf5`).

### 5. `WXFffff666/stg-game`
- **SHA:** `5b8418b9e06469cc95b8fa3dbd08bfb2fbd4820f` (MIT, `LICENSE`)
- **RNG/Clock:** `239 Math.random()`, `46 Date.now()`, `5 new Date`, `34 performance.now()`, `23 requestAnimationFrame`, `79 timers`.
- **Check:** 207/208 `.js/.mjs` files pass `node --check` (only failure is a JSDoc comment typo in `tools/patch-sandbox-config-gates.mjs:89`). Built-in `node tools/verify-dodge.mjs` runs natively without `npm install`. Full gameplay build requires installing devDependencies (`typescript ^5.8.3`, `vite ^6.3.5`, `vite-plugin-pwa ^0.21.2`).

### 6. `mrigankad/saltline`
- **SHA:** `1ec73a93b18b8cf470c4c7a427a9e779fdafbe11` (MIT, `LICENSE`)
- **RNG/Clock:** `18 Math.random()`, `0 Date.now()`, `0 new Date`, `2 performance.now()`, `2 requestAnimationFrame`, `4 timers`.
- **Check:** 1/1 extracted inline `<script>` block from `index.html` (693 lines) passes `node --check`. Requires Three.js r158 (loaded via CDN) and WebGL / headless Chromium for runtime determinism smoke.
