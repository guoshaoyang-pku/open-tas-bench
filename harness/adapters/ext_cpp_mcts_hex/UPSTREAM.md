# Upstream Metadata: `ext_cpp_mcts_hex`

- **Upstream Repository:** `https://github.com/patrikasvanagas/MCTS-Hex-CPP14`
- **Commit SHA:** `d92ffadc73440b352d68553ee83caa933655fd1f` (short: `d92ffadc7344`)
- **Language:** C++14
- **License:** MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Copyright:** `Copyright (c) 2023 Patrikas Vanagas`
- **Genre:** Hex deterministic two-player connection board game (Blue connects top-to-bottom; Red connects left-to-right; 6-neighbor hex grid)
- **Batch Source:** `external_smoke_batch60.{json,md}` (`PASS_CORE`, rank 2)

## Adaptation Notes

- Links **unmodified** upstream `board.cpp` and `cell_state.cpp` directly with `g++ -std=c++14 -O2`.
- All actual game moves are validated via `Board::is_valid_move()`, applied via `Board::make_move()`, and checked for victory via authoritative `Board::check_winner()`.
- Upstream `mcts_agent.cpp` uses `std::random_device` and a wall-clock `std::chrono::high_resolution_clock` deadline, which is non-deterministic. Therefore `driver.cpp` implements deterministic, fixed-iteration, single-threaded UCT MCTS agents seeded via `std::mt19937_64` (with an exact matching Union-Find playout helper using the same 6 neighbor offsets `(-1,0), (-1,1), (0,1), (1,0), (1,-1), (0,-1)`).
- Evaluates 8 diverse deterministic Hex starting positions across board sizes 5×5, 6×6, 7×7, and 8×8 against a fixed deterministic Red opponent (`red_dijkstra_blocker`: immediate win check, immediate block check, then 0-1 BFS shortest-path connection minimizer with deterministic tie-breaking).
- Compares 2 Blue policies (16 verified runs total):
  - `baseline_mcts_low`: Seeded UCT MCTS, **20 iterations/move**, `C = 1.41421356`.
  - `tas_mcts_high`: Seeded UCT MCTS, **2500 iterations/move**, `C = 0.9`.
- Primary metric: `win_efficiency_score (win: 1000 - blue_moves, loss: -blue_moves)` (`higher_is_better: true`). `solved` is `true` strictly when `Board::check_winner() == Cell_state::Blue`.
