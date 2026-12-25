# Upstream Provenance: ext_puzzlescript_hard_v8

- **Upstream Repository:** https://github.com/increpare/PuzzleScript (`increpare/PuzzleScript`)
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Adapter Reused (read-only):** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Suite Design

`ext_puzzlescript_hard_v8` expands the hard / final-stage PuzzleScript benchmark with **5 distinct upstream demo games** not previously covered in `ext_puzzlescript` (batches 1–5) or `ext_puzzlescript_hard{,_v2,_v3,_v4,_v5,_v6,_v7}` (verified zero duplicate `.txt` hits across all existing adapters and `submissions/runs/ext_puzzlescript*.json`). All 5 games are non-realtime, turn-based, and winnable, run in an isolated Node worker per level to prevent global engine state bleed across games; multi-level games target their final unique playable stage (`slidings.txt` `level-21`, skipping message block `level-0`).

Note on excluded unused candidates in `src/demo/`: `diesinthelight.txt` is a duplicate title (`It Dies In The Light`) of `it dies in the light.txt` already in `ext_puzzlescript_hard_v7`; `cute train.txt` and `threes.txt` have neither `WINCONDITIONS` nor rule-triggered `win` statements; `chaos wizard.txt` and `easyenigma.txt` use `realtime_interval 0.2`; and engine test fixtures (`blank.txt`, `actiontest.txt`, `rigid_*.txt`, `sokoban_basic_*.txt`, etc.) are non-game demos.

Two agents are evaluated on every level with double-run SHA-256 verification:

1. **`baseline-cyclic-sweep`**: deterministic 40-move cyclic sweep (`[right, down, left, up] x 10` for 4-dir levels; `[right, down, left, up, action] x 8` for 5-action levels).
2. **`bfs-budgeted-35k`**: strictly budgeted exact BFS (`maxNodes = 35,000`, `maxDepth = 150`). Unsolved levels are honestly recorded as `solved: false` with `termination_reason: "budget_exceeded"` and an empty action trace (no winning replay claimed).

## Results Summary

- **`baseline-cyclic-sweep`:** **0/5** solved
- **`bfs-budgeted-35k`:** **2/5** solved, **3/5** `budget_exceeded`

| Game | Author | Demo File | Level | Grid | Actions | Win Condition | Baseline (40m) | BFS-35k | Moves | Expanded / Visited |
|---|---|---|---:|---|---|---|---|---|---:|---:|
| The closet and the castle | HeskHwis and Holly Hatter | `src/demo/castlecloset.txt` | `0` | `24x16` | 5-act | `rule: [ Action Player \| Car ] -> sfx4 win` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 38,823 |
| Puzzles | increpare | `src/demo/puzzles.txt` | `0` | `9x16` | 4-dir | `All Player on RedEndPoint` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 58,179 |
| Cliched River Puzzle | Weeble | `src/demo/riverpuzzle.txt` | `0` | `15x7` | 5-act | `rule: [ RightB Platform Rabbit ] [ RightB Platform Fox ] [ RightB Platform Carrot ] -> win` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 175,001 |
| Slidings | Alain Brobecker | `src/demo/slidings.txt` | `21` | `8x5` | 5-act | `All Player on Target` | `unsolved` | `solved` | 17 | 2,827 / 2,943 |
| Multi-word Dictionary Game | Sarah Northway | `src/demo/wordgame.txt` | `0` | `9x7` | 4-dir | `Some Won` | `unsolved` | `solved` | 14 | 15,876 / 26,618 |

## Re-run

```bash
node harness/adapters/ext_puzzlescript_hard_v8/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Outputs

- `harness/adapters/ext_puzzlescript_hard_v8/summary.json`
- `submissions/runs/ext_puzzlescript_hard_v8_*.json` (10 replay files: 5 baseline + 5 budgeted BFS)
