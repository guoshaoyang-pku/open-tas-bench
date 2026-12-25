# Upstream: `jeiel85/drift-duel`

- **Repository**: `https://github.com/jeiel85/drift-duel`
- **Commit SHA**: `d2e3fc1e606d55b5f55d0ab87644e0983345d2a6`
- **License**: MIT
- **Language / Engine**: JavaScript (ES modules, zero runtime deps in sim core; Three.js only in browser renderer)
- **Simulation Core**: `src/game/{cars,tracks,track,physics,race,ai,math}.js`
- **Fixed Timestep**: `FIXED_DT = 1 / 120` s (`120 Hz`, verified in `src/play.js:23` and `test/*.test.js`)
- **Upstream Tests**: 10/10 files, 117/117 tests passing
- **RNG / Clock Audit**: Zero `Math.random()`, `Date.now()`, or `performance.now()` calls in core sim modules.

## Adapter Details (`ext_js_drift_duel`)

- **Driver**: `harness/adapters/ext_js_drift_duel/adapter.js` (Node v22 ESM CLI)
- **Physics Fidelity**: Imports upstream `src/game/` modules verbatim; zero physics modifications.
- **Race Setup**: Headless 1:1 duel starting at `t = 0` (`GO`, no countdown boost) with `assist: false`.
  - Player car: `vela` (Vela GT)
  - Rival car: `bruiser` (Bruiser V8), driven by upstream `botInput(..., SKILLS.hard)`
  - Dual seeds: `seed42` (player left grid slot 0, rival slot 1) and `seed99` (player right grid slot 1, rival slot 0)
- **Tracks Verified**:
  - `harbor` — Sunset Harbor (Easy, 20m width, 3 laps, 1 dash pad at 900m, gripMul 1.0)
  - `canyon` — Red Canyon (Medium, 18m width, 2 laps, 2 dash pads at 20m & 744m, gripMul 1.0)
  - `neon` — Neon Rain (Hard, 16m width, 2 laps, 1 dash pad at 740m, gripMul 0.9 wet)
- **Action Format**: Per-tick 4-element numeric tuple `[steer, throttle, brake, nitro]` quantized cleanly (`steer` in `[-1, 1]` rounded to 3 decimals, `throttle`/`brake` in `[0, 1]` rounded to 3 decimals, `nitro` `0|1`).
- **Solvers**:
  - Baseline (`bot_hard_centerline`): upstream `SKILLS.hard` centerline driver.
  - Stage 1 (`tas_racing_line_cd`): apex-cutting racing-line + dash-pad magnet + corner-speed + nitro + mini-kick coordinate-descent optimizer.
  - Stage 2 (`tas_racing_line_rh_h108_p6`): monotonic receding-horizon exact-physics lookahead (`H=108` ticks = 0.9s, `P=6` ticks) seeded from Stage 1; kept when strictly faster.
- **Verification**: Double-run SHA-256 verification replays JSON round-tripped `actions` from scratch in a second independent simulation and asserts exact equality of `determinism_hash`, `actions_sha256`, `finish_ticks`, `win`, `crashes`, and `drift_score`.
