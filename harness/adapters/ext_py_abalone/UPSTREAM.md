# Upstream Attribution — `ext_py_abalone`

- **Repository**: `Scriptim/Abalone-BoAI` (https://github.com/Scriptim/Abalone-BoAI)
- **Commit SHA**: `08aff8dc280cce804a5c922dead8cc68cddf517d`
- **License**: MIT (`upstream/LICENSE.md`, Copyright 2020 Scriptim)
- **Upstream Tests**: 10/10 `unittest` cases pass in 0.038s on `pro5kvrdma2` (Python 3.10.12)
- **Engine**: Unmodified upstream Python 3 `abalone` package (`upstream/abalone/{enums,game,utils,run_game,abstract_player,human_player,random_player}.py`); zero RNG, clock, or DOM calls in core logic
- **Metric**: `win_margin_score (win: 200+10*margin-plies, draw: 10*margin, loss: -200+10*margin+plies)` (`higher_is_better: true`)
- **Fixed Opponent**: `fixed_opp_d2` (deterministic negamax alpha-beta at depth 2 with material + center evaluation)
- **Policies**:
  - Baseline: `baseline_greedy_d1` (deterministic depth-1 greedy eval)
  - TAS Engine: `tas_id_alphabeta` (deterministic iterative-deepening negamax alpha-beta with Zobrist transposition table, center/cohesion/rim-danger eval, and sumito-first move ordering; `max_depth=4`, `node_budget=15000`)
- **Verification**: Move-generator parity verified 100% (8/8 positions) against unmodified upstream `Game.generate_legal_moves()`. All 16 replays (8 curated diverse positions × 2 policies) were verified step-by-step against unmodified upstream `abalone.game.Game` and double-run verified for identical `determinism_hash`, `actions_sha256`, and `state_sha256` on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/abalone_work` cleaned afterward).
- **Results**: Baseline 1W / 6D / 1L (1/8 cleared); TAS 5W / 3D / 0L (5/8 cleared).
