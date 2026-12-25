# Upstream: `ZeroDayArcade/HTML5_Platformer`

- **Repository:** https://github.com/ZeroDayArcade/HTML5_Platformer
- **Title:** Platform Pillage
- **Pinned Commit SHA:** `4053301fe54fdf77f274f55140eb6ae000ab9037` (short: `4053301fe54f`)
- **License:** MIT License (code, verified in upstream `LICENSE`). Sprite images and audio under `assets/` are **not** copied or redistributed in this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch15/HTML5_Platformer`
- **Pure Simulation JS Loaded Unmodified in Node `vm`:**
  - `main.js`

## Asset Isolation & Upstream Quirks

- Zero images, audio files, CSS, or sprite sheets from upstream are copied into `harness/adapters/ext_js_html5_platformer/`.
- DOM (`document.getElementById`, `addEventListener`, `removeEventListener`), Canvas 2D context, `<audio>`, `window`, and `onkeydown`/`onkeyup` are minimal headless in-memory stubs.
- Level 0 is `108 × 15` tiles (`TILE_SIZE = 32`, `3456 × 480` px world, `816 × 480` viewport).
- Hero spawns at `levelX = 140, levelY = 389` with collision hitbox offset `levelX + 25`, width `50`, height `59`.
- Traditional jump (`W` / keyCode `87`) is edge-triggered (`!jumpPressedLastFrame`) with `velocityY = -10`, gravity `+0.5/tick`.
- Collecting the **Wings** tile (`10` at col `82`, row `13`) awards `+800` points and unlocks `hoverjump = true` (`W` sets `velocityY = -4`).
- Collecting the **Golden Cross** tile (`12` at col `102`, row `2`) awards `+10000` points.
- Level completion (`demoComplete = true`) triggers when `hero.levelX + hero.spriteWidth / 2 >= 3456` (passing through the narrow 2-tile-high tunnel under cols `104..107`, rows `12..13`).
- Game over (`gameOver = true`) triggers when `hero.levelY >= 480`.

## Determinism Contract

- Unmodified upstream `main.js` executes inside a fresh Node.js `vm` context per run.
- `Math.random()` inside the VM context is replaced with a deterministic seeded 32-bit LCG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0`), with call counting.
- `Date.now()` and `performance.now()` are virtualized from a fixed epoch (`1700000000000`), advancing strictly by `1000 / 60` ms per tick.
- `setInterval` / `clearInterval` and `setTimeout` / `clearTimeout` are replaced with deterministic virtual queues flushed strictly inside `step()`.
- **RNG Honesty Note:** Unmodified upstream `main.js` makes **0 `Math.random()` calls** during gameplay (`upstream_uses_math_random: false`). Consequently, `seed=42` and `seed=99` produce identical simulation digests (`seed99_diverged: false`); no synthetic RNG divergence was injected.
- Action tokens per 60 Hz tick: `N`, `L`, `R`, `J`, `D`, `K`, `LJ`, `RJ`, `LK`, `RK`, `LD`, `RD`, `ENTER`, `ESC`.

## Strict Hard Clear Target (`platform_pillage_l0_all_items_clear_fast`)

- Complete Level 0 (`demo_complete === true`, reach `x + 50 >= 3456`)
- Collect **Wings** (`+800 Pts`, col `82`, row `13`) AND **Golden Cross** (`+10000 Pts`, col `102`, row `2`)
- `min_score = 10800`
- Zero deaths (`game_over === false`, `first_death_tick === null`)
- Tight tick cap: `max_ticks = 1200` (20.0 s @ 60 Hz)

## Verified Replays (60 Hz, double-run SHA-256 verified)

- `submissions/runs/ext_js_html5_platformer_baseline_noop_seed42.json`: `solved=false`, `score=0`, `max_x=140` (`0%`), `alive_end=true`, `ticks=1200`, `rng_calls=0`, `sha256:fcc1ccc35c150f7e2c0a6e87784e8969d437a010987bfbf4e071c21320ff6c94`
- `submissions/runs/ext_js_html5_platformer_scripted_run_jump_seed42.json`: `solved=false`, `score=0`, `max_x=792` (`19.96%`), `game_over=true`, `first_death_tick=173`, `ticks=173`, `rng_calls=0`, `sha256:34462c074a19cefd8a2724c2c5c14f013cc59f3b6c8d0cdd69721f984625c290`
- `submissions/runs/ext_js_html5_platformer_scripted_run_jump_seed99.json`: `solved=false`, `score=0`, `max_x=792` (`19.96%`), `game_over=true`, `first_death_tick=173`, `ticks=173`, `rng_calls=0`, `sha256:34462c074a19cefd8a2724c2c5c14f013cc59f3b6c8d0cdd69721f984625c290` (`seed99_diverged=false`, matches pure-deterministic upstream)
