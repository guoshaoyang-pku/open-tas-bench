# Upstream Metadata: fathurwithyou/Tucil3_13523105

- **Repository**: https://github.com/fathurwithyou/Tucil3_13523105
- **Commit SHA**: `90afb1731177b5174379bec48cd4ac72399b33d1`
- **License**: MIT License (copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: C++ (C++17)
- **Batch**: Batch 64 `PASS_CORE`
- **Adapter ID**: `ext_cpp_tucil3_rush`

## Core Integration

Links directly against unmodified upstream C++17 solver and model files:
- `src/Algorithm/Algorithm.cpp`
- `src/Algorithm/AStar.cpp`
- `src/Algorithm/BeamSearch.cpp`
- `src/Metric/BlockingHeuristic.cpp`
- `src/Metric/ManhattanHeuristic.cpp`
- `src/Model/Board.cpp`
- `src/Model/Piece.cpp`
- `src/Model/State.cpp`

The interactive CLI entrypoint (`src/main.cpp` and `src/Model/FileProcessor.cpp`) is bypassed cleanly by constructing `Board` and `std::vector<Piece>` directly in `driver.cpp`.

## Policies Compared

- **`baseline_beam_w2`**: Upstream `BeamSearch(ManhattanHeuristic, beamWidth=2)` — narrow beam search baseline.
- **`tas_upstream_astar`**: Upstream `AStar(BlockingHeuristic)` — exact optimal-cost A* search with blocking heuristic.
