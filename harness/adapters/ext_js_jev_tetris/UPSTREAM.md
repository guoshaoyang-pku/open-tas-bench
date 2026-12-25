# ext_js_jev_tetris — Upstream Source

- **Repo**: `pinebit/jev-tetris`
- **Branch**: `main`
- **Commit SHA**: `7cc68d54d9f6a2047f1838b6ef4c10c70c64d4c3`
- **License**: MIT
- **Core Module**: `public/game.js` (pure ESM, zero DOM, injectable RNG 7-bag via `createBag(random)`)
- **Upstream Tests**: 11/11 `node --test` passing (`test/game.test.js`, `test/candidates.test.js`)
- **Adapter**: Fixed-`dt` 60 Hz deterministic wrapper driving `public/game.js` directly with mulberry32 seeded PRNG, exact gravity intervals (`max(4, 48 - (level - 1) * 4)` ticks), and guideline scoring (`[0, 100, 300, 500, 800] * level + 2 * hardDropDist + 1 * softDrop`).
