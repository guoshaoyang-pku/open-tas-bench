# Upstream Provenance: `ext_cpp_eyad_connect4`

- **Repository**: `https://github.com/Eyad1-dev/connect4-ai`
- **Commit**: `c5dc644290c6412caece361e89bb57988bbe22d0`
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language / Standard**: C++17 (`g++ 11.4.0`, zero GPU)
- **Game**: Connect Four (7x6 board, iterative-deepening alpha-beta search with Zobrist transposition table)

## Build & Shim Notes

- Upstream files compiled unmodified: `src/ai.cpp`, `src/board.cpp`, `src/wincheck.cpp`.
- `driver.cpp` links with `-Wl,--wrap=time` returning fixed epoch `1700000000` so upstream `initZobrist()` seeds `srand()` deterministically across double runs without editing `src/ai.cpp`.
- Upstream `std::cout` progress logs (`[ID]` / `[TT]`) inside `getBestMove()` are silenced via `rdbuf()` redirection so `driver.cpp` emits a single JSON line to stdout.
- Agents (Player 1 / `R`) vs fixed opponent (Player 2 / `Y`, upstream `getBestMove` at `opp_depth=2`):
  - `baseline`: `baseline_alphabeta_d1` (`depth=1`)
  - `tas_solver`: `tas_alphabeta_d6` (`depth=6`, upstream "Medium" preset)
- Metric: `agent_outcome_score` (`+1` win, `0` draw, `-1` loss; `higher_is_better: true`; `solved: true` iff Player 1 wins).
- Actions: 0-indexed column numbers `0..6` for every ply played (including opening plies).
