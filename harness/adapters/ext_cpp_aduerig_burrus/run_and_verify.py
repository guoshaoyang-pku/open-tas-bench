#!/usr/bin/env python3
"""Compile, double-run, independently verify, and emit open-tas-bench replay JSONs
for aduerig/burrus (ext_cpp_aduerig_burrus).
"""

import argparse
import hashlib
import json
import os
import subprocess
from datetime import datetime, timezone

GAME_ID = "ext_cpp_aduerig_burrus"
COMMIT_SHA = "a8d6f84b6aaf882c34fe5bc62f26e7ee30d2915f"
RNG_SEED = 2026
AGENTS = ["baseline", "tas_solver"]
DIRS_8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def sha256_prefixed(data: str) -> str:
    return "sha256:" + hashlib.sha256(data.encode("utf-8")).hexdigest()


def parse_board(board_str: str) -> list:
    rows = board_str.splitlines()
    assert len(rows) == 8 and all(len(r) == 8 for r in rows), "Board must be 8x8"
    return [list(r) for r in rows]


def render_board(board: list) -> str:
    return "\n".join("".join(row) for row in board)


def flips_for_move(board: list, r: int, c: int, color: str) -> list:
    if board[r][c] != ".":
        return []
    opp = "W" if color == "B" else "B"
    flipped = []
    for dr, dc in DIRS_8:
        nr, nc = r + dr, c + dc
        line = []
        while 0 <= nr < 8 and 0 <= nc < 8 and board[nr][nc] == opp:
            line.append((nr, nc))
            nr += dr
            nc += dc
        if line and 0 <= nr < 8 and 0 <= nc < 8 and board[nr][nc] == color:
            flipped.extend(line)
    return flipped


def has_any_legal_move(board: list, color: str) -> bool:
    for r in range(8):
        for c in range(8):
            if flips_for_move(board, r, c, color):
                return True
    return False


def verify_run_independent(run: dict) -> bool:
    board = parse_board(run["initial_board_str"])
    expected_turn = "B"
    for idx, act in enumerate(run["actions"]):
        if ":" not in act:
            raise AssertionError(f"Malformed action at {idx}: {act}")
        side, coord = act.split(":", 1)
        if side != expected_turn:
            raise AssertionError(f"Turn mismatch at {idx}: got {side}, expected {expected_turn}")
        if coord == "PASS":
            if has_any_legal_move(board, side):
                raise AssertionError(f"Illegal PASS by {side} at ply {idx}")
        else:
            if len(coord) != 2 or not ("A" <= coord[0] <= "H") or not ("1" <= coord[1] <= "8"):
                raise AssertionError(f"Invalid coordinate at {idx}: {coord}")
            c = ord(coord[0]) - ord("A")
            r = int(coord[1]) - 1
            flips = flips_for_move(board, r, c, side)
            if not flips:
                raise AssertionError(f"Illegal move {act} at ply {idx}")
            board[r][c] = side
            for fr, fc in flips:
                board[fr][fc] = side
        expected_turn = "W" if expected_turn == "B" else "B"

    final_rendered = render_board(board)
    if final_rendered != run["final_board_str"]:
        raise AssertionError(
            f"Final board mismatch on {run['opening_id']} {run['agent_id']}:\n"
            f"expected:\n{final_rendered}\ngot:\n{run['final_board_str']}"
        )

    b_cnt = sum(cell == "B" for row in board for cell in row)
    w_cnt = sum(cell == "W" for row in board for cell in row)
    if b_cnt != run["black_discs"] or w_cnt != run["white_discs"]:
        raise AssertionError(
            f"Disc count mismatch: expected B={b_cnt}/W={w_cnt}, "
            f"got B={run['black_discs']}/W={run['white_discs']}"
        )
    if (b_cnt - w_cnt) != run["disc_margin"]:
        raise AssertionError("Disc margin mismatch")
    if (w_cnt - b_cnt) != run["engine_score_white_minus_black"]:
        raise AssertionError("Engine score mismatch")
    expected_solved = b_cnt > w_cnt
    if bool(run["solved"]) != expected_solved:
        raise AssertionError(
            f"Solved mismatch: reported={run['solved']} expected={expected_solved}"
        )
    return expected_solved


