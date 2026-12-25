# ext_js_apex_ascent

Headless deterministic pure TRUE-TAS adapter for `zynthlabsio/apex-ascent` (commit `01b2662f0dc8c484d994e174fb2824b80169e01b`, MIT license).

- Executes upstream `physics.js` + `levels.js` directly at the game's fixed timestep (`STEP = 1/120` s, 120 Hz).
- Zero RNG calls, zero wall-clock calls.
- Action encoding: 4-bit integer bitmask per tick (`1=left`, `2=right`, `4=jumpHeld`, `8=jumpPressed`).
- Score metric: `100000 * stages_cleared - 5000 * total_deaths - total_ticks` (higher is better).

## Results (all 12 stages, 120 Hz)
- **Baseline** (`baseline_hold_right_periodic_jump`): 1/12 cleared, 13,583 ticks (113.19s), 90 deaths.
- **TAS** (`tas_beam_bfs_speedrun_120hz`): 12/12 cleared, 4,855 ticks (40.46s vs 227s par), 0 deaths.

## Verify
```bash
APEX_ASCENT_SRC=/path/to/apex-ascent node harness/adapters/ext_js_apex_ascent/adapter.js --verify submissions/runs/ext_js_apex_ascent_tas_all12.json
```
