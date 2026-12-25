# ext_py_ghostline_racer

Deterministic Python 3.10 harness and TAS solver suite for [`mreinhofferxd-pixel/Ghostline2DRacerRL`](https://github.com/mreinhofferxd-pixel/Ghostline2DRacerRL) (Batch 39 #4, MIT license, commit `bb3d1c53`).

## Game Rules & Determinism
- Fixed-timestep 2D top-down time-trial racing sim in `momentum_lab/core/` (`CONTROL_HZ = 60`, `PHYSICS_HZ = 120`, 2 substeps per control tick, zero rendering/wall-clock/RNG).
- Track: `track_01_easy_loop` (72 wall segments, 4 ordered checkpoints, 1 finish gate, 2 boost pads, 18 authored racing-line waypoints).
- Action space: `[throttle, brake, steer, drift]` with `throttle, brake in [0, 1]`, `steer in [-1, 1]`, `drift in {false, true}` rounded to 4 decimal places on serialization.
- `lap_time_s` uses upstream sub-tick crossing interpolation: `(lap_ticks - (1 - finish_fraction)) / 60`.
- `determinism_hash` is the SHA-256 of the canonical JSON per-tick state trace (`tick, px, py, vx, vy, heading, boost_time, boosts_used, wall_hits, wall_scrape_time, next_cp, finished, valid, lap_ticks, finish_fraction`).
- `actions_sha256` is the SHA-256 of the canonical JSON `actions` array.
- Every generated replay is double-run verified (`verified_double_run: true`). No upstream physics or track files are altered.

## Solvers
- `baseline_pure_pursuit`: Upstream pure-pursuit autopilot (`momentum_lab.eval.harness._pursue`, `kp=2.5, cruise=320.0, switch_dist=90.0`).
- `tas_mpc_racing_line`: Multi-stage deterministic TAS optimizer enforcing zero wall hits and zero wall scrapes:
  1. Grid sweep of pure-pursuit + drift-catch warm starts.
  2. Receding-horizon beam/MPC controller over exact `Simulation.snapshot()` / `restore()`.
  3. Seeded coordinate/segment-mutation hill-climbing directly on the action stream (steering nudges, full-throttle pushes, drift-catch toggles, brake/coast ramps, and tick deletions) using `snapshot()` / `restore()`.

## Usage (on `pro5kvrdma2`)
```bash
nice -n 10 python3 cli.py --mode all --seeds 42 99 --out-dir /tmp/open-tas-ext-batch39/runs_ghostline
nice -n 10 python3 cli.py --mode verify --verify-files /tmp/open-tas-ext-batch39/runs_ghostline/ext_py_ghostline_racer_*.json
```
