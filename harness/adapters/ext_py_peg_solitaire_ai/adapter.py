#!/usr/bin/env python3
"""open-tas-bench adapter for besford/Peg-Solitaire-AI (MIT, commit 45acb0200a56).

Runs 8 diverse deterministic 7x7 European Peg Solitaire boards across 2 policies:
  - baseline: baseline_greedy_first_move (picks first legal move from upstream get_successors)
  - tas:      tas_upstream_dfs (node-bounded DFS built directly on upstream State & get_successors)

Produces 16 double-run-verified canonical replay JSONs under submissions/runs/
and summary.json under the adapter directory.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import platform
import socket
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_peg_solitaire_ai"
UPSTREAM_REPO = "besford/Peg-Solitaire-AI"
UPSTREAM_COMMIT = "45acb0200a56f7ca3c397acc07cc3351b0c425b8"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = "goal_bonus_plus_pegs_removed (goal_bonus=+1000, +1_per_peg_removed)"

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_FILE = ADAPTER_DIR / "upstream" / "Peg Solitaire AI.py"

BOARD_MASK = [
    0, 0, 1, 1, 1, 0, 0,
    0, 1, 1, 1, 1, 1, 0,
    1, 1, 1, 1, 1, 1, 1,
    1, 1, 1, 1, 1, 1, 1,
    1, 1, 1, 1, 1, 1, 1,
    0, 1, 1, 1, 1, 1, 0,
    0, 0, 1, 1, 1, 0, 0,
]


def load_upstream(upstream_path: Path):
    spec = importlib.util.spec_from_file_location("peg_solitaire_ai_upstream", str(upstream_path))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Failed to load upstream module from {upstream_path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def make_goal(r: int, c: int) -> list[int]:
    g = [0 if m == 0 else 2 for m in BOARD_MASK]
    idx = r * 7 + c
    if g[idx] == 0:
        raise ValueError(f"Goal ({r}, {c}) is outside the valid board mask")
    g[idx] = 1
    return g


def make_board_from_pegs(pegs: list[tuple[int, int]]) -> list[int]:
    b = [0 if m == 0 else 2 for m in BOARD_MASK]
    for r, c in pegs:
        idx = r * 7 + c
        if b[idx] == 0:
            raise ValueError(f"Peg ({r}, {c}) is outside the valid board mask")
        b[idx] = 1
    return b


def build_puzzles(upstream_mod) -> list[dict[str, Any]]:
    return [
        {
            "puzzle_id": "mini_6",
            "difficulty_tier": "easy",
            "rng_seed": 701,
            "description": "6-peg solvable board targeting center (3, 3)",
            "board": make_board_from_pegs([(2, 5), (3, 4), (3, 5), (5, 1), (5, 2), (5, 4)]),
            "goal": make_goal(3, 3),
            "tas_max_nodes": 50000,
        },
        {
            "puzzle_id": "diamond_8",
            "difficulty_tier": "easy",
            "rng_seed": 702,
            "description": "8-peg solvable sparse cluster targeting center (3, 3)",
            "board": make_board_from_pegs([(1, 2), (1, 3), (2, 2), (2, 4), (2, 5), (4, 0), (4, 1), (5, 2)]),
            "goal": make_goal(3, 3),
            "tas_max_nodes": 50000,
        },
        {
            "puzzle_id": "asymmetric_11",
            "difficulty_tier": "easy_medium",
            "rng_seed": 703,
            "description": "11-peg solvable asymmetric cluster targeting (3, 3)",
            "board": make_board_from_pegs([
                (1, 1), (1, 3), (1, 4), (2, 2), (2, 3),
                (3, 0), (4, 1), (4, 3), (4, 4), (5, 2), (5, 3),
            ]),
            "goal": make_goal(3, 3),
            "tas_max_nodes": 50000,
        },
        {
            "puzzle_id": "upstream_bfs_14",
            "difficulty_tier": "medium",
            "rng_seed": 704,
            "description": "Exact upstream bfs_board (14 pegs) targeting upstream bfs_goal (1, 3)",
            "board": list(upstream_mod.bfs_board),
            "goal": list(upstream_mod.bfs_goal),
            "tas_max_nodes": 50000,
        },
        {
            "puzzle_id": "french_t_15",
            "difficulty_tier": "medium",
            "rng_seed": 705,
            "description": "15-peg T-shaped European board subset targeting center (3, 3)",
            "board": make_board_from_pegs([
                (1, 1), (1, 2), (1, 3), (1, 4), (1, 5),
                (2, 2), (2, 3), (2, 4),
                (3, 2), (3, 3), (3, 4),
                (4, 2), (4, 3), (4, 4),
                (5, 3),
            ]),
            "goal": make_goal(3, 3),
            "tas_max_nodes": 80000,
        },
        {
            "puzzle_id": "upstream_dfs_17",
            "difficulty_tier": "medium_hard",
            "rng_seed": 706,
            "description": "Exact upstream dfs_board (17 pegs) targeting upstream dfs_goal (1, 3)",
            "board": list(upstream_mod.dfs_board),
            "goal": list(upstream_mod.dfs_goal),
            "tas_max_nodes": 80000,
        },
        {
            "puzzle_id": "twin_wing_19",
            "difficulty_tier": "hard",
            "rng_seed": 707,
            "description": "19-peg solvable wide dual-wing board targeting (1, 3)",
            "board": make_board_from_pegs([
                (0, 4), (1, 1), (1, 2), (1, 3), (1, 4), (2, 2),
                (3, 0), (3, 2), (3, 3), (3, 4), (4, 0), (4, 4), (4, 5),
                (5, 2), (5, 3), (5, 4), (6, 2), (6, 3), (6, 4),
            ]),
            "goal": make_goal(1, 3),
            "tas_max_nodes": 100000,
        },
        {
            "puzzle_id": "standard_french_36",
            "difficulty_tier": "very_hard",
            "rng_seed": 708,
            "description": "Exact upstream init_board (36 pegs, hole at (2, 3)) targeting (2, 3)",
            "board": list(upstream_mod.init_board),
            "goal": make_goal(2, 3),
            "tas_max_nodes": 100000,
        },
    ]


def canonical_sha256(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def board_to_ascii(board: list[int]) -> list[str]:
    char_map = {0: "-", 1: "*", 2: "O"}
    return ["".join(char_map[board[r * 7 + c]] for c in range(7)) for r in range(7)]


def diff_move(prev_board: list[int], next_board: list[int], step_idx: int) -> dict[str, Any]:
    removed: list[int] = []
    added: list[int] = []
    for i, (a, b) in enumerate(zip(prev_board, next_board)):
        if a == 1 and b == 2:
            removed.append(i)
        elif a == 2 and b == 1:
            added.append(i)
    if len(removed) != 2 or len(added) != 1:
        raise ValueError(f"Invalid Peg Solitaire transition: removed={removed}, added={added}")
    to_idx = added[0]
    tr, tc = divmod(to_idx, 7)
    # Identify source (distance 2) vs jumped peg (distance 1)
    from_idx = over_idx = None
    for idx in removed:
        rr, cc = divmod(idx, 7)
        dist = abs(rr - tr) + abs(cc - tc)
        if dist == 2:
            from_idx = idx
        elif dist == 1:
            over_idx = idx
    if from_idx is None or over_idx is None:
        raise ValueError(f"Non-orthogonal jump detected: removed={removed}, to={to_idx}")
    fr, fc = divmod(from_idx, 7)
    orr, occ = divmod(over_idx, 7)
    dr, dc = tr - fr, tc - fc
    direction = {(-2, 0): "N", (2, 0): "S", (0, -2): "W", (0, 2): "E"}[(dr, dc)]
    return {
        "i": step_idx,
        "from": [fr, fc],
        "over": [orr, occ],
        "to": [tr, tc],
        "dir": direction,
    }


def replay_and_verify(upstream_mod, start_board: list[int], goal_board: list[int], actions: list[dict[str, Any]]) -> list[int]:
    board = list(start_board)
    for expected_i, act in enumerate(actions):
        if act["i"] != expected_i:
            raise ValueError(f"Action index mismatch: {act['i']} != {expected_i}")
        fr, fc = act["from"]
        orr, occ = act["over"]
        tr, tc = act["to"]
        f_idx, o_idx, t_idx = fr * 7 + fc, orr * 7 + occ, tr * 7 + tc
        if not (0 <= fr < 7 and 0 <= fc < 7 and 0 <= tr < 7 and 0 <= tc < 7):
            raise ValueError(f"Out of bounds move: {act}")
        if board[f_idx] != 1 or board[o_idx] != 1 or board[t_idx] != 2:
            raise ValueError(f"Illegal jump at step {expected_i}: {act}")
        board[f_idx] = 2
        board[o_idx] = 2
        board[t_idx] = 1
    return board


def extract_actions(start_state, end_state) -> list[dict[str, Any]]:
    chain = []
    cur = end_state
    while cur is not None:
        chain.append(cur)
        cur = cur.parent
    chain.reverse()
    actions = []
    for idx in range(len(chain) - 1):
        actions.append(diff_move(chain[idx].board, chain[idx + 1].board, idx))
    return actions


def run_baseline(upstream_mod, board: list[int], goal: list[int]) -> dict[str, Any]:
    start = upstream_mod.State(list(board), list(goal), 7, 7, upstream_mod.count_pegs(board))
    cur = start
    nodes = 1
    while not cur.is_goal():
        children = upstream_mod.get_successors(cur)
        if not children:
            break
        cur = children[0]
        nodes += 1
    actions = extract_actions(start, cur)
    solved = cur.is_goal()
    return {
        "agent_id": "baseline_greedy_first_move",
        "method": "greedy_first_successor",
        "end_state": cur,
        "actions": actions,
        "solved": solved,
        "nodes_expanded": nodes,
        "termination_reason": "goal_reached" if solved else "deadlock_no_legal_moves",
    }


def run_tas(upstream_mod, board: list[int], goal: list[int], max_nodes: int) -> dict[str, Any]:
    start = upstream_mod.State(list(board), list(goal), 7, 7, upstream_mod.count_pegs(board))
    stack = [start]
    closed: set[tuple[int, ...]] = set()
    nodes = 0
    best_state = start
    best_pegs = upstream_mod.count_pegs(board)
    while stack and nodes < max_nodes:
        st = stack.pop()
        key = tuple(st.board)
        if key in closed:
            continue
        closed.add(key)
        nodes += 1
        pegs = st.pegs
        if pegs < best_pegs:
            best_pegs = pegs
            best_state = st
        if st.is_goal():
            actions = extract_actions(start, st)
            return {
                "agent_id": "tas_upstream_dfs",
                "method": "upstream_state_dfs_with_closed_set",
                "end_state": st,
                "actions": actions,
                "solved": True,
                "nodes_expanded": nodes,
                "termination_reason": "goal_reached",
            }
        children = upstream_mod.get_successors(st)
        for ch in reversed(children):
            if tuple(ch.board) not in closed:
                stack.append(ch)
    actions = extract_actions(start, best_state)
    reason = "node_budget_exhausted" if nodes >= max_nodes else "search_exhausted_unsolved"
    return {
        "agent_id": "tas_upstream_dfs",
        "method": "upstream_state_dfs_with_closed_set",
        "end_state": best_state,
        "actions": actions,
        "solved": False,
        "nodes_expanded": nodes,
        "termination_reason": reason,
    }


def execute_once(upstream_mod, puzzle: dict[str, Any], policy: str) -> tuple[dict[str, Any], float]:
    t0 = time.perf_counter()
    if policy == "baseline":
        res = run_baseline(upstream_mod, puzzle["board"], puzzle["goal"])
    elif policy == "tas":
        res = run_tas(upstream_mod, puzzle["board"], puzzle["goal"], puzzle["tas_max_nodes"])
    else:
        raise ValueError(f"Unknown policy: {policy}")
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    final_board = replay_and_verify(upstream_mod, puzzle["board"], puzzle["goal"], res["actions"])
    assert final_board == res["end_state"].board, "Replay verification board mismatch"
    solved = (final_board == puzzle["goal"])
    assert solved == res["solved"], "Solved flag mismatch after replay"

    start_pegs = upstream_mod.count_pegs(puzzle["board"])
    remaining_pegs = upstream_mod.count_pegs(final_board)
    pegs_removed = start_pegs - remaining_pegs
    final_score = (1000 if solved else 0) + pegs_removed

    actions_sha = canonical_sha256(res["actions"])
    state_sha = canonical_sha256({
        "puzzle_id": puzzle["puzzle_id"],
        "start_board": puzzle["board"],
        "goal_board": puzzle["goal"],
        "final_board": final_board,
        "solved": solved,
        "pegs_removed": pegs_removed,
        "remaining_pegs": remaining_pegs,
    })
    det_sha = canonical_sha256({
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": f"{puzzle['puzzle_id']}_{policy}",
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "frames_or_moves": len(res["actions"]),
        "solved": solved,
    })

    return {
        "puzzle": puzzle,
        "policy": policy,
        "agent_id": res["agent_id"],
        "method": res["method"],
        "actions": res["actions"],
        "start_pegs": start_pegs,
        "remaining_pegs": remaining_pegs,
        "pegs_removed": pegs_removed,
        "final_score": final_score,
        "solved": solved,
        "nodes_expanded": res["nodes_expanded"],
        "termination_reason": res["termination_reason"],
        "final_grid": board_to_ascii(final_board),
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
    }, elapsed_ms


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--upstream", type=Path, default=UPSTREAM_FILE)
    parser.add_argument("--runs-dir", type=Path, required=True)
    parser.add_argument("--summary-out", type=Path, required=True)
    args = parser.parse_args()

    args.runs_dir.mkdir(parents=True, exist_ok=True)
    args.summary_out.parent.mkdir(parents=True, exist_ok=True)

    upstream_mod = load_upstream(args.upstream)
    puzzles = build_puzzles(upstream_mod)
    host = socket.gethostname()
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    summary_rows: list[dict[str, Any]] = []
    replay_files: list[str] = []

    for puzzle in puzzles:
        for policy in ("baseline", "tas"):
            r1, ms1 = execute_once(upstream_mod, puzzle, policy)
            r2, ms2 = execute_once(upstream_mod, puzzle, policy)

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            sta_match = r1["state_sha256"] == r2["state_sha256"]
            if not (det_match and act_match and sta_match):
                raise RuntimeError(f"Double-run hash mismatch on {puzzle['puzzle_id']}_{policy}")

            level_id = f"{puzzle['puzzle_id']}_{policy}"
            out_name = f"{GAME_ID}_{level_id}.json"
            out_path = args.runs_dir / out_name

            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": UPSTREAM_COMMIT,
                "level_id": level_id,
                "rng_seed": puzzle["rng_seed"],
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["final_score"],
                "frames_or_moves": len(r1["actions"]),
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": r1["agent_id"],
                "verified_at": now_iso,
                "verified_double_run": True,
                "solved": r1["solved"],
                "is_cleared": r1["solved"],
                "notes": (
                    f"{puzzle['puzzle_id']} ({r1['start_pegs']} pegs, {puzzle['difficulty_tier']}) "
                    f"{policy}. Double-run verified on {host}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": UPSTREAM_LICENSE,
                    "difficulty_tier": puzzle["difficulty_tier"],
                    "description": puzzle["description"],
                    "policy": policy,
                    "method": r1["method"],
                    "start_pegs": r1["start_pegs"],
                    "pegs_removed": r1["pegs_removed"],
                    "remaining_pegs": r1["remaining_pegs"],
                    "solved": r1["solved"],
                    "nodes_expanded": r1["nodes_expanded"],
                    "termination_reason": r1["termination_reason"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": act_match,
                    "state_sha256_match": sta_match,
                    "final_grid": r1["final_grid"],
                    "run1_elapsed_ms": ms1,
                    "run2_elapsed_ms": ms2,
                    "double_run_elapsed_ms": round(ms1 + ms2, 3),
                    "host": host,
                },
            }
            out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            replay_files.append(out_name)
            summary_rows.append({
                "file": out_name,
                "puzzle_id": puzzle["puzzle_id"],
                "difficulty_tier": puzzle["difficulty_tier"],
                "policy": policy,
                "agent_id": r1["agent_id"],
                "start_pegs": r1["start_pegs"],
                "moves": len(r1["actions"]),
                "remaining_pegs": r1["remaining_pegs"],
                "solved": r1["solved"],
                "final_score": r1["final_score"],
                "nodes_expanded": r1["nodes_expanded"],
                "termination_reason": r1["termination_reason"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["actions_sha256"],
                "state_sha256": r1["state_sha256"],
                "determinism_hash_match": det_match,
                "actions_sha256_match": act_match,
                "state_sha256_match": sta_match,
                "double_run_elapsed_ms": round(ms1 + ms2, 3),
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "generated_at": now_iso,
        "host": host,
        "python_version": platform.python_version(),
        "total_runs": len(summary_rows),
        "baseline_solved": sum(1 for r in summary_rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in summary_rows if r["policy"] == "tas" and r["solved"]),
        "total_solved": sum(1 for r in summary_rows if r["solved"]),
        "all_double_run_match": all(
            r["determinism_hash_match"] and r["actions_sha256_match"] and r["state_sha256_match"]
            for r in summary_rows
        ),
        "runs": summary_rows,
    }
    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"OK: wrote {len(replay_files)} replays and summary to {args.summary_out}")
    print(f"Solved: baseline={summary['baseline_solved']}/8, tas={summary['tas_solved']}/8, total={summary['total_solved']}/16")


if __name__ == "__main__":
    main()
