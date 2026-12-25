#!/usr/bin/env python3
"""Adapter runner & independent deterministic replay verifier for ext_cpp_amanekai_sokoban.

Upstream: https://github.com/AmaneKai/sokoban-solver (MIT license for solver code;
puzzle files in upstream maps/ belong to their respective authors).
"""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

GAME_ID = "ext_cpp_amanekai_sokoban"
COMMIT_SHA = "3259709e"
FULL_COMMIT_SHA = "3259709e92481386f7f5cba99cb5350255b400ce"
TICK_RATE_HZ = 1

# 8 diverse curated Sokoban maps spanning 1..6 boxes and 6 distinct classic collections.
CURATED_LEVELS = [
    ("microban_001", "25-1_Sokoban-Microban-1.txt", "Microban"),
    ("microban_004", "25-4_Sokoban-Microban-4.txt", "Microban"),
    ("microban_011", "25-11_Sokoban-Microban-11.txt", "Microban"),
    ("mini_cosmos_001", "4-1_Sokoban-Mini-Cosmos-1.txt", "Mini-Cosmos"),
    ("micro_cosmos_001", "5-1_Sokoban-Micro-Cosmos-1.txt", "Micro-Cosmos"),
    ("boxxle1_001", "2-1_Sokoban-Boxxle-1-1.txt", "Boxxle-1"),
    ("tbox_001", "100-1_Sokoban-TBox-1.txt", "TBox"),
    ("original_001", "1-1_Sokoban-Original-and-Extra-1.txt", "Original-and-Extra"),
]

DIRS = {
    "u": (0, -1), "U": (0, -1),
    "d": (0, 1),  "D": (0, 1),
    "l": (-1, 0), "L": (-1, 0),
    "r": (1, 0),  "R": (1, 0),
}
CANON_LOWER = {(0, -1): "u", (0, 1): "d", (-1, 0): "l", (1, 0): "r"}
CANON_UPPER = {(0, -1): "U", (0, 1): "D", (-1, 0): "L", (1, 0): "R"}


def parse_map(raw: str) -> dict:
    lines = [
        ln.rstrip("\r")
        for ln in raw.splitlines()
        if any(c in "#@+$*." for c in ln)
    ]
    h = len(lines)
    w = max(len(ln) for ln in lines)
    walls, goals, boxes = set(), set(), set()
    player = None
    for y, ln in enumerate(lines):
        for x in range(w):
            c = ln[x] if x < len(ln) else " "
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
    if player is None:
        raise ValueError("Map missing player (@ or +)")
    return {
        "w": w, "h": h, "walls": walls, "goals": goals,
        "boxes": boxes, "player": player,
        "map_sha256": hashlib.sha256(raw.encode("utf-8")).hexdigest(),
    }


def independent_replay(level: dict, actions: list[str]) -> dict:
    """Clean, independent deterministic Sokoban step simulator + SHA-256 trace hasher."""
    px, py = level["player"]
    boxes = set(level["boxes"])
    walls = level["walls"]
    goals = level["goals"]
    w, h = level["w"], level["h"]

    trace_lines = [
        f"SOKO|{w}x{h}|map={level['map_sha256']}|p={px},{py}|b={sorted(boxes)}"
    ]
    canon_actions: list[str] = []
    pushes = 0
    illegal = False
    illegal_step = -1

    for step, act in enumerate(actions):
        if act not in DIRS:
            illegal = True
            illegal_step = step
            break
        dx, dy = DIRS[act]
        nx, ny = px + dx, py + dy
        if not (0 <= nx < w and 0 <= ny < h) or (nx, ny) in walls:
            illegal = True
            illegal_step = step
            break
        pushed = False
        if (nx, ny) in boxes:
            bx, by = nx + dx, ny + dy
            if not (0 <= bx < w and 0 <= by < h) or (bx, by) in walls or (bx, by) in boxes:
                illegal = True
                illegal_step = step
                break
            boxes.remove((nx, ny))
            boxes.add((bx, by))
            pushed = True
            pushes += 1
        px, py = nx, ny
        sym = CANON_UPPER[(dx, dy)] if pushed else CANON_LOWER[(dx, dy)]
        canon_actions.append(sym)
        trace_lines.append(f"{step+1}:{sym}:p={px},{py}:push={int(pushed)}")

    on_goal = len(boxes & goals)
    total_boxes = len(level["boxes"])
    solved = (not illegal) and (on_goal == total_boxes) and (total_boxes > 0)
    trace_lines.append(
        f"END|solved={int(solved)}|moves={len(canon_actions)}|pushes={pushes}|on_goal={on_goal}/{total_boxes}"
    )
    det_hash = "sha256:" + hashlib.sha256("\n".join(trace_lines).encode("utf-8")).hexdigest()
    act_hash = "sha256:" + hashlib.sha256(
        json.dumps(canon_actions, separators=(",", ":")).encode("utf-8")
    ).hexdigest()

    return {
        "solved": solved,
        "illegal": illegal,
        "illegal_step": illegal_step,
        "moves": len(canon_actions),
        "pushes": pushes,
        "boxes_on_goal": on_goal,
        "total_boxes": total_boxes,
        "actions": canon_actions,
        "determinism_hash": det_hash,
        "actions_sha256": act_hash,
    }


