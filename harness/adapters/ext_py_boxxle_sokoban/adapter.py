"""Headless open-tas-bench adapter for bravegnu/python-sokoban (MIT, commit e4fef7c9e0b3).

Wraps upstream ``sokoban.World``, ``sokoban.GameEngine``, and ``sokoban.Dir``
directly using a 2-line ``pygame`` module stub (pure Python 3.10.12 stdlib,
zero RNG, zero clock, zero display).
"""
from __future__ import annotations

import collections
import hashlib
import heapq
import json
import sys
import time
import types
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_boxxle_sokoban"
UPSTREAM_REPO = "bravegnu/python-sokoban"
UPSTREAM_URL = "https://github.com/bravegnu/python-sokoban"
COMMIT_SHA = "e4fef7c9e0b3901d6b821118b52d8c3f9ead0203"
COMMIT_SHORT = "e4fef7c9e0b3"
LICENSE = "MIT"
METRIC_LABEL = "moves_to_solve"
UNSOLVED_SENTINEL_SCORE = 9999

# Curated 8-level suite from upstream levels.json (110 Boxxle 1 levels)
CURATED_LEVELS: list[dict[str, Any]] = [
    {
        "level_id": "easy_001_boxxle_l002_3box",
        "level_index": 2,
        "difficulty": "easy",
        "note": "Boxxle 1 level #2 (index 2, 9x9, 3 boxes)",
    },
    {
        "level_id": "easy_002_boxxle_l005_3box",
        "level_index": 5,
        "difficulty": "easy",
        "note": "Boxxle 1 level #5 (index 5, 8x8, 3 boxes)",
    },
    {
        "level_id": "medium_003_boxxle_l012_4box",
        "level_index": 12,
        "difficulty": "medium",
        "note": "Boxxle 1 level #12 (index 12, 6x12, 4 boxes)",
    },
    {
        "level_id": "medium_004_boxxle_l016_4box",
        "level_index": 16,
        "difficulty": "medium",
        "note": "Boxxle 1 level #16 (index 16, 8x8, 4 boxes)",
    },
    {
        "level_id": "hard_005_boxxle_l006_4box",
        "level_index": 6,
        "difficulty": "hard",
        "note": "Boxxle 1 level #6 (index 6, 7x10, 4 boxes)",
    },
    {
        "level_id": "hard_006_boxxle_l020_4box",
        "level_index": 20,
        "difficulty": "hard",
        "note": "Boxxle 1 level #20 (index 20, 7x9, 4 boxes)",
    },
    {
        "level_id": "expert_007_boxxle_l022_7box",
        "level_index": 22,
        "difficulty": "expert",
        "note": "Boxxle 1 level #22 (index 22, 8x10, 7 boxes)",
    },
    {
        "level_id": "expert_008_boxxle_l024_8box",
        "level_index": 24,
        "difficulty": "expert",
        "note": "Boxxle 1 level #24 (index 24, 8x7, 8 boxes — tight warehouse)",
    },
]

ACTION_TO_DIR_NAME = {"U": "UP", "D": "DN", "L": "LT", "R": "RT"}
DXY = ((0, -1), (0, 1), (-1, 0), (1, 0))
DCH = ("U", "D", "L", "R")


