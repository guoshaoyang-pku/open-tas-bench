#!/usr/bin/env python3
"""Run and double-verify ext_cpp_sokoban_amanekai on pro5kvrdma2 (CPU-only)."""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ADAPTER_DIR = Path(__file__).resolve().parent
REPO_ROOT = ADAPTER_DIR.parent.parent.parent
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

GAME_ID = "ext_cpp_sokoban_amanekai"
UPSTREAM_REPO = "https://github.com/AmaneKai/sokoban-solver"
UPSTREAM_COMMIT = "3259709e92481386f7f5cba99cb5350255b400ce"
SHORT_COMMIT = UPSTREAM_COMMIT[:12]

REMOTE_HOST = "pro5kvrdma2"
REMOTE_WORK = "/dev/shm/sokoban_amanekai_work"
BASELINE_NODE_LIMIT = 20000

DIRS = {
    "u": (-1, 0),
    "d": (1, 0),
    "l": (0, -1),
    "r": (0, 1),
}


def sha256_prefixed(data: str | bytes) -> str:
    raw = data.encode("utf-8") if isinstance(data, str) else data
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def parse_board(rows: list[str]):
    h = len(rows)
    w = max(len(r) for r in rows)
    walls = set()
    goals = set()
    boxes = set()
    player = None
    for r, row in enumerate(rows):
        for c in range(w):
            ch = row[c] if c < len(row) else "#"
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
    assert player is not None
    assert len(boxes) == len(goals) and len(boxes) > 0
    return w, h, walls, goals, player, boxes


def replay_python(rows: list[str], actions_str: str):
    w, h, walls, goals, player, boxes = parse_board(rows)
    boxes = set(boxes)
    pushes = 0
    canonical_actions: list[str] = []
    trace_steps: list[dict] = []

    for i, ch in enumerate(actions_str):
        lc = ch.lower()
        if lc not in DIRS:
            raise ValueError(f"Invalid action char at {i}: {ch!r}")
        dr, dc = DIRS[lc]
        nr, nc = player[0] + dr, player[1] + dc
        if not (0 <= nr < h and 0 <= nc < w) or (nr, nc) in walls:
            raise ValueError(f"Illegal walk at step {i} ({ch}): {(nr, nc)}")
        pushed = False
        if (nr, nc) in boxes:
            br, bc = nr + dr, nc + dc
            if not (0 <= br < h and 0 <= bc < w) or (br, bc) in walls or (br, bc) in boxes:
                raise ValueError(f"Illegal push at step {i} ({ch}): {(br, bc)}")
            boxes.remove((nr, nc))
            boxes.add((br, bc))
            pushes += 1
            pushed = True
            canonical_actions.append(lc.upper())
        else:
            canonical_actions.append(lc)
        player = (nr, nc)
        trace_steps.append({
            "step": i + 1,
            "action": canonical_actions[-1],
            "player": [player[0], player[1]],
            "pushed": pushed,
        })

    boxes_on_goal = sum(1 for b in boxes if b in goals)
    solved = (boxes_on_goal == len(goals))
    sorted_boxes = sorted([r * w + c for r, c in boxes])
    final_player_idx = player[0] * w + player[1]

    map_text = "\n".join(rows) + "\n"
    map_sha256 = sha256_prefixed(map_text)

    state_payload = json.dumps({
        "width": w,
        "height": h,
        "map_sha256": map_sha256,
        "final_player": final_player_idx,
        "final_boxes": sorted_boxes,
        "boxes_on_goal": boxes_on_goal,
        "total_boxes": len(goals),
        "solved": solved,
        "moves": len(canonical_actions),
        "pushes": pushes,
    }, separators=(",", ":"), sort_keys=True)
    state_sha256 = sha256_prefixed(state_payload)

    det_payload = json.dumps({
        "width": w,
        "height": h,
        "map_sha256": map_sha256,
        "initial_player": parse_board(rows)[4][0] * w + parse_board(rows)[4][1],
        "initial_boxes": sorted([r * w + c for r, c in parse_board(rows)[5]]),
        "steps": trace_steps,
        "final_player": final_player_idx,
        "final_boxes": sorted_boxes,
        "solved": solved,
        "moves": len(canonical_actions),
        "pushes": pushes,
        "boxes_on_goal": boxes_on_goal,
    }, separators=(",", ":"), sort_keys=True)
    determinism_hash = sha256_prefixed(det_payload)
    actions_sha256 = sha256_prefixed(json.dumps(canonical_actions, separators=(",", ":")))

    return {
        "width": w,
        "height": h,
        "map_sha256": map_sha256,
        "actions": canonical_actions,
        "moves": len(canonical_actions),
        "pushes": pushes,
        "boxes_on_goal": boxes_on_goal,
        "total_boxes": len(goals),
        "final_player": final_player_idx,
        "final_boxes": sorted_boxes,
        "solved": solved,
        "determinism_hash": determinism_hash,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    }


