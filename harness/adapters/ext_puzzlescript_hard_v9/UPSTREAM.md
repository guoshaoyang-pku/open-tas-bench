# Upstream Provenance: ext_puzzlescript_hard_v9

- **Upstream Repository:** https://github.com/increpare/PuzzleScript (`increpare/PuzzleScript`)
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Adapter Reused (read-only):** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Suite Design

`ext_puzzlescript_hard_v9` expands the hard late-level / final-stage PuzzleScript benchmark with **5 non-trivial upstream demo targets** having **zero `(demo_file, level_index)` overlap** against `ext_puzzlescript` (batches 1–5) and `ext_puzzlescript_hard{,_v2,_v3,_v4,_v5,_v6,_v7,_v8}` (verified programmatically against all prior `submissions/runs/ext_puzzlescript*.json`). All 5 games are non-realtime, turn-based, and winnable, executed in an isolated Node worker per level to prevent global engine state bleed across games.

Excluded candidates tested during selection:
- `src/demo/tiny treasure hunt.txt` (`level-13`): fails headless compile with upstream rule-loop error (`line 242 : Got caught looping lots in a rule group :O`).
- `src/demo/robotarm.txt` (`level-7`): times out during headless level initialization (`>5s`).
- `src/demo/collapse.txt` (`level-3`, `65x20`): valid turn-based game but `1,300`-cell state snapshots cause `bfs-budgeted-35k` to exceed 1 minute CPU time on a single level.

Three agents are evaluated on every level with double-run SHA-256 verification:

1. **`baseline-cyclic-sweep`**: deterministic 40-move cyclic sweep (`[right, down, left, up] x 10` for 4-dir levels; `[right, down, left, up, action] x 8` for 5-action levels).
2. **`bfs-budgeted-35k`**: strictly budgeted exact BFS (`maxNodes = 35,000`, `maxDepth = 150`). Unsolved levels are honestly recorded as `solved: false` with `termination_reason: "budget_exceeded"` and an empty action trace (`[]`).
3. **`wastar-w4-35k`**: strictly budgeted Weighted A* (`w = 4`, `maxNodes = 35,000`, `maxDepth = 150`) using a generic win-condition bitmask heuristic with Manhattan tie-breaking. Unsolved levels are honestly recorded as `solved: false` / `budget_exceeded` with an empty action trace (`[]`).

## Results Summary

- **`baseline-cyclic-sweep`:** **0/5** solved
- **`bfs-budgeted-35k`:** **1/5** solved, **4/5** `budget_exceeded`
- **`wastar-w4-35k`:** **1/5** solved, **4/5** `budget_exceeded`

| Game | Author | Demo File | Level | Grid | Actions | Win Condition | Baseline (40m) | BFS-35k | WA*(w=4)-35k | Best Moves |
|---|---|---|---:|---|---|---|---|---|---|---:|
| Cake Monsters (final stage 36/36) | Matt Rix | `src/demo/cakemonsters.txt` | `52` | `5x12` | 4-dir | `No Cake` | `unsolved` | `budget_exceeded` (35,000 / 72,605) | `budget_exceeded` (35,000 / 73,515) | — |
| MazezaM (final stage 30/30: The Beast) | Malcolm Tyrrell | `src/demo/mazezam.txt` | `59` | `16x9` | 4-dir | `All Player on Target` | `unsolved` | `budget_exceeded` (35,000 / 35,644) | `budget_exceeded` (35,000 / 35,642) | — |
| PUSH (20/20: Spinal Cannon) | lonebot - demake by rmmh | `src/demo/push.txt` | `39` | `11x11` | 4-dir | `no Idol` | `unsolved` | `budget_exceeded` (35,000 / 50,348) | `budget_exceeded` (35,000 / 50,861) | — |
| Cratopia (late stage) | CHz [v1] | `src/demo/cratopia.txt` | `14` | `13x9` | 5-act | `rule: player stationary on goal` | `unsolved` | `budget_exceeded` (35,000 / 65,055) | `budget_exceeded` (35,000 / 66,072) | — |
| Sokobond: The Demake (late stage) | Jonah Ostroff | `src/demo/sokobond demake.txt` | `24` | `9x8` | 4-dir | `No Orbital` | `unsolved` | `solved` (27,992 / 33,283) | `solved` (27,660 / 32,914) | 24 |

## Re-run

```bash
node harness/adapters/ext_puzzlescript_hard_v9/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Outputs

- `harness/adapters/ext_puzzlescript_hard_v9/summary.json`
- `harness/adapters/ext_puzzlescript_hard_v9/UPSTREAM.md`
- `submissions/runs/ext_puzzlescript_hard_v9_*.json` (15 replay files: 5 baseline + 5 budgeted BFS + 5 budgeted WA* w=4)
