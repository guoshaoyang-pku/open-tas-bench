# Upstream: `manursutil/space-invaders`

- **Repository:** https://github.com/manursutil/space-invaders
- **Pinned Commit SHA:** `b9fecd6daa626a0f02c7f22ae399676d26d74daa` (`b9fecd6daa62`)
- **License:** MIT License (Copyright (c) 2025 Manuel Rodríguez Sutil, verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch17/space-invaders`
- **Core File Loaded Unmodified in Node `vm`:**
  - `index.js` (read verbatim from disk; a read-only `__otas_getState()` accessor is appended only to the in-memory `vm.Script` buffer to expose top-level `const`/`let` game state without modifying upstream source).
- **Verified Asset Dimensions (from `img/`):**
  - `img/spaceship.png`: `450 x 225` (with upstream `scale = 0.15` → player hitbox `67.5 x 33.75`)
  - `img/invader.png`: `31 x 39` (with upstream `scale = 1` → invader hitbox `31 x 39`)

## Determinism Contract

- Each episode executes inside a fresh Node.js `vm` context.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded LCG PRNG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296;`). Canonical seed is `42`; `seed=99` verifies RNG divergence.
- `Date.now` and `new Date()` are mocked from a fixed epoch (`1700000000000`), advancing strictly by `20 ms` per tick (`50 Hz`).
- `setTimeout` / `clearTimeout` run on a deterministic FIFO virtual-clock queue (`100 ms` shot cooldown = 5 ticks, `1000 ms` game-over delay = 50 ticks, `2000 ms` next-level transition = 100 ticks, `5000 ms` power-up duration = 250 ticks). Zero-delay timers (`setTimeout(..., 0)`) queued during `animate()` flush immediately at the end of the same tick.
- `window`, `document`, `canvas`, 2D context, `localStorage`, `Audio`, `Image`, and `requestAnimationFrame` are minimal headless in-memory stubs.
- Action tuple per tick, routed directly through upstream `keydown` / `keyup` listeners:
  - `[left, right, fire]` where each entry is `0 | 1` (`ArrowLeft`, `ArrowRight`, `" "`).

## Strict Hard Arcade Target

- **Level ID:** `arcade_clear_level5_15000pts_0death`
- **Win Condition:** Complete Levels 1–5 (`level >= 6`) AND reach `score >= 15000` with **zero deaths** (`dead === false` / `!game.over`) within `max_ticks = 3000` (`60.0s` virtual time at `50 Hz`).
- Any invader projectile hit while `!shieldActive` immediately triggers upstream `game.over = true`, recorded honestly as `dead: true`, `solved: false`, and exact `death_tick`.
