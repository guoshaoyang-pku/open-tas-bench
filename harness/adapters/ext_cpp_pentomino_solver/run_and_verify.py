#!/usr/bin/env python3
"""Compile, double-run, independently verify, and emit open-tas-bench replay JSONs
for mlepage/pentomino-solver (ext_cpp_pentomino_solver).
"""

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone

GAME_ID = "ext_cpp_pentomino_solver"
COMMIT_SHA = "9780fa05c56514080c6ac45c53e941d2d72494bb"
RNG_SEED = 1729
MODES = ["baseline_naive_backtrack", "tas_exact_cover_dlx"]


def sha256_prefixed(data: str) -> str:
    return "sha256:" + hashlib.sha256(data.encode("utf-8")).hexdigest()


def parse_upstream_pieces(header_path: str):
    """Independently parse piece[][5][5], pieceMax, pieceIdx, orientMax from upstream_pieces.h."""
    raw = open(header_path, "r", encoding="utf-8").read()
    text = "\n".join(line.split("//")[0] for line in raw.splitlines())
    body = text.split("const int piece[][5][5] =")[1].split("const int pieceMin")[0]
    arr_nums = [int(x) for x in re.findall(r"-?\d+", body)]
    # Each piece orientation is 5x5 = 25 ints
    assert len(arr_nums) % 25 == 0, f"Unexpected piece int count: {len(arr_nums)}"
    pieces = []
    for i in range(0, len(arr_nums), 25):
        block = arr_nums[i : i + 25]
        grid = [block[r * 5 : (r + 1) * 5] for r in range(5)]
        pieces.append(grid)

    def get_vec(name: str):
        m = re.search(rf"const int {name}\[13\]\s*=\s*\{{([^}}]+)\}};", text)
        assert m, f"Missing {name}"
        return [int(x.strip()) for x in m.group(1).split(",")]

    return {
        "pieces": pieces,
        "pieceMax": get_vec("pieceMax"),
        "pieceIdx": get_vec("pieceIdx"),
        "orientMax": get_vec("orientMax"),
    }


def verify_run_independent(run: dict, tables: dict) -> bool:
    H = run["height"]
    W = run["width"]
    hole_mask = int(run["hole_mask"])
    seen_pieces = set()
    occ = hole_mask
    pat = re.compile(r"^P(\d+):o(\d+)@\((\d+),(\d+)\)$")
    for act in run["actions"]:
        m = pat.match(act)
        if not m:
            raise AssertionError(f"Malformed action string: {act}")
        pid, orient, row, col = map(int, m.groups())
        if pid < 1 or pid > 12:
            raise AssertionError(f"Invalid piece_id: {pid}")
        if pid in seen_pieces:
            raise AssertionError(f"Duplicate piece_id: {pid}")
        seen_pieces.add(pid)
        if orient < 0 or orient >= tables["orientMax"][pid]:
            raise AssertionError(f"Invalid orient {orient} for piece {pid}")
        idx = tables["pieceIdx"][pid] + orient
        pmax = tables["pieceMax"][pid]
        grid = tables["pieces"][idx]
        cells = 0
        for r in range(pmax):
            for c in range(pmax):
                if grid[r][c] != -1:
                    br, bc = row + r, col + c
                    if br < 0 or br >= H or bc < 0 or bc >= W:
                        raise AssertionError(f"Out of bounds for {act}: ({br},{bc})")
                    bit = 1 << (br * W + bc)
                    if occ & bit:
                        raise AssertionError(f"Overlap/hole collision for {act}: ({br},{bc})")
                    occ |= bit
                    cells += 1
        if cells != 5:
            raise AssertionError(f"Piece {pid} placed {cells} cells != 5")

    full_mask = (1 << (H * W)) - 1
    expected_solved = (len(seen_pieces) == 12) and (occ == full_mask)
    if run["solved"] != expected_solved:
        raise AssertionError(
            f"Solved flag mismatch for {run['level_id']} {run['mode']}: "
            f"reported={run['solved']} verified={expected_solved}"
        )
    if run["pieces_placed"] != len(seen_pieces):
        raise AssertionError("pieces_placed mismatch")
    return expected_solved


