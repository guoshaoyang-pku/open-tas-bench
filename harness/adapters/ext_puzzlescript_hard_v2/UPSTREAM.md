# Upstream Provenance: ext_puzzlescript_hard_v2

- **Upstream Repository:** https://github.com/increpare/PuzzleScript (`increpare/PuzzleScript`)
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Adapter Reused (read-only):** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Suite Design

`ext_puzzlescript_hard_v2` expands the hard / late-stage PuzzleScript benchmark with **6 distinct upstream demo games** not previously covered in `ext_puzzlescript` (batches 1–5) or `ext_puzzlescript_hard`. All 6 levels use pure 4-direction control (`up`, `left`, `down`, `right`, no `action` key) and run in an isolated Node worker per level to prevent global engine state bleed across games.

Two agents are evaluated on every level with double-run SHA-256 verification:

1. **`baseline-cyclic-sweep`**: deterministic cyclic sweep `[right, down, left, up] x 10` (40 moves).
2. **`bfs-budgeted-35k`**: strictly budgeted exact BFS (`maxNodes = 35,000`, `maxDepth = 150`, `actionSet = [0, 1, 2, 3]`). Unsolved levels are honestly recorded as `solved: false` with `termination_reason: "budget_exceeded"` and an empty action trace (no winning replay claimed).

## Results Summary

- **`baseline-cyclic-sweep`:** **0/6** solved
- **`bfs-budgeted-35k`:** **3/6** solved, **3/6** `budget_exceeded`

| Game | Author | Demo File | Level | Grid | Win Condition | Baseline (40m) | BFS-35k | Moves | Expanded / Visited |
|---|---|---|---:|---|---|---|---:|---:|---:|
| By Your Side | Alan Hazelden | `src/demo/byyourside.txt` | `8` | `20x15` | `all person on target` | `unsolved` | `solved` | 90 | 2,780 / 2,793 |
| Cake Monsters | Matt Rix | `src/demo/cakemonsters.txt` | `40` | `6x8` | `No Cake` | `unsolved` | `solved` | 23 | 6,348 / 7,578 |
| Sokobond: The Demake | Jonah Ostroff | `src/demo/sokobond demake.txt` | `28` | `7x8` | `No Orbital` | `unsolved` | `solved` | 23 | 28,231 / 32,890 |
| Zen Puzzle Garden | lexaloffle | `src/demo/zenpuzzlegarden.txt` | `9` | `12x12` | `no UnbrushedSand` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 61,488 |
| constellation z | increpare | `src/demo/constellationz.txt` | `10` | `14x26` | `some Player; all Player on Target; all Target on Player` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 47,257 |
| Sticky Candy Puzzle Saga | Alan Hazelden | `src/demo/stick_candy_puzzle_saga.txt` | `15` | `11x7` | `All Yellow on YellowTarget; All Red on RedTarget; All Blue on BlueTarget` | `unsolved` | `budget_exceeded` | 0 | 35,000 / 46,603 |

## Re-run

```bash
node harness/adapters/ext_puzzlescript_hard_v2/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Outputs

- `harness/adapters/ext_puzzlescript_hard_v2/summary.json`
- `submissions/runs/ext_puzzlescript_hard_v2_*.json` (12 replay files: 6 baseline + 6 budgeted BFS)
