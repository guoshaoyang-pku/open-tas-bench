#!/usr/bin/env python3
"""Build and double-run verify ext_cpp_pkprajapati_sudoku (8 puzzles x 2 policies = 16 replays)."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import subprocess
from pathlib import Path

GAME_ID = "ext_cpp_pkprajapati_sudoku"
COMMIT_SHA = "4aae7499ae3010d95198b43159c9111f7b323aa9"
MAX_NODES_BASELINE = 10000

PUZZLES = [
    {
        "id": "01_easy_classic",
        "tier": "easy",
        "notes": "Classic easy 9x9 Sudoku (36 clues)",
        "grid": "530070000600195000098000060800060003400803001700020006060000280000419005000080079",
    },
    {
        "id": "02_medium_balanced",
        "tier": "medium",
        "notes": "Balanced medium 9x9 Sudoku (30 clues)",
        "grid": "000260701680070090190004500820100040004602900050003028009300074040050036703018000",
    },
    {
        "id": "03_medium_30_b",
        "tier": "medium",
        "notes": "Medium 9x9 Sudoku with sparse center (29 clues)",
        "grid": "200080300060070084030500209000105408000000000402706000301007040720040060004010003",
    },
    {
        "id": "04_nytimes_hard_2022_02_19",
        "tier": "hard",
        "notes": "19/02/2022 NYTimes hard Sudoku (24 clues)",
        "grid": "070480130000000000000560080060008070041006000008000010090300208005002000400070500",
    },
    {
        "id": "05_hard_sparse_23",
        "tier": "hard",
        "notes": "Sparse hard 9x9 Sudoku (23 clues)",
        "grid": "005300000800000020070010500400005300010070006003200080060500009004000030000009700",
    },
    {
        "id": "06_hard_26_clues",
        "tier": "hard",
        "notes": "Hard 9x9 Sudoku (26 clues)",
        "grid": "000000907000420180000705026100904000050000040000507009920108000034059000507000000",
    },
    {
        "id": "07_hard_25_clues",
        "tier": "hard",
        "notes": "Hard 9x9 Sudoku (25 clues)",
        "grid": "000600400700003600000091080000000000050180003000306045040200060903000000020000100",
    },
    {
        "id": "08_expert_ai_escargot",
        "tier": "expert",
        "notes": "Arto Inkala's classic AI Escargot (23 clues)",
        "grid": "100007090030020008009600500005300900010080002600004000300000010040000007007000300",
    },
]

POLICIES = [
    {"agent_id": "baseline_naive_backtrack_bounded", "mode": "baseline"},
    {"agent_id": "tas_upstream_exact", "mode": "tas"},
]


def sha256_prefixed(payload: bytes) -> str:
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def canonical_json_bytes(obj: object) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def generate_instrumented_upstream(upstream_cpp: Path, out_cpp: Path) -> None:
    src = upstream_cpp.read_text(encoding="utf-8-sig")

    # 1. Disable upstream main() cleanly so driver.cpp provides main()
    src_new = re.sub(
        r"int\s+main\s*\(\s*\)\s*\{.*?\n\}",
        "// [adapter shim] upstream main() disabled; invoked from driver.cpp",
        src,
        count=1,
        flags=re.DOTALL,
    )
    if src_new == src:
        raise RuntimeError("Failed to strip upstream main() from sudoku-solver.cpp")
    src = src_new

    # 2. Instrument isSafe() with read-only counter
    target_issafe = "bool isSafe(int grid[N][N], int row, int col, int num) {"
    if target_issafe not in src:
        raise RuntimeError("Failed to locate isSafe() in sudoku-solver.cpp")
    src = src.replace(
        target_issafe,
        target_issafe + "\n    ++bench::g_trace.is_safe_calls;",
        1,
    )

    # 3. Instrument solveSudoku() with node counter, optional budget, path capture, and backtrack counter
    target_solve = "bool solveSudoku(int grid[N][N]) {"
    if target_solve not in src:
        raise RuntimeError("Failed to locate solveSudoku() in sudoku-solver.cpp")
    src = src.replace(
        target_solve,
        """bool solveSudoku(int grid[N][N]) {
    ++bench::g_trace.search_nodes;
    bench::record_best(grid);
    if (bench::g_trace.max_nodes > 0 && bench::g_trace.search_nodes >= bench::g_trace.max_nodes) {
        bench::g_trace.budget_hit = true;
        return false;
    }""",
        1,
    )

    target_place = """            grid[row][col] = num;
            // Return true if solving the rest of the grid is successful
            if (solveSudoku(grid)) {
                return true;
            }
            // Failure, unmake and try again
            grid[row][col] = UNASSIGNED;"""
    replacement_place = """            grid[row][col] = num;
            bench::g_trace.cur_path[bench::g_trace.cur_path_len++] = row * 81 + col * 9 + (num - 1);
            // Return true if solving the rest of the grid is successful
            if (solveSudoku(grid)) {
                return true;
            }
            // Failure, unmake and try again
            --bench::g_trace.cur_path_len;
            grid[row][col] = UNASSIGNED;
            ++bench::g_trace.backtracks;
            if (bench::g_trace.budget_hit) {
                return false;
            }"""
    if target_place not in src:
        raise RuntimeError("Failed to locate placement block in sudoku-solver.cpp")
    src = src.replace(target_place, replacement_place, 1)

    out_cpp.write_text(src, encoding="utf-8")


def run_once(binary: Path, mode: str, grid: str, max_nodes: int) -> dict:
    proc = subprocess.run(
        [str(binary), mode, grid, str(max_nodes)],
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    return json.loads(proc.stdout.strip())


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--upstream-dir", required=True)
    ap.add_argument("--work-dir", required=True)
    ap.add_argument("--driver-cpp", required=True)
    ap.add_argument("--out-runs-dir", required=True)
    ap.add_argument("--out-summary", required=True)
    ap.add_argument("--max-nodes-baseline", type=int, default=MAX_NODES_BASELINE)
    args = ap.parse_args()

    upstream_dir = Path(args.upstream_dir).resolve()
    work_dir = Path(args.work_dir).resolve()
    driver_cpp = Path(args.driver_cpp).resolve()
    out_runs_dir = Path(args.out_runs_dir).resolve()
    out_summary = Path(args.out_summary).resolve()

    work_dir.mkdir(parents=True, exist_ok=True)
    out_runs_dir.mkdir(parents=True, exist_ok=True)

    inst_cpp = work_dir / "pk_upstream_inst.cpp"
    generate_instrumented_upstream(upstream_dir / "sudoku-solver.cpp", inst_cpp)

    binary = work_dir / "pk_sudoku_driver"
    compile_cmd = [
        "g++",
        "-std=c++17",
        "-O2",
        f"-I{upstream_dir}",
        f"-I{work_dir}",
        str(driver_cpp),
        "-o",
        str(binary),
    ]
    print("Compiling:", " ".join(compile_cmd), flush=True)
    subprocess.run(compile_cmd, check=True)

    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []
    all_matched = True

    for puz in PUZZLES:
        pid = puz["id"]
        grid = puz["grid"]
        assert len(grid) == 81, f"Puzzle {pid} len={len(grid)}"
        for pol in POLICIES:
            agent_id = pol["agent_id"]
            mode = pol["mode"]

            r1 = run_once(binary, mode, grid, args.max_nodes_baseline)
            r2 = run_once(binary, mode, grid, args.max_nodes_baseline)

            actions_sha1 = sha256_prefixed(canonical_json_bytes(r1["actions"]))
            actions_sha2 = sha256_prefixed(canonical_json_bytes(r2["actions"]))

            state_payload_1 = {
                "final_grid": r1["final_grid"],
                "solved": r1["solved"],
                "solution_count": r1["solution_count"],
                "filled_cells": r1["filled_cells"],
                "search_nodes": r1["search_nodes"],
                "backtracks": r1["backtracks"],
                "is_safe_calls": r1["is_safe_calls"],
                "budget_hit": r1["budget_hit"],
            }
            state_payload_2 = {
                "final_grid": r2["final_grid"],
                "solved": r2["solved"],
                "solution_count": r2["solution_count"],
                "filled_cells": r2["filled_cells"],
                "search_nodes": r2["search_nodes"],
                "backtracks": r2["backtracks"],
                "is_safe_calls": r2["is_safe_calls"],
                "budget_hit": r2["budget_hit"],
            }
            state_sha1 = sha256_prefixed(canonical_json_bytes(state_payload_1))
            state_sha2 = sha256_prefixed(canonical_json_bytes(state_payload_2))

            det_payload_1 = {
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": f"{pid}__{agent_id}",
                "rng_seed": 0,
                "actions_sha256": actions_sha1,
                "state_sha256": state_sha1,
            }
            det_payload_2 = {
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": f"{pid}__{agent_id}",
                "rng_seed": 0,
                "actions_sha256": actions_sha2,
                "state_sha256": state_sha2,
            }
            det_hash1 = sha256_prefixed(canonical_json_bytes(det_payload_1))
            det_hash2 = sha256_prefixed(canonical_json_bytes(det_payload_2))

            double_run_ok = (
                det_hash1 == det_hash2
                and actions_sha1 == actions_sha2
                and state_sha1 == state_sha2
            )
            if not double_run_ok:
                all_matched = False
                raise RuntimeError(f"Double-run mismatch for {pid} / {agent_id}!")

            solved = bool(r1["solved"])
            score = round(float(r1["solved_pct"]), 2)
            filename = f"{GAME_ID}_{pid}_{agent_id}.json"

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": f"{pid}__{agent_id}",
                "rng_seed": 0,
                "tick_rate_hz": 0,
                "final_score": score,
                "frames_or_moves": len(r1["actions"]),
                "metric_label": "cells_solved_pct",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det_hash1,
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"pkprajapati7402/Sudoku-Solver {pid} ({puz['tier']}, {r1['clues_count']} clues). "
                    f"Policy={agent_id}; solved={solved}; {r1['filled_cells']}/81 cells ({score:.2f}%); "
                    f"nodes={r1['search_nodes']}, backtracks={r1['backtracks']}, budget_hit={r1['budget_hit']}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": solved,
                    "valid_solution": bool(r1["valid_solution"]),
                    "budget_hit": bool(r1["budget_hit"]),
                    "puzzle_id": pid,
                    "tier": puz["tier"],
                    "initial_grid": grid,
                    "final_grid": r1["final_grid"],
                    "clues_count": r1["clues_count"],
                    "empty_cells": r1["empty_cells"],
                    "filled_cells": r1["filled_cells"],
                    "solved_pct": score,
                    "solution_count": r1["solution_count"],
                    "search_nodes": r1["search_nodes"],
                    "backtracks": r1["backtracks"],
                    "is_safe_calls": r1["is_safe_calls"],
                    "max_nodes_baseline": args.max_nodes_baseline,
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                    "actions_sha256": actions_sha1,
                    "state_sha256": state_sha1,
                    "double_run_match": True,
                },
            }
            (out_runs_dir / filename).write_text(
                json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
            )
            rows.append({
                "puzzle_id": pid,
                "tier": puz["tier"],
                "clues": r1["clues_count"],
                "agent_id": agent_id,
                "solved": solved,
                "filled_cells": r1["filled_cells"],
                "solved_pct": score,
                "moves": len(r1["actions"]),
                "search_nodes": r1["search_nodes"],
                "backtracks": r1["backtracks"],
                "is_safe_calls": r1["is_safe_calls"],
                "elapsed_us_run1": r1["elapsed_us"],
                "elapsed_us_run2": r2["elapsed_us"],
                "solution_count": r1["solution_count"],
                "budget_hit": bool(r1["budget_hit"]),
                "determinism_hash": det_hash1,
                "actions_sha256": actions_sha1,
                "state_sha256": state_sha1,
                "replay_file": filename,
                "double_run_match": True,
            })
            print(
                f"OK {pid:28s} | {agent_id:32s} | solved={str(solved):5s} | "
                f"{r1['filled_cells']:2d}/81 | nodes={r1['search_nodes']:7d} | "
                f"bt={r1['backtracks']:7d} | us={r1['elapsed_us']:6d}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "https://github.com/pkprajapati7402/Sudoku-Solver",
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "compile_flags": "-std=c++17 -O2",
        "max_nodes_baseline": args.max_nodes_baseline,
        "total_runs": len(rows),
        "all_double_run_match": all_matched,
        "verified_at": verified_at,
        "rows": rows,
    }
    out_summary.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nWrote {len(rows)} replays and summary to {out_summary}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
