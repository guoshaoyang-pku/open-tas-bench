#!/usr/bin/env python3
"""Run and double-run verify ext_cpp_sanguillao_sokoban (8 levels x 2 agents = 16 runs)."""
import argparse
import datetime
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path

UPSTREAM_REPO = "https://github.com/SanGuillao/SokobanSolver"
UPSTREAM_COMMIT = "0647de30be7d997ffda509c7acf0e409077b3729"
SHORT_COMMIT = "0647de30be7d"
GAME_ID = "ext_cpp_sanguillao_sokoban"

LEVELS = [
    {
        "level_id": "easy_line_5x7_1box",
        "difficulty": "easy",
        "source": "curated:easy_line_1box",
        "board": [
            "OOOOOOO",
            "O     O",
            "O R BSO",
            "O     O",
            "OOOOOOO",
        ],
        "baseline_max_depth": 40,
        "baseline_max_expansions": 8000,
        "tas_max_expansions": 200000,
    },
    {
        "level_id": "easy_corner_6x7_2box",
        "difficulty": "easy",
        "source": "curated:easy_corner_2box",
        "board": [
            "OOOOOOO",
            "O  S  O",
            "O  B  O",
            "O RB  O",
            "O   S O",
            "OOOOOOO",
        ],
        "baseline_max_depth": 50,
        "baseline_max_expansions": 15000,
        "tas_max_expansions": 200000,
    },
    {
        "level_id": "upstream_default_7x8_2box",
        "difficulty": "medium",
        "source": "upstream:Puzzles.txt",
        "board": [
            "OOOOOOOO",
            "O   OR O",
            "O    B O",
            "O   O  O",
            "OOOOOBSO",
            "OOOOO SO",
            "OOOOOOOO",
        ],
        "baseline_max_depth": 60,
        "baseline_max_expansions": 20000,
        "tas_max_expansions": 300000,
    },
    {
        "level_id": "medium_alcove_7x7_2box",
        "difficulty": "medium",
        "source": "curated:medium_alcove_2box",
        "board": [
            "OOOOOOO",
            "O S   O",
            "O   O O",
            "O B R O",
            "O O B O",
            "O   S O",
            "OOOOOOO",
        ],
        "baseline_max_depth": 60,
        "baseline_max_expansions": 20000,
        "tas_max_expansions": 300000,
    },
    {
        "level_id": "medium_pillar_7x8_2box",
        "difficulty": "medium",
        "source": "curated:medium_pillar_2box",
        "board": [
            "OOOOOOOO",
            "O  S   O",
            "O  OO  O",
            "O  BR  O",
            "O   B  O",
            "O   S  O",
            "OOOOOOOO",
        ],
        "baseline_max_depth": 60,
        "baseline_max_expansions": 20000,
        "tas_max_expansions": 400000,
    },
    {
        "level_id": "hard_gate_7x8_3box",
        "difficulty": "hard",
        "source": "curated:hard_gate_3box",
        "board": [
            "OOOOOOOO",
            "O S  S O",
            "O  B   O",
            "O  B R O",
            "O  B O O",
            "O    S O",
            "OOOOOOOO",
        ],
        "baseline_max_depth": 60,
        "baseline_max_expansions": 20000,
        "tas_max_expansions": 800000,
    },
    {
        "level_id": "hard_switchback_8x8_3box",
        "difficulty": "hard",
        "source": "curated:hard_switchback_3box",
        "board": [
            "OOOOOOOO",
            "O S  S O",
            "O  O   O",
            "O B  B O",
            "O   R  O",
            "O O B  O",
            "O    S O",
            "OOOOOOOO",
        ],
        "baseline_max_depth": 60,
        "baseline_max_expansions": 20000,
        "tas_max_expansions": 1200000,
    },
    {
        "level_id": "very_hard_vault_8x9_4box",
        "difficulty": "very_hard",
        "source": "curated:very_hard_vault_4box",
        "board": [
            "OOOOOOOOO",
            "O S   S O",
            "O  O O  O",
            "O B   B O",
            "O   R   O",
            "O B   B O",
            "O S   S O",
            "OOOOOOOOO",
        ],
        "baseline_max_depth": 60,
        "baseline_max_expansions": 20000,
        "tas_max_expansions": 1500000,
    },
]


