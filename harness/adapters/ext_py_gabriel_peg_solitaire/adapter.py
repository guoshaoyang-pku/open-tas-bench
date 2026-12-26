#!/usr/bin/env python3
"""open-tas-bench adapter for gabriel-accetta/peg-solitaire-solver (commit 0887da1480d1).

Runs 8 diverse deterministic 7x7 Peg Solitaire boards across 2 policies:
  - baseline:   baseline_greedy_first_move (picks first legal move from upstream Game.neighbors)
  - tas_solver: tas_upstream_exact_dfs (calls upstream Game.solve() directly)

Produces 16 double-run-verified canonical replay JSONs under submissions/runs/
and summary.json under the adapter directory.
"""
from __future__ import annotations

import argparse
import ast
import contextlib
import hashlib
import io
import json
import os
import platform
import socket
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_gabriel_peg_solitaire"
UPSTREAM_REPO = "gabriel-accetta/peg-solitaire-solver"
UPSTREAM_COMMIT = "0887da1480d170e899a3cdd5b1112097bb08e60d"
UPSTREAM_LICENSE = "Unspecified"
METRIC_LABEL = "solve_bonus_plus_pegs_removed (solve_bonus=+1000, +1_per_peg_removed)"

ADAPTER_DIR = Path(__file__).resolve().parent
DIR_MAP = {(-2, 0): "N", (2, 0): "S", (0, -2): "W", (0, 2): "E"}


def load_upstream(upstream_dir: Path) -> dict[str, Any]:
    """Load Node, Frontier, Game from unmodified upstream peg.py without running CLI lines."""
    peg_path = upstream_dir / "peg.py"
    src = peg_path.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(peg_path))
    tree.body = [
        node for node in tree.body
        if isinstance(node, (ast.Import, ast.ImportFrom, ast.ClassDef, ast.FunctionDef))
    ]
    ns: dict[str, Any] = {}
    exec(compile(tree, str(peg_path), "exec"), ns)
    return ns


