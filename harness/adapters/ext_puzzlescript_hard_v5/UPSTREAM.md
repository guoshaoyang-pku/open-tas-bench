# Upstream Provenance: ext_puzzlescript_hard_v5

- **Upstream Repository:** https://github.com/increpare/PuzzleScript (`increpare/PuzzleScript`)
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Adapter Reused (read-only):** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Suite Design

`ext_puzzlescript_hard_v5` expands the hard / late-stage PuzzleScript benchmark with **6 distinct upstream demo games** not previously covered in `ext_puzzlescript` (batches 1–5) or `ext_puzzlescript_hard{,_v2,_v3,_v4}` (zero overlap across the 33 previously used demos). All 6 levels use pure 4-direction control (`up`, `left`, `down`, `right`, non-realtime) and run in an isolated Node worker per level to prevent global engine state bleed across games.

Two agents are evaluated on every level with double-run SHA-256 verification:

1. **`baseline-cyclic-sweep`**: deterministic cyclic sweep `[right, down, left, up] x 10` (40 moves).
2. **`bfs-budgeted-35k`**: strictly budgeted exact BFS (`maxNodes = 35,000`, `maxDepth = 150`, `actionSet = [0, 1, 2, 3]`). Unsolved levels are honestly recorded as `solved: false` with `termination_reason: "budget_exceeded"` and an empty action trace (no winning replay claimed).

## Results Summary

- **`baseline-cyclic-sweep`:** **0/6** solved
- **`bfs-budgeted-35k`:** **2/6** solved, **4/6** `budget_exceeded`

| Game | Author | Demo File | Level | Grid | Win Condition | Baseline (40m) | BFS-35k | Moves | Expanded / Visited |
|---|---|---|---:|---|---|---|---:|---:|---:|
| Heroes of Sokoban III: The Bard and The Druid | Jonah Ostroff | `src/demo/heroes_of_sokoban_3.txt` | `31` | `16x9` | `All Hero on Goal; All Goal on Hero` | `unsolved` | `solved` | 9 | 144 / 176 |
| Heroes of Sokoban II: Monsters | Jonah Ostroff | `src/demo/heroes_of_sokoban_2.txt` | `20` | `13x7` | `All Hero on Goal; All Goal on Hero` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 40,240 |
| Manic Ammo | David Eastman | `src/demo/manic_ammo.txt` | `20` | `11x7` | `All Player on Target` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 39,738 |
| Ponies Jumping Synchronously | vytah | `src/demo/ponies jumping synchronously.txt` | `21` | `23x8` | `some Player; all Exit on Player; no DeadPony` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 46,658 |
| The Legend of Zokoban | Joshua Minor | `src/demo/legend of zokoban.txt` | `0` | `36x14` | `All Player on Goal` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 139,999 |
| PUSH | lonebot - demake by rmmh | `src/demo/push.txt` | `1` | `11x11` | `no Idol` | `unsolved` | `solved` | 4 | 14 / 23 |

## Re-run

```bash
node harness/adapters/ext_puzzlescript_hard_v5/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Outputs

- `harness/adapters/ext_puzzlescript_hard_v5/summary.json`
- `submissions/runs/ext_puzzlescript_hard_v5_*.json` (12 replay files: 6 baseline + 6 budgeted BFS)
