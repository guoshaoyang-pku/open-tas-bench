# Upstream Provenance: `ext_ts_akari`

- **Repository**: https://github.com/sen-ltd/akari
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Commit SHA**: `c058fd01993e5086b7d176c812c3d2588317e813`
- **Language / Runtime**: TypeScript (zero runtime dependencies), executed via Node.js v22.24.0 `--experimental-strip-types`
- **Core Modules Reused**:
  - `upstream/src/akari.ts` (`UNKNOWN`, `BULB`, `EMPTY`, `WALL`, `geom`, `initialState`, `isLit`, `propagate`, `isWin`, `isSolved`, `solveAll`, `solve`, `hasUniqueSolution`)
  - `upstream/src/puzzles.ts` (`PUZZLE_DEFS`, `buildPuzzle`)
- **Shim**: `ts_shim.mjs` registers a minimal Node ESM `resolve` hook for extensionless relative `.ts` imports (`./akari` -> `./akari.ts`).
- **DOM Isolation**: Upstream DOM code is isolated in `upstream/src/main.ts` and is never imported by the adapter.
