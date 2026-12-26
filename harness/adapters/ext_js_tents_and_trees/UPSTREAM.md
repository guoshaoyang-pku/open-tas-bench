# Upstream Provenance: `g2384/tents-and-trees-puzzle-solver`

- **Repository**: https://github.com/g2384/tents-and-trees-puzzle-solver
- **License**: MIT (`UPSTREAM_LICENSE`)
- **Commit SHA**: `5bc0fb61bdf878e93dc1a13b93377bc4590ab929`
- **Adapter ID**: `ext_js_tents_and_trees`
- **Core file**: `upstream/solver.js` (verbatim copy, 0 DOM dependencies, 0 `Math.random`, 0 `Date.now`).
- **Exports used via VM shim**: `Cell`, `CellType`, `solve2`, `RemoveZeroColumnRow`, `excludeLand`, `PlaceExplicitTents`, `SetGrassAroundTent`, `PlaceTentNextToIsolatedTree`, `PlaceDeducedTents`, `ExcludeFullyFilledLine`, `ExcludeDiagonallyJointCell`, `ExcludeCornerCell`, `ExcludeImpossibleCell`, `RemoveAssociatedTreesAndTents`, `CopySetCells`, `DeepCopyMap`, `DeepCopyArray`, `checkIsValid`, `checkIsSolved`.
- **Determinism shim**: Loaded inside Node `vm.createContext()` with zero external runtime dependencies.
- **Policies**:
  - `baseline_local_forced`: Clean local forced-cell deduction only (marks zero rows/cols, marks open land with no adjacent tree, fills lines where remaining unknowns equal remaining tents, marks grass around tents and satisfied lines). Stops cleanly if no local rule applies.
  - `tas_upstream_mrv`: Runs the full upstream `solver.js` deductive propagation pipeline (`RemoveAssociatedTreesAndTents`, `excludeLand`, `PlaceExplicitTents`, `PlaceTentNextToIsolatedTree`, `PlaceDeducedTents`, `ExcludeFullyFilledLine`, `ExcludeDiagonallyJointCell`, `ExcludeCornerCell`, `ExcludeImpossibleCell`) to fixpoint, paired with deterministic MRV backtracking and exact bipartite tree-to-tent matching verification.
- **Puzzle suite**: 8 diverse deterministic Tents and Trees puzzles frozen in `puzzles.json` (`5x5` ×2, `6x6` ×1, `7x7` ×1, `8x8` ×2, `9x9` ×1, `10x10` ×1).
