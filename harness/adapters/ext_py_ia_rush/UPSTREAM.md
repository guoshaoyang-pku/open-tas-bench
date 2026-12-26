# Upstream Metadata: dgomes/ia-rush

- **Repository**: https://github.com/dgomes/ia-rush
- **Commit SHA**: `2e3188a9cb30126d9a07b89cc2673bd9837fc191`
- **License**: MIT License (copied verbatim to `UPSTREAM_LICENSE`, Copyright (c) 2022 Diogo Gomes)
- **Language**: Python (pure stdlib core in `common.py`)
- **Batch**: Batch 63 `PASS_CORE`
- **Adapter ID**: `ext_py_ia_rush`

## Core Integration

Imports directly from unmodified upstream `upstream/common.py`:
- `Coordinates`
- `Map` (`empty_tile = "o"`, `wall_tile = "x"`, `player_car = "A"`, `move(piece, direction)`, `test_win()`)
- `MapException`

GUI/network files (`server.py`, `viewer.py`, `client.py`, `game.py`, `data/*`) are excluded completely so the adapter runs 100% headless with zero external dependencies (zero `pygame`, zero random, zero wall-clock state).

## Policies

- `baseline_bounded_dfs`: Deterministic bounded depth-first search (`max_depth=14`, `node_budget=4000`) with canonical neighbor order and per-path cycle detection.
- `tas_astar_optimal`: Deterministic A* search (`node_budget=120000`) with admissible heuristic `h = (5 - rightmost_x(A)) + count(distinct movable blockers on A's row right of A)`, breaking ties deterministically.

Every returned action sequence is replayed step-by-step on a fresh `upstream.common.Map` instance to verify legality and win state.

## Metric

- `metric_label`: `clear_efficiency_score` (`higher_is_better: true`)
- Formula: `round(max(0.0, 100.0 - moves), 2)` when `solved == true`, else `0.0`.
