# ext_js_pencil_puzzle_bench

Adapter for [`approximatelabs/pencil-puzzle-bench`](https://github.com/approximatelabs/pencil-puzzle-bench) (Batch 56 `PASS_CORE`).

- **Upstream commit**: `518012b082873f4d1691e320d2de00a0b896dafa` (`518012b08287`)
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Engine vendored**: `ppbench/vendor/pzprjs/dist/js/{pzpr.js,list.js,pzpr-variety/}` (306 puzzle types, 0 DOM / 0 npm deps)
- **Levels**: 8 curated instances across 8 distinct `pzpr.js` puzzle types extracted verbatim from `ppbench/vendor/pzprjs/dist/js/pzpr-samples/*.js`: `nurikabe`, `slither`, `lightup` (Akari), `shikaku`, `heyawake`, `mashu`, `tapa`, `kakuro`.
- **Agents**:
  - `baseline_local_deduction`: pure local single-step forced deduction (no backtracking, no global connectivity pruning). Honestly fails (`solved: false`) on all 8 instances, recording partial progress and native `pzpr.js` `lastcode`.
  - `tas_csp_mrv`: deterministic constraint propagation + MRV backtracking emitting canonical `pzpr.js` `mouse`/`key` input sequences verified via native `p.check(true)` (`complete === true && lastcode === null`).
- **Metric**: `Verified solve score (10000 - actions when pzpr.js check().complete is true; higher is better)`.

## Benchmark (double-run verified on `pro5kvrdma2`, Node v22.24.0)

| Level | Type | Size | Baseline (`baseline_local_deduction`) | TAS (`tas_csp_mrv`) | Nodes / Guesses / Prop |
|---|---|---|---:|---:|---:|
| `nurikabe_5x5` | `nurikabe` | 5x5 | FAIL (`csDivide`, 6 actions, 0) | PASS (14 actions, 9986) | 4 / 3 / 9 |
| `slither_5x5` | `slither` | 5x5 | FAIL (`brNoLine`, 0 actions, 0) | PASS (30 actions, 9970) | 47 / 25 / 114 |
| `lightup_6x6` | `lightup` | 6x6 | FAIL (`ceDark`, 7 actions, 0) | PASS (8 actions, 9992) | 1 / 0 / 5 |
| `shikaku_6x6` | `shikaku` | 6x6 | FAIL (`bkNumGe2`, 0 actions, 0) | PASS (26 actions, 9974) | 14 / 8 / 18 |
| `heyawake_6x6` | `heyawake` | 6x6 | FAIL (`brNoShade`, 0 actions, 0) | PASS (11 actions, 9989) | 27 / 17 / 38 |
| `mashu_6x6` | `mashu` | 6x6 | FAIL (`mashuOnLine`, 18 actions, 0) | PASS (30 actions, 9970) | 13 / 6 / 37 |
| `tapa_5x5` | `tapa` | 5x5 | FAIL (`ceTapaNe`, 8 actions, 0) | PASS (16 actions, 9984) | 10 / 6 / 14 |
| `kakuro_5x5` | `kakuro` | 5x5 | FAIL (`ceNoNum`, 0 actions, 0) | PASS (16 actions, 9984) | 8 / 6 / 14 |
