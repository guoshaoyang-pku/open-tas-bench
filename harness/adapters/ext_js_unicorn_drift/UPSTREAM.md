# `ext_js_unicorn_drift` — Upstream Provenance & Adapter Notes

- **Upstream Repository**: https://github.com/BenjaminWFox/unicorn-drift-js13kgames-2026
- **Commit SHA**: `c97ffe0c6cb6c5a63a540662092e2a8ff1882ffe`
- **License**: MIT (`LICENSE`)
- **Genre**: 3D Drift Racing / Arcade Time-Trial (js13kGames 2026)
- **Type Stripping**: Node.js v22 native `node:module` `stripTypeScriptTypes(..., { mode: 'strip' })` with zero npm dependencies (`build_headless.mjs`).
- **RNG & Clock Isolation**: Upstream `Math.random()` is isolated to visual particles (`src/sparks.ts`) and audio (`src/audio.ts`). Both are excluded/stubbed to pure no-ops in headless execution (`core/sparks.mjs`, `core/input.mjs`). Fixed timestep `dt = 1 / 60` (`TICK_HZ = 60`) injected directly into `updatePlayer(dt)`. Zero RNG calls, zero DOM/WebGL dependencies.
- **Course**: 2-lap rainbow oval with 2 vertical loops, bumps, S-curves, and 8 boost pads per lap (`trackLen = 1157.403`, `target_dist = 2314.806`).
- **Action Encoding**: Compact strings (`W`=gas, `S`=brake, `L`=left, `R`=right, `D`=Space/hop-drift, `N`=noop). Rising edge of `D` triggers `wasPressed('Space')` identically to browser input handling.
- **Drift Score Formula** (adapter telemetry, not upstream HUD): `round(sum(abs(slip) * max(0, speed) * dt * 10) + drift_boost_count * 100)` across ticks where `slide > 0`.
- **Hard Constraint**: 0 crashes (`crashes === 0`, i.e. zero `startFall()` / `PENALTY` events).
- **Double-Run Determinism**: Verified exact SHA-256 state hash and action-trace hash match across independent replays from fresh reset.
