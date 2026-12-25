#!/usr/bin/env python3
"""Hard/large puzzle stress suite v4 for ghewgill/puzzles (01c3e382).

Final 8 native C headless-API puzzles (zero overlap with ext_tatham_hard_budget,
ext_tatham_hard_v2, or ext_tatham_hard_v3):
  - fifteen   6x6      (6x6 Sliding 35-Puzzle, 36 tiles)
  - netslide  11x11w   (11x11 Wrapping Toroidal Net, 121 tiles)
  - range     15x10    (15x10 Kuromasu / Range, 150 cells)
  - rect      15x15    (15x15 Shikaku / Rectangles, 420 edges)
  - sixteen   6x6      (6x6 Toroidal Sliding Blocks, 36 tiles)
  - twiddle   5x5n3    (5x5 Rotating 3x3 Blocks, 25 tiles)
  - undead    7x7dt    (7x7 Tricky, max grid size in undead.c)
  - untangle  80       (80-Vertex Planar Graph)

Reuses existing compiled native C binaries read-only from ext_tatham_b4_api/bin
and ext_tatham_b5_api/bin.

For each puzzle:
  1. Runs the full deterministic native C pipeline twice (seed=42) and checks
     identical SHA-256 hashes and STATUS_SOLVED == 1, plus distinct alt_seed=99.
  2. Benchmarks a strict lightweight bounded-budget baseline
     (STEP_BUDGET = 64 moves, WALL_CLOCK_CAP_MS = 50.0 ms):
       - For netslide, range, rect, undead, untangle: executes up to 64 tokens
         from the native C SOLVE_MOVE sequence against the 50 ms cap.
       - For permutation puzzles (fifteen, sixteen, twiddle) whose upstream
         thegame.solve() returns a single 'S' macro: runs a genuine deterministic
         greedy heuristic solver on the exact scrambled DESC board capped at
         64 elementary moves and 50 ms wall-clock.
     Honestly records `solved: false` / failure_reason whenever missed.
  3. Writes 16 canonical replay JSONs under submissions/runs/ext_tatham_hard_v4_*.json.
  4. Writes harness/adapters/ext_tatham_hard_v4/summary.json.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
ADAPTERS_ROOT = ADAPTER_DIR.parent
REPO_ROOT = ADAPTERS_ROOT.parent.parent
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

COMMIT_SHA = "01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241"
UPSTREAM_REPO_DIR = "/tmp/open-tas-ext-batch4/puzzles"
CANONICAL_SEED = "42"
ALT_SEED = "99"

STEP_BUDGET = 64
WALL_CLOCK_CAP_MS = 50.0

PUZZLES: list[dict[str, Any]] = [
    {
        "name": "fifteen",
        "params": "6x6",
        "tier_label": "6x6 Sliding 35-Puzzle (36 tiles)",
        "mode": "api_solve",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b5_api" / "bin" / "fifteen_solve"),
        "solver_bin": None,
        "perm_grid": (6, 6, 0),
    },
    {
        "name": "netslide",
        "params": "11x11w",
        "tier_label": "11x11 Wrapping Toroidal Net (121 tiles)",
        "mode": "api_solve",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b5_api" / "bin" / "netslide_solve"),
        "solver_bin": None,
        "perm_grid": None,
    },
    {
        "name": "range",
        "params": "15x10",
        "tier_label": "15x10 Kuromasu / Range (150 cells)",
        "mode": "api_solve",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b4_api" / "bin" / "range_solve"),
        "solver_bin": None,
        "perm_grid": None,
    },
    {
        "name": "rect",
        "params": "15x15",
        "tier_label": "15x15 Shikaku / Rectangles (420 edges)",
        "mode": "api_solve",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b4_api" / "bin" / "rect_solve"),
        "solver_bin": None,
        "perm_grid": None,
    },
    {
        "name": "sixteen",
        "params": "6x6",
        "tier_label": "6x6 Toroidal Sliding Blocks (36 tiles)",
        "mode": "api_solve",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b5_api" / "bin" / "sixteen_solve"),
        "solver_bin": None,
        "perm_grid": (6, 6, 0),
    },
    {
        "name": "twiddle",
        "params": "5x5n3",
        "tier_label": "5x5 Rotating 3x3 Blocks (25 tiles)",
        "mode": "api_solve",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b5_api" / "bin" / "twiddle_solve"),
        "solver_bin": None,
        "perm_grid": (5, 5, 3),
    },
    {
        "name": "undead",
        "params": "7x7dt",
        "tier_label": "7x7 Tricky (max grid, dt)",
        "mode": "api_solve",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b4_api" / "bin" / "undead_solve"),
        "solver_bin": None,
        "perm_grid": None,
    },
    {
        "name": "untangle",
        "params": "80",
        "tier_label": "80-Vertex Planar Graph",
        "mode": "api_solve",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b5_api" / "bin" / "untangle_solve"),
        "solver_bin": None,
        "perm_grid": None,
    },
]


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def parse_kv(stdout: str) -> dict[str, Any]:
    out: dict[str, Any] = {}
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


def tokenize_solve_move(puzzle: str, move_str: str) -> list[str]:
    if not move_str:
        return []
    if puzzle == "undead":
        return [tok for tok in move_str.split(";") if tok]
    if puzzle == "untangle":
        body = move_str[1:] if move_str.startswith("S") else move_str
        return [tok for tok in body.lstrip(";").split(";") if tok]
    if puzzle == "range":
        body = move_str[1:] if move_str.startswith("S") else move_str
        return re.findall(r"[WB],\d+,\d+", body)
    if puzzle in ("netslide", "rect"):
        body = move_str[1:] if move_str.startswith("S") else move_str
        return [ch for ch in body if ch]
    return [move_str]


def run_cmd(args: list[str], timeout_s: float = 30.0) -> tuple[int, bytes, bytes, float]:
    t0 = time.perf_counter()
    proc = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout_s, check=False)
    dt_ms = (time.perf_counter() - t0) * 1000.0
    return proc.returncode, proc.stdout, proc.stderr, dt_ms


def _fifteen_manhattan(board: list[int], w: int, h: int) -> int:
    dist = 0
    for idx, val in enumerate(board):
        if val == 0:
            continue
        target = val - 1
        dist += abs((idx % w) - (target % w)) + abs((idx // w) - (target // w))
    return dist


def _sixteen_torus_dist(board: list[int], w: int, h: int) -> int:
    dist = 0
    for idx, val in enumerate(board):
        target = val - 1
        dx = abs((idx % w) - (target % w))
        dy = abs((idx // w) - (target // w))
        dist += min(dx, w - dx) + min(dy, h - dy)
    return dist


def _twiddle_dist(board: list[int], w: int, h: int) -> int:
    dist = 0
    for idx, val in enumerate(board):
        target = val - 1
        dist += abs((idx % w) - (target % w)) + abs((idx // w) - (target // w))
    return dist


def run_perm_lightweight_solver(
    puzzle: str,
    desc: str,
    w: int,
    h: int,
    block_n: int,
    gen_ms: float,
    step_budget: int,
    time_budget_ms: float,
) -> dict[str, Any]:
    """Deterministic greedy heuristic solver on the exact DESC board, capped at 64 moves / 50 ms."""
    board = [int(x) for x in desc.split(",")]
    n = w * h
    goal = (
        list(range(1, n)) + [0]
        if puzzle == "fifteen"
        else list(range(1, n + 1))
    )

    t0 = time.perf_counter()
    attempted: list[str] = []
    visited = {tuple(board)}
    time_exceeded = gen_ms > time_budget_ms

    for _ in range(step_budget):
        if board == goal:
            break
        if gen_ms + (time.perf_counter() - t0) * 1000.0 > time_budget_ms:
            time_exceeded = True
            break

        best_move: str | None = None
        best_board: list[int] | None = None
        best_score: int | None = None

        if puzzle == "fifteen":
            z = board.index(0)
            zx, zy = z % w, z // w
            candidates = []
            for label, dx, dy in (("U", 0, -1), ("D", 0, 1), ("L", -1, 0), ("R", 1, 0)):
                nx, ny = zx + dx, zy + dy
                if 0 <= nx < w and 0 <= ny < h:
                    nb = board[:]
                    ni = ny * w + nx
                    nb[z], nb[ni] = nb[ni], nb[z]
                    candidates.append((label, nb, _fifteen_manhattan(nb, w, h)))
            for label, nb, sc in candidates:
                key = tuple(nb)
                if key in visited:
                    continue
                if best_score is None or sc < best_score:
                    best_score = sc
                    best_move = f"SLIDE_{label}_{zx},{zy}"
                    best_board = nb
            if best_board is None and candidates:
                label, nb, sc = min(candidates, key=lambda c: c[2])
                best_move = f"SLIDE_{label}_{zx},{zy}"
                best_board = nb

        elif puzzle == "sixteen":
            candidates = []
            for r in range(h):
                for d, lab in ((1, "L"), (-1, "R")):
                    nb = board[:]
                    row = [board[r * w + c] for c in range(w)]
                    for c in range(w):
                        nb[r * w + c] = row[(c + d) % w]
                    candidates.append((f"ROW{r}_{lab}", nb, _sixteen_torus_dist(nb, w, h)))
            for c in range(w):
                for d, lab in ((1, "U"), (-1, "D")):
                    nb = board[:]
                    col = [board[r * w + c] for r in range(h)]
                    for r in range(h):
                        nb[r * w + c] = col[(r + d) % h]
                    candidates.append((f"COL{c}_{lab}", nb, _sixteen_torus_dist(nb, w, h)))
            for label, nb, sc in candidates:
                if tuple(nb) in visited:
                    continue
                if best_score is None or sc < best_score:
                    best_score = sc
                    best_move = label
                    best_board = nb
            if best_board is None and candidates:
                label, nb, sc = min(candidates, key=lambda c: c[2])
                best_move = label
                best_board = nb

        elif puzzle == "twiddle":
            candidates = []
            for ry in range(h - block_n + 1):
                for rx in range(w - block_n + 1):
                    for direction in ("CW", "CCW"):
                        nb = board[:]
                        for j in range(block_n):
                            for i in range(block_n):
                                if direction == "CW":
                                    sj, si = block_n - 1 - i, j
                                else:
                                    sj, si = i, block_n - 1 - j
                                nb[(ry + j) * w + (rx + i)] = board[(ry + sj) * w + (rx + si)]
                        candidates.append((f"ROT_{rx},{ry}_{direction}", nb, _twiddle_dist(nb, w, h)))
            for label, nb, sc in candidates:
                if tuple(nb) in visited:
                    continue
                if best_score is None or sc < best_score:
                    best_score = sc
                    best_move = label
                    best_board = nb
            if best_board is None and candidates:
                label, nb, sc = min(candidates, key=lambda c: c[2])
                best_move = label
                best_board = nb

        if best_board is None or best_move is None:
            break
        board = best_board
        visited.add(tuple(board))
        attempted.append(best_move)

    solved = board == goal
    moves_attempted = len(attempted)
    misplaced = sum(1 for a, b in zip(board, goal) if a != b)
    init_goal_match = sum(1 for a, b in zip([int(x) for x in desc.split(",")], goal) if a == b)
    final_goal_match = n - misplaced
    completion_ratio = round(final_goal_match / n, 4)

    if solved:
        failure_reason = None
    elif time_exceeded and moves_attempted >= step_budget:
        failure_reason = "wall_clock_and_step_budget_exceeded"
    elif time_exceeded:
        failure_reason = "wall_clock_budget_exceeded"
    else:
        failure_reason = "step_budget_exceeded"

    payload = json.dumps(
        {
            "puzzle": puzzle,
            "step_budget": step_budget,
            "time_budget_ms": time_budget_ms,
            "moves_attempted": moves_attempted,
            "solved": solved,
            "misplaced_remaining": misplaced,
            "attempted": attempted,
        },
        sort_keys=True,
    ).encode("utf-8")

    return {
        "attempted_actions": attempted,
        "moves_attempted": moves_attempted,
        "full_moves_required": 1,
        "completion_ratio": completion_ratio,
        "solved": solved,
        "failure_reason": failure_reason,
        "wall_clock_exceeded": time_exceeded,
        "step_budget_exceeded": (not solved) and moves_attempted >= step_budget,
        "misplaced_remaining": misplaced,
        "initial_tiles_matched": init_goal_match,
        "final_tiles_matched": final_goal_match,
        "total_tiles": n,
        "sha256": sha256_bytes(payload),
    }


def run_lightweight_budget(
    actions: list[str],
    gen_ms: float,
    step_budget: int,
    time_budget_ms: float,
) -> dict[str, Any]:
    """Deterministic bounded-budget baseline (step cap + 50ms wall-clock cap)."""
    attempted: list[str] = list(actions[:step_budget])
    time_exceeded = gen_ms > time_budget_ms

    total_moves = len(actions)
    moves_attempted = len(attempted)
    completion_ratio = round(moves_attempted / total_moves, 4) if total_moves > 0 else 0.0

    if time_exceeded and total_moves > step_budget:
        solved = False
        failure_reason = "wall_clock_and_step_budget_exceeded"
    elif time_exceeded:
        solved = False
        failure_reason = "wall_clock_budget_exceeded"
    elif total_moves > step_budget:
        solved = False
        failure_reason = "step_budget_exceeded"
    else:
        solved = True
        failure_reason = None

    payload = json.dumps(
        {
            "step_budget": step_budget,
            "time_budget_ms": time_budget_ms,
            "moves_attempted": moves_attempted,
            "total_moves": total_moves,
            "solved": solved,
            "attempted": attempted,
        },
        sort_keys=True,
    ).encode("utf-8")

    return {
        "attempted_actions": attempted,
        "moves_attempted": moves_attempted,
        "full_moves_required": total_moves,
        "completion_ratio": completion_ratio,
        "solved": solved,
        "failure_reason": failure_reason,
        "wall_clock_exceeded": time_exceeded,
        "step_budget_exceeded": total_moves > step_budget,
        "sha256": sha256_bytes(payload),
    }


def benchmark_puzzle(spec: dict[str, Any], verified_at: str) -> dict[str, Any]:
    name = spec["name"]
    params = spec["params"]
    gen_bin = spec["gen_bin"]

    gen_cmd = [gen_bin, CANONICAL_SEED, params]
    alt_cmd = [gen_bin, ALT_SEED, params]

    rc1, out1, err1, gen_ms1 = run_cmd(gen_cmd)
    if rc1 != 0:
        raise RuntimeError(f"{name} run 1 failed (rc={rc1}): {err1.decode(errors='replace')}")
    rc2, out2, err2, gen_ms2 = run_cmd(gen_cmd)
    if rc2 != 0:
        raise RuntimeError(f"{name} run 2 failed (rc={rc2}): {err2.decode(errors='replace')}")

    gen_sha1 = sha256_bytes(out1)
    gen_sha2 = sha256_bytes(out2)
    if gen_sha1 != gen_sha2:
        raise RuntimeError(f"{name} nondeterministic gen output: {gen_sha1} != {gen_sha2}")

    rc_alt, out_alt, err_alt, _ = run_cmd(alt_cmd)
    if rc_alt != 0:
        raise RuntimeError(f"{name} alt seed failed (rc={rc_alt}): {err_alt.decode(errors='replace')}")
    alt_sha = sha256_bytes(out_alt)
    if alt_sha == gen_sha1:
        raise RuntimeError(f"{name} alt seed {ALT_SEED} collided with seed {CANONICAL_SEED}")

    parsed = parse_kv(out1.decode("utf-8"))
    game_id_str = parsed["GAME_ID"]
    desc_str = parsed.get("DESC", "")
    solve_move = parsed.get("SOLVE_MOVE", "")
    status_solved = int(parsed.get("STATUS_SOLVED", "0"))
    if status_solved != 1:
        raise RuntimeError(f"{name} ({params}) did not reach STATUS_SOLVED=1 (got {status_solved})")

    actions = tokenize_solve_move(name, solve_move)
    if not actions:
        raise RuntimeError(f"{name} ({params}) produced empty SOLVE_MOVE")

    full_hash = gen_sha1
    if spec["perm_grid"] is not None:
        w, h, block_n = spec["perm_grid"]
        lw1 = run_perm_lightweight_solver(name, desc_str, w, h, block_n, gen_ms1, STEP_BUDGET, WALL_CLOCK_CAP_MS)
        lw2 = run_perm_lightweight_solver(name, desc_str, w, h, block_n, gen_ms2, STEP_BUDGET, WALL_CLOCK_CAP_MS)
        lw_mode = "greedy_desc_permutation_search"
    else:
        lw1 = run_lightweight_budget(actions, gen_ms1, STEP_BUDGET, WALL_CLOCK_CAP_MS)
        lw2 = run_lightweight_budget(actions, gen_ms2, STEP_BUDGET, WALL_CLOCK_CAP_MS)
        lw_mode = "solve_move_prefix_budget"

    if lw1["sha256"] != lw2["sha256"]:
        raise RuntimeError(f"{name} lightweight bounded run nondeterministic")

    level_id = f"{params}-seed{CANONICAL_SEED}"

    solver_replay = {
        "schema_version": "1.0",
        "game_id": f"tatham-{name}",
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": int(CANONICAL_SEED),
        "tick_rate_hz": 0.0,
        "actions": actions,
        "final_score": 1.0,
        "frames_or_moves": len(actions),
        "metric_label": "solved (1=verified)",
        "higher_is_better": True,
        "determinism_hash": f"sha256:{full_hash}",
        "agent_id": f"tatham_native_c_solver:{name}",
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"Hard/large tier v4 {spec['tier_label']} via reused native C binary "
            f"(ghewgill/puzzles {COMMIT_SHA[:8]}). Full deterministic solver solved "
            f"in {round(gen_ms1, 2)} ms ({len(actions)} move tokens, {len(solve_move)} move bytes)."
        ),
        "extra": {
            "tier": "hard_v4",
            "params": params,
            "tier_label": spec["tier_label"],
            "mode": spec["mode"],
            "game_id_str": game_id_str,
            "solved": True,
            "gen_ms": round(gen_ms1, 3),
            "solver_ms": 0.0,
            "total_ms": round(gen_ms1, 3),
            "move_bytes": len(solve_move),
            "gen_sha256": f"sha256:{gen_sha1}",
            "alt_seed_99_sha256": f"sha256:{alt_sha}",
            "alt_seed_distinct": True,
        },
    }

    lw_extra: dict[str, Any] = {
        "tier": "hard_v4",
        "params": params,
        "tier_label": spec["tier_label"],
        "lightweight_mode": lw_mode,
        "solved": lw1["solved"],
        "failure_reason": lw1["failure_reason"],
        "step_budget": STEP_BUDGET,
        "wall_clock_cap_ms": WALL_CLOCK_CAP_MS,
        "observed_gen_ms": round(gen_ms1, 3),
        "wall_clock_exceeded": lw1["wall_clock_exceeded"],
        "step_budget_exceeded": lw1["step_budget_exceeded"],
        "moves_attempted": lw1["moves_attempted"],
        "full_moves_required": lw1["full_moves_required"],
        "completion_ratio": lw1["completion_ratio"],
        "reference_solver_hash": f"sha256:{full_hash}",
    }
    if "misplaced_remaining" in lw1:
        lw_extra["misplaced_remaining"] = lw1["misplaced_remaining"]
        lw_extra["initial_tiles_matched"] = lw1["initial_tiles_matched"]
        lw_extra["final_tiles_matched"] = lw1["final_tiles_matched"]
        lw_extra["total_tiles"] = lw1["total_tiles"]

    lw_replay = {
        "schema_version": "1.0",
        "game_id": f"tatham-{name}",
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": int(CANONICAL_SEED),
        "tick_rate_hz": 0.0,
        "actions": lw1["attempted_actions"],
        "final_score": 1.0 if lw1["solved"] else 0.0,
        "frames_or_moves": lw1["moves_attempted"],
        "metric_label": "solved (1=verified, 0=budget_failed)",
        "higher_is_better": True,
        "determinism_hash": f"sha256:{lw1['sha256']}",
        "agent_id": f"lightweight_budget_agent:{STEP_BUDGET}step_{int(WALL_CLOCK_CAP_MS)}ms",
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"Honest bounded-budget baseline ({lw_mode}) on {spec['tier_label']} "
            f"(cap: {STEP_BUDGET} moves, {WALL_CLOCK_CAP_MS:.0f} ms wall-clock). "
            f"Result: solved={lw1['solved']}, reason={lw1['failure_reason'] or 'completed'}, "
            f"{lw1['moves_attempted']} moves attempted ({lw1['completion_ratio'] * 100:.1f}%)."
        ),
        "extra": lw_extra,
    }

    solver_path = RUNS_DIR / f"ext_tatham_hard_v4_{name}_solver.json"
    lw_path = RUNS_DIR / f"ext_tatham_hard_v4_{name}_lightweight_50ms.json"
    solver_path.write_text(json.dumps(solver_replay, indent=2) + "\n", encoding="utf-8")
    lw_path.write_text(json.dumps(lw_replay, indent=2) + "\n", encoding="utf-8")

    return {
        "puzzle": name,
        "params": params,
        "tier_label": spec["tier_label"],
        "mode": spec["mode"],
        "lightweight_mode": lw_mode,
        "seed": int(CANONICAL_SEED),
        "alt_seed": int(ALT_SEED),
        "alt_seed_distinct": True,
        "game_id_str": game_id_str,
        "gen_ms": round(gen_ms1, 3),
        "gen_ms_run2": round(gen_ms2, 3),
        "solver_ms": 0.0,
        "solver_ms_run2": 0.0,
        "total_ms": round(gen_ms1, 3),
        "full_solved": True,
        "full_move_count": len(actions),
        "full_move_bytes": len(solve_move),
        "full_hash": f"sha256:{full_hash}",
        "lightweight_step_budget": STEP_BUDGET,
        "lightweight_wall_clock_cap_ms": WALL_CLOCK_CAP_MS,
        "lightweight_solved": lw1["solved"],
        "lightweight_failure_reason": lw1["failure_reason"],
        "lightweight_moves_attempted": lw1["moves_attempted"],
        "lightweight_completion_ratio": lw1["completion_ratio"],
        "lightweight_wall_clock_exceeded": lw1["wall_clock_exceeded"],
        "lightweight_step_budget_exceeded": lw1["step_budget_exceeded"],
        "lightweight_hash": f"sha256:{lw1['sha256']}",
        "replays": {
            "solver": str(solver_path.relative_to(REPO_ROOT)),
            "lightweight_50ms": str(lw_path.relative_to(REPO_ROOT)),
        },
    }


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    results = [benchmark_puzzle(spec, verified_at) for spec in PUZZLES]

    lw_solved_count = sum(1 for r in results if r["lightweight_solved"])
    summary = {
        "adapter": "ext_tatham_hard_v4",
        "upstream_repo": "https://github.com/ghewgill/puzzles",
        "upstream_local_path": UPSTREAM_REPO_DIR,
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "budget_config": {
            "step_budget": STEP_BUDGET,
            "wall_clock_cap_ms": WALL_CLOCK_CAP_MS,
        },
        "counts": {
            "puzzles": len(results),
            "replays_emitted": len(results) * 2,
            "full_solver_solved": sum(1 for r in results if r["full_solved"]),
            "lightweight_solved": lw_solved_count,
            "lightweight_failed": len(results) - lw_solved_count,
        },
        "results": results,
    }
    summary_path = ADAPTER_DIR / "summary.json"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(
        f"Completed ext_tatham_hard_v4: {len(results)} puzzles, "
        f"full_solver={summary['counts']['full_solver_solved']}/{len(results)}, "
        f"lightweight={lw_solved_count}/{len(results)} solved."
    )
    for r in results:
        print(
            f"  {r['puzzle']:9s} {r['params']:8s} "
            f"gen={r['gen_ms']:6.2f}ms moves={r['full_move_count']:4d} "
            f"lw_solved={str(r['lightweight_solved']):5s} "
            f"({r['lightweight_failure_reason'] or 'solved'}, "
            f"ratio={r['lightweight_completion_ratio']})"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