def run_binary(binary: str, opening_id: str, agent_id: str, timeout_s: int) -> dict:
    cmd = ["nice", "-n", "10", binary, "--opening", opening_id, "--agent", agent_id]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=timeout_s)
    return json.loads(proc.stdout)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work-dir", required=True)
    ap.add_argument("--upstream-src", required=True)
    ap.add_argument("--out-runs-dir", required=True)
    ap.add_argument("--out-summary", required=True)
    ap.add_argument("--timeout", type=int, default=120)
    args = ap.parse_args()

    work_dir = os.path.abspath(args.work_dir)
    upstream_src = os.path.abspath(args.upstream_src)
    os.makedirs(args.out_runs_dir, exist_ok=True)

    binary = os.path.join(work_dir, "burrus_driver")
    compile_cmd = [
        "nice", "-n", "10", "g++", "-std=c++14", "-O2",
        "-Wno-unused-variable", "-Wno-unused-value", "-Wno-comment",
        "-Wno-unused-but-set-variable", "-Wno-maybe-uninitialized",
        "-Wno-delete-non-virtual-dtor",
        f"-I{upstream_src}",
        os.path.join(work_dir, "driver.cpp"),
        os.path.join(upstream_src, "engine.cpp"),
        os.path.join(upstream_src, "player.cpp"),
        "-lrt", "-lpthread",
        "-o", binary,
    ]
    print("Compiling:", " ".join(compile_cmd), flush=True)
    subprocess.run(compile_cmd, check=True)

    list_proc = subprocess.run([binary, "--list"], capture_output=True, text=True, check=True)
    openings = [line.split()[0] for line in list_proc.stdout.strip().splitlines() if line.strip()]
    assert len(openings) == 8, f"Expected 8 openings, got {openings}"

    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []

    for opening in openings:
        for agent in AGENTS:
            r1 = run_binary(binary, opening, agent, args.timeout)
            r2 = run_binary(binary, opening, agent, args.timeout)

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
                    "opening_id": opening,
                    "agent_id": agent,
                    "solved": r1["solved"],
                    "black_discs": r1["black_discs"],
                    "white_discs": r1["white_discs"],
                    "disc_margin": r1["disc_margin"],
                    "total_plies": r1["total_plies"],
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
                    "opening_id": opening,
                    "agent_id": agent,
                    "solved": r2["solved"],
                    "black_discs": r2["black_discs"],
                    "white_discs": r2["white_discs"],
                    "disc_margin": r2["disc_margin"],
                    "total_plies": r2["total_plies"],
                    "actions_sha256": actions_hash_2,
                    "state_sha256": state_hash_2,
                },
                sort_keys=True,
                separators=(",", ":"),
            )
            det_hash_1 = sha256_prefixed(det_payload_1)
            det_hash_2 = sha256_prefixed(det_payload_2)

            if not (actions_hash_1 == actions_hash_2 and state_hash_1 == state_hash_2 and det_hash_1 == det_hash_2):
                raise AssertionError(f"Determinism mismatch on {opening} / {agent}")
            if v1 != v2:
                raise AssertionError(f"Verification mismatch on {opening} / {agent}")

            solved = bool(r1["solved"])
            margin = int(r1["disc_margin"])
            plies = int(r1["total_plies"])
            status = "WIN" if solved else ("DRAW" if margin == 0 else "LOSS")
            fname = f"{GAME_ID}_{opening}_{agent}.json"
            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": f"{opening}__{agent}",
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "final_score": margin,
                "frames_or_moves": plies,
                "metric_label": "disc_margin",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det_hash_1,
                "agent_id": agent,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"aduerig/burrus Othello bitboard engine {opening} "
                    f"({' '.join(r1['opening_moves'])}). "
                    f"Black={agent} (depth={r1['black_depth']}) vs "
                    f"White=Minimax (depth={r1['white_depth']}); "
                    f"result={status} {r1['black_discs']}-{r1['white_discs']} "
                    f"(margin={margin:+d}, plies={plies})."
                ),
                "actions": r1["actions"],
                "extra": {
                    "solved": solved,
                    "verified_solution": bool(v1),
                    "opening_id": opening,
                    "opening_name": r1["opening_name"],
                    "opening_moves": r1["opening_moves"],
                    "agent_id": agent,
                    "black_depth": r1["black_depth"],
                    "white_depth": r1["white_depth"],
                    "black_discs": r1["black_discs"],
                    "white_discs": r1["white_discs"],
                    "disc_margin": margin,
                    "winner": r1["winner"],
                    "status": status,
                    "total_plies": plies,
                    "black_passes": r1["black_passes"],
                    "white_passes": r1["white_passes"],
                    "elapsed_us_run1": r1["elapsed_us"],
                    "elapsed_us_run2": r2["elapsed_us"],
                    "actions_sha256": actions_hash_1,
                    "state_sha256": state_hash_1,
                    "initial_board": r1["initial_board_str"],
                    "post_opening_board": r1["post_opening_board_str"],
                    "final_board": r1["final_board_str"],
                },
            }
            out_path = os.path.join(args.out_runs_dir, fname)
            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(record, f, indent=2)
                f.write("\n")

            rows.append({
                "file": fname,
                "opening_id": opening,
                "opening_moves": r1["opening_moves"],
                "agent_id": agent,
                "winner": r1["winner"],
                "status": status,
                "solved": solved,
                "black_discs": r1["black_discs"],
                "white_discs": r1["white_discs"],
                "disc_margin": margin,
                "total_plies": plies,
                "elapsed_us_run1": r1["elapsed_us"],
                "elapsed_us_run2": r2["elapsed_us"],
                "determinism_hash": det_hash_1,
                "actions_sha256": actions_hash_1,
                "state_sha256": state_hash_1,
                "double_run_match": True,
            })
            print(
                f"[{status:4s}] {opening:10s} | {agent:10s} | "
                f"B={r1['black_discs']:2d} W={r1['white_discs']:2d} margin={margin:+3d} | "
                f"plies={plies:2d} | us={r1['elapsed_us']:7d}/{r2['elapsed_us']:7d}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": "aduerig/burrus",
        "upstream_url": "https://github.com/aduerig/burrus",
        "license": "Unspecified",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "total_runs": len(rows),
        "solved_count": sum(1 for r in rows if r["solved"]),
        "baseline_solved": sum(1 for r in rows if r["agent_id"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in rows if r["agent_id"] == "tas_solver" and r["solved"]),
        "all_double_run_match": all(r["double_run_match"] for r in rows),
        "runs": rows,
    }
    with open(args.out_summary, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")
    print(
        f"\nDONE: {summary['solved_count']}/{summary['total_runs']} solved "
        f"(baseline={summary['baseline_solved']}/8, tas_solver={summary['tas_solved']}/8), "
        f"all_double_run_match={summary['all_double_run_match']}"
    )


if __name__ == "__main__":
    main()
