# External Smoke Test — Batch 24 (PURE TRUE-TAS)

- **Generated:** `2026-12-25T08:47:00-08:00`
- **Execution host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, Python `3.10.12`, zero GPU, zero Mac CPU load)
- **Workspace:** `pro5kvrdma2:/tmp/open-tas-ext-batch24`
- **Deduplication:** Checked against `309` repo slugs across `data/games.json` and `harness/adapters/external_smoke*.json` (batches 1–23). **0 duplicates found.**
- **Fetch note:** Repos were pinned via GitHub API HEAD SHA and fetched as exact-SHA tarballs via `curl` (no `git clone`). Three small repos (`AmundsenZach/gravitic-zephyr`, `commit4am/bouncy-castle`, `paulrobello/drive`) were excluded after tarball inspection showed no root `LICENSE` file; `Chmood/shmup` timed out at 1.1 MB on the proxy.

## Summary Table

| Repo | Genre | Lang | License | Pinned SHA | Syntax / Smoke | Determinism / RNG-Clock | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `benburrill/asteroidal-lander` | Physics Lunar Lander (Newtonian gravity + rigid-body collision) | JS | MIT (`LICENSE`) | `27b6a87d55e0` | 16/16 `node --check`; `smoke_al.mjs` (600 ticks on `vmath.js`, `collision.js`) | 0 RNG/clock in `src/engine/` (only 2 `rAF` in `loop.js`); 2x SHA-256 identical (`7b38d2c8...`) | **pass_headless_deterministic** |
| `CoolSpring8/celeste-lite` | 2D precision platformer (60 Hz, dash/jump buffers, coyote time, hitstop, 19 rooms) | TS | MIT (`LICENSE`) | `61c5c3415d5c` | Node 22 `--experimental-strip-types` leaf smoke (`src/constants.ts`, 9 exports) | 0 RNG/clock in `src/entities/`; `Math.random` isolated to shake/view effects; 2x SHA-256 identical (`fd488345...`); needs TS/Vite/Bun resolver | **pass_static_core_needs_build** |
| `religa/stepfever` | Rhythm / timing game (StepMania/DDR charts, `JudgmentEngine`, `TimingEngine`) | TS | MIT (`LICENSE`) | `bfc323222aae` | Node 22 `--experimental-strip-types` leaf smoke (`JudgmentEngine`, `TimingEngine`) | 0 `Math.random` across all 126 TS files; 0 `perf.now`/`rAF`/`setTimeout` in `packages/core/`; 2x SHA-256 identical (`6421b872...`); needs TS/Vite/Bun resolver | **pass_static_core_needs_build** |
| `leomeloxp/shmup` | Retro arcade shoot-'em-up (HTML5 Canvas / Phaser) | JS | MIT (`LICENSE`) | `d8355778b566` | 7/7 `node --check` | 0 RNG/clock in all 5 non-vendor game files (`app.js`, `boot.js`, `game.js`, `mainMenu.js`, `preloader.js`); Phaser/jQuery vendored | **pass_static_core_clean** |
| `jdardash/alien-escape` | Retro arcade Galaga speedrun (pure ES modules + thin Phaser 3) | JS | MIT (API) | `7dea1987a9dc` | Not run (tarball timed out at 1.3 MB) | API-verified MIT, 22.9 MB history | **api_verified_tarball_timeout** |
| `A2source/Py-Mania` | 8-Key rhythm game | Python | Apache-2.0 (API) | `9931834a2960` | Not run (20.8 MB repo skipped) | API-verified Apache-2.0 | **api_verified_large_skipped** |

## Top 4 Immediate TRUE-TAS Adapter Candidates

1. **`benburrill/asteroidal-lander`** — Clean 16-file vanilla JS Newtonian gravity + rigid-body lander with zero RNG/clock calls in `src/engine/`, 16/16 `node --check`, and a verified 600-tick bit-exact double-run (`7b38d2c8...`). Ready for immediate fixed-`dt` lander fuel/time-optimal TAS wrapping.
2. **`CoolSpring8/celeste-lite`** — Best-in-class 60 Hz precision platformer prototype (dash/jump buffers, coyote time, hitstop, 19 rooms) with zero RNG/clock calls in `src/entities/` and `Math.random` strictly isolated to camera shake/view effects. Bundle/transpile with Vite or Bun to run the full 60 Hz physics loop headlessly.
3. **`religa/stepfever`** — Clean TypeScript StepMania/DDR rhythm core with `JudgmentEngine` and `TimingEngine`, zero `Math.random` across all 126 TS files, and zero `performance.now`/`rAF`/`setTimeout` in `packages/core/`. Transpile/resolve extensionless TS imports for frame-exact rhythm chart TAS.
4. **`leomeloxp/shmup`** — Compact retro arcade shmup whose 5 non-vendor game files (`app.js`, `boot.js`, `game.js`, `mainMenu.js`, `preloader.js`) have 0 `Math.random` and 0 clock/timer calls. Shim the vendored Phaser 2 update loop for deterministic arcade score/speedrun TAS.

## Excluded / Skipped During Verification

- `AmundsenZach/gravitic-zephyr` (`f0719256129b`), `commit4am/bouncy-castle` (`aa0bcb0e88cc`), `paulrobello/drive` (`69efc9131fb3`): downloaded cleanly (14–40 KB), excluded because no root `LICENSE` file exists.
- `Chmood/shmup` (`90692cc63ee3`): MIT on GitHub API, timed out at 1.1 MB on `pro5kvrdma2` proxy.
