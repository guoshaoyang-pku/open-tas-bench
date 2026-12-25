# Upstream Provenance: ext_puzzlescript_hard_v7

- **Upstream Repository:** https://github.com/increpare/PuzzleScript (`increpare/PuzzleScript`)
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Adapter Reused (read-only):** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Suite Design

`ext_puzzlescript_hard_v7` expands the hard / final-stage PuzzleScript benchmark with **5 distinct upstream demo games** not previously covered in `ext_puzzlescript` (batches 1–5) or `ext_puzzlescript_hard{,_v2,_v3,_v4,_v5,_v6}` (verified zero duplicate `.txt` hits across all existing adapters and `submissions/runs/ext_puzzlescript*.json`). All 5 games are non-realtime and turn-based, run in an isolated Node worker per level to prevent global engine state bleed across games, and target each game's final unique playable stage.

Note on excluded candidates: `robotarm.txt` (level 7) exceeded practical single-level per-step rule-scan time during the 35k-node probe; `collapse.txt`, `coincounter.txt`, and `tiny treasure hunt.txt` threw inside the read-only adapter's `runReplay`/`getStateKey` helpers.

Two agents are evaluated on every level with double-run SHA-256 verification:

1. **`baseline-cyclic-sweep`**: deterministic 40-move cyclic sweep (`[right, down, left, up] x 10` for 4-dir levels; `[right, down, left, up, action] x 8` for 5-action levels).
2. **`bfs-budgeted-35k`**: strictly budgeted exact BFS (`maxNodes = 35,000`, `maxDepth = 150`). Unsolved levels are honestly recorded as `solved: false` with `termination_reason: "budget_exceeded"` and an empty action trace (no winning replay claimed).

## Results Summary

- **`baseline-cyclic-sweep`:** **0/5** solved
- **`bfs-budgeted-35k`:** **1/5** solved, **4/5** `budget_exceeded`

| Game | Author | Demo File | Level | Grid | Actions | Win Condition | Baseline (40m) | BFS-35k | Moves | Expanded / Visited |
|---|---|---|---:|---|---|---|---|---|---:|---:|
| It Dies In The Light | Christopher Wells | `src/demo/it dies in the light.txt` | `3` | `16x13` | 4-dir | `no Shadow` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 42,583 |
| MC Escher's Equestrian Armageddon | Anna Clarke | `src/demo/m c eschers armageddon.txt` | `3` | `43x20` | 5-act | `No Horse` | `unsolved` | `solved` | 141 | 1,922 / 1,949 |
| The Saga of the Candy Scroll | Jim Palmeri | `src/demo/the_saga_of_the_candy_scroll.txt` | `116` | `21x13` | 5-act | `No Candy; No Enemy` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 67,462 |
| ScriptCross | Dennis Au | `src/demo/scriptcross.txt` | `7` | `13x13` | 5-act | `All Target on Fill; All Fill on Target` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 94,277 |
| Tunnel Rat | James Noeckel | `src/demo/tunnel rat.txt` | `3` | `25x27` | 5-act | `all exit on player` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 110,907 |

## Re-run

```bash
node harness/adapters/ext_puzzlescript_hard_v7/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Outputs

- `harness/adapters/ext_puzzlescript_hard_v7/summary.json`
- `submissions/runs/ext_puzzlescript_hard_v7_*.json` (10 replay files: 5 baseline + 5 budgeted BFS)