def sha256_prefixed(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def python_replay_verify(board_lines, actions):
    """Independent Python Sokoban replay matching upstream O/R/B/S/' ' rules."""
    rows = len(board_lines)
    cols = len(board_lines[0])
    grid = [list(r) for r in board_lines]
    storages = set()
    rr = rc = -1
    for r in range(rows):
        for c in range(cols):
            if grid[r][c] == "S":
                storages.add((r, c))
            elif grid[r][c] == "R":
                rr, rc = r, c
    assert rr >= 0, "Missing robot R"

    deltas = {
        "r": (0, 1, False),
        "R": (0, 1, True),
        "u": (-1, 0, False),
        "U": (-1, 0, True),
        "l": (0, -1, False),
        "L": (0, -1, True),
        "d": (1, 0, False),
        "D": (1, 0, True),
    }

    pushes = 0
    for idx, act in enumerate(actions):
        dr, dc, expect_push = deltas[act]
        nr, nc = rr + dr, rc + dc
        cell = grid[nr][nc]
        if cell == "O":
            raise AssertionError(f"Walked into wall at idx={idx} act={act}")
        if cell == "B":
            if not expect_push:
                raise AssertionError(f"Expected walk but hit box at idx={idx} act={act}")
            br, bc = nr + dr, nc + dc
            if grid[br][bc] in ("O", "B"):
                raise AssertionError(f"Illegal box push at idx={idx} act={act}")
            grid[br][bc] = "B"
            grid[nr][nc] = "R"
            grid[rr][rc] = "S" if (rr, rc) in storages else " "
            rr, rc = nr, nc
            pushes += 1
        else:
            if expect_push:
                raise AssertionError(f"Expected push but empty/storage at idx={idx} act={act}")
            grid[nr][nc] = "R"
            grid[rr][rc] = "S" if (rr, rc) in storages else " "
            rr, rc = nr, nc

    # Restore S on any empty storage cell (matches PutSBack)
    for sr, sc in storages:
        if grid[sr][sc] == " ":
            grid[sr][sc] = "S"

    final_board = ["".join(row) for row in grid]
    solved = all(grid[sr][sc] == "B" for sr, sc in storages)
    return solved, pushes, final_board


def run_cmd(binary, args):
    proc = subprocess.run([binary] + args, capture_output=True, text=True, check=True)
    return json.loads(proc.stdout.strip())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", required=True)
    parser.add_argument("--out-dir", required=True)
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    results = []
    with tempfile.TemporaryDirectory() as td:
        for lv in LEVELS:
            map_path = os.path.join(td, f"{lv['level_id']}.txt")
            map_text = "\n".join(lv["board"]) + "\n"
            with open(map_path, "w", encoding="utf-8") as f:
                f.write(map_text)

            map_hash = sha256_prefixed(map_text)
            rows = len(lv["board"])
            cols = len(lv["board"][0])
            boxes = sum(r.count("B") for r in lv["board"])
            storages = sum(r.count("S") for r in lv["board"])
            assert boxes == storages and boxes > 0, f"Bad box/storage count on {lv['level_id']}"

            variants = [
                (
                    "baseline",
                    "baseline_dfs_bounded",
                    ["--cmd", "solve-baseline", "--map", map_path,
                     "--max-depth", str(lv["baseline_max_depth"]),
                     "--max-expansions", str(lv["baseline_max_expansions"])],
                ),
                (
                    "tas_solver",
                    "tas_astar_optimal",
                    ["--cmd", "solve-tas", "--map", map_path,
                     "--max-expansions", str(lv["tas_max_expansions"])],
                ),
            ]

            for variant_key, agent_id, cmd_args in variants:
                # Double-run verification
                r1 = run_cmd(args.binary, cmd_args)
                r2 = run_cmd(args.binary, cmd_args)
                assert r1 == r2, f"Non-deterministic solver output on {lv['level_id']} {agent_id}"

                acts_list = r1["actions"]
                acts_str = "".join(acts_list)

                # Replay through upstream C++ Move*/PutSBack/CheckIfEnd
                v_cpp = run_cmd(args.binary, ["--cmd", "verify", "--map", map_path, "--actions", acts_str])
                assert v_cpp["solved"] == r1["solved"]
                assert v_cpp["moves"] == r1["moves"]
                assert v_cpp["pushes"] == r1["pushes"]
                assert v_cpp["final_board"] == r1["final_board"]

                # Cross-check independent Python simulator
                py_solved, py_pushes, py_board = python_replay_verify(lv["board"], acts_list)
                assert py_solved == r1["solved"], f"Python solved mismatch on {lv['level_id']} {agent_id}"
                assert py_pushes == r1["pushes"], f"Python pushes mismatch on {lv['level_id']} {agent_id}"
                assert py_board == r1["final_board"], f"Python board mismatch on {lv['level_id']} {agent_id}"

                state_text = "\n".join(r1["final_board"])
                actions_hash = sha256_prefixed(json.dumps(acts_list, separators=(",", ":")))
                state_hash = sha256_prefixed(state_text)
                det_hash = sha256_prefixed(f"{GAME_ID}|{SHORT_COMMIT}|{lv['level_id']}|{agent_id}|{actions_hash}|{state_hash}|{r1['solved']}")

                solved = bool(r1["solved"])
                moves = int(r1["moves"])

                record = {
                    "schema_version": "1.0",
                    "game_id": GAME_ID,
                    "commit_sha": SHORT_COMMIT,
                    "level_id": lv["level_id"],
                    "rng_seed": 0,
                    "tick_rate_hz": 1,
                    "actions": acts_list,
                    "final_score": moves if solved else 9999,
                    "frames_or_moves": moves,
                    "metric_label": "moves_to_solve",
                    "higher_is_better": False,
                    "solved": solved,
                    "determinism_hash": det_hash,
                    "actions_sha256": actions_hash,
                    "state_sha256": state_hash,
                    "agent_id": agent_id,
                    "verified_at": now,
                    "verified_double_run": True,
                    "notes": f"SanGuillao/SokobanSolver ({SHORT_COMMIT}, Unspecified license); difficulty={lv['difficulty']}, source={lv['source']}, variant={variant_key}.",
                    "extra": {
                        "upstream_repo": UPSTREAM_REPO,
                        "upstream_commit": UPSTREAM_COMMIT,
                        "upstream_license": "Unspecified",
                        "upstream_source": lv["source"],
                        "difficulty": lv["difficulty"],
                        "map_sha256": map_hash,
                        "state_sha256": state_hash,
                        "width": cols,
                        "height": rows,
                        "boxes": boxes,
                        "solved": solved,
                        "moves": moves,
                        "pushes": int(r1["pushes"]),
                        "expansions": int(r1["expansions"]),
                        "cpp_python_replay_match": True,
                    },
                }

                out_file = out_dir / f"{GAME_ID}_{lv['level_id']}_{variant_key}.json"
                with open(out_file, "w", encoding="utf-8") as f:
                    json.dump(record, f, indent=2)
                    f.write("\n")

                results.append((lv["level_id"], variant_key, solved, moves, r1["pushes"], r1["expansions"]))
                print(f"[OK] {lv['level_id']:26s} | {variant_key:10s} | solved={str(solved):5s} | moves={moves:3d} | pushes={r1['pushes']:2d} | exp={r1['expansions']}")

    solved_b = sum(1 for r in results if r[1] == "baseline" and r[2])
    solved_t = sum(1 for r in results if r[1] == "tas_solver" and r[2])
    print(f"\nTOTAL: {len(results)}/16 verified runs | baseline={solved_b}/8 | tas_solver={solved_t}/8")


if __name__ == "__main__":
    main()
