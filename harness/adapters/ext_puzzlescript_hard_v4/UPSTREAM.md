# Upstream Provenance: ext_puzzlescript_hard_v4

- **Upstream Repository:** https://github.com/increpare/PuzzleScript (`increpare/PuzzleScript`)
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Adapter Reused (read-only):** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Suite Design

`ext_puzzlescript_hard_v4` expands the hard / late-stage PuzzleScript benchmark with **6 distinct upstream demo games** not previously covered in `ext_puzzlescript` (batches 1–5), `ext_puzzlescript_hard`, `ext_puzzlescript_hard_v2`, or `ext_puzzlescript_hard_v3` (zero overlap across the 27 previously used demos). All 6 levels use pure 4-direction control (`up`, `left`, `down`, `right`, non-realtime) and run in an isolated Node worker per level to prevent global engine state bleed across games.

Two agents are evaluated on every level with double-run SHA-256 verification:

1. **`baseline-cyclic-sweep`**: deterministic cyclic sweep `[right, down, left, up] x 10` (40 moves).
2. **`bfs-budgeted-35k`**: strictly budgeted exact BFS (`maxNodes = 35,000`, `maxDepth = 150`, `actionSet = [0, 1, 2, 3]`). Unsolved levels are honestly recorded as `solved: false` with `termination_reason: "budget_exceeded"` and an empty action trace (no winning replay claimed).

## Results Summary

- **`baseline-cyclic-sweep`:** **1/6** solved
- **`bfs-budgeted-35k`:** **3/6** solved, **3/6** `budget_exceeded`

| Game | Author | Demo File | Level | Grid | Win Condition | Baseline (40m) | BFS-35k | Moves | Expanded / Visited |
|---|---|---|---:|---|---|---|---:|---:|---:|
| Gobble Rush! | Mark Richardson | `src/demo/gobble_rush.txt` | `19` | `11x7` | `some Exit on Player; no Alert; no Move` | `unsolved` | `solved` | 17 | 1,861 / 2,518 |
| neko puzzle | lexaloffle | `src/demo/nekopuzzle.txt` | `19` | `8x7` | `no Fruit` | `solved` (18m) | `solved` | 9 | 22 / 25 |
| Lime Rick | Tommi Tuovinen | `src/demo/limerick.txt` | `19` | `19x15` | `some player on exit` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 59,463 |
| Colour Chained | Dennis Au | `src/demo/color chained.txt` | `14` | `10x10` | `No Piece; No Pop` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 95,553 |
| Memories Of Castlemouse | Wayne Myers | `src/demo/castlemouse.txt` | `17` | `19x14` | `No MovingMouse; No Mouse` | `unsolved` | `solved` | 2 | 2 / 8 |
| Des Poseidons Dreizack | Stephen Lavelle | `src/demo/dreizack.txt` | `5` | `23x15` | `all player on endhand` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 37,744 |

## Re-run

```bash
node harness/adapters/ext_puzzlescript_hard_v4/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Outputs

- `harness/adapters/ext_puzzlescript_hard_v4/summary.json`
- `submissions/runs/ext_puzzlescript_hard_v4_*.json` (12 replay files: 6 baseline + 6 budgeted BFS)
