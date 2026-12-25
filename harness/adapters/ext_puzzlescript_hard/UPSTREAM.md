# Upstream Provenance: ext_puzzlescript_hard

- **Upstream Repository:** https://github.com/increpare/PuzzleScript (`increpare/PuzzleScript`)
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Adapter Reused (read-only):** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Suite Design

`ext_puzzlescript_hard` is a hard / late-stage stress suite selecting the **final playable stage** from 6 distinct upstream PuzzleScript demo games. None of the 6 games use the `action` key (pure 4-direction control: `up`, `left`, `down`, `right`).

Two agents are evaluated on every level with double-run SHA-256 verification:

1. **`baseline-cyclic-sweep`**: deterministic cyclic sweep `[right, down, left, up] x 10` (40 moves).
2. **`bfs-budgeted-25k`**: strictly budgeted exact BFS (`maxNodes = 25,000`, `maxDepth = 120`, `actionSet = [0, 1, 2, 3]`). Unsolved levels are honestly recorded as `solved: false` with `termination_reason: "budget_exceeded"` and empty action trace (no winning replay claimed).

## Results Summary

- **`baseline-cyclic-sweep`:** **0/6** solved
- **`bfs-budgeted-25k`:** **2/6** solved, **4/6** `budget_exceeded`

| Game | Demo File | Level | Grid | Win Condition | Baseline (40m) | BFS-25k | Moves | Expanded / Visited |
|---|---|---:|---|---|---|---:|---:|---:|
| Microban | `src/demo/microban.txt` | `19` | `11x8` | `all Target on Crate` | `unsolved` | `solved` | 89 | 6,393 / 6,404 |
| Octat | `src/demo/octat.txt` | `15` | `9x5` | `some Player on target` | `unsolved` | `solved` | 38 | 16,010 / 21,050 |
| 2D Whale World | `src/demo/whaleworld.txt` | `15` | `11x11` | `no Whale` | `unsolved` | `budget_exceeded` | 0 | 25,000 / 31,360 |
| Midas | `src/demo/midas.txt` | `29` | `21x14` | `some Love` | `unsolved` | `budget_exceeded` | 0 | 25,000 / 45,837 |
| MazezaM | `src/demo/mazezam.txt` | `59` | `16x9` | `All Player on Target` | `unsolved` | `budget_exceeded` | 0 | 25,000 / 25,468 |
| Take Heart Lass | `src/demo/take heart lass.txt` | `23` | `18x11` | `Some Player on Target` | `unsolved` | `budget_exceeded` | 0 | 25,000 / 35,595 |

## Re-run

```bash
node harness/adapters/ext_puzzlescript_hard/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Outputs

- `harness/adapters/ext_puzzlescript_hard/summary.json`
- `submissions/runs/ext_ps_hard_*.json` (12 replay files: 6 baseline + 6 budgeted BFS)
