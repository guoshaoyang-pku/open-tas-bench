# Upstream Source: `mpmamaci/rump-and-jun`

- **Repository:** `https://github.com/mpmamaci/rump-and-jun`
- **License:** MIT
- **Pinned Commit SHA:** `d16250c6489511bda475c81ae230c880dd2462fb`
- **Genre:** Fixed-60 Hz endless runner / platformer (37 chunks verified via `node tools/check-chunks.mjs`)
- **Runtime Dependencies:** Zero (`package.json` has only `esbuild` as devDependency)
- **PRNG / Clock:** Mulberry32 (`src/core/random.js`), fixed `STEP = 1 / 60`, zero `Date.now` repo-wide.
- **Headless Adapter Strategy:**
  - Zero modifications to upstream source files.
  - Imports `src/game.js`, `src/physics.js`, `src/config.js`, `src/input.js`, and `src/world/world.js` directly via Node ESM.
  - Provides an in-memory `localStorage` polyfill for `src/storage/*.js` and a `MemoryStore` for leaderboard calls.
  - Seeds `Math.random` with a deterministic Mulberry32 stream (`seed ^ 0x9e3779b9`) so enemy animation/jumper timers, powerup phases, and particles are 100% reproducible, while also seeding `randomSeed()` so `game.seed === seed`.
  - If the optional Fox Tic-Tac-Toe death-rescue minigame triggers (`game.state === "fox"`), the adapter records it honestly as a death (`deaths = 1`, `fox_triggered = true`) with zero RNG rescue.
- **Double-Run Verification:** Every saved replay JSON is re-executed twice from scratch inside an unmodified `Game` instance (no snapshotting) and verified to produce identical per-tick trajectory SHA-256 hashes and final metrics.
