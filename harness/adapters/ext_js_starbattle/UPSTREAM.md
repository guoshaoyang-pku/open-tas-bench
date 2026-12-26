# Upstream Provenance: `MelodyLucien/starbattle`

- **Repository**: https://github.com/MelodyLucien/starbattle
- **License**: MIT (`LICENSE.upstream`, `upstream/LICENSE`)
- **Commit SHA**: `a8434038d21479af7983baa23f45834d7bc22cfa`
- **Adapter ID**: `ext_js_starbattle`
- **Core file**: `upstream/solver.js` (verbatim copy, 0 DOM dependencies, 1 `Math.random` call inside `shuffle()`, `performance.now()` inside `findStarPlacements()`).
- **Exports used**: `combosK`, `findStarPlacements`, `solve`, `isConnected`, `allConnected`, `voronoi`, `refine`, `generate`, `shuffle`.
- **Determinism shim**: Loaded inside Node `vm.createContext()` with Mulberry32-seeded `Math.random` and a monotonic deterministic `performance.now` stub (`+0.01` per call).
- **Puzzle suite**: 8 connected puzzles generated deterministically by upstream `generate(N, K, false)` and frozen in `puzzles.json` (`5x5` 1-star ×2, `6x6` 1-star ×2, `8x8` 1-star ×1, `8x8` 2-star ×1, `9x9` 2-star ×1, `10x10` 2-star ×1).
- **Upstream note**: `upstream/solver.js` is kept verbatim. In `solve()`, checking `regionCounts.get(rid) >= K` before committing all `K` stars in the same row allows `regionCounts[rid]` to exceed `K` when `K>=2` stars share a region in the same row (e.g., `sb_9x9_2s_seed501` region 1 reached 3). `starbattle_env.mjs`'s `solveBaselineRowBacktrack` fixes this check via per-row pending region counts so all reported solved states pass `verifySolution()`.
