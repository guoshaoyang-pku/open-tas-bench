# Upstream: `taniarascia/sokoban`

- **Repository:** https://github.com/taniarascia/sokoban
- **Pinned Commit SHA:** `23ee71c46566506d85445130c78dfae2b6347792`
- **License:** MIT License (verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch4/sokoban`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `constants.js`
  - `utils.js`
  - `Sokoban.js`

## Determinism Contract

- All upstream game logic runs unmodified inside a fresh Node.js `vm` context per game instance (only ES module `import`/`export` syntax is stripped at load time so it executes without experimental flags).
- Zero RNG, zero wall-clock calls, zero timers (`Math.random` is disabled in the `vm` sandbox to assert non-use).
- `document`, `canvas`, and 2D context are minimal headless in-memory stubs capturing `fillText` calls (used only to cross-check upstream's `'A Winner is You!'` win branch in `render()`).
- Action tokens map directly to upstream `directions`:
  - `"U"` -> `directions.up`
  - `"D"` -> `directions.down`
  - `"L"` -> `directions.left`
  - `"R"` -> `directions.right`
- Upstream quirks preserved verbatim:
  - `movePlayerAndBoxes()` allows pushing multiple consecutive blocks in a row when the cell after the chain is traversible (`EMPTY` or `VOID`).
  - Win condition in `render()` checks `rowsWithVoid.length === 0 && rowsWithSuccess.length === 6` (7 targets across 6 rows in `levelOneMap`).
