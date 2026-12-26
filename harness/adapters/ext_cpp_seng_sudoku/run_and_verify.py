#!/usr/bin/env python3
"""Build and double-run verify ext_cpp_seng_sudoku (8 puzzles x 2 agents = 16 replays)."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import shutil
import subprocess
from pathlib import Path

GAME_ID = "ext_cpp_seng_sudoku"
COMMIT_SHA = "cf896c8ac09e9ab831fcf06b478afca78999b2ee"
UPSTREAM_REPO = "https://github.com/Seng3694/SudokuSolver"
MAX_NODES_NAIVE = 50000

PUZZLES = [
    {
        "id": "01_easy_upstream",
        "tier": "easy",
        "source": "content/sudokus/easy.txt",
        "grid": None,
    },
    {
        "id": "02_medium_balanced",
        "tier": "medium",
        "source": "benchmark_fixture",
        "grid": "000260701680070090190004500820100040004602900050003028009300074040050036703018000",
    },
    {
        "id": "03_hard_upstream",
        "tier": "hard",
        "source": "content/sudokus/hard.txt",
        "grid": None,
    },
    {
        "id": "04_world_hardest_upstream",
        "tier": "expert",
        "source": "content/sudokus/world_hardest.txt",
        "grid": None,
    },
    {
        "id": "05_anti_backtracking_upstream",
        "tier": "anti_backtrack",
        "source": "content/sudokus/anti_backtracking.txt",
        "grid": None,
    },
    {
        "id": "06_nytimes_hard_2022_02_19",
        "tier": "hard",
        "source": "benchmark_fixture",
        "grid": "070480130000000000000560080060008070041006000008000010090300208005002000400070500",
    },
    {
        "id": "07_expert_ai_escargot",
        "tier": "expert",
        "source": "benchmark_fixture",
        "grid": "100007090030020008009600500005300900010080002600004000300000010040000007007000300",
    },
    {
        "id": "08_hard_sparse_23",
        "tier": "hard",
        "source": "benchmark_fixture",
        "grid": "005300000800000020070010500400005300010070006003200080060500009004000030000009700",
    },
]

POLICIES = [
    {"agent_id": "baseline", "mode": "naive"},
    {"agent_id": "tas_solver", "mode": "upstream"},
]


def sha256_prefixed(payload: bytes) -> str:
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def canonical_json_bytes(obj: object) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def prepare_instrumented_engine(upstream_dir: Path, work_dir: Path) -> Path:
    eng_dst = work_dir / "engine"
    if eng_dst.exists():
        shutil.rmtree(eng_dst)
    shutil.copytree(upstream_dir / "engine", eng_dst)

    board_h = eng_dst / "include" / "Board.h"
    src = board_h.read_text(encoding="utf-8")
    anchor = "void print() const;"
    getter = "void print() const;\n\tint getTileValueAt(const unsigned int &index) const { return static_cast<int>(_tiles[index].value); }"
    if anchor not in src:
        raise RuntimeError("Failed to locate Board::print() anchor in Board.h")
    board_h.write_text(src.replace(anchor, getter, 1), encoding="utf-8")
    return eng_dst


def run_once(binary: Path, mode: str, puzzle_file: Path, max_nodes: int) -> dict:
    proc = subprocess.run(
        [str(binary), mode, str(puzzle_file), str(max_nodes)],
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
    ap.add_argument("--max-nodes-naive", type=int, default=MAX_NODES_NAIVE)
    args = ap.parse_args()

    upstream_dir = Path(args.upstream_dir).resolve()
    work_dir = Path(args.work_dir).resolve()
    driver_cpp = Path(args.driver_cpp).resolve()
    out_runs_dir = Path(args.out_runs_dir).resolve()
    out_summary = Path(args.out_summary).resolve()

    work_dir.mkdir(parents=True, exist_ok=True)
    out_runs_dir.mkdir(parents=True, exist_ok=True)
    puz_dir = work_dir / "puzzles"
    puz_dir.mkdir(parents=True, exist_ok=True)

    eng_dst = prepare_instrumented_engine(upstream_dir, work_dir)
    binary = work_dir / "seng_sudoku_driver"
    compile_cmd = [
        "nice",
        "-n",
        "10",
        "g++",
        "-std=c++14",
        "-O2",
        f"-I{eng_dst / 'include'}",
        str(eng_dst / "src" / "Board.cpp"),
        str(eng_dst / "src" / "SolveResult.cpp"),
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
        if puz["grid"] is None:
            puz_file = upstream_dir / puz["source"]
        else:
            puz_file = puz_dir / f"{pid}.txt"
            lines = [puz["grid"][i : i + 9] for i in range(0, 81, 9)]
            puz_file.write_text("\n".join(lines) + "\n", encoding="utf-8")

        for pol in POLICIES:
            agent_id = pol["agent_id"]
            mode = pol["mode"]

            r1 = run_once(binary, mode, puz_file, args.max_nodes_naive)
            r2 = run_once(binary, mode, puz_file, args.max_nodes_naive)

            actions_sha1 = sha256_prefixed(canonical_json_bytes(r1["actions"]))
            actions_sha2 = sha256_prefixed(canonical_json_bytes(r2["actions"]))

            state_payload_1 = {
                "final_grid": r1["final_grid"],
                "solved": r1["solved"],
                "filled_cells": r1["filled_cells"],
                "search_nodes": r1["search_nodes"],
                "backtracks": r1["backtracks"],
                "budget_hit": r1["budget_hit"],
            }
            state_payload_2 = {
                "final_grid": r2["final_grid"],
                "solved": r2["solved"],
                "filled_cells": r2["filled_cells"],
                "search_nodes": r2["search_nodes"],
                "backtracks": r2["backtracks"],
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
                    f"Seng3694/SudokuSolver {pid} ({puz['tier']}, {r1['clues_count']} clues, "
                    f"src={puz['source']}). Policy={agent_id}; solved={solved}; "
                    f"{r1['filled_cells']}/81 cells ({score:.2f}%); "
                    f"nodes={r1['search_nodes']}, backtracks={r1['backtracks']}, budget_hit={r1['budget_hit']}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": solved,
                    "valid_solution": bool(r1["valid_solution"]),
                    "budget_hit": bool(r1["budget_hit"]),
                    "puzzle_id": pid,
                    "tier": puz["tier"],
                    "source": puz["source"],
                    "initial_grid": r1["initial_grid"],
                    "final_grid": r1["final_grid"],
                    "clues_count": r1["clues_count"],
                    "empty_cells": r1["empty_cells"],
                    "filled_cells": r1["filled_cells"],
                    "solved_pct": score,
                    "search_nodes": r1["search_nodes"],
                    "backtracks": r1["backtracks"],
                    "max_nodes_naive": args.max_nodes_naive,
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
            rows.append(
                {
                    "puzzle_id": pid,
                    "tier": puz["tier"],
                    "source": puz["source"],
                    "clues": r1["clues_count"],
                    "agent_id": agent_id,
                    "solved": solved,
                    "filled_cells": r1["filled_cells"],
                    "solved_pct": score,
                    "moves": len(r1["actions"]),
                    "search_nodes": r1["search_nodes"],
                    "backtracks": r1["backtracks"],
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                    "budget_hit": bool(r1["budget_hit"]),
                    "determinism_hash": det_hash1,
                    "actions_sha256": actions_sha1,
                    "state_sha256": state_sha2,
                    "replay_file": filename,
                    "double_run_match": True,
                }
            )
            print(
                f"OK {pid:30s} | {agent_id:10s} | solved={str(solved):5s} | "
                f"{r1['filled_cells']:2d}/81 | nodes={r1['search_nodes']:9d} | "
                f"bt={r1['backtracks']:9d} | us={r1['elapsed_us']:7d}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": "MIT",
        "compile_flags": "-std=c++14 -O2",
        "max_nodes_naive": args.max_nodes_naive,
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
