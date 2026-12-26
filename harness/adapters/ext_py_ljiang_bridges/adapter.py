#!/usr/bin/env python3
"""open-tas-bench adapter for ljiang9/bridges (MIT, commit 1514a3520590).

Wraps upstream `upstream/bridges.py` directly (unmodified, pure stdlib).

Benchmarks 8 diverse Hashiwokakero / Bridges puzzles (4x4 to 7x7) across two
deterministic policies:
  1. `baseline` (`baseline_greedy`): Single-pass greedy bridge builder that
     places `min(2, rem[i], rem[j])` non-crossing bridges in canonical edge
     order without backtracking.
  2. `tas_solver` (`tas_exact_solver`): Exact upstream backtracking solver
     `solve_puzzle(islands, numbers, max_solutions=1)`.

Every resulting assignment is checked with upstream `check_solution()`
(valid bridge count in {0, 1, 2}, exact island degrees, zero crossings,
single connected component).
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import importlib.util
import json
import platform
import random
import time
from pathlib import Path
from typing import Any

ADAPTER_ID = "ext_py_ljiang_bridges"
UPSTREAM_REPO = "ljiang9/bridges"
UPSTREAM_URL = "https://github.com/ljiang9/bridges"
UPSTREAM_COMMIT = "1514a3520590acd45dd32bc09ccdf0fa14ceab9d"
UPSTREAM_LICENSE = "MIT"
RNG_SEED = 66
METRIC_LABEL = (
    "bridges_score (solved_bonus=+100000, +1000*connected, "
    "+100*satisfied_islands, +10*bridges_placed, -min(conflicts,9999))"
)

HERE = Path(__file__).resolve().parent
UPSTREAM_DIR = HERE / "upstream"


def _load_upstream_bridges():
    module_path = UPSTREAM_DIR / "bridges.py"
    spec = importlib.util.spec_from_file_location("upstream_bridges", str(module_path))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Failed to load spec for {module_path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


bridges = _load_upstream_bridges()

PUZZLE_SUITE: list[dict[str, Any]] = [
    {"id": "4x4_corners", "kind": "handcrafted", "size": 4, "seed": 0, "island_target": 4, "tier": "easy", "desc": "Handcrafted 4x4 corners from upstream selftest()"},
    {"id": "5x5_s1", "kind": "generated", "size": 5, "seed": 1, "island_target": 6, "tier": "easy", "desc": "Generated 5x5 (seed=1, 6 islands)"},
    {"id": "5x5_s42", "kind": "generated", "size": 5, "seed": 42, "island_target": 7, "tier": "normal", "desc": "Generated 5x5 (seed=42, 7 islands)"},
    {"id": "5x5_s101", "kind": "generated", "size": 5, "seed": 101, "island_target": 8, "tier": "normal", "desc": "Generated 5x5 (seed=101, 8 islands)"},
    {"id": "6x6_s7", "kind": "generated", "size": 6, "seed": 7, "island_target": 8, "tier": "normal", "desc": "Generated 6x6 (seed=7, 8 islands)"},
    {"id": "6x6_s19", "kind": "generated", "size": 6, "seed": 19, "island_target": 9, "tier": "hard", "desc": "Generated 6x6 (seed=19, 9 islands)"},
    {"id": "6x6_s33", "kind": "generated", "size": 6, "seed": 33, "island_target": 10, "tier": "hard", "desc": "Generated 6x6 (seed=33, 10 islands)"},
    {"id": "7x7_s55", "kind": "generated", "size": 7, "seed": 55, "island_target": 11, "tier": "hard", "desc": "Generated 7x7 (seed=55, 11 islands)"},
]


def _canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def _sha256_prefixed(obj: Any) -> str:
    return "sha256:" + hashlib.sha256(_canonical_json(obj).encode("utf-8")).hexdigest()


def _build_puzzle(spec: dict[str, Any]) -> tuple[list[tuple[int, int]], list[int], list[Any], int]:
    if spec["kind"] == "handcrafted":
        islands = [(0, 0), (0, 3), (3, 0), (3, 3)]
        numbers = [2, 2, 2, 2]
        edges = bridges.candidates(islands)
        return islands, numbers, edges, spec["size"]
    rng = random.Random(spec["seed"])
    islands, numbers, edges, _gen_assign = bridges.generate(
        spec["size"], rng, island_target=spec["island_target"]
    )
    return islands, numbers, edges, spec["size"]


def _verify_assignment(
    islands: list[tuple[int, int]],
    numbers: list[int],
    edges: list[Any],
    assign: list[int],
) -> dict[str, Any]:
    ok, reason = bridges.check_solution(islands, numbers, edges, assign)
    n = len(islands)
    deg = [0] * n
    for e, b in enumerate(assign):
        i, j = edges[e][0], edges[e][1]
        deg[i] += b
        deg[j] += b
    satisfied = sum(1 for i in range(n) if deg[i] == numbers[i])
    degree_deficit = sum(abs(deg[i] - numbers[i]) for i in range(n))
    crossings = 0
    for a in range(len(edges)):
        if assign[a] > 0:
            for b in range(a + 1, len(edges)):
                if assign[b] > 0 and bridges.crosses(edges[a], edges[b]):
                    crossings += 1
    is_conn = bridges.connected(islands, edges, assign)
    bridges_placed = sum(assign)
    return {
        "solved": bool(ok),
        "reason": reason,
        "total_islands": n,
        "satisfied_islands": satisfied,
        "degree_deficit": degree_deficit,
        "crossings": crossings,
        "connected": bool(is_conn),
        "bridges_placed": bridges_placed,
    }


def _assign_to_actions(edges: list[Any], assign: list[int]) -> list[dict[str, Any]]:
    actions: list[dict[str, Any]] = []
    idx = 0
    for e, b in enumerate(assign):
        if b > 0:
            i, j, orient, a, b1, b2 = edges[e]
            actions.append(
                {
                    "i": idx,
                    "edge": e,
                    "u": i,
                    "v": j,
                    "orient": orient,
                    "coords": [a, b1, b2],
                    "bridges": b,
                }
            )
            idx += 1
    return actions


def _run_baseline_greedy(
    islands: list[tuple[int, int]], numbers: list[int], edges: list[Any]
) -> tuple[list[int], float]:
    t0 = time.perf_counter()
    m = len(edges)
    cross = [set() for _ in range(m)]
    for a in range(m):
        for b in range(a + 1, m):
            if bridges.crosses(edges[a], edges[b]):
                cross[a].add(b)
                cross[b].add(a)
    rem = list(numbers)
    assign = [0] * m
    placed = set()
    # Canonical single-pass greedy order
    for e in range(m):
        i, j = edges[e][0], edges[e][1]
        if any(p in placed for p in cross[e]):
            continue
        b = min(2, rem[i], rem[j])
        if b > 0:
            assign[e] = b
            rem[i] -= b
            rem[j] -= b
            placed.add(e)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return assign, elapsed_ms


def _run_tas_exact_solver(
    islands: list[tuple[int, int]], numbers: list[int], edges: list[Any]
) -> tuple[list[int], float]:
    t0 = time.perf_counter()
    sols = bridges.solve_puzzle(islands, numbers, max_solutions=1)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assign = sols[0] if sols else [0] * len(edges)
    return assign, elapsed_ms


def _compute_score(check: dict[str, Any]) -> int:
    conflicts = check["degree_deficit"] + 10 * check["crossings"]
    return (
        (100000 if check["solved"] else 0)
        + (1000 if check["connected"] else 0)
        + 100 * check["satisfied_islands"]
        + 10 * check["bridges_placed"]
        - min(conflicts, 9999)
    )


def _run_once(spec: dict[str, Any], policy: str) -> dict[str, Any]:
    islands, numbers, edges, size = _build_puzzle(spec)
    if policy == "baseline":
        assign, elapsed_ms = _run_baseline_greedy(islands, numbers, edges)
        agent_id = "baseline_greedy"
        method = "single_pass_greedy_canonical_order"
    elif policy == "tas_solver":
        assign, elapsed_ms = _run_tas_exact_solver(islands, numbers, edges)
        agent_id = "tas_exact_solver"
        method = "upstream_solve_puzzle_backtracking"
    else:
        raise ValueError(f"Unknown policy: {policy}")

    check = _verify_assignment(islands, numbers, edges, assign)
    actions = _assign_to_actions(edges, assign)
    final_score = _compute_score(check)
    puzzle_text = bridges.render_puzzle(islands, numbers, size)
    solution_text = bridges.render_solution(islands, numbers, edges, assign, size)

    state_payload = {
        "puzzle_id": spec["id"],
        "size": size,
        "islands": [list(p) for p in islands],
        "numbers": numbers,
        "assign": assign,
        "solved": check["solved"],
        "satisfied_islands": check["satisfied_islands"],
        "degree_deficit": check["degree_deficit"],
        "crossings": check["crossings"],
        "connected": check["connected"],
        "bridges_placed": check["bridges_placed"],
    }
    actions_sha = _sha256_prefixed(actions)
    state_sha = _sha256_prefixed(state_payload)
    det_sha = _sha256_prefixed(
        {
            "game_id": ADAPTER_ID,
            "commit_sha": UPSTREAM_COMMIT,
            "puzzle_id": spec["id"],
            "policy": policy,
            "agent_id": agent_id,
            "rng_seed": spec["seed"],
            "final_score": final_score,
            "solved": check["solved"],
            "frames_or_moves": len(actions),
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        }
    )

    return {
        "agent_id": agent_id,
        "method": method,
        "size": size,
        "islands": islands,
        "numbers": numbers,
        "edges_count": len(edges),
        "assign": assign,
        "actions": actions,
        "check": check,
        "final_score": final_score,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
        "puzzle_text": puzzle_text,
        "solution_text": solution_text,
        "elapsed_ms": elapsed_ms,
    }


def run_benchmark(runs_dir: Path, out_summary: Path) -> dict[str, Any]:
    runs_dir.mkdir(parents=True, exist_ok=True)
    host = platform.node()
    now_iso = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    table_rows: list[dict[str, Any]] = []
    files_written: list[str] = []

    for spec in PUZZLE_SUITE:
        for policy in ("baseline", "tas_solver"):
            r1 = _run_once(spec, policy)
            r2 = _run_once(spec, policy)

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            st_match = r1["state_sha256"] == r2["state_sha256"]
            verified = bool(det_match and act_match and st_match)
            solved = bool(r1["check"]["solved"])

            level_id = f"{spec['id']}_{policy}"
            fname = f"{ADAPTER_ID}_{spec['id']}_{policy}.json"
            out_path = runs_dir / fname

            record = {
                "schema_version": "1.0",
                "game_id": ADAPTER_ID,
                "commit_sha": UPSTREAM_COMMIT,
                "level_id": level_id,
                "rng_seed": spec["seed"],
                "tick_rate_hz": 0,
                "final_score": r1["final_score"],
                "frames_or_moves": len(r1["actions"]),
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": r1["agent_id"],
                "verified_at": now_iso,
                "verified_double_run": verified,
                "solved": solved,
                "is_cleared": solved,
                "notes": (
                    f"{spec['id']} ({r1['size']}x{r1['size']}, "
                    f"{r1['check']['total_islands']} islands, {spec['tier']}) {policy}. "
                    f"Double-run verified on {host}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": UPSTREAM_LICENSE,
                    "puzzle_id": spec["id"],
                    "puzzle_source": spec["kind"],
                    "difficulty_tier": spec["tier"],
                    "description": spec["desc"],
                    "size": r1["size"],
                    "candidate_edges": r1["edges_count"],
                    "policy": policy,
                    "method": r1["method"],
                    "total_islands": r1["check"]["total_islands"],
                    "satisfied_islands": r1["check"]["satisfied_islands"],
                    "degree_deficit": r1["check"]["degree_deficit"],
                    "crossings": r1["check"]["crossings"],
                    "connected": r1["check"]["connected"],
                    "bridges_placed": r1["check"]["bridges_placed"],
                    "solved": solved,
                    "verification_reason": r1["check"]["reason"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": act_match,
                    "state_sha256_match": st_match,
                    "puzzle_grid": r1["puzzle_text"],
                    "solution_grid": r1["solution_text"],
                    "host": host,
                    "elapsed_ms": round(r1["elapsed_ms"], 3),
                    "run1_elapsed_ms": round(r1["elapsed_ms"], 3),
                    "run2_elapsed_ms": round(r2["elapsed_ms"], 3),
                    "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
                },
            }

            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(record, f, indent=2)
                f.write("\n")

            files_written.append(fname)
            table_rows.append(
                {
                    "puzzle_id": spec["id"],
                    "policy": policy,
                    "agent_id": r1["agent_id"],
                    "size": r1["size"],
                    "islands": r1["check"]["total_islands"],
                    "solved": solved,
                    "score": r1["final_score"],
                    "satisfied": f"{r1['check']['satisfied_islands']}/{r1['check']['total_islands']}",
                    "bridges": r1["check"]["bridges_placed"],
                    "connected": r1["check"]["connected"],
                    "moves": len(r1["actions"]),
                    "det_match": verified,
                    "elapsed_ms": round(r1["elapsed_ms"], 3),
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "filename": fname,
                }
            )

    summary = {
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "host": host,
        "generated_at": now_iso,
        "total_runs": len(table_rows),
        "baseline_solved": sum(1 for r in table_rows if r["policy"] == "baseline" and r["solved"]),
        "solver_solved": sum(1 for r in table_rows if r["policy"] == "tas_solver" and r["solved"]),
        "double_run_matches": sum(1 for r in table_rows if r["det_match"]),
        "rows": table_rows,
        "files_written": files_written,
    }
    with open(out_summary, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=f"Run {ADAPTER_ID} benchmark.")
    parser.add_argument(
        "--runs-dir",
        type=Path,
        default=HERE.parents[2] / "submissions" / "runs",
        help="Directory to write replay JSONs.",
    )
    parser.add_argument(
        "--summary",
        type=Path,
        default=HERE / "summary.json",
        help="Path to write summary JSON.",
    )
    args = parser.parse_args()
    summary = run_benchmark(args.runs_dir, args.summary)
    print(
        f"DONE {ADAPTER_ID}: {summary['total_runs']} runs, "
        f"baseline_solved={summary['baseline_solved']}/8, "
        f"solver_solved={summary['solver_solved']}/8, "
        f"double_run_matches={summary['double_run_matches']}/{summary['total_runs']}"
    )


if __name__ == "__main__":
    main()
