# Upstream Metadata — `ext_cpp_pascalpons_connect4`

- **Repository:** `https://github.com/PascalPons/connect4`
- **Commit SHA:** `d6ba50d8aaf2308c769d9bf2abd42d90f34baf41`
- **License:** AGPL-3.0 (verbatim copy in `UPSTREAM_LICENSE`)
- **Language / Toolchain:** C++11 (`g++ 11.4.0`, `-O2`)
- **Batch 64 Smoke Status:** `PASS_CORE` (adapter `ext_cpp_pascalpons_connect4`)

## Deterministic Adaptation Notes

Upstream `PascalPons/connect4` provides a purely deterministic 7×6 bitboard Connect 4 engine (`Position.hpp`) and exact alpha-beta negamax solver with transposition table and move ordering (`Solver.hpp`, `Solver.cpp`, `MoveSorter.hpp`, `TranspositionTable.hpp`, `OpeningBook.hpp`).

- Zero randomness or wall-clock dependencies exist in the core solver.
- No optional `7x6.book` opening book is required; `driver.cpp` invokes `Solver::reset()` before each match so every run starts with an empty transposition table and zero node count.
- `main.cpp` and `generator.cpp` are excluded from linking; `driver.cpp` provides the headless 7×6 match runner comparing:
  - Baseline: `c4_baseline_greedy_1ply` (takes immediate wins, blocks forced threats, otherwise maximizes 1-ply `moveScore` with left-to-right tiebreak)
  - TAS Solver: `c4_tas_exact_solver` (upstream `Solver::analyze(P, false)` selecting the highest exact negamax score, breaking ties by center preference `{3, 4, 2, 5, 1, 6, 0}`)
- Both policies play as Player 1 (`X`) from 8 diverse midgame positions against a fixed deterministic tactical opponent (`opp_tactical_1ply`).
