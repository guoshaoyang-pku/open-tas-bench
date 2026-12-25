# Upstream: `gabrielecirulli/2048`

- **Repository:** https://github.com/gabrielecirulli/2048
- **Pinned Commit SHA:** `478b6ec346e3787f589e4af751378d06ded4cbbc`
- **License:** MIT License (Copyright (c) 2014 Gabriele Cirulli, verified in `LICENSE.txt`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch2/2048`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `js/tile.js`
  - `js/grid.js`
  - `js/game_manager.js`

## Determinism Contract

- All upstream game logic runs unmodified inside a fresh Node.js `vm` context per game instance.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded Mulberry32 PRNG (`seed=42` for canonical runs).
- `InputManager`, `Actuator`, and `StorageManager` are minimal headless in-memory stubs with zero DOM, `requestAnimationFrame`, or wall-clock dependencies.
- Directions follow upstream `GameManager.getVector(direction)`: `0 = "U"`, `1 = "R"`, `2 = "D"`, `3 = "L"`.
