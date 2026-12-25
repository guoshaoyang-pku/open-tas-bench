# Upstream Attribution — `ext_py_connect4`

- **Repository**: `RenaudGaudron/connect-4-game-engine` (https://github.com/RenaudGaudron/connect-4-game-engine)
- **Commit SHA**: `f631fcfc9f00d2194833986837ce81d07ee78b9e`
- **License**: MIT (`upstream/LICENSE`, Copyright 2025 Renaud Gaudron)
- **Upstream Tests**: 6 test files discovered in `upstream/tests/` (pytest not installed on remote host)
- **Engine**: Pure Python 3 stdlib (`upstream/src/connect4_engine/{board,history,minimax,engine,cli}.py`, unmodified; zero RNG or clock calls)
- **Metric**: `win_speed_score (win: 100-plies, draw: 0, loss: plies-100)` (`higher_is_better: true`)
- **Fixed Opponent**: Unmodified upstream `Connect4Engine(depth=3)`
- **Policies**:
  - Baseline: `baseline_shallow_greedy` (unmodified upstream `Connect4Engine(depth=1)`)
  - TAS Engine: `tas_id_alphabeta` (deterministic 64-bit bitboard iterative-deepening alpha-beta search with transposition table and center-first / TT-move ordering; `max_depth=8`, `node_budget=120000`)
- **Verification**: All 16 replays (8 curated diverse opening positions x 2 policies) were executed and step-by-step verified against unmodified upstream `history.parse_history` and `board.detect_winner`, and double-run verified for identical `determinism_hash`, `actions_sha256`, and `state_sha256` on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/connect4_work` cleaned afterward).
