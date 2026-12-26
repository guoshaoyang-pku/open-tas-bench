#!/usr/bin/env python3
"""Run and double-verify the ext_cpp_sokoboy adapter (celicom11/SokoBoy)."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

GAME_ID = "ext_cpp_sokoboy"
UPSTREAM_REPO = "https://github.com/celicom11/SokoBoy"
UPSTREAM_COMMIT_FULL = "9114a3737a7012792646fb063f994918b05fbaae"
UPSTREAM_COMMIT_SHORT = UPSTREAM_COMMIT_FULL[:7]
UPSTREAM_LICENSE = "MIT"

DIRS = {
    "U": (-1, 0),
    "D": (1, 0),
    "L": (0, -1),
    "R": (0, 1),
}

LEVELS = [
    {
        "level_id": "easy_zone26_14",
        "difficulty": "easy",
        "filename": "Zone26_14.xsb",
        "source": "upstream:Puzzles/Zone26_14.xsb",
    },
    {
        "level_id": "easy_ionic40",
        "difficulty": "easy",
        "filename": "IonicCatalistsXX_40.xsb",
        "source": "upstream:Puzzles/IonicCatalistsXX_40.xsb",
    },
    {
        "level_id": "medium_murase45",
        "difficulty": "medium",
        "filename": "yoshio-murase_45.xsb",
        "source": "upstream:Puzzles/yoshio-murase_45.xsb",
    },
    {
        "level_id": "medium_zone26_63",
        "difficulty": "medium",
        "filename": "Zone26_63.xsb",
        "source": "upstream:Puzzles/Zone26_63.xsb",
    },
    {
        "level_id": "hard_zone26_62",
        "difficulty": "hard",
        "filename": "Zone26_62.xsb",
        "source": "upstream:Puzzles/Zone26_62.xsb",
    },
    {
        "level_id": "hard_ionic79",
        "difficulty": "hard",
        "filename": "IonicCatalists_79.xsb",
        "source": "upstream:Puzzles/IonicCatalists_79.xsb",
    },
    {
        "level_id": "expert_dve_dorogi71",
        "difficulty": "expert",
        "filename": "grigr2001_Dve_dorogi_71.xsb",
        "source": "upstream:Puzzles/grigr2001_Dve_dorogi_71.xsb",
    },
    {
        "level_id": "expert_cheburek12",
        "difficulty": "expert",
        "filename": "grigr2001_Cheburek_12.xsb",
        "source": "upstream:Puzzles/grigr2001_Cheburek_12.xsb",
    },
]

SOLVERS = [
    {
        "variant": "baseline",
        "cli_solver": "baseline_greedy",
        "agent_id": "baseline_greedy_manhattan",
        "node_cap": 2500,
        "rsm_depth": 1,
    },
    {
        "variant": "astar",
        "cli_solver": "astar",
        "agent_id": "sokoboy_astar_picorral_hungarian",
        "node_cap": 50000,
        "rsm_depth": 1,
    },
]


def sha256_prefixed(payload: bytes) -> str:
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def python_replay_xsb(init_board: str, actions: list[str]) -> tuple[bool, int, str]:
    """Independently verify every U/L/D/R step against the normalized XSB board."""
    rows = [list(line) for line in init_board.splitlines()]
    h = len(rows)
    w = len(rows[0]) if h else 0
    walls = set()
    goals = set()
    boxes = set()
    player = None
    for r in range(h):
        for c in range(len(rows[r])):
            ch = rows[r][c]
            if ch == "#":
                walls.add((r, c))
            elif ch == ".":
                goals.add((r, c))
            elif ch == "$":
                boxes.add((r, c))
            elif ch == "*":
                goals.add((r, c))
                boxes.add((r, c))
            elif ch == "@":
                player = (r, c)
            elif ch == "+":
                goals.add((r, c))
                player = (r, c)
    if player is None:
        raise ValueError("No player found in init_board")

    pushes = 0
    for act in actions:
        if act not in DIRS:
            raise ValueError(f"Invalid action: {act!r}")
        dr, dc = DIRS[act]
        nr, nc = player[0] + dr, player[1] + dc
        if (nr, nc) in walls or not (0 <= nr < h and 0 <= nc < w):
            raise ValueError(f"Wall/OOB move {act} from {player} to {(nr, nc)}")
        if (nr, nc) in boxes:
            br, bc = nr + dr, nc + dc
            if (br, bc) in walls or (br, bc) in boxes or not (0 <= br < h and 0 <= bc < w):
                raise ValueError(f"Illegal push {act} from {player} box {(nr, nc)} -> {(br, bc)}")
            boxes.remove((nr, nc))
            boxes.add((br, bc))
            pushes += 1
        player = (nr, nc)

    out_lines = []
    for r in range(h):
        chars = []
        for c in range(w):
            p = (r, c)
            if p == player:
                chars.append("+" if p in goals else "@")
            elif p in boxes:
                chars.append("*" if p in goals else "$")
            elif p in goals:
                chars.append(".")
            elif p in walls:
                chars.append("#")
            else:
                chars.append(" ")
        out_lines.append("".join(chars))
    final_board = "\n".join(out_lines)
    solved = (boxes == goals)
    return solved, pushes, final_board


def invoke_harness(bin_path: str, puzzle_path: str, cli_solver: str, node_cap: int, rsm_depth: int) -> dict:
    cmd = [
        bin_path,
        "--puzzle",
        puzzle_path,
        "--solver",
        cli_solver,
        "--node-cap",
        str(node_cap),
        "--rsm-depth",
        str(rsm_depth),
    ]
    out = subprocess.check_output(cmd, text=True)
    line = out.strip().splitlines()[-1]
    return json.loads(line)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--bin", required=True, help="Path to compiled harness_bin")
    parser.add_argument("--levels-dir", required=True, help="Directory with curated .xsb files")
    parser.add_argument("--out-dir", required=True, help="Directory to write replay JSON files")
    args = parser.parse_args()

    levels_dir = Path(args.levels_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary = []
    for lvl in LEVELS:
        level_id = lvl["level_id"]
        puzzle_path = levels_dir / lvl["filename"]
        if not puzzle_path.exists():
            raise FileNotFoundError(f"Missing level file: {puzzle_path}")
        raw_xsb = puzzle_path.read_text(encoding="utf-8")
        board_sha = sha256_prefixed(raw_xsb.encode("utf-8"))

        for s_cfg in SOLVERS:
            r1 = invoke_harness(args.bin, str(puzzle_path), s_cfg["cli_solver"], s_cfg["node_cap"], s_cfg["rsm_depth"])
            r2 = invoke_harness(args.bin, str(puzzle_path), s_cfg["cli_solver"], s_cfg["node_cap"], s_cfg["rsm_depth"])

            for field in ("solved", "pushes", "moves", "actions", "expanded_nodes", "final_board", "termination_reason"):
                if r1[field] != r2[field]:
                    raise RuntimeError(f"Non-determinism on {level_id}/{s_cfg['variant']} field={field}")

            actions = list(r1["actions"])
            py_solved, py_pushes, py_final = python_replay_xsb(r1["init_board"], actions)
            if py_solved != bool(r1["solved"]):
                raise RuntimeError(f"Python solved mismatch on {level_id}/{s_cfg['variant']}: py={py_solved} cpp={r1['solved']}")
            if py_pushes != int(r1["pushes"]):
                raise RuntimeError(f"Python pushes mismatch on {level_id}/{s_cfg['variant']}: py={py_pushes} cpp={r1['pushes']}")
            if py_final != r1["final_board"]:
                raise RuntimeError(f"Python final_board mismatch on {level_id}/{s_cfg['variant']}")

            actions_sha = sha256_prefixed(json.dumps(actions, separators=(",", ":")).encode("utf-8"))
            state_payload = json.dumps(
                {
                    "game_id": GAME_ID,
                    "level_id": level_id,
                    "init_board": r1["init_board"],
                    "final_board": r1["final_board"],
                    "solved": bool(r1["solved"]),
                    "pushes": int(r1["pushes"]),
                    "moves": int(r1["moves"]),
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
                    "solved": bool(r1["solved"]),
                    "pushes": int(r1["pushes"]),
                    "moves": int(r1["moves"]),
                },
                sort_keys=True,
                separators=(",", ":"),
            ).encode("utf-8")
            det_hash = sha256_prefixed(det_payload)

            final_score = int(r1["pushes"]) if r1["solved"] else 9999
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
                "metric_label": "pushes_to_solve",
                "higher_is_better": False,
                "determinism_hash": det_hash,
                "actions_sha256": actions_sha,
                "state_sha256": state_sha,
                "agent_id": s_cfg["agent_id"],
                "verified_at": now_iso,
                "verified_double_run": True,
                "solved": bool(r1["solved"]),
                "notes": (
                    f"celicom11/SokoBoy ({UPSTREAM_COMMIT_SHORT}, {UPSTREAM_LICENSE}); "
                    f"difficulty={lvl['difficulty']}, source={lvl['source']}, "
                    f"variant={s_cfg['variant']}, term={r1['termination_reason']}. "
                    f"Windows-only <io.h>/MSVC compat shimmed cleanly via include_shim/ "
                    f"without editing upstream solver logic."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT_FULL,
                    "upstream_license": UPSTREAM_LICENSE,
                    "upstream_source": lvl["source"],
                    "difficulty": lvl["difficulty"],
                    "board_sha256": board_sha,
                    "state_sha256": state_sha,
                    "init_board": r1["init_board"],
                    "final_board": r1["final_board"],
                    "solved": bool(r1["solved"]),
                    "pushes": int(r1["pushes"]),
                    "moves": int(r1["moves"]),
                    "width": int(r1["width"]),
                    "height": int(r1["height"]),
                    "boxes": int(r1["boxes"]),
                    "free_cells": int(r1["free_cells"]),
                    "stages_in_path": int(r1["stages_in_path"]),
                    "expanded_nodes": int(r1["expanded_nodes"]),
                    "node_cap": int(s_cfg["node_cap"]),
                    "rsm_depth": int(s_cfg["rsm_depth"]),
                    "solve_ms": float(r1["solve_ms"]),
                    "termination_reason": r1["termination_reason"],
                    "python_replay_verified": True,
                },
            }
            out_name = f"{GAME_ID}_{level_id}_{s_cfg['variant']}.json"
            out_path = out_dir / out_name
            out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            summary.append(
                {
                    "file": out_name,
                    "level_id": level_id,
                    "difficulty": lvl["difficulty"],
                    "variant": s_cfg["variant"],
                    "boxes": int(r1["boxes"]),
                    "dims": f"{r1['width']}x{r1['height']}",
                    "free_cells": int(r1["free_cells"]),
                    "solved": bool(r1["solved"]),
                    "pushes": int(r1["pushes"]),
                    "moves": int(r1["moves"]),
                    "expanded_nodes": int(r1["expanded_nodes"]),
                    "solve_ms": round(float(r1["solve_ms"]), 2),
                    "termination_reason": r1["termination_reason"],
                    "determinism_hash": det_hash,
                    "actions_sha256": actions_sha,
                    "state_sha256": state_sha,
                }
            )

    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
