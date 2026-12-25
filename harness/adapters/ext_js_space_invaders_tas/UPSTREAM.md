# ext_js_space_invaders_tas

TAS solver wrapper reusing `harness/adapters/ext_js_space_invaders/adapter.js` read-only.

## Upstream
- Repo: https://github.com/manursutil/space-invaders
- Commit: `b9fecd6daa626a0f02c7f22ae399676d26d74daa`
- License: `MIT`
- Local checkout: `/tmp/open-tas-ext-batch17/space-invaders`
- Tick rate: `50 Hz` (`20 ms` / tick), `MAX_TICKS = 3000` (60.0s virtual time)
- Level ID: `arcade_clear_level5_15000pts_0death` (`level >= 6 && score >= 15000 && 0 deaths`)

## Solver (`tas_dp_dodge_volley`)
1. **Exact backward-safe horizon DP (`HORIZON = 120` ticks)**:
   - Models upstream `index.js` projectile update/collision ordering (including the absence of a bottom bound check on `invaderProjectiles` vs `player.y` and the 1-tick offset where `player.update()` runs after bullet collision checks).
   - Propagates safe horizontal positions backward across the discrete `X_STEP = 5` grid (matching exact `PLAYER_SPEED = 5`) from `k = 120` down to `k = 2`.
   - Maximizes safety margin among safe moves to leave maximum escape room against newly spawned bullets.
2. **Optimal column-volley targeting**:
   - Predicts invader horizontal intercept position at bullet flight time `dt = (player.y - (inv.y + inv.h)) / 10`.
   - Skips invaders already targeted by an in-flight player projectile (`radius = 4`, `vy = -10`) to maximize kill throughput per 5-tick (`100 ms`) cooldown.
   - Prioritizes lowest-Y invaders, smaller remaining columns, and safe power-up pickups (`shield` / 2x `points`).

## Verified Results (Double-Run SHA-256)
| Seed | Agent | Score | Levels Cleared | Level Reached | Deaths | End Tick | End Reason | Solved |
|---:|---|---:|---:|---:|---:|---:|---|---|
| 42 | `scripted_dodge_fire` (prior) | 2,200 | 0 | 1 | 1 | 803 | `death` | `false` |
| 42 | `tas_dp_dodge_volley` | **27,600** | **3** | **4** | **0** | 3,000 | `tick_budget_exceeded` | `false` |
| 99 | `scripted_dodge_fire` (prior) | 9,400 | 0 | 1 | 1 | 2,057 | `death` | `false` |
| 99 | `tas_dp_dodge_volley` | **31,700** | **2** | **3** | **0** | 3,000 | `tick_budget_exceeded` | `false` |

Both seeds exceed the 15,000-point threshold with 0 deaths across the full 3,000-tick budget (`seed=99` finishes with 1 invader remaining on Level 3). `solved` is honestly recorded as `false` because the strict arcade clear requires `level >= 6` within 3,000 ticks.
