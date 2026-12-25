# Upstream: `jakesgordon/javascript-tetris`

- **Repository:** https://github.com/jakesgordon/javascript-tetris
- **Pinned Commit SHA:** `e5c0c42f7dac0f3514a55eff656c6e22e95d68ed`
- **License:** MIT License (verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch3/javascript-tetris`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `stats.js`
  - Inline `<script>` extracted verbatim from `index.html`

## Determinism Contract

- All upstream game logic runs unmodified inside a fresh Node.js `vm` context per game instance.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded Mulberry32 PRNG (`seed=42` for canonical runs).
- `Date.now` and `Date.prototype.getTime` are virtualized from a fixed epoch (`1700000000000`) advancing strictly by fixed `dt = 1/60`s per tick.
- `document`, `window`, `canvas`, 2D context, and `requestAnimationFrame` are minimal headless in-memory stubs with zero DOM, timer, or wall-clock dependencies.
- Action tokens map directly to upstream `DIR` constants:
  - `"U"` -> `DIR.UP` (0, rotate)
  - `"R"` -> `DIR.RIGHT` (1, move right)
  - `"D"` -> `DIR.DOWN` (2, drop 1 row)
  - `"L"` -> `DIR.LEFT` (3, move left)
  - `"N"` -> no action pushed this tick
- Upstream `removeLines()` iterates `for (y = ny; y > 0; --y)` verbatim without patching.
