# Upstream Provenance: ext_puzzlescript_hard_v6

- **Upstream Repository:** https://github.com/increpare/PuzzleScript (`increpare/PuzzleScript`)
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Adapter Reused (read-only):** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Suite Design

`ext_puzzlescript_hard_v6` expands the hard / late-stage PuzzleScript benchmark with **6 distinct upstream demo games** not previously covered in `ext_puzzlescript` (batches 1–5) or `ext_puzzlescript_hard{,_v2,_v3,_v4,_v5}` (zero overlap across the 37 previously used demos). All 6 games are non-realtime and deterministic (`random`-free), and run in an isolated Node worker per level to prevent global engine state bleed across games. Two levels use pure 4-direction control (`[0, 1, 2, 3]`) and four use 5-action control (`[0, 1, 2, 3, 4]`, adding `action` where the game mechanics require it, e.g., hero switching in `Heroes of Sokoban`).

Two agents are evaluated on every level with double-run SHA-256 verification:

1. **`baseline-cyclic-sweep`**: deterministic 40-move cyclic sweep (`[right, down, left, up] x 10` for 4-dir levels; `[right, down, left, up, action] x 8` for 5-action levels).
2. **`bfs-budgeted-35k`**: strictly budgeted exact BFS (`maxNodes = 35,000`, `maxDepth = 150`). Unsolved levels are honestly recorded as `solved: false` with `termination_reason: "budget_exceeded"` and an empty action trace (no winning replay claimed).

## Results Summary

- **`baseline-cyclic-sweep`:** **0/6** solved
- **`bfs-budgeted-35k`:** **2/6** solved, **4/6** `budget_exceeded`

| Game | Author | Demo File | Level | Grid | Actions | Win Condition | Baseline (40m) | BFS-35k | Moves | Expanded / Visited |
|---|---|---|---:|---|---|---|---|---|---:|---:|
| Take Heart Lass | Kevin Zuhn | `src/demo/take heart lass.txt` | `11` | `11x9` | 4-dir | `Some Player on Target` | `unsolved` | `solved` | 13 | 1,234 / 1,813 |
| LED Challenge | increpare | `src/demo/ledchallenge.txt` | `5` | `7x6` | 4-dir | `No Unlit; No Player_Dead` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 71,433 |
| Heroes of Sokoban | Jonah Ostroff | `src/demo/heroes_of_sokoban.txt` | `21` | `13x10` | 5-act | `All Hero on Goal; All Goal on Hero` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 38,324 |
| Cratopia | CHz [v1] | `src/demo/cratopia.txt` | `18` | `11x10` | 5-act | Custom rule win condition (all crates/targets satisfied) | `unsolved` | `budget_exceeded` | 0 | 35,000 / 53,842 |
| Atlas Shrank | James Noeckel | `src/demo/atlas shrank.txt` | `6` | `15x10` | 5-act | `all Exit on Player` | `unsolved` | `solved` | 40 | 4,284 / 4,741 |
| Bouncers | Tyler Glaiel | `src/demo/bouncers.txt` | `5` | `12x9` | 5-act | `no MovingBall` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 85,956 |

## Re-run

```bash
node harness/adapters/ext_puzzlescript_hard_v6/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Outputs

- `harness/adapters/ext_puzzlescript_hard_v6/summary.json`
- `submissions/runs/ext_puzzlescript_hard_v6_*.json` (12 replay files: 6 baseline + 6 budgeted BFS)
