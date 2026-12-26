"""Headless open-tas-bench adapter for NhanPhamThanh-IT/AI-Search-Problem (Rush Hour)."""
from __future__ import annotations

import hashlib
import json
import os
import random
import sys
import time
import types
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_ai_search_problem"
UPSTREAM_REPO = "NhanPhamThanh-IT/AI-Search-Problem"
UPSTREAM_URL = "https://github.com/NhanPhamThanh-IT/AI-Search-Problem"
UPSTREAM_COMMIT = "9f1367e2df19477776c05044478d6a0ef3a8a39b"
LICENSE = "MIT"
METRIC_LABEL = "moves_to_solve"
HIGHER_IS_BETTER = False
RNG_SEED = 42

ADAPTER_DIR = Path(__file__).resolve().parent
VENDOR_SRC = ADAPTER_DIR / "vendor" / "src"
MAPS_DIR = VENDOR_SRC / "maps"

CURATED_MAPS: list[dict[str, Any]] = [
    {"level_id": "map02_3v_warmup", "map_file": "map2.json", "difficulty": "easy", "num_vehicles": 3, "has_truck": False},
    {"level_id": "map03_4v_intro", "map_file": "map3.json", "difficulty": "easy", "num_vehicles": 4, "has_truck": False},
    {"level_id": "map04_5v_basic", "map_file": "map4.json", "difficulty": "easy", "num_vehicles": 5, "has_truck": False},
    {"level_id": "map05_6v_corridor", "map_file": "map5.json", "difficulty": "medium", "num_vehicles": 6, "has_truck": False},
    {"level_id": "map06_7v_weave", "map_file": "map6.json", "difficulty": "medium", "num_vehicles": 7, "has_truck": False},
    {"level_id": "map08_9v_dense", "map_file": "map8.json", "difficulty": "hard", "num_vehicles": 9, "has_truck": False},
    {"level_id": "map09_10v_truck", "map_file": "map9.json", "difficulty": "hard", "num_vehicles": 10, "has_truck": True},
    {"level_id": "map10_11v_truck_max", "map_file": "map10.json", "difficulty": "hard", "num_vehicles": 11, "has_truck": True},
]


def _ensure_upstream_imports() -> dict[str, Any]:
    """Import upstream Rush Hour core and solvers cleanly with a headless pygame shim."""
    if "pygame" not in sys.modules:
        stub = types.ModuleType("pygame")
        stub.Rect = lambda *args, **kwargs: args
        stub.font = types.SimpleNamespace(Font=lambda *a, **kw: None)
        stub.draw = types.SimpleNamespace(rect=lambda *a, **kw: None)
        sys.modules["pygame"] = stub

    src_str = str(VENDOR_SRC)
    if src_str not in sys.path:
        sys.path.insert(0, src_str)

    prev_cwd = os.getcwd()
    try:
        os.chdir(VENDOR_SRC)
        from core.map_loader import load_map_from_json
        from solvers.bfs_solver import BFSSolver
        from solvers.dfs_solver import DFSSolver
        from solvers.ucs_solver import UCSSolver
        from solvers.astar_solver import AStarSolver
    finally:
        os.chdir(prev_cwd)

    return {
        "load_map_from_json": load_map_from_json,
        "solvers": {
            "dfs": DFSSolver,
            "bfs": BFSSolver,
            "ucs": UCSSolver,
            "astar": AStarSolver,
        },
    }


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def extract_actions_and_cost(path: list[tuple[tuple[Any, ...], ...]]) -> tuple[list[str], int]:
    """Convert a consecutive state path into canonical '<vehicle>:<dir>' actions and weighted cost."""
    actions: list[str] = []
    weighted_cost = 0
    for s1, s2 in zip(path, path[1:]):
        diff_found = False
        for v1, v2 in zip(s1, s2):
            if v1 != v2:
                r1, c1, length, orient, name = v1
                r2, c2, _, _, _ = v2
                if r2 == r1 and c2 == c1 + 1:
                    d = "R"
                elif r2 == r1 and c2 == c1 - 1:
                    d = "L"
                elif c2 == c1 and r2 == r1 + 1:
                    d = "D"
                elif c2 == c1 and r2 == r1 - 1:
                    d = "U"
                else:
                    raise ValueError(f"Unexpected transition for {name}: {v1} -> {v2}")
                actions.append(f"{name}:{d}")
                weighted_cost += int(length)
                diff_found = True
                break
        if not diff_found:
            raise ValueError("Consecutive states in solver path are identical")
    return actions, weighted_cost


