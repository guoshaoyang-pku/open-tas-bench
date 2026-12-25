# CrazyFox04/Tetris-cpp Adapter (`ext_cpp_tetris_cpp`)

- **Repository**: https://github.com/CrazyFox04/Tetris-cpp
- **Commit SHA**: `2e0417a30dad4e40b36926da127acd29f64d144d`
- **License**: MIT (`LICENSE`, Copyright (c) 2024 Enzo Renard Julien Delcombel)
- **Language / Build**: C++20, Qt-free `src/model/` + `src/tools/`, compiled with `g++ -std=c++20 -O2 -Wall -Wextra`

## Deterministic Seeding (Zero Rule Changes)

Upstream source in `/tmp/open-tas-ext-batch31/tetris-cpp` is never modified. Build-time copies in `/tmp/open-tas-build-tetris-cpp/patched/` apply only two minimal RNG-seeding replacements:

1. `src/model/Bag.cpp` (`Bag::shuffle`): replace `static std::random_device rd; static std::mt19937 g(rd());` and `rd() % 4` with `std::mt19937 g(g_tetris_cpp_rng_seed)` and `g() % 4`.
2. `src/model/Board.cpp` (`Board::initialize`): replace `std::random_device rd; std::mt19937 gen(rd());` with `std::mt19937 gen(g_tetris_cpp_rng_seed ^ 0x9E3779B97F4A7C15ULL)`.

No wall-clock threads (`Game::launchAutoDown`, `Game::launchCountDown`) are started; the headless driver drives `Board` and `Bag` directly using the exact upstream `Game::getPoints` and `Game::updateScore` formulas and `Game::dropActiveTetromino` lock/line-clear semantics.

## Upstream Quirks Preserved

- `Bag::getNext()` refills with `possibleTetrominos` in fixed order `[I, O, T, S, Z, J, L]` without reshuffling after the initial shuffled 7-bag.
- `Game::updateScore()` checks `currentLevel * 10 <= currentLine + 10 * (startLevel - 1)` before adding `linesCleared`.
- `Game::getPoints(lines, dropDistance)`: `(40 * lines + dropDistance) * level` for 0-1 lines, `(100 * lines + dropDistance) * level` for 2, `(300 * lines + dropDistance) * level` for 3, and `(1200 + lines + dropDistance) * level` for 4+ (Tetris = `1204 * level` + drop).
- Actions are encoded as `D<down_pre>R<rot_cw>X<signed_dx>` followed by hard drop, avoiding the upstream `Board::rotateActiveTetromino` bug that leaves `occupied` cleared when a rotation throws.

## Reproduction

Run on `pro5kvrdma2` (`nice -n 10`, zero GPU):

```bash
nice -n 10 python3 /tmp/open-tas-build-tetris-cpp/run_and_verify.py
```

Both double-run SHA-256 determinism (`verified_double_run: true`) and independent `--replay` action execution (`replay_verified: true`) are verified for all 4 runs (`baseline_greedy_1ply` and `tas_2ply_well_v1` on `seed42` and `seed99`, horizon 1,000 pieces).
