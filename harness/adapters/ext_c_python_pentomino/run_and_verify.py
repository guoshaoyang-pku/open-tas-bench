#!/usr/bin/env python3
"""Deterministic runner & double-run verifier for ext_c_python_pentomino."""
from __future__ import annotations

import argparse
import ast
import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

GAME_ID = "ext_c_python_pentomino"
UPSTREAM_REPO = "https://github.com/benhoyt/python-pentomino"
COMMIT_SHA = "af1e78b5b6c5bd39ed84d716700bb47688ae28b3"
LICENSE_NAME = "MIT"
METRIC_LABEL = "nodes_tried"

POLICIES = [
    ("baseline_naive_backtrack", "naive", 250_000),
    ("tas_mrv_bitmask_dlx", "mrv", 500_000),
]


def parse_upstream_orientations(pentomino_py: Path) -> list[tuple[str, list[tuple[int, int]]]]:
    """Extract the exact 63 (letter, 5 relative (dx, dy)) orientations from upstream pentomino.py."""
    tree = ast.parse(pentomino_py.read_text(encoding="utf-8"))
    orient_str = None
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for t in node.targets:
                if isinstance(t, ast.Name) and t.id == "ORIENTATIONS":
                    orient_str = ast.literal_eval(node.value)
                    break
    if not orient_str:
        raise ValueError(f"Could not find ORIENTATIONS in {pentomino_py}")

    stack: list[tuple[int, int]] = []
    out: list[tuple[str, list[tuple[int, int]]]] = []
    for c in orient_str:
        if c == ".":
            stack.pop()
        elif c > "a":
            out.append((c, list(stack)))
            stack.pop()
        else:
            idx = ord(c) - ord("A") + 3
            x, y = idx % 8, idx // 8
            stack.append((x - 3, y))
    if len(out) == 62 and all(c != "x" for c, _ in out):
        # Upstream pentomino.py places the symmetric X piece via place_x() for symmetry breaking
        out.append(("x", [(0, 0), (-1, 1), (0, 1), (1, 1), (0, 2)]))
    if len(out) != 63:
        raise ValueError(f"Expected 63 orientations from upstream, got {len(out)}")
    return out


def canonical_free_shape(cells: list[tuple[int, int]]) -> tuple[tuple[int, int], ...]:
    """Return canonical representation of a pentomino up to rotation/reflection/translation."""
    variants = []
    for sx in (1, -1):
        for swap in (False, True):
            for sy in (1, -1):
                pts = []
                for x, y in cells:
                    nx, ny = (y, x) if swap else (x, y)
                    pts.append((sx * nx, sy * ny))
                min_x = min(p[0] for p in pts)
                min_y = min(p[1] for p in pts)
                norm = tuple(sorted((p[0] - min_x, p[1] - min_y) for p in pts))
                variants.append(norm)
    return min(variants)


def make_rect(w: int, h: int) -> list[str]:
    return ["." * w for _ in range(h)]


def place_x_grid(grid: list[str], x: int, y: int) -> list[str]:
    """Match upstream place_x(board, x, y, 'x') using 0-based interior coords (upstream uses 1-based)."""
    rows = [list(r) for r in grid]
    # Upstream: (x, y), (x, y+1), (x, y+2), (x-1, y+1), (x+1, y+1) in 1-based interior coords
    ix, iy = x - 1, y - 1
    for dx, dy in [(0, 0), (0, 1), (0, 2), (-1, 1), (1, 1)]:
        rows[iy + dy][ix + dx] = "x"
    return ["".join(r) for r in rows]


def build_levels() -> list[dict]:
    sq_center = [list("." * 8) for _ in range(8)]
    for y in (3, 4):
        for x in (3, 4):
            sq_center[y][x] = "#"

    sq_corner = [list("." * 8) for _ in range(8)]
    for y in (0, 7):
        for x in (0, 7):
            sq_corner[y][x] = "#"

    return [
        {"id": "rect_6x10_free", "grid": make_rect(6, 10), "desc": "Classic 6x10 rectangle, no fixed pieces"},
        {"id": "rect_5x12_free", "grid": make_rect(5, 12), "desc": "Classic 5x12 rectangle, no fixed pieces"},
        {"id": "rect_4x15_free", "grid": make_rect(4, 15), "desc": "Narrow 4x15 rectangle, no fixed pieces"},
        {"id": "rect_3x20_free", "grid": make_rect(3, 20), "desc": "Narrow 3x20 rectangle, forced parity"},
        {"id": "square_8x8_center_hole", "grid": ["".join(r) for r in sq_center], "desc": "8x8 board with central 2x2 hole"},
        {"id": "square_8x8_corner_holes", "grid": ["".join(r) for r in sq_corner], "desc": "8x8 board with 4 corner holes"},
        {"id": "rect_6x10_x_center", "grid": place_x_grid(make_rect(6, 10), 3, 3), "desc": "6x10 with 'x' fixed at upstream (3,3)"},
        {"id": "rect_6x10_x_edge", "grid": place_x_grid(make_rect(6, 10), 3, 1), "desc": "6x10 with 'x' fixed at upstream (3,1)"},
    ]


