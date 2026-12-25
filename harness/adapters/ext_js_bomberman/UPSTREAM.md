# Upstream: `roscalabrin/bomberman`

- **Repository:** https://github.com/roscalabrin/bomberman
- **Pinned Commit SHA:** `c0718cc7aaefb34ec62a83a93d2de2f258a2034c`
- **License:** MIT License (code, verified in `LICENSE`). Third-party sprite images/CSS under `assets/` are **not** copied or redistributed in this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch14/bomberman`
- **Pure Simulation JS Files Loaded Unmodified in Node `vm`:**
  - `lib/block.js`
  - `lib/breakableBlock.js`
  - `lib/map.js`
  - `lib/defaultMap.js`
  - `lib/smallMap.js`
  - `lib/helpers/collisionEngine.js`
  - `lib/fireBlock.js`
  - `lib/superFireBlock.js`
  - `lib/explosion.js`
  - `lib/superExplosion.js`
  - `lib/bomb.js`
  - `lib/superBomb.js`
  - `lib/player.js`
  - `lib/playerOne.js`
  - `lib/playerTwo.js`
  - `lib/timer.js`
  - `lib/score.js`
  - `lib/game.js`

## Asset Isolation & Upstream Quirks

- Zero images, audio files, CSS, or sprite sheets from upstream are copied into `harness/adapters/ext_js_bomberman/`.
- DOM (`document`, `getElementById`), Canvas 2D contexts, `Image`, and `localStorage` are minimal headless in-memory stubs.
- Upstream `roscalabrin/bomberman` is a local 2-player versus game (`PlayerOne` vs `PlayerTwo`) with no built-in CPU opponent. The adapter adds a deterministic scripted rival AI driving upstream `PlayerTwo` and escalating seeded hazard bombs (via upstream `new Bomb(...)`) to create a dense blast maze.
- Upstream `lib/playerTwo.js` line 7 has `this.alive === true` (comparison instead of assignment). The adapter initializes `game.secondPlayer.alive = true` on the live instance without modifying upstream files.
- Upstream `lib/map.js` `removeBomb()` filters with `targetBomb.x !== bomb.x && targetBomb.y !== bomb.y`; this unmodified behavior is preserved inside the Node VM.

## Determinism Contract

- All upstream simulation logic runs unmodified inside a fresh Node.js `vm` context per run via an in-VM CommonJS loader.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded 32-bit LCG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0`; `seed=42` for canonical runs).
- `Date.now`, `new Date()`, and `performance.now()` are virtualized from a fixed epoch (`1700000000000`), advancing strictly by `1000 / 60` ms per tick.
- `setTimeout` / `clearTimeout` and `setInterval` / `clearInterval` (used by upstream `Bomb.fuseTime = 3000 ms` and `Timer`) are replaced with deterministic virtual queues flushed strictly inside `step()`.
- Player One action tokens per 60 Hz tick: `N` (neutral), `U`, `D`, `L`, `R`, `B` (plant bomb / ALT keyCode 18), and combined tokens (`UB`, `DB`, `LB`, `RB`).

## Strict Hard Clear Target (`default_maze_clear60_ko_p2_nodeath`)

- Destroy `>= 60` breakable blocks out of `109` on `DefaultMap` (1190×630 canvas, 70×70 tiles)
- Defeat rival `PlayerTwo` (`enemy_ko >= 1`)
- Zero deaths (`first_death_tick === null`, `alive_end === true`)
- Within `max_ticks = 3600` (60 s @ 60 Hz)
- Benchmark composite score: `blocks_destroyed * 100 + enemy_ko * 2000 + floor(ticks / 10)` (upstream `time_left` scores are recorded alongside in `extra`)

## Verified Replays (`seed=42`, 60 Hz, double-run SHA-256 verified)

- `submissions/runs/ext_js_bomberman_baseline_noop_seed42.json`: `solved=false`, `score=254`, `blocks=2/109`, `enemy_ko=0`, `p1_bombs=0`, `hazard_bombs=2`, `explosions=3`, `alive_end=false`, `first_death_tick=540`, `ticks=540`, `sha256:f3b1beb9bf9ae63c1296925405d30f17f093411e46428fd66c8e91423cef7c32`
- `submissions/runs/ext_js_bomberman_scripted_bomb_retreat_seed42.json`: `solved=false`, `score=2473`, `blocks=4/109`, `enemy_ko=1`, `p1_bombs=1`, `hazard_bombs=4`, `explosions=6`, `alive_end=true`, `first_death_tick=null`, `p2_death_tick=739`, `ticks=739`, `sha256:39d6525b281af6bbfeda25aca6b0dccaef1fe4a211603934c64abd328ca381ec`
