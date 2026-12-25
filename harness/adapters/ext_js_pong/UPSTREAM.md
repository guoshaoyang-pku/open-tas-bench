# Upstream: `jakesgordon/javascript-pong`

- **Repository:** https://github.com/jakesgordon/javascript-pong
- **Pinned Commit SHA:** `ca3240536e4f79ab7144388e56ed19de715b6662`
- **License:** MIT License (verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch6/javascript-pong`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `game.js`
  - `pong.js`

## Determinism Contract

- All upstream game logic runs unmodified inside a fresh Node.js `vm` context per game instance.
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded LCG PRNG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296;`, `seed=42` for canonical runs).
- `Date.now` and `new Date()` are virtualized from a fixed epoch (`1700000000000`) advancing strictly by fixed `dt = 1/60`s per tick.
- `setTimeout` and `clearTimeout` are replaced with a deterministic virtual timer queue flushed strictly at virtual time inside `step()`.
- `document`, `window`, `navigator`, `canvas`, 2D context, and `img` load callbacks are minimal headless in-memory stubs (`load` fires synchronously when `img.src` is set so `Pong.initialize` completes deterministically).
- Mode: Single-player (`Pong.startSinglePlayer()`): Player 1 (`leftPaddle`) is human-controlled; Player 2 (`rightPaddle`) uses the unmodified built-in Pong AI. Match ends when either player reaches 9 points.
- Action tokens per tick (Player 1 `leftPaddle`):
  - `"U"` -> `leftPaddle.moveUp(); leftPaddle.stopMovingDown();`
  - `"D"` -> `leftPaddle.moveDown(); leftPaddle.stopMovingUp();`
  - `"N"` -> `leftPaddle.stopMovingUp(); leftPaddle.stopMovingDown();`
