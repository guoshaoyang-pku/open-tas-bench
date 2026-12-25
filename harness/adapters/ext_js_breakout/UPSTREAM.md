# Upstream: `jakesgordon/javascript-breakout`

- **Repository:** https://github.com/jakesgordon/javascript-breakout
- **Pinned Commit SHA:** `eed59e2affa9423b93d2ac8ff93061bb88b33284`
- **License:** MIT License (verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch4/javascript-breakout`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `game.js`
  - `breakout.js`
  - `levels.js`

## Determinism Contract

- All upstream game logic runs unmodified inside a fresh Node.js `vm` context per game instance.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded Mulberry32 PRNG (`seed=42` for canonical runs).
- `Date.now` and `new Date()` are virtualized from a fixed epoch (`1700000000000`) advancing strictly by fixed `dt = 1/60`s per tick.
- `setTimeout` and `clearTimeout` are replaced with a deterministic virtual timer queue flushed strictly at virtual time inside `step()`, preventing any wall-clock countdown nondeterminism.
- `document`, `window`, `navigator`, `canvas`, 2D context, and `soundManager` are minimal headless in-memory stubs.
- Action tokens per tick:
  - `"L"` -> `paddle.moveLeft(); paddle.stopMovingRight();`
  - `"R"` -> `paddle.moveRight(); paddle.stopMovingLeft();`
  - `"N"` -> `paddle.stopMovingLeft(); paddle.stopMovingRight();`
  - `"S"` -> `ball.launchNow();` (overrides countdown launch when ball is stationary)
