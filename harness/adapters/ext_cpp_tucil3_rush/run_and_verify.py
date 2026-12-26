#!/usr/bin/env python3
"""Compile, double-run, independently verify, and emit open-tas-bench replay JSONs
for fathurwithyou/Tucil3_13523105 (ext_cpp_tucil3_rush).
"""

import argparse
import hashlib
import json
import os
import re
import subprocess
from datetime import datetime, timezone

GAME_ID = "ext_cpp_tucil3_rush"
COMMIT_SHA = "90afb1731177b5174379bec48cd4ac72399b33d1"
RNG_SEED = 2026
MODES = ["baseline_beam_w2", "tas_upstream_astar"]


def sha256_prefixed(data: str) -> str:
    return "sha256:" + hashlib.sha256(data.encode("utf-8")).hexdigest()


def make_grid(width: int, height: int, exit_x: int, exit_y: int, pieces: list) -> str:
    w, h = width + 2, height + 2
    grid = [["#" for _ in range(w)] for _ in range(h)]
    for y in range(1, height + 1):
        for x in range(1, width + 1):
            grid[y][x] = "."
    grid[exit_y][exit_x] = "K"
    for pc in pieces:
        for d in range(pc["len"]):
            x = pc["x"] + (d if pc["orient"] == "H" else 0)
            y = pc["y"] + (d if pc["orient"] == "V" else 0)
            if grid[y][x] not in (".", "K"):
                raise AssertionError(f"Overlap at ({x},{y}) for {pc['symbol']}")
            grid[y][x] = pc["symbol"]
    return "\n".join("".join(row) for row in grid)


def verify_run_independent(run: dict) -> bool:
    width = run["width"]
    height = run["height"]
    ex = run["exit_x"]
    ey = run["exit_y"]
    pieces = {p["symbol"]: dict(p) for p in run["pieces"]}
    pat = re.compile(r"^([A-Za-z0-9])-(kiri|kanan|atas|bawah)(\d+)$")

    init_rendered = make_grid(width, height, ex, ey, list(pieces.values()))
    if init_rendered != run["initial_board_str"]:
        raise AssertionError(
            f"Initial board mismatch on {run['level_id']} {run['mode']}:\n"
            f"expected:\n{init_rendered}\ngot:\n{run['initial_board_str']}"
        )

    def build_board():
        w, h = width + 2, height + 2
        g = [["#" for _ in range(w)] for _ in range(h)]
        for y in range(1, height + 1):
            for x in range(1, width + 1):
                g[y][x] = "."
        g[ey][ex] = "K"
        for pc in pieces.values():
            for d in range(pc["len"]):
                x = pc["x"] + (d if pc["orient"] == "H" else 0)
                y = pc["y"] + (d if pc["orient"] == "V" else 0)
                if not (0 <= x < w and 0 <= y < h):
                    raise AssertionError(f"Out of bounds {pc['symbol']} ({x},{y})")
                if g[y][x] not in (".", "K"):
                    raise AssertionError(f"Collision at ({x},{y}) with {g[y][x]}")
                g[y][x] = pc["symbol"]
        return g

    for act in run["actions"]:
        m = pat.match(act)
        if not m:
            raise AssertionError(f"Malformed action: {act}")
        sym, dname, steps_s = m.groups()
        steps = int(steps_s)
        if sym not in pieces or steps <= 0:
            raise AssertionError(f"Invalid action {act}")
        pc = pieces[sym]
        dx = -1 if dname == "kiri" else (1 if dname == "kanan" else 0)
        dy = -1 if dname == "atas" else (1 if dname == "bawah" else 0)
        if (pc["orient"] == "H" and dy != 0) or (pc["orient"] == "V" and dx != 0):
            raise AssertionError(f"Wrong orientation move {act} for {sym}")

        board = build_board()
        for d in range(pc["len"]):
            cx = pc["x"] + (d if pc["orient"] == "H" else 0)
            cy = pc["y"] + (d if pc["orient"] == "V" else 0)
            board[cy][cx] = "."
        for s in range(1, steps + 1):
            nx = pc["x"] + dx * s
            ny = pc["y"] + dy * s
            for d in range(pc["len"]):
                cx = nx + (d if pc["orient"] == "H" else 0)
                cy = ny + (d if pc["orient"] == "V" else 0)
                if not (0 <= cx < width + 2 and 0 <= cy < height + 2):
                    raise AssertionError(f"Move out of bounds: {act}")
                if board[cy][cx] not in (".", "K"):
                    raise AssertionError(f"Collision during {act} at ({cx},{cy}): {board[cy][cx]}")
        pc["x"] += dx * steps
        pc["y"] += dy * steps

    final_rendered = make_grid(width, height, ex, ey, list(pieces.values()))
    if final_rendered != run["final_board_str"]:
        raise AssertionError(
            f"Final board mismatch on {run['level_id']} {run['mode']}:\n"
            f"expected:\n{final_rendered}\ngot:\n{run['final_board_str']}"
        )

    p = pieces["P"]
    expected_solved = False
    for d in range(p["len"]):
        cx = p["x"] + (d if p["orient"] == "H" else 0)
        cy = p["y"] + (d if p["orient"] == "V" else 0)
        if cx == ex and cy == ey:
            expected_solved = True
    if run["solved"] != expected_solved:
        raise AssertionError(
            f"Solved mismatch on {run['level_id']} {run['mode']}: "
            f"reported={run['solved']} expected={expected_solved}"
        )
    return expected_solved


