# UPSTREAM: Eyad1-dev/connect4-ai

- **Upstream Repository**: https://github.com/Eyad1-dev/connect4-ai
- **License**: MIT (`LICENSE`, Copyright (c) 2026 Eyad ELGebaly)
- **Pinned Commit**: `c5dc644290c6412caece361e89bb57988bbe22d0` (`c5dc644`)
- **Language / Standard**: C++17 (Minimax + Alpha-Beta Pruning + Iterative Deepening + Zobrist Transposition Table)
- **Upstream Checkout**: `/tmp/open-tas-ext-connect4/connect4-ai` (unmodified)
- **Built Binary**: `harness/adapters/ext_cpp_connect4_ai/bin/connect4_bench`

## Build Command

```bash
cd harness/adapters/ext_cpp_connect4_ai
clang++ -std=c++17 -O3 -Wall -Wextra -DZOBRIST_SEED=42u \
  -I/tmp/open-tas-ext-connect4/connect4-ai/src \
  driver.cpp ai_det.cpp \
  /tmp/open-tas-ext-connect4/connect4-ai/src/board.cpp \
  /tmp/open-tas-ext-connect4/connect4-ai/src/wincheck.cpp \
  -o bin/connect4_bench
```

Built cleanly with 0 errors and 0 warnings (`Apple clang version 15.0.0`, `arm64-apple-darwin25.5.0`).

## Minimal Determinism Patch (`ai_det.cpp`)

The upstream checkout is kept completely unmodified. `harness/adapters/ext_cpp_connect4_ai/ai_det.cpp` is a copy of `src/ai.cpp` with a single-line change in `initZobrist()` to replace wall-clock seeding with a compile-time deterministic seed (`ZOBRIST_SEED`, default `42u`):

```diff
-    srand((unsigned)time(nullptr));
+#ifndef ZOBRIST_SEED
+#define ZOBRIST_SEED 42u
+#endif
+    srand((unsigned)(ZOBRIST_SEED));
```

## Runtime Notes & Upstream Findings

1. **Effective Search Depth (`maxDepth + 1` plies)**: In `src/ai.cpp`, `getBestMove()` applies each candidate root move and then invokes `minimax(copy, depth, INT_MIN, INT_MAX, false, ...)`, so nominal depth `d` searches `d + 1` plies total.
2. **Relative Zobrist Hashing**: `currentHash` starts at `0` in `initZobrist()` and is XORed incrementally around moves in `getBestMove()` and `minimax()` rather than recomputed from existing discs. Because `ttTable.clear()` runs at the start of every `getBestMove()` call, hashes remain self-consistent within each move search.
3. **10 Tactical Puzzles**: Includes all 6 upstream cases from `src/test.cpp` (`testCase1`–`testCase6`) plus 4 additional tactical Connect Four positions (vertical win-in-1, descending diagonal win-in-1, block horizontal 3-in-a-row, prevent open-3 fork).
4. **Baselines**:
   - `random`: deterministic `std::mt19937` uniform valid-column selection (seeds `42`, `100`, `2026`, both colors).
   - `greedy`: 1-ply immediate win, else immediate block, else maximum window-heuristic evaluation with center-column tie-break.
5. **Replay Verification**: `run_and_verify.py` executes every benchmark twice, strips non-deterministic wall-clock timing (`ai_elapsed_ms` / `elapsed_ms`), and checks identical SHA-256 digests before writing canonical replays to `submissions/runs/ext_cpp_connect4_ai_*.json` and `harness/adapters/ext_cpp_connect4_ai/summary.json`.