def build_puzzles(upstream_dir: Path) -> list[dict[str, Any]]:
    ship_txt = (upstream_dir / "games" / "ship.txt").read_text(encoding="utf-8").strip()
    return [
        {
            "puzzle_id": "cross_6",
            "difficulty_tier": "easy",
            "rng_seed": 801,
            "description": "6-peg cross formation on 7x7 English board",
            "board": (
                "##xxx##\n"
                "##xox##\n"
                "xxoooxx\n"
                "xxxoxxx\n"
                "xxxoxxx\n"
                "##xxx##\n"
                "##xxx##"
            ),
        },
        {
            "puzzle_id": "plus_9",
            "difficulty_tier": "easy",
            "rng_seed": 802,
            "description": "9-peg symmetric plus formation on 7x7 English board",
            "board": (
                "##xxx##\n"
                "##xox##\n"
                "xxxoxxx\n"
                "xooooox\n"
                "xxxoxxx\n"
                "##xox##\n"
                "##xxx##"
            ),
        },
        {
            "puzzle_id": "t_shape_10",
            "difficulty_tier": "easy_medium",
            "rng_seed": 803,
            "description": "10-peg T-shape formation on 7x7 English board",
            "board": (
                "##ooo##\n"
                "##ooo##\n"
                "xxooxxx\n"
                "xxxoxxx\n"
                "xxxoxxx\n"
                "##xxx##\n"
                "##xxx##"
            ),
        },
        {
            "puzzle_id": "upstream_ship_11",
            "difficulty_tier": "medium",
            "rng_seed": 804,
            "description": "11-peg upstream games/ship.txt formation",
            "board": ship_txt,
        },
        {
            "puzzle_id": "arrowhead_11",
            "difficulty_tier": "easy_medium",
            "rng_seed": 805,
            "description": "11-peg arrowhead formation on 7x7 English board",
            "board": (
                "##xox##\n"
                "##ooo##\n"
                "xooooox\n"
                "xxxoxxx\n"
                "xxxoxxx\n"
                "##xxx##\n"
                "##xxx##"
            ),
        },
        {
            "puzzle_id": "fireplace_11",
            "difficulty_tier": "medium",
            "rng_seed": 806,
            "description": "11-peg fireplace formation on 7x7 English board",
            "board": (
                "##ooo##\n"
                "##ooo##\n"
                "xxoooxx\n"
                "xxoxoxx\n"
                "xxxxxxx\n"
                "##xxx##\n"
                "##xxx##"
            ),
        },
        {
            "puzzle_id": "diamond_12",
            "difficulty_tier": "medium",
            "rng_seed": 807,
            "description": "12-peg asymmetric diamond formation on 7x7 English board",
            "board": (
                "##xxx##\n"
                "##xox##\n"
                "xxoooxx\n"
                "xoooxox\n"
                "xxoooxx\n"
                "##xox##\n"
                "##xxx##"
            ),
        },
        {
            "puzzle_id": "pyramid_16",
            "difficulty_tier": "hard",
            "rng_seed": 808,
            "description": "16-peg pyramid formation on 7x7 English board",
            "board": (
                "##xxx##\n"
                "##xox##\n"
                "xxoooxx\n"
                "xooooox\n"
                "ooooooo\n"
                "##xxx##\n"
                "##xxx##"
            ),
        },
    ]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def action_to_dict(idx: int, action: tuple[int, int, list[int]]) -> dict[str, Any]:
    r, c, d = action
    dr, dc = d[0], d[1]
    return {
        "i": idx,
        "from": [r, c],
        "over": [r + dr // 2, c + dc // 2],
        "to": [r + dr, c + dc],
        "dir": DIR_MAP[(dr, dc)],
    }


def replay_and_verify(game_cls: Any, board_path: str, actions: list[dict[str, Any]]) -> tuple[list[str], int]:
    """Re-execute actions on a fresh upstream Game instance to verify legality."""
    g = game_cls(board_path)
    state = [row[:] for row in g.initial.state]
    pegs = g.initial.pegs
    for act in actions:
        fr, fc = act["from"]
        mr, mc = act["over"]
        tr, tc = act["to"]
        if not (0 <= fr < g.height and 0 <= fc < g.width and 0 <= tr < g.height and 0 <= tc < g.width):
            raise ValueError(f"Illegal out-of-bounds action: {act}")
        if state[fr][fc] != "o" or state[mr][mc] != "o" or state[tr][tc] != "x":
            raise ValueError(f"Illegal jump action: {act}")
        state[fr][fc] = "x"
        state[mr][mc] = "x"
        state[tr][tc] = "o"
        pegs -= 1
    return ["".join(row) for row in state], pegs


def run_once(game_cls: Any, board_text: str, policy: str) -> dict[str, Any]:
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as tf:
        tf.write(board_text.strip() + "\n")
        board_path = tf.name
    try:
        g = game_cls(board_path)
        start_pegs = g.initial.pegs
        t0 = time.perf_counter()

        if policy == "baseline":
            node = g.initial
            raw_actions = []
            nodes_expanded = 0
            while node.pegs > 1:
                nodes_expanded += 1
                nbrs = g.neighbors(node)
                if not nbrs:
                    break
                node = nbrs[0]
                raw_actions.append(node.action)
            solved = node.pegs == 1
            reason = "solved_one_peg" if solved else "deadlock_no_legal_moves"
        elif policy == "tas_solver":
            with contextlib.redirect_stdout(io.StringIO()):
                solved = bool(g.solve())
            nodes_expanded = g.num_explored
            if solved:
                raw_actions = [a for a in g.solution[0] if a is not None]
                reason = "solved_one_peg"
            else:
                raw_actions = []
                reason = "unsolvable_exhausted"
        else:
            raise ValueError(f"Unknown policy: {policy}")

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        actions = [action_to_dict(i, a) for i, a in enumerate(raw_actions)]
        final_grid, remaining_pegs = replay_and_verify(game_cls, board_path, actions)
        pegs_removed = start_pegs - remaining_pegs
        assert (remaining_pegs == 1) == solved, "Solved flag mismatch after replay verification"
        final_score = (1000 if solved else 0) + pegs_removed

        actions_sha = sha256_json(actions)
        state_sha = sha256_json({"final_grid": final_grid, "remaining_pegs": remaining_pegs, "solved": solved})
        det_sha = sha256_json({
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "final_score": final_score,
            "frames_or_moves": len(actions),
        })

        return {
            "actions": actions,
            "final_score": final_score,
            "frames_or_moves": len(actions),
            "solved": solved,
            "start_pegs": start_pegs,
            "pegs_removed": pegs_removed,
            "remaining_pegs": remaining_pegs,
            "nodes_expanded": nodes_expanded,
            "termination_reason": reason,
            "final_grid": final_grid,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "determinism_hash": det_sha,
            "elapsed_ms": round(elapsed_ms, 3),
        }
    finally:
        os.unlink(board_path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--upstream-dir", type=Path, default=ADAPTER_DIR / "upstream")
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--summary-path", type=Path, required=True)
    args = parser.parse_args()

    ns = load_upstream(args.upstream_dir)
    game_cls = ns["Game"]
    puzzles = build_puzzles(args.upstream_dir)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.summary_path.parent.mkdir(parents=True, exist_ok=True)

    host = socket.gethostname()
    py_ver = platform.python_version()
    records = []

    policies = [
        ("baseline", "baseline_greedy_first_move", "greedy_first_neighbor"),
        ("tas_solver", "tas_upstream_exact_dfs", "upstream_game_solve_dfs"),
    ]

    for puz in puzzles:
        for policy_key, agent_id, method in policies:
            r1 = run_once(game_cls, puz["board"], policy_key)
            r2 = run_once(game_cls, puz["board"], policy_key)

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            state_match = r1["state_sha256"] == r2["state_sha256"]
            if not (det_match and act_match and state_match):
                raise RuntimeError(f"Non-deterministic double-run on {puz['puzzle_id']}_{policy_key}")

            level_id = f"{puz['puzzle_id']}_{policy_key}"
            now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": UPSTREAM_COMMIT,
                "level_id": level_id,
                "rng_seed": puz["rng_seed"],
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["final_score"],
                "frames_or_moves": r1["frames_or_moves"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": agent_id,
                "verified_at": now_iso,
                "verified_double_run": True,
                "solved": r1["solved"],
                "is_cleared": r1["solved"],
                "notes": (
                    f"{puz['puzzle_id']} ({r1['start_pegs']} pegs, {puz['difficulty_tier']}) "
                    f"{policy_key}. Double-run verified on {host} (Python {py_ver})."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": UPSTREAM_LICENSE,
                    "difficulty_tier": puz["difficulty_tier"],
                    "description": puz["description"],
                    "policy": policy_key,
                    "method": method,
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
                    "state_sha256_match": state_match,
                    "final_grid": r1["final_grid"],
                    "run1_elapsed_ms": r1["elapsed_ms"],
                    "run2_elapsed_ms": r2["elapsed_ms"],
                    "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
                    "host": host,
                },
            }

            out_file = args.out_dir / f"{GAME_ID}_{level_id}.json"
            out_file.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            records.append({
                "file": out_file.name,
                "level_id": level_id,
                "puzzle_id": puz["puzzle_id"],
                "policy": policy_key,
                "start_pegs": r1["start_pegs"],
                "frames_or_moves": r1["frames_or_moves"],
                "remaining_pegs": r1["remaining_pegs"],
                "final_score": r1["final_score"],
                "solved": r1["solved"],
                "nodes_expanded": r1["nodes_expanded"],
                "determinism_hash": r1["determinism_hash"],
                "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "host": host,
        "python_version": py_ver,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "total_runs": len(records),
        "double_run_verified_count": len(records),
        "baseline_solved": sum(1 for r in records if r["policy"] == "baseline" and r["solved"]),
        "tas_solver_solved": sum(1 for r in records if r["policy"] == "tas_solver" and r["solved"]),
        "runs": records,
    }
    args.summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(records)} verified replay JSONs to {args.out_dir}")


if __name__ == "__main__":
    main()
