#!/usr/bin/env python3
"""Shared deterministic double-run evaluator for TASBench Harbor v1.0 tasks.

Supports three unified adapter classes without duplicating any game kernels:
  1. `python_base_env`  : Any `BaseEnv` subclass in `harness/envs/*.py`
                          (env_2048, env_sokoban, env_flappy, env_snake,
                           tetris, minesweeper, celeste_micro, iwanna_micro,
                           touhou_micro, snake_12x12, drift_race_2d,
                           ricochet_robots, ddnet_hook_micro, rhythm_4k,
                           game_of_life_gun, etc.).
  2. `python_micro`     : Custom-API Python micro-environments in `harness/envs/`
                          (pvz_rhythm_micro, pvz_micro, clash_perfect_micro,
                           nonogram).
  3. `python_ext`       : Self-contained pure-Python external adapters under
                          `harness/adapters/ext_py_*/` via `harbor/runtime/py_ext_replay.py`.
  4. `js_node`          : Zero-dependency Node.js adapters under `harness/adapters/`
                          via the shared `harbor/runtime/js_replay.mjs` bridge.
"""
from __future__ import annotations

import importlib
import json
import math
import re
import subprocess
import sys
from pathlib import Path
from typing import Any


class SolutionError(ValueError):
    """Raised when a candidate solution file or action tape is malformed or illegal."""


def load_solution(path: Path, expected_game_id: str | None = None) -> dict[str, Any]:
    """Load and structurally validate a candidate `/app/solution.json` file."""
    if not path.exists():
        raise SolutionError(f"Solution file not found: {path}")
    try:
        raw = path.read_text(encoding="utf-8")
        data = json.loads(raw)
    except OSError as exc:
        raise SolutionError(f"Unable to read solution file: {exc}") from exc
    except json.JSONDecodeError as exc:
        raise SolutionError(f"Invalid JSON in solution file: {exc}") from exc

    if not isinstance(data, dict):
        raise SolutionError("Solution payload must be a JSON object")
    if "actions" not in data or not isinstance(data["actions"], list):
        raise SolutionError("Solution payload must contain an 'actions' JSON array")

    if expected_game_id is not None and "game_id" in data:
        if data["game_id"] != expected_game_id:
            raise SolutionError(
                f"game_id mismatch: solution has {data['game_id']!r}, expected {expected_game_id!r}"
            )
    return data


def _ensure_repo_on_path(repo_root: Path) -> None:
    root_str = str(repo_root.resolve())
    if root_str not in sys.path:
        sys.path.insert(0, root_str)


