# Upstream: `aymanbagabas/jsminesweeper`

- **Repository:** https://github.com/aymanbagabas/jsminesweeper
- **Pinned Commit SHA:** `27eb1d09cf6ca06f8a0a160b596a916056f13d44`
- **License:** MIT License (verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch8/jsminesweeper`
- **Core Files Loaded Unmodified (Node `vm`):**
  - `jsminesweeper.js` — HTML5 Canvas Minesweeper game logic and event handlers

## Determinism Contract

- Loads upstream `jsminesweeper.js` unmodified inside an isolated Node.js `vm.Context` with minimal deterministic canvas/DOM stubs (`document.getElementById`, 2D context no-op methods, `setInterval`/`clearInterval` mock, `alert` collector, silent `console`).
- RNG isolation: injects a sandboxed `Math` object whose `random()` method uses seeded `mulberry32(seed)`. Upstream never touches global `Math.random()` or wall-clock timers.
- Action tokens dispatch directly to upstream's `mousedown` canvas listener:
  - `"R:<row>:<col>"` -> left-click (`button: 0`) at cell `(col, row)` pixel center
  - `"F:<row>:<col>"` -> right-click (`button: 2`) at cell `(col, row)` pixel center
- Upstream coordinate convention: `mines[x][y]` where `x` is column (`0..width-1`) and `y` is row (`0..height-1`). Expert board uses `width=30, height=16, mines=99` (`480` cells, `381` safe cells).
- Upstream quirk: mine placement happens eagerly in `jsminesweeper(width, height, num)` **before** the first click (no first-click safety guarantee).
- Upstream quirk: win detection runs inside `setInterval(..., 1000)` calling `checkGame()`. After each move, the adapter checks `checkGame()` and triggers the captured interval callback once if all safe cells are revealed, avoiding wall-clock delays while running upstream's exact win path.
- Upstream quirk: when `end` becomes `true`, upstream `update()` flips `mines[i][j].isDown = true` across the entire board. The adapter tracks `preEndRevealedCount` and `explodedCell` at the moment of loss so canonical metrics remain accurate.
- State hashing serializes the complete canonical board state (`width`, `height`, `mines`, `status`, `end`, `win`, `numberofmines`, `moves`, `revealedCount`, `safeRevealedCount`, `flaggedCount`, `explodedCell`, per-cell `[x, y, isMine, isDown, isFlagged, weight]`) and hashes it with SHA-256.
- Solver fairness: `getPublicState(env)` strictly redacts `isMine` and hidden `weight` for unrevealed cells (`null`). The deductive solver reads only public state.
