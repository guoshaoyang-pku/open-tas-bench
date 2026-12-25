# ext_js_space_invaders_tas_v2

- Upstream game ID: `ext_js_space_invaders` (reused read-only via `../ext_js_space_invaders/adapter.js`)
- Upstream repository: `https://github.com/manursutil/space-invaders`
- Commit SHA: `b9fecd6daa626a0f02c7f22ae399676d26d74daa`
- License: MIT
- Level ID: `arcade_clear_level5_15000pts_0death`
- Win condition: Strict arcade clear — complete Levels 1–5 (`level >= 6`) AND `score >= 15000` with 0 deaths within 3,000 ticks (60.0s @ 50 Hz).

## Solver Architecture (`tas_v2_exact_dp`)

1. **Exact-physics forward simulation**: Reconstructs active `Grid` bounds (`posX`, `width`, `vx`, `vy`) from flat `state.invaders` with cross-tick tracking and simulates forward (including exact bounce-tick `vx` reversal + `dy = +30`, `firstInvader`/`lastInvader` width shrinking on kills, and player projectile culling).
2. **Doomed-target skipping**: Identifies every invader that will be destroyed by an already in-flight player projectile (`doomedMap`) and excludes doomed invaders from target evaluation and fire gating.
3. **Cull-frame collision fix**: Models upstream `invaderProjectiles` cull-frame behavior where a bullet with `y + h >= 576` stays stationary on that tick, remains lethal during the hit check, and is spliced via `setTimeout(..., 0)` afterward.
4. **Backward-safe DP + shield-expiry tracking**: Computes exact survival corridors over a 120-tick horizon aligned to `PLAYER_SPEED = 5`, relaxing collision padding only when an active shield has >25 ticks remaining.
5. **Value-DP volley scheduling with chase-intercept terminal attraction**: Aligns shots to the exact 6-tick cooldown (`100ms = 5t` timer reset, firing every 6 ticks), fires only when `evalShot` confirms an undoomed hit, and backpropagates volley rewards over the reachable safe DP graph with strong chase-intercept pull and shield power-up capture.
