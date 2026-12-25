# Upstream Provenance — `ext_js_towerclaudefence`

- **Repository:** `https://github.com/petsto/towerclaudefence`
- **Commit SHA:** `c023de1196ed0670d6b1b1b92bf42c91eb8d3848`
- **License:** MIT (`LICENSE` in upstream root)
- **Simulation:** 60 Hz deterministic fixed-timestep (`FIXED_DT = 1/60`) sci-fi RTS tower defense engine (`src/sim/` + `src/data/`). Zero DOM, zero Three.js, zero RNG/clock calls (`rng_calls: 0`). Includes 6 towers (`picket`, `thumper`, `stasis`, `longshot`, `breacher`, `arc_coil`) with 3 upgrade levels, 5 targeting modes, armor/shield/execute damage mechanics, 2 command powers (`tremor_mines`, `lance_strike`), and early wave calling with credit bonuses.
- **Determinism:** 100% deterministic simulation (`rng_calls: 0`). Verified via double-run SHA-256 (`determinism_hash` and `actions_sha256` match identically across independent runs from scratch).
- **Build:** `build_core.mjs` strips TypeScript types via Node v22 built-in `module.stripTypeScriptTypes` (`mode: "transform"`), rewrites relative imports to `.mjs`, and prunes type-only import specifiers (including recursive `export * from` resolution) across 23 pure core modules (zero external dependencies).
- **Maps / Benchmarks:**
  - `dust_ridge_outpost_brutal`: `dust-ridge-outpost` (Tier 1, 24x16, 1 path, 15 waves, `brutal` difficulty, 10 lives).
  - `cinder_forge_normal`: `cinder-forge` (Tier 2, 22x14, 2 paths, 18 waves, `normal` difficulty, 20 lives).
- **Solvers:**
  - `baseline_greedy`: Fixed-order build cycle on highest path coverage; no command powers, no early wave calls.
  - `tas_threat_earlycall`: Parameterized threat-model tower placement/upgrade/targeting/power/early-call search (32 evaluations per map: 20 coarse + 12 local refinement around best candidate).
- **Verification host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, zero GPU).
