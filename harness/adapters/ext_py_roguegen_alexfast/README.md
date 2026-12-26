# ext_py_roguegen_alexfast

Open-TAS-Bench adapter for [`alexanderfast/roguelike-dungeon-generator`](https://github.com/alexanderfast/roguelike-dungeon-generator) (MIT, commit `8ff99a4ab0d2f60bc17cd4939d81de971e5ae876`).

## Overview

Generates 8 deterministic roguelike dungeons across grid sizes from 20x15 to 108x81 using the upstream `dungeon.generate(cellsX, cellsY, cellSize)` function with `random.seed(rng_seed)` and `PYTHONHASHSEED=0` (ensuring deterministic iteration order inside upstream `_AStar` sets).

Compares two policies navigating from spawn (`<`, stairs up) to exit (`>`, stairs down) over 4-connected walkable tiles (`.`, `<`, `>`):

- **Baseline (`baseline_right_hand_wall_follower`)**: Right-hand wall-following explorer starting facing East with step cap `min(2000, max(200, walkable_tiles * 2))`.
- **TAS Optimal (`tas_bfs_shortest_path`)**: Exact shortest-path BFS solver minimizing `moves_to_exit` (`higher_is_better: false`).

## Action Encoding

- `w`: North `(0, -1)`
- `a`: West `(-1, 0)`
- `s`: South `(0, +1)`
- `d`: East `(+1, 0)`

## Verification

All 16 replays (8 scenarios × 2 policies) are double-run verified for exact match on `determinism_hash`, `actions_sha256`, and `state_sha256`.

## License

Upstream license is copied verbatim in `UPSTREAM_LICENSE` (MIT License, Copyright (c) 2014 Alexander Fast).
