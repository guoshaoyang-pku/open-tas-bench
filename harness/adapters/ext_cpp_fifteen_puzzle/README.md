# `ext_cpp_fifteen_puzzle`

Adapter for [`calincru/15-Puzzle`](https://github.com/calincru/15-Puzzle) (MIT, commit `1628b41a4c55932b25d1f40a200ab813c1bbb302`, C++17).

## Upstream Findings & Shim Notes

- Wraps `Puzzle15::Board` directly (`src/Board.cc`) rather than `src/TestClient.cc`.
- Real upstream issues discovered during integration:
  1. `src/TestClient.cc` calls `assert(initialBoard->isGoal())` before invoking the solver.
  2. `src/Solver.cc` is an unimplemented stub (`isSolvable()` returns `false`, `moves()` returns `-1`, `solution()` returns an empty `Queue`).
  3. `Board::manhattan()` and `Board::hamming()` do not skip the blank tile (`0`), and `hamming()` counts matching tiles rather than misplaced tiles.
  4. `include/Queue.h` line 38 initializes `queueArray(new T[size])` using uninitialized member `size` instead of parameter `capacity` (UB). Fixed cleanly without editing upstream via `include_shim/Queue.h` passed with `-Iinclude_shim`.

## Action Encoding & Verification

- Canonical blank-tile moves: `U`, `D`, `L`, `R` (matching `Puzzle15::Board::neighbours()`).
- Goal state: `[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,0]`.
- Every generated replay is:
  1. Run **twice** in C++ (`verified_double_run: true`) with exact field-for-field match.
  2. Replayed step-by-step through upstream `Puzzle15::Board::neighbours()` and verified with `Board::isGoal()`.
  3. Independently replayed in Python inside `run_and_verify.py` to verify `actions_sha256`, `state_sha256`, and `determinism_hash`.

## Build & Run (CPU-offloaded on `pro5kvrdma2`)

```bash
nice -n 10 g++ -O2 -std=c++17 -Wall -Wextra \
  -Iinclude_shim -Iupstream/src -Iupstream/include \
  harness.cpp upstream/src/Board.cc upstream/src/Solver.cc \
  -o harness_bin

nice -n 10 python3 run_and_verify.py \
  --bin ./harness_bin \
  --out-dir ./runs
```

## Benchmark Summary (8 Curated Boards, `moves_to_solve`, lower is better)

| Level | Difficulty | `h_mlc` | Baseline Greedy (moves) | Exact IDA* (moves) | Baseline Nodes | IDA* Nodes | IDA* ms |
|---|---|---:|---:|---:|---:|---:|---:|
| `easy_10` | easy | 10 | 10 | **10** | 11 | 22 | 0.01 |
| `easy_16` | easy | 10 | 22 | **16** | 68 | 442 | 0.06 |
| `medium_28` | medium | 26 | 88 | **28** | 1,144 | 405 | 0.06 |
| `medium_30` | medium | 20 | 74 | **30** | 2,249 | 18,426 | 1.98 |
| `hard_40` | hard | 30 | 152 | **40** | 5,751 | 146,218 | 14.37 |
| `hard_46` | hard | 32 | 158 | **46** | 2,626 | 1,903,424 | 186.70 |
| `expert_48` | expert | 38 | 162 | **48** | 3,675 | 230,947 | 21.15 |
| `expert_52` | expert | 40 | 190 | **52** | 2,627 | 15,633,635 | 1,487.21 |
