# Upstream Provenance: `braedonsaunders/parlour`

- **Repository**: https://github.com/braedonsaunders/parlour
- **Commit**: `e0e38e961f096116d3875d7c19802c8e4fb5f49d` (`e0e38e961f09`)
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim)
- **Language**: TypeScript (Node.js v22 native type-stripping via `ts_shim.mjs`)
- **Adapted Package**: `packages/game-freecell` + `packages/engine` (zero DOM, zero `Date.now()` / `Math.random()` inside cores)
- **Shim**:
  - `ts_shim.mjs`: ESM module resolve hook mapping `@parlour/engine` to `upstream/packages/engine/src/index.ts`, `pure-rand` to `pure_rand_shim.mjs`, and resolving extensionless relative `.ts` imports.
  - `pure_rand_shim.mjs`: Pure-JS, zero-dependency deterministic `xoroshiro128+` + rejection-sampled `unsafeUniformIntDistribution` matching `pure-rand` v7 exports used by `packages/engine/src/rng.ts`.
- **Policies**:
  - `baseline_greedy_v1`: Greedy legal-move policy using `legalMovesFor` / `sessionApply` with foundation priority, cycle avoidance, and column-exposure heuristic (move budget 200).
  - `tas_solver_bestfirst_v1`: Upstream `solveFreecell` best-first search with canonical column-sorted transposition table and safe autoplay (node budget 500,000, max depth 500), replayed move-by-move through `sessionApply`.
