# Upstream Provenance: `MobinaAfsharii/kakuro`

- **Repository**: https://github.com/MobinaAfsharii/kakuro
- **Commit SHA**: `220c77127cbdccbcb00b39b1deca487e0f995f06`
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: Python (stdlib only)
- **Batch Status**: Batch 68 `PASS_WITH_SHIM`

## Upstream Primitives Reused

- `kakuro.board.Board` — parses `right|down` text grids, counts run spaces, links intersecting clue runs via `Neighbor` objects, and computes initial combinations.
- `kakuro.board.Neighbor` — links down clues to intersecting right clues with relative cell offsets.
- `kakuro.node.Node` — represents each grid cell/clue node and provides `combination(space, value)` for valid distinct-digit run decompositions.

## Shim Notes

1. Upstream `Node.remove_non_intersection()` computes a global union of digits across an entire clue run instead of matching at the exact intersecting cell offsets `(x, y)`, and `Board.optimize(depth=3)` performs only 3 non-backtracking passes without enforcing full constraint consistency or finding a complete grid assignment.
2. This adapter reuses upstream `Board`, `Neighbor`, and `Node` directly to parse every puzzle and construct the clue-run constraint graph, while implementing:
   - `baseline_naive_backtracking`: bounded row-major backtracking without constraint propagation or MRV (`node_budget = 25000`).
   - `tas_cp_mrv_solver`: exact constraint-propagation (arc/tuple consistency across intersecting runs) + MRV backtracking solver, verified by an independent Kakuro constraint checker.
3. Upstream `tests.py` contains 2 puzzles (`TEST3`, `TEST7`); 6 additional uniquely structured Kakuro puzzles (`4x4` through `8x8`) are included to provide 8 diverse puzzles across easy, medium, and hard tiers.
