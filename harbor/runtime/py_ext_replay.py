#!/usr/bin/env python3
"""Shared zero-duplication Python external-adapter replay dispatcher for TASBench Harbor v1.0.

Replays candidate action tapes directly against self-contained, in-repo pure-Python
adapters under `<repo_root>/harness/adapters/ext_py_*/` without duplicating any game
kernels or requiring external network / `/tmp` paths.
"""
from __future__ import annotations

import importlib.util
import random
import sys
from pathlib import Path
from typing import Any


_MOD_CACHE: dict[tuple[str, str], Any] = {}


def _load_py_module(
    module_key: str,
    file_path: Path,
    extra_sys_paths: list[Path] | None = None,
    evict_modules: tuple[str, ...] = (),
) -> Any:
    cache_key = (module_key, str(file_path.resolve()))
    if cache_key in _MOD_CACHE:
        return _MOD_CACHE[cache_key]

    saved_path = list(sys.path)
    for mod_name in evict_modules:
        for k in [k for k in list(sys.modules) if k == mod_name or k.startswith(mod_name + ".")]:
            sys.modules.pop(k, None)
    for p in reversed(extra_sys_paths or []):
        ps = str(p.resolve())
        if ps in sys.path:
            sys.path.remove(ps)
        sys.path.insert(0, ps)
    try:
        spec = importlib.util.spec_from_file_location(module_key, str(file_path))
        if spec is None or spec.loader is None:
            raise RuntimeError(f"Failed to load module spec from {file_path}")
        mod = importlib.util.module_from_spec(spec)
        sys.modules[module_key] = mod
        spec.loader.exec_module(mod)
        _MOD_CACHE[cache_key] = mod
        return mod
    finally:
        sys.path[:] = saved_path


def _is_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def _strip_policy_suffix(level_id: str) -> tuple[str, str]:
    for suf in ("_tas_solver", "_tas_opt", "_tas", "_baseline"):
        if level_id.endswith(suf):
            return level_id[: -len(suf)], suf[1:]
    return level_id, "tas"


