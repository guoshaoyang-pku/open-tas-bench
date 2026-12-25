# Upstream: `jakesgordon/javascript-tiny-platformer`

- **Repository:** https://github.com/jakesgordon/javascript-tiny-platformer
- **Title:** JavaScript Tiny Platformer
- **Pinned Commit SHA:** `50cbd06c410efe768b7c76f4458387a194130339` (short: `50cbd06c41`)
- **License:** MIT License (verified in `upstream/LICENSE`)
- **Local Clone:** `harness/adapters/ext_js_tiny_platformer/upstream/`
- **Pure Simulation JS Loaded in Node `vm`:**
  - `platformer.js` (unmodified on disk; read-only inspection hooks and `killPlayer` death counter injected in memory only)
  - `level.json` (`64 × 48` tiles, `32 × 32` px -> `2048 × 1536` px world)

## Determinism Contract

- Unmodified upstream `platformer.js` executes inside a fresh Node.js `vm` context per run at fixed timestep `dt = 1 / 60` s (`60 Hz`).
- `Math.random()` inside the VM context is replaced with a deterministic seeded 32-bit LCG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0`) with call counting.
- `Date.now()` and `performance.now()` are virtualized from a fixed epoch (`1700000000000`), advancing strictly by `1000 / 60` ms per tick.
- `document`, `window`, `canvas`, 2D context, `XMLHttpRequest`, and `FPSMeter` are minimal in-memory stubs.
- **RNG Honesty Note:** Unmodified upstream `platformer.js` makes **0 `Math.random()` calls** during gameplay (`upstream_uses_math_random: false`). Consequently, `seed=42` and `seed=99` produce identical simulation digests (`seed99_diverged: false`); no synthetic RNG divergence was injected.
- Action tokens per 60 Hz tick: `N`, `L`, `R`, `J`, `LJ`, `RJ`.
- `killPlayer` resets the player to start `(96, 480)` with zero velocity in upstream without maintaining a death counter; the adapter wraps `killPlayer` strictly in memory to record exact `deaths` and `first_death_tick` without altering physics.

## Strict Hard Clear Target (`tiny_platformer_all_treasure_0death_fast`)

- Collect all **8/8 treasures** (`collected === 8`)
- **0 deaths** (`deaths === 0`, `first_death_tick === null`)
- Tight tick cap: `max_ticks = 3600` (60.0 s @ 60 Hz)
- Scoring metric (`higher_is_better: true`): `10000 * collected + 500 * killed - 50000 * deaths - ticks`

## Verified Replays (60 Hz, double-run SHA-256 verified)

- `submissions/runs/ext_js_tiny_platformer_baseline_noop_seed42.json`: `solved=false`, `score=-600`, `collected=0/8`, `killed=0/8`, `deaths=0`, `ticks=600`, `rng_calls=0`, `sha256:d0efa000536a77c357290ea297cac80619f64557038e9afadddd9ee994781956`
- `submissions/runs/ext_js_tiny_platformer_scripted_run_jump_seed42.json`: `solved=false`, `score=9900`, `collected=1/8`, `killed=1/8`, `deaths=0`, `ticks=600`, `rng_calls=0`, `sha256:ce899d730d00ff1415def6f41cf59b24c7cd52dbcd849d3788253a00fdb5f5bd`
- `submissions/runs/ext_js_tiny_platformer_scripted_run_jump_seed99.json`: `solved=false`, `score=9900`, `collected=1/8`, `killed=1/8`, `deaths=0`, `ticks=600`, `rng_calls=0`, `sha256:ce899d730d00ff1415def6f41cf59b24c7cd52dbcd849d3788253a00fdb5f5bd` (`seed99_diverged=false`)
- `submissions/runs/ext_js_tiny_platformer_tas_beam_all_treasure_seed42.json`: `solved=true`, `score=79874`, `collected=8/8`, `killed=3/8`, `deaths=0`, `ticks=1626` (27.10 s), `rng_calls=0`, `sha256:29c6dece5ab90201734d512b4e841a44046b595c5981cc46d6b833e6ab2b3e81`