def build_stdin(orients: list[tuple[str, list[tuple[int, int]]]], grid: list[str]) -> str:
    lines = [str(len(orients))]
    for letter, offsets in orients:
        coords = " ".join(f"{dx} {dy}" for dx, dy in offsets)
        lines.append(f"{letter} {coords}")
    h = len(grid)
    w = len(grid[0])
    lines.append(f"{w} {h}")
    lines.extend(grid)
    return "\n".join(lines) + "\n"


def parse_solver_output(text: str) -> dict:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    out: dict = {"actions": [], "board": []}
    i = 0
    while i < len(lines):
        ln = lines[i]
        if ln.startswith("STATUS "):
            out["status"] = ln.split(" ", 1)[1]
        elif ln.startswith("NODES "):
            out["nodes"] = int(ln.split(" ", 1)[1])
        elif ln.startswith("PLACEMENTS "):
            out["placements"] = int(ln.split(" ", 1)[1])
        elif ln.startswith("EMPTY_CELLS "):
            out["empty_cells"] = int(ln.split(" ", 1)[1])
        elif ln.startswith("ACT "):
            out["actions"].append(ln[4:])
        elif ln.startswith("BOARD "):
            _, w, h = ln.split()
            h_i = int(h)
            out["board"] = lines[i + 1 : i + 1 + h_i]
            i += h_i
        i += 1
    return out


def verify_solution(grid: list[str], parsed: dict, free_shapes: dict[str, tuple]) -> bool:
    if parsed["status"] != "solved":
        return False
    h, w = len(grid), len(grid[0])
    board = parsed["board"]
    if len(board) != h or any(len(r) != w for r in board):
        raise AssertionError("Board dimension mismatch")
    by_letter: dict[str, list[tuple[int, int]]] = {}
    for y in range(h):
        for x in range(w):
            orig = grid[y][x]
            got = board[y][x]
            if orig == "#":
                if got != "#":
                    raise AssertionError(f"Hole overwritten at ({x},{y})")
                continue
            if orig != "." and got != orig:
                raise AssertionError(f"Fixed piece overwritten at ({x},{y})")
            if got not in free_shapes:
                raise AssertionError(f"Invalid/empty cell {got!r} at ({x},{y})")
            by_letter.setdefault(got, []).append((x, y))
    if set(by_letter.keys()) != set(free_shapes.keys()):
        raise AssertionError(f"Missing/extra pieces: {sorted(by_letter.keys())}")
    for letter, cells in by_letter.items():
        if len(cells) != 5:
            raise AssertionError(f"Piece {letter} has {len(cells)} cells")
        if canonical_free_shape(cells) != free_shapes[letter]:
            raise AssertionError(f"Piece {letter} shape mismatch")
    return True


