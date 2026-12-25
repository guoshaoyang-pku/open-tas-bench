# Upstream Provenance: `ext_rainbowball_2`

- **Repository**: https://github.com/js13kGames/rainbowball-2
- **License**: Apache-2.0
- **Pinned Commit**: `c206d73c1282f97bd2804a4bee883038c26e8595` (`c206d73c`)
- **Local Reuse Path**: `/tmp/open-tas-ext-batch7/rainbowball-2`
- **Engine / Language**: Vanilla JavaScript (HTML5 Canvas 2D), zero external runtime assets
- **Tick Rate**: 60 Hz fixed-step (`clock -= 1 / 60` per `tick()`)
- **PRNG**: Built-in Lehmer PRNG in `src/10_core.js` (`seed = seed * 16807 % 2147483647`) plus seeded xorshift in `genArena(n)` (`src/20_data.js`). No `Math.random()`, `Date.now()`, or `performance.now()` calls in simulation.

## Adapter Architecture
- `adapter.js`: Loads all `src/*.js` modules in lexicographic order (`00_boot.js` .. `90_loop.js`) into a Node `vm` sandbox with stubbed Canvas/DOM/Audio/localStorage and disabled `requestAnimationFrame` auto-looping. Headless execution calls `tick()` directly (skipping `render()`, which otherwise consumes `rs()` for screen-shake jitter).
- Actions: Compact strings combining `L`, `R`, `U`, `D`, `A` (shoot/tackle via `Space`), `B` (fire rainbow rail via `R`), or `N` (noop).
- `run_and_verify.js`: Generates and double-run SHA-256 verifies:
  - `submissions/runs/ext_rainbowball_2_baseline_noop_seed42.json`
  - `submissions/runs/ext_rainbowball_2_scripted_striker_seed42.json`
