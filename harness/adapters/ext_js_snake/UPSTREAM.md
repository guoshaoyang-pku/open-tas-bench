# Upstream: `patorjk/JavaScript-Snake`

- **Repository:** https://github.com/patorjk/JavaScript-Snake
- **Pinned Commit SHA:** `3243086c0badb4b4c6bedfe6d95d5a52a7caaa88`
- **License:** MIT License (verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch4/JavaScript-Snake`
- **Core File Loaded Unmodified in Node `vm`:**
  - `src/js/snake.js`

## Determinism Contract

- All upstream game logic runs unmodified inside a fresh Node.js `vm` context per game instance.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded Mulberry32 PRNG (`seed=42` for canonical runs).
- `setTimeout` and `clearTimeout` are virtualized onto an in-memory queue so `me.go()` advances strictly one discrete move per `step(action)` call with zero wall-clock timers.
- `document`, `window`, `localStorage`, `matchMedia`, `getComputedStyle`, and minimal DOM elements are stubbed in memory.
- Uses upstream's built-in AI API (`moveSnakeWithAI`, `onInit({ startAIGame })`, `onLengthUpdate`, `onWin`, `onDeath`) with fixed board dimensions (`width=400`, `height=400`, `fullScreen=false`).
- Action tokens map directly to upstream direction constants:
  - `"U"` -> `0` (up)
  - `"R"` -> `1` (right)
  - `"D"` -> `2` (down)
  - `"L"` -> `3` (left)
