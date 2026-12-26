#!/usr/bin/env python3
"""Compile, double-run, independently verify, and emit open-tas-bench replay JSONs
for Geral-Yuan/Rush_Hour (ext_cpp_rush_hour_geral).
"""

import argparse
import hashlib
import json
import os
import re
import subprocess
from datetime import datetime, timezone

GAME_ID = "ext_cpp_rush_hour_geral"
COMMIT_SHA = "4c67cf773840112e1afdeb700f4f259b70d74630"
RNG_SEED = 2026
MODES = ["baseline_bounded_dfs", "tas_upstream_bfs"]


def sha256_prefixed(data: str) -> str:
    return "sha256:" + hashlib.sha256(data.encode("utf-8")).hexdigest()


def render_board(cars):
    grid = [["." for _ in range(6)] for _ in range(6)]
    for car in cars:
        for d in range(car["len"]):
            if car["orient"] == "H":
                r, c = car["line"], car["start"] + d
                grid[r][c] = "R" if r == 2 else "H"
            else:
                r, c = car["start"] + d, car["line"]
                grid[r][c] = "V"
    return "\n".join("".join(row) for row in grid)


def verify_run_independent(run: dict) -> bool:
    cars = [dict(c) for c in run["cars"]]
    pat = re.compile(r"^([HV]):(\d+):(\d+)->(\d+)$")

    def occ_map():
        occ = {}
        for idx, car in enumerate(cars):
            for d in range(car["len"]):
                if car["orient"] == "H":
                    r, c = car["line"], car["start"] + d
                else:
                    r, c = car["start"] + d, car["line"]
                if not (0 <= r < 6 and 0 <= c < 6):
                    raise AssertionError(f"Out of bounds car {idx}: ({r},{c})")
                if (r, c) in occ:
                    raise AssertionError(f"Overlap at ({r},{c})")
                occ[(r, c)] = idx
        return occ

    init_rendered = render_board(cars)
    if init_rendered != run["initial_board_str"]:
        raise AssertionError(f"Initial board mismatch on {run['level_id']}")
    occ_map()

    for act in run["actions"]:
        m = pat.match(act)
        if not m:
            raise AssertionError(f"Malformed action: {act}")
        orient, line_s, s_old_s, s_new_s = m.groups()
        line, s_old, s_new = int(line_s), int(s_old_s), int(s_new_s)
        found = None
        for idx, car in enumerate(cars):
            if car["orient"] == orient and car["line"] == line and car["start"] == s_old:
                found = idx
                break
        if found is None:
            raise AssertionError(f"No car matches action {act} on {run['level_id']} {run['mode']}")
        car = cars[found]
        step = 1 if s_new > s_old else -1
        if s_new == s_old:
            raise AssertionError(f"Zero-length move {act}")
        occ = occ_map()
        cur = s_old
        while cur != s_new:
            nxt = cur + step
            if nxt < 0 or nxt + car["len"] > 6:
                raise AssertionError(f"Move out of bounds: {act}")
            check_pos = nxt + car["len"] - 1 if step > 0 else nxt
            cell = (line, check_pos) if orient == "H" else (check_pos, line)
            if cell in occ and occ[cell] != found:
                raise AssertionError(f"Collision at {cell} during {act}")
            cur = nxt
        car["start"] = s_new

    final_rendered = render_board(cars)
    if final_rendered != run["final_board_str"]:
        raise AssertionError(
            f"Final board mismatch on {run['level_id']} {run['mode']}:\n"
            f"expected:\n{final_rendered}\ngot:\n{run['final_board_str']}"
        )

    red = cars[0]
    expected_solved = (red["orient"] == "H" and red["line"] == 2 and red["start"] + red["len"] - 1 == 5)
    if run["solved"] != expected_solved:
        raise AssertionError(
            f"Solved mismatch on {run['level_id']} {run['mode']}: "
            f"reported={run['solved']} expected={expected_solved}"
        )
    return expected_solved


