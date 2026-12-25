# Upstream: braedonsaunders/parlour

- **Repo**: `https://github.com/braedonsaunders/parlour`
- **Commit**: `e0e38e96` (Batch 38, staged under `/tmp/open-tas-ext-batch37/braedonsaunders__parlour` on `pro5kvrdma2`)
- **License**: MIT
- **Engine**: TypeScript deterministic 23-card-game engine with `pure-rand` PRNG and canonical `stateHash` / `replaySession` verification.
- **Bundled subgames**: `@parlour/game-freecell`, `@parlour/game-klondike` (draw-1), `@parlour/game-cribbage` (2-seat vs fixed `cribbage-medium` opponent).
- **Bundle**: `core.mjs` (177.3 KB, esbuild ESM target `node22`, zero runtime dependencies, zero modifications to upstream game rules).