def _sha256_json(obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def load_upstream(upstream_dir: Path) -> tuple[Any, Any, Any, list[list[str]]]:
    """Import upstream sokoban.World/GameEngine/Dir headlessly with a 2-line pygame stub."""
    if "pygame" not in sys.modules:
        sys.modules["pygame"] = types.ModuleType("pygame")
    up_str = str(upstream_dir.resolve())
    if up_str not in sys.path:
        sys.path.insert(0, up_str)
    import sokoban  # type: ignore

    levels_path = upstream_dir / "levels.json"
    levels = json.loads(levels_path.read_text(encoding="utf-8"))
    return sokoban.World, sokoban.GameEngine, sokoban.Dir, levels


def _parse_level(world_cls: Any, lines: list[str]) -> tuple[int, int, set[tuple[int, int]], list[tuple[int, int]], tuple[tuple[int, int], ...], tuple[int, int]]:
    world = world_cls(lines)
    walls = set(world.wall_pos)
    docks = sorted(world.dock_pos)
    boxes = tuple(sorted(world.box_pos))
    player = world.worker_pos[0]
    return world.ncols, world.nrows, walls, docks, boxes, player


def _compute_reachable(
    walls: set[tuple[int, int]],
    boxes_set: set[tuple[int, int]],
    start: tuple[int, int],
) -> dict[tuple[int, int], tuple[int, int, int] | None]:
    visited: dict[tuple[int, int], tuple[int, int, int] | None] = {start: None}
    q = collections.deque([start])
    while q:
        x, y = q.popleft()
        for idx, (dx, dy) in enumerate(DXY):
            np = (x + dx, y + dy)
            if np in visited or np in walls or np in boxes_set:
                continue
            visited[np] = (x, y, idx)
            q.append(np)
    return visited


def _reconstruct_walk(
    visited: dict[tuple[int, int], tuple[int, int, int] | None],
    target: tuple[int, int],
) -> str:
    path: list[str] = []
    cur = target
    while True:
        prev = visited[cur]
        if prev is None:
            break
        px, py, idx = prev
        path.append(DCH[idx])
        cur = (px, py)
    path.reverse()
    return "".join(path)


def _compute_push_dists(
    walls: set[tuple[int, int]],
    docks: list[tuple[int, int]],
) -> list[dict[tuple[int, int], int]]:
    """Reverse-pull BFS push distances from each dock (ignoring other boxes)."""
    dists: list[dict[tuple[int, int], int]] = []
    for d in docks:
        dist: dict[tuple[int, int], int] = {d: 0}
        q = collections.deque([d])
        while q:
            bx, by = q.popleft()
            cd = dist[(bx, by)]
            for dx, dy in DXY:
                px, py = bx - dx, by - dy
                wx, wy = bx - 2 * dx, by - 2 * dy
                if (px, py) not in walls and (wx, wy) not in walls and (px, py) not in dist:
                    dist[(px, py)] = cd + 1
                    q.append((px, py))
        dists.append(dist)
    return dists


def _min_bipartite_push_match(
    boxes: tuple[tuple[int, int], ...],
    dists: list[dict[tuple[int, int], int]],
) -> int:
    """Exact bitmask-DP min-cost bipartite matching push-distance lower bound."""
    n = len(boxes)
    inf = 10**9
    cost = [[dists[j].get(boxes[i], inf) for j in range(n)] for i in range(n)]
    for i in range(n):
        if min(cost[i]) >= inf:
            return inf
    size = 1 << n
    dp = [inf] * size
    dp[0] = 0
    for mask in range(size - 1):
        base = dp[mask]
        if base >= inf:
            continue
        i = mask.bit_count()
        ci = cost[i]
        for j in range(n):
            if not (mask & (1 << j)):
                v = ci[j]
                if v < inf:
                    nm = mask | (1 << j)
                    nv = base + v
                    if nv < dp[nm]:
                        dp[nm] = nv
    return dp[size - 1]


def _has_2x2_deadlock(
    boxes_set: set[tuple[int, int]],
    walls: set[tuple[int, int]],
    docks_set: set[tuple[int, int]],
) -> bool:
    for (x, y) in boxes_set:
        if (x, y) in docks_set:
            continue
        for dx in (-1, 0):
            for dy in (-1, 0):
                cells = (
                    (x + dx, y + dy),
                    (x + dx + 1, y + dy),
                    (x + dx, y + dy + 1),
                    (x + dx + 1, y + dy + 1),
                )
                if all(c in walls or c in boxes_set for c in cells):
                    if any(c in boxes_set and c not in docks_set for c in cells):
                        return True
    return False


def solve_level(
    world_cls: Any,
    lines: list[str],
    mode: str,
    max_nodes: int,
) -> dict[str, Any]:
    """Run deterministic push-macro search in either baseline or tas_opt mode."""
    t0 = time.perf_counter()
    ncols, nrows, walls, docks, boxes, player = _parse_level(world_cls, lines)
    docks_set = set(docks)
    dists = _compute_push_dists(walls, docks)
    dead_sq: set[tuple[int, int]] = set()
    if mode == "tas_opt":
        for y in range(nrows):
            for x in range(ncols):
                p = (x, y)
                if p not in walls and all(p not in dm for dm in dists):
                    dead_sq.add(p)

    h0 = _min_bipartite_push_match(boxes, dists)
    pq: list[tuple[Any, ...]] = []
    if mode == "baseline":
        heapq.heappush(pq, (100 * h0, 0, 0, "", boxes, player))
    else:
        heapq.heappush(pq, (h0, 0, 0, "", boxes, player))
    best: dict[tuple[tuple[tuple[int, int], ...], tuple[int, int]], int] = {(boxes, player): 0}
    expanded = 0

    while pq and expanded < max_nodes:
        if mode == "baseline":
            _, g_pushes, g_moves, seq, bcur, pcur = heapq.heappop(pq)
            cur_metric = g_pushes
        else:
            _, g_moves, g_pushes, seq, bcur, pcur = heapq.heappop(pq)
            cur_metric = g_moves

        if all(b in docks_set for b in bcur):
            elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
            return {
                "solved": True,
                "budget_exceeded": False,
                "actions": list(seq),
                "moves": g_moves,
                "pushes": g_pushes,
                "expanded_nodes": expanded,
                "solve_ms": elapsed_ms,
                "ncols": ncols,
                "nrows": nrows,
                "total_boxes": len(boxes),
            }

        st = (bcur, pcur)
        if best.get(st, 10**12) < cur_metric:
            continue
        expanded += 1
        bset = set(bcur)
        vis = _compute_reachable(walls, bset, pcur)

        for bi, (bx, by) in enumerate(bcur):
            for idx, (dx, dy) in enumerate(DXY):
                src = (bx - dx, by - dy)
                dst = (bx + dx, by + dy)
                if src not in vis or dst in walls or dst in bset:
                    continue
                if mode == "tas_opt" and dst in dead_sq:
                    continue
                nb = list(bcur)
                nb[bi] = dst
                nb.sort()
                nbt = tuple(nb)
                nbset = set(nbt)
                if mode == "tas_opt" and _has_2x2_deadlock(nbset, walls, docks_set):
                    continue
                nh = _min_bipartite_push_match(nbt, dists)
                if nh >= 10**9:
                    continue
                walk = _reconstruct_walk(vis, src)
                nseq = seq + walk + DCH[idx]
                nm = g_moves + len(walk) + 1
                np = g_pushes + 1
                np_pos = (bx, by)
                nst = (nbt, np_pos)
                nmetric = np if mode == "baseline" else nm
                if nmetric < best.get(nst, 10**12):
                    best[nst] = nmetric
                    if mode == "baseline":
                        heapq.heappush(pq, (100 * nh + np, np, nm, nseq, nbt, np_pos))
                    else:
                        heapq.heappush(pq, (nm + nh, nm, np, nseq, nbt, np_pos))

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return {
        "solved": False,
        "budget_exceeded": expanded >= max_nodes,
        "actions": [],
        "moves": 0,
        "pushes": 0,
        "expanded_nodes": expanded,
        "solve_ms": elapsed_ms,
        "ncols": ncols,
        "nrows": nrows,
        "total_boxes": len(boxes),
    }


def replay_through_upstream(
    world_cls: Any,
    engine_cls: Any,
    dir_enum: Any,
    lines: list[str],
    actions: list[str],
) -> dict[str, Any]:
    """Execute actions strictly through upstream GameEngine.move & verify is_game_over."""
    world = world_cls(lines)
    invalid_moves = 0
    for act in actions:
        before_w = list(world.worker_pos)
        before_b = sorted(world.box_pos)
        direction = getattr(dir_enum, ACTION_TO_DIR_NAME[act])
        engine_cls.move(direction, world)
        if world.worker_pos == before_w and sorted(world.box_pos) == before_b:
            invalid_moves += 1
    docks_set = set(world.dock_pos)
    boxes_on_goal = sum(1 for b in world.box_pos if b in docks_set)
    final_state = {
        "worker_pos": [list(p) for p in world.worker_pos],
        "box_pos": [list(p) for p in sorted(world.box_pos)],
        "dock_pos": [list(p) for p in sorted(world.dock_pos)],
        "nrows": world.nrows,
        "ncols": world.ncols,
        "is_game_over": bool(engine_cls.is_game_over(world)),
    }
    return {
        "is_game_over": final_state["is_game_over"],
        "boxes_on_goal": boxes_on_goal,
        "total_boxes": len(world.box_pos),
        "invalid_moves": invalid_moves,
        "state_sha256": _sha256_json(final_state),
    }


def compute_replay_hashes(
    level_id: str,
    agent_id: str,
    actions: list[str],
    state_sha256: str,
    solved: bool,
    moves: int,
    pushes: int,
) -> tuple[str, str]:
    actions_sha256 = _sha256_json(actions)
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "agent_id": agent_id,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "solved": bool(solved),
        "moves": moves,
        "pushes": pushes,
    }
    return actions_sha256, _sha256_json(det_payload)
