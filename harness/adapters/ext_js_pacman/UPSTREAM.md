# Upstream: `chatton/Pacman`

- **Repository:** https://github.com/chatton/Pacman
- **Pinned Commit SHA:** `127d13545f0b171d74d15f0f39e48b6c3e62ba8a` (`127d13545f0b`)
- **License:** MIT License (Copyright (c) 2017 CHatton, verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch17/Pacman`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `js/script.js`
  - `res/levels/level3.txt` (14x14 maze: 69 dots, 6 BFS ghosts, 3 power pellets, 2 path pellets)

## Determinism Contract

- All upstream game logic runs unmodified inside a fresh Node.js `vm` context per episode.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded LCG PRNG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296;`; `seed=42` canonical, `seed=99` divergence check).
- `setTimeout`/`clearTimeout` are replaced by an in-memory deterministic virtual-clock scheduler tied to `virtualTime` (`STEP_MS = 20 ms`, `50 Hz`). This deterministically drives upstream timers:
  - Ghost respawn after `5000 ms` (`250` ticks) in `Ghost.die()`
  - Power-pellet scared duration `10000 ms` (`500` ticks) in `PowerPellet.onCollected()`
  - Path-pellet highlight duration `15000 ms` (`750` ticks) in `PathPellet.onCollected()`
- `window`, `document`, `canvas` (`650x650`), 2D rendering context, `requestAnimationFrame`, `Audio`, `Image`, and synchronous `FileReader` are minimal headless stubs.
- Level loading uses the unmodified upstream `fileinput` `change` listener with the raw contents of `res/levels/level3.txt`.
- Actions per tick are discrete direction strings (`NONE`, `LEFT`, `UP`, `RIGHT`, `DOWN`), dispatched directly through the unmodified upstream `document` `keydown` listener (`keyCode` `37`..`40`).

## Benchmark Rules (Outer Harness Layer)

- **Strict Hard Arcade Target (`level3_6ghosts_full_clear_0death`):**
  - Clear all `69` dots on `res/levels/level3.txt` (`dots.length === 0` and `playerScore >= 6900`) with **0 deaths** within `max_ticks = 1400` (`28.0s` @ `50 Hz`).
  - Upstream gives `pacman.lives = 2` (3 lives total). The outer harness strictly terminates the episode on the **first** life lost (`pacman.lives < prevLives` or `gameOver` with dots remaining), recording `solved: false`, `end_reason: "death"`, and exact `death_tick`.
- **Scoring:** Uses unmodified upstream `playerScore` (`+100` per dot, `+200` per scared ghost eaten).
- **Verified Ghost-Eating Hook:** Ghost kills are counted read-only by observing `pacman_eatghost` events played by upstream `Ghost.die()` through the `Audio` stub.

## Verification Results

| Run | Seed | Solved | End Reason | Ticks | Death Tick | Score | Dots | Ghosts Eaten | Double-Run Verified |
| --- | ---: | :---: | :---: | ---: | ---: | ---: | :---: | ---: | :---: |
| `baseline_noop` | 42 | `false` | `death` | 589 | 589 | 0 | 0/69 | 0 | `true` |
| `scripted_bfs_avoid` | 42 | `false` | `death` | 1003 | 1003 | 3200 | 14/69 | 9 | `true` |
| `scripted_bfs_avoid_seed99` | 99 | `false` | `death` | 438 | 438 | 600 | 6/69 | 0 | `true` |

- `seed=42` vs `seed=99` divergence verified: `true`
- Replays written under `submissions/runs/ext_js_pacman_*.json` and validated via `python3 scripts/validate_submission.py`.
