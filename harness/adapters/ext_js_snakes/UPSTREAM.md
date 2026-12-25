# Upstream: `jakesgordon/javascript-snakes`

- **Repository:** https://github.com/jakesgordon/javascript-snakes
- **Pinned Commit SHA:** `4ed98daa36d1c219576dabd3e67bc19236ab2b0b`
- **License:** MIT License for source code (`LICENSE`).
- **Asset Exclusion Notice:** Per the upstream `README.md`, graphics (`images/`), sounds (`sounds/`), and fonts (`fonts/`) are separately licensed royalty-free assets (iStockPhoto, Lucky Lion Studios, Premium Beat) restricted to the upstream project. **None** of those assets are copied, loaded, or redistributed by this adapter.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch6/javascript-snakes`
- **Pure Simulation JS Files Loaded Unmodified in Node `vm`:**
  - `js/game/vendor/state-machine.js`
  - `js/game/base.js`
  - `js/game/game.js`
  - `js/game/math.js`
  - `js/game/vector.js`
  - `js/game/key.js`
  - `js/snakes.js`

## Determinism Contract

- All pure upstream simulation logic runs unmodified inside a fresh Node.js `vm` context per episode.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded LCG PRNG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296;`, `seed=42` for canonical runs).
- `Date.now` and `new Date()` are virtualized from a fixed epoch (`1700000000000`) advancing strictly by fixed `dt = 1/60`s (`1000/60` ms) per tick.
- `requestAnimationFrame`, `setTimeout`, and `clearTimeout` are replaced with deterministic virtual queues flushed strictly at virtual time inside `step()` (zero wall-clock timers).
- `document`, `window`, `navigator`, `HTMLElement`, `Event`, `$`, `Game.Event`, `Game.Menu`, `AudioFX`, `Stats`, and `Animator` are minimal headless in-memory stubs (`AudioFX` and `Game.createImage` invoke load callbacks synchronously without touching any media assets).
- Mode: Default `Normal` difficulty (`dstep = 0.07`s, `dscore = 1.00`), `48x36` toroidal wrap-around court with corner walls, `3x3` fruit hitboxes.
- Action tokens per tick:
  - `"N"` -> no direction change (keep moving)
  - `"U"` -> `snake.move(DIR.UP)`
  - `"D"` -> `snake.move(DIR.DOWN)`
  - `"L"` -> `snake.move(DIR.LEFT)`
  - `"R"` -> `snake.move(DIR.RIGHT)`
