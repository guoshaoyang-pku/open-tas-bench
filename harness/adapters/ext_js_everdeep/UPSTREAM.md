# Upstream Source — `ext_js_everdeep`

- **Repository:** https://github.com/KeigoShimadaCC/generative-gaming
- **Game:** *Everdeep* (finite 12-floor seeded turn-based roguelike)
- **Commit:** `450a486aabef70c2aa4831db5f1454bd1530deef`
- **License:** MIT (copied verbatim to `LICENSE.upstream`, Copyright (c) 2026 Keigo Shimada)
- **Language / Tests:** TypeScript, 123 test files discovered in Batch 49 smoke
- **Deterministic Runtime:** `engine.bundle.mjs` (846.6 KB single-file ESM bundle built with `esbuild` from `src/engine/`, `src/config/`, `src/schemas/`, `src/harness/fallback-provider.ts`, `src/harness/content-loader.ts`, `src/harness/bots/`, plus `zod@4.4.3`; excludes `better-sqlite3`, Next.js, and PixiJS)
- **Content Pack:** `content/fallback/` (136 KB official upstream 12-floor fallback pack)
- **RNG / Clock Coupling:** Zero `Math.random`, `Date.now`, or `performance.now` calls in the bundled engine/bot core; deterministic from string seed (`everdeep-1` .. `everdeep-6`).

## Files

- `engine.bundle.mjs` — bundled headless deterministic engine + fallback provider + built-in bot policies
- `content/fallback/` — upstream 12-floor fallback JSON content pack
- `scenarios.mjs` — 6 curated diverse scenarios/seeds
- `solver.mjs` — `baseline_balanced` (upstream `balancedPolicy`) and `tas_omniscient_lookahead_v1` (two-phase balanced gear/XP prefix + omniscient BFS-guided 1-step lookahead portfolio)
- `run_and_verify.mjs` — generates 12 canonical replay JSONs with 100% double-run determinism verification
- `LICENSE.upstream` — upstream MIT license
