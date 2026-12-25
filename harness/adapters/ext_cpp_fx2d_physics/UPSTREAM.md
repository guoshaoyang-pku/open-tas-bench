# Bharath2/fx2d-physics-engine Adapter (`ext_cpp_fx2d_physics`)

- **Repository**: https://github.com/Bharath2/fx2d-physics-engine
- **Commit SHA**: `5aa472d9` (Batch 37)
- **License**: BSD-3-Clause
- **Language / Build**: C++20, renderer-free 8/8 core physics translation units (`src/Entity.cpp`, `src/Profile.cpp`, `src/Scene.cpp`, `src/Collisions.cpp`, `src/ContactGraph.cpp`, `src/Constraints.cpp`, `src/Joints.cpp`, `src/Query.cpp`), compiled with `g++ -std=c++20 -O2 -Wall -Wextra` (zero warnings, no `yaml-cpp`, no `cmake`, no GPU).

## Determinism Guarantee

Upstream source under `/tmp/open-tas-ext-batch37/Bharath2__fx2d-physics-engine` is unmodified. Audit confirms 0 RNG/clock calls in `src/`. The harness runs a fixed `dt = 1/60` s timestep with deterministic SplitMix64 seeding used strictly for initial scene geometry placement (never inside the step loop). Every final run is double-run verified independently via `--actions-file` and checked for bit-identical `state_digest_u64`, `final_score`, `frames_or_moves`, `determinism_hash`, and `actions_sha256`.

## Scenarios (60 Hz)

1. **`rover_sprint`** (horizon 420, 8 substeps, 4 velocity passes): 2-wheeled motorized rover with `FxRevoluteJoint` wheels crossing 3 seeded speed bumps to `x >= 16.0`. Actions: `0=coast`, `1=drive+`, `2=brake/rev`, `3=drive+pitch_up`, `4=drive+pitch_dn`. Score: `1000 - finish_frame` if finished, else `max_x`.
2. **`pendulum_knockdown`** (horizon 300, 10 substeps, 4 velocity passes): Motorized revolute hammer launching a CCD-enabled ball (`enable_ccd = true`) up a low ramp into a seeded 5-box target pyramid on an elevated platform. Actions: `0=coast`, `1=swing_fwd`, `2=wind_back`, `3=boost_fwd`, `4=brake`. Score: `knocked_count * 100 + sum_displacement` (capped at 6.0 m/box).
3. **`ramp_jump`** (horizon 360, 8 substeps, 4 velocity passes): Wheeled rover accelerating down a flat runway off an angled launch ramp to land upright on a seeded elevated landing pad bullseye. Actions: `0=coast`, `1=accel+`, `2=brake/rev`, `3=pitch_up`, `4=pitch_dn`. Score: `100 + max(0, 100 - 30 * |x - target_x|) + (30 if |theta| < 0.45 else 0)` if on pad, else `min(max_x, target_x)`.

## Reproduction

Run on `pro5kvrdma2` (`nice -n 10`, zero GPU):

```bash
nice -n 10 g++ -std=c++20 -O2 -Wall -Wextra -I/tmp/open-tas-ext-batch37/Bharath2__fx2d-physics-engine/include \
  ext_cpp_fx2d_physics.cpp \
  /tmp/open-tas-ext-batch37/Bharath2__fx2d-physics-engine/src/{Entity,Profile,Scene,Collisions,ContactGraph,Constraints,Joints,Query}.cpp \
  -o ext_cpp_fx2d_physics
nice -n 10 python3 run_and_verify.py
```
