# Upstream: `hunghdvn/car-racing` (Velocity Rush)

- **Repository**: `https://github.com/hunghdvn/car-racing`
- **Commit SHA**: `d6aea3098be3`
- **License**: MIT
- **Language / Engine**: TypeScript (ES modules; pure math/physics simulation core; Three.js only for vector/spline math in Node bundle, zero WebGL/DOM)
- **Simulation Core**: `src/{config.ts,util.ts,game/RaceDirector.ts,vehicles/{PlayerVehicle,VehiclePhysics,TrackProbe,CarSpecs,CarTuning}.ts,world/{TrackSpline,Terrain,RoadBuilder,SpurKit}.ts}`
- **Fixed Timestep**: `SIM_HZ = 1 / 120` s (`120 Hz`, verified in `src/game/Game.ts:40` and `tests/rig.ts:13`)
- **RNG / Determinism**: `PHYS_SEED = 20260917`, 0 `Math.random()` calls in `src/{core,game,vehicles}/`
- **Upstream Tests**: `206 passed, 26 failed` on Node v22.24.0 (`npm test`)

## Adapter Details (`ext_js_velocity_rush`)

- **Driver**: `harness/adapters/ext_js_velocity_rush/adapter.ts` bundled via `build.mjs` (`esbuild`, `define: { __VR_HARNESS__: 'false' }`, Node v22 ESM CLI)
- **Physics Fidelity**: Imports upstream `src/` modules verbatim; zero physics or rule modifications.
- **Circuit**: 3,127.12 m closed circuit with 24 ordered checkpoints (`CP_LAT_LIMIT = 5.4 + 3 = 8.4 m`), big-jump kicker ramp (`sStart = 213`, `sLip = 224.6`), and `gridSlot(0, L)` starting pose (`s = 3113.12`, `lat = -1.55`).
- **Upstream Shortcut Finding**: The infield shortcut spur (`spurTotal = 263.78 m`, `mainS: 2646.4 -> 2985.02`, ~74.85 m shorter + `+26` nitro bonus) places checkpoints CP 20 (`12.08 m`), CP 21 (`65.69 m`), and CP 22 (`23.22 m`) outside `CP_LAT_LIMIT = 8.4 m`. Under unmodified `RaceDirector` checkpoint validation, taking the spur invalidates lap completion; therefore all verified runs stay on the legal main circuit.
- **Scenarios Verified**:
  - `circuit_1lap_r34` — Velocity GT (`r34`, default tuning), 1 lap (24 checkpoints)
  - `circuit_2lap_r34` — Velocity GT (`r34`, default tuning), 2 laps (48 checkpoints)
  - `circuit_1lap_terzo` — Vector Zero (`terzo`, `resolveTuning(getSpec('terzo').stat)`), 1 lap (24 checkpoints)
- **Action Format**: Per-tick 5-element quantized tuple `[steer, throttle, brake, handbrake, nitro]` (`steer` in `[-1, 1]`, `throttle`/`brake` in `[0, 1]` rounded to 3 decimals, `handbrake`/`nitro` in `{0, 1}`).
- **Solvers**:
  - Baseline (`baseline_lane_pilot_v1`): centerline-following PD controller (`gripFrac = 0.78`, no nitro, no apex cutting).
  - TAS (`tas_apex_coord_v1`): global grid over grip/lookahead/apex-bias/gains/nitro/drift-charge (175 evals) followed by 3 passes of 24-sector coordinate descent over lateral offset, sector grip multiplier, and nitro gate (775 total evals/scenario), strictly enforcing 0 impacts and 0 respawns.
- **Verification**: Independent double-run SHA-256 replay check (`--mode replay`) executed on all 6 exported JSON files; all 6 match `determinism_hash` and `actions_sha256` bit-for-bit (`verified_double_run: true`).