def extract_moves_from_sokosolve(stdout: str) -> tuple[str, str]:
    lines = [ln.strip() for ln in stdout.splitlines() if ln.strip()]
    moves = ""
    ms = ""
    for ln in lines:
        if all(c in "udlrUDLR" for c in ln) and len(ln) > 0:
            moves = ln
        elif not ln.startswith("[") and ln.replace(".", "", 1).isdigit():
            ms = ln
    return moves, ms


def run_suite(repo_dir: Path, harness_bin: Path, out_dir: Path) -> None:
    maps_dir = repo_dir / "maps"
    portfolio_bin = repo_dir / "solvers" / "portfolio" / "bin" / "sokosolve"
    super_bin = repo_dir / "solvers" / "super" / "bin" / "sokosolve"
    out_dir.mkdir(parents=True, exist_ok=True)
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_rows = []
    for level_id, filename, collection in CURATED_LEVELS:
        map_path = maps_dir / filename
        raw = map_path.read_text(encoding="utf-8")
        level = parse_map(raw)

        # 1. Baseline: upstream AmaneKai/sokoban-solver portfolio (C++20)
        p_run = subprocess.run(
            ["nice", "-n", "10", str(portfolio_bin)],
            input=raw, text=True, capture_output=True, timeout=15, check=False,
        )
        base_moves_str, base_ms_str = extract_moves_from_sokosolve(p_run.stdout)
        base_ms = float(base_ms_str) if base_ms_str else -1.0

        # Also check upstream super (C11) solver
        s_run = subprocess.run(
            ["nice", "-n", "10", str(super_bin)],
            input=raw, text=True, capture_output=True, timeout=15, check=False,
        )
        super_moves_str, super_ms_str = extract_moves_from_sokosolve(s_run.stdout)

        # 2. Independent double-run replay verification for baseline
        b_rep1 = independent_replay(level, list(base_moves_str))
        b_rep2 = independent_replay(level, list(base_moves_str))
        assert b_rep1 == b_rep2, f"Baseline double-run mismatch on {level_id}"
        assert b_rep1["solved"], f"Baseline failed replay on {level_id}"

        # Cross-check with C++ independent replay simulator
        cpp_b = subprocess.run(
            [str(harness_bin), "--replay", str(map_path), "".join(b_rep1["actions"])],
            text=True, capture_output=True, timeout=10, check=False,
        )
        cpp_b_json = json.loads(cpp_b.stdout)
        assert cpp_b_json["solved"] and cpp_b_json["moves"] == b_rep1["moves"] and cpp_b_json["pushes"] == b_rep1["pushes"], \
            f"C++/Python replay mismatch on baseline {level_id}"

        # 3. TAS optimizer: exact A* (w=1.0) first, fallback weighted A* (w=1.3, 2.0) if budget hit
        opt_best = None
        for weight, max_nodes in [(1.0, 2_500_000), (1.3, 2_500_000), (2.0, 2_500_000)]:
            o_run = subprocess.run(
                ["nice", "-n", "10", str(harness_bin), "--solve-opt", str(map_path), str(max_nodes), str(weight)],
                text=True, capture_output=True, timeout=60, check=False,
            )
            o_json = json.loads(o_run.stdout)
            if o_json.get("solved"):
                if opt_best is None or o_json["moves"] < opt_best["moves"]:
                    opt_best = o_json
                if o_json.get("exact_optimal"):
                    break

        # Also compare against super solver if it found a shorter valid path
        candidates = [("baseline_portfolio", b_rep1, False, 0, base_ms)]
        if super_moves_str:
            sup_rep = independent_replay(level, list(super_moves_str))
            if sup_rep["solved"]:
                candidates.append(("upstream_super_c11", sup_rep, False, 0, float(super_ms_str) if super_ms_str else -1.0))
        if opt_best is not None:
            o_rep = independent_replay(level, list(opt_best["actions"]))
            assert o_rep["solved"], f"TAS opt failed replay on {level_id}"
            label = "tas_astar_exact_opt" if opt_best["exact_optimal"] else f"tas_wastar_w{opt_best['weight']}"
            candidates.append((label, o_rep, bool(opt_best["exact_optimal"]), int(opt_best["expanded"]), float(opt_best["elapsed_ms"])))

        # Pick shortest valid solution for TAS
        tas_agent, tas_rep, tas_exact, tas_expanded, tas_ms = min(candidates, key=lambda t: (t[1]["moves"], t[1]["pushes"], 0 if t[2] else 1))
        # Cross-check TAS double-run (Python + C++)
        tas_rep2 = independent_replay(level, tas_rep["actions"])
        assert tas_rep == tas_rep2, f"TAS double-run mismatch on {level_id}"
        cpp_t = subprocess.run(
            [str(harness_bin), "--replay", str(map_path), "".join(tas_rep["actions"])],
            text=True, capture_output=True, timeout=10, check=False,
        )
        cpp_t_json = json.loads(cpp_t.stdout)
        assert cpp_t_json["solved"] and cpp_t_json["moves"] == tas_rep["moves"] and cpp_t_json["pushes"] == tas_rep["pushes"], \
            f"C++/Python replay mismatch on TAS {level_id}"

        for variant, agent_id, rep, exact_opt, expanded, elapsed_ms in [
            ("baseline", "baseline_portfolio_cpp20", b_rep1, False, 0, base_ms),
            ("tas_opt", tas_agent, tas_rep, tas_exact, tas_expanded, tas_ms),
        ]:
            payload = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": TICK_RATE_HZ,
                "actions": rep["actions"],
                "final_score": rep["moves"],
                "frames_or_moves": rep["moves"],
                "metric_label": "moves_to_solve",
                "higher_is_better": False,
                "determinism_hash": rep["determinism_hash"],
                "actions_sha256": rep["actions_sha256"],
                "agent_id": agent_id,
                "verified_at": now_iso,
                "verified_double_run": True,
                "notes": (
                    f"AmaneKai/sokoban-solver ({COMMIT_SHA}, MIT solver code; maps from respective authors); "
                    f"collection={collection}, map={filename}, variant={variant}."
                ),
                "extra": {
                    "upstream_repo": "https://github.com/AmaneKai/sokoban-solver",
                    "upstream_commit": FULL_COMMIT_SHA,
                    "upstream_map_file": filename,
                    "collection": collection,
                    "map_sha256": "sha256:" + level["map_sha256"],
                    "width": level["w"],
                    "height": level["h"],
                    "boxes": level["total_boxes"] if "total_boxes" in level else rep["total_boxes"],
                    "solved": rep["solved"],
                    "moves": rep["moves"],
                    "pushes": rep["pushes"],
                    "boxes_on_goal": rep["boxes_on_goal"],
                    "total_boxes": rep["total_boxes"],
                    "exact_optimal": exact_opt,
                    "expanded_nodes": expanded,
                    "solve_ms": round(elapsed_ms, 3),
                    "double_run_hash_match": True,
                    "cpp_python_replay_match": True,
                    "action_encoding": "canonical Sokoban moves: u/d/l/r (walk), U/D/L/R (push)",
                },
            }
            out_path = out_dir / f"{GAME_ID}_{level_id}_{variant}.json"
            out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

        summary_rows.append({
            "level_id": level_id,
            "map_file": filename,
            "collection": collection,
            "size": f"{level['w']}x{level['h']}",
            "boxes": b_rep1["total_boxes"],
            "baseline_moves": b_rep1["moves"],
            "baseline_pushes": b_rep1["pushes"],
            "baseline_hash": b_rep1["determinism_hash"],
            "tas_agent": tas_agent,
            "tas_moves": tas_rep["moves"],
            "tas_pushes": tas_rep["pushes"],
            "tas_exact_optimal": tas_exact,
            "tas_expanded": tas_expanded,
            "tas_hash": tas_rep["determinism_hash"],
            "delta_moves": tas_rep["moves"] - b_rep1["moves"],
        })
        print(
            f"{level_id:18s} {level['w']:2d}x{level['h']:2d} boxes={b_rep1['total_boxes']} "
            f"base={b_rep1['moves']:3d}m/{b_rep1['pushes']:2d}p -> "
            f"tas={tas_rep['moves']:3d}m/{tas_rep['pushes']:2d}p "
            f"({tas_rep['moves']-b_rep1['moves']:+4d}m) exact={tas_exact} agent={tas_agent}"
        )

    (out_dir / "_summary.json").write_text(json.dumps(summary_rows, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        print("Usage: run_and_verify.py <sokoban_repo_dir> <harness_bin> <out_runs_dir>", file=sys.stderr)
        sys.exit(2)
    run_suite(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
