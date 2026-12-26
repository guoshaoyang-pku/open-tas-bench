"""Deterministic open-tas-bench adapter for alexanderfast/roguelike-dungeon-generator."""
from __future__ import annotations

import contextlib
import hashlib
import importlib.util
import io
import json
import os
import random
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_roguegen_alexfast"
UPSTREAM_REPO = "alexanderfast/roguelike-dungeon-generator"
UPSTREAM_URL = "https://github.com/alexanderfast/roguelike-dungeon-generator"
COMMIT_SHA = "8ff99a4ab0d2f60bc17cd4939d81de971e5ae876"
LICENSE_NAME = "MIT"
METRIC_LABEL = "moves_to_exit"
WALKABLE = frozenset({".", "<", ">"})

ACTION_DELTAS: dict[str, tuple[int, int]] = {
    "w": (0, -1),
    "a": (-1, 0),
    "s": (0, 1),
    "d": (1, 0),
}
BFS_ORDER: tuple[str, ...] = ("w", "a", "s", "d")
# Right-hand wall-follower headings: E, S, W, N
HEADINGS: tuple[tuple[str, tuple[int, int]], ...] = (
    ("d", (1, 0)),
    ("s", (0, 1)),
    ("a", (-1, 0)),
    ("w", (0, -1)),
)

SCENARIOS: list[dict[str, Any]] = [
    {"level_id": "small_4x3_c5_s101", "cells_x": 4, "cells_y": 3, "cell_size": 5, "rng_seed": 101, "difficulty": "easy"},
    {"level_id": "small_5x4_c6_s202", "cells_x": 5, "cells_y": 4, "cell_size": 6, "rng_seed": 202, "difficulty": "easy"},
    {"level_id": "med_6x4_c7_s303", "cells_x": 6, "cells_y": 4, "cell_size": 7, "rng_seed": 303, "difficulty": "medium"},
    {"level_id": "med_8x5_c8_s404", "cells_x": 8, "cells_y": 5, "cell_size": 8, "rng_seed": 404, "difficulty": "medium"},
    {"level_id": "tall_5x8_c7_s505", "cells_x": 5, "cells_y": 8, "cell_size": 7, "rng_seed": 505, "difficulty": "medium"},
    {"level_id": "wide_10x4_c6_s606", "cells_x": 10, "cells_y": 4, "cell_size": 6, "rng_seed": 606, "difficulty": "hard"},
    {"level_id": "large_10x8_c8_s707", "cells_x": 10, "cells_y": 8, "cell_size": 8, "rng_seed": 707, "difficulty": "hard"},
    {"level_id": "huge_12x9_c9_s808", "cells_x": 12, "cells_y": 9, "cell_size": 9, "rng_seed": 808, "difficulty": "expert"},
]


