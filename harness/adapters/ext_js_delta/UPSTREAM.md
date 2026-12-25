# Upstream: `jakesgordon/javascript-delta`

- **Repository:** https://github.com/jakesgordon/javascript-delta
- **Pinned Commit SHA:** `ef19b22f9afe7f6054dae3fbf7dc8a4510725c88`
- **License:** MIT License (code, verified in `LICENSE`). Third-party media assets (R-Type ripped sprites, sound effects, music) are **not** copied or redistributed in this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch11/javascript-delta`
- **Pure Simulation JS Files Loaded Unmodified in Node `vm`:**
  - `js/vendor/state-machine.js`
  - `js/vendor/pubsub.js`
  - `js/game/base.js`
  - `js/game/game.js`
  - `js/game/canvas.js`
  - `js/game/key.js`
  - `js/game/math.js`
  - `js/game/pool.js`
  - `js/delta.js`

## Asset Isolation

- Zero images, audio files, CSS, or sprite sheets from upstream are copied into `harness/adapters/ext_js_delta/`.
- All physics, wave definitions (14 waves, 162 aliens total, rock hazards on waves 1/2/7/10/13), bullet pools, and collision hitboxes live strictly in `js/delta.js`.
- Audio (`AudioFX`), DOM (`$`, `$$`, `document`, `window`), `FPSMeter`, and Canvas 2D contexts are minimal headless in-memory stubs.

## Determinism Contract

- All upstream simulation logic runs unmodified inside a fresh Node.js `vm` context per run (using the VM realm's native built-in constructors).
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded 32-bit LCG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0`; `seed=42` for canonical runs).
- `Date.now`, `new Date()`, and `performance.now()` are virtualized from a fixed epoch (`1700000000000`), advancing strictly by `1000 / 60` ms per tick.
- `setTimeout` / `clearTimeout` and `requestAnimationFrame` / `cancelAnimationFrame` are replaced with deterministic virtual queues flushed strictly at virtual time inside `step()`.
- Setup deterministically transitions `booting -> title -> preparing -> playing` (flushing the 2,000 ms `preparing` phase) so tick 0 is the first live combat tick of Wave 0.
- Action tokens per 60 Hz tick:
  - Movement: `N` (neutral), `U`, `D`, `L`, `R`, `UL`, `UR`, `DL`, `DR`
  - Fire (hold Space): suffix `F` (e.g., `F`, `UF`, `DF`, `LF`, `RF`, `ULF`, `URF`, `DLF`, `DRF`)

## Strict Hard Arcade Clear Target (`arcade_loop1_14waves_nodeath_10k`)

- Complete full 14-wave arcade loop (`wave_loops_completed >= 1`, 162 aliens including rock hazards and the 30-alien wave 13 finale)
- Score `>= 10,000` (100+ kills)
- Zero deaths (`lives_remaining === 3`, `first_death_tick === null`)
- Within `max_ticks = 9000` (150 s @ 60 Hz)

## Verified Replays (`seed=42`, 60 Hz, double-run SHA-256 verified)

- `submissions/runs/ext_js_delta_baseline_noop_seed42.json`: `solved=false`, `score=0`, `kills=0`, `lives=0`, `waves_cleared=2/14`, `max_wave=2`, `death_ticks=[817, 1110, 1394]`, `ticks=1394`, `max_enemy_bullets=12`, `sha256:79e996db238933095cf638afb09e24afb657883f952867ada78066ccff698d61`
- `submissions/runs/ext_js_delta_scripted_dodge_fire_seed42.json`: `solved=false`, `score=13900`, `kills=139`, `lives=0`, `waves_cleared=13/14`, `max_wave=13`, `death_ticks=[4775, 5657, 6091]`, `ticks=6091`, `max_enemy_bullets=17`, `sha256:06bbad9dbca0760bcca68252907075afc187d370e94f2126725c87fa155f2c8c`
