#!/usr/bin/env python3
"""Harbor v1.0 shared deterministic double-run verifier for native C / C++ expansion tasks (tasbench-ncpp-*).

Strictly additive companion to `harbor/runtime/verify_native_c.py` with the exact same CLI,
env var, `report.json`, and `reward.txt` contract, and zero system temp-directory writes.

Compiles portable C/C++ engines on demand from vendored sources under
`harness/adapters/<game_id>/` into a caller-owned local build cache
(`HARBOR_NATIVE_CPP_CACHE_DIR` or `<log_dir>/_cpp_build_cache`) and invokes
precompiled arm64 binaries under `harness/adapters/` strictly read-only.

Supported `engine_kind` handlers:
  - `c_libroguelike`        : Source-compiled C99 `ext_c_libroguelike` (`driver.c` + `upstream/roguelike.h`)
  - `c_tengine_tetris`      : Source-compiled C11 `ext_c_tengine_tetris` (`driver.c` + `upstream/tengine.c`)
  - `c_minesolve`           : Source-compiled C11 `ext_c_minesolve` (`driver.c` + `upstream/src/lib/*.c`)
  - `c_quoridor`            : Source-compiled C `ext_c_quoridor` (`upstream/src/*.c` + `upstream/modules/*.c`, live QTP replay)
  - `cpp_pentomino_solver`  : Source-compiled C++11 `ext_cpp_pentomino_solver` (`driver.cpp` + `upstream_pieces.h`, live geometry + DLX check)
  - `cpp_sokoban_amanekai`  : Source-compiled C++17 `ext_cpp_sokoban_amanekai` (`driver.cpp` + `levels.json`, live C++ replay)
  - `cpp_latent_sokoban`    : Source-compiled C++17 `ext_cpp_latent_sokoban` (`harness.cpp`, live C++ replay)
  - `c_misterqueen`         : Precompiled arm64 C99 `ext_c_chess_misterqueen/bin/misterqueen`
  - `uci_chess_suite`       : Precompiled arm64 C/C++ UCI suites (`baislicka_wac_d9/d12/d14`, `chal_d8`, `ssehc_d8`, `soloengine_d16`)
  - `c_rogue544`            : Precompiled arm64 C `ext_c_rogue544/bin/rogue54` (live PTY replay, `ext_c_rogue544` & `ext_c_rogue544_deep`)
"""
from __future__ import annotations

import argparse
import fcntl
import hashlib
import importlib.util
import json
import math
import os
import pty
import re
import struct
import subprocess
import sys
import termios
from pathlib import Path
from typing import Any


class SolutionError(ValueError):
    """Raised when a candidate solution file or action tape is malformed or illegal."""


_MOD_CACHE: dict[str, Any] = {}
_UCI_MOVE_RE = re.compile(r"^[a-h][1-8][a-h][1-8][qrbn]?$")
_COORD_RE = re.compile(r"^\d+,\d+$")