def ssh_cmd(cmd: str, stdin_text: str | None = None) -> str:
    res = subprocess.run(
        ["ssh", REMOTE_HOST, cmd],
        input=stdin_text,
        text=True,
        capture_output=True,
        check=True,
    )
    return res.stdout


def build_remote():
    print(f"[build] Syncing driver.cpp and compiling on {REMOTE_HOST}...")
    driver_src = (ADAPTER_DIR / "driver.cpp").read_text(encoding="utf-8")
    ssh_cmd(f"mkdir -p {REMOTE_WORK}/build && cat > {REMOTE_WORK}/build/driver.cpp", driver_src)

    # Targeted deterministic single-thread shim on solvers/classic/src/solver.c
    build_script = f"""
set -euo pipefail
cd {REMOTE_WORK}
mkdir -p build/classic_1t/src build/classic_1t/include
cp upstream/solvers/classic/include/solver.h build/classic_1t/include/
cp upstream/solvers/classic/src/main.c build/classic_1t/src/
sed 's/#define NUM_THREADS 8/#define NUM_THREADS 1/' upstream/solvers/classic/src/solver.c > build/classic_1t/src/solver.c
cd build/classic_1t
nice -n 10 gcc -O3 -Wall -Wextra -Iinclude -pthread -c src/solver.c -o solver.o
nice -n 10 gcc -O3 -Wall -Wextra -Iinclude -pthread -c src/main.c -o main.o
nice -n 10 gcc -O3 -Wall -Wextra -Iinclude -pthread -o {REMOTE_WORK}/build/sokosolve_1t solver.o main.o
cd {REMOTE_WORK}/build
nice -n 10 g++ -O2 -std=c++20 -Wall -Wextra -o driver driver.cpp
echo BUILD_OK
"""
    out = ssh_cmd(build_script)
    assert "BUILD_OK" in out, out
    print("[build] Remote build succeeded (sokosolve_1t + driver).")


def run_remote_once(level_text: str, policy: str) -> dict:
    if policy == "baseline_bfs":
        out = ssh_cmd(
            f"nice -n 10 {REMOTE_WORK}/build/driver --mode baseline_bfs --node-limit {BASELINE_NODE_LIMIT}",
            level_text,
        ).strip()
        return json.loads(out)
    elif policy == "tas_classic":
        out = ssh_cmd(f"nice -n 10 {REMOTE_WORK}/build/sokosolve_1t", level_text)
        lines = out.splitlines()
        solve_ms = float(lines[0].strip()) if lines else 0.0
        moves_str = lines[1].strip() if len(lines) > 1 else ""
        return {
            "solve_ms": solve_ms,
            "actions": moves_str,
            "expanded_nodes": None,
        }
    else:
        raise ValueError(f"Unknown policy: {policy}")


def verify_cpp_replay(level_text: str, actions_str: str) -> dict:
    out = ssh_cmd(
        f"nice -n 10 {REMOTE_WORK}/build/driver --mode replay --actions '{actions_str}'",
        level_text,
    ).strip()
    return json.loads(out)


