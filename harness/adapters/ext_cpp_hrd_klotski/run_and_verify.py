#!/usr/bin/env python3
"""Compile, double-run, independently verify, and emit open-tas-bench replay JSONs
for dnomd343/HRD_Database (ext_cpp_hrd_klotski).
"""

import argparse
import hashlib
import json
import os
import re
import subprocess
from collections import deque
from datetime import datetime, timezone

GAME_ID = "ext_cpp_hrd_klotski"
COMMIT_SHA = "82f8389a6deff4540fadffa0c08d6d2987cae517"
RNG_SEED = 2026
MODES = ["baseline_bounded_greedy", "tas_upstream_bfs"]

TYPE_DIMS = {0: (2, 2), 1: (2, 1), 2: (1, 2), 3: (1, 1)}
TYPE_CHAR = {0: "C", 1: "H", 2: "V", 3: "S"}


def sha256_prefixed(data: str) -> str:
    return "sha256:" + hashlib.sha256(data.encode("utf-8")).hexdigest()


def decode_code(hex_str: str):
    code = int(hex_str, 16)
    grid = [[-1] * 5 for _ in range(4)]
    pieces = []

    pos0 = (code >> 32) & 0xF
    x0, y0 = pos0 % 4, pos0 // 4
    if x0 >= 3 or y0 >= 4:
        raise AssertionError(f"Invalid 2x2 pos in {hex_str}")
    pieces.append((0, x0, y0))
    for dx in range(2):
        for dy in range(2):
            grid[x0 + dx][y0 + dy] = 0

    shift = 30
    pid = 1
    for y in range(5):
        for x in range(4):
            if grid[x][y] != -1:
                continue
            if shift < 0:
                raise AssertionError(f"Bit underflow decoding {hex_str}")
            t = (code >> shift) & 0x3
            shift -= 2
            if t == 0:
                grid[x][y] = -2
            elif t == 1:
                if x + 1 >= 4 or grid[x + 1][y] != -1:
                    raise AssertionError(f"Invalid 2x1 in {hex_str}")
                pieces.append((1, x, y))
                grid[x][y] = pid
                grid[x + 1][y] = pid
                pid += 1
            elif t == 2:
                if y + 1 >= 5 or grid[x][y + 1] != -1:
                    raise AssertionError(f"Invalid 1x2 in {hex_str}")
                pieces.append((2, x, y))
                grid[x][y] = pid
                grid[x][y + 1] = pid
                pid += 1
            else:
                pieces.append((3, x, y))
                grid[x][y] = pid
                pid += 1

    for x in range(4):
        for y in range(5):
            if grid[x][y] == -2:
                grid[x][y] = -1
    return grid, pieces


def render_board(hex_str: str) -> str:
    grid, pieces = decode_code(hex_str)
    rows = []
    for y in range(5):
        line = []
        for x in range(4):
            pid = grid[x][y]
            line.append("." if pid == -1 else TYPE_CHAR[pieces[pid][0]])
        rows.append("".join(line))
    return "\n".join(rows)


def is_legal_single_piece_move(c_from: str, c_to: str) -> bool:
    g0, p0 = decode_code(c_from)
    g1, p1 = decode_code(c_to)
    if sorted(t for t, _, _ in p0) != sorted(t for t, _, _ in p1):
        return False

    # Map pieces by type -> set of top-left coords
    def by_type(pieces):
        m = {0: set(), 1: set(), 2: set(), 3: set()}
        for t, x, y in pieces:
            m[t].add((x, y))
        return m

    m0, m1 = by_type(p0), by_type(p1)
    diffs = []
    for t in range(4):
        removed = m0[t] - m1[t]
        added = m1[t] - m0[t]
        if len(removed) != len(added):
            return False
        if removed:
            diffs.append((t, removed, added))

    if len(diffs) != 1:
        return False
    t, removed, added = diffs[0]
    if len(removed) != 1 or len(added) != 1:
        return False

    sx, sy = next(iter(removed))
    tx, ty = next(iter(added))
    w, h = TYPE_DIMS[t]

    # Clear moving piece from g0
    occ = [[g0[x][y] != -1 for y in range(5)] for x in range(4)]
    for ix in range(w):
        for iy in range(h):
            occ[sx + ix][sy + iy] = False

    # BFS for continuous sliding path
    vis = {(sx, sy)}
    q = deque([(sx, sy)])
    while q:
        cx, cy = q.popleft()
        if (cx, cy) == (tx, ty):
            return True
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
            nx, ny = cx + dx, cy + dy
            if nx < 0 or ny < 0 or nx + w > 4 or ny + h > 5:
                continue
            if (nx, ny) in vis:
                continue
            if all(not occ[nx + ix][ny + iy] for ix in range(w) for iy in range(h)):
                vis.add((nx, ny))
                q.append((nx, ny))
    return False


