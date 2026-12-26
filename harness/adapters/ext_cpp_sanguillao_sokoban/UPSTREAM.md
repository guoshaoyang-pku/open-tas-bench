# Upstream Attribution: SanGuillao/SokobanSolver

- **Repository**: `https://github.com/SanGuillao/SokobanSolver`
- **Commit**: `0647de30be7d997ffda509c7acf0e409077b3729` (`0647de30be7d`, "Added an A* search method")
- **Language**: C++ (`-std=c++11`, compiled with `g++ 11.4.0` on `pro5kvrdma2`)
- **License**: `Unspecified`
  - No `LICENSE`, `COPYING`, or equivalent license file exists in the repository root.
  - No license headers or SPDX identifiers appear in `README.md`, `Sokoban.h`, `Sokoban.cpp`, `Moving.cpp`, `BFS.cpp`, `DFS.cpp`, `Astar.cpp`, or `main.cpp`.
  - Batch 65 smoke metadata (`external_smoke_batch65.json`) likewise records `"license": "Unspecified"` (`"license_verified": false`).
  - Do not redistribute upstream source files in this adapter directory; compile by fetching the upstream repo at commit `0647de30be7d997ffda509c7acf0e409077b3729`.

## Upstream Quirks & Shim Notes
- `Puzzles.txt` uses CRLF (`\r\n`) line endings; `Sokoban::Initialize` / `LoadFile` calls `inFile.ignore()` (1 byte), so our harness loads puzzles directly into `Sokoban::Stage` (stripping `\r`).
- Upstream `Sokoban::Control()` is an interactive `std::cin` menu that writes `BFS_Output.txt` / `DFS_Output.txt` / `AStar_Output.txt` containing the entire visited `closedList` rather than the reconstructed action path.
- Upstream `Sokoban::AStar()` sets `itr->g = 0` (making it greedy best-first search) and its `ManhattanDistance()` subtracts `locationOfRobot` from box-to-storage deltas.
- Upstream `Sokoban::IsStageDead()` returns `false` immediately upon seeing the first box `'B'` located on any storage tile `'S'`, which can skip corner checks for other boxes.
- `harness.cpp` uses a minimal access shim (`#define private public` strictly around `#include "Sokoban.h"`) and links directly against the unmodified upstream `Sokoban.cpp`, `Moving.cpp`, `BFS.cpp`, `DFS.cpp`, and `Astar.cpp` translation units so that every move, push, `PutSBack`, `GetRobot`, and `CheckIfEnd` executes through upstream code.
- Notice: upstream `BFS.cpp`, `DFS.cpp`, `Astar.cpp` are compiled and linked unmodified; our harness provides deterministic CLI subcommands (`solve-dfs`, `solve-astar`, `verify`) that drive the upstream `Sokoban::MoveUp/MoveDown/MoveLeft/MoveRight`, `PutSBack`, `GetRobot`, and `CheckIfEnd` methods with parent tracking so exact replayable action sequences are reconstructed and double-run verified.
