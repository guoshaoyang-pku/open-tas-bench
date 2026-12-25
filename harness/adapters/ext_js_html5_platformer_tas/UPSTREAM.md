# `ext_js_html5_platformer_tas` — Physics-Aware / Waypoint TAS Solver

- **Base Adapter (read-only):** `harness/adapters/ext_js_html5_platformer/adapter.js`
- **Upstream Repository:** https://github.com/ZeroDayArcade/HTML5_Platformer (`Platform Pillage`)
- **Pinned Commit SHA:** `4053301fe54fdf77f274f55140eb6ae000ab9037`
- **License:** MIT License (code only; zero upstream assets copied or redistributed)
- **Target Level:** `platform_pillage_l0_all_items_clear_fast`
  - Complete Level 0 (`demo_complete === true`, `levelX + 50 >= 3456`)
  - Collect **Wings** (`col=82, row=13`, `+800`) AND **Golden Cross** (`col=102, row=2`, `+10000`)
  - `min_score = 10800`, `0` deaths (`game_over === false`), `max_ticks = 1200` (20.0 s @ 60 Hz)

## Solver Architecture (`run_and_verify.js`)

The solver reads the level grid directly from `adapter.js` at runtime and runs in three deterministic phases with zero hardcoded action sequences:

1. **Phase 1 — Exact-Kinematics BFS to Wings (`!wings`):**
   - Mirrors `main.js` 1-tick physics (`levelX + 25` hitbox offset, `50×59` hitbox, edge-triggered jump `!jumpPressedLastFrame` with `velocityY = -10`, gravity `+0.5/tick`, `4 px/tick` horizontal speed).
   - Searches `['R', 'RJ', 'N']` with state deduplication `(x, 2*y, 2*vy, jumpPressedLastFrame, newJumpPress)` to reach the Wings tile `(col=82, row=13)` in minimal ticks.
2. **Phase 2 — Wings `hoverjump` Climb to Golden Cross (`wings && !cross`):**
   - Exploits the upstream `hoverjump` quirk where holding `W` alternates `velocityY = -4` with gravity-free holds (`avg ~2 px/tick` climb).
   - Climbs with `RJ`, switching to vertical `J` near the left edge of the `(102..103, row 3)` ledge to avoid wall-blocking, and collects the Golden Cross at `(102, row 2)`.
3. **Phase 3 — Drop & Tunnel Exit (`wings && cross`):**
   - Steps left (`L`) off the `(102..103, row 3)` ledge, free-falls (`+0.5/tick`) toward the narrow 2-tile-high exit tunnel (`cols 104..107, rows 12..13`, `y = 384..448`), hovers only as needed to stay inside `[385, 389]`, and runs right (`R`) past `levelX + 50 >= 3456`.

All planned actions are executed and double-run SHA-256 verified inside two fresh, unmodified `adapter.js` Node.js `vm` instances on `seed=42`.

## Verified Result (`seed=42`, 60 Hz, double-run SHA-256 verified)

- **Replay:** `submissions/runs/ext_js_html5_platformer_tas_physics_waypoint_tas_seed42.json`
- **Solved:** `true`
- **Final Score:** `10800` (`wings_tick=604`, `cross_tick=765`, `hoverjump_unlocked=true`)
- **Completion:** `demo_complete=true`, `final_x=3408` (`goal_x=3406`, `100%`), `final_y=386.5`, `game_over=false`, `first_death_tick=null`
- **Ticks:** `848` / `1200` (14.13 s @ 60 Hz; theoretical straight-line floor is 817 ticks)
- **Planner Time:** `48 ms` (total double-run verify `0.132 s`)
- **RNG Honesty:** Upstream `main.js` makes `0` `Math.random()` calls (`rng_calls=0`).
- **Actions SHA-256:** `sha256:b37bd6f6318b5addd03728862737a06d21881b33379065d4e270dd780a0647ae`
- **State Determinism Hash:** `sha256:0b7b9bdce0da75d6d87a360c6dce92f749084ee2ed973f9f9f182566c5553033`
