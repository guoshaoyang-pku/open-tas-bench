#!/usr/bin/env python3
"""Run and double-verify the ext_cpp_fifteen_puzzle adapter (calincru/15-Puzzle)."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

GAME_ID = "ext_cpp_fifteen_puzzle"
UPSTREAM_REPO = "https://github.com/calincru/15-Puzzle"
UPSTREAM_COMMIT_FULL = "1628b41a4c55932b25d1f40a200ab813c1bbb302"
UPSTREAM_COMMIT_SHORT = UPSTREAM_COMMIT_FULL[:10]
UPSTREAM_LICENSE = "MIT"
GOAL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0]

MOVES = {
    "U": (-1, 0),
    "D": (1, 0),
    "L": (0, -1),
    "R": (0, 1),
}

BOARDS = [
    {
        "level_id": "easy_10",
        "difficulty": "easy",
        "source": "curated_scramble:seed101_steps10",
        "tiles": "1 2 3 4 5 15 6 8 9 7 0 11 13 10 14 12",
    },
    {
        "level_id": "easy_16",
        "difficulty": "easy",
        "source": "curated_scramble:seed102_steps18",
        "tiles": "1 2 0 3 5 6 8 4 9 14 7 11 10 13 15 12",
    },
    {
        "level_id": "medium_28",
        "difficulty": "medium",
        "source": "curated_scramble:seed103_steps30",
        "tiles": "6 5 0 2 9 1 4 3 13 7 15 8 14 12 10 11",
    },
    {
        "level_id": "medium_30",
        "difficulty": "medium",
        "source": "curated_scramble:seed104_steps42",
        "tiles": "1 10 0 3 2 7 6 4 5 15 9 12 13 14 8 11",
    },
    {
        "level_id": "hard_40",
        "difficulty": "hard",
        "source": "curated_scramble:seed105_steps58",
        "tiles": "2 9 0 1 5 10 4 3 12 6 14 7 11 13 15 8",
    },
    {
        "level_id": "hard_46",
        "difficulty": "hard",
        "source": "curated_scramble:seed108_steps140",
        "tiles": "3 4 9 13 5 0 1 6 10 11 12 8 7 2 14 15",
    },
    {
        "level_id": "expert_48",
        "difficulty": "expert",
        "source": "curated_scramble:seed107_steps110",
        "tiles": "2 13 0 6 12 3 4 15 10 14 1 7 11 5 9 8",
    },
    {
        "level_id": "expert_52",
        "difficulty": "expert",
        "source": "curated_scramble:seed110_steps180",
        "tiles": "7 6 4 11 15 14 5 12 3 10 0 1 9 8 13 2",
    },
]

SOLVERS = [
    {
        "variant": "baseline",
        "cli_solver": "greedy",
        "agent_id": "baseline_greedy_manhattan",
        "node_cap": 15000,
    },
    {
        "variant": "idastar",
        "cli_solver": "idastar",
        "agent_id": "idastar_manhattan_linear_conflict",
        "node_cap": 100000000,
    },
]


def sha256_prefixed(payload: bytes) -> str:
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def python_replay(tiles_str: str, actions: list[str]) -> tuple[bool, list[int]]:
    state = [int(x) for x in tiles_str.split()]
    if len(state) != 16:
        raise ValueError(f"Expected 16 tiles, got {len(state)}")
    blank = state.index(0)
    for act in actions:
        if act not in MOVES:
            raise ValueError(f"Invalid move: {act!r}")
        dr, dc = MOVES[act]
        r, c = divmod(blank, 4)
        nr, nc = r + dr, c + dc
        if not (0 <= nr < 4 and 0 <= nc < 4):
            raise ValueError(f"Out-of-bounds move {act} from blank ({r},{c})")
        nb = nr * 4 + nc
        state[blank], state[nb] = state[nb], state[blank]
        blank = nb
    return (state == GOAL), state


def invoke_harness(bin_path: str, tiles: str, cli_solver: str, node_cap: int) -> dict:
    cmd = [
        bin_path,
        "--tiles",
        tiles,
        "--solver",
        cli_solver,
        "--node-cap",
        str(node_cap),
    ]
    out = subprocess.check_output(cmd, text=True)
    return json.loads(out)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--bin", required=True, help="Path to compiled harness_bin")
    parser.add_argument("--out-dir", required=True, help="Directory to write replay JSON files")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary = []
    for board in BOARDS:
        level_id = board["level_id"]
        tiles = board["tiles"]
        board_sha = sha256_prefixed(tiles.encode("utf-8"))

        opt_moves = None
        for s_cfg in SOLVERS:
            r1 = invoke_harness(args.bin, tiles, s_cfg["cli_solver"], s_cfg["node_cap"])
            r2 = invoke_harness(args.bin, tiles, s_cfg["cli_solver"], s_cfg["node_cap"])

            for field in ("solved", "moves", "actions", "expanded_nodes", "final_state", "termination_reason"):
                if r1[field] != r2[field]:
                    raise RuntimeError(f"Non-determinism on {level_id}/{s_cfg['variant']} field={field}")

            actions = list(r1["actions"])
            py_goal, py_final = python_replay(tiles, actions)
            if py_goal != r1["solved"]:
                raise RuntimeError(f"Python goal mismatch on {level_id}/{s_cfg['variant']}")
            if " ".join(map(str, py_final)) != r1["final_state"]:
                raise RuntimeError(f"Python final_state mismatch on {level_id}/{s_cfg['variant']}")
            if not r1["upstream_replay_verified"]:
                raise RuntimeError(f"Upstream Board replay failed on {level_id}/{s_cfg['variant']}")

            if s_cfg["variant"] == "idastar" and r1["solved"]:
                opt_moves = r1["moves"]

            actions_sha = sha256_prefixed(json.dumps(actions, separators=(",", ":")).encode("utf-8"))
            state_payload = json.dumps(
                {
                    "game_id": GAME_ID,
                    "level_id": level_id,
                    "initial_tiles": tiles,
                    "final_state": r1["final_state"],
                    "solved": r1["solved"],
                    "moves": r1["moves"],
                },
                sort_keys=True,
                separators=(",", ":"),
            ).encode("utf-8")
            state_sha = sha256_prefixed(state_payload)
            det_payload = json.dumps(
                {
                    "game_id": GAME_ID,
                    "commit_sha": UPSTREAM_COMMIT_SHORT,
                    "level_id": level_id,
                    "agent_id": s_cfg["agent_id"],
                    "rng_seed": 0,
                    "actions_sha256": actions_sha,
                    "state_sha256": state_sha,
                    "solved": r1["solved"],
                    "moves": r1["moves"],
                },
                sort_keys=True,
                separators=(",", ":"),
            ).encode("utf-8")
            det_hash = sha256_prefixed(det_payload)

            final_score = int(r1["moves"]) if r1["solved"] else 999
            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": UPSTREAM_COMMIT_SHORT,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": 1,
                "actions": actions,
                "final_score": final_score,
                "frames_or_moves": len(actions),
                "metric_label": "moves_to_solve",
                "higher_is_better": False,
                "determinism_hash": det_hash,
                "actions_sha256": actions_sha,
                "state_sha256": state_sha,
                "agent_id": s_cfg["agent_id"],
                "verified_at": now_iso,
                "verified_double_run": True,
                "solved": bool(r1["solved"]),
                "notes": (
                    f"calincru/15-Puzzle ({UPSTREAM_COMMIT_SHORT}, {UPSTREAM_LICENSE}); "
                    f"difficulty={board['difficulty']}, source={board['source']}, "
                    f"variant={s_cfg['variant']}. Upstream Board wrapped via include_shim/Queue.h "
                    f"(fixes uninitialized `size` UB); upstream Solver.cc is an unimplemented stub."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT_FULL,
                    "upstream_license": UPSTREAM_LICENSE,
                    "upstream_source": board["source"],
                    "upstream_bugs_documented": [
                        "TestClient.cc asserts initialBoard->isGoal() before solving",
                        "Solver.cc is an unimplemented stub (returns false/-1/empty Queue)",
                        "Board::manhattan() and Board::hamming() fail to skip blank tile 0",
                        "include/Queue.h line 38 uses uninitialized member `size` instead of `capacity` (fixed via include_shim/Queue.h)",
                    ],
                    "difficulty": board["difficulty"],
                    "board_sha256": board_sha,
                    "state_sha256": state_sha,
                    "initial_tiles": tiles,
                    "final_state": r1["final_state"],
                    "solved": bool(r1["solved"]),
                    "solvable": bool(r1["solvable"]),
                    "exact_optimal": bool(r1["exact_optimal"]),
                    "moves": int(r1["moves"]),
                    "init_manhattan": int(r1["init_manhattan"]),
                    "init_linear_conflict": int(r1["init_linear_conflict"]),
                    "init_h_mlc": int(r1["init_h_mlc"]),
                    "upstream_board_manhattan_buggy": int(r1["upstream_board_manhattan_buggy"]),
                    "upstream_board_hamming_buggy": int(r1["upstream_board_hamming_buggy"]),
                    "expanded_nodes": int(r1["expanded_nodes"]),
                    "solve_ms": float(r1["solve_ms"]),
                    "termination_reason": r1["termination_reason"],
                    "double_run_hash_match": True,
                    "upstream_replay_verified": True,
                    "upstream_goal_verified": bool(r1["upstream_goal_verified"]),
                    "cpp_python_replay_match": True,
                    "action_encoding": "canonical blank-tile moves: U/D/L/R matching Puzzle15::Board neighbours",
                },
            }

            fname = f"{GAME_ID}_{level_id}_{s_cfg['variant']}.json"
            (out_dir / fname).write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            summary.append(
                {
                    "file": fname,
                    "level_id": level_id,
                    "difficulty": board["difficulty"],
                    "variant": s_cfg["variant"],
                    "solved": r1["solved"],
                    "exact_optimal": r1["exact_optimal"],
                    "moves": r1["moves"],
                    "init_h_mlc": r1["init_h_mlc"],
                    "expanded_nodes": r1["expanded_nodes"],
                    "solve_ms": r1["solve_ms"],
                    "determinism_hash": det_hash,
                    "actions_sha256": actions_sha,
                    "state_sha256": state_sha,
                }
            )

    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
