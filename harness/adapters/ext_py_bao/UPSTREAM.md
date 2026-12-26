# Upstream Attribution — `ext_py_bao`

- **Repository**: `drwjkirkpatrick-web/bao-la-kiswahili` (https://github.com/drwjkirkpatrick-web/bao-la-kiswahili)
- **Commit SHA**: `8a8a55b32908dd2135e9083e00552e1f3f1ac4ff`
- **License**: MIT (`upstream/LICENSE`, Copyright (c) 2026 bao-la-kiswahili contributors)
- **Upstream Smoke**: Batch 55 `PASS_CORE` — pure stdlib Python 3.10.12 (0 DOM, 24 `random.*` only in optional AI/sim helpers); `GameState`, `get_valid_moves`, `execute_move` run headlessly and deterministically.
- **Engine**: Unmodified upstream Python 3 `bao` package (`upstream/bao/`).
- **Metric**: `win_margin_score (win: 200+8*margin-plies, draw: 8*margin, loss: -200+8*margin+plies)` (`higher_is_better: true`)
- **Fixed Opponent**: `fixed_opp_minimax_d2` (unmodified upstream `bao.ai.minimax.MinimaxAI(depth=2, use_iterative_deepening=False)`)
- **Policies**:
  - Baseline: `baseline_greedy_capture` (unmodified upstream `bao.ai.greedy_captures.GreedyCaptureAI()`)
  - TAS Engine: `tas_id_alphabeta` (deterministic iterative-deepening negamax alpha-beta with transposition table keyed on board + hands + phase + turn + nyumba + takasia, TT-move/capture/center ordering, material/inner-row/danger/capture/nyumba/marker evaluation; `max_depth=6`, `node_budget=18000`, zero wall-clock cutoff)
- **Note on Upstream Sowing Loop**: Upstream `bao/engine.py` has no `max_laps` guard on relay sowing `while current_seeds > 0:` loops; `upstream/` is kept unmodified and all 8 curated setups were verified free of sowing cycles.
- **Verification**: All 16 replays (8 curated diverse positions × 2 policies) were verified step-by-step against unmodified upstream `bao.engine` and double-run verified for identical `determinism_hash`, `actions_sha256`, and `state_sha256` on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/bao_work` cleaned afterward: `REMOTE_CLEANED_OK=yes`). Top-level `solved` is propagated into `extra.solved` on every replay. Honest losses are preserved.
- **Results**: Baseline 0W / 0D / 8L (avg score -374.5, 0/8 cleared); TAS 7W / 0D / 1L (avg score +228.38, 7/8 cleared).
