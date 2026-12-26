# Upstream Source: boardgamers/take6

- **Repository:** https://github.com/boardgamers/take6
- **License:** MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Commit SHA:** `1c51a9cc1602b263bae71308dad9e380d6ee07a5` (`1c51a9cc1602`)
- **Engine Subset:** `engine/index.ts` and `engine/src/{available-moves,card,engine,gamestate,log,move,utils}.ts` copied unmodified into `upstream/engine/`.
- **Zero-DOM:** All 46 DOM hits in the upstream repo live in viewer packages; `engine/` is pure TypeScript ESM with zero DOM references.
- **Determinism & Shims:**
  - `ts_shim.mjs` registers a Node v22 ESM loader hook (`--experimental-transform-types`) mapping relative `.js` imports inside `upstream/engine/` to `.ts`, and resolving `seedrandom` and `lodash/{isEqual,sumBy,cloneDeep}.js` to local pure-JS shims in `shims/`.
  - Upstream `moveAI()` (which calls `Math.random()`) is never invoked; Player 0 and all opponents use deterministic policies and `setup()` receives explicit string seeds.
  - Note: Upstream `utils.ts` calls `seedrandom.alea(seed)` and sorts numeric keys lexicographically (`Array.prototype.sort()`), preserved faithfully for engine compatibility.
