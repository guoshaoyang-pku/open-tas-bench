# Upstream: `kereszteszsolt/clear-field`

- **Repository:** https://github.com/kereszteszsolt/clear-field
- **Pinned Commit SHA:** `edd9b1a4d2144e4f626f76995b7e27ad8b761635`
- **License:** MIT License (verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch7/clear-field`
- **Core Files Loaded Unmodified (CommonJS):**
  - `js/game.js` — exports `{ Game, STATUS }` directly via `module.exports`

## Determinism Contract

- Uses upstream's CommonJS `{ Game, STATUS }` export unmodified (zero DOM stubs, zero patching).
- RNG dependency injection: passes a seeded `mulberry32(seed)` PRNG via `new Game({ rows, columns, mines, random })`. Upstream never calls `Math.random()`, `Date.now()`, or timers when `random` is injected.
- Action tokens map directly to upstream `Game` methods:
  - `"R:<row>:<col>"` -> `game.reveal(row * columns + col)`
  - `"F:<row>:<col>"` -> `game.toggleFlag(row * columns + col)`
- Note: upstream `placeMines(safeIndex)` runs lazily on the first `reveal(index)` call, guaranteeing the first clicked cell (and its 8 neighbors on sparse boards) is safe.
- State hashing serializes the complete canonical board state (`rows`, `columns`, `mines`, `status`, `minesPlaced`, per-cell `isMine`, `isRevealed`, `isFlagged`, `isExploded`, `isWrongFlag`, `adjacentMines`) and hashes it with SHA-256.
- Solver fairness: `getPublicState(env)` redacts `isMine` and hidden `adjacentMines` for unrevealed cells; the deductive solver only reads public state.
