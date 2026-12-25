# OMerkel/pebble_blaster Adapter (`ext_cpp_pebble_blaster`)

- **Repository**: https://github.com/OMerkel/pebble_blaster
- **Commit SHA**: `647df998`
- **License**: MIT (`LICENSE`, Copyright (c) 2026 Oliver Merkel)
- **Language / Build**: C++20, headless `src/core.cpp` + `include/pebble_blaster/core.hpp`, compiled with `g++ -std=c++20 -O2 -Wall -Wextra`

## Determinism & Rule Preservation

- Upstream source in `/tmp/open-tas-ext-batch37/OMerkel__pebble_blaster/` is compiled **unmodified** (zero rule changes, zero patches).
- `core.hpp` / `core.cpp` contain **0** RNG/clock hits outside the caller-seeded `std::mt19937` passed to `Game(seed)`.
- Drives `Game::update(1.0F / 120.0F, input)` at the exact upstream fixed timestep (`120 Hz` from `src/application.cpp:49`).
- Action encoding: per-tick discrete button string (subset of `L` left, `R` right, `T` thrust, `F` fire; `N` for none).

## Solvers

- `baseline_greedy_aim`: aims directly at the nearest rock center without velocity lead, saucer targeting, overkill suppression, or evasion.
- `tas_predictive_aim_evade_v1`:
  - Exact 9-copy toroidal wrap-aware intercept solver accounting for ship velocity, bullet speed (`600`), spawn offset (`19`), and lifetime (`1.1s`).
  - Overkill suppression (skips rocks already doomed by an in-flight friendly bullet).
  - Real-physics rollout safety lookahead (`Game(world, seed)` copy over 60 ticks) checking all 6 steering/thrust combinations to guarantee 0 deaths.
  - Between-wave repositioning toward playfield center `(600, 400)`.
  - Tuned weights: `--w-angle 5.0 --w-time 0.8 --fire-tol 0.065 --w-large -0.35 --w-medium -0.1575`.

## Reproduction

Run on `pro5kvrdma2` (`nice -n 10`, zero GPU):

```bash
nice -n 10 python3 /tmp/open-tas-build-pebble-blaster/run_and_verify.py
```

Both double-run SHA-256 determinism (`verified_double_run: true`) and independent `--replay` action execution (`replay_verified: true`) are verified across seeds `42` and `99` (7,200 frames = 60.0s at 120 Hz).