def run_binary(binary: str, level_id: str, mode: str, timeout_s: int) -> dict:
    cmd = ["nice", "-n", "10", binary, "--level", level_id, "--mode", mode]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=timeout_s)
    return json.loads(proc.stdout)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work-dir", required=True)
    ap.add_argument("--upstream-src", required=True)
    ap.add_argument("--out-runs-dir", required=True)
    ap.add_argument("--out-summary", required=True)
    ap.add_argument("--timeout", type=int, default=30)
    args = ap.parse_args()

    work_dir = os.path.abspath(args.work_dir)
    upstream_src = os.path.abspath(args.upstream_src)
    os.makedirs(args.out_runs_dir, exist_ok=True)

    inc_dir = os.path.join(upstream_src, "include")
    srcs = [
        os.path.join(work_dir, "driver.cpp"),
        os.path.join(upstream_src, "src/Algorithm/Algorithm.cpp"),
        os.path.join(upstream_src, "src/Algorithm/AStar.cpp"),
        os.path.join(upstream_src, "src/Algorithm/BeamSearch.cpp"),
        os.path.join(upstream_src, "src/Metric/BlockingHeuristic.cpp"),
        os.path.join(upstream_src, "src/Metric/ManhattanHeuristic.cpp"),
        os.path.join(upstream_src, "src/Model/Board.cpp"),
        os.path.join(upstream_src, "src/Model/Piece.cpp"),
        os.path.join(upstream_src, "src/Model/State.cpp"),
    ]
    binary = os.path.join(work_dir, "tucil3_rush_driver")
    compile_cmd = [
        "nice", "-n", "10", "g++", "-std=c++17", "-O2", "-Wall", "-Wextra",
        f"-I{inc_dir}", *srcs, "-o", binary,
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
            r1 = run_binary(binary, lvl, mode, args.timeout)
            r2 = run_binary(binary, lvl, mode, args.timeout)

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
                    "solved": r1["solved"],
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
                    "solved": r2["solved"],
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
            status = "SOLVED" if r1["solved"] else "UNSOLVED"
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
                    f"fathurwithyou/Tucil3_13523105 {lvl} ({r1['num_cars']} cars, {r1['tier']}). "
                    f"Mode={mode}; status={status}; moves={moves}; "
                    f"nodes_expanded={r1['nodes_expanded']}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": bool(r1["solved"]),
                    "verified_solution": bool(v1),
                    "puzzle_id": lvl,
                    "tier": r1["tier"],
                    "description": r1["description"],
                    "num_cars": r1["num_cars"],
                    "solver_mode": mode,
                    "status": status,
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
                "moves": moves,
                "score": score,
                "nodes_expanded": r1["nodes_expanded"],
                "elapsed_us_run1": r1["elapsed_us"],
                "elapsed_us_run2": r2["elapsed_us"],
                "determinism_hash": det_hash_1,
                "actions_sha256": actions_hash_1,
                "state_sha256": state_hash_2,
                "double_run_match": True,
            })
            print(
                f"[{status:8s}] {lvl:20s} | {mode:20s} | "
                f"moves={moves:2d} | score={score:6.2f} | "
                f"nodes={r1['nodes_expanded']:6d} | us={r1['elapsed_us']:6d}/{r2['elapsed_us']:6d}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "fathurwithyou/Tucil3_13523105",
        "upstream_url": "https://github.com/fathurwithyou/Tucil3_13523105",
        "license": "MIT (LICENSE)",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "total_runs": len(rows),
        "solved_count": sum(1 for r in rows if r["solved"]),
        "baseline_solved": sum(1 for r in rows if r["mode"] == "baseline_beam_w2" and r["solved"]),
        "tas_solved": sum(1 for r in rows if r["mode"] == "tas_upstream_astar" and r["solved"]),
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