def run_binary(binary: str, level_id: str, mode: str, budget: int) -> dict:
    cmd = ["nice", "-n", "10", binary, "--level", level_id, "--mode", mode, "--budget", str(budget)]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(proc.stdout)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work-dir", required=True)
    ap.add_argument("--out-runs-dir", required=True)
    ap.add_argument("--out-summary", required=True)
    ap.add_argument("--budget", type=int, default=200000)
    args = ap.parse_args()

    work_dir = os.path.abspath(args.work_dir)
    os.makedirs(args.out_runs_dir, exist_ok=True)
    driver_cpp = os.path.join(work_dir, "driver.cpp")
    header_h = os.path.join(work_dir, "upstream_pieces.h")
    binary = os.path.join(work_dir, "pentomino_driver")

    compile_cmd = [
        "nice", "-n", "10", "g++", "-std=c++11", "-O2", "-Wall", "-Wextra",
        driver_cpp, "-o", binary,
    ]
    print("Compiling:", " ".join(compile_cmd), flush=True)
    subprocess.run(compile_cmd, check=True)

    tables = parse_upstream_pieces(header_h)
    list_proc = subprocess.run([binary, "--list"], capture_output=True, text=True, check=True)
    levels = [line.split()[0] for line in list_proc.stdout.strip().splitlines() if line.strip()]
    assert len(levels) == 8, f"Expected 8 levels, got {levels}"

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []

    for lvl in levels:
        for mode in MODES:
            r1 = run_binary(binary, lvl, mode, args.budget)
            r2 = run_binary(binary, lvl, mode, args.budget)

            v1 = verify_run_independent(r1, tables)
            v2 = verify_run_independent(r2, tables)

            actions_hash_1 = sha256_prefixed(json.dumps(r1["actions"], separators=(",", ":")))
            actions_hash_2 = sha256_prefixed(json.dumps(r2["actions"], separators=(",", ":")))
            state_hash_1 = sha256_prefixed(r1["board_str"])
            state_hash_2 = sha256_prefixed(r2["board_str"])

            det_payload_1 = json.dumps(
                {
                    "game_id": GAME_ID,
                    "commit_sha": COMMIT_SHA,
                    "level_id": lvl,
                    "mode": mode,
                    "budget": args.budget,
                    "solved": r1["solved"],
                    "budget_exceeded": r1["budget_exceeded"],
                    "nodes_expanded": r1["nodes_expanded"],
                    "pieces_placed": r1["pieces_placed"],
                    "actions_sha256": actions_hash_1,
                    "state_sha256": state_hash_1,
                },
                sort_keys=True,
                separators=(",", ":"),
            )
            det_payload_2 = json.dumps(
                {
                    "game_id": GAME_ID,
                    "commit_sha": COMMIT_SHA,
                    "level_id": lvl,
                    "mode": mode,
                    "budget": args.budget,
                    "solved": r2["solved"],
                    "budget_exceeded": r2["budget_exceeded"],
                    "nodes_expanded": r2["nodes_expanded"],
                    "pieces_placed": r2["pieces_placed"],
                    "actions_sha256": actions_hash_2,
                    "state_sha256": state_hash_2,
                },
                sort_keys=True,
                separators=(",", ":"),
            )
            det_hash_1 = sha256_prefixed(det_payload_1)
            det_hash_2 = sha256_prefixed(det_payload_2)

            if not (actions_hash_1 == actions_hash_2 and state_hash_1 == state_hash_2 and det_hash_1 == det_hash_2):
                raise AssertionError(f"Determinism mismatch on {lvl} / {mode}")
            if v1 != v2:
                raise AssertionError(f"Verification mismatch on {lvl} / {mode}")

            pct = round(float(r1["cells_placed_pct"]), 2)
            status = "SOLVED" if r1["solved"] else ("BUDGET_EXCEEDED" if r1["budget_exceeded"] else "UNSOLVED")
            fname = f"{GAME_ID}_{lvl}_{mode}.json"
            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": f"{lvl}__{mode}",
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "final_score": pct,
                "frames_or_moves": int(r1["nodes_expanded"]),
                "metric_label": "cells_placed_pct",
                "higher_is_better": True,
                "solved": bool(r1["solved"]),
                "determinism_hash": det_hash_1,
                "agent_id": mode,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"mlepage/pentomino-solver {lvl} ({r1['height']}x{r1['width']}, {r1['tier']}). "
                    f"Mode={mode}; status={status}; {r1['pieces_placed']}/12 pieces "
                    f"({r1['cells_placed']}/60 cells, {pct:.2f}%); "
                    f"nodes_expanded={r1['nodes_expanded']}, pruned_mod5={r1['pruned_mod5']}, "
                    f"backtracks={r1['backtracks']}, budget={args.budget}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": bool(r1["solved"]),
                    "budget_exceeded": bool(r1["budget_exceeded"]),
                    "verified_solution": bool(v1),
                    "puzzle_id": lvl,
                    "tier": r1["tier"],
                    "description": r1["description"],
                    "height": r1["height"],
                    "width": r1["width"],
                    "hole_mask": r1["hole_mask"],
                    "solver_mode": mode,
                    "status": status,
                    "budget": args.budget,
                    "pieces_placed": r1["pieces_placed"],
                    "cells_placed": r1["cells_placed"],
                    "cells_placed_pct": pct,
                    "nodes_expanded": r1["nodes_expanded"],
                    "pruned_mod5": r1["pruned_mod5"],
                    "backtracks": r1["backtracks"],
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                    "actions_sha256": actions_hash_1,
                    "state_sha256": state_hash_1,
                    "final_board": r1["board_str"],
                },
            }
            out_path = os.path.join(args.out_runs_dir, fname)
            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(record, f, indent=2)
                f.write("\n")

            rows.append({
                "file": fname,
                "level_id": lvl,
                "tier": r1["tier"],
                "dims": f"{r1['height']}x{r1['width']}",
                "mode": mode,
                "status": status,
                "solved": bool(r1["solved"]),
                "budget_exceeded": bool(r1["budget_exceeded"]),
                "pieces_placed": r1["pieces_placed"],
                "cells_placed_pct": pct,
                "nodes_expanded": r1["nodes_expanded"],
                "pruned_mod5": r1["pruned_mod5"],
                "backtracks": r1["backtracks"],
                "elapsed_us_run1": r1["elapsed_us"],
                "elapsed_us_run2": r2["elapsed_us"],
                "determinism_hash": det_hash_1,
                "actions_sha256": actions_hash_1,
                "state_sha256": state_hash_1,
                "double_run_match": True,
            })
            print(
                f"[{status:15s}] {lvl:22s} | {mode:24s} | "
                f"{r1['pieces_placed']:2d}/12 ({pct:6.2f}%) | "
                f"nodes={r1['nodes_expanded']:6d} | mod5={r1['pruned_mod5']:5d} | "
                f"us={r1['elapsed_us']:7d}/{r2['elapsed_us']:7d}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "mlepage/pentomino-solver",
        "upstream_url": "https://github.com/mlepage/pentomino-solver",
        "license": "MIT (COPYRIGHT)",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "budget": args.budget,
        "total_runs": len(rows),
        "solved_count": sum(1 for r in rows if r["solved"]),
        "baseline_solved": sum(1 for r in rows if r["mode"] == "baseline_naive_backtrack" and r["solved"]),
        "tas_solved": sum(1 for r in rows if r["mode"] == "tas_exact_cover_dlx" and r["solved"]),
        "all_double_run_match": all(r["double_run_match"] for r in rows),
        "runs": rows,
    }
    with open(args.out_summary, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")
    print(f"\nDONE: {summary['solved_count']}/{summary['total_runs']} solved "
          f"(baseline={summary['baseline_solved']}/8, tas={summary['tas_solved']}/8), "
          f"all_double_run_match={summary['all_double_run_match']}")


if __name__ == "__main__":
    main()
