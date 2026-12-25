# ext_js_night_rally

- **Upstream Repo:** https://github.com/ZazaGdev/night-rally
- **Pinned Commit SHA:** `53938e3e8af0fa0f9cc7a5b9d014ea293bc2288d` (`53938e3e8af0`)
- **License:** MIT (Copyright (c) 2026 ZazaGdev, root `LICENSE` verified)
- **Simulation:** 120 Hz rigid-body rally physics (`src/handling/car.js`), built-in quantized input replay (`src/handling/run.js`, `Math.round(v * 127)`), seeded stage generation (`src/stage/stage.js`, `0` `Math.random()` calls in `src/handling/` and `src/stage/`).
- **Stage Geometry:** `length = 2110m`, `startS = 20m`, `finishS = 1960m` (1,940m timed stage), tarmac/gravel/mud/standing-water puddles, 2 tight hairpins (-155°/40m, +160°/41m), sweeping gravel hairpin (-122°/135m). Note: `seed` deterministically alters off-road hills and tree placement (`1841` trees on `seed=42`, `1826` trees on `seed=99`) while `LAYOUT` is fixed.
- **Adapter & Solver:**
  - `adapter.mjs`: Headless ES module wrapper exposing `loadStage(seed)`, `createSession(stage, preset)` with exact `copyState` snapshots, RLE quantized input encode/decode, and double-run `playBack()` SHA-256 verification.
  - `solve.mjs`: Runs `full_throttle_baseline` vs envelope-aware safety-first rolling MPC/beam racing TAS (`mpc_beam_racing_tas`) at 120 Hz (`CHUNK_TICKS=10`, `ROLLOUT_TICKS=180`).