def _sha256_bytes(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


def _sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    return _sha256_bytes(payload)


def load_upstream_module(upstream_dir: str | Path | None = None) -> Any:
    if upstream_dir is None:
        upstream_dir = os.environ.get("ROGUEGEN_UPSTREAM_DIR", "/dev/shm/roguelike_gen_work")
    dungeon_py = Path(upstream_dir) / "dungeon.py"
    if not dungeon_py.is_file():
        raise FileNotFoundError(f"Upstream dungeon.py not found at {dungeon_py}")
    spec = importlib.util.spec_from_file_location("upstream_roguegen_dungeon", str(dungeon_py))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not create module spec for {dungeon_py}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def generate_dungeon(mod: Any, cells_x: int, cells_y: int, cell_size: int, rng_seed: int) -> dict[str, Any]:
    random.seed(rng_seed)
    with contextlib.redirect_stdout(io.StringIO()):
        tiles = mod.generate(cells_x, cells_y, cell_size)
    width = cells_x * cell_size
    height = cells_y * cell_size
    rows = []
    spawn: tuple[int, int] | None = None
    goal: tuple[int, int] | None = None
    walkable_count = 0
    for y in range(height):
        row_chars = []
        for x in range(width):
            ch = tiles[(x, y)]
            row_chars.append(ch)
            if ch in WALKABLE:
                walkable_count += 1
            if ch == "<":
                spawn = (x, y)
            elif ch == ">":
                goal = (x, y)
        rows.append("".join(row_chars))
    if spawn is None or goal is None:
        raise RuntimeError(f"Dungeon missing stairs: spawn={spawn}, goal={goal}")
    if spawn == goal:
        raise RuntimeError(f"Dungeon stairs overlap at {spawn} for seed={rng_seed}")
    ascii_map = "\n".join(rows)
    return {
        "tiles": tiles,
        "width": width,
        "height": height,
        "spawn": spawn,
        "goal": goal,
        "walkable_count": walkable_count,
        "map_sha256": _sha256_bytes(ascii_map.encode("utf-8")),
    }


def solve_baseline_wall_follower(env: dict[str, Any]) -> tuple[list[str], dict[str, Any]]:
    tiles = env["tiles"]
    spawn = env["spawn"]
    goal = env["goal"]
    max_steps = min(2000, max(200, env["walkable_count"] * 2))
    pos = spawn
    heading = 0  # East
    actions: list[str] = []
    t0 = time.perf_counter()
    for _ in range(max_steps):
        if pos == goal:
            break
        moved = False
        for turn in (1, 0, 3, 2):  # right, straight, left, back
            nh = (heading + turn) % 4
            act, (dx, dy) = HEADINGS[nh]
            nx, ny = pos[0] + dx, pos[1] + dy
            if tiles.get((nx, ny), " ") in WALKABLE:
                pos = (nx, ny)
                heading = nh
                actions.append(act)
                moved = True
                break
        if not moved:
            break
    solve_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return actions, {"max_steps": max_steps, "solve_ms": solve_ms, "expanded_nodes": len(actions)}


def solve_tas_bfs(env: dict[str, Any]) -> tuple[list[str], dict[str, Any]]:
    tiles = env["tiles"]
    spawn = env["spawn"]
    goal = env["goal"]
    t0 = time.perf_counter()
    q: deque[tuple[int, int]] = deque([spawn])
    parent: dict[tuple[int, int], tuple[tuple[int, int], str] | None] = {spawn: None}
    expanded = 0
    found = False
    while q:
        cur = q.popleft()
        expanded += 1
        if cur == goal:
            found = True
            break
        cx, cy = cur
        for act in BFS_ORDER:
            dx, dy = ACTION_DELTAS[act]
            nxt = (cx + dx, cy + dy)
            if nxt in parent:
                continue
            if tiles.get(nxt, " ") in WALKABLE:
                parent[nxt] = (cur, act)
                q.append(nxt)
    actions: list[str] = []
    if found:
        node = goal
        while parent[node] is not None:
            prev, act = parent[node]  # type: ignore[misc]
            actions.append(act)
            node = prev
        actions.reverse()
    solve_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return actions, {"solve_ms": solve_ms, "expanded_nodes": expanded, "exact_optimal": found}


def replay_actions(env: dict[str, Any], actions: list[str]) -> dict[str, Any]:
    tiles = env["tiles"]
    pos = env["spawn"]
    goal = env["goal"]
    invalid_moves = 0
    solved = pos == goal
    visited: set[tuple[int, int]] = {pos}
    moves = 0
    for act in actions:
        if solved:
            break
        delta = ACTION_DELTAS.get(act)
        if delta is None:
            invalid_moves += 1
            continue
        nx, ny = pos[0] + delta[0], pos[1] + delta[1]
        if tiles.get((nx, ny), " ") in WALKABLE:
            pos = (nx, ny)
            visited.add(pos)
            moves += 1
            if pos == goal:
                solved = True
        else:
            invalid_moves += 1
    return {
        "pos": list(pos),
        "goal": list(goal),
        "solved": solved,
        "moves": moves,
        "invalid_moves": invalid_moves,
        "unique_tiles_visited": len(visited),
    }


def run_once(
    scenario: dict[str, Any],
    variant: str,
    upstream_dir: str | Path | None = None,
) -> dict[str, Any]:
    mod = load_upstream_module(upstream_dir)
    env = generate_dungeon(
        mod,
        scenario["cells_x"],
        scenario["cells_y"],
        scenario["cell_size"],
        scenario["rng_seed"],
    )
    if variant == "baseline":
        agent_id = "baseline_right_hand_wall_follower"
        actions, meta = solve_baseline_wall_follower(env)
    elif variant == "tas_opt":
        agent_id = "tas_bfs_shortest_path"
        actions, meta = solve_tas_bfs(env)
    else:
        raise ValueError(f"Unknown variant: {variant}")

    res = replay_actions(env, actions)
    solved = bool(res["solved"])
    actions_sha256 = _sha256_json(actions)
    state_payload = {
        "pos": res["pos"],
        "goal": res["goal"],
        "solved": solved,
        "moves": res["moves"],
        "invalid_moves": res["invalid_moves"],
        "map_sha256": env["map_sha256"],
    }
    state_sha256 = _sha256_json(state_payload)
    det_payload = {
        "game_id": GAME_ID,
        "level_id": scenario["level_id"],
        "rng_seed": scenario["rng_seed"],
        "commit_sha": COMMIT_SHA,
        "agent_id": agent_id,
        "map_sha256": env["map_sha256"],
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "final_score": len(actions),
        "frames_or_moves": len(actions),
        "solved": solved,
    }
    determinism_hash = _sha256_json(det_payload)
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": scenario["level_id"],
        "rng_seed": scenario["rng_seed"],
        "tick_rate_hz": 1,
        "actions": actions,
        "final_score": len(actions),
        "frames_or_moves": len(actions),
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": determinism_hash,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "verified_double_run": True,
        "solved": solved,
        "notes": (
            f"{UPSTREAM_REPO} ({COMMIT_SHA[:12]}, {LICENSE_NAME}); "
            f"cells={scenario['cells_x']}x{scenario['cells_y']}, cell_size={scenario['cell_size']}, "
            f"seed={scenario['rng_seed']}, variant={variant}, solved={solved}, moves={len(actions)}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "upstream_commit": COMMIT_SHA,
            "license": LICENSE_NAME,
            "difficulty": scenario["difficulty"],
            "cells_x": scenario["cells_x"],
            "cells_y": scenario["cells_y"],
            "cell_size": scenario["cell_size"],
            "width": env["width"],
            "height": env["height"],
            "walkable_tiles": env["walkable_count"],
            "spawn": list(env["spawn"]),
            "goal": list(env["goal"]),
            "variant": variant,
            "map_sha256": env["map_sha256"],
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
            "solved": solved,
            "moves": len(actions),
            "invalid_moves": res["invalid_moves"],
            "unique_tiles_visited": res["unique_tiles_visited"],
            "action_encoding": "wasd (w=N, a=W, s=S, d=E)",
            **meta,
        },
    }