def _is_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def validate_actions_schema(actions: list[Any], schema: dict[str, Any] | None) -> None:
    """Strictly validate action types/values so corrupted tapes never silently pass as no-ops."""
    if not schema:
        return
    kind = schema.get("kind")
    max_len = int(schema.get("max_length", 200000))
    if len(actions) > max_len:
        raise SolutionError(f"Action tape length {len(actions)} exceeds max_length {max_len}")
    if schema.get("non_empty") and len(actions) == 0:
        raise SolutionError("Action tape must be non-empty")

    if kind == "str_enum":
        allowed = set(schema["values"])
        for i, act in enumerate(actions):
            if not isinstance(act, str) or act not in allowed:
                raise SolutionError(f"Invalid action at index {i}: {act!r} not in {sorted(allowed)}")

    elif kind == "int_range":
        lo = int(schema["min"])
        hi = int(schema["max"])
        for i, act in enumerate(actions):
            if not _is_int(act) or not (lo <= act <= hi):
                raise SolutionError(f"Invalid integer action at index {i}: {act!r} not in [{lo}, {hi}]")

    elif kind == "int_tuple":
        bounds: list[list[int]] = schema["bounds"]
        for i, act in enumerate(actions):
            if not isinstance(act, list) or len(act) != len(bounds):
                raise SolutionError(f"Invalid tuple action at index {i}: expected len {len(bounds)}, got {act!r}")
            for j, (lo, hi) in enumerate(bounds):
                if not _is_int(act[j]) or not (lo <= act[j] <= hi):
                    raise SolutionError(
                        f"Action[{i}][{j}]={act[j]!r} out of range [{lo}, {hi}]"
                    )

    elif kind == "tagged_coord":
        allowed_tags = set(schema["tags"])
        r_max = int(schema["max_row"])
        c_max = int(schema["max_col"])
        for i, act in enumerate(actions):
            if not isinstance(act, list) or len(act) != 3:
                raise SolutionError(f"Invalid tagged_coord action at index {i}: {act!r}")
            tag, r, c = act
            if not isinstance(tag, str) or tag not in allowed_tags:
                raise SolutionError(f"Invalid action tag at index {i}: {tag!r}")
            if not (_is_int(r) and _is_int(c) and 0 <= r < r_max and 0 <= c < c_max):
                raise SolutionError(f"Out-of-bounds coord at index {i}: ({r!r}, {c!r})")

    elif kind == "robot_dir":
        max_robots = int(schema["num_robots"])
        allowed_dirs = set(schema["dirs"])
        for i, act in enumerate(actions):
            if not isinstance(act, list) or len(act) != 2:
                raise SolutionError(f"Invalid robot_dir action at index {i}: {act!r}")
            rid, d = act
            if not (_is_int(rid) and 0 <= rid < max_robots):
                raise SolutionError(f"Invalid robot index at action[{i}]: {rid!r}")
            if not isinstance(d, str) or d not in allowed_dirs:
                raise SolutionError(f"Invalid direction at action[{i}]: {d!r}")

    elif kind == "gol_gun":
        size = int(schema.get("grid_size", 24))
        for i, act in enumerate(actions):
            if not isinstance(act, list) or len(act) == 0:
                raise SolutionError(f"Invalid game_of_life_gun action at index {i}: {act!r}")
            op = act[0]
            if op == "place":
                if len(act) != 3 or not (_is_int(act[1]) and _is_int(act[2])):
                    raise SolutionError(f"Invalid place action at index {i}: {act!r}")
                if not (0 <= act[1] < size and 0 <= act[2] < size):
                    raise SolutionError(f"Out-of-bounds place coord at index {i}: {act!r}")
            elif op in ("tick", "start"):
                if len(act) != 1:
                    raise SolutionError(f"Invalid {op} action at index {i}: {act!r}")
            elif op == "run":
                if len(act) != 2 or not _is_int(act[1]) or act[1] <= 0:
                    raise SolutionError(f"Invalid run action at index {i}: {act!r}")
            else:
                raise SolutionError(f"Unknown game_of_life_gun op at index {i}: {op!r}")

    elif kind == "celeste_str":
        valid_tokens = {"L", "R", "U", "D", "J", "G", "X"}
        for i, act in enumerate(actions):
            if not isinstance(act, str):
                raise SolutionError(f"Invalid celeste action at index {i}: {act!r}")
            if act == "" or act == "NOOP":
                continue
            parts = act.split("+") if "+" in act else list(act)
            if not parts or any(p not in valid_tokens for p in parts):
                raise SolutionError(f"Invalid celeste action token at index {i}: {act!r}")

    elif kind == "touhou_str":
        valid_dirs = {"STAY", "N", "U", "D", "L", "R", "UL", "UR", "DL", "DR"}
        for i, act in enumerate(actions):
            if not isinstance(act, str) or not act:
                raise SolutionError(f"Invalid touhou action at index {i}: {act!r}")
            tok = act[2:] if act.startswith("F_") else act
            if tok not in valid_dirs:
                raise SolutionError(f"Invalid touhou action at index {i}: {act!r}")

    elif kind == "str_regex":
        pattern = re.compile(schema["pattern"])
        for i, act in enumerate(actions):
            if not isinstance(act, str) or not pattern.fullmatch(act):
                raise SolutionError(
                    f"Action at index {i} ({act!r}) does not match pattern {schema['pattern']!r}"
                )

    elif kind == "tagged_ints":
        allowed_tags = set(schema["tags"])
        bounds = schema["bounds"]
        expected_len = 1 + len(bounds)
        for i, act in enumerate(actions):
            if not isinstance(act, list) or len(act) != expected_len:
                raise SolutionError(
                    f"Invalid tagged_ints action at index {i}: expected len {expected_len}, got {act!r}"
                )
            tag = act[0]
            if not isinstance(tag, str) or tag not in allowed_tags:
                raise SolutionError(f"Invalid action tag at index {i}: {tag!r}")
            for j, (lo, hi) in enumerate(bounds):
                val = act[j + 1]
                if not _is_int(val) or not (lo <= val <= hi):
                    raise SolutionError(
                        f"Action[{i}][{j + 1}]={val!r} out of range [{lo}, {hi}]"
                    )

    elif kind == "water_jug":
        num_jugs = int(schema.get("num_jugs", 3))
        for i, act in enumerate(actions):
            if not isinstance(act, list) or len(act) < 2:
                raise SolutionError(f"Invalid water_jug action at index {i}: {act!r}")
            op = act[0]
            if op in ("fill", "empty"):
                if len(act) != 2 or not (_is_int(act[1]) and 0 <= act[1] < num_jugs):
                    raise SolutionError(f"Invalid water_jug {op} action at index {i}: {act!r}")
            elif op == "pour":
                if len(act) != 3 or not (
                    _is_int(act[1]) and _is_int(act[2]) and 0 <= act[1] < num_jugs and 0 <= act[2] < num_jugs
                ):
                    raise SolutionError(f"Invalid water_jug pour action at index {i}: {act!r}")
            else:
                raise SolutionError(f"Unknown water_jug op at index {i}: {op!r}")


