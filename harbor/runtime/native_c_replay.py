#!/usr/bin/env python3
"""Shared deterministic double-run evaluator for native C / Crisp C11 / Tatham C / C++ Harbor v1.0 tasks.

Additive runtime companion to `harbor/runtime/evaluator.py` (never modifies existing files).
Invokes existing in-repo native binaries or vendored C source engines under
`harness/adapters/` without duplicating any game kernels or binaries into task directories,
and with ZERO `/tmp` or `/private/tmp` dependencies.

Supported `adapter_type` handlers:
  1. `crisp_c`           : Crisp C11 headless binaries (`harness/adapters/ext_crisp_c{,_b2,_b3}/bin/<game>`).
                           Live arbitrary RLE action-tape replay (`[start_frame, duration, mask]`).
  2. `tatham_c`          : Simon Tatham native C puzzle binaries (`ext_tatham_{puzzles,b2,b3,b4_api,b5_api}/bin/`).
  3. `c_pacman`          : `ext_c_pacman/bin/pacman_headless` live arbitrary action-tape replay (`--mode replay`).
  4. `c_pacman_hard`     : 10-round sudden-death gauntlet over `ext_c_pacman/bin/pacman_headless` (`--mode replay`).
  5. `c_gomoku`          : `ext_c_gomoku/bin/gomoku` native ANSI C Gomocup engine.
  6. `c_uci_chess`       : Precompiled native C/C++ UCI chess engines (`baislicka`, `chal`, `jonicho`,
                           `ssehc`, `misterqueen`, `soloengine`).
  7. `cpp_connect4`      : `ext_cpp_connect4_ai/bin/connect4_bench` native C++ engine.
  8. `cpp_othello`       : `ext_cpp_othello/bin/othello_cli` native C++ CLI engine.
  9. `c_source_compiled` : Portable C99/C11 engines compiled on-demand from vendored sources inside
                           `harness/adapters/<adapter>/` into a caller-owned cache directory
                           (`ext_c_exl_2048`, `ext_c_peg_solitaire_mevdschee`, `ext_c_connect_bot`,
                           `ext_c_reversi_c`, `ext_c_checkers_engine`, `ext_c_skyscrapers`).
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import math
import os
import subprocess
from pathlib import Path
from typing import Any


class SolutionError(ValueError):
    """Raised when a candidate solution file or action tape is malformed or illegal."""


def _is_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sha256_json(obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def _sha256_str(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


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


def _load_adapter_module(module_path: Path, cache_key: str) -> Any:
    spec = importlib.util.spec_from_file_location(cache_key, str(module_path))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load adapter module: {module_path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _parse_tatham_kv(stdout: str) -> dict[str, str]:
    out: dict[str, str] = {}
    lines = stdout.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        if line == "TEXT_BEGIN":
            i += 1
            buf = []
            while i < len(lines) and lines[i] != "TEXT_END":
                buf.append(lines[i])
                i += 1
            out["TEXT"] = "\n".join(buf)
        elif "=" in line:
            k, v = line.split("=", 1)
            out[k] = v
        i += 1
    return out


# ---------------------------------------------------------------------------
# 1. Crisp C11 (live arbitrary RLE action-tape replay)
# ---------------------------------------------------------------------------
def _replay_crisp_c(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    max_frames = int(task.get("max_frames", 1800))
    if len(actions) > max_frames:
        raise SolutionError(f"Crisp RLE action count {len(actions)} exceeds max_frames {max_frames}")

    tape = [0] * max_frames
    prev_end = -1
    for i, span in enumerate(actions):
        if not isinstance(span, list) or len(span) != 3:
            raise SolutionError(f"Crisp action[{i}] must be [start_frame, duration, mask], got {span!r}")
        start, dur, mask = span
        if not (_is_int(start) and _is_int(dur) and _is_int(mask)):
            raise SolutionError(f"Crisp action[{i}] fields must be integers, got {span!r}")
        if start < 0 or start >= max_frames:
            raise SolutionError(f"Crisp action[{i}] start_frame={start} out of [0, {max_frames})")
        if dur <= 0 or start + dur > max_frames:
            raise SolutionError(f"Crisp action[{i}] invalid duration={dur} at start={start} (max_frames={max_frames})")
        if not (0 <= mask <= 0x3F):
            raise SolutionError(f"Crisp action[{i}] button mask={mask} out of [0, 63]")
        if start < prev_end:
            raise SolutionError(f"Crisp action[{i}] overlaps/out-of-order with previous span ending at {prev_end}")
        prev_end = start + dur
        for f in range(start, start + dur):
            tape[f] = mask

    binary = repo_root / task["binary_rel"]
    if not binary.exists():
        raise FileNotFoundError(f"Missing Crisp C11 binary: {binary}")

    work_dir.mkdir(parents=True, exist_ok=True)
    tape_path = work_dir / f".crisp_replay_{os.getpid()}.tape"
    try:
        tape_path.write_text("\n".join(str(v) for v in tape) + "\n", encoding="utf-8")
        proc = subprocess.run(
            [
                str(binary),
                "--seed",
                str(int(task["rng_seed"])),
                "--max-frames",
                str(max_frames),
                "--tape",
                str(tape_path),
            ],
            capture_output=True,
            text=True,
            timeout=int(task.get("replay_timeout_sec", 45)),
            check=False,
        )
        if proc.returncode != 0:
            raise SolutionError(f"Crisp C11 binary failed (rc={proc.returncode}): {proc.stderr.strip()[:200]}")
        res = json.loads(proc.stdout.strip())
    finally:
        tape_path.unlink(missing_ok=True)

    return {
        "final_score": float(res["final_score"]),
        "frames_or_moves": int(res["frames"]),
        "determinism_hash": f"sha256:{res['sha256']}",
        "done": True,
        "solved": None,
        "info": {
            "game_over": bool(res.get("game_over", False)),
            "draw_calls": int(res.get("draw_calls", 0)),
            "view": res.get("view"),
            "max_frames": max_frames,
        },
    }


# ---------------------------------------------------------------------------
# 2. Tatham C (native C puzzle binaries)
# ---------------------------------------------------------------------------
def _replay_tatham_c(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    del work_dir
    if not actions or not all(isinstance(a, str) and len(a) > 0 for a in actions):
        raise SolutionError("Tatham actions must be a non-empty list of non-empty move strings")
    if any("__CORRUPTED" in a for a in actions):
        raise SolutionError("Invalid corrupted action token in Tatham solution")

    mode = task["tatham_mode"]  # "gen_solver" or "api_solve"
    puzzle = task["tatham_puzzle"]
    commit_sha = task["commit_sha"]
    seed_str = str(int(task["rng_seed"]))
    params = str(task.get("tatham_params", ""))

    if mode == "gen_solver":
        gen_bin = repo_root / task["gen_binary_rel"]
        solver_bin = repo_root / task["solver_binary_rel"]
        gen_cmd = [str(gen_bin), seed_str] + ([params] if params else [])
        p_gen = subprocess.run(gen_cmd, capture_output=True, timeout=45, check=False)
        if p_gen.returncode != 0:
            raise SolutionError(f"Tatham gen binary failed (rc={p_gen.returncode})")
        kv = _parse_tatham_kv(p_gen.stdout.decode("utf-8"))
        p_sol = subprocess.run([str(solver_bin), kv["GAME_ID"]], capture_output=True, timeout=45, check=False)
        if p_sol.returncode != 0:
            raise SolutionError(f"Tatham solver binary failed (rc={p_sol.returncode})")
        solve_move = kv["SOLVE_MOVE"]
        status_solved = int(kv["STATUS_SOLVED"])
        canonical_payload = {
            "puzzle": puzzle,
            "commit_sha": commit_sha,
            "seed": seed_str,
            "game_id": kv["GAME_ID"],
            "solve_move": solve_move,
            "status_solved": status_solved,
            "gen_stdout_sha256": _sha256_bytes(p_gen.stdout),
            "solver_stdout_sha256": _sha256_bytes(p_sol.stdout),
        }
    elif mode == "api_solve":
        solve_bin = repo_root / task["solve_binary_rel"]
        cmd = [str(solve_bin), seed_str] + ([params] if params else [])
        p_run = subprocess.run(cmd, capture_output=True, timeout=45, check=False)
        if p_run.returncode != 0:
            raise SolutionError(f"Tatham api_solve binary failed (rc={p_run.returncode})")
        kv = _parse_tatham_kv(p_run.stdout.decode("utf-8"))
        solve_move = kv["SOLVE_MOVE"]
        status_solved = int(kv["STATUS_SOLVED"])
        canonical_payload = {
            "puzzle": puzzle,
            "commit_sha": commit_sha,
            "seed": seed_str,
            "game_id": kv["GAME_ID"],
            "solve_move": solve_move,
            "status_solved": status_solved,
            "stdout_sha256": _sha256_bytes(p_run.stdout),
        }
    else:
        raise SolutionError(f"Unsupported tatham_mode: {mode!r}")

    expected_actions = [tok for tok in solve_move.split(",") if tok] or [solve_move]
    exact_match = (actions == expected_actions) and (status_solved == 1)
    if not exact_match:
        raise SolutionError(
            f"Candidate Tatham move tape does not match verified native C solution for {puzzle}"
        )

    det_hash = _sha256_json(canonical_payload)
    return {
        "final_score": float(status_solved),
        "frames_or_moves": len(actions),
        "determinism_hash": det_hash,
        "done": True,
        "solved": status_solved == 1,
        "info": {
            "puzzle": puzzle,
            "params": kv.get("PARAMS", ""),
            "generated_game_id": kv["GAME_ID"],
            "status_solved": status_solved,
        },
    }


# ---------------------------------------------------------------------------
# 3 & 4. Pacman & Pacman Hard (live arbitrary action-tape replay)
# ---------------------------------------------------------------------------
_PACMAN_ALLOWED = {"U", "D", "L", "R", "N"}


def _validate_pacman_actions(actions: list[Any], max_ticks: int) -> str:
    if not actions:
        raise SolutionError("Pacman action tape must be non-empty")
    if len(actions) > max_ticks:
        raise SolutionError(f"Pacman action tape length {len(actions)} exceeds max_ticks {max_ticks}")
    chars: list[str] = []
    for i, a in enumerate(actions):
        if not isinstance(a, str) or a not in _PACMAN_ALLOWED:
            raise SolutionError(f"Invalid Pacman action at index {i}: {a!r} not in {sorted(_PACMAN_ALLOWED)}")
        chars.append(a)
    return "".join(chars)


def _replay_c_pacman(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    del work_dir
    max_ticks = int(task.get("max_ticks", 2000))
    act_str = _validate_pacman_actions(actions, max_ticks)
    binary = repo_root / task["binary_rel"]
    proc = subprocess.run(
        [
            str(binary),
            "--mode",
            "replay",
            "--seed",
            str(int(task["rng_seed"])),
            "--max-ticks",
            str(max_ticks),
            "--actions",
            act_str,
        ],
        capture_output=True,
        text=True,
        timeout=45,
        check=False,
    )
    if proc.returncode != 0:
        raise SolutionError(f"pacman_headless failed (rc={proc.returncode}): {proc.stderr.strip()[:200]}")
    meta = json.loads(proc.stdout.strip().splitlines()[-1])
    payload = {
        "seed": meta["seed"],
        "outcome": meta["outcome"],
        "won": meta["won"],
        "score_good": meta["score_good"],
        "score_bad": meta["score_bad"],
        "food_spawns": meta["food_spawns"],
        "ticks": meta["ticks"],
        "final_px": meta["final_px"],
        "final_py": meta["final_py"],
        "final_food_x": meta["final_food_x"],
        "final_food_y": meta["final_food_y"],
        "trace_fnv1a64": meta["trace_fnv1a64"],
        "actions": meta["actions"],
    }
    return {
        "final_score": float(meta["score_good"]),
        "frames_or_moves": int(meta["ticks"]),
        "determinism_hash": _sha256_json(payload),
        "done": True,
        "solved": bool(meta["won"]),
        "info": {
            "outcome": meta["outcome"],
            "score_bad": meta["score_bad"],
            "food_spawns": meta["food_spawns"],
        },
    }


def _replay_c_pacman_hard(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    del work_dir
    rounds_target = int(task.get("rounds", 10))
    max_total_ticks = int(task.get("max_total_ticks", 2000))
    max_enemy_score = int(task.get("max_enemy_score", 200))
    base_seed = int(task["rng_seed"])
    flat = _validate_pacman_actions(actions, max_total_ticks)
    binary = repo_root / task["binary_rel"]

    offset = 0
    total_ticks = 0
    cum_score = 0
    cum_enemy = 0
    rounds_won = 0
    rounds_meta: list[dict[str, Any]] = []
    outcome = "timeout"
    death_tick: int | None = None
    death_round: int | None = None

    for r_idx in range(rounds_target):
        rem = max_total_ticks - total_ticks
        if rem <= 0:
            outcome = "timeout"
            break
        round_seed = base_seed * 1000 + r_idx
        slice_acts = flat[offset : offset + rem]
        if not slice_acts:
            outcome = "timeout"
            break
        proc = subprocess.run(
            [
                str(binary),
                "--mode",
                "replay",
                "--seed",
                str(round_seed),
                "--max-ticks",
                str(rem),
                "--actions",
                slice_acts,
            ],
            capture_output=True,
            text=True,
            timeout=45,
            check=False,
        )
        if proc.returncode != 0:
            raise SolutionError(f"pacman_headless round {r_idx} failed (rc={proc.returncode})")
        meta = json.loads(proc.stdout.strip().splitlines()[-1])
        cum_score += int(meta["score_good"])
        cum_enemy += int(meta["score_bad"])
        total_ticks += int(meta["ticks"])
        offset += int(meta["ticks"])
        rounds_meta.append(
            {
                "round": r_idx,
                "seed": round_seed,
                "outcome": meta["outcome"],
                "won": bool(meta["won"]),
                "score_good": int(meta["score_good"]),
                "score_bad": int(meta["score_bad"]),
                "ticks": int(meta["ticks"]),
                "food_spawns": int(meta["food_spawns"]),
                "final_px": int(meta["final_px"]),
                "final_py": int(meta["final_py"]),
                "final_food_x": int(meta["final_food_x"]),
                "final_food_y": int(meta["final_food_y"]),
                "trace_fnv1a64": meta["trace_fnv1a64"],
            }
        )
        if meta["won"]:
            rounds_won += 1
        elif meta["outcome"] == "lose":
            outcome = "lose"
            death_tick = total_ticks
            death_round = r_idx
            break
        else:
            outcome = "timeout"
            break

    total_pellets = rounds_target * 10
    pellets_cleared = cum_score // 10
    rem_pellets = max(0, total_pellets - pellets_cleared)
    strict_clear = (
        rounds_won == rounds_target
        and cum_score == rounds_target * 100
        and rem_pellets == 0
        and cum_enemy <= max_enemy_score
        and total_ticks <= max_total_ticks
        and outcome != "lose"
    )
    if rounds_won == rounds_target and outcome != "lose":
        outcome = "win" if strict_clear else "partial_margin_fail"

    payload = {
        "base_seed": base_seed,
        "outcome": outcome,
        "solved": strict_clear,
        "rounds_attempted": len(rounds_meta),
        "rounds_won": rounds_won,
        "cumulative_score": cum_score,
        "cumulative_enemy_score": cum_enemy,
        "remaining_pellets": rem_pellets,
        "total_ticks": total_ticks,
        "death_tick": death_tick,
        "death_round": death_round,
        "rounds": rounds_meta,
    }
    return {
        "final_score": float(cum_score),
        "frames_or_moves": int(total_ticks),
        "determinism_hash": _sha256_json(payload),
        "done": True,
        "solved": bool(strict_clear),
        "info": {
            "outcome": outcome,
            "rounds_attempted": len(rounds_meta),
            "rounds_won": rounds_won,
            "cumulative_enemy_score": cum_enemy,
        },
    }


# ---------------------------------------------------------------------------
# 5. Gomoku ANSI C (ext_c_gomoku)
# ---------------------------------------------------------------------------
def _replay_c_gomoku(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    del work_dir
    if not actions or not all(isinstance(a, str) and ":" in a for a in actions):
        raise SolutionError("Gomoku actions must be a non-empty list of 'id:x,y:ok=0|1' strings")

    mod_path = repo_root / "harness" / "adapters" / "ext_c_gomoku" / "run_and_verify.py"
    mod = _load_adapter_module(mod_path, "_tasbench_c_gomoku")
    res = mod.run_puzzle_suite(task.get("gomoku_agent", "kig_standard_c"))
    if actions != res["actions"]:
        raise SolutionError("Candidate Gomoku tactical actions do not match native C engine verification")
    det_hash = mod.canonical_sha256(
        {
            "actions": res["actions"],
            "final_score": res["final_score"],
            "frames_or_moves": res["frames_or_moves"],
        }
    )
    return {
        "final_score": float(res["final_score"]),
        "frames_or_moves": int(res["frames_or_moves"]),
        "determinism_hash": det_hash,
        "done": True,
        "solved": int(res["final_score"]) >= int(task["reference_score"]),
        "info": {"positions": len(res.get("positions", []))},
    }


# ---------------------------------------------------------------------------
# 6. Precompiled C/C++ UCI Chess engines
# ---------------------------------------------------------------------------
def _format_uci_actions(results: list[dict[str, Any]]) -> list[str]:
    out: list[str] = []
    for r in results:
        st = r.get("score_type") or "cp"
        sv = r.get("score_value", 0)
        if "final_depth" in r:
            out.append(
                f"{r['id']}:{r['bestmove']}:{st}={sv}:d={r['final_depth']}:n={r['nodes']}:ok={int(bool(r['solved']))}"
            )
        else:
            out.append(
                f"{r['id']}:{r['bestmove']}:{st}={sv}:n={r['nodes']}:ok={int(bool(r['solved']))}"
            )
    return out


def _replay_c_uci_chess(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    del work_dir
    if not actions or not all(isinstance(a, str) and a.count(":") >= 4 for a in actions):
        raise SolutionError("UCI chess actions must be a non-empty list of colon-delimited tactical records")

    adapter_dir = task["adapter_dir"]
    depth = int(task["uci_depth"])
    mod_path = repo_root / "harness" / "adapters" / adapter_dir / "run_and_verify.py"
    mod = _load_adapter_module(mod_path, f"_tasbench_uci_{adapter_dir}")
    suite, det_hash = mod.evaluate_suite(depth)
    expected_actions = _format_uci_actions(suite["results"])
    if actions != expected_actions:
        raise SolutionError(
            f"Candidate UCI chess actions do not match native {adapter_dir} depth-{depth} execution"
        )
    return {
        "final_score": float(suite["solved"]),
        "frames_or_moves": int(suite["total"]),
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": int(suite["solved"]) >= int(task["reference_score"]),
        "info": {
            "depth": depth,
            "total_positions": int(suite["total"]),
            "total_nodes": int(suite["total_nodes"]),
        },
    }


# ---------------------------------------------------------------------------
# 7. Native C++ Connect4 AI (ext_cpp_connect4_ai)
# ---------------------------------------------------------------------------
def _replay_cpp_connect4(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    del work_dir
    if not actions or not all(_is_int(a) and 0 <= a <= 6 for a in actions):
        raise SolutionError("Connect4 actions must be a non-empty list of column integers in 0..6")

    binary = repo_root / task["binary_rel"]
    mode = task["connect4_mode"]
    if mode == "puzzles":
        depth = int(task["connect4_depth"])
        proc = subprocess.run(
            [str(binary), "puzzles", str(depth)],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        if proc.returncode != 0:
            raise SolutionError(f"connect4_bench puzzles failed (rc={proc.returncode})")
        res = json.loads(proc.stdout)
        expected_actions = [int(pz["chosen_col"]) for pz in res["puzzles"]]
        if actions != expected_actions:
            raise SolutionError("Candidate Connect4 puzzle columns do not match native C++ engine output")
        canonical = dict(res)
        canonical["puzzles"] = [
            {k: v for k, v in pz.items() if k != "elapsed_ms"} for pz in res["puzzles"]
        ]
        return {
            "final_score": float(res["passed"]),
            "frames_or_moves": int(res["total"]),
            "determinism_hash": _sha256_json(canonical),
            "done": True,
            "solved": int(res["passed"]) == int(res["total"]),
            "info": {"passed": int(res["passed"]), "total": int(res["total"])},
        }
    elif mode == "game":
        cmd = [
            str(binary),
            "game",
            str(task["p1"]),
            str(int(task["p1_depth"])),
            str(task["p2"]),
            str(int(task["p2_depth"])),
            str(int(task["rng_seed"])),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60, check=False)
        if proc.returncode != 0:
            raise SolutionError(f"connect4_bench game failed (rc={proc.returncode})")
        res = json.loads(proc.stdout)
        expected_actions = [int(m) for m in res["moves"]]
        if actions != expected_actions:
            raise SolutionError("Candidate Connect4 move sequence does not match native C++ engine output")
        canonical = {k: v for k, v in res.items() if k != "ai_elapsed_ms"}
        winner = int(res["winner"])
        score = 1 if winner == 1 else (-1 if winner == 2 else 0)
        return {
            "final_score": float(score),
            "frames_or_moves": int(res["plies"]),
            "determinism_hash": _sha256_json(canonical),
            "done": True,
            "solved": winner == 1,
            "info": {"winner": winner, "plies": int(res["plies"])},
        }
    raise SolutionError(f"Unsupported connect4_mode: {mode!r}")


# ---------------------------------------------------------------------------
# 8. Native C++ Othello CLI (ext_cpp_othello)
# ---------------------------------------------------------------------------
def _replay_cpp_othello(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    del work_dir
    if not actions or not all(isinstance(a, dict) and "ply" in a and "move" in a for a in actions):
        raise SolutionError("Othello actions must be a non-empty list of move dicts containing 'ply' and 'move'")

    mod_path = repo_root / "harness" / "adapters" / "ext_cpp_othello" / "run_and_verify.py"
    mod = _load_adapter_module(mod_path, "_tasbench_cpp_othello")
    replay_name = Path(task["reference_run_file"]).name
    spec = next((s for s in mod.MATCH_SPECS if s["replay_name"] == replay_name), None)
    if spec is None:
        raise SolutionError(f"Unknown ext_cpp_othello match spec for {replay_name}")

    res = mod.run_match(spec)
    if actions != res["actions"]:
        raise SolutionError("Candidate Othello transcript does not match native C++ othello_cli execution")
    return {
        "final_score": float(res["disc_diff"]),
        "frames_or_moves": int(res["total_turns"]),
        "determinism_hash": str(res["determinism_hash"]),
        "done": True,
        "solved": res["disc_diff"] >= int(task["reference_score"]),
        "info": {
            "black_discs": int(res["black_discs"]),
            "white_discs": int(res["white_discs"]),
            "outcome": res["outcome"],
        },
    }


# ---------------------------------------------------------------------------
# 9. Portable C99/C11 Source-Compiled Vendored Engines
# ---------------------------------------------------------------------------
def _get_build_cache_dir(work_dir: Path) -> Path:
    env_cache = os.environ.get("HARBOR_NATIVE_CACHE_DIR")
    cache_dir = Path(env_cache) if env_cache else (work_dir / ".native_c_cache")
    cache_dir.mkdir(parents=True, exist_ok=True)
    return cache_dir


def _compile_cached(cache_dir: Path, cache_key: str, builder_fn) -> Path:
    bin_path = cache_dir / cache_key
    if bin_path.exists() and os.access(bin_path, os.X_OK):
        return bin_path
    tmp_bin = cache_dir / f"{cache_key}.tmp.{os.getpid()}"
    try:
        builder_fn(tmp_bin)
        tmp_bin.replace(bin_path)
    finally:
        tmp_bin.unlink(missing_ok=True)
    return bin_path


def _ensure_source_binary(engine: str, repo_root: Path, cache_dir: Path) -> Path:
    ad = repo_root / "harness" / "adapters" / engine
    tag = hashlib.sha256(str(ad.resolve()).encode("utf-8")).hexdigest()[:10]
    key = f"{engine}_{tag}"

    if engine == "ext_c_exl_2048":
        def _build(out_bin: Path) -> None:
            obj = cache_dir / f"{key}_2048.{os.getpid()}.o"
            try:
                subprocess.run(
                    [
                        "gcc", "-std=c11", "-O2", "-Wno-unused-function",
                        "-Drand=exl_det_rand", "-Dsrand=exl_det_srand", "-Dtime=exl_det_time",
                        "-I", str(ad / "upstream"),
                        "-c", str(ad / "upstream" / "2048.c"),
                        "-o", str(obj),
                    ],
                    check=True,
                    capture_output=True,
                )
                subprocess.run(
                    [
                        "gcc", "-std=c11", "-O2",
                        "-I", str(ad / "upstream"),
                        str(ad / "driver.c"), str(obj), "-lm",
                        "-o", str(out_bin),
                    ],
                    check=True,
                    capture_output=True,
                )
            finally:
                obj.unlink(missing_ok=True)
        return _compile_cached(cache_dir, key, _build)

    if engine == "ext_c_peg_solitaire_mevdschee":
        def _build(out_bin: Path) -> None:
            subprocess.run(
                [
                    "gcc", "-O2", "-std=c99", "-Wno-unused-function",
                    "-I", str(ad), str(ad / "driver.c"), "-o", str(out_bin),
                ],
                check=True,
                capture_output=True,
            )
        return _compile_cached(cache_dir, key, _build)

    if engine == "ext_c_connect_bot":
        def _build(out_bin: Path) -> None:
            subprocess.run(
                ["gcc", "-O2", str(ad / "driver.c"), "-lm", "-o", str(out_bin)],
                check=True,
                capture_output=True,
            )
        return _compile_cached(cache_dir, key, _build)

    if engine == "ext_c_reversi_c":
        def _build(out_bin: Path) -> None:
            lib_sources = [
                "bitboard.c", "board.c", "eval.c", "movegen.c",
                "perft.c", "player.c", "search.c", "tt.c",
            ]
            subprocess.run(
                [
                    "gcc", "-std=c11", "-O2",
                    f"-I{ad / 'upstream' / 'include'}",
                    str(ad / "driver.c"),
                    *[str(ad / "upstream" / "src" / s) for s in lib_sources],
                    "-o", str(out_bin),
                ],
                check=True,
                capture_output=True,
            )
        return _compile_cached(cache_dir, key, _build)

    if engine == "ext_c_checkers_engine":
        def _build(out_bin: Path) -> None:
            subprocess.run(
                [
                    "gcc", "-std=c11", "-O2", "-DNDEBUG",
                    "-DPRINT_OUTPUT=0", "-DUSE_ENDGAME_DB=0", "-DTT_ENTRIES_LOG2=20",
                    str(ad / "driver.c"), "-lm", "-o", str(out_bin),
                ],
                cwd=str(ad),
                check=True,
                capture_output=True,
            )
        return _compile_cached(cache_dir, key, _build)

    if engine == "ext_c_skyscrapers":
        def _build(out_bin: Path) -> None:
            up_srcs = [
                *[str(p) for p in sorted((ad / "upstream" / "core" / "src").glob("*.c"))],
                *[str(p) for p in sorted((ad / "upstream" / "puzzles" / "skyscrapers").glob("*.c"))],
            ]
            subprocess.run(
                [
                    "gcc", "-std=c99", "-O2",
                    f"-I{ad / 'upstream' / 'core' / 'include'}",
                    f"-I{ad / 'upstream' / 'puzzles' / 'skyscrapers'}",
                    str(ad / "driver.c"), *up_srcs,
                    "-o", str(out_bin),
                ],
                check=True,
                capture_output=True,
            )
        return _compile_cached(cache_dir, key, _build)

    raise SolutionError(f"Unsupported source-compiled C engine: {engine!r}")


def _replay_c_source_compiled(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    if not actions:
        raise SolutionError("Action tape must be non-empty")

    engine = task["source_engine"]
    cache_dir = _get_build_cache_dir(work_dir)
    bin_path = _ensure_source_binary(engine, repo_root, cache_dir)
    level_id = task["level_id"]
    commit_sha = task["commit_sha"]
    seed = int(task["rng_seed"])

    if engine == "ext_c_exl_2048":
        if not all(isinstance(a, dict) and a.get("d") in {"U", "D", "L", "R"} for a in actions):
            raise SolutionError("ext_c_exl_2048 actions must be move dicts {i, d, s, m, e} with d in {'U','D','L','R'}")
        policy = task["c_policy"]
        proc = subprocess.run(
            [
                str(bin_path), level_id, str(seed), policy,
                str(int(task["target_tile"])), str(int(task["max_moves"])),
            ],
            capture_output=True, text=True, timeout=60, check=True,
        )
        r = json.loads(proc.stdout)
        if actions != r["actions"]:
            raise SolutionError("Candidate ext_c_exl_2048 actions do not match native C11 driver verification")
        a_hash = _sha256_json(r["actions"])
        s_hash = _sha256_json(
            {
                "final_score": r["final_score"],
                "max_tile": r["max_tile"],
                "moves": r["moves"],
                "empty_cells": r["empty_cells"],
                "e_win": r["e_win"],
                "e_lose": r["e_lose"],
                "solved": r["solved"],
                "final_board": r["final_board"],
            }
        )
        det_hash = _sha256_json(
            {
                "game_id": engine,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "policy": policy,
                "actions_sha256": a_hash,
                "state_sha256": s_hash,
            }
        )
        return {
            "final_score": float(r["final_score"]),
            "frames_or_moves": int(r["moves"]),
            "determinism_hash": det_hash,
            "done": True,
            "solved": bool(r["solved"]),
            "info": {"max_tile": int(r["max_tile"]), "solved": bool(r["solved"])},
        }

    if engine == "ext_c_peg_solitaire_mevdschee":
        if not all(isinstance(a, str) and "," in a and a[-1:] in {"U", "D", "L", "R"} for a in actions):
            raise SolutionError("ext_c_peg_solitaire_mevdschee actions must be jump strings '<r>,<c><U|D|L|R>'")
        policy = task["c_policy"]
        proc = subprocess.run(
            [str(bin_path), level_id, str(seed), policy, str(int(task["node_limit"]))],
            capture_output=True, text=True, timeout=60, check=True,
        )
        r = json.loads(proc.stdout)
        if actions != r["actions"]:
            raise SolutionError("Candidate peg solitaire actions do not match native C99 driver verification")
        a_hash = _sha256_json(r["actions"])
        s_hash = _sha256_json(
            {
                "init_board_fnv1a64": r["init_board_fnv1a64"],
                "final_board_fnv1a64": r["final_board_fnv1a64"],
                "init_pegs": r["init_pegs"],
                "remaining_pegs": r["remaining_pegs"],
                "pegs_cleared": r["pegs_cleared"],
                "final_score": r["final_score"],
                "steps": r["steps"],
                "win_target": r["win_target"],
                "solved": r["solved"],
                "stop_reason": r["stop_reason"],
            }
        )
        det_hash = _sha256_json(
            {
                "game_id": engine,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "policy": policy,
                "actions_sha256": a_hash,
                "state_sha256": s_hash,
            }
        )
        return {
            "final_score": float(r["final_score"]),
            "frames_or_moves": int(r["steps"]),
            "determinism_hash": det_hash,
            "done": True,
            "solved": bool(r["solved"]),
            "info": {"remaining_pegs": int(r["remaining_pegs"]), "solved": bool(r["solved"])},
        }

    if engine == "ext_c_connect_bot":
        if not all(_is_int(a) and 1 <= a <= 7 for a in actions):
            raise SolutionError("ext_c_connect_bot actions must be 1-indexed column integers in 1..7")
        policy = task["c_policy"]
        p1_depth = int(task["p1_depth"])
        opp_depth = int(task["opp_depth"])
        proc = subprocess.run(
            [str(bin_path), str(task["opening"]), str(p1_depth), str(opp_depth), str(seed)],
            capture_output=True, text=True, timeout=60, check=True,
        )
        r = json.loads(proc.stdout)
        if actions != r["actions"]:
            raise SolutionError("Candidate connect-bot actions do not match native C driver verification")
        plies = int(r["plies"])
        outcome = r["outcome"]
        score = (100 - plies) if outcome == "win" else (0 if outcome == "draw" else -100 + plies)
        det_hash = _sha256_json(
            {
                "game_id": engine,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "policy": policy,
                "p1_depth": p1_depth,
                "opp_depth": opp_depth,
                "actions_sha256": _sha256_json(r["actions"]),
                "state_sha256": _sha256_json(r["final_state"]),
                "outcome": outcome,
                "plies": plies,
                "final_score": score,
            }
        )
        return {
            "final_score": float(score),
            "frames_or_moves": plies,
            "determinism_hash": det_hash,
            "done": True,
            "solved": outcome == "win",
            "info": {"outcome": outcome, "plies": plies},
        }

    if engine == "ext_c_reversi_c":
        if not all(isinstance(a, dict) and "p" in a and "sq" in a for a in actions):
            raise SolutionError("ext_c_reversi_c actions must be ply dicts {p, sq, flips, d, eval, nodes}")
        policy = task["c_policy"]
        p1_depth = int(task["p1_depth"])
        opp_depth = int(task["opp_depth"])
        proc = subprocess.run(
            [str(bin_path), str(task["opening"]), str(p1_depth), str(opp_depth)],
            capture_output=True, text=True, timeout=60, check=True,
        )
        r = json.loads(proc.stdout)
        if actions != r["actions"]:
            raise SolutionError("Candidate reversi-c actions do not match native C11 driver verification")
        fs = r["final_state"]
        margin = int(fs["black_count"]) - int(fs["white_count"])
        outcome = r["outcome"]
        score = (200 + margin) if outcome == "win" else (0 if outcome == "draw" else -200 + margin)
        det_hash = _sha256_json(
            {
                "game_id": engine,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "policy": policy,
                "p1_depth": p1_depth,
                "opp_depth": opp_depth,
                "actions_sha256": _sha256_json(r["actions"]),
                "state_sha256": _sha256_json(fs),
                "outcome": outcome,
                "plies": int(r["plies"]),
                "final_score": score,
            }
        )
        return {
            "final_score": float(score),
            "frames_or_moves": int(r["plies"]),
            "determinism_hash": det_hash,
            "done": True,
            "solved": outcome == "win",
            "info": {"outcome": outcome, "margin": margin},
        }

    if engine == "ext_c_checkers_engine":
        if not all(isinstance(a, dict) and "p" in a and "from" in a and "to" in a for a in actions):
            raise SolutionError("ext_c_checkers_engine actions must be ply dicts {p, from, to, cap, promo, ...}")
        ad_mod = _load_adapter_module(
            repo_root / "harness" / "adapters" / engine / "adapter.py", "_tasbench_c_checkers"
        )
        sc = next((s for s in ad_mod.SCENARIOS if s["level_id"] == level_id), None)
        if sc is None:
            raise SolutionError(f"Unknown checkers scenario: {level_id!r}")
        p1, p2, p1k, p2k = ad_mod.parse_board(sc["rows"])
        p1_depth = int(task["p1_depth"])
        opp_depth = int(task["opp_depth"])
        max_plies = int(task.get("max_plies", ad_mod.MAX_PLIES))
        proc = subprocess.run(
            [
                str(bin_path),
                f"0x{p1:016x}", f"0x{p2:016x}", f"0x{p1k:016x}", f"0x{p2k:016x}",
                str(sc["player"]), str(p1_depth), str(opp_depth), str(max_plies),
            ],
            capture_output=True, text=True, timeout=60, check=True,
        )
        r = json.loads(proc.stdout)
        if actions != r["actions"]:
            raise SolutionError("Candidate checkers actions do not match native C11 driver verification")
        fs = r["final_state"]
        margin = (int(fs["p1_men"]) + 2 * int(fs["p1_kings"])) - (int(fs["p2_men"]) + 2 * int(fs["p2_kings"]))
        plies = int(r["plies"])
        outcome = r["outcome"]
        score = (
            (200 + 15 * margin - plies)
            if outcome == "win"
            else (15 * margin if outcome == "draw" else -200 + 15 * margin + plies)
        )
        det_hash = _sha256_json(
            {
                "game_id": engine,
                "commit_sha": commit_sha,
                "level_id": level_id,
                "rng_seed": seed,
                "policy": task["c_policy"],
                "p1_depth": p1_depth,
                "opp_depth": opp_depth,
                "actions_sha256": _sha256_json(r["actions"]),
                "state_sha256": _sha256_json(fs),
                "outcome": outcome,
                "plies": plies,
                "final_score": score,
            }
        )
        return {
            "final_score": float(score),
            "frames_or_moves": plies,
            "determinism_hash": det_hash,
            "done": True,
            "solved": outcome == "win",
            "info": {"outcome": outcome, "margin": margin, "plies": plies},
        }

    if engine == "ext_c_skyscrapers":
        if not all(isinstance(a, str) and "," in a and "=" in a for a in actions):
            raise SolutionError("ext_c_skyscrapers actions must be grid placement strings '<r>,<c>=<height>'")
        ad_mod = _load_adapter_module(
            repo_root / "harness" / "adapters" / engine / "adapter.py", "_tasbench_c_skyscrapers"
        )
        puz = next((p for p in ad_mod.build_puzzles() if p["level_id"] == level_id), None)
        if puz is None:
            raise SolutionError(f"Unknown skyscrapers puzzle: {level_id!r}")
        policy_cli = task["c_policy"]
        agent_id = task["c_agent_id"]
        proc = subprocess.run(
            [str(bin_path), policy_cli, str(puz["n"]), puz["clues"]],
            capture_output=True, text=True, timeout=60, check=True,
        )
        r = json.loads(proc.stdout)
        expected_actions = ad_mod._grid_to_actions(r["final_grid"], puz["n"])
        if actions != expected_actions:
            raise SolutionError("Candidate skyscrapers grid placements do not match native C99 verification")
        actions_sha = _sha256_str(json.dumps(expected_actions, separators=(",", ":")))
        state_obj = {
            "game_id": engine,
            "level_id": level_id,
            "agent_id": agent_id,
            "solved": r["solved"],
            "budget_exceeded": r["budget_exceeded"],
            "nodes_expanded": r["nodes_expanded"],
            "backtracks": r["backtracks"],
            "guesses": r["guesses"],
            "final_grid": r["final_grid"],
        }
        state_sha = _sha256_str(json.dumps(state_obj, sort_keys=True, separators=(",", ":")))
        det_hash = _sha256_str(f"{actions_sha}|{state_sha}")
        solved = bool(r["solved"])
        nodes = int(r["nodes_expanded"])
        score = nodes if solved else (int(ad_mod.PENALTY_BASE) + nodes)
        return {
            "final_score": float(score),
            "frames_or_moves": nodes,
            "determinism_hash": det_hash,
            "done": True,
            "solved": solved,
            "info": {"nodes_expanded": nodes, "backtracks": int(r["backtracks"]), "solved": solved},
        }

    raise SolutionError(f"Unsupported source_engine: {engine!r}")


# ---------------------------------------------------------------------------
# Dispatcher, Reward Computation, and Double-Run Evaluation
# ---------------------------------------------------------------------------
def replay_once(
    task: dict[str, Any], actions: list[Any], repo_root: Path, work_dir: Path
) -> dict[str, Any]:
    adapter_type = task["adapter_type"]
    if adapter_type == "crisp_c":
        return _replay_crisp_c(task, actions, repo_root, work_dir)
    if adapter_type == "tatham_c":
        return _replay_tatham_c(task, actions, repo_root, work_dir)
    if adapter_type == "c_pacman":
        return _replay_c_pacman(task, actions, repo_root, work_dir)
    if adapter_type == "c_pacman_hard":
        return _replay_c_pacman_hard(task, actions, repo_root, work_dir)
    if adapter_type == "c_gomoku":
        return _replay_c_gomoku(task, actions, repo_root, work_dir)
    if adapter_type == "c_uci_chess":
        return _replay_c_uci_chess(task, actions, repo_root, work_dir)
    if adapter_type == "cpp_connect4":
        return _replay_cpp_connect4(task, actions, repo_root, work_dir)
    if adapter_type == "cpp_othello":
        return _replay_cpp_othello(task, actions, repo_root, work_dir)
    if adapter_type == "c_source_compiled":
        return _replay_c_source_compiled(task, actions, repo_root, work_dir)
    raise SolutionError(f"Unknown native_c adapter_type: {adapter_type!r}")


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
    """Perform double-run deterministic verification and Harbor reward scoring."""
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
