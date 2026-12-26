# Upstream Source: kz04px/cutegames

- **Repository:** https://github.com/kz04px/cutegames
- **Commit:** `409ac9fb8a374bda65c99454e2c02002bf0b1c3d`
- **License:** MIT (`UPSTREAM_LICENSE`, verbatim copy of `LICENSE`)
- **Language:** C++20
- **Selected Game:** Ataxx (`src/games/ataxx.hpp`, `AtaxxGame`), strictly non-Snake and 100% deterministic.
- **Pinned Upstream Game Library:** https://github.com/kz04px/libataxx @ `4226c26dd11a1f74be708882ece6fd9dc96c767b` (MIT, referenced via `FetchContent` in `CMakeLists.txt`)
- **Headless Build Shim:** Compiles `driver.cpp` directly with `cutegames/src/games/ataxx.hpp`, `cutegames/src/games/game.hpp`, `cutegames/src/engine/engine.hpp`, and `libataxx/src/*.cpp` using `g++ -std=c++20 -O2`, bypassing the `CLI11`/`nlohmann_json`/`termcolor` CLI wrapper in `src/main.cpp`.
- **Opening Scenarios:** First 8 symmetric tournament FENs from `res/openings/ataxx/tournament.txt`.
- **Agents:**
  - `baseline` (`baseline_first_legal_cpp20`): plays the lexicographically first legal UAI move as Black (`x`).
  - `tas_solver` (`tas_alphabeta_d3_cpp20`): plays deterministic depth-3 negamax alpha-beta search as Black (`x`) with piece differential, capture/clone move ordering, mobility, and center/edge heuristics.
  - Fixed opponent (White / `o`): deterministic 1-ply material-maximizing greedy player with lexicographical UAI tie-break.
