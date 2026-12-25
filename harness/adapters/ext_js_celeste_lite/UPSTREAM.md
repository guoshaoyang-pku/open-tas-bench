# Upstream Provenance — `ext_js_celeste_lite`

- **Repository:** `https://github.com/CoolSpring8/celeste-lite`
- **Commit SHA:** `61c5c3415d5c`
- **License:** MIT (`LICENSE` in upstream root)
- **Simulation:** 60 Hz fixed-timestep (`SIMULATION_DT = Math.fround(0.0166667)`) 19-room Celeste-style precision platformer with dash/jump buffers, coyote time, hitstop freeze frames, and refill crystals.
- **Determinism:** 0 RNG / wall-clock calls in `src/entities/` or `src/player/`. `Math.random` in upstream is strictly isolated to camera shake/view effects (excluded from the headless core).
- **Build:** `build_core.mjs` strips TypeScript types via Node v22's built-in `module.stripTypeScriptTypes` (`mode: "transform"`), rewrites extensionless relative imports to `.mjs`, and prunes type-only import specifiers across 21 pure core modules (208 KB, zero external dependencies, zero Phaser).
- **Solver:** `solver.mjs` builds an obstacle-aware 2D BFS tile distance field from each room's exit (`right_edge`, `shaft_up`, or `lantern`), runs macro-beam search (`beamWidth = 240`, `maxTicks = 340`) with state-bucket deduplication, and applies frame-exact local tightening (`tightenActions`).
- **Verification host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, zero GPU).
