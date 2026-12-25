# `ext_js_racer_hard` — Strict Full-Track Speedrun / Zero-Crash Time-Trial Benchmark

- **Upstream repo**: https://github.com/jakesgordon/javascript-racer
- **License**: MIT (`LICENSE`)
- **Pinned commit**: `3e8a060b5900755db27f899612a74a77427c853e`
- **Default clone path**: `/tmp/open-tas-ext-batch3/javascript-racer`
- **Reused adapter (read-only)**: `harness/adapters/ext_racer/adapter.js`
- **Variant**: `v4.final.html` (full curves, hills, bumps, sprites, 200 traffic cars)
- **Simulation step**: fixed `dt = 1/60s` (`tick_rate_hz = 60`), deterministic Mulberry32 PRNG (`rng_seed = 42`)

## Hard Clear Target (`v4_final_lap1_flawless_116s`)

Track length is `1,341,000` units (`6,705` segments) at `maxSpeed = 12,000` units/s, giving a theoretical instant-max-speed floor of `111.75s` (`6,705` ticks).

A run is recorded as `solved: true` **only** if ALL of the following hold within the `9,000`-tick (`150.0s`) budget:

1. **Full lap completed**: `lastLapTime !== null` (`cumulative_distance >= track_length`)
2. **Tight time-trial threshold**: `lap_time_s <= 116.0` (within ~3.8% of theoretical floor)
3. **High average speed**: `avg_speed >= 11500` units/s
4. **Zero off-road**: `off_road_frames === 0` (`|playerX| <= 1.0` for every frame)
5. **Zero collisions**: `car_collision_frames === 0` and `sprite_collision_frames === 0`

Runs missing any criterion honestly record `solved: false` along with `failed_criteria[]`, distance, time, average speed, off-road frames, and collision counts.

## Agents

- `baseline_noop` — Throttle only (`'U'`), no steering.
- `scripted_lookahead_driver` — Lightweight scripted steering/lookahead driver with centrifugal drift compensation, curve-apex bias, and traffic-car avoidance within safe road bounds `[-0.85, 0.85]`.

## Reproduce

```bash
node harness/adapters/ext_js_racer_hard/run_and_verify.js
python3 scripts/validate_submission.py
```
