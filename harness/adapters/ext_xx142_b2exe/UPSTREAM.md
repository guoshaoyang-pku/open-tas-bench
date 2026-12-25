# `ext_xx142_b2exe` — Headless Deterministic Adapter for `js13kGames/xx142-b2exe`

- **Upstream repo**: https://github.com/js13kGames/xx142-b2exe
- **License**: MIT (`LICENSE`, Copyright (c) 2019 Ben Clark, Salvatore Previti)
- **Pinned commit**: `e85923f5728742cd462c958a7b25f72ec385d7ca`
- **Default clone path**: `/tmp/open-tas-ext-batch5/xx142-b2exe`
- **Simulation step**: Fixed-tick `settings_tps = 20` Hz (`dt = 1/20s`, `settings_timeToDie = 13s` = `260` ticks per loop)
- **RNG**: Completely RNG-free (`0` `Math.random()` calls; instrumented `Math.random()` throws if unexpectedly called)
- **Runtime**: Pure Node.js `vm` with minimal DOM/`Draw`/`Sounds`/`setTimeout` stubs (zero external npm dependencies)

## Upstream Files Loaded Verbatim

Loaded from `/tmp/open-tas-ext-batch5/xx142-b2exe/src/` without modifying any upstream file on disk:

1. `math.js`
2. `settings.js` (`settings_tps = 20`, `settings_timeToDie = 13`, `settings_playerRadius = 10`, `settings_switchRadius = 15`, `settings_playerSpeed = 5`, `settings_maxGhosts = 4`)
3. `levels.js` (8 levels, IDs `0`–`7`, with `id = 7` marked `last: true`)
4. `vectors.js`
5. `collision.js`
6. `player.js`
7. `ghost.js` (built-in `Ghost(history, level)` replay actor)
8. `level.js` (wall/door circle collision, momentary/single switches, end trigger)
9. `game.js` (state machine `STATE_TITLE`..`STATE_COMPLETE`, rewind on `STATE_DEAD`, `Ghost` spawning up to `settings_maxGhosts = 4`)

An in-memory read-only snapshot hook (`this._tas_snapshot`) is injected inside `Game()` solely to observe closure state (`state`, `currentLevel`, `currentTick`, `fadeTimer`, `player`, `ghosts`, `history`, `doors`, `switches`) for canonical SHA-256 hashing.

## Files in This Adapter

- `adapter.js` — Node.js `vm` headless runner, pinned SHA check, fixed-tick `settings_tps = 20` Hz stepper, Ghost replay history tracker, and canonical SHA-256 state hasher.
- `run_and_verify.js` — Generates `baseline_noop` and `scripted_ghost_solver` on Level 0 (`l0`), double-run verifies both by replaying `actions[]` in fresh VM contexts, and writes canonical JSONs under `submissions/runs/ext_xx142_b2exe_*.json`.
- `UPSTREAM.md` — This file.

## Action Encoding

Each element of `actions[]` represents one fixed tick at `20` Hz (`settings_tps`):

- `N`: no input (all keys released)
- `U`, `D`, `L`, `R`: directional movement (combinable, e.g., `UL`, `DR`)
- `B`: `back` (`kill -9` self-destruct to rewind via `STATE_DEAD` and push `history[]` into a new `Ghost`)
- `S` (or `*`): any-key press (advances `STATE_TITLE` -> `STATE_FADEIN` or `STATE_FADEIN` -> `STATE_PLAY` once `fadeTimer <= 0`)

## Verified Double-Run Results (`l0`, `seed = 0`, 20 Hz)

- `baseline_noop` (`submissions/runs/ext_xx142_b2exe_l0_baseline_noop_seed0.json`): `261` ticks, `levels_completed = 0`, ends in `STATE_DEAD` (`rewinds_triggered = 1` at antivirus timer expiry), `math_random_calls = 0`, `sha256:5ff9f77dc7ab5139ed530d6bb6266d2594bfa07ad5c177978178fa0b7e5657e6` (`verified_double_run = true`)
- `scripted_ghost_solver` (`submissions/runs/ext_xx142_b2exe_l0_ghost_solver_seed0.json`): `223` ticks, `levels_completed = 1` (`level_completed = true`), `rewinds_triggered = 1`, `max_ghosts_active = 1` (Loop 1 holds momentary switch 0 and triggers `B` to record Ghost 0; Loop 2 runs straight through open `door1` to exit), `math_random_calls = 0`, `sha256:81269e3f16c6510c0f66e1a1cd855bc335191060b3d69a128d186aeaa98acbed` (`verified_double_run = true`)

## Reproduce

```bash
node harness/adapters/ext_xx142_b2exe/run_and_verify.js
python3 scripts/validate_submission.py
```
