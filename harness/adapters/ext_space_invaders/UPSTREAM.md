# Upstream: `StrykerKKD/SpaceInvaders`

- **Repository:** `github.com/StrykerKKD/SpaceInvaders`
- **Pinned Commit SHA:** `6de3f7cfe5ec0cc07e8a437bd80af7b6246c3c1d`
- **License:** MIT License (Copyright (c) 2014 Tóth Róbert, verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch5/SpaceInvaders`
- **Runtime:** Headless Puppeteer (Chromium) serving the upstream checkout over `127.0.0.1` with virtualized `requestAnimationFrame`, clock, and PRNG.
- **Why Puppeteer instead of Node `vm`:** The upstream game is built on Phaser 2.0.1 (`assets/javascript/lib/phaser-no-physics.min.js`) with RequireJS module loading (`index.html`), DOM `<canvas>` rendering, and sprite/spritesheet preloading via `Image` objects (`assets/img/*.png`).

## Determinism Contract & In-Memory Shims

- The local upstream checkout on disk is completely unmodified.
- **Cosmetic explosion-pool guard (in-memory HTTP response for `module/Aliens.js`):** Upstream allocates only 5 `kaboom` sprites (`Explosions.create(5, 'kaboom')`) for a 16-frame 30 fps animation (`explode.png`, `2048x128`) and throws `TypeError: Cannot read properties of null (reading 'reset')` when >5 aliens explode concurrently. The local static server wraps `_explosion.reset(...)` / `_explosion.play(...)` in `if (_explosion) { ... }` without altering scoring, hitboxes, physics, firing rates, or RNG.
- **PRNG:** `Math.random()` is replaced via `page.evaluateOnNewDocument` with a seeded Mulberry32 PRNG (`seed=42`). `Phaser.GAMES[0].rnd.sow([seed, seed ^ 0x9e3779b9, seed + 17])` seeds Phaser's `RandomDataGenerator` right before tick 0.
- **Clock & Loop:** Once `Start` is reached, `g.raf.stop()` stops Phaser's internal loop and the adapter calls `g.update(BASE_EPOCH_MS + Math.round(tick * DT_MS))` directly at fixed `DT_MS = 1000 / 60` ms (`tick_rate_hz = 60`), keeping `Date.now()`, `new Date()`, `performance.now()`, `g.time.elapsed`, and `g.time.physicsElapsed` synchronized to each virtual tick.
- **State Extraction:** Read-only inspection of `window.Phaser.GAMES[0]` (`state`, `score`, `health`, `lives`, `player_x`, `player_y`, `aliens_alive`, `aliens_total`, bullet counts/positions). When transitioning to `End` clears `game.world.children`, the last in-`Play` score/alien metrics are preserved (`health=0`, `lives=0` on `game_over`).
- **Action Tokens (60 Hz):**
  - `"N"` -> no keys held
  - `"L"` -> `ArrowLeft` held
  - `"R"` -> `ArrowRight` held
  - `"S"` -> `Space` held (transitions `Start` -> `Play` on tick 0)
- Note: Upstream auto-fires player bullets every 300 ms and alien bullets every 200 ms once inside `Play`.
