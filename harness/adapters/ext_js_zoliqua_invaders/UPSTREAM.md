# ext_js_zoliqua_invaders

- **Upstream Repository**: https://github.com/ZoliQua/Space-Invaders-Game
- **Commit SHA**: `747c27359380` (Batch 29 #3 winner)
- **License**: MIT (Copyright (c) 2026 Zoltán Dul)
- **Simulation**: 60 Hz (`TICK_MS = 1000 / 60`) pure deterministic TypeScript compiled to zero-dependency ESM in `core/` (`game.ts`, `rng.ts`, `bunkers.ts`, `formation.ts`, `sprites.ts`, `constants.ts`, `types.ts`, `autopilot.ts`).
- **Entrypoint**: `step(state, TICK_MS, input)` with discrete 3-bit digital arcade controls (`.`, `L`, `R`, `F`, `LF`, `RF`).
- **Level / Objective**: `arcade_3waves_0death_fast` — Clear 3 full waves (165 aliens) with 0 deaths in minimum ticks.
- **RNG**: Seeded Mulberry32 uint32 stored inside `GameState.rng`.
