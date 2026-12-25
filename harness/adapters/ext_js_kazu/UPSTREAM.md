# ext_js_kazu — Upstream Metadata

- **Repository**: https://github.com/johnmorrisdotca/kazu
- **Package**: `@johnmorrisdotca/kazu` v2.4.2
- **Commit**: `e0127ded214cc68ff2ff3e4f541ab474a3161ec1` (`e0127de`)
- **License**: MIT (Copyright John Morris)
- **Runtime**: Zero runtime dependencies, pure TypeScript ESM imported natively under Node.js v22.24.0 (`--experimental-strip-types` default)
- **Selected Games (3 diverse families, 8 seeded puzzles)**:
  - **Akari** (`akari-entry.ts`): 3 puzzles (`5x5 easy`, `7x7 hard`, `7x7 extra-hard`) — action `B:<cell>`
  - **Slitherlink / Loop** (`loop-entry.ts`): 3 puzzles (`5x5 easy`, `5x5 hard`, `7x7 hard`) — action `E:<edge>`
  - **Kakuro / Cross Sums** (`cross-sums-entry.ts`): 2 puzzles (`5x5 easy`, `7x7 hard`) — action `D:<cell>:<digit>`
- **Benchmark Agents**:
  - `baseline_local_prop_v1`: Rule-only local constraint propagation (`logicCsp` depth 0, no supposition/backtracking) — **3/8 cleared**
  - `tas_exact_csp_bt_v1`: Exact constraint propagation + backtracking (`solveAkari` / `solveLoop` / `solveCrossSums`, `limit: 2` uniqueness proof) — **8/8 cleared**
- **Metric**: `Penalty-adjusted actions (moves + 10000 if unsolved, lower is better)` (`higher_is_better: false`), with `extra.solved` propagated as boolean.
- **Verification**: All builds, solvers, and strict double-run determinism checks (`determinism_hash`, `actions_sha256`, `state_sha256`) executed off-Mac on `pro5kvrdma2` (`nice -n 10`, CPU-only, `/dev/shm/kazu_work`, cleaned after transfer).
