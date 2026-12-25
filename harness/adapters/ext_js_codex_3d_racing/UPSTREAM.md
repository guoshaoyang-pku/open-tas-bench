# Upstream: `dante01yoon/codex-3d-racing-game-new`

- **Repository**: `https://github.com/dante01yoon/codex-3d-racing-game-new`
- **Commit SHA**: `14ffe692`
- **License**: MIT
- **Language / Engine**: TypeScript (3D arcade racing prototype using Three.js; light simulation coupling)
- **Simulation Core**: `src/game/{Vehicle,Track,RaceManager,AIController,GameWorld}.ts`, `src/maps/{cityCircuit,desertSprint}.ts`
- **Fixed Timestep**: `FIXED_HZ = 60` (`dt = 1/60` s)
- **RNG / Determinism**: Seeded Mulberry32 PRNG replacing `Math.random()` / `MathUtils.randFloat*` in `AIController`; zero DOM, zero Three.js dependencies at runtime.

## Adapter Details (`ext_js_codex_3d_racing`)

- **Files**: `sim.mjs` (zero-dependency physics engine), `adapter.mjs` (CLI harness supporting `--mode baseline|tas|replay|all` and `--scenario`), `summary.json`, `UPSTREAM.md`.
- **Three.js Parity**: Pure-JS centripetal `CatmullRomCurve3` (`arcLengthDivisions = 200`, `480` spaced points, `getTangentAt` `delta = 0.0001`) verified against `three@0.161.0` with **`maxPointErr: 0`** and **`startTanErr: 0`** on both tracks:
  - `city-circuit` (`Neon City Circuit`): `1608.4636 m`, `halfWidth = 11`, `12` checkpoints, `smoothing = 0.45`.
  - `desert-sprint` (`Dune Sprint`): `1701.6144 m`, `halfWidth = 10`, `10` checkpoints, `smoothing = 0.50`.
- **Grid & Physics Fidelity**: Exact 4-car grid from `GameWorld.ts` (`player`, `ari`, `nova`, `rhett`), unmodified vehicle physics (`maxOnTrackSpeed = 58`, `acceleration = 36`, `turnRate = 1.9`, `offTrackMaxSpeed = 22`, `COLLISION_RADIUS = 2.6`). Note that `ari` (`accel = 39`, `lane = -1`), `nova` (`lane = +1`), and `rhett` (`accel = 38`, `row = 1`) crowd the launch corridor immediately after start.
- **Action Encoding**: Per-tick discrete input code in `{"N","F","FL","FR","B","BL","BR","L","R"}` mapping to `{ forward, backward, left, right }`.
- **Scenarios Verified (3 laps each, full 4-car grid)**:
  - `city_circuit_3lap_seed42`
  - `city_circuit_3lap_seed1337`
  - `desert_sprint_3lap_seed42`
  - `desert_sprint_3lap_seed1337`
- **Solvers**:
  - Baseline (`baseline_centerline_pd_v1`): centerline-following lookahead controller (`lookAhead = 22`, `speedLa = 0.08`, `deadband = 0.04`).
  - TAS (`tas_apex_coord_v1`): launch-dodge search + global curvature-biased apex sweep + 24-sector lateral coordinate descent (`4.0 -> 0.15 m` steps) + lookahead/deadband polish (`521–525` evals per scenario).
- **Double-Run Verification**: Independent replay verification passed bit-for-bit on all 8 JSON files (`determinism_hash` and `actions_sha256` match, `verified_double_run: true`).
