# Upstream: Sunwood-ai-labs/jev-flight-combat

- **Repository**: https://github.com/Sunwood-ai-labs/jev-flight-combat
- **Commit**: `1abc9449`
- **License**: MIT
- **Core Simulation**: `src/simulation.ts` (+ types in `src/shared.ts`), bundled verbatim into `sim_bundle.mjs` via esbuild with zero physics modifications.
- **Determinism**: Fixed timestep `FIXED_DT = 1/60` (60 Hz), internal seeded `Lcg` PRNG (`state.seed`), zero `Math.random` / `Date.now` calls in `src/`.
- **Upstream Tests**: `18/18` passing (`npm test` via `tsx --test tests/*.test.ts`).
- **Action Encoding**: `[pitch, roll, yaw, throttle, fire, flare, afterburner]` (floats rounded to 4 decimals; booleans encoded as `0`/`1`).
