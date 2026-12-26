# Upstream Metadata: `ext_py_nonograms_bbukaty`

- **Repository:** https://github.com/bbukaty/nonograms
- **Commit SHA:** `7b4f5ef2ebd84ec187f9290867e23b675b636822`
- **License:** MIT (`Copyright (c) 2023 Buck Bukaty`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3 (stdlib only, zero DOM/GUI dependencies)
- **Batch Screen:** External Repo Smoke Screen Batch 61 (`PASS_CORE`)
- **Vendored Files:** `upstream/solver.py`, `upstream/utils.py`
- **Adapter Integration:** Directly imports and executes upstream `solver.py` line-solving primitives (`set_up_tile_refs`, `init_block_domains`, `fill_xs`, `fill_domain_centers`, `identify_o_owners`, `anchor_domains_around_os`, `constrain_domains_within_xs`, `constrain_domains_via_neighbors`, `fill_no_domains_with_xs`).
- **Policies Compared:**
  - `baseline`: Upstream domain initialization + single-pass line propagation (no iterative fixed-point loop, no backtracking).
  - `tas`: Full upstream iterative line-solving to fixed point + deterministic exact line-domain propagation and backtracking search (try `'O'` then `'X'` on the first undecided cell) with full clue-invariant verification.
