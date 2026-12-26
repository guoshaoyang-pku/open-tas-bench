# ext_ts_zoliqua_invaders

- **Upstream Repository**: https://github.com/ZoliQua/Space-Invaders-Game
- **Commit SHA**: `747c273593801ff0393aa41c9cf1af5a383500ab` (Batch 62 `PASS_WITH_SHIM` candidate)
- **License**: MIT (Copyright (c) 2026 Zoltán Dul) — copied verbatim to `UPSTREAM_LICENSE`
- **Core Modules**: Zero-DOM TypeScript source under `upstream/src/logic/{autopilot,bunkers,constants,formation,game,rng,sprites,types}.ts` loaded directly via `ts_shim.mjs` on Node.js v22 (`--experimental-strip-types`).
- **Shim**: Lightweight `node:module` `register()` resolve hook adding `.ts` extension resolution for bare relative imports inside `upstream/src/logic/` (skips `vitest` and all test files).
- **Simulation**: Fixed 60 Hz deterministic tick (`tick(state, input)` from `src/logic/game.ts`), seeded Mulberry32 uint32 RNG stored in `GameState.rng`, discrete arcade inputs (`.`, `L`, `R`, `F`, `LF`, `RF`).
- **Scenarios**: 8 diverse deterministic Space Invaders wave scenarios (`w1_classic_open` through `w8_deep_invasion_rush`), evaluated across 2 policies (`baseline_sweep_fire_v1` vs `tas_autopilot_dodge_v1`) = 16 double-run verified replays.