def verify_run_independent(run: dict) -> bool:
    pat = re.compile(r"^([0-9A-F]{9})->([0-9A-F]{9})$")
    cur_code = run["start_code"]
    if render_board(cur_code) != run["initial_board_str"]:
        raise AssertionError(f"Initial board mismatch on {run['level_id']}")

    for act in run["actions"]:
        m = pat.match(act)
        if not m:
            raise AssertionError(f"Malformed action {act}")
        c0, c1 = m.groups()
        if c0 != cur_code:
            raise AssertionError(f"Discontinuous state {cur_code} vs {c0}")
        if not is_legal_single_piece_move(c0, c1):
            raise AssertionError(f"Illegal Klotski move {act} on {run['level_id']} {run['mode']}")
        cur_code = c1

    if cur_code != run["final_code"]:
        raise AssertionError(f"Final code mismatch {cur_code} vs {run['final_code']}")
    if render_board(cur_code) != run["final_board_str"]:
        raise AssertionError(f"Final board mismatch on {run['level_id']} {run['mode']}")

    expected_solved = (cur_code[0] == "D")
    if bool(run["solved"]) != expected_solved:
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
    ap.add_argument("--max-depth", type=int, default=18)
    ap.add_argument("--budget", type=int, default=120)
    args = ap.parse_args()

    work_dir = os.path.abspath(args.work_dir)
    upstream_src = os.path.abspath(args.upstream_src)
    os.makedirs(args.out_runs_dir, exist_ok=True)

    driver_cpp = os.path.join(work_dir, "driver.cpp")
    hrd_cal_cpp = os.path.join(upstream_src, "HRD_cal.cpp")
    binary = os.path.join(work_dir, "hrd_klotski_driver")

    compile_cmd = [
        "nice", "-n", "10", "g++", "-std=c++17", "-O2", "-Wall", "-Wextra",
        f"-I{upstream_src}", driver_cpp, hrd_cal_cpp, "-o", binary,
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
            score = round(max(1.0, 200.0 - moves), 2) if r1["solved"] else 0.0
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
                    f"dnomd343/HRD_Database {lvl} ({r1['start_code']}, {r1['tier']}). "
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
                    "start_code": r1["start_code"],
                    "final_code": r1["final_code"],
                    "tier": r1["tier"],
                    "description": r1["description"],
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
                "start_code": r1["start_code"],
                "tier": r1["tier"],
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
                f"[{status:15s}] {lvl:18s} | {mode:23s} | "
                f"moves={moves:3d} | score={score:6.2f} | "
                f"nodes={r1['nodes_expanded']:4d} | us={r1['elapsed_us']:6d}/{r2['elapsed_us']:6d}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "dnomd343/HRD_Database",
        "upstream_url": "https://github.com/dnomd343/HRD_Database",
        "license": "MIT (LICENSE)",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "max_depth": args.max_depth,
        "budget": args.budget,
        "total_runs": len(rows),
        "solved_count": sum(1 for r in rows if r["solved"]),
        "double_run_matches": sum(1 for r in rows if r["double_run_match"]),
        "runs": rows,
    }
    with open(args.out_summary, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