def sha256_prefixed(payload: str) -> str:
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def run_once(binary: Path, mode: str, max_nodes: int, stdin_payload: str) -> dict:
    proc = subprocess.run(
        ["nice", "-n", "10", str(binary), mode, str(max_nodes)],
        input=stdin_payload,
        text=True,
        capture_output=True,
        check=True,
        timeout=60,
    )
    return parse_solver_output(proc.stdout)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--upstream-dir", required=True, type=Path)
    ap.add_argument("--binary", required=True, type=Path)
    ap.add_argument("--out-dir", required=True, type=Path)
    ap.add_argument("--summary", required=True, type=Path)
    args = ap.parse_args()

    orients = parse_upstream_orientations(args.upstream_dir / "pentomino.py")
    free_shapes = {}
    for letter, offsets in orients:
        free_shapes[letter] = canonical_free_shape(offsets)
    assert len(free_shapes) == 12

    levels = build_levels()
    args.out_dir.mkdir(parents=True, exist_ok=True)
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_rows = []
    for lvl in levels:
        stdin_payload = build_stdin(orients, lvl["grid"])
        for agent_id, mode, max_nodes in POLICIES:
            r1 = run_once(args.binary, mode, max_nodes, stdin_payload)
            r2 = run_once(args.binary, mode, max_nodes, stdin_payload)

            solved1 = r1["status"] == "solved"
            solved2 = r2["status"] == "solved"
            if solved1:
                verify_solution(lvl["grid"], r1, free_shapes)
            if solved2:
                verify_solution(lvl["grid"], r2, free_shapes)

            actions_str_1 = json.dumps(r1["actions"], separators=(",", ":"))
            actions_str_2 = json.dumps(r2["actions"], separators=(",", ":"))
            state_str_1 = json.dumps(
                {"status": r1["status"], "nodes": r1["nodes"], "board": r1["board"]},
                sort_keys=True,
                separators=(",", ":"),
            )
            state_str_2 = json.dumps(
                {"status": r2["status"], "nodes": r2["nodes"], "board": r2["board"]},
                sort_keys=True,
                separators=(",", ":"),
            )

            actions_hash_1 = sha256_prefixed(actions_str_1)
            actions_hash_2 = sha256_prefixed(actions_str_2)
            state_hash_1 = sha256_prefixed(state_str_1)
            state_hash_2 = sha256_prefixed(state_str_2)

            det_payload_1 = json.dumps(
                {
                    "game_id": GAME_ID,
                    "commit_sha": COMMIT_SHA,
                    "level_id": lvl["id"],
                    "agent_id": agent_id,
                    "status": r1["status"],
                    "nodes": r1["nodes"],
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
                    "level_id": lvl["id"],
                    "agent_id": agent_id,
                    "status": r2["status"],
                    "nodes": r2["nodes"],
                    "actions_sha256": actions_hash_2,
                    "state_sha256": state_hash_2,
                },
                sort_keys=True,
                separators=(",", ":"),
            )
            det_hash_1 = sha256_prefixed(det_payload_1)
            det_hash_2 = sha256_prefixed(det_payload_2)

            double_ok = (
                det_hash_1 == det_hash_2
                and actions_hash_1 == actions_hash_2
                and state_hash_1 == state_hash_2
                and solved1 == solved2
            )
            if not double_ok:
                raise RuntimeError(f"Determinism mismatch on {lvl['id']} / {agent_id}")

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": lvl["id"],
                "rng_seed": 0,
                "tick_rate_hz": 1.0,
                "actions": r1["actions"],
                "final_score": r1["nodes"],
                "frames_or_moves": r1["nodes"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": False,
                "solved": solved1,
                "determinism_hash": det_hash_1,
                "agent_id": agent_id,
                "verified_at": now_iso,
                "verified_double_run": True,
                "notes": (
                    f"{lvl['desc']}. Upstream {UPSTREAM_REPO} ({LICENSE_NAME}, {COMMIT_SHA[:12]}). "
                    f"Policy={agent_id}, status={r1['status']}, nodes={r1['nodes']}, max_nodes={max_nodes}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "license": LICENSE_NAME,
                    "solved": solved1,
                    "termination_reason": r1["status"],
                    "max_nodes": max_nodes,
                    "placements_generated": r1["placements"],
                    "empty_cells": r1["empty_cells"],
                    "actions_sha256": actions_hash_1,
                    "state_sha256": state_hash_1,
                    "double_run_match": True,
                    "run2_determinism_hash": det_hash_2,
                    "run2_actions_sha256": actions_hash_2,
                    "run2_state_sha256": state_hash_2,
                    "board_width": len(lvl["grid"][0]),
                    "board_height": len(lvl["grid"]),
                },
            }

            fname = f"{GAME_ID}_{lvl['id']}_{agent_id}.json"
            (args.out_dir / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            summary_rows.append(
                {
                    "file": fname,
                    "level_id": lvl["id"],
                    "agent_id": agent_id,
                    "solved": solved1,
                    "status": r1["status"],
                    "nodes": r1["nodes"],
                    "actions_len": len(r1["actions"]),
                    "determinism_hash": det_hash_1,
                    "actions_sha256": actions_hash_1,
                    "state_sha256": state_hash_1,
                    "double_run_match": True,
                }
            )
            print(
                f"{lvl['id']:24s} | {agent_id:24s} | solved={str(solved1):5s} | "
                f"status={r1['status']:15s} | nodes={r1['nodes']:7d} | det={det_hash_1[:19]}..."
            )

    args.summary.write_text(json.dumps({"rows": summary_rows}, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
