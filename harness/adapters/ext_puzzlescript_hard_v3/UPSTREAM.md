# Upstream Provenance: ext_puzzlescript_hard_v3

- **Upstream Repository:** https://github.com/increpare/PuzzleScript (`increpare/PuzzleScript`)
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Adapter Reused (read-only):** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Suite Design

`ext_puzzlescript_hard_v3` expands the hard / late-stage PuzzleScript benchmark with **6 distinct upstream demo games** not previously covered in `ext_puzzlescript` (batches 1–5), `ext_puzzlescript_hard`, or `ext_puzzlescript_hard_v2` (zero overlap across the 21 previously used demos). All 6 levels use pure 4-direction control (`up`, `left`, `down`, `right`, no `action` key, non-realtime) and run in an isolated Node worker per level to prevent global engine state bleed across games.

Two agents are evaluated on every level with double-run SHA-256 verification:

1. **`baseline-cyclic-sweep`**: deterministic cyclic sweep `[right, down, left, up] x 10` (40 moves).
2. **`bfs-budgeted-35k`**: strictly budgeted exact BFS (`maxNodes = 35,000`, `maxDepth = 150`, `actionSet = [0, 1, 2, 3]`). Unsolved levels are honestly recorded as `solved: false` with `termination_reason: "budget_exceeded"` and an empty action trace (no winning replay claimed).

## Results Summary

- **`baseline-cyclic-sweep`:** **0/6** solved
- **`bfs-budgeted-35k`:** **2/6** solved, **4/6** `budget_exceeded`

| Game | Author | Demo File | Level | Grid | Win Condition | Baseline (40m) | BFS-35k | Moves | Expanded / Visited |
|---|---|---|---:|---|---|---|---:|---:|---:|
| Smother | Team Borse | `src/demo/smother.txt` | `28` | `9x10` | `All PlayerWin on Exit; No Heart` | `unsolved` | `solved` | 44 | 2,367 / 2,410 |
| Kettle | increpare | `src/demo/kettle.txt` | `25` | `15x14` | `all target on Crate` | `unsolved` | `solved` | 8 | 4,066 / 15,591 |
| Drop Swap | Aaron Steed | `src/demo/dropswap.txt` | `14` | `9x12` | `No Marked; Some DropWallMarked` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 79,273 |
| Dungeon Janitor | Farbs | `src/demo/dungeon janitor.txt` | `9` | `20x15` | `ALL Player ON ExitOpen` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 106,157 |
| Notsnake | Terry Cavanagh | `src/demo/notsnake.txt` | `0` | `8x5` | `no Trail` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 78,023 |
| Sok7 | Kevin Cancienne | `src/demo/sok7.txt` | `0` | `14x9` | `No Disc` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 99,197 |

## Re-run

```bash
node harness/adapters/ext_puzzlescript_hard_v3/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Outputs

- `harness/adapters/ext_puzzlescript_hard_v3/summary.json`
- `submissions/runs/ext_puzzlescript_hard_v3_*.json` (12 replay files: 6 baseline + 6 budgeted BFS)