def _extract_solved_flag(info: dict[str, Any], env: Any) -> bool | None:
    """Best-effort extraction of solved/cleared/won boolean from env or last step info."""
    for key in ("solved", "won", "cleared", "finished", "cleared_40", "goal_reached", "reached_summit", "win"):
        if key in info and isinstance(info[key], bool):
            return info[key]
    for attr in ("solved", "won", "cleared", "finished", "reached_summit"):
        val = getattr(env, attr, None)
        if isinstance(val, bool):
            return val
    return None


def _replay_python_base_env(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    _ensure_repo_on_path(repo_root)
    validate_actions_schema(actions, task.get("action_schema"))

    module_path = task["env_module"]
    class_name = task["env_class"]
    mod = importlib.import_module(module_path)
    env_cls = getattr(mod, class_name)

    level_id = task["level_id"]
    rng_seed = int(task["rng_seed"])

    env = env_cls()
    env.reset(seed=rng_seed, level_id=level_id)
    done = False
    steps = 0
    last_info: dict[str, Any] = {}
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1

    solved = _extract_solved_flag(last_info, env)
    return {
        "final_score": float(env.score()),
        "frames_or_moves": int(steps),
        "determinism_hash": str(env.state_hash()),
        "done": bool(done),
        "solved": solved,
        "info": last_info,
    }


def _replay_pvz_rhythm_micro(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    _ensure_repo_on_path(repo_root)
    from harness.envs.pvz_rhythm_micro import INSTANTS, PvZRhythmMicroEnv

    allowed_actions = {"cob", *INSTANTS.keys()}
    by_tick: dict[int, list[dict[str, Any]]] = {}
    for i, act in enumerate(actions):
        if not isinstance(act, dict):
            raise SolutionError(f"pvz_rhythm_micro action[{i}] must be a dict, got {act!r}")
        if "tick_cs" not in act or not _is_int(act["tick_cs"]) or act["tick_cs"] < 0:
            raise SolutionError(f"pvz_rhythm_micro action[{i}] missing valid integer 'tick_cs'")
        kind = act.get("action")
        if not isinstance(kind, str) or kind not in allowed_actions:
            raise SolutionError(f"pvz_rhythm_micro action[{i}] invalid action kind: {kind!r}")
        t = int(act["tick_cs"])
        by_tick.setdefault(t, []).append({k: v for k, v in act.items() if k != "tick_cs"})

    env = PvZRhythmMicroEnv(task["level_id"], seed=int(task["rng_seed"]))
    while not env.done:
        env.step(by_tick.get(env.tick))
    summary = env.summary()
    digest = env.state_digest()
    return {
        "final_score": float(summary["score"]),
        "frames_or_moves": int(summary["tick_cs"]),
        "determinism_hash": f"sha256:{digest}",
        "done": bool(env.done),
        "solved": bool(summary["won"]),
        "info": summary,
    }


def _replay_pvz_micro(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    _ensure_repo_on_path(repo_root)
    from harness.envs.pvz_micro import COLS, PLANTS, ROWS, PvZMicroEnv

    by_tick: dict[int, tuple[str, int, int]] = {}
    for i, act in enumerate(actions):
        if not isinstance(act, dict):
            raise SolutionError(f"pvz_micro action[{i}] must be a dict, got {act!r}")
        tick = act.get("tick")
        plant = act.get("plant")
        row = act.get("row")
        col = act.get("col")
        if not _is_int(tick) or tick < 0:
            raise SolutionError(f"pvz_micro action[{i}] invalid tick: {tick!r}")
        if not isinstance(plant, str) or plant not in PLANTS:
            raise SolutionError(f"pvz_micro action[{i}] invalid plant: {plant!r}")
        if not (_is_int(row) and _is_int(col) and 0 <= row < ROWS and 0 <= col < COLS):
            raise SolutionError(f"pvz_micro action[{i}] invalid (row, col): ({row!r}, {col!r})")
        if tick in by_tick:
            raise SolutionError(f"pvz_micro duplicate action on tick {tick}")
        by_tick[tick] = (plant, row, col)

    env = PvZMicroEnv(task["level_id"], seed=int(task["rng_seed"]))
    while not env.done:
        env.step(by_tick.get(env.tick))
    summary = env.summary()
    digest = env.state_digest()
    return {
        "final_score": float(summary["score"]),
        "frames_or_moves": int(summary["tick"]),
        "determinism_hash": f"sha256:{digest}",
        "done": bool(env.done),
        "solved": bool(summary["won"]),
        "info": summary,
    }


def _replay_clash_perfect_micro(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    _ensure_repo_on_path(repo_root)
    from harness.envs import clash_perfect_micro as cpm

    level_id = task["level_id"]
    if level_id == "ranged_vs_swarm":
        if len(actions) != 1 or not isinstance(actions[0], dict):
            raise SolutionError("ranged_vs_swarm expects exactly 1 action dict")
        a = actions[0]
        if a.get("card") != "princess_analog":
            raise SolutionError(f"Expected card 'princess_analog', got {a.get('card')!r}")
        x, y, t = a.get("x"), a.get("y"), a.get("tick")
        if not (_is_int(x) and _is_int(y) and _is_int(t)):
            raise SolutionError(f"Invalid integer fields in action: {a!r}")
        if x not in cpm.RANGED_SPACE_X or y not in cpm.RANGED_SPACE_Y or t not in cpm.RANGED_SPACE_T:
            raise SolutionError(f"Action ({x}, {y}, {t}) outside legal ranged_vs_swarm search space")
        res = cpm.simulate_ranged_vs_swarm(x, y, t)
    elif level_id == "melee_noncontiguous_hole":
        if len(actions) != 1 or not isinstance(actions[0], dict):
            raise SolutionError("melee_noncontiguous_hole expects exactly 1 action dict")
        a = actions[0]
        if a.get("card") != "lumberjack_analog":
            raise SolutionError(f"Expected card 'lumberjack_analog', got {a.get('card')!r}")
        x, y, t = a.get("x"), a.get("y"), a.get("tick")
        if not (_is_int(x) and _is_int(y) and _is_int(t)):
            raise SolutionError(f"Invalid integer fields in action: {a!r}")
        if x not in cpm.MELEE_SPACE_X or y not in cpm.MELEE_SPACE_Y or t not in cpm.MELEE_SPACE_T:
            raise SolutionError(f"Action ({x}, {y}, {t}) outside legal melee search space")
        res = cpm.simulate_melee_noncontiguous_hole(x, y, t)
    elif level_id == "runner_two_card_combo":
        if len(actions) != 2 or not all(isinstance(a, dict) for a in actions):
            raise SolutionError("runner_two_card_combo expects exactly 2 action dicts")
        c1, c2 = actions
        if c1.get("card") != "cannon_analog" or c2.get("card") not in ("reset_spell_analog", "snowball_reset_analog"):
            raise SolutionError(f"Unexpected cards: {c1.get('card')!r}, {c2.get('card')!r}")
        vals = [c1.get("x"), c1.get("y"), c1.get("tick"), c2.get("y"), c2.get("tick")]
        if not all(_is_int(v) for v in vals):
            raise SolutionError(f"Invalid integer fields in actions: {actions!r}")
        x1, y1, t1, y2, t2 = vals
        if (
            x1 not in cpm.C1_X
            or y1 not in cpm.C1_Y
            or t1 not in cpm.C1_T
            or y2 not in cpm.C2_Y
            or t2 not in cpm.C2_T
        ):
            raise SolutionError(f"Combo {vals} outside legal runner_two_card_combo space")
        res = cpm.simulate_runner_two_card_combo(x1, y1, t1, y2, t2)
    else:
        raise SolutionError(f"Unsupported clash_perfect_micro level_id: {level_id!r}")

    return {
        "final_score": float(res.score),
        "frames_or_moves": int(res.ticks),
        "determinism_hash": str(res.determinism_hash),
        "done": True,
        "solved": bool(res.won),
        "info": {
            "won": res.won,
            "tower_hp": res.tower_hp,
            "tower_damage": res.tower_damage,
            "enemies_alive": res.enemies_alive,
        },
    }


def _replay_nonogram(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    _ensure_repo_on_path(repo_root)
    from harness.envs.nonogram import NonogramEnv

    validate_actions_schema(actions, task.get("action_schema"))
    env = NonogramEnv(level_id=task["level_id"], seed=int(task["rng_seed"]))
    info: dict[str, Any] = {}
    for act in actions:
        _, _, _, info = env.step(act)
    return {
        "final_score": float(env.score()),
        "frames_or_moves": int(env.moves),
        "determinism_hash": str(env.state_hash()),
        "done": bool(env.solved or env.moves >= env.height * env.width),
        "solved": bool(env.solved),
        "info": {
            "moves": env.moves,
            "errors": env.errors,
            "clue_mismatches": info.get("clue_mismatches", env._clue_mismatches()),
            "solved": env.solved,
        },
    }


def _replay_js_node(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    bridge = Path(__file__).resolve().parent / "js_replay.mjs"
    req = {
        "repo_root": str(repo_root.resolve()),
        "adapter": task["js_adapter"],
        "level_id": task["level_id"],
        "rng_seed": int(task["rng_seed"]),
        "actions": actions,
    }
    proc = subprocess.run(
        ["node", str(bridge)],
        input=json.dumps(req),
        capture_output=True,
        text=True,
        timeout=int(task.get("replay_timeout_sec", 60)),
        check=False,
    )
    stdout = proc.stdout.strip()
    try:
        payload = json.loads(stdout.splitlines()[-1]) if stdout else {}
    except json.JSONDecodeError as exc:
        raise SolutionError(
            f"JS bridge non-JSON output (rc={proc.returncode}): {stdout[:200]} | stderr={proc.stderr[:200]}"
        ) from exc

    if proc.returncode != 0 or not payload.get("ok"):
        raise SolutionError(payload.get("error") or proc.stderr.strip() or f"JS replay failed (rc={proc.returncode})")

    return {
        "final_score": float(payload["final_score"]),
        "frames_or_moves": int(payload["frames_or_moves"]),
        "determinism_hash": str(payload["determinism_hash"]),
        "done": True,
        "solved": payload.get("solved"),
        "info": payload.get("info", {}),
    }


def _replay_python_ext(
    task: dict[str, Any], actions: list[Any], repo_root: Path
) -> dict[str, Any]:
    _ensure_repo_on_path(repo_root)
    runtime_dir = str(Path(__file__).resolve().parent)
    if runtime_dir not in sys.path:
        sys.path.insert(0, runtime_dir)
    from py_ext_replay import replay_python_ext

    try:
        return replay_python_ext(task, actions, repo_root)
    except (ValueError, KeyError, TypeError, AssertionError) as exc:
        raise SolutionError(str(exc)) from exc


def replay_once(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    """Dispatch one deterministic replay according to `task['adapter_type']`."""
    adapter_type = task["adapter_type"]
    if adapter_type == "python_base_env":
        return _replay_python_base_env(task, actions, repo_root)
    if adapter_type == "python_micro":
        micro = task["micro_handler"]
        if micro == "pvz_rhythm_micro":
            return _replay_pvz_rhythm_micro(task, actions, repo_root)
        if micro == "pvz_micro":
            return _replay_pvz_micro(task, actions, repo_root)
        if micro == "clash_perfect_micro":
            return _replay_clash_perfect_micro(task, actions, repo_root)
        if micro == "nonogram":
            return _replay_nonogram(task, actions, repo_root)
        raise SolutionError(f"Unknown python_micro handler: {micro!r}")
    if adapter_type == "python_ext":
        return _replay_python_ext(task, actions, repo_root)
    if adapter_type == "js_node":
        return _replay_js_node(task, actions, repo_root)
    raise SolutionError(f"Unknown adapter_type: {adapter_type!r}")


def compute_reward(task: dict[str, Any], result: dict[str, Any]) -> tuple[float, float]:
    """Compute normalized Harbor reward in [0.0, 1.0] plus unclamped raw_progress."""
    require_solved = bool(task.get("require_solved", False))
    if require_solved and result.get("solved") is not True:
        return 0.0, 0.0

    score = float(result["final_score"])
    if not math.isfinite(score):
        return 0.0, 0.0

    baseline = float(task["baseline_score"])
    reference = float(task["reference_score"])
    higher_is_better = bool(task["higher_is_better"])

    if abs(reference - baseline) < 1e-12:
        # Binary/exact threshold task (e.g. clash_perfect_micro where win=1000.0)
        passed = (score >= reference - 1e-9) if higher_is_better else (score <= reference + 1e-9)
        return (1.0, 1.0) if passed else (0.0, 0.0)

    if higher_is_better:
        raw_progress = (score - baseline) / (reference - baseline)
    else:
        raw_progress = (baseline - score) / (baseline - reference)

    reward = max(0.0, min(1.0, raw_progress))
    return round(reward, 6), round(raw_progress, 6)


def evaluate_solution(
    task: dict[str, Any],
    solution_path: Path,
    repo_root: Path,
) -> dict[str, Any]:
    """Perform double-run deterministic verification and Harbor reward scoring."""
    sol = load_solution(solution_path, expected_game_id=task.get("game_id"))
    actions = sol["actions"]

    r1 = replay_once(task, actions, repo_root)
    r2 = replay_once(task, actions, repo_root)

    deterministic = (
        r1["determinism_hash"] == r2["determinism_hash"]
        and r1["final_score"] == r2["final_score"]
        and r1["frames_or_moves"] == r2["frames_or_moves"]
    )
    if not deterministic:
        return {
            "task_id": task["task_id"],
            "game_id": task["game_id"],
            "level_id": task["level_id"],
            "rng_seed": task["rng_seed"],
            "deterministic": False,
            "reward": 0.0,
            "raw_progress": 0.0,
            "final_score": r1["final_score"],
            "frames_or_moves": r1["frames_or_moves"],
            "determinism_hash": r1["determinism_hash"],
            "run2_hash": r2["determinism_hash"],
            "solved": r1.get("solved"),
            "error": (
                f"Double-run determinism failure: run1={r1['determinism_hash']} "
                f"vs run2={r2['determinism_hash']}"
            ),
        }

    reward, raw_progress = compute_reward(task, r1)
    return {
        "task_id": task["task_id"],
        "game_id": task["game_id"],
        "level_id": task["level_id"],
        "rng_seed": task["rng_seed"],
        "deterministic": True,
        "reward": reward,
        "raw_progress": raw_progress,
        "final_score": r1["final_score"],
        "frames_or_moves": r1["frames_or_moves"],
        "baseline_score": task["baseline_score"],
        "reference_score": task["reference_score"],
        "higher_is_better": task["higher_is_better"],
        "determinism_hash": r1["determinism_hash"],
        "solved": r1.get("solved"),
        "actions_count": len(actions),
        "info": r1.get("info", {}),
    }