def main():
    build_remote()
    levels = json.loads((ADAPTER_DIR / "levels.json").read_text(encoding="utf-8"))
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_rows = []
    for lv in levels:
        level_id = lv["level_id"]
        difficulty = lv["difficulty"]
        rows = lv["rows"]
        level_text = "\n".join(rows) + "\n"

        for policy, variant, agent_id in [
            ("baseline_bfs", "baseline", "baseline_bfs_no_prune"),
            ("tas_classic", "tas_classic", "tas_classic_solver_1t"),
        ]:
            # Run 1
            r1 = run_remote_once(level_text, policy)
            p1 = replay_python(rows, r1["actions"])
            c1 = verify_cpp_replay(level_text, r1["actions"])
            assert c1["valid"] is True
            assert c1["moves"] == p1["moves"]
            assert c1["pushes"] == p1["pushes"]
            assert c1["boxes_on_goal"] == p1["boxes_on_goal"]
            assert c1["solved"] == p1["solved"]
            assert c1["final_player"] == p1["final_player"]
            assert c1["final_boxes"] == p1["final_boxes"]

            # Run 2 (double-run determinism check)
            r2 = run_remote_once(level_text, policy)
            p2 = replay_python(rows, r2["actions"])

            assert p1["determinism_hash"] == p2["determinism_hash"], (
                f"determinism_hash mismatch on {level_id}/{variant}"
            )
            assert p1["actions_sha256"] == p2["actions_sha256"], (
                f"actions_sha256 mismatch on {level_id}/{variant}"
            )
            assert p1["state_sha256"] == p2["state_sha256"], (
                f"state_sha256 mismatch on {level_id}/{variant}"
            )

            solved_flag = bool(p1["solved"])
            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": SHORT_COMMIT,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": 1,
                "actions": p1["actions"],
                "final_score": p1["moves"],
                "frames_or_moves": p1["moves"],
                "metric_label": "moves_to_solve",
                "higher_is_better": False,
                "solved": solved_flag,
                "determinism_hash": p1["determinism_hash"],
                "actions_sha256": p1["actions_sha256"],
                "state_sha256": p1["state_sha256"],
                "agent_id": agent_id,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"AmaneKai/sokoban-solver ({SHORT_COMMIT}, MIT); "
                    f"headless solvers/classic single-thread deterministic shim; "
                    f"level={level_id} ({difficulty}), variant={variant}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": "MIT",
                    "solver_target": "solvers/classic (NUM_THREADS=1 shim)" if policy == "tas_classic" else "driver.cpp bounded plain BFS",
                    "difficulty": difficulty,
                    "map_sha256": p1["map_sha256"],
                    "width": p1["width"],
                    "height": p1["height"],
                    "boxes": p1["total_boxes"],
                    "solved": solved_flag,
                    "moves": p1["moves"],
                    "pushes": p1["pushes"],
                    "boxes_on_goal": p1["boxes_on_goal"],
                    "total_boxes": p1["total_boxes"],
                    "expanded_nodes": r1.get("expanded_nodes"),
                    "solve_ms": round(float(r1.get("solve_ms", 0.0)), 3),
                    "node_limit": BASELINE_NODE_LIMIT if policy == "baseline_bfs" else None,
                    "double_run_hash_match": True,
                    "cpp_python_replay_match": True,
                    "action_encoding": "canonical Sokoban moves: u/d/l/r (walk), U/D/L/R (push)",
                },
            }

            out_name = f"{GAME_ID}_{level_id}_{variant}.json"
            out_path = RUNS_DIR / out_name
            out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            summary_rows.append((
                out_name, level_id, difficulty, agent_id, solved_flag,
                p1["moves"], p1["pushes"], p1["boxes_on_goal"], p1["total_boxes"],
                round(float(r1.get("solve_ms", 0.0)), 3),
                p1["determinism_hash"], p1["actions_sha256"], p1["state_sha256"],
            ))
            print(
                f"[ok] {out_name}: solved={solved_flag} moves={p1['moves']} "
                f"pushes={p1['pushes']} boxes={p1['boxes_on_goal']}/{p1['total_boxes']} "
                f"ms={round(float(r1.get('solve_ms', 0.0)), 3)}"
            )

    print(f"\nDONE: wrote {len(summary_rows)} verified replay JSONs.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