def run_binary(binary: str, level_id: str, mode: str, max_depth: int, budget: int) -> dict:
    cmd = [
        "nice", "-n", "10", binary,
        "--level", level_id,
        "--mode", mode,
        "--max-depth", str(max_depth),
        "--budget", str(budget),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return json.loads(proc.stdout)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work-dir", required=True)
    ap.add_argument("--upstream-src", required=True)
    ap.add_argument("--out-runs-dir", required=True)
    ap.add_argument("--out-summary", required=True)
    ap.add_argument("--max-depth", type=int, default=8)
    ap.add_argument("--budget", type=int, default=5000)
    args = ap.parse_args()

    work_dir = os.path.abspath(args.work_dir)
    upstream_src = os.path.abspath(args.upstream_src)
    os.makedirs(args.out_runs_dir, exist_ok=True)

    driver_cpp = os.path.join(work_dir, "driver.cpp")
    bitboard_cpp = os.path.join(upstream_src, "BitBoard.cpp")
    solver_cpp = os.path.join(upstream_src, "Solver.cpp")
    binary = os.path.join(work_dir, "rush_hour_driver")

    compile_cmd = [
        "nice", "-n", "10", "g++", "-std=c++17", "-O2", "-Wall", "-Wextra",
        f"-I{upstream_src}", driver_cpp, bitboard_cpp, solver_cpp, "-o", binary,
    ]
    print("Compiling:", " ".join(compile_cmd), flush=True)
    subprocess.run(compile_cmd, check=True)

    list_proc = subprocess.run([binary, "--list"], capture_output=True, text=True, check=True)
    levels = [line.split()[0] for line in list_proc.stdout.strip().splitlines() if line.strip()]
    assert len(levels) == 8, f"Expected 8 levels, got {levels}"

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []

    for lvl in levels:
        for mode in MODES:
            r1 = run_binary(binary, lvl, mode, args.max_depth, args.budget)
            r2 = run_binary(binary, lvl, mode, args.max_depth, args.budget)

            v1 = verify_run_independent(r1)
            v2 = verify_run_independent(r2)

            actions_hash_1 = sha256_prefixed(json.dumps(r1["actions"], separators=(",", ":")))
            actions_hash_2 = sha256_prefixed(json.dumps(r2["actions"], separators=(",", ":")))
            state_hash_1 = sha256_prefixed(r1["final_board_str"])
            state_hash_2 = sha256_prefixed(r2["final_board_str"])

            det_payload_1 = json.dumps(
                {
                    "game_id": GAME_ID,
                    "commit_sha": COMMIT_SHA,
                    "level_id": lvl,
                    "mode": mode,
                    "max_depth": args.max_depth,
                    "budget": args.budget,
                    "solved": r1["solved"],
                    "budget_exceeded": r1["budget_exceeded"],
                    "moves": r1["moves"],
                    "nodes_expanded": r1["nodes_expanded"],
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
                    "max_depth": args.max_depth,
                    "budget": args.budget,
                    "solved": r2["solved"],
                    "budget_exceeded": r2["budget_exceeded"],
                    "moves": r2["moves"],
                    "nodes_expanded": r2["nodes_expanded"],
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

            moves = int(r1["moves"])
            score = round(max(1.0, 100.0 - moves), 2) if r1["solved"] else 0.0
            status = "SOLVED" if r1["solved"] else ("BUDGET_EXCEEDED" if r1["budget_exceeded"] else "UNSOLVED")
            fname = f"{GAME_ID}_{lvl}_{mode}.json"
            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": f"{lvl}__{mode}",
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "final_score": score,
                "frames_or_moves": moves,
                "metric_label": "clear_efficiency_score",
                "higher_is_better": True,
                "solved": bool(r1["solved"]),
                "determinism_hash": det_hash_1,
                "agent_id": mode,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"Geral-Yuan/Rush_Hour {lvl} ({r1['num_cars']} cars, {r1['tier']}). "
                    f"Mode={mode}; status={status}; moves={moves}; "
                    f"nodes_expanded={r1['nodes_expanded']}; "
                    f"max_depth={args.max_depth}; budget={args.budget}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": bool(r1["solved"]),
                    "budget_exceeded": bool(r1["budget_exceeded"]),
                    "verified_solution": bool(v1),
                    "puzzle_id": lvl,
                    "tier": r1["tier"],
                    "description": r1["description"],
                    "num_cars": r1["num_cars"],
                    "solver_mode": mode,
                    "status": status,
                    "max_depth": args.max_depth,
                    "budget": args.budget,
                    "moves": moves,
                    "clear_efficiency_score": score,
                    "nodes_expanded": r1["nodes_expanded"],
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                    "actions_sha256": actions_hash_1,
                    "state_sha256": state_hash_1,
                    "initial_board": r1["initial_board_str"],
                    "final_board": r1["final_board_str"],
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
                "num_cars": r1["num_cars"],
                "mode": mode,
                "status": status,
                "solved": bool(r1["solved"]),
                "budget_exceeded": bool(r1["budget_exceeded"]),
                "moves": moves,
                "score": score,
                "nodes_expanded": r1["nodes_expanded"],
                "elapsed_us_run1": r1["elapsed_us"],
                "elapsed_us_run2": r2["elapsed_us"],
                "determinism_hash": det_hash_1,
                "actions_sha256": actions_hash_1,
                "state_sha256": state_hash_1,
                "double_run_match": True,
            })
            print(
                f"[{status:15s}] {lvl:20s} | {mode:20s} | "
                f"moves={moves:2d} | score={score:6.2f} | "
                f"nodes={r1['nodes_expanded']:6d} | us={r1['elapsed_us']:6d}/{r2['elapsed_us']:6d}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "Geral-Yuan/Rush_Hour",
        "upstream_url": "https://github.com/Geral-Yuan/Rush_Hour",
        "license": "MIT (LICENSE)",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "max_depth": args.max_depth,
        "budget": args.budget,
        "total_runs": len(rows),
        "solved_count": sum(1 for r in rows if r["solved"]),
        "baseline_solved": sum(1 for r in rows if r["mode"] == "baseline_bounded_dfs" and r["solved"]),
        "tas_solved": sum(1 for r in rows if r["mode"] == "tas_upstream_bfs" and r["solved"]),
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
