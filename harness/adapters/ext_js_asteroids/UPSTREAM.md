# Upstream: `7affer/asteroids-html5`

- **Repository:** https://github.com/7affer/asteroids-html5
- **Pinned Commit SHA:** `ae7ac445c8a48292313e09a22f6def15c8a3d57e` (`ae7ac445c8a4`)
- **License:** MIT License (Copyright (c) 2015 7affer, verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch16/asteroids-html5`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `scripts/underscore.js`
  - `scripts/sounds.js`
  - `scripts/script.js`

## Determinism Contract

- All upstream game logic runs unmodified inside a fresh Node.js `vm` context per game instance.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded LCG PRNG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296;`; `seed=42` canonical, `seed=99` divergence check).
- `Date.now` and `new Date()` are mocked from a fixed epoch (`1700000000000`), advancing strictly by `25 ms` per tick (`40 Hz`, so upstream `fps = 1000 / 25 = 40 <= 50` steps `Level.draw()` on every tick and `Ship.fire()` cooldown `> 200 ms` fires every 9 ticks).
- `window`, `document`, `canvas`, 2D context, `requestAnimationFrame`, and `Audio` are minimal headless in-memory stubs (`requestAnimationFrame` captures the next callback rather than scheduling real timers).
- Action tuple per tick, routed directly through upstream handlers (`canvasMove`, `canvasClick`/`canvasUp`, `keyDown`/`keyUp`):
  - `[mouseX, mouseY, fire, thrust]` where `mouseX, mouseY` are integer canvas coordinates, `fire` is `0 | 1`, and `thrust` is `0 | 1` (`W`, keyCode `87`).

## Benchmark Rules (Outer Harness Layer)

Upstream `scripts/script.js` implements asteroid spawning (`OBJECTS = 3`), bullet collision, asteroid splitting (`size > 30` -> 2 half-size fragments), and ship movement/wrap/shooting, but omits native score, ship-asteroid collision, and wave escalation. The adapter enforces these strictly in the outer wrapper without modifying upstream source:

- **Scoring** (via `Sounds.explosion` hook inspecting newly deactivated asteroids):
  - Large asteroid (`size > 30`): `+20` pts (`large_kills += 1`)
  - Small/fragment asteroid (`size <= 30`): `+100` pts (`small_kills += 1`)
- **Zero-Death Ship Collision:** After each tick, checks Euclidean distance from `Ship` (`x, y`) to every active asteroid (`dist < asteroid.size2 + 12`). Any hit immediately terminates the run (`dead = true`, `death_tick = tick`).
- **Wave Escalation:** Every `10` asteroid kills clears a wave (`waves_cleared = Math.floor(kills / 10)`) and escalates `OBJECTS = Math.min(12, 3 + waves_cleared)`.
- **Strict Hard Arcade Target (`arcade_survival_wave10_6000pts_0death`):**
  - `score >= 6000` AND `waves_cleared >= 10` (`kills >= 100`) AND `dead === false` within `max_ticks = 1800` (45.0s virtual time at 40 Hz).
