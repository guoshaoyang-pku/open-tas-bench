# ext_js_universal_picross

Adapter for [`JulienMattiussi/universal-picross`](https://github.com/JulienMattiussi/universal-picross) (Batch 47 `PASS_CORE`).

- **Upstream commit**: `15739004aa9e4ccda23890d3f85844a9c12a7df1` (`15739004aa`)
- **License**: MIT (declared in upstream `README.md`; no separate `LICENSE` file in repo)
- **Engine ported**: `src/lib/clues.ts` -> `core/clues.mjs`, `src/lib/solver.ts` -> `core/solver.mjs`
- **Levels**: 8 curated real-world fixtures extracted verbatim from `src/lib/corpus/fixtures/` spanning 5x5 to 20x30 (all verified unique solution via `countSolutions`).
- **Agents**:
  - `baseline_line_logic`: pure DP line-logic propagation (`deduceWithStats()`, no backtracking) painted as horizontal row runs (`H r c1 c2`). Honestly fails (`solved: false`) when cells remain undecided (`djape_30x20`: 232 undecided cells).
  - `tas_csp_min_stroke`: exact line-logic + CSP backtracking (`solveWithStats()`) followed by Kőnig bipartite-matching minimum-stroke decomposition (`H r c1 c2` / `V c r1 r2`).
- **Metric**: `Zero-mistake stroke-optimal score (10000 - strokes when solved with 0 mistakes; higher is better)`.

## Benchmark (double-run verified on `pro5kvrdma2`, Node v22.24.0)

| Level | Size | Diff | Filled | Baseline (`line_logic`) | TAS (`csp_min_stroke`) | Delta |
|---|---|---|---:|---:|---:|---:|
| `pixel_5x5_tiny` | 5x5 | easy | 11 | 5 strokes (9995) | 4 strokes (9996) | -1 |
| `picross_05_393` | 5x5 | easy | 12 | 6 strokes (9994) | 4 strokes (9996) | -2 |
| `easy_picross_10x10` | 10x10 | easy | 53 | 18 strokes (9982) | 16 strokes (9984) | -2 |
| `photo_blurry_10x10` | 10x10 | medium | 38 | 23 strokes (9977) | 16 strokes (9984) | -7 |
| `clues_right_bottom_15x15` | 15x15 | medium | 107 | 25 strokes (9975) | 25 strokes (9975) | 0 |
| `photo_green_20x15` | 15x20 | hard | 116 | 64 strokes (9936) | 50 strokes (9950) | -14 |
| `cthulhu_20x20` | 20x20 | hard | 215 | 87 strokes (9913) | 59 strokes (9941) | -28 |
| `djape_30x20` | 20x30 | expert | 269 | FAIL (232 undecided, 0) | 93 strokes (9907) | SOLVED |
