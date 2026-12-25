# Upstream Provenance: `ext_js_pinertia`

- **Repository**: `XIDA/pinertia`
- **Commit SHA**: `b4e85d0088d20b03c8bc45094d85d372100d4f4f` (`b4e85d00`)
- **Commit Date**: `2026-12-25 12:44:47 -0800`
- **Commit Message**: `feat(website): what has no room in the bar goes into a menu at its end`
- **Version**: `0.13.0`
- **License**: MIT (`Copyright (c) 2026 XIDA GmbH`)
- **Language / Engine**: TypeScript (3D/2D pinball physics engine, zero runtime dependencies)
- **Genre**: Deterministic 240 Hz pinball physics simulation & precision flipper timing
- **Batch Screen**: Batch 45 #2 (`PASS_CORE`, 978/979 upstream tests passed)

## Determinism & Headless Bundling

- Upstream `src/` contains **0** `Math.random()` and **0** `Date.now()` calls. The compiled single-file bundle `core/pinertia.min.js` (185,270 bytes, built on `pro5kvrdma2` with Node.js v22.24.0 via `npm run build`) also has **0** `Math.random()` / `Date.now()` hits.
- The only gameplay RNG in the upstream example table (`examples/table.html:97` and `examples/table-three.html:103`) is the plunger launch velocity `1.78 + Math.random() * 0.4`, which `adapter.mjs` replaces with a seeded Mulberry32 PRNG keyed on `rng_seed`.
- Fixed physics timestep: `240 Hz` (`STEPS_PER_SECOND = 240`).

## Scenarios & Action Encoding

- Action events: `{ "step": int, "id": "left" | "right" | "flipper", "on": bool }` applied at exact 240 Hz simulation steps via `world.power(id, on)`.
- **`tiny_table`** (verbatim geometry & scoring from `examples/table.html`): 3 bumpers (100 pts each), 3 balls, one-way lane gate, drain sensor, 6.5° slope, `MAX_STEPS = 10,800` (45s at 240 Hz). Metric: `score` (`higher_is_better: true`).
  - `tiny_table_s42`: baseline `600` (3,633 steps, 0 balls left) vs TAS `4,400` (44 bumpers, 3 balls left, 40 events, 10,800 steps).
  - `tiny_table_s99`: baseline `800` (3,516 steps, 0 balls left) vs TAS `4,900` (49 bumpers, 2 balls left, 66 events, 10,800 steps).
  - `tiny_table_s1337`: baseline `1,200` (3,570 steps, 0 balls left) vs TAS `4,600` (46 bumpers, 1 ball left, 90 events, 10,800 steps).
- **`aim_target`** (verbatim geometry from `examples/aim.mjs`): single ball rolling down lane toward `y = 640` target wall, `MAX_STEPS = 720` (3s at 240 Hz). Metric: `steps_to_target` (`higher_is_better: false`).
  - `aim_target_s42`: baseline `720` (miss) vs TAS `272` (hit at step 272 via single flip at step 221).

## Verification

- All builds, reactive policy sweeps, 240 Hz pulse-timing mutation hill-climbs, and double-run hash verifications ran on `pro5kvrdma2` (`nice -n 10`, zero GPU, Node v22.24.0 at `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node`, `/dev/shm/pinertia_work`, cleaned post-run).
- `python3 scripts/validate_submission.py` passed cleanly on Mac (`1950 replays`, `0 errors`).
