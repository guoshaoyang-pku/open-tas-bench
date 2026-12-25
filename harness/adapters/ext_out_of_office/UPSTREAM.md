# Upstream: `js13kGames/out-of-office`

- **Repository:** https://github.com/js13kGames/out-of-office
- **Pinned Commit SHA:** `85075a690e4096dbb7cdd37fc8fbe76ad53d6835`
- **License:** Apache-2.0 (verified in `LICENSE` and `package.json`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch7/out-of-office`
- **Core Files Loaded Unmodified in Node `vm` (in sorted `src/*.js` order, matching `tools/build.js`):**
  - `src/00_boot.js`
  - `src/10_core.js`
  - `src/12_font.js`
  - `src/14_audio.js`
  - `src/16_music.js`
  - `src/20_data.js`
  - `src/30_state.js`
  - `src/40_sprites.js`
  - `src/50_meadow.js`
  - `src/60_input.js`
  - `src/70_player.js`
  - `src/72_bullets.js`
  - `src/74_enemies.js`
  - `src/76_wells.js`
  - `src/80_draw.js`
  - `src/82_screens.js`
  - `src/90_loop.js`

## Determinism Contract

- All upstream JS files listed above run unmodified inside a fresh Node.js `vm` context per episode (no build step, no `roadroller`, no `node-canvas` dependency required).
- The upstream codebase contains zero calls to `Math.random()`, `Date.now()`, or `performance.now()`. All randomness flows exclusively through its built-in Lehmer PRNG (`src/10_core.js`):
  ```js
  let seed = 7;
  const rs = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  ```
- Before calling `newGame()`, the adapter sets `seed` (default `42`) and `dif` (default `1` = normal) and leaves `lit = 0` so Web Audio is never instantiated or queried.
- `window.requestAnimationFrame` is stubbed to a no-op; simulation advances strictly by one manual `tick()` call per `step(action)` (60 Hz fixed logical tick rate).
- `document`, `window`, virtual 2D canvases (`cv`, glow/minimap canvases), `localStorage` (in-memory object), and event registration are minimal headless stubs.
- Per-tick action encoding:
  - `"N"` -> no movement, no fire, no blink (baseline noop)
  - `"P:<0|1|2>"` -> select perk card index `sel` and invoke `take()` while `st === 'perk'`
  - `"<keys>@<mx>,<my>"` -> e.g. `"W,D,F@180,92"` where `<keys>` is a comma-separated subset of `W`, `A`, `S`, `D` (movement), `F` (fire), `B` (blink), and `mx,my` are integer screen-space aim coordinates.
