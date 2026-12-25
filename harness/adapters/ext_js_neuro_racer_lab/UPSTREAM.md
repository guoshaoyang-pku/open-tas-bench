# ext_js_neuro_racer_lab

- **Upstream Repo:** https://github.com/Blizzeq/neuro-racer-lab
- **Pinned Commit SHA:** `e9ff8a81d339c9d15411b041873470e84e1d8226` (`e9ff8a81d3`)
- **License:** MIT (Copyright (c) 2026 Jakub Krasuski, root `LICENSE` verified)
- **Simulation:** 60 Hz fixed-`dt` (1/60 s) top-down drift/racing physics (`src/lib/simulation.ts`), capsule wall collision, 5-ray sensor fan, grip-limited yaw rate (`LATERAL_ACCEL_LIMIT = 0.32`, `LATERAL_GRIP = 0.22`, `MAX_SPEED = 9.8`). Zero `Math.random`/`Date.now`/`performance.now` calls in `src/lib/simulation.ts`.
- **Tracks:** All 4 built-in benchmark tracks from `src/lib/geometry.ts` & `src/lib/benchmarkTracks.ts` (`preset` / Neon Circuit, `oval`, `kidney`, `technical`, `width = 124 px`). Non-deterministic `Date.now()`/`Math.random()` track ID in `buildTrackFromCenterline()` is replaced deterministically with `neuro-racer-<track>`.
- **Adapter & Solver:**
  - `adapter.mjs`: Headless ES module wrapper using Node v22 built-in `module.stripTypeScriptTypes` to compile the 6 upstream TS modules (`geometry.ts`, `trackIndex.ts`, `benchmarkTracks.ts`, `curriculum.ts`, `neural.ts`, `simulation.ts`) into temp `.mjs` files, driving upstream `stepCar()` directly via a deterministic direct-control shim hooked into `evaluateNetwork` (falls back to upstream `neural.evaluateNetwork` when inactive). Includes quantized (`round(v * 127)`) RLE encode/decode and double-run SHA-256 verification.
  - `solve.mjs`: Runs `full_throttle_baseline` vs two-stage `mpc_beam_trajopt_tas` (safety-first receding-horizon MPC beam search at `CHUNK=4`, `ROLLOUT=48`, followed by coordinate-descent local trajectory optimization over throttle and apex steering) across all 4 tracks with 0 crashes.