def _replay_aschmied_klotski(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_aschmied_klotski"
    mod = _load_py_module("_tasbench_ext_py_aschmied_klotski", ad_dir / "adapter.py", [ad_dir])
    levels_mod = _load_py_module("_tasbench_ext_py_aschmied_klotski_levels", ad_dir / "levels.py", [ad_dir])

    level_id = task["level_id"]
    spec = next((lv for lv in levels_mod.LEVELS if lv["level_id"] == level_id), None)
    if spec is None:
        raise ValueError(f"Unknown ext_py_aschmied_klotski level_id: {level_id!r}")
    if not isinstance(actions, list) or not actions or not all(isinstance(a, str) for a in actions):
        raise ValueError("ext_py_aschmied_klotski actions must be a non-empty list of 'p<id>:<U|D|L|R>' strings")

    res = mod.replay_actions(spec["squares"], actions)
    solved = bool(res["solved"])
    moves = int(res["moves"])
    return {
        "final_score": float(moves if solved else 9999),
        "frames_or_moves": moves,
        "determinism_hash": str(res["determinism_hash"]),
        "done": True,
        "solved": solved,
        "info": {
            "actions_sha256": res["actions_sha256"],
            "state_sha256": res["state_sha256"],
        },
    }


def _replay_rhdzmota_minesweeper(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_rhdzmota_minesweeper"
    mod = _load_py_module("_tasbench_ext_py_rhdzmota_minesweeper", ad_dir / "adapter.py", [ad_dir], evict_modules=("minesweeper",))

    level_id = task["level_id"]
    spec = next((b for b in mod.BOARDS if b.level_id == level_id), None)
    if spec is None:
        raise ValueError(f"Unknown ext_py_rhdzmota_minesweeper level_id: {level_id!r}")
    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_rhdzmota_minesweeper actions must be a non-empty list of [op, row, col] triples")

    parsed: list[tuple[str, int, int]] = []
    for i, a in enumerate(actions):
        if not isinstance(a, list) or len(a) != 3:
            raise ValueError(f"Invalid minesweeper action at index {i}: {a!r}")
        op, r, c = a
        if op not in ("R", "F", "U") or not (_is_int(r) and _is_int(c)):
            raise ValueError(f"Invalid minesweeper action tuple at index {i}: {a!r}")
        if not (0 <= r < spec.rows and 0 <= c < spec.cols):
            raise ValueError(f"Out-of-bounds minesweeper coord at index {i}: ({r}, {c})")
        parsed.append((op, r, c))

    res = mod.replay_verify(spec, parsed)
    return {
        "final_score": float(res["final_score"]),
        "frames_or_moves": int(res["frames_or_moves"]),
        "determinism_hash": str(res["determinism_hash"]),
        "done": True,
        "solved": bool(res["solved"]),
        "info": {
            "mine_hit": bool(res.get("mine_hit", False)),
            "actions_sha256": res["actions_sha256"],
            "state_sha256": res["state_sha256"],
        },
    }


def _replay_minesweeper_cash(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_minesweeper_cash"
    mod = _load_py_module("_tasbench_ext_py_minesweeper_cash", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"], evict_modules=("minesweeper",))

    level_id = task["level_id"]
    base_id, _ = _strip_policy_suffix(level_id)
    board = next((b for b in mod.BOARDS if b["id"] == base_id), None)
    if board is None:
        raise ValueError(f"Unknown ext_py_minesweeper_cash level_id: {level_id!r}")
    w, h, num_mines, seed = int(board["width"]), int(board["height"]), int(board["num_mines"]), int(board["seed"])

    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_minesweeper_cash actions must be a non-empty list of {'x': int, 'y': int} dicts")

    random.seed(seed)
    config = mod.GameConfig(width=w, height=h, num_mines=num_mines)
    game = mod.Game(config)
    norm_actions: list[dict[str, int]] = []
    for i, a in enumerate(actions):
        if not isinstance(a, dict) or not (_is_int(a.get("x")) and _is_int(a.get("y"))):
            raise ValueError(f"Invalid minesweeper_cash action at index {i}: {a!r}")
        x, y = int(a["x"]), int(a["y"])
        if not (0 <= x < w and 0 <= y < h):
            raise ValueError(f"Out-of-bounds minesweeper_cash coord at index {i}: ({x}, {y})")
        if game.game_over:
            raise ValueError(f"Extra action at index {i} after game_over")
        game.select(x, y)
        norm_actions.append({"x": x, "y": y})

    solved = bool(game.status == mod.GameStatus.VICTORY)
    safe_total = w * h - num_mines
    safe_revealed = mod.count_exposed_safe(game)
    final_score = safe_revealed + (1000 if solved else 0)
    final_grid = mod.board_to_ascii(game)
    state_payload = {
        "status": game.status.name,
        "solved": solved,
        "safe_revealed": safe_revealed,
        "safe_total": safe_total,
        "num_moves": game.num_moves,
        "final_grid": final_grid,
    }
    actions_sha256 = mod.sha256_prefixed(norm_actions)
    state_sha256 = mod.sha256_prefixed(state_payload)
    det_payload = {
        "game_id": mod.GAME_ID,
        "level_id": level_id,
        "rng_seed": seed,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "final_score": final_score,
        "solved": solved,
    }
    det_hash = mod.sha256_prefixed(det_payload)
    return {
        "final_score": float(final_score),
        "frames_or_moves": len(norm_actions),
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {
            "safe_revealed": safe_revealed,
            "safe_total": safe_total,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        },
    }


def _replay_peg_solitaire(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_peg_solitaire"
    mod = _load_py_module("_tasbench_ext_py_peg_solitaire", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"], evict_modules=("utils",))

    level_id = task["level_id"]
    base_id, _ = _strip_policy_suffix(level_id)
    board = next((b for b in mod.BOARDS if b["level_id"] == base_id), None)
    if board is None:
        raise ValueError(f"Unknown ext_py_peg_solitaire level_id: {level_id!r}")
    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_peg_solitaire actions must be a non-empty list of {'from': int, 'over': int, 'to': int} dicts")

    moves: list[tuple[int, int, int]] = []
    for i, a in enumerate(actions):
        if not isinstance(a, dict) or not all(_is_int(a.get(k)) for k in ("from", "over", "to")):
            raise ValueError(f"Invalid peg_solitaire action at index {i}: {a!r}")
        moves.append((int(a["from"]), int(a["over"]), int(a["to"])))

    initial_holes = sorted(board["holes"])
    remaining, solved, norm_actions = mod.verify_replay_upstream(initial_holes, moves)
    actions_sha = mod._sha256_json(norm_actions)
    state_obj = {
        "initial_holes": initial_holes,
        "final_pegs_remaining": remaining,
        "solved": solved,
        "goal_hole": mod.CENTER_HOLE,
    }
    state_sha = mod._sha256_json(state_obj)
    det_sha = mod._sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": level_id,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": remaining,
        "frames_or_moves": len(norm_actions),
        "solved": solved,
    })
    return {
        "final_score": float(remaining),
        "frames_or_moves": len(norm_actions),
        "determinism_hash": str(det_sha),
        "done": True,
        "solved": bool(solved),
        "info": {
            "remaining_pegs": remaining,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }


def _replay_kakuro(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_kakuro"
    mod = _load_py_module("_tasbench_ext_py_kakuro", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, _ = _strip_policy_suffix(level_id)
    puz = mod.PUZZLES.get(base_id)
    if puz is None:
        raise ValueError(f"Unknown ext_py_kakuro level_id: {level_id!r}")
    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_kakuro actions must be a non-empty list of cell placement dicts")
    for i, a in enumerate(actions):
        if not isinstance(a, dict) or not all(_is_int(a.get(k)) for k in ("r", "c", "value")):
            raise ValueError(f"Invalid kakuro action at index {i}: {a!r}")

    ver = mod.replay_and_verify(puz["board_text"], actions)
    final_score = (1000 if ver["solved"] else 0) + ver["cells_placed"]
    actions_sha = mod.sha256_hex(mod.canonical_json(actions))
    det_payload = {
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": int(task["rng_seed"]),
        "actions_sha256": actions_sha,
        "final_board": ver["final_board"],
        "final_score": final_score,
        "frames_or_moves": len(actions),
        "solved": ver["solved"],
    }
    det_hash = mod.sha256_hex(mod.canonical_json(det_payload))
    return {
        "final_score": float(final_score),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": bool(ver["solved"]),
        "info": {
            "cells_placed": ver["cells_placed"],
            "actions_sha256": actions_sha,
        },
    }


def _replay_peg_solitaire_ai(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_peg_solitaire_ai"
    mod = _load_py_module("_tasbench_ext_py_peg_solitaire_ai", ad_dir / "adapter.py", [ad_dir])
    upstream_mod = mod.load_upstream(mod.UPSTREAM_FILE)
    puzzles = mod.build_puzzles(upstream_mod)

    level_id = task["level_id"]
    base_id, _ = _strip_policy_suffix(level_id)
    puzzle = next((pz for pz in puzzles if pz["puzzle_id"] == base_id), None)
    if puzzle is None:
        raise ValueError(f"Unknown ext_py_peg_solitaire_ai level_id: {level_id!r}")
    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_peg_solitaire_ai actions must be a non-empty list of jump dicts")
    for i, a in enumerate(actions):
        if (
            not isinstance(a, dict)
            or not _is_int(a.get("i"))
            or not isinstance(a.get("from"), list) or len(a["from"]) != 2
            or not isinstance(a.get("over"), list) or len(a["over"]) != 2
            or not isinstance(a.get("to"), list) or len(a["to"]) != 2
        ):
            raise ValueError(f"Invalid peg_solitaire_ai action at index {i}: {a!r}")

    final_board = mod.replay_and_verify(upstream_mod, puzzle["board"], puzzle["goal"], actions)
    start_pegs = sum(1 for v in puzzle["board"] if v == 1)
    remaining_pegs = sum(1 for v in final_board if v == 1)
    pegs_removed = start_pegs - remaining_pegs
    solved = final_board == puzzle["goal"]
    final_score = (1000 if solved else 0) + pegs_removed

    actions_sha = mod.canonical_sha256(actions)
    state_sha = mod.canonical_sha256({
        "puzzle_id": puzzle["puzzle_id"],
        "start_board": puzzle["board"],
        "goal_board": puzzle["goal"],
        "final_board": final_board,
        "solved": solved,
        "pegs_removed": pegs_removed,
        "remaining_pegs": remaining_pegs,
    })
    det_sha = mod.canonical_sha256({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.UPSTREAM_COMMIT,
        "level_id": level_id,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "frames_or_moves": len(actions),
        "solved": solved,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_sha),
        "done": True,
        "solved": bool(solved),
        "info": {
            "remaining_pegs": remaining_pegs,
            "pegs_removed": pegs_removed,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }


def _replay_klotski_solver(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_klotski_solver"
    mod = _load_py_module("_tasbench_ext_py_klotski_solver", ad_dir / "adapter.py", [ad_dir])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    spec = next((b for b in mod.BOARDS if b["level_id"] == base_id), None)
    if spec is None:
        raise ValueError(f"Unknown ext_py_klotski_solver level_id: {level_id!r}")
    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_klotski_solver actions must be a non-empty list of {'from', 'to', 'dir'} dicts")
    for i, a in enumerate(actions):
        if (
            not isinstance(a, dict)
            or not isinstance(a.get("from"), list)
            or len(a["from"]) != 2
            or not isinstance(a.get("to"), list)
            or len(a["to"]) != 2
        ):
            raise ValueError(f"Invalid klotski_solver action at index {i}: {a!r}")

    up = mod.load_upstream()
    try:
        solved, final_board, _ = mod.replay_verify(up, spec["board"], actions)
    except AssertionError as exc:
        raise ValueError(f"Illegal klotski_solver move: {exc}") from exc

    actions_sha256 = mod.sha256_json(actions)
    state_sha256 = mod.sha256_json(final_board)
    det_payload = {
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": spec["level_id"],
        "policy": policy,
        "solved": solved,
        "move_count": len(actions),
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    }
    det_hex = mod.sha256_json(det_payload)
    return {
        "final_score": float(len(actions)),
        "frames_or_moves": len(actions),
        "determinism_hash": f"sha256:{det_hex}",
        "done": True,
        "solved": bool(solved),
        "info": {
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        },
    }


def _replay_nonogram_shinbatsu(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_nonogram_shinbatsu"
    mod = _load_py_module("_tasbench_ext_py_nonogram_shinbatsu", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    puzzle = next((p for p in mod.PUZZLES if p["puzzle_id"] == base_id), None)
    if puzzle is None:
        raise ValueError(f"Unknown ext_py_nonogram_shinbatsu level_id: {level_id!r}")
    row_clues, col_clues = mod.get_clues(puzzle)
    h, w = len(row_clues), len(col_clues)
    total_cells = h * w

    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_nonogram_shinbatsu actions must be a non-empty list of cell dicts")

    board = [["?" for _ in range(w)] for _ in range(h)]
    for i, a in enumerate(actions):
        if not isinstance(a, dict) or not (_is_int(a.get("r")) and _is_int(a.get("c"))):
            raise ValueError(f"Invalid nonogram_shinbatsu action at index {i}: {a!r}")
        r, c, val = int(a["r"]), int(a["c"]), a.get("value")
        if not (0 <= r < h and 0 <= c < w) or val not in ("#", "X", "O", ".", " ", "1", "0"):
            raise ValueError(f"Out-of-bounds or invalid value at index {i}: {a!r}")
        board[r][c] = val

    solved, clues_valid, remaining = mod.verify_board(board, row_clues, col_clues)
    resolved = total_cells - remaining
    final_score = resolved + (1000 if solved else 0)
    det_hash = mod.sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "puzzle_id": puzzle["puzzle_id"],
        "policy": policy,
        "actions": actions,
        "final_board": board,
        "solved": solved,
        "final_score": final_score,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": bool(solved),
        "info": {
            "clues_valid": bool(clues_valid),
            "cells_resolved": resolved,
        },
    }


def _replay_nonograms_bbukaty(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_nonograms_bbukaty"
    mod = _load_py_module("_tasbench_ext_py_nonograms_bbukaty", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    puzzle = next((p for p in mod.PUZZLES if p["puzzle_id"] == base_id), None)
    if puzzle is None:
        raise ValueError(f"Unknown ext_py_nonograms_bbukaty level_id: {level_id!r}")
    target = mod._normalize_target_grid(puzzle["grid"])
    row_clues, col_clues = mod.derive_clues(target)
    h, w = len(row_clues), len(col_clues)
    total_cells = h * w

    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_nonograms_bbukaty actions must be a non-empty list of cell dicts")

    grid = [["?" for _ in range(w)] for _ in range(h)]
    for i, a in enumerate(actions):
        if not isinstance(a, dict) or not (_is_int(a.get("r")) and _is_int(a.get("c"))):
            raise ValueError(f"Invalid nonograms_bbukaty action at index {i}: {a!r}")
        r, c, val = int(a["r"]), int(a["c"]), a.get("value")
        if not (0 <= r < h and 0 <= c < w) or val not in ("#", "X", "O", ".", " ", "1", "0"):
            raise ValueError(f"Out-of-bounds or invalid value at index {i}: {a!r}")
        grid[r][c] = val

    solved, clues_valid, remaining = mod.verify_grid(grid, row_clues, col_clues)
    resolved = total_cells - remaining
    final_score = resolved + (1000 if solved else 0)
    det_hash = mod.sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "puzzle_id": puzzle["puzzle_id"],
        "policy": policy,
        "actions": actions,
        "final_grid": grid,
        "solved": solved,
        "final_score": final_score,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": bool(solved),
        "info": {
            "clues_valid": bool(clues_valid),
            "cells_resolved": resolved,
        },
    }


def _replay_15puzzle_milan(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_15puzzle_milan"
    mod = _load_py_module("_tasbench_ext_py_15puzzle_milan", ad_dir / "adapter.py", [ad_dir])

    level_id = task["level_id"]
    instances = mod.generate_instances()
    inst = next((x for x in instances if x["level_id"] == level_id), None)
    if inst is None:
        raise ValueError(f"Unknown ext_py_15puzzle_milan level_id: {level_id!r}")
    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_15puzzle_milan actions must be a non-empty list of U/D/L/R strings")
    for i, a in enumerate(actions):
        if a not in ("U", "D", "L", "R"):
            raise ValueError(f"Invalid 15puzzle_milan move at index {i}: {a!r}")

    start_pos = inst["board"]
    final_pos, invalid_moves = mod.apply_moves(start_pos, actions)
    if invalid_moves > 0:
        raise ValueError(f"15puzzle_milan replay had {invalid_moves} invalid move(s)")

    actually_solved = final_pos == mod.GOAL_POS
    final_md = mod.HEURISTIC.heuristic_manhattan_distance(final_pos)
    variant = str(task.get("replay_params", {}).get("variant", "tas_idastar"))
    det_payload = {
        "game_id": mod.ADAPTER_ID,
        "commit_sha": mod.UPSTREAM_COMMIT,
        "level_id": inst["level_id"],
        "variant": variant,
        "board_sha256": mod.sha256_json(start_pos),
        "actions_sha256": mod.sha256_json(actions),
        "state_sha256": mod.sha256_json(final_pos),
        "solved": actually_solved,
    }
    det_hash = mod.sha256_json(det_payload)
    moves = len(actions)
    final_score = moves if actually_solved else 1000 + final_md
    return {
        "final_score": float(final_score),
        "frames_or_moves": moves,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": bool(actually_solved),
        "info": {
            "final_manhattan": final_md,
        },
    }


def _replay_gliderkite_puzzle15(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_gliderkite_puzzle15"
    mod = _load_py_module("_tasbench_ext_py_gliderkite_puzzle15", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    spec = next((p for p in mod.PUZZLES if p["id"] == base_id), None)
    if spec is None:
        raise ValueError(f"Unknown ext_py_gliderkite_puzzle15 level_id: {level_id!r}")
    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_gliderkite_puzzle15 actions must be a non-empty list of move dicts")

    raw_moves: list[tuple[int, int]] = []
    for i, a in enumerate(actions):
        if not isinstance(a, dict) or not (_is_int(a.get("from_idx")) and _is_int(a.get("to_idx"))):
            raise ValueError(f"Invalid gliderkite_puzzle15 action at index {i}: {a!r}")
        raw_moves.append((int(a["from_idx"]), int(a["to_idx"])))

    initial_board = mod._make_board(spec["walk_steps"], spec["seed"])
    final_board, norm_actions = mod._replay_and_verify(initial_board, raw_moves)
    solved = bool(mod.puzzle15.is_solved(final_board))
    final_manhattan = int(mod.puzzle15.manhattan_dist(final_board))
    moves = len(norm_actions)
    final_score = (1000 - moves) if solved else max(0, 100 - final_manhattan)
    agent_id = "baseline_greedy_manhattan" if policy == "baseline" else "tas_upstream_solver"
    det_payload = {
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": level_id,
        "agent_id": agent_id,
        "rng_seed": spec["seed"],
        "initial_board": initial_board,
        "actions_sha256": mod._sha256_prefixed(norm_actions),
        "state_sha256": mod._sha256_prefixed(final_board),
        "solved": solved,
        "moves": moves,
        "final_score": final_score,
    }
    det_hash = mod._sha256_prefixed(det_payload)
    return {
        "final_score": float(final_score),
        "frames_or_moves": moves,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {
            "final_manhattan": final_manhattan,
        },
    }


def _replay_billiards(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_billiards"
    mod = _load_py_module("_tasbench_ext_py_billiards", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream" / "src"])

    level_id = task["level_id"]
    sc = next((s for s in mod.SCENARIOS if s.level_id == level_id), None)
    if sc is None:
        raise ValueError(f"Unknown ext_py_billiards level_id: {level_id!r}")
    if not isinstance(actions, list) or not actions:
        raise ValueError("ext_py_billiards actions must be a non-empty list of {'angle_rad': float, 'speed': float} dicts")
    for i, a in enumerate(actions):
        if (
            not isinstance(a, dict)
            or not isinstance(a.get("angle_rad"), (int, float))
            or isinstance(a.get("angle_rad"), bool)
            or not isinstance(a.get("speed"), (int, float))
            or isinstance(a.get("speed"), bool)
        ):
            raise ValueError(f"Invalid billiards shot at index {i}: {a!r}")

    run = mod.run_episode(sc, actions)
    agent_id = str(task.get("replay_params", {}).get("agent_id", "tas_coarse_to_fine"))
    det_payload = {
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": sc.level_id,
        "rng_seed": int(task["rng_seed"]),
        "agent_id": agent_id,
        "actions_sha256": mod._sha256_json(actions),
        "state_sha256": mod._sha256_json(run),
    }
    det_hash = mod._sha256_json(det_payload)
    return {
        "final_score": float(run["final_score"]),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": bool(run["solved"]),
        "info": {
            "potted_count": run.get("potted_count"),
            "scratches": run.get("scratches"),
        },
    }


_HANDLERS = {
    "ext_py_aschmied_klotski": _replay_aschmied_klotski,
    "ext_py_rhdzmota_minesweeper": _replay_rhdzmota_minesweeper,
    "ext_py_minesweeper_cash": _replay_minesweeper_cash,
    "ext_py_peg_solitaire": _replay_peg_solitaire,
    "ext_py_kakuro": _replay_kakuro,
    "ext_py_peg_solitaire_ai": _replay_peg_solitaire_ai,
    "ext_py_klotski_solver": _replay_klotski_solver,
    "ext_py_nonogram_shinbatsu": _replay_nonogram_shinbatsu,
    "ext_py_nonograms_bbukaty": _replay_nonograms_bbukaty,
    "ext_py_15puzzle_milan": _replay_15puzzle_milan,
    "ext_py_gliderkite_puzzle15": _replay_gliderkite_puzzle15,
    "ext_py_billiards": _replay_billiards,
}


def replay_python_ext(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    """Dispatch one deterministic replay against a pure-Python external adapter."""
    py_adapter = task["py_adapter"]
    handler = _HANDLERS.get(py_adapter)
    if handler is None:
        raise ValueError(f"Unsupported python_ext adapter: {py_adapter!r}")
    return handler(task, actions, repo_root)
