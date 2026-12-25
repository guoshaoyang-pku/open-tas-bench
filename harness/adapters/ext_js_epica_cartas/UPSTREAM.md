# Upstream: AruberutoKun/EPICA-CARTAS-ENGINE

- **Repository**: `github:AruberutoKun/EPICA-CARTAS-ENGINE`
- **License**: MIT (`Copyright (c) 2026 AruberutoKun`)
- **Commit SHA**: `815b42881130489ed930b8028f3cdf56f5f87fd2`
- **Language / Runtime**: TypeScript (zero runtime dependencies, compiled to pure ES modules under `engine/*.js` for Node.js >= 22.12.0)
- **Batch 46 Smoke Status**: `PASS_CORE` (0 `Math.random` / 0 `Date.now`, 4 test files / 37 tests passed)
- **Adapter ID**: `ext_js_epica_cartas`

## Bundled Files

- `engine/azar.js`, `engine/combate.js`, `engine/eventos.js`, `engine/ia.js`, `engine/mesa.js`, `engine/resolucion.js` — MIT-licensed compiled ES modules emitted by `npm run build` (`tsc -p tsconfig.build.json`) from commit `815b428811`.
- `scenarios.mjs` — 6 curated deterministic duel/deck scenarios (`mirror_tempo`, `aggro_vs_wall`, `shadow_ambush`, `boss_phased`, `relic_control`, `siege_comeback`).
- `adapter.mjs` — Benchmark harness comparing `upstream_ia_baseline` (`pasoIA`) against `tas_beam_lookahead_v1` (turn-level beam search with symmetric placement deduplication, fastest-lethal selection, and exact 2-half-turn `pasoIA` rollout evaluation).
- `summary.json` — Verified benchmark metrics and SHA-256 hashes from `pro5kvrdma2`.

## Verification

All 12 runs (6 scenarios x 2 policies) were executed on `pro5kvrdma2` (`nice -n 10`, Node.js `v22.24.0`, zero GPU) with:
- Full double-run verification (`determinism_hash`, `actions_sha256`, `state_sha256` identical across two fresh runs).
- Full action-by-action replay verification via `ejecutar(board, entry.action)` against a fresh `crearCombate` instance matching `state_sha256`.
