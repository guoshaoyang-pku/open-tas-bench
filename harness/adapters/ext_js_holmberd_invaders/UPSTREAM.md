# ext_js_holmberd_invaders

- **Upstream Repository**: https://github.com/holmberd/js-space-invaders
- **Commit SHA**: `5e3928a3258383165f0557058d71c98cde1631f1` (short: `5e3928a32583`)
- **License**: MIT (see `UPSTREAM_LICENSE`; verbatim notice from `README.md` and `game.js` header)
- **Batch**: 65 (`PASS_WITH_SHIM`, JavaScript)
- **Simulation**: 30 Hz (`fpsInterval = 1000 / 30` ms) headless execution of unmodified upstream `game.bundle.js` inside an isolated Node.js `vm.Context` with minimal DOM/Canvas/Image/rAF shims.
- **Entrypoint**: Dispatches synthetic keyboard events (`LEFT=37`, `RIGHT=39`, `SPACE=32`, `ENTER=13`) into upstream `utils/utils.input.js` and steps `game.update(now)` + `game.collision()` deterministically.
- **Controls**: Discrete arcade actions `.` (idle), `L`, `R`, `F`, `LF`, `RF`.
- **RNG**: Mulberry32 uint32 seeded `Math.random` inside the isolated `vm` context (used exclusively by upstream `entities/invader.js` `fireRandomBullet()`).
- **Objective**: `wave1_clear` — Clear all 60 invaders (5 rows x 12 cols) before losing all 3 lives or letting any invader reach the floor (`y > 407`).
- **Agents**: `baseline` (`baseline_dodge_sweep`) vs `tas_solver` (`tas_intercept_clear`).
