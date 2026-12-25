# sbiermanlytle/iioengine Adapter (`ext_js_iioengine`)

- **Upstream Repo**: `https://github.com/sbiermanlytle/iioengine`
- **Commit**: `f63fac4d64641961207bfde17f6c93c9a3755c8c` (`f63fac4d`)
- **License**: MIT
- **Engine Bundle**: `core/iio.js` copied verbatim from upstream `dist/iio.js` (57 KB, ESM, zero browser dependencies when driven via `iio.Scene`).
- **Included Games (3 decoupled non-Snake pure-logic engines)**:
  - `platformer` (`demos/platformer/demo.ts`): 60 Hz fixed-step side-scroller using upstream `iio.Scene`, `iio.sideScroller`, `iio.tilemap`, `iio.platformer`, and `collide(player, solid, ..., { response: block, ground: { up: [0, 1] } })`. Upstream has no gameplay RNG (`rng_used: false`). Target: reach flag `F` collecting coins with minimal ticks.
  - `racer` (`demos/racer/demo.ts`): 60 Hz fixed-step pseudo-3D track racer (3 laps, 2200 units/lap, 6 traffic cars) using upstream `iio.Scene`, `iio.road`, `iio.carHandling`, `iio.velocity`, and `collide(player, traffic, ..., { response: block })`. Upstream uses a fixed roadside-tree LCG only (`rng_used: false`). Target: finish 3 laps in minimal time.
  - `scrollshooter` (`demos/scrollshooter/demo.ts`): 60 Hz fixed-step space shooter (1280×720 viewport, 60 s = 3,600 ticks) using upstream `iio.Scene`, `iio.velocity`, `iio.bounds`, and circle/box colliders with exact sprite dimensions from `archived-v1/demos/scrollshooter/assets/images/`. Injects deterministic `mulberry32(seed)` for `random(min, max)` (`rng_used: true`). Decorative-only stars/flashes/audio are omitted in headless mode with zero effect on gameplay state.
- **Strictly Excluded**:
  - `demos/snake` (explicitly excluded per task curation policy).
- **Rule Integrity**: Zero modifications to `iioengine` engine code or gameplay rules.
