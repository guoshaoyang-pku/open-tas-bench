# Upstream Provenance — `ext_js_pixel_forge`

- **Repository:** `https://github.com/BadCodesGG/pixel-forge`
- **Commit SHA:** `c657f9c5`
- **License:** MIT (`LICENSE` in upstream root)
- **Simulation:** 60 Hz integer fixed-point (`1/4096 px` precision) 2D platformer engine (`src/engine/`). Zero DOM, zero React, zero floating-point physics coordinates, zero wall-clock calls. Features variable-height jump with edge-latched `InputFrame` bitfields, coyote time, jump buffer, steep 1:1 slopes, ice friction, semisolid one-way platforms, spikes, warp pipes (44-frame transit), hitstop freeze frames, stompable walkers/shell walkers, stomp-chain scoring, coins, and power gems.
- **Determinism:** 100% deterministic integer simulation (`rng_calls: 0`). Verified via double-run SHA-256 (`determinism_hash` and `actions_sha256` match identically across independent runs).
- **Build:** `build_core.mjs` strips TypeScript types via Node v22's built-in `module.stripTypeScriptTypes` (`mode: "transform"`), resolves `@/` and relative imports to `.mjs`, and prunes type-only import specifiers across 21 pure core modules (zero external dependencies).
- **Levels:**
  - `builtin_greybox`: Exact upstream `src/engine/greybox.ts:buildGreyboxDoc` (120x27 tiles: steps 1–3, gaps 3/4/5, steep/gentle slopes, low-lid overhang, semisolids, spikes, ice).
  - `gauntlet_entities`: Standard `LevelDoc` (96x27 tiles: power gem, coins, stompable walkers, shell walker, spikes, gaps, semisolids).
  - `slope_ice_pipes`: Standard `LevelDoc` (96x27 tiles: steep slopes, ice stretch, spike hazards, and paired blue warp pipe shortcut).
- **Solver:** `solver.mjs` runs exact-physics beam/lookahead search (`cloneSim` snapshotting with 0-death pruning and state-bucket deduplication) plus post-search frame-deletion tightening, compared against a deterministic periodic run-right + jump baseline (`baseline_run_jump`).
- **Verification host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, zero GPU).
