# Upstream Source — `ext_cpp_nurikabe`

- **Repository:** https://github.com/microsoft/nurikabe
- **Commit SHA:** `b24ae1be6b3260beadbe4934d81c8b2a71b0985a`
- **Author:** Stephan T. Lavavej (Microsoft)
- **License:** MIT (`LICENSE` verified present)
- **Language / Standard:** C++17 (`g++ 11.4.0 -O2 -std=c++17`)
- **Determinism:** Upstream `Grid` seeds its internal `std::mt19937 m_prng` with fixed constant `1729`. Zero runtime randomness or clock input enters solver logic.

## Adapter Design

- `driver.cpp` wraps upstream `nurikabe.cpp` verbatim via `#include` (no upstream solver edits) and records every cell deduction in order as `B(x,y)` / `W(x,y)` actions plus the serialized final board state.
- `run_and_verify.py` executes every `(puzzle, solver_mode)` pair twice on `pro5kvrdma2` (`nice -n 10`, zero GPU, `/dev/shm/nurikabe_work` cleaned afterward), verifies 100% equality of `determinism_hash`, `actions_sha256`, and `state_sha256`, writes replays with `metric_label: "cells_solved_pct"` and `extra.solved = solved`, and emits `summary.json`.

## Curated 8-Puzzle Suite & Solvers

- **Tiers:** `tier1_10x10` (`wikipedia_easy`, `nikoli_2`), `tier1_10x9` (`wikipedia_hard`), `tier2_18x10` (`nikoli_4`, `nikoli_5`), `tier3_24x14` (`nikoli_7`, `nikoli_8`), `tier4_36x20` (`nikoli_9`).
- **Solvers:**
  - `baseline_prop_no_guess`: constraint propagation (`complete_island`, `single_liberty`, `dual_liberty`, `unreachable`, `potential_pool`, `contradiction`, `confinement`) with `guessing = false`. Solves **4/8** (mean **82.98%** cells solved); honestly records `CANNOT_PROCEED` on the 4 harder puzzles.
  - `tas_exact_solver`: full deterministic solver with `guessing = true` (`analyze_hypotheticals`). Solves **8/8** (mean **100.00%** cells solved).
