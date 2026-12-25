# ext_py_tetris_for_laya

Deterministic Python 3.10 harness and TAS solver suite for [`fchange/tetris_for_laya`](https://github.com/fchange/tetris_for_laya) (Batch 39 #5, MIT license, commit `700826f4`).

## Game Rules & Determinism
- Standard 10x20 Tetris engine (`tetris_for_laya.game.TetrisGame`) with 7-bag piece randomizer powered by per-game `random.Random(seed)`.
- Line clear scoring: `(0, 40, 100, 300, 1200) * (level + 1)`, advancing 1 level every 10 lines cleared.
- No game rules are altered; `TetrisGame` is driven directly via `legal_landings()` / `placement_options()` / `apply_placement()`.
- Canonical action tokens are placement IDs (`"<kind>-r<rot>-x<x>-y<y>"`), e.g. `"I-r0-x3-y19"`.
- Fixed piece budget: `200` pieces (`standard_10x20_200p`).
- `determinism_hash` is the SHA-256 of the canonical JSON per-piece state trace (`pieces, score, lines, level, game_over, current, next, board_hash`).
- `actions_sha256` is the SHA-256 of the canonical JSON `actions` array.
- Every generated replay is double-run verified (`verified_double_run: true`).

## Solvers
- `baseline_naive_height`: Simple 1-ply greedy heuristic over `placement_options()` minimizing holes, max height, aggregate height, and bumpiness.
- `tas_dellacherie`: Classic Pierre Dellacherie / El-Tetris feature heuristic (landing height, cleared lines, row transitions, column transitions, buried holes, well sums).
- `tas_beam_tetris`: Deterministic portfolio comparing El-Tetris 2-ply (`current` + `next_kind`) lookahead, right-well Tetris builder 2-ply lookahead, and multi-weight beam search over exact cloned `TetrisGame` states (`_random.getstate()`/`setstate()`), selecting the highest `(score, lines, -game_over)`.

## Usage (on `pro5kvrdma2`)
```bash
nice -n 10 python3 cli.py --repo-path /tmp/open-tas-ext-batch39/fchange__tetris_for_laya --mode all --seeds 42 99 --out-dir /tmp/open-tas-ext-batch39/runs
nice -n 10 python3 cli.py --repo-path /tmp/open-tas-ext-batch39/fchange__tetris_for_laya --mode verify --verify-files /tmp/open-tas-ext-batch39/runs/ext_py_tetris_for_laya_*.json
```
