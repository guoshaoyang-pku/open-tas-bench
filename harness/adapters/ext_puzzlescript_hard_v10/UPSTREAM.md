# ext_puzzlescript_hard_v10

Hard late-level PuzzleScript benchmark suite reusing `harness/adapters/ext_puzzlescript/adapter.mjs` (read-only) against unmodified upstream `increpare/PuzzleScript` at pinned commit `8abf7da0ba8a5d183751933387fb23f2be890999` (MIT).

## Zero-Overlap & Replacement Notes

All 6 `(demo_file, level_index)` pairs are verified absent from `ext_puzzlescript` (`b1`–`b5`) and `ext_puzzlescript_hard` (`v1`–`v9`). Five initially suggested level indices hit non-playable/message screens (`Cannot read properties of undefined (reading 'buffer')`) in isolated workers and were replaced with adjacent playable late levels from the same upstream demo files:

| Target | Status | Selected | Demo File | Level |
|---|---|---|---|---|
| `candy_scroll_l30` | Replaced (non-playable/message) | `candy_scroll_l31` | `src/demo/the_saga_of_the_candy_scroll.txt` | 31 |
| `midas_l15` | Kept as requested | `midas_l15` | `src/demo/midas.txt` | 15 |
| `manic_ammo_l15` | Replaced (non-playable/message) | `manic_ammo_l16` | `src/demo/manic_ammo.txt` | 16 |
| `take_heart_lass_l12` | Replaced (non-playable/message) | `take_heart_lass_l15` | `src/demo/take heart lass.txt` | 15 |
| `byyourside_l10` | Replaced (non-playable/message) | `byyourside_l7` | `src/demo/byyourside.txt` | 7 |
| `limerick_l10` | Replaced (non-playable/message) | `limerick_l15` | `src/demo/limerick.txt` | 15 |

## Evaluation Protocol

- Isolated Node.js worker subprocess per level (prevents global PuzzleScript VM state leakage across demos).
- `baseline-cyclic-sweep`: deterministic 40-move cyclic sweep.
- `bfs-budgeted-35k`: strict BFS capped at 35,000 expanded nodes and depth 150. Unsolved runs honestly record `solved: false`, `termination_reason: budget_exceeded`, and empty `actions: []`.
- Every run is double-run verified for identical `determinism_hash`, `final_state_hash`, `won`, and `movesTaken`.

## Reproduce

```bash
node harness/adapters/ext_puzzlescript_hard_v10/run_and_verify.mjs
python3 scripts/validate_submission.py submissions/runs/ext_puzzlescript_hard_v10_*.json
```
