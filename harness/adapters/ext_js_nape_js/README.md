# ext_js_nape_js

Deterministic 2D rigid-body physics adapter for **`NewKrok/nape-js`** (MIT, v3.43.5, commit `b6b0e867a670`), staged under `/tmp/open-tas-ext-batch36/nape-js`.

## Determinism Guarantees
- Every `Space` sets `space.deterministic = true` before any body is added.
- Fixed timestep `DT = 1/60` (`60 Hz`), `velocityIterations = 8`, `positionIterations = 3`.
- Pure deterministic `mulberry32(seed)` PRNG for per-seed geometry/timing perturbation.
- Every run is validated via:
  1. `validateDeterministicConfig(space).ok === true` from `@newkrok/nape-js/replay`
  2. `Recorder` -> `encodeReplay` -> `decodeReplay` binary replay round-trip
  3. Independent double-run SHA-256 verification of both full trajectory (`determinism_hash`) and action sequence (`actions_sha256`), setting `verified_double_run: true`.

## Scenarios
1. **`hill_climb_sprint`** — 2-wheel suspended rover (`LineJoint`, `DistanceJoint`, `MotorJoint`) climbing a seed-perturbed multi-crest terrain to `x >= 2500` without flipping. Actions: `IDLE`, `D`, `A`, `E`, `Q`, `D+E`, `D+Q`, `A+E`, `A+Q`.
2. **`catapult_target_course`** — Articulated catapult (`PivotJoint`, `MotorJoint`, `AngleJoint`, `WeldJoint`) launching a cannonball past a deterministic oscillating pendulum barrier into a 6-block dynamic tower with a golden core orb. Actions: `IDLE`, `WIND`, `FIRE`, `RELEASE`.
3. **`rube_goldberg_relay`** — 3-flipper rigid-body relay course (`PivotJoint`, `MotorJoint`, `AngleJoint`) guiding a marble through 2 checkpoints into a goal cup. Actions: `IDLE`, `F1`, `F2`, `F3`, `F1+F2`, `F2+F3`, `F1+F3`, `ALL`.

## Usage (on `pro5kvrdma2`)
```bash
export PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH"
nice -n 10 node run_adapter.mjs --scenario all --seeds 42,99 --solver both --out-dir ../runs_nape_js
```
