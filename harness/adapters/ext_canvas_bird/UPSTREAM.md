# Upstream: `giotiskl/Canvas-Bird`

- **Repository:** https://github.com/giotiskl/Canvas-Bird
- **Pinned Commit SHA:** `9337781a4d4f9da7aa9d6c652bd559f5df907a68`
- **License:** MIT License (verified in `LICENSE`, Copyright (c) 2016 Yiotis Kaltsikis)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch5/Canvas-Bird`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `app.js`

## Determinism Contract

- Upstream `app.js` runs completely unmodified inside a fresh Node.js `vm` context per episode.
- `Math.random()` inside the `vm` context is replaced with a deterministic 32-bit seeded LCG PRNG (`state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296;`, `seed=42` for canonical runs).
- `Date.now` and `new Date()` are virtualized from a fixed epoch (`1700000000000`) advancing strictly by `1000 / 60` ms per manual `requestAnimationFrame` step (`nowMs = EPOCH_MS + tick * (1000 / 60)`).
- `window.requestAnimationFrame` is captured into a manual callback slot and invoked explicitly once per `step(action)` tick (zero real timers or event-loop scheduling).
- `document`, `window`, `canvas` (`640x480`), 2D rendering context, `Image`, and `Audio` are minimal headless in-memory stubs.
- State observation is zero-patch:
  - Bird position/velocity (`x`, `y`, `velocity`, `width`, `height`) read from upstream's implicit global `player`.
  - Pipe positions (`enemyUp`, `enemyDown`) captured directly from `ctx.drawImage()` calls during each `draw()` frame.
  - Score captured directly from `ctx.fillText()` when playing; splash text (`'Click to start game'`) and `loseAudio.play()` detect collision / game over.
- Action tokens per tick:
  - `"N"` -> no input
  - `"F"` -> synthetic canvas `click` event (`player.jump()`, setting `velocity = -6` while `PLAYER_CONTROLS_ON` is true)
