#!/usr/bin/env python3
"""Adapter runner & deterministic double-run verifier for ext_cpp_vittorio_sokoban.

Upstream: https://github.com/vittorioromeo/sokoban-rs-cpp (MIT, commit d43642ac5a414ae62968016144b9b68b3b3eab5f).
Single-file C++17 Sokoban engine (cpp/sokoban.cpp, hardcoded 8x8 board).
Shims system("clear") and stdin interactive loop in harness.cpp without modifying upstream source.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

GAME_ID = "ext_cpp_vittorio_sokoban"
COMMIT_SHA = "d43642ac5a"
FULL_COMMIT_SHA = "d43642ac5a414ae62968016144b9b68b3b3eab5f"
UPSTREAM_REPO = "https://github.com/vittorioromeo/sokoban-rs-cpp"
TICK_RATE_HZ = 1

# 7 curated 8x8 Sokoban levels (all enclosed in walls, 0 boxes initially on goals).
# Level 1 is loaded directly from upstream cpp/sokoban.cpp (tileLayer + objectLayer).
CURATED_LEVELS: list[dict[str, str]] = [
    {
        "level_id": "easy_open_8x8_1box",
        "difficulty": "easy",
        "source": "curated:easy_open_1box",
        "map": "\n".join([
            "########",
            "#      #",
            "#  $   #",
            "#  @   #",
            "#      #",
            "#    . #",
            "#      #",
            "########",
        ]),
    },
    {
        "level_id": "easy_corner_8x8_2box",
        "difficulty": "easy",
        "source": "curated:easy_corner_2box",
        "map": "\n".join([
            "########",
            "#      #",
            "# $  . #",
            "#  ##  #",
            "# @ $  #",
            "#    . #",
            "#      #",
            "########",
        ]),
    },
    {
        "level_id": "medium_pillar_8x8_2box",
        "difficulty": "medium",
        "source": "curated:medium_pillar_2box",
        "map": "\n".join([
            "########",
            "#      #",
            "# $ #  #",
            "# @ # .#",
            "#   $  #",
            "#  #  .#",
            "#      #",
            "########",
        ]),
    },
    {
        "level_id": "medium_corridor_8x8_3box",
        "difficulty": "medium",
        "source": "curated:medium_corridor_3box",
        "map": "\n".join([
            "########",
            "#   # .#",
            "# $ # .#",
            "#  $  .#",
            "# #  # #",
            "#  $   #",
            "# @    #",
            "########",
        ]),
    },
    {
        "level_id": "hard_split_8x8_3box",
        "difficulty": "hard",
        "source": "curated:hard_split_3box",
        "map": "\n".join([
            "########",
            "#      #",
            "# $$ #.#",
            "#  # #.#",
            "# @ $ .#",
            "#   #  #",
            "#      #",
            "########",
        ]),
    },
    {
        "level_id": "hard_vault_8x8_4box",
        "difficulty": "hard",
        "source": "curated:hard_vault_4box",
        "map": "\n".join([
            "########",
            "#   .  #",
            "# $ # .#",
            "#  $ $ #",
            "# # @# #",
            "#  $ . #",
            "#   .  #",
            "########",
        ]),
    },
    {
        "level_id": "upstream_default_8x8_5box",
        "difficulty": "very_hard",
        "source": "upstream:cpp/sokoban.cpp:tileLayer+objectLayer",
        "map": "",  # populated dynamically via `./harness dump-default`
    },
]

DIRS = {
    "u": (0, -1), "U": (0, -1),
    "d": (0, 1),  "D": (0, 1),
    "l": (-1, 0), "L": (-1, 0),
    "r": (1, 0),  "R": (1, 0),
}


def sha256_prefixed(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def run_harness(binary: Path, args: list[str], stdin_text: str | None = None) -> str:
    proc = subprocess.run(
        [str(binary), *args],
        input=stdin_text,
        text=True,
        capture_output=True,
        check=True,
    )
    return proc.stdout.strip()


def py_replay(board_text: str, actions: str) -> dict:
    """Independent Python replay cross-check against C++ Game::movePlayer."""
    rows = [list(r) for r in board_text.splitlines()]
    h, w = len(rows), len(rows[0])
    walls, goals, boxes = set(), set(), set()
    player = None
    for y in range(h):
        for x in range(w):
            c = rows[y][x]
            if c == "#":
                walls.add((x, y))
            elif c == ".":
                goals.add((x, y))
            elif c == "$":
                boxes.add((x, y))
            elif c == "*":
                goals.add((x, y))
                boxes.add((x, y))
            elif c == "@":
                player = (x, y)
            elif c == "+":
                goals.add((x, y))
                player = (x, y)
    assert player is not None
    moves = 0
    pushes = 0
    for ch in actions:
        dx, dy = DIRS[ch]
        nx, ny = player[0] + dx, player[1] + dy
        if (nx, ny) in walls:
            continue
        if (nx, ny) in boxes:
            bx, by = nx + dx, ny + dy
            if (bx, by) in walls or (bx, by) in boxes:
                continue
            boxes.remove((nx, ny))
            boxes.add((bx, by))
            pushes += 1
        player = (nx, ny)
        moves += 1

    out_rows = []
    for y in range(h):
        line = []
        for x in range(w):
            p = (x, y)
            if p in walls:
                line.append("#")
            elif p == player:
                line.append("+" if p in goals else "@")
            elif p in boxes:
                line.append("*" if p in goals else "$")
            elif p in goals:
                line.append(".")
            else:
                line.append(" ")
        out_rows.append("".join(line))
    final_board = "\n".join(out_rows)
    return {
        "solved": boxes == goals,
        "moves": moves,
        "pushes": pushes,
        "boxes_on_goal": len(boxes & goals),
        "total_boxes": len(boxes),
        "final_board": final_board,
    }


def make_replay_record(
    level_id: str,
    difficulty: str,
    source: str,
    board_text: str,
    variant: str,
    agent_id: str,
    solve_res: dict,
    ver1: dict,
    ver2: dict,
    py_ver: dict,
    bfs_opt_moves: int | None,
    verified_at: str,
) -> dict:
    actions_str = ver1["canonical_actions"]
    actions_list = list(actions_str)
    final_board = ver1["final_board"]

    # Double-run check on both state and canonical action string
    actions_sha1 = sha256_prefixed(actions_str)
    actions_sha2 = sha256_prefixed(ver2["canonical_actions"])
    state_sha1 = sha256_prefixed(final_board)
    state_sha2 = sha256_prefixed(ver2["final_board"])
    py_state_sha = sha256_prefixed(py_ver["final_board"])

    double_run_ok = (
        actions_sha1 == actions_sha2
        and state_sha1 == state_sha2
        and ver1["moves"] == ver2["moves"]
        and ver1["pushes"] == ver2["pushes"]
        and ver1["solved"] == ver2["solved"]
    )
    py_match = (
        py_state_sha == state_sha1
        and py_ver["moves"] == ver1["moves"]
        and py_ver["pushes"] == ver1["pushes"]
        and py_ver["solved"] == ver1["solved"]
    )
    assert double_run_ok, f"Double-run mismatch on {level_id}/{variant}"
    assert py_match, f"C++ vs Python replay mismatch on {level_id}/{variant}"

    det_payload = json.dumps(
        {
            "game_id": GAME_ID,
            "commit_sha": FULL_COMMIT_SHA,
            "level_id": level_id,
            "actions_sha256": actions_sha1,
            "state_sha256": state_sha1,
            "moves": ver1["moves"],
            "pushes": ver1["pushes"],
            "solved": ver1["solved"],
        },
        sort_keys=True,
    )
    det_hash = sha256_prefixed(det_payload)
    solved = bool(ver1["solved"])

    exact_opt = bool(solved and variant == "tas_opt")
    if bfs_opt_moves is not None and solved and variant == "tas_opt":
        assert ver1["moves"] == bfs_opt_moves, (
            f"A* moves {ver1['moves']} != BFS optimal {bfs_opt_moves} on {level_id}"
        )

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": 0,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": actions_list,
        "final_score": ver1["moves"],
        "frames_or_moves": ver1["moves"],
        "metric_label": "moves_to_solve",
        "higher_is_better": False,
        "determinism_hash": det_hash,
        "actions_sha256": actions_sha1,
        "state_sha256": state_sha1,
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"vittorioromeo/sokoban-rs-cpp ({COMMIT_SHA}, MIT); "
            f"difficulty={difficulty}, source={source}, variant={variant}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit": FULL_COMMIT_SHA,
            "upstream_source": source,
            "difficulty": difficulty,
            "map_sha256": sha256_prefixed(board_text),
            "state_sha256": state_sha1,
            "width": 8,
            "height": 8,
            "boxes": ver1["total_boxes"],
            "solved": solved,
            "moves": ver1["moves"],
            "pushes": ver1["pushes"],
            "invalid_moves": ver1["invalid_moves"],
            "boxes_on_goal": ver1["boxes_on_goal"],
            "total_boxes": ver1["total_boxes"],
            "exact_optimal": exact_opt,
            "bfs_optimal_moves": bfs_opt_moves,
            "expanded_nodes": solve_res["expanded"],
            "solve_ms": solve_res["solve_ms"],
            "double_run_hash_match": double_run_ok,
            "cpp_python_replay_match": py_match,
            "action_encoding": "canonical Sokoban moves: u/d/l/r (walk), U/D/L/R (push)",
        },
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--binary", required=True, help="Path to compiled harness binary")
    ap.add_argument("--out-dir", required=True, help="Output directory for replay JSON files")
    ap.add_argument("--max-nodes", type=int, default=4000000)
    ap.add_argument("--bfs-max-nodes", type=int, default=1500000)
    args = ap.parse_args()

    binary = Path(args.binary)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary = []
    for spec in CURATED_LEVELS:
        level_id = spec["level_id"]
        board_text = spec["map"] or run_harness(binary, ["dump-default"])

        # Solve greedy baseline and exact optimal A*
        greedy_res = json.loads(run_harness(binary, ["solve-greedy", str(args.max_nodes)], board_text + "\n"))
        astar_res = json.loads(run_harness(binary, ["solve-astar", str(args.max_nodes)], board_text + "\n"))

        # Optional exact BFS cross-check
        bfs_res = json.loads(run_harness(binary, ["solve-bfs", str(args.bfs_max_nodes)], board_text + "\n"))
        bfs_opt = int(bfs_res["moves"]) if bfs_res.get("solved") else None

        row = {
            "level_id": level_id,
            "difficulty": spec["difficulty"],
            "bfs_opt_moves": bfs_opt,
            "bfs_expanded": bfs_res.get("expanded"),
        }

        for variant, agent_id, sres in [
            ("baseline", "baseline_greedy_weighted_h12", greedy_res),
            ("tas_opt", "tas_astar_exact_opt", astar_res),
        ]:
            if not sres.get("solved"):
                row[variant] = {"solved": False, "expanded": sres.get("expanded"), "solve_ms": sres.get("solve_ms")}
                continue
            acts = sres["actions"]
            ver1 = json.loads(run_harness(binary, ["verify", acts], board_text + "\n"))
            ver2 = json.loads(run_harness(binary, ["verify", acts], board_text + "\n"))
            py_ver = py_replay(board_text, ver1["canonical_actions"])
            rec = make_replay_record(
                level_id=level_id,
                difficulty=spec["difficulty"],
                source=spec["source"],
                board_text=board_text,
                variant=variant,
                agent_id=agent_id,
                solve_res=sres,
                ver1=ver1,
                ver2=ver2,
                py_ver=py_ver,
                bfs_opt_moves=bfs_opt,
                verified_at=verified_at,
            )
            out_path = out_dir / f"{GAME_ID}_{level_id}_{variant}.json"
            out_path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            row[variant] = {
                "file": out_path.name,
                "solved": rec["extra"]["solved"],
                "moves": rec["extra"]["moves"],
                "pushes": rec["extra"]["pushes"],
                "expanded": sres["expanded"],
                "solve_ms": sres["solve_ms"],
                "determinism_hash": rec["determinism_hash"],
                "actions_sha256": rec["actions_sha256"],
                "state_sha256": rec["state_sha256"],
            }
        summary.append(row)

    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
