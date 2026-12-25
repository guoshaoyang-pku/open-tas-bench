# UPSTREAM: jonthysell/MzingaCpp

- **Upstream Repository**: https://github.com/jonthysell/MzingaCpp
- **License**: MIT (`LICENSE.md`, Copyright (c) 2020-2022 Jon Thysell)
- **Pinned Commit**: `badd1d0c29a5260e20455eb20278d4bf1c934b5f` (`badd1d0`)
- **Version**: `0.9.8` (`CMakeLists.txt`)
- **Language / Standard**: C++17 (Universal Hive Protocol engine; Base + Mosquito + Ladybug + Pillbug)
- **Zero-RNG / Zero-Clock**: Confirmed deterministic core (`0` RNG/clock calls in upstream sources).

## Build Command (offloaded to `pro5kvrdma2`, `g++ 11.4.0`, `nice -n 10`, zero GPU)

```bash
nice -n 10 g++ -O2 -std=c++17 -Wall -Wextra -DVERSION_STR=\"0.9.8\" \
  -IMzingaCpp/include \
  driver.cpp \
  MzingaCpp/src/Board.cpp \
  MzingaCpp/src/Enums.cpp \
  MzingaCpp/src/Move.cpp \
  MzingaCpp/src/Position.cpp \
  -o mzinga_bench
```

Zero modifications were made to any upstream `MzingaCpp` file. `driver.cpp` compiles with zero warnings and wraps `MzingaCpp::Board` directly with a synchronized `EvalState` mirror for O(1) Queen-surround evaluation.

## Curated Scenarios & Benchmark Protocol

Six scenarios across `Base`, `Base+M`, `Base+LP`, and `Base+MLP`:

1. `base-standard` — `Base`, empty board
2. `base-ant-spider-open` — `Base`, 4-ply opening (`wA1;bA1 -wA1;wS1 wA1\;bS1 -bA1`)
3. `base-queen-early` — `Base`, 6-ply early-Queen opening (`wG1;bG1 -wG1;wQ wG1\;bQ -bG1;wA1 /wQ;bA1 -bQ`)
4. `base-m-mosquito` — `Base+M`, empty board
5. `base-lp-ladybug-pillbug` — `Base+LP`, empty board
6. `base-mlp-full` — `Base+MLP`, empty board

Each scenario compares two White agents against the exact same fixed deterministic Black opponent (`ab_d2`, depth-2 alpha-beta, `node_limit=8000` for baseline / `15000` for TAS):

- `baseline-greedy-d1` (`greedy_d1`): 1-ply greedy heuristic.
- `tas-ab-d3` (`ab_id_d3`): deterministic iterative-deepening alpha-beta up to depth 3 with tactical move ordering and Queen-surround curve evaluation (`node_limit=15000` per move, no wall-clock cutoff so search is 100% deterministic).

All 12 runs pass double-run verification (`determinism_hash`, `actions_sha256`, `state_sha256`) with `metric_label="white_outcome_score"` (`+1` White win, `0` draw/max-plies-80 draw, `-1` Black win) and `solved` propagated into `extra.solved`.
