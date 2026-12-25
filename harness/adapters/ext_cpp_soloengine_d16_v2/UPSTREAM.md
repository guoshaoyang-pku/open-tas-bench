# UPSTREAM: yunusemreyldz07/SoloEngine (`SoloEngine_drop_razor`, d16 v2)

- **Upstream Repository**: https://github.com/yunusemreyldz07/SoloEngine
- **Engine Identity**: `Solo 2.2.0` by Yunus Emre (C++23, 512HL NNUE embedded in `nnue_data.h`, ~3100+ CCRL claimed)
- **License**: MIT (`LICENSE`)
- **Pinned Commit**: `a1df7595d970247f541db9df4cab7f6cb218c5f4` (`a1df7595d970`)
- **Patch**: `search_drop_razor.patch` (4 single-line hunks in `search.cpp`; all other source files match upstream verbatim)
- **Verified Binary (remote, not vendored)**: `pro5kvrdma1:/tmp/soloengine_work/exp_restore/SoloEngine_drop_razor/Solo`
- **Binary SHA-256**: `db621bf1c00542fa1eab1467e431247a39630d4018335ced5c65f34a50b00ea7`

## Exact `search.cpp` Changes (`search_drop_razor.patch`)

1. **Line 365** — Cap check extension: `if (inCheck && ply < 24 && depth < 16)`
2. **Line 428** — Disable razoring: `if (false && !pvNode && !rootNode && depth <= 3 && staticEval + 300 + 60 * depth < alpha){`
3. **Line 568** — Disable SEE PVS pruning at root: `if (!rootNode && moveIndex > 0 && !isKiller && !staticExchangeEvaluation(board, chosenMove, seeThreshold)) {`
4. **Line 592** — Full-window search at root: `if (rootNode) { eval = -negamax(board, fullDepth, -VALUE_INF, VALUE_INF, ply + 1, ss + 1, pvTable, pvLength, positionHistory); } else if (firstMove) {`

## Upstream Build Configuration (`Makefile`)

```makefile
CXX := g++
CXXFLAGS := -O3 -std=c++23 -ffast-math -flto -flto-partition=one -march=native -pthread
LINKER := -lm -s
```

## Verification Summary (`summary_d16.json`)

- **Settings**: `depth = 16`, `Hash = 32` MB, `Threads = 1`, `Use_NNUE = true`, `timeout = 20.0s`/FEN, fresh subprocess per FEN.
- **Result**: **10/10 solved**, **0 timeouts**, **10/10 `double_run_match: true`**.
- **Previously unsolved highlights**:
  - `wac002_hard_rook_sac`: `b3b2`, `+972 cp`, `1,988,753` nodes, `0.711s` / `0.708s`
  - `lucena_endgame`: `c1c4`, `+617 cp`, `948,941` nodes, `0.339s` / `0.352s`
- **Total nodes across all 10 positions**: `57,919,575`