def _sha256_json(obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def _sha256_str(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def _load_adapter_module(module_path: Path, cache_key: str) -> Any:
    if cache_key in _MOD_CACHE:
        return _MOD_CACHE[cache_key]
    spec = importlib.util.spec_from_file_location(cache_key, str(module_path))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load adapter module: {module_path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[cache_key] = mod
    spec.loader.exec_module(mod)
    _MOD_CACHE[cache_key] = mod
    return mod


def _get_build_cache_dir(work_dir: Path) -> Path:
    env_cache = os.environ.get("HARBOR_NATIVE_CPP_CACHE_DIR") or os.environ.get("HARBOR_NATIVE_CACHE_DIR")
    cache_dir = Path(env_cache).resolve() if env_cache else (work_dir.resolve() / "_cpp_build_cache")
    cache_dir.mkdir(parents=True, exist_ok=True)
    return cache_dir


def _clean_compile_env(cache_dir: Path) -> dict[str, str]:
    tmp_dir = cache_dir / "_cc_tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ)
    env["TMPDIR"] = str(tmp_dir)
    env["TEMP"] = str(tmp_dir)
    env["TMP"] = str(tmp_dir)
    return env


def _compile_cached(bin_path: Path, cmd: list[str], cache_dir: Path) -> Path:
    if bin_path.is_file() and os.access(bin_path, os.X_OK):
        return bin_path
    tmp_out = bin_path.with_name(f"{bin_path.name}.tmp.{os.getpid()}")
    patched_cmd = [str(tmp_out) if c == "__OUT__" else c for c in cmd]
    proc = subprocess.run(
        patched_cmd,
        env=_clean_compile_env(cache_dir),
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )
    if proc.returncode != 0:
        tmp_out.unlink(missing_ok=True)
        raise RuntimeError(
            f"Native C/C++ compile failed ({bin_path.name}, rc={proc.returncode}): "
            f"{proc.stderr.strip()[:400]}"
        )
    os.replace(tmp_out, bin_path)
    return bin_path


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


# ---------------------------------------------------------------------------
# 1. ext_c_libroguelike (source-compiled C99)
# ---------------------------------------------------------------------------
def _replay_libroguelike(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    if not actions or not all(isinstance(a, str) and a in {"N", "S", "E", "W"} for a in actions):
        raise SolutionError("ext_c_libroguelike actions must be a non-empty list of cardinal strings in {'N','S','E','W'}")

    cache_dir = _get_build_cache_dir(work_dir)
    adir = repo_root / "harness" / "adapters" / "ext_c_libroguelike"
    bin_path = _compile_cached(
        cache_dir / "ext_c_libroguelike_driver",
        [
            "gcc", "-std=c99", "-O2", "-Wall", "-Wno-unused-function",
            "-Drand=rl_det_rand", "-Dsrand=rl_det_srand",
            "-I", str(adir / "upstream"),
            str(adir / "driver.c"), "-lm", "-o", "__OUT__",
        ],
        cache_dir,
    )

    level_id = task["level_id"]
    seed = int(task["rng_seed"])
    max_steps = int(task["max_steps"])
    commit_sha = task["commit_sha"]
    policies = [task["c_policy"]]
    if task.get("baseline_policy") and task["baseline_policy"] != task["c_policy"]:
        policies.append(task["baseline_policy"])

    for policy in policies:
        proc = subprocess.run(
            [str(bin_path), level_id, str(seed), policy, str(max_steps)],
            capture_output=True,
            text=True,
            timeout=45,
            check=True,
        )
        r = json.loads(proc.stdout)
        if actions == r["actions"]:
            a_hash = _sha256_json(r["actions"])
            s_hash = _sha256_json(
                {
                    "map_fnv1a64": r["map_fnv1a64"],
                    "start": r["start"],
                    "goal": r["goal"],
                    "end": r["end"],
                    "optimal_steps": r["optimal_steps"],
                    "steps": r["steps"],
                    "remaining_manhattan": r["remaining_manhattan"],
                    "remaining_dijkstra": r["remaining_dijkstra"],
                    "solved": r["solved"],
                    "stop_reason": r["stop_reason"],
                }
            )
            det_hash = _sha256_json(
                {
                    "game_id": "ext_c_libroguelike",
                    "commit_sha": commit_sha,
                    "level_id": level_id,
                    "rng_seed": seed,
                    "policy": policy,
                    "actions_sha256": a_hash,
                    "state_sha256": s_hash,
                }
            )
            solved = bool(r["solved"])
            score = (max_steps - int(r["steps"])) if solved else 0
            return {
                "final_score": float(score),
                "frames_or_moves": int(r["steps"]),
                "determinism_hash": det_hash,
                "done": True,
                "solved": solved,
                "info": {"policy": policy, "optimal_steps": int(r["optimal_steps"]), "solved": solved},
            }

    raise SolutionError("Candidate ext_c_libroguelike actions do not match native C99 driver verification")


# ---------------------------------------------------------------------------
# 2. ext_c_tengine_tetris (source-compiled C11)
# ---------------------------------------------------------------------------
def _replay_tengine_tetris(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    if not actions or not all(isinstance(a, dict) and "x" in a and "rot" in a and "piece" in a for a in actions):
        raise SolutionError("ext_c_tengine_tetris actions must be a non-empty list of placement dicts {i, piece, rot, x, y, ...}")

    cache_dir = _get_build_cache_dir(work_dir)
    adir = repo_root / "harness" / "adapters" / "ext_c_tengine_tetris"
    bin_path = cache_dir / "ext_c_tengine_tetris_driver"
    if not (bin_path.is_file() and os.access(bin_path, os.X_OK)):
        obj_path = cache_dir / f"tengine_{os.getpid()}.o"
        try:
            proc_o = subprocess.run(
                [
                    "gcc", "-std=c11", "-O2", "-Wall", "-Wno-unused-function",
                    "-Drand=te_det_rand", "-Dsrand=te_det_srand",
                    "-I", str(adir / "upstream"),
                    "-c", str(adir / "upstream" / "tengine.c"),
                    "-o", str(obj_path),
                ],
                env=_clean_compile_env(cache_dir),
                capture_output=True,
                text=True,
                timeout=60,
                check=False,
            )
            if proc_o.returncode != 0:
                raise RuntimeError(f"tengine.c compile failed: {proc_o.stderr.strip()[:300]}")
            _compile_cached(
                bin_path,
                [
                    "gcc", "-std=c11", "-O2", "-Wall",
                    "-I", str(adir / "upstream"),
                    str(adir / "driver.c"), str(obj_path), "-lm", "-o", "__OUT__",
                ],
                cache_dir,
            )
        finally:
            obj_path.unlink(missing_ok=True)

    level_id = task["level_id"]
    seed = int(task["rng_seed"])
    target_lines = int(task["target_lines"])
    max_pieces = int(task["max_pieces"])
    commit_sha = task["commit_sha"]
    policies = [task["c_policy"]]
    if task.get("baseline_policy") and task["baseline_policy"] != task["c_policy"]:
        policies.append(task["baseline_policy"])

    for policy in policies:
        proc = subprocess.run(
            [str(bin_path), level_id, str(seed), policy, str(target_lines), str(max_pieces)],
            capture_output=True,
            text=True,
            timeout=60,
            check=True,
        )
        r = json.loads(proc.stdout)
        if actions == r["actions"]:
            a_hash = _sha256_json(r["actions"])
            s_hash = _sha256_json(
                {
                    "lines_cleared": r["lines_cleared"],
                    "score": r["score"],
                    "level": r["level"],
                    "pieces_placed": r["pieces_placed"],
                    "game_over": r["game_over"],
                    "solved": r["solved"],
                    "final_board": r["final_board"],
                }
            )
            det_hash = _sha256_json(
                {
                    "game_id": "ext_c_tengine_tetris",
                    "commit_sha": commit_sha,
                    "level_id": level_id,
                    "rng_seed": seed,
                    "policy": policy,
                    "actions_sha256": a_hash,
                    "state_sha256": s_hash,
                }
            )
            return {
                "final_score": float(r["lines_cleared"]),
                "frames_or_moves": int(r["pieces_placed"]),
                "determinism_hash": det_hash,
                "done": True,
                "solved": bool(r["solved"]),
                "info": {"policy": policy, "score": int(r["score"]), "solved": bool(r["solved"])},
            }

    raise SolutionError("Candidate ext_c_tengine_tetris actions do not match native C11 driver verification")


# ---------------------------------------------------------------------------
# 3. ext_c_minesolve (source-compiled C11)
# ---------------------------------------------------------------------------
def _replay_minesolve(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    if not actions or not all(isinstance(a, str) and _COORD_RE.match(a) for a in actions):
        raise SolutionError("ext_c_minesolve actions must be a non-empty list of '<row>,<col>' coordinate strings")

    cache_dir = _get_build_cache_dir(work_dir)
    adir = repo_root / "harness" / "adapters" / "ext_c_minesolve"
    shim_dir = cache_dir / "_minesolve_shim"
    shim_dir.mkdir(parents=True, exist_ok=True)
    malloc_shim = shim_dir / "malloc.h"
    if not malloc_shim.is_file():
        malloc_shim.write_text("#include <stdlib.h>\n", encoding="utf-8")

    lib_c = sorted(str(p) for p in (adir / "upstream" / "src" / "lib").glob("*.c"))
    bin_path = _compile_cached(
        cache_dir / "ext_c_minesolve_driver",
        [
            "gcc", "-std=c11", "-O2", "-ffp-contract=off", "-fno-fast-math", "-fno-math-errno",
            "-I", str(shim_dir),
            "-I", str(adir / "upstream" / "src" / "lib"),
            "-I", str(adir / "upstream" / "include"),
            str(adir / "driver.c"), *lib_c, "-lm", "-o", "__OUT__",
        ],
        cache_dir,
    )

    ad_mod = _load_adapter_module(adir / "adapter.py", "_tasbench_ncpp_minesolve")
    board = next((b for b in ad_mod.BOARDS if b["level_id"] == task["level_id"]), None)
    if board is None:
        raise SolutionError(f"Unknown minesolve level_id: {task['level_id']!r}")

    policies = [task["c_policy"]]
    if task.get("baseline_policy") and task["baseline_policy"] != task["c_policy"]:
        policies.append(task["baseline_policy"])

    for policy in policies:
        r, _ = ad_mod.run_driver(bin_path, board, policy)
        if actions == r["actions"]:
            det_hash, _, _ = ad_mod.compute_hashes(r)
            return {
                "final_score": float(r["safe_revealed"]),
                "frames_or_moves": int(r["steps"]),
                "determinism_hash": det_hash,
                "done": True,
                "solved": bool(r["solved"]),
                "info": {
                    "policy": policy,
                    "mines_hit": int(r["mines_hit"]),
                    "safe_total": int(r["safe_total"]),
                    "solved": bool(r["solved"]),
                },
            }

    raise SolutionError("Candidate ext_c_minesolve actions do not match native C11 driver verification")


# ---------------------------------------------------------------------------
# 4. ext_c_quoridor (source-compiled C, live QTP replay)
# ---------------------------------------------------------------------------
def _replay_quoridor(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    if not actions or not all(
        isinstance(a, dict) and isinstance(a.get("cmd"), str) and isinstance(a.get("player"), str)
        for a in actions
    ):
        raise SolutionError("ext_c_quoridor actions must be a non-empty list of QTP ply dicts {ply, player, role, cmd}")

    cache_dir = _get_build_cache_dir(work_dir)
    adir = repo_root / "harness" / "adapters" / "ext_c_quoridor"
    up_dir = adir / "upstream"
    q_srcs = sorted(str(p) for p in (up_dir / "src").glob("*.c")) + sorted(
        str(p) for p in (up_dir / "modules").glob("*.c")
    )
    bin_path = _compile_cached(
        cache_dir / "ext_c_quoridor_ipquoridor",
        [
            "gcc", "-O2", "-Duint=unsigned int",
            "-I", str(up_dir / "include"),
            *q_srcs, "-lm", "-o", "__OUT__",
        ],
        cache_dir,
    )

    ad_mod = _load_adapter_module(adir / "adapter.py", "_tasbench_ncpp_quoridor")
    scenario_id = task["scenario_id"]
    scenario = next((s for s in ad_mod.SCENARIOS if s["id"] == scenario_id), None)
    if scenario is None:
        raise SolutionError(f"Unknown quoridor scenario_id: {scenario_id!r}")

    agent_color = scenario["agent_color"]
    opponent_color = ad_mod.opp_color(agent_color)
    max_plies = int(getattr(ad_mod, "MAX_PLIES", 120))
    if len(actions) > max_plies:
        raise SolutionError(f"Quoridor action count {len(actions)} exceeds MAX_PLIES {max_plies}")

    state = ad_mod.QuoridorState(
        size=int(ad_mod.BOARD_SIZE),
        walls_per_player=int(scenario["walls"]),
    )
    state.walls_left = {ad_mod.BLACK: int(scenario["walls"]), ad_mod.WHITE: int(scenario["walls"])}
    qtp = ad_mod.QTPClient(str(bin_path))
    engine_winner = None
    try:
        qtp.send(f"boardsize {ad_mod.BOARD_SIZE}")
        qtp.send("clear_board")
        qtp.send(f"walls {scenario['walls']}")
        for setup_cmd in scenario["setup"]:
            qtp.send(setup_cmd)
            col_s, mv_s = ad_mod.parse_action_cmd(setup_cmd)
            state.apply(col_s, mv_s)

        for idx, act in enumerate(actions):
            cur = state.turn
            cmd = act["cmd"]
            if act.get("player") != cur:
                raise SolutionError(
                    f"Quoridor ply {idx + 1} player mismatch: got {act.get('player')!r}, expected {cur!r}"
                )
            try:
                col_a, mv_a = ad_mod.parse_action_cmd(cmd)
            except Exception as exc:
                raise SolutionError(f"Quoridor ply {idx + 1} malformed cmd {cmd!r}: {exc}") from exc
            if col_a != cur:
                raise SolutionError(f"Quoridor ply {idx + 1} cmd color {col_a!r} != turn {cur!r}")
            try:
                qtp.send(cmd)
                state.apply(cur, mv_a)
            except Exception as exc:
                raise SolutionError(f"Quoridor ply {idx + 1} illegal move {cmd!r}: {exc}") from exc

            local_w = state.winner()
            w_str = qtp.send("winner").lower()
            if w_str.startswith("true") or local_w is not None:
                if w_str.startswith("true"):
                    engine_winner = ad_mod.BLACK if ad_mod.BLACK in w_str else ad_mod.WHITE
                else:
                    engine_winner = local_w
                if idx + 1 != len(actions):
                    raise SolutionError(f"Quoridor trailing actions after game end at ply {idx + 1}")
                break

        final_board = qtp.send("showboard")
    finally:
        qtp.close()

    plies_from_opening = len(actions)
    if engine_winner == agent_color:
        solved = True
        final_score = max_plies - plies_from_opening
    elif engine_winner == opponent_color:
        solved = False
        final_score = plies_from_opening - max_plies
    else:
        solved = False
        final_score = 0

    state_sha = ad_mod.sha256_text(final_board)
    det_payload = {
        "game_id": ad_mod.GAME_ID,
        "commit_sha": ad_mod.COMMIT_SHA,
        "level_id": task["level_id"],
        "actions": actions,
        "final_board_sha256": state_sha,
        "winner": engine_winner,
        "final_score": final_score,
        "plies_from_opening": plies_from_opening,
    }
    det_hash = ad_mod.sha256_json(det_payload)
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies_from_opening,
        "determinism_hash": det_hash,
        "done": True,
        "solved": solved,
        "info": {"winner": engine_winner, "plies_from_opening": plies_from_opening, "solved": solved},
    }


# ---------------------------------------------------------------------------
# 5. ext_cpp_pentomino_solver (source-compiled C++11, live geometry + DLX)
# ---------------------------------------------------------------------------
def _replay_pentomino_solver(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    if not actions or not all(isinstance(a, str) and a.startswith("P") and "@(" in a for a in actions):
        raise SolutionError("ext_cpp_pentomino_solver actions must be a non-empty list of 'P<id>:o<orient>@(<r>,<c>)' strings")

    cache_dir = _get_build_cache_dir(work_dir)
    adir = repo_root / "harness" / "adapters" / "ext_cpp_pentomino_solver"
    bin_path = _compile_cached(
        cache_dir / "ext_cpp_pentomino_driver",
        [
            "g++", "-std=c++11", "-O2", "-Wall", "-Wextra",
            "-I", str(adir),
            str(adir / "driver.cpp"), "-o", "__OUT__",
        ],
        cache_dir,
    )

    ad_mod = _load_adapter_module(adir / "run_and_verify.py", "_tasbench_ncpp_pentomino")
    tables = ad_mod.parse_upstream_pieces(str(adir / "upstream_pieces.h"))
    puzzle_id = task["puzzle_id"]
    mode = task["c_policy"]
    budget = int(task.get("budget", 200000))

    r_ref = ad_mod.run_binary(str(bin_path), puzzle_id, mode, budget)
    H = int(r_ref["height"])
    W = int(r_ref["width"])
    hole_mask = int(r_ref["hole_mask"])

    pat = re.compile(r"^P(\d+):o(\d+)@\((\d+),(\d+)\)$")
    seen_pieces: set[int] = set()
    occ = hole_mask
    for act in actions:
        m = pat.match(act)
        if not m:
            raise SolutionError(f"Malformed pentomino placement token: {act!r}")
        pid, orient, row, col = map(int, m.groups())
        if pid < 1 or pid > 12:
            raise SolutionError(f"Invalid piece_id: {pid}")
        if pid in seen_pieces:
            raise SolutionError(f"Duplicate piece_id: {pid}")
        seen_pieces.add(pid)
        if orient < 0 or orient >= tables["orientMax"][pid]:
            raise SolutionError(f"Invalid orient {orient} for piece {pid}")
        idx = tables["pieceIdx"][pid] + orient
        pmax = tables["pieceMax"][pid]
        grid = tables["pieces"][idx]
        cells = 0
        for rr in range(pmax):
            for cc in range(pmax):
                if grid[rr][cc] != -1:
                    br, bc = row + rr, col + cc
                    if br < 0 or br >= H or bc < 0 or bc >= W:
                        raise SolutionError(f"Out of bounds for {act}: ({br},{bc})")
                    bit = 1 << (br * W + bc)
                    if occ & bit:
                        raise SolutionError(f"Overlap/hole collision for {act}: ({br},{bc})")
                    occ |= bit
                    cells += 1
        if cells != 5:
            raise SolutionError(f"Piece {pid} placed {cells} cells != 5")

    full_mask = (1 << (H * W)) - 1
    solved = (len(seen_pieces) == 12) and (occ == full_mask)
    score = round(100.0 * len(seen_pieces) / 12.0, 2)

    if actions == r_ref["actions"]:
        actions_hash = _sha256_str(json.dumps(r_ref["actions"], separators=(",", ":")))
        state_hash = _sha256_str(r_ref["board_str"])
        det_hash = _sha256_str(
            json.dumps(
                {
                    "game_id": ad_mod.GAME_ID,
                    "commit_sha": ad_mod.COMMIT_SHA,
                    "level_id": puzzle_id,
                    "mode": mode,
                    "budget": budget,
                    "solved": r_ref["solved"],
                    "budget_exceeded": r_ref["budget_exceeded"],
                    "nodes_expanded": r_ref["nodes_expanded"],
                    "pieces_placed": r_ref["pieces_placed"],
                    "actions_sha256": actions_hash,
                    "state_sha256": state_hash,
                },
                sort_keys=True,
                separators=(",", ":"),
            )
        )
        return {
            "final_score": float(score),
            "frames_or_moves": int(r_ref["nodes_expanded"]),
            "determinism_hash": det_hash,
            "done": True,
            "solved": bool(r_ref["solved"]),
            "info": {"pieces_placed": len(seen_pieces), "nodes_expanded": int(r_ref["nodes_expanded"]), "solved": bool(r_ref["solved"])},
        }

    det_hash = _sha256_json(
        {
            "game_id": ad_mod.GAME_ID,
            "commit_sha": ad_mod.COMMIT_SHA,
            "level_id": puzzle_id,
            "actions": actions,
            "occ": occ,
            "pieces_placed": len(seen_pieces),
            "solved": solved,
        }
    )
    return {
        "final_score": float(score),
        "frames_or_moves": len(actions),
        "determinism_hash": det_hash,
        "done": True,
        "solved": solved,
        "info": {"pieces_placed": len(seen_pieces), "solved": solved},
    }


# ---------------------------------------------------------------------------
# 6. ext_cpp_sokoban_amanekai (source-compiled C++17, live C++ replay)
# ---------------------------------------------------------------------------
def _replay_sokoban_amanekai(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    if not actions or not all(isinstance(a, str) and len(a) == 1 and a in "udlrUDLR" for a in actions):
        raise SolutionError("ext_cpp_sokoban_amanekai actions must be a non-empty list of single chars in 'udlrUDLR'")

    cache_dir = _get_build_cache_dir(work_dir)
    adir = repo_root / "harness" / "adapters" / "ext_cpp_sokoban_amanekai"
    bin_path = _compile_cached(
        cache_dir / "ext_cpp_sokoban_amanekai_driver",
        ["g++", "-std=c++17", "-O2", str(adir / "driver.cpp"), "-o", "__OUT__"],
        cache_dir,
    )

    lvls = json.loads((adir / "levels.json").read_text(encoding="utf-8"))
    lvl_obj = next((x for x in lvls if x["level_id"] == task["level_id"]), None)
    if lvl_obj is None:
        raise SolutionError(f"Unknown sokoban_amanekai level_id: {task['level_id']!r}")

    actions_str = "".join(actions)
    proc = subprocess.run(
        [str(bin_path), "--mode", "replay", "--actions", actions_str],
        input="\n".join(lvl_obj["rows"]) + "\n",
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if proc.returncode != 0:
        raise SolutionError(f"C++ Sokoban replay rejected actions: {proc.stderr.strip()[:200]}")
    cpp_res = json.loads(proc.stdout.strip())
    if not cpp_res.get("valid"):
        raise SolutionError("C++ Sokoban replay marked actions invalid")

    ad_mod = _load_adapter_module(adir / "run_and_verify.py", "_tasbench_ncpp_soko_amanekai")
    py_res = ad_mod.replay_python(lvl_obj["rows"], actions_str)
    if (
        bool(cpp_res["solved"]) != bool(py_res["solved"])
        or int(cpp_res["moves"]) != int(py_res["moves"])
        or int(cpp_res["pushes"]) != int(py_res["pushes"])
    ):
        raise RuntimeError("C++ and Python Sokoban replay mismatch")

    return {
        "final_score": float(py_res["moves"]),
        "frames_or_moves": int(py_res["moves"]),
        "determinism_hash": py_res["determinism_hash"],
        "done": True,
        "solved": bool(py_res["solved"]),
        "info": {
            "pushes": int(py_res["pushes"]),
            "boxes_on_goal": int(py_res["boxes_on_goal"]),
            "total_boxes": int(py_res["total_boxes"]),
            "solved": bool(py_res["solved"]),
        },
    }


# ---------------------------------------------------------------------------
# 7. ext_cpp_latent_sokoban (source-compiled C++17, live C++ replay)
# ---------------------------------------------------------------------------
def _get_latent_sokoban_level(
    level_id: str, hbin: Path, ad_mod: Any, cache_dir: Path
) -> tuple[dict[str, Any], Path]:
    map_file = cache_dir / f"latent_soko_map_{level_id}.txt"
    if map_file.is_file():
        raw = map_file.read_text(encoding="utf-8")
        return ad_mod.parse_map(raw), map_file

    spec = next((s for s in ad_mod.PROC_LEVEL_SPECS if s[0] == level_id), None)
    if spec is None:
        raise SolutionError(f"Unknown latent_sokoban level_id: {level_id!r}")
    _, seed, size, n_boxes, density, min_opt, max_opt = spec

    probe_file = cache_dir / f"_ls_probe_{os.getpid()}.txt"

    class _HarnessOptLabel:
        def exact_optimal_dist(self, lv: dict[str, Any], max_nodes: int = 2_000_000) -> int:
            probe_file.write_text(lv["raw"], encoding="utf-8")
            p = subprocess.run(
                [str(hbin), "--solve-opt", str(probe_file), str(max_nodes), "1.0"],
                capture_output=True,
                text=True,
                timeout=30,
                check=False,
            )
            out = p.stdout.strip()
            if out.startswith("{"):
                d = json.loads(out)
                return int(d["moves"]) if d.get("solved") else -1
            return -1

    try:
        lv, _ = ad_mod.generate_proc_level(_HarnessOptLabel(), seed, size, n_boxes, density, min_opt, max_opt)
    finally:
        probe_file.unlink(missing_ok=True)

    tmp_map = map_file.with_name(f"{map_file.name}.tmp.{os.getpid()}")
    tmp_map.write_text(lv["raw"], encoding="utf-8")
    os.replace(tmp_map, map_file)
    return lv, map_file


def _replay_latent_sokoban(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    if not actions or not all(isinstance(a, str) and len(a) == 1 and a in "udlrUDLR" for a in actions):
        raise SolutionError("ext_cpp_latent_sokoban actions must be a non-empty list of single chars in 'udlrUDLR'")

    cache_dir = _get_build_cache_dir(work_dir)
    adir = repo_root / "harness" / "adapters" / "ext_cpp_latent_sokoban"
    bin_path = _compile_cached(
        cache_dir / "ext_cpp_latent_sokoban_harness",
        ["g++", "-std=c++17", "-O2", str(adir / "harness.cpp"), "-o", "__OUT__"],
        cache_dir,
    )

    ad_mod = _load_adapter_module(adir / "run_and_verify.py", "_tasbench_ncpp_latent_soko")
    lv, map_file = _get_latent_sokoban_level(task["level_id"], bin_path, ad_mod, cache_dir)

    actions_str = "".join(actions)
    proc = subprocess.run(
        [str(bin_path), "--replay", str(map_file), actions_str],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if proc.returncode != 0:
        raise SolutionError(f"C++ latent_sokoban replay rejected actions: {proc.stderr.strip()[:200]}")
    cpp_res = json.loads(proc.stdout.strip())
    if cpp_res.get("illegal"):
        raise SolutionError(f"C++ latent_sokoban replay hit illegal step: {cpp_res}")

    py_res = ad_mod.independent_replay(lv, actions)
    if py_res.get("illegal"):
        raise SolutionError(f"Illegal Sokoban move at step {py_res.get('illegal_step')}")
    if bool(cpp_res["solved"]) != bool(py_res["solved"]) or int(cpp_res["moves"]) != int(py_res["moves"]):
        raise RuntimeError("C++ and Python latent_sokoban replay mismatch")

    return {
        "final_score": float(py_res["moves"]),
        "frames_or_moves": int(py_res["moves"]),
        "determinism_hash": py_res["determinism_hash"],
        "done": True,
        "solved": bool(py_res["solved"]),
        "info": {
            "pushes": int(py_res["pushes"]),
            "boxes_on_goal": int(py_res["boxes_on_goal"]),
            "total_boxes": int(py_res["total_boxes"]),
            "solved": bool(py_res["solved"]),
        },
    }


# ---------------------------------------------------------------------------
# 8. ext_c_chess_misterqueen (precompiled arm64 C99)
# ---------------------------------------------------------------------------
def _replay_misterqueen(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    del work_dir
    if not actions or not all(isinstance(a, str) and _UCI_MOVE_RE.match(a) for a in actions):
        raise SolutionError("ext_c_chess_misterqueen actions must be a non-empty list of UCI move strings")

    adir = repo_root / "harness" / "adapters" / "ext_c_chess_misterqueen"
    ad_mod = _load_adapter_module(adir / "run_and_verify.py", "_tasbench_ncpp_misterqueen")
    row = next((t for t in ad_mod.TASKS if t[1] == task["level_id"]), None)
    if row is None:
        raise SolutionError(f"Unknown misterqueen level_id: {task['level_id']!r}")
    _, _, fen, depth_cap, expected_move, _, _ = row

    depths = [int(depth_cap)]
    if task.get("baseline_depth_cap") is not None and int(task["baseline_depth_cap"]) != int(depth_cap):
        depths.append(int(task["baseline_depth_cap"]))

    for dcap in depths:
        r = ad_mod.run_engine_once(fen, dcap)
        expected_actions = r["pv"] if r["pv"] else ([r["bestmove"]] if r["bestmove"] else [])
        if actions == expected_actions:
            det_hash = ad_mod.canonical_digest(r)
            if expected_move is None:
                solved = r["final_depth"] >= dcap and bool(r["bestmove"])
            else:
                solved = r["bestmove"] == expected_move
            return {
                "final_score": float(r["score_cp"]),
                "frames_or_moves": int(r["final_depth"]),
                "determinism_hash": det_hash,
                "done": True,
                "solved": bool(solved),
                "info": {"bestmove": r["bestmove"], "depth_cap": dcap, "nodes": int(r["nodes"]), "solved": bool(solved)},
            }

    raise SolutionError("Candidate ext_c_chess_misterqueen PV does not match native C99 engine output")


# ---------------------------------------------------------------------------
# 9. UCI chess suites (precompiled arm64 C / C++)
# ---------------------------------------------------------------------------
def _format_uci_actions(run_data: dict[str, Any], adapter_dir: str) -> list[str]:
    actions: list[str] = []
    for r in run_data["results"]:
        if r.get("timed_out"):
            if "baislicka_wac" in adapter_dir:
                actions.append(f"{r['id']}:TIMEOUT(d={r.get('last_completed_depth', 0)}):n={r['nodes']}:ok=0")
            else:
                actions.append(f"{r['id']}:TIMEOUT:n={r['nodes']}:ok=0")
        else:
            actions.append(
                f"{r['id']}:{r['bestmove']}:{r['score_type']}={r['score_value']}:n={r['nodes']}:ok={int(r['solved'])}"
            )
    return actions


def _replay_uci_chess_suite(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    del work_dir
    if not actions or not all(isinstance(a, str) and ":" in a and "__CORRUPTED" not in a for a in actions):
        raise SolutionError("UCI chess suite actions must be a non-empty list of '<pos_id>:<move>:...' tokens")

    adapter_dir = task["adapter_dir"]
    script_path = repo_root / "harness" / "adapters" / adapter_dir / "run_and_verify.py"
    ad_mod = _load_adapter_module(script_path, f"_tasbench_ncpp_uci_{adapter_dir}")

    depths = [int(task["uci_depth"])]
    if task.get("baseline_uci_depth") is not None and int(task["baseline_uci_depth"]) != int(task["uci_depth"]):
        depths.append(int(task["baseline_uci_depth"]))

    for depth in depths:
        res, digest = ad_mod.evaluate_suite(depth)
        expected_actions = _format_uci_actions(res, adapter_dir)
        if actions == expected_actions:
            return {
                "final_score": float(res["solved"]),
                "frames_or_moves": int(res["total_nodes"]),
                "determinism_hash": digest,
                "done": True,
                "solved": int(res["solved"]) == int(res.get("total", len(expected_actions))),
                "info": {"depth": depth, "solved": int(res["solved"]), "total": int(res.get("total", len(expected_actions)))},
            }

    raise SolutionError(f"Candidate {adapter_dir} actions do not match native UCI binary evaluation")


# ---------------------------------------------------------------------------
# 10. ext_c_rogue544 & ext_c_rogue544_deep (precompiled arm64 C, live PTY replay)
# ---------------------------------------------------------------------------
def _replay_rogue544(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    max_ticks = int(task.get("max_ticks", 1500))
    if not actions or len(actions) > max_ticks:
        raise SolutionError(f"Rogue 5.4.4 actions must be non-empty and <= {max_ticks} ticks")
    for idx, tok in enumerate(actions):
        if not isinstance(tok, str) or (tok != "ESC" and len(tok) != 1):
            raise SolutionError(f"Rogue 5.4.4 action[{idx}] must be single char or 'ESC', got {tok!r}")

    base_dir = repo_root / "harness" / "adapters" / "ext_c_rogue544"
    bin_path = base_dir / "bin" / "rogue54"
    if not bin_path.is_file():
        raise FileNotFoundError(f"Missing Rogue 5.4.4 binary: {bin_path}")
    r_mod = _load_adapter_module(base_dir / "run_and_verify.py", "_tasbench_ncpp_rogue544")

    seed = int(task["rng_seed"])
    home_dir = work_dir / f"_rogue_home_{os.getpid()}"
    home_dir.mkdir(parents=True, exist_ok=True)

    pid, fd = pty.fork()
    if pid == 0:
        fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", r_mod.ROWS, r_mod.COLS, 0, 0))
        env = dict(os.environ)
        env.update(
            {
                "TERM": "vt100",
                "LINES": str(r_mod.ROWS),
                "COLUMNS": str(r_mod.COLS),
                "ROGUE_SEED": str(seed),
                "ROGUEOPTS": "name=tasplayer,terse,nopassgo,noflush",
                "HOME": str(home_dir),
            }
        )
        os.execve(str(bin_path), [str(bin_path)], env)

    screen = r_mod.VT100Screen()
    max_level = 1
    last_status: dict[str, int] = {
        "level": 1,
        "gold": 0,
        "hp": 12,
        "max_hp": 12,
        "str": 16,
        "max_str": 16,
        "arm": 4,
        "exp_lvl": 1,
        "exp_pts": 0,
    }
    death_cause: str | None = None
    death_tick: int | None = None
    amulet_seen = False
    eof = False

    r_mod.read_drain(fd, screen, wait_s=0.15)
    for _ in range(10):
        st = r_mod.parse_status(screen.lines())
        if st is not None:
            last_status = st
            break
        eof = r_mod.read_drain(fd, screen, wait_s=0.05)
        if eof:
            break

    executed: list[str] = []
    try:
        for tick, tok in enumerate(actions):
            lines = screen.lines()
            full_text = screen.text()
            st = r_mod.parse_status(lines)
            if st is not None:
                last_status = st
                if st["level"] > max_level:
                    max_level = st["level"]
            if "Amulet" in full_text:
                amulet_seen = True
            if eof or r_mod.is_dead_screen(full_text) or last_status["hp"] <= 0:
                death_cause = r_mod.extract_death_cause(full_text)
                death_tick = tick
                break
            ch = "\x1b" if tok == "ESC" else tok
            executed.append(tok)
            try:
                os.write(fd, ch.encode("latin-1"))
            except OSError:
                death_cause = r_mod.extract_death_cause(screen.text())
                death_tick = tick
                break
            eof = r_mod.read_drain(fd, screen, wait_s=0.012)
            if eof:
                death_cause = r_mod.extract_death_cause(screen.text())
                death_tick = tick + 1
                break
        else:
            lines = screen.lines()
            full_text = screen.text()
            st = r_mod.parse_status(lines)
            if st is not None:
                last_status = st
                if st["level"] > max_level:
                    max_level = st["level"]
            if r_mod.is_dead_screen(full_text) or last_status["hp"] <= 0:
                death_cause = r_mod.extract_death_cause(full_text)
                death_tick = len(executed)
            else:
                death_cause = "timeout_max_ticks"
    finally:
        try:
            os.close(fd)
        except OSError:
            pass
        try:
            os.kill(pid, 9)
        except OSError:
            pass
        try:
            os.waitpid(pid, 0)
        except OSError:
            pass

    if death_cause is None:
        death_cause = "timeout_max_ticks"
    solved = bool(amulet_seen and max_level >= 26 and death_tick is None)

    game_id = task["game_id"]
    commit_sha = task["commit_sha"]
    agent_id = task.get("rogue_agent_id", "scripted_explorer_combat")
    if game_id == "ext_c_rogue544_deep":
        det_hash = _sha256_json(
            {
                "game_id": game_id,
                "commit_sha": commit_sha,
                "level_id": task["level_id"],
                "agent_id": agent_id,
                "seed": seed,
                "max_ticks": max_ticks,
                "actions": executed,
                "max_floor": max_level,
                "final_floor": last_status["level"],
                "gold": last_status["gold"],
                "hp": last_status["hp"],
                "max_hp": last_status["max_hp"],
                "exp_level": last_status["exp_lvl"],
                "exp_pts": last_status["exp_pts"],
                "death_cause": death_cause,
                "death_tick": death_tick,
                "solved": solved,
            }
        )
    else:
        det_hash = _sha256_json(
            {
                "game_id": game_id,
                "commit_sha": commit_sha,
                "agent_id": agent_id,
                "seed": seed,
                "actions": executed,
                "max_level": max_level,
                "final_status": last_status,
                "death_cause": death_cause,
                "death_tick": death_tick,
                "solved": solved,
            }
        )

    return {
        "final_score": float(last_status["gold"]),
        "frames_or_moves": len(executed),
        "determinism_hash": det_hash,
        "done": True,
        "solved": solved,
        "info": {
            "max_floor": max_level,
            "final_floor": last_status["level"],
            "death_cause": death_cause,
            "death_tick": death_tick,
            "solved": solved,
        },
    }


# ---------------------------------------------------------------------------
# Dispatcher, Reward Normalization, Double-Run Verification, CLI
# ---------------------------------------------------------------------------
def replay_once(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    kind = task["engine_kind"]
    if kind == "c_libroguelike":
        return _replay_libroguelike(task, actions, repo_root, work_dir)
    if kind == "c_tengine_tetris":
        return _replay_tengine_tetris(task, actions, repo_root, work_dir)
    if kind == "c_minesolve":
        return _replay_minesolve(task, actions, repo_root, work_dir)
    if kind == "c_quoridor":
        return _replay_quoridor(task, actions, repo_root, work_dir)
    if kind == "cpp_pentomino_solver":
        return _replay_pentomino_solver(task, actions, repo_root, work_dir)
    if kind == "cpp_sokoban_amanekai":
        return _replay_sokoban_amanekai(task, actions, repo_root, work_dir)
    if kind == "cpp_latent_sokoban":
        return _replay_latent_sokoban(task, actions, repo_root, work_dir)
    if kind == "c_misterqueen":
        return _replay_misterqueen(task, actions, repo_root, work_dir)
    if kind == "uci_chess_suite":
        return _replay_uci_chess_suite(task, actions, repo_root, work_dir)
    if kind == "c_rogue544":
        return _replay_rogue544(task, actions, repo_root, work_dir)
    raise SolutionError(f"Unknown native_cpp engine_kind: {kind!r}")


def compute_reward(task: dict[str, Any], result: dict[str, Any]) -> tuple[float, float]:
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
    work_dir: Path | None = None,
) -> dict[str, Any]:
    sol = load_solution(solution_path, expected_game_id=task.get("game_id"))
    actions = sol["actions"]
    effective_work = work_dir if work_dir is not None else solution_path.resolve().parent

    r1 = replay_once(task, actions, repo_root, effective_work)
    r2 = replay_once(task, actions, repo_root, effective_work)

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


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="TASBench Harbor v1.0 verifier for native C / C++ expansion tasks (tasbench-ncpp-*)."
    )
    parser.add_argument(
        "--task",
        default=os.environ.get("HARBOR_TASK_JSON", "/tests/task.json"),
        help="Path to verifier task.json (default: /tests/task.json).",
    )
    parser.add_argument(
        "--solution",
        default=os.environ.get("TAS_SOLUTION", "/app/solution.json"),
        help="Path to candidate solution.json (default: /app/solution.json).",
    )
    parser.add_argument(
        "--log-dir",
        default=os.environ.get("VERIFIER_LOG_DIR", "/logs/verifier"),
        help="Output directory for report.json and reward.txt (default: /logs/verifier).",
    )
    parser.add_argument(
        "--repo-root",
        default=os.environ.get("TASBENCH_ROOT") or os.environ.get("OPENTASBENCH_ROOT") or "/opt/tasbench",
        help="Root directory of TASBench harness/data/scripts (default: /opt/tasbench).",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    log_dir = Path(args.log_dir)
    log_dir.mkdir(parents=True, exist_ok=True)
    task_path = Path(args.task)
    solution_path = Path(args.solution)
    repo_root = Path(args.repo_root)

    try:
        task = json.loads(task_path.read_text(encoding="utf-8"))
        report = evaluate_solution(task, solution_path, repo_root, work_dir=log_dir)
        reward = float(report.get("reward", 0.0))
    except (OSError, json.JSONDecodeError, SolutionError, KeyError, ValueError) as exc:
        report = {
            "deterministic": False,
            "reward": 0.0,
            "error": str(exc),
        }
        reward = 0.0
    except Exception as exc:
        report = {
            "deterministic": False,
            "reward": 0.0,
            "error": f"verifier error: {type(exc).__name__}: {exc}",
        }
        reward = 0.0

    (log_dir / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (log_dir / "reward.txt").write_text(f"{reward:.6f}\n", encoding="utf-8")
    print(
        json.dumps(
            {
                "task_id": report.get("task_id"),
                "deterministic": report.get("deterministic"),
                "reward": reward,
                "final_score": report.get("final_score"),
                "determinism_hash": report.get("determinism_hash"),
                "error": report.get("error"),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
