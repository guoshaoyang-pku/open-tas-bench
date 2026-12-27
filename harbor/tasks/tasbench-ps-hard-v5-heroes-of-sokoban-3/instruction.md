# PuzzleScript: Heroes of Sokoban III: The Bard and The Druid (final playable stage, heroes_of_sokoban_3.txt) (level-31)

Solve Heroes of Sokoban III: The Bard and The Druid (final playable stage, heroes_of_sokoban_3.txt) (`level-31`, PuzzleScript level index 31; reference solves in 9 moves) via deterministic headless PuzzleScript replay.

## Spec
- **Task / Game**: `tasbench-ps-hard-v5-heroes-of-sokoban-3` | `ext-ps-hard-v5-heroes-of-sokoban-3` / `level-31` (PuzzleScript level index `31`, seed `42`)
- **Engine & Script**: `/opt/tasbench/harbor/runtime/vendor/puzzlescript/src/demo/heroes_of_sokoban_3.txt` via shared `/opt/tasbench/harbor/runtime/puzzlescript_replay.mjs` (MIT, `tasbench-base:latest`; read-only)
- **Metric**: `moves (lower is better; solved=1)`; `solved == true` required (else reward `0.0`)
- **Baseline / Target**: score `0.0` (`40` moves, `baseline-cyclic-sweep`) -> score `1` (`9` moves)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext-ps-hard-v5-heroes-of-sokoban-3","level_id":"level-31","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of integer PuzzleScript input codes (0=up, 1=left, 2=down, 3=right).

## Verification
- Double-run deterministic replay in two fresh Node.js processes; mismatches, unsolved states, illegal action codes, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_puzzlescript.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
