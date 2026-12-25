# Upstream: `selenebun/bullethell`

- **Repository:** https://github.com/selenebun/bullethell
- **Pinned Commit SHA:** `75173f8c37868ac7f30b886da6d28560e8e4418b` (`75173f8c3786`)
- **License:** MIT License (Copyright (c) 2020 Amelia Clarke, verified in `LICENSE`)
- **Local Checkout:** `/tmp/open-tas-ext-batch9/bullethell` (reused unmodified; all 22 non-library JS files verified)
- **Campaign Scope (from `scripts/template/levels.js`):**
  - 6 levels (`LEVEL[0]`–`LEVEL[5]`), 80 enemy spawns per level
  - `LEVEL[0]` (`Level: 1`): `boss: null`, enemies `basic` (0.8) / `splitter` (0.2), spawn interval 20–100 ticks
  - `LEVEL[1]` (`Level: 2`): `boss: 'boss1'`
  - `LEVEL[3]` (`Level: 4`): `boss: 'heavyBomber'`
  - Player defaults (`scripts/main.js`): `PLAYER_HP = 7`, `PLAYER_RADIUS = 6`, `PLAYER_SPEED = 4`, `PLAYER_FIRE_RATE = 8`, `BOMB_COUNT = 2`, `SLOWDOWN_DURATION = 120`, `SLOWDOWN_WAIT_NEXT = 600`

## Determinism Contract & Headless Loader

- Loads all 22 upstream JS files (excluding `scripts/lib/p5.min.js`) in exact `index.html` script order inside a Node.js `vm.createContext` sandbox with **zero modifications** to upstream files on disk.
- Minimal deterministic p5.js + DOM shim inside `adapter.mjs`:
  - Seeded Mulberry32 PRNG backs `random()` (0-arg, 1-arg number/array, and 2-arg signatures) and `p5.Vector.random2D()`.
  - Degree-mode `sin`, `cos`, `tan`, `atan2`, `radians`, `degrees`, `Vec2` (`p5.Vector` with `setMag`, `limit`, `mult`, `add`, `sub`, `fromAngle`, etc.), `color()`/`lerpColor()`, and deterministic pseudo-`noise()`.
  - Canvas drawing primitives are no-ops; `document.getElementById` returns lightweight stub objects.
- Hooks `Player.prototype.onDeath` (preventing automatic `reloadLevel()`), `Enemy.prototype.onKilled`, and `spawnEnemy` inside the VM context to count deaths and enemy spawns/kills accurately without altering simulation logic.
- Fixed tick rate: `60 Hz`.
- Action input per tick: integer bitmask:
  - `Left = 1`, `Right = 2`, `Up = 4`, `Down = 8`, `Fire = 16` (`Z`), `Slow = 32` (`X`, edge-triggered), `Bomb = 64` (`C`, edge-triggered).
- Canonical seed is `42`; `seed=99` verifies PRNG state-trace divergence.

## Strict Hard 0-Death Survival / Clear Target

- **Level ID:** `level1_clear_0death`
- **Stage:** `LEVEL[0]` (displayed as `Level: 1`)
- **Win Condition:** Clear Level 1 (all 80 enemy spawns defeated and transition to `level >= 1`) with **0 deaths** (`deaths === 0`) within `max_ticks = 9000` (`150.0s` at `60 Hz`).
- Verified runs (`summary.json`):
  - `baseline_noop` (`seed=42`): failed (`player_death` at tick `1231`, `deaths=1`, `hits=7`, `score=0`, `killed=0/22`).
  - `scripted_dodge_fire` (`seed=42`): **cleared / solved** (`level_cleared` at tick `5406`, `deaths=0`, `hits=1`, `score=3650`, `killed=43/80`, `bombs_used=2`).
  - `scripted_dodge_fire` (`seed=99`): **cleared / solved** (`level_cleared` at tick `5702`, `deaths=0`, `hits=1`, `score=2950`, `killed=29/80`, `bombs_used=2`).
