# Upstream: `js13kGames/radius-raid`

- **Repository:** https://github.com/js13kGames/radius-raid
- **Pinned Commit SHA:** `556f01b1fe8162d435729640e5e6c9e1d9363dc1`
- **License:** MIT License (verified in `LICENSE.md`, Copyright (c) 2014 Jack Rugile)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch5/radius-raid`
- **Core Files Loaded Unmodified in Node `vm` (in `index.html` order, with `jsfxr` stubbed):**
  - `js/util.js`
  - `js/storage.js`
  - `js/definitions.js`
  - `js/audio.js`
  - `js/text.js`
  - `js/hero.js`
  - `js/enemy.js`
  - `js/bullet.js`
  - `js/explosion.js`
  - `js/powerup.js`
  - `js/particle.js`
  - `js/particleemitter.js`
  - `js/textpop.js`
  - `js/levelpop.js`
  - `js/button.js`
  - `js/game.js`

## Determinism Contract

- All upstream JS files listed above run unmodified inside a fresh Node.js `vm` context per episode.
- `Math.random()` inside the `vm` context is replaced with a deterministic 32-bit seeded LCG PRNG (`state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296;`, `seed=42` for canonical runs).
- `Date.now` and `new Date()` are virtualized from a fixed epoch (`1700000000000`) advancing strictly by `1000 / 60` ms per manual `requestAnimationFrame` tick (`nowMs = EPOCH_MS + tick * (1000 / 60)`).
- `$.lt` is anchored to `nowMs` immediately after entering the `'play'` state so `$.dt === 1` deterministically on every gameplay tick.
- `window.requestAnimationFrame` is captured into a manual callback queue and flushed explicitly once per `step(action)` tick (no real timers).
- `document`, `window`, multi-layer canvases (`cbg1`..`cbg4`, `cmg`, `cfg`), 2D rendering context, `Storage` / `localStorage`, `Audio`, and `jsfxr` are minimal headless in-memory stubs.
- Per-tick action encoding:
  - `"N"` -> no movement, no fire (baseline noop)
  - `"<keys>@<mx>,<my>"` -> e.g. `"U,R,S@920,580"` where keys may contain `U` (up), `D` (down), `L` (left), `R` (right), `S` (fire / mouse down), and `mx,my` are integer world aim coordinates.
