# Upstream Provenance: `ext_js_star_defender`

- **Repository**: `https://github.com/Mansour-ElCheikh/StarDefender-Alpha`
- **Commit**: `c4745992c071`
- **License**: MIT
- **Upstream Tests**: `tests/collision.test.ts` (3/3 passed via `vitest run`)
- **Build**: Unmodified `engine/*.ts`, `src/config.ts`, `src/engine/Quadtree.ts`, and `src/engine/objectPool.ts` bundled cleanly with upstream `esbuild` into `dist/engine_bundle.mjs` (75.5 KB). Zero modifications to game physics.
- **Determinism**: Headless Node CLI seeds `Math.random` with `mulberry32(seed)` and locks `Date.now()` / `performance.now()` to the fixed 60 Hz tick counter (`1000/60` ms). Upstream demo AI uses its own isolated PRNG stream so action replay verification is bit-for-bit deterministic.
- **Config**: `config/gameConfig.json` and `config/levels.json` copied verbatim from upstream `public/`.
- **Level / Objective**: `medium_3waves_0death_fast` (`difficulty = "medium"`, target 3 waves cleared, 0 deaths, 18,000-tick safety cap).
