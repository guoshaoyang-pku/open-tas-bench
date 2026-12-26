# Upstream Metadata: aduerig/burrus

- **Repository**: https://github.com/aduerig/burrus
- **Commit SHA**: `a8d6f84b6aaf882c34fe5bc62f26e7ee30d2915f`
- **License**: Unspecified (no `LICENSE` file, no license notice in `README.md` or source headers, and no license metadata found)
- **Language**: C++14 (with optional Python/TensorFlow self-play scripts not used here)
- **Batch**: Batch 65 `PASS_CORE`
- **Adapter ID**: `ext_cpp_aduerig_burrus`

## Core Integration

Compiles and links directly against unmodified upstream C++14 bitboard engine and player sources:
- `engine.cpp` / `engine.hpp` (bitboard move generation, push/pop stack, SWAR popcount scoring, terminal check)
- `player.cpp` / `player.hpp` (`Player`, `Minimax` alpha-beta search)

The TensorFlow/MPI neural-network training scripts (`cnn_resnet.py`, `python_model_communicator.py`, `communicator.cpp`, `train_serial.sh`) are bypassed cleanly so all benchmarks run deterministically on CPU with zero GPU usage.

## Agents Compared

Both agents play **Black** from 8 deterministic legal 2-ply Othello openings against the same deterministic **White** opponent (`Minimax(WHITE, &engine, 2)` — upstream alpha-beta depth 2, 3 plies):

- **`baseline`**: Upstream `Minimax(BLACK, &engine, 0)` — 1-ply greedy disc-flip maximizer.
- **`tas_solver`**: Upstream `Minimax(BLACK, Minimax(BLACK, &engine, 4)` — 5-plyengine, 6)` — 7-ply alpha-beta minimax solver (pure bitboard search).
