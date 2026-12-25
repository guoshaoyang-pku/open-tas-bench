# ext_js_prism

Headless deterministic pure TRUE-TAS adapter for `js13kGames/prism` (commit `7285c3961c6ebd11781c47b0a921641e5edc870e`, MIT license).

- Executes upstream `src/sim.js` + `src/levels.js` directly at the game's fixed timestep (`DT = 1/60` s, 60 Hz).
- Zero `Math.random`, zero wall-clock calls, zero DOM/canvas dependencies.
- Enforces exact upstream ink budgets (`L._ink[0..6]`), world bounds `[0, 32] x [0, 18]`, and solid-geometry legality (`drawable` / `inSolid` for all non-indigo strokes).
- Action encoding: per-level array of painted strokes `[colorIndex, [x0, y0, x1, y1, ...]]` (colors: `0=red`, `1=orange`, `2=yellow`, `3=green`, `4=blue`, `5=indigo`, `6=violet`).
- Score metric: `100000 * levels_cleared - 5000 * total_deaths - total_ticks` (higher is better).

## Results (all 40 levels, 60 Hz)
- **Empty paint check**: 0/40 cleared, 15,682 ticks (261.37s), 40 deaths.
- **Baseline** (`upstream_reference_solutions`, `test/solutions.js`): 40/40 cleared, 14,262 ticks (237.70s), 0 deaths, 28 stars, score `3,985,738`.
  - SHA-256: `sha256:031f7f54033c41ffc09232cb4ff9c5110e324427af4d55ae101f57ef5c55da68`
- **TAS** (`physics_stroke_speedrun_tas_60hz`): **40/40 cleared**, **9,797 ticks (163.28s)**, **0 deaths**, **40/40 levels faster** (`-4,465 ticks`, **-31.3%**), 6 stars, score `3,990,203`.
  - SHA-256: `sha256:2fb249b9a10b5ec9590d96b27d5441b165b6501a68cc828b840710d24025516e`

## Verify
```bash
PRISM_SRC=/path/to/js13kGames__prism node harness/adapters/ext_js_prism/adapter.mjs --verify submissions/runs/ext_js_prism_tas_speedrun_all40.json
```
