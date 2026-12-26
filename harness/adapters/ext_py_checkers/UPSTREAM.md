# Upstream Attribution — `ext_py_checkers`

- **Repository**: `aryanap07/Checkers` (https://github.com/aryanap07/Checkers)
- **Commit SHA**: `fa3e1c4987683617d92db5c149312e962066f03c`
- **License**: MIT (`upstream/LICENSE`, Copyright (c) 2026 Aryan Patel)
- **Upstream Smoke / Perft**: Pure Python 3.10.12 stdlib, zero DOM, zero wall-clock calls in search (`engine/minimax.py` uses deterministic `random.Random(2024)` for Zobrist hashing; `engine/perft.py` uses `time.perf_counter()` only for CLI timing). Verified `perft(1)=7`, `perft(2)=49`, `perft(3)=302` on `pro5kvrdma2`.
- **Engine**: Unmodified upstream Python 3 `engine` package (`upstream/engine/{board,constants,evaluation,game,generator,minimax,move,perft,piece,rules,search,utils,validator}.py`).
- **Metric**: `win_margin_score (win: 200+15*margin-plies, draw: 15*margin, loss: -200+15*margin+plies)` (`higher_is_better: true`)
- **Fixed Opponent**: `fixed_opp_d2` (unmodified upstream `engine.minimax.best_move(game, depth=2, table={})`)
- **Policies**:
  - Baseline: `baseline_greedy_d1` (unmodified upstream `engine.minimax.best_move(game, depth=1, table={})`)
  - TAS Engine: `tas_id_alphabeta` (deterministic iterative-deepening negamax alpha-beta with Zobrist transposition table, TT-move/promotion/capture ordering, center-king & passed-man eval + mobility tie-break; `max_depth=6`, `node_budget=25000`)
- **Verification**: All 16 replays (8 curated diverse positions × 2 policies) were verified step-by-step against unmodified upstream `engine.game.Game` and double-run verified for identical `determinism_hash`, `actions_sha256`, and `state_sha256` on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/checkers_work` cleaned afterward). Top-level `solved` is propagated into `extra.solved` on every replay.
- **Results**: Baseline 0W / 1D / 7L (avg score -229.75, 0/8 cleared); TAS 4W / 4D / 0L (avg score +134.38, 4/8 cleared).