def replay_and_verify(initial_state: tuple[tuple[Any, ...], ...], board_size: tuple[int, int], actions: list[str]) -> tuple[list[list[Any]], bool]:
    """Replay action list independently from initial_state and return (final_state_list, is_goal)."""
    rows, cols = board_size
    vehicles: list[list[Any]] = [list(v) for v in initial_state]
    by_name = {v[4]: v for v in vehicles}

    for act in actions:
        name, d = act.split(":", 1)
        v = by_name[name]
        r, c, length, orient, _ = v
        grid = [[None for _ in range(cols)] for _ in range(rows)]
        for ov in vehicles:
            orow, ocol, olength, oorient, oname = ov
            if oorient == "H":
                for cc in range(ocol, ocol + olength):
                    grid[orow][cc] = oname
            else:
                for rr in range(orow, orow + olength):
                    grid[rr][ocol] = oname

        if d == "R":
            assert orient == "H" and c + length < cols and grid[r][c + length] is None, f"Illegal move {act}"
            v[1] = c + 1
        elif d == "L":
            assert orient == "H" and c - 1 >= 0 and grid[r][c - 1] is None, f"Illegal move {act}"
            v[1] = c - 1
        elif d == "D":
            assert orient == "V" and r + length < rows and grid[r + length][c] is None, f"Illegal move {act}"
            v[0] = r + 1
        elif d == "U":
            assert orient == "V" and r - 1 >= 0 and grid[r - 1][c] is None, f"Illegal move {act}"
            v[0] = r - 1
        else:
            raise ValueError(f"Unknown direction {d} in {act}")

    x_v = by_name["X"]
    solved = bool(x_v[1] + x_v[2] == cols)
    final_state = sorted(vehicles, key=lambda item: item[4])
    return final_state, solved


def run_single(map_file: str, solver_key: str, rng_seed: int = RNG_SEED) -> dict[str, Any]:
    """Run one upstream solver on one map deterministically."""
    up = _ensure_upstream_imports()
    map_path = str(MAPS_DIR / map_file)
    random.seed(rng_seed)

    prev_cwd = os.getcwd()
    try:
        os.chdir(VENDOR_SRC)
        board = up["load_map_from_json"](map_path)
        solver_cls = up["solvers"][solver_key]
        solver = solver_cls(board)
        t0 = time.perf_counter()
        result = solver.solve()
        solve_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    finally:
        os.chdir(prev_cwd)

    path = result.get("path") or []
    expanded = int(result.get("expanded", 0))
    max_space = int(result.get("space", 0))

    if path:
        actions, weighted_cost = extract_actions_and_cost(path)
        final_state, verified_goal = replay_and_verify(solver.initial_state, board.size, actions)
        solved = bool(verified_goal)
        status = "solved" if solved else "unsolved"
    else:
        actions = []
        weighted_cost = 0
        final_state = sorted([list(v) for v in solver.initial_state], key=lambda item: item[4])
        solved = False
        status = "unsolved"

    actions_sha256 = sha256_json(actions)
    state_sha256 = sha256_json(final_state)
    determinism_payload = {
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "map_file": map_file,
        "solver": solver_key,
        "rng_seed": rng_seed,
        "solved": solved,
        "path_length": len(actions),
        "solution_cost": weighted_cost,
        "nodes_expanded": expanded,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    }
    determinism_hash = sha256_json(determinism_payload)

    return {
        "map_file": map_file,
        "solver": solver_key,
        "solved": solved,
        "status": status,
        "actions": actions,
        "path_length": len(actions),
        "solution_cost": weighted_cost,
        "nodes_expanded": expanded,
        "max_space": max_space,
        "solve_ms": solve_ms,
        "final_state": final_state,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "determinism_hash": determinism_hash,
    }
