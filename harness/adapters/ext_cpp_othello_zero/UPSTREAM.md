# Upstream: HaccerKat/Othello-Zero

- **Adapter ID**: `ext_cpp_othello_zero`
- **Repository**: https://github.com/HaccerKat/Othello-Zero
- **Commit SHA**: `8a22698d366e1c05f25cf0b6adf863c8b0062bd4` (`8a22698d366e`)
- **License**: MIT (`LICENSE`, Copyright (c) 2025 Peng Bai)
- **Batch / Smoke Status**: Batch 54 `PASS_CORE`
- **Language / Toolchain**: C++20 (`g++ 11.4.0 -std=c++20 -O2 -Wall -Wextra`), zero CMake required

## Engine Integration

`harness.cpp` links directly against the unmodified upstream C++20 engine sources:
- `engine/board.cpp`
- `engine/nnue.cpp` (with embedded `engine/weights/nnue_{weights,biases}.inc`, 42k-parameter int16 quantized NNUE distilled from AlphaZero MCTS)
- `engine/search.cpp` (iterative-deepening alpha-beta search)

Determinism is achieved by passing `max_depth` with `response_time = 1e9` to upstream `get_best_move(&board, 1e9, max_depth, false)` so wall-clock cutoffs are never triggered.

## Benchmark Setup

- **8 curated positions** across opening, midgame, late midgame, and endgame (`opening_standard` plus 7 positions from upstream `engine/tests/data/positions.txt`).
- **Fixed deterministic opponent**: `ab_d2` (upstream iterative-deepening alpha-beta, `max_depth=2`).
- **Policies compared** (agent plays the position's starting side to move):
  - `greedy_disc` — baseline immediate disc-count maximizer (ties broken deterministically in row-major order).
  - `tas_id_ab_d4` — upstream iterative-deepening alpha-beta, `max_depth=4`.
- **Metric**: `disc_diff (agent - opponent)` (`higher_is_better: true`). `solved` is `true` iff the game terminates and `disc_diff > 0` (propagated into `extra.solved`). Draws and losses are preserved honestly.

## Reproducing

On a Linux/macOS host with `g++` (C++20) and Python 3:

```bash
g++ -std=c++20 -O2 -Wall -Wextra -I <Othello-Zero>/engine \
  harness.cpp \
  <Othello-Zero>/engine/board.cpp \
  <Othello-Zero>/engine/nnue.cpp \
  <Othello-Zero>/engine/search.cpp \
  -o othello_zero_harness

python3 run_and_verify.py \
  --bin ./othello_zero_harness \
  --out-dir ../../submissions/runs \
  --summary-out ./summary.json
```
