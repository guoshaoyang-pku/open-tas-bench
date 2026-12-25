# External Smoke Test — Batch 23 (PURE TRUE-TAS)

- **Generated:** `2026-12-25T08:40:00-08:00`
- **Execution host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, Python `3.10.12`, zero GPU, zero Mac CPU load)
- **Workspace:** `pro5kvrdma2:/tmp/open-tas-ext-batch23`
- **Deduplication:** Checked against `338` repo slugs across `data/*.json` and `harness/adapters/external_smoke*.json` (batches 1–22, including `idocohenman-del/driftlight`, `Borealiscodes/Mitakihara-Labyrinth-Arcade`, `mxthevs/chartbuster`, `zynthlabsio/apex-ascent`, `gcgarriga/apollo-docking-game`, `dprevoznik/splitshift`). **0 duplicates found.**
- **Fetch note:** Repos were pinned via GitHub API HEAD SHA and fetched as exact-SHA codeload tarballs via `curl` (no `git clone`). Note: `Iampattanayak/Racer` (1.8 MB) timed out during download and was replaced with the compact 74 KB `BenjaminWFox/unicorn-drift-js13kgames-2026`.

## Summary Table

| Repo | Genre | Lang | License | Pinned SHA | Syntax / Tests | Determinism / RNG-Clock | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `triqui/triqui-engine` | 2D precision platformer engine (wall jump, 8-way dash, coyote time, jump buffer) | JS | MIT (`LICENSE`) | `24450a1cc3ce` | 39/39 `node --check`; `node --test` 66/66 (167.8 ms); `smoke.mjs` 24/24 (400 frames) | 0 RNG/clock in `src/`; 2x SHA-256 identical (`916ee3cb...`) | **pass_headless_deterministic** |
| `MarcoZorn/Metronomicon` | Rhythm dungeon crawler / timing game (beat-per-tile, judge windows) | JS | MIT (`LICENSE`) | `ae95130a5608` | 8/8 `node --check`; `node test.mjs` (`timing self-check ok`) | 0 RNG/clock in `js/timing.js`, `level.js`, `music.js`, `sprites.js`; 2x SHA-256 identical (`8e15cff1...`) | **pass_headless_deterministic** |
| `oensed/webmaku` | Danmaku / bullet-hell web engine | JS | MIT (`LICENSE`) | `186f14400a66` | 2/2 `node --check` (`config.js`, `engine.js`) | 0 `Math.random`/`Date.now`; only `performance.now`/`rAF` in `engine.js` | **pass_static_core_clean** |
| `BenjaminWFox/unicorn-drift-js13kgames-2026` | 3D drift racing / arcade (js13kGames 2026) | TS | MIT (`LICENSE`) | `c97ffe0c6cb6` | 2/2 `node --check` (`.mjs` tools); TS source in `src/` | `Math.random` isolated to sparks/audio; needs TS build/strip | **pass_static_core_needs_build** |
| `jvalecillos/js13kgames2020` | 2D platformer (13 KB JS arcade entry) | JS | MIT (`LICENSE`) | `71bd5d8340a1` | 14/14 `node --check` | 0 RNG/clock in gameplay (1 `Math.random` in `zzfx.js`); imports `kontra` | **pass_syntax_needs_shim** |
| `12D229D/cosmic-starlight-shmup` | 2D arcade bullet-hell shmup (geometric danmaku) | JS | MIT (`LICENSE`) | `cc4c39e201a4` | 6/6 `node --check` | Heavy `Math.random` (41) + `setTimeout` (20) across all 6 files; needs shims | **pass_syntax_needs_shim** |

## Top 4 Immediate TRUE-TAS Adapter Candidates

1. **`triqui/triqui-engine`** — Clean 2-file `src/` core (`triqui.js`, `raycast.js`) with zero RNG/clock calls, variable jump, coyote time, jump buffer, wall slide/jump, and 8-way dash. Passes 66/66 built-in tests in 167.8 ms, runs 24/24 smoke scripts for 400 frames cleanly, and produces bit-exact double-run hashes.
2. **`MarcoZorn/Metronomicon`** — Compact 8-file rhythm/timing game with decoupled `js/timing.js` (beat/seconds conversion and judgment windows) and built-in `test.mjs` self-check passing identically across double runs.
3. **`oensed/webmaku`** — Minimal 2-file JavaScript danmaku bullet-hell engine with zero `Math.random`/`Date.now` calls; trivial to wrap with a fixed `dt` loop for frame-exact bullet-hell TAS.
4. **`BenjaminWFox/unicorn-drift-js13kgames-2026`** — Compact TypeScript 3D drift racing entry with RNG isolated to visual sparks/audio; compile or strip types and feed fixed `dt` inputs for drift time-trial TAS.
