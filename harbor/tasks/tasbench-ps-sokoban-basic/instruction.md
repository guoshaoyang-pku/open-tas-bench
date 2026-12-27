# PuzzleScript: Simple Block Pushing Game (sokoban_basic.txt) (level-0)

Solve Simple Block Pushing Game (sokoban_basic.txt) (`level-0`, PuzzleScript level index 0; reference solves in 33 moves) via deterministic headless PuzzleScript replay.

## Spec
- **Task / Game**: `tasbench-ps-sokoban-basic` | `ext-puzzlescript-sokoban-basic` / `level-0` (PuzzleScript level index `0`, seed `42`)
- **Engine & Script**: `/opt/tasbench/harbor/runtime/vendor/puzzlescript/src/demo/sokoban_basic.txt` via shared `/opt/tasbench/harbor/runtime/puzzlescript_replay.mjs` (MIT, `tasbench-base:latest`; read-only)
- **Metric**: `moves (lower is better; solved=1)`; `solved == true` required (else reward `0.0`)
- **Baseline / Target**: score `0.0` (`40` moves, `baseline-cyclic-sweep`) -> score `1` (`33` moves)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext-puzzlescript-sokoban-basic","level_id":"level-0","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of integer PuzzleScript input codes (0=up, 1=left, 2=down, 3=right).

## Verification
- Double-run deterministic replay in two fresh Node.js processes; mismatches, unsolved states, illegal action codes, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_puzzlescript.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
