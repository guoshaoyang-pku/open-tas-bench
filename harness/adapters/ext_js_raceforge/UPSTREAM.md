# `ext_js_raceforge` — Upstream Provenance & Adapter Notes

- **Upstream Repository**: https://github.com/fazal305/raceforge
- **Commit SHA**: `6a8a74989115bcafb1d14ca0e8e03a27d5dc4605`
- **License**: MIT (`core/LICENSE`)
- **Genre**: Top-down arcade racing / time-trial (fixed-`dt` accumulator, `60 Hz`)
- **Pure Simulation Core (`core/src/`)**: Unmodified copies of upstream ES modules preserving exact relative paths: `data/cars.js`, `data/tracks.js`, `data/opponents.js`, `utils/math.js`, `utils/random.js`, `game/physics/physics.js`, `game/collision/collision.js`, `game/ai/opponentAI.js`, `game/engine/raceProgress.js`, `game/tracks/trackGenerator.js`.
- **RNG & Clock Isolation**: Zero `Math.random()`, `Date.now()`, or `performance.now()` calls anywhere in `core/src/`. Track generation uses seeded mulberry32 PRNG (`src/utils/random.js`). Fixed timestep `dt = 1 / 60` (`TICK_HZ = 60`) injected directly into `stepCarPhysics()`.
- **Car**: `balanced` (`Meridian GT`: accel `0.6`, topSpeed `0.6`, handling `0.6`, braking `0.6`, weight `0.5`) — identical to upstream opponent stats in `GameEngine.js`.
- **Action Encoding**:
  - TAS runs: compact discrete strings (`W`, `WL`, `WR`, `S`, `SL`, `SR`, `CL`, `CR`, `N`).
  - Baseline AI reference runs (`baseline_ai_vector`): exact `[throttle, brake, steer]` triples from upstream `opponentAI.js` (`Vector` preset: `speedFactor=0.97`, `aggressiveness=0.8`).
- **Hard Constraint**: 0 obstacle collisions (`collisions === 0`). All three TAS runs also achieved `0` off-road ticks (`off_road_ticks === 0`).
- **Double-Run Determinism**: Every baseline and TAS replay JSON is double-run verified (`stateHash` and `actionsHash` exact SHA-256 match from fresh reset).
