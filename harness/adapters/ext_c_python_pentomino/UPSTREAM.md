# Upstream Metadata — `ext_c_python_pentomino`

- **Repository**: https://github.com/benhoyt/python-pentomino
- **Commit SHA**: `af1e78b5b6c5bd39ed84d716700bb47688ae28b3` (`af1e78b5b6c5`)
- **Language**: C + Python
- **License**: MIT (`LICENSE.txt`, copied verbatim to `UPSTREAM_LICENSE`)
- **Genre**: Pentomino exact tiling puzzle solver (12 free pentominoes, 60 cells)
- **Determinism**: Zero DOM, zero `random`/`rand`, zero wall-clock inside solver core.

## Adaptation Notes

`pentomino_bench.c` reads the exact 63 oriented piece definitions parsed directly from upstream `pentomino.py`'s `ORIENTATIONS` decision tree string (`f, i, l, n, p, t, u, v, w, x, y, z`).

Two deterministic solver policies are evaluated across 8 diverse 60-cell tiling puzzles:

1. **`baseline_naive_backtrack`**: Row-major first-empty-cell backtracking in upstream `ORIENTATIONS` order with a fixed deterministic node budget (`max_nodes`). No MRV ordering and no isolated-hole mod-5 pruning. Records honest `solved: false` with `termination_reason: "budget_exceeded"` when the node budget is exhausted.
2. **`tas_mrv_bitmask_dlx`**: 64-bit bitmask exact-cover solver with Minimum Remaining Values (MRV) cell selection and connected-component mod-5 pruning over the exact same upstream piece set.

Every solved tiling is independently verified in Python for exact 60-cell coverage, zero overlaps, zero hole/border violations, and canonical free-pentomino shape identity.
