# Upstream Metadata — `ext_cpp_ego_gomoku`

- **Repository:** `https://github.com/tangyan02/ego-gomoku-c`
- **Commit SHA:** `662048650a412b2d06ebd03231728fb0d9e109dd`
- **License:** MIT (`Copyright (c) 2017 tangyan`, verbatim copy in `UPSTREAM_LICENSE`)
- **Language / Toolchain:** C++17 (`g++ 11.4.0`, `-O2`)
- **Batch 63 Smoke Status:** `PASS_CORE` (recommended adapter `ext_cpp_ego_gomoku`)

## Deterministic Adaptation Notes

Upstream `ego-gomoku-c` implements a pattern-based Gomoku engine with alpha-beta search, null/zero-window pruning, and VCF/VCT combo search. Two sources of nondeterminism exist in the original source:

1. `gameMap.cpp` calls `srand((unsigned)time(NULL))` when initializing Zobrist hash weights (`weightBlack`, `weightWhite`).
2. `game.cpp` defines `getSystemTime()` using wall-clock `ftime()` for `timeOut` and `comboTimeOut` checks inside `dfs()`, `tryComboSearchIteration()`, `tryScoreSearchIteration()`, and `comboProcessor.cpp`.

In this adapter, our build harness applies minimal, behavior-preserving deterministic patches strictly to the ephemeral build copy in `/dev/shm/ego_gomoku_work`:
- Replaces `srand((unsigned)time(NULL))` in `gameMap.cpp` with a fixed seed `srand(20261226u)`.
- Replaces `getSystemTime()` in `game.cpp` with a deterministic virtual clock returning `0`, so search depth (`searchLevel`) and combo depth (`comboLevel`) execute identically across every run independent of CPU load or wall clock.
- Note: `main.cpp`, `pisqpipe.cpp`, `learn.cpp`, and `example.cpp` are excluded from linking; `driver.cpp` provides the headless 15×15 match runner and globals (`boardSize`, `searchLevel`, `comboLevel`, `timeOut`, `comboTimeOut`, `debugEnable`, `piskvorkMessageEnable`).
