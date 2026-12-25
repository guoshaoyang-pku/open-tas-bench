# `ext_js_gravity_switch`

Headless 120 Hz fixed-timestep adapter for [`ayushchauhan925/GravitySwitch`](https://github.com/ayushchauhan925/GravitySwitch) (MIT, commit `c8f3915dac4bfad19889917d20dbb01ea2ec4670`).

## Upstream Core (`core/`)
- Vendored pure TypeScript physics/level core (9 files, `@/` path aliases rewritten to relative `.ts` imports; 0 `Math.random`, 0 `Date.now`, 0 `performance.now`).
- Runs directly on Node v22.24.0 with `--experimental-strip-types` (zero `npm install`).

## Curated Levels (8 levels, difficulties 0–5)
- `level_03_turn_the_corner` (d=0, par=2)
- `level_05_two_steps` (d=1, par=4)
- `level_08_over_the_pillar` (d=1, par=4)
- `level_14_spike_row` (d=2, par=2)
- `level_15_moving_guard` (d=2, par=2)
- `level_20_the_switch` (d=3, par=3)
- `level_27_false_light` (d=4, par=2)
- `level_29_gauntlet` (d=5, par=3)

## Agents & Objective
- Objective: minimize `total_sim_ms` at 120 Hz fixed timestep (`move_count` par tiebreak); `higher_is_better: false`.
- `baseline_authored_solution`: replays upstream `level.solution` schedule.
- `tas_timing_search`: multi-stage coordinate descent, pairwise shifts, redundant-flip pruning, extra redirect-flip insertion, seeded `mulberry32` stochastic jitter, and 1-tick polish.

## Reproduce
```bash
node --experimental-strip-types run_bench.mjs ../../submissions/runs
```
