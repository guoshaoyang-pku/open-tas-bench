#!/usr/bin/env python3
"""Adapter runner & independent deterministic replay verifier for ext_cpp_latent_sokoban.

Upstream: https://github.com/Lulzx/latent-sokoban (MIT license, commit 5348513fd7f9d19c1188c71a5fb460c5df5c0fe3).
Uses the repo's native C reverse-BFS labeller (csrc/label_impl.c compiled with
`gcc -O3 -shared -fPIC`) for exact optimality proofs on 8x8 <=4-crate boards,
plus 2 Thinking Rabbit Original levels referenced from upstream server/play-levels-original.txt
without bundling classic map collections.
"""
from __future__ import annotations

import ctypes
import hashlib
import json
import random
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

GAME_ID = "ext_cpp_latent_sokoban"
COMMIT_SHA = "5348513f"
FULL_COMMIT_SHA = "5348513fd7f9d19c1188c71a5fb460c5df5c0fe3"
TICK_RATE_HZ = 1
BOX_WORDS = 4

# 8 deterministic 8x8 procedural levels matching Lulzx/latent-sokoban/latent_sokoban/levels.py tiers
# (level_id, seed, size, n_boxes, wall_density, min_opt, max_opt)
# All 8 fit inside csrc/label_impl.c's dense reverse-BFS solver (8x8, <=4 crates), yielding exact optimality proofs.
PROC_LEVEL_SPECS = [
    ("proc_8x8_1crate_s101", 101, 8, 1, 0.10, 8, 18),
    ("proc_8x8_1crate_s113", 113, 8, 1, 0.20, 14, 26),
    ("proc_8x8_2crate_s202", 202, 8, 2, 0.12, 12, 24),
    ("proc_8x8_2crate_s209", 209, 8, 2, 0.16, 18, 32),
    ("proc_8x8_3crate_s303", 303, 8, 3, 0.14, 16, 30),
    ("proc_8x8_3crate_s317", 317, 8, 3, 0.18, 22, 40),
    ("proc_8x8_4crate_s404", 404, 8, 4, 0.18, 18, 45),
    ("proc_8x8_4crate_s421", 421, 8, 4, 0.22, 24, 52),
]

CLASSIC_LEVEL_SPECS: list[tuple[str, int, str]] = []

DIRS = {
    "u": (0, -1), "U": (0, -1),
    "d": (0, 1),  "D": (0, 1),
    "l": (-1, 0), "L": (-1, 0),
    "r": (1, 0),  "R": (1, 0),
}
CANON_LOWER = {(0, -1): "u", (0, 1): "d", (-1, 0): "l", (1, 0): "r"}
CANON_UPPER = {(0, -1): "U", (0, 1): "D", (-1, 0): "L", (1, 0): "R"}


class NativeLabelLib:
    """Thin ctypes wrapper over Lulzx/latent-sokoban/csrc/label_impl.c."""

    def __init__(self, so_path: Path):
        self.lib = ctypes.CDLL(str(so_path.resolve()))
        self.lib.fill_dist.argtypes = [
            ctypes.POINTER(ctypes.c_uint8),
            ctypes.POINTER(ctypes.c_uint8),
            ctypes.c_int,
            ctypes.c_int,
            ctypes.c_int,
        ]
        self.lib.fill_dist.restype = ctypes.c_void_p
        self.lib.lookup_dist.argtypes = [
            ctypes.c_void_p,
            ctypes.POINTER(ctypes.c_uint64),
            ctypes.c_int32,
        ]
        self.lib.lookup_dist.restype = ctypes.c_int
        self.lib.free_dist.argtypes = [ctypes.c_void_p]
        self.lib.free_dist.restype = None

    def exact_optimal_dist(self, level: dict, max_nodes: int = 2_000_000) -> int:
        w, h = level["w"], level["h"]
        if w * h > 64 or len(level["boxes"]) > 4:
            return -2  # outside label_impl.c dense 8x8 <=4-crate ABI
        walls_arr = (ctypes.c_uint8 * (h * w))()
        goals_arr = (ctypes.c_uint8 * (h * w))()
        for (x, y) in level["walls"]:
            walls_arr[y * w + x] = 1
        for (x, y) in level["goals"]:
            goals_arr[y * w + x] = 1
        handle = self.lib.fill_dist(walls_arr, goals_arr, h, w, max_nodes)
        if not handle:
            return -1
        try:
            boxes_arr = (ctypes.c_uint64 * BOX_WORDS)()
            b0 = 0
            for (x, y) in level["boxes"]:
                b0 |= 1 << (y * w + x)
            boxes_arr[0] = b0
            px, py = level["player"]
            return int(self.lib.lookup_dist(handle, boxes_arr, py * w + px))
        finally:
            self.lib.free_dist(handle)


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
        "raw": raw,
        "map_sha256": hashlib.sha256(raw.encode("utf-8")).hexdigest(),
    }


def render_ascii(w: int, h: int, walls: set, goals: set, boxes: set, player: tuple[int, int]) -> str:
    rows = []
    for y in range(h):
        row = []
        for x in range(w):
            pos = (x, y)
            if pos in walls:
                row.append("#")
            elif pos == player and pos in goals:
                row.append("+")
            elif pos == player:
                row.append("@")
            elif pos in boxes and pos in goals:
                row.append("*")
            elif pos in boxes:
                row.append("$")
            elif pos in goals:
                row.append(".")
            else:
                row.append(" ")
        rows.append("".join(row))
    return "\n".join(rows) + "\n"


def generate_proc_level(
    clabel: NativeLabelLib,
    seed: int,
    size: int,
    n_boxes: int,
    wall_density: float,
    min_opt: int,
    max_opt: int,
    max_tries: int = 10000,
) -> tuple[dict, int]:
    """Deterministically generate a solvable 8x8 board matching latent_sokoban/levels.py."""
    rng = random.Random(seed)
    interior = [(x, y) for y in range(1, size - 1) for x in range(1, size - 1)]
    for _ in range(max_tries):
        walls = set()
        for i in range(size):
            walls.add((i, 0))
            walls.add((i, size - 1))
            walls.add((0, i))
            walls.add((size - 1, i))
        n_int_walls = sum(1 for _ in interior if rng.random() < wall_density)
        for pos in rng.sample(interior, n_int_walls):
            walls.add(pos)
        free = [p for p in interior if p not in walls]
        if len(free) < 2 * n_boxes + 1:
            continue
        chosen = rng.sample(free, 2 * n_boxes + 1)
        boxes = set(chosen[:n_boxes])
        goals = set(chosen[n_boxes : 2 * n_boxes])
        player = chosen[2 * n_boxes]
        raw = render_ascii(size, size, walls, goals, boxes, player)
        lv = parse_map(raw)
        opt_d = clabel.exact_optimal_dist(lv)
        if min_opt <= opt_d <= max_opt:
            return lv, opt_d
    raise RuntimeError(f"Failed to generate level seed={seed} boxes={n_boxes} band=[{min_opt},{max_opt}]")


def load_original_levels(txt_path: Path) -> dict[int, str]:
    levels: dict[int, str] = {}
    cur_n = None
    buf: list[str] = []
    for line in txt_path.read_text(encoding="utf-8").splitlines():
        if line.startswith("Level "):
            if cur_n is not None and buf:
                levels[cur_n] = "\n".join(buf) + "\n"
            cur_n = int(line.split()[1])
            buf = []
        elif cur_n is not None:
            buf.append(line)
    if cur_n is not None and buf:
        levels[cur_n] = "\n".join(buf) + "\n"
    return levels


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


def run_suite(repo_dir: Path, label_so: Path, harness_bin: Path, maps_tmp: Path, out_dir: Path, summary_path: Path) -> None:
    harness_bin = harness_bin.resolve()
    clabel = NativeLabelLib(label_so)
    orig_levels = load_original_levels(repo_dir / "server" / "play-levels-original.txt")
    maps_tmp.mkdir(parents=True, exist_ok=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    entries: list[tuple[str, str, str, dict, int]] = []
    for level_id, seed, size, n_boxes, density, min_opt, max_opt in PROC_LEVEL_SPECS:
        lv, c_opt = generate_proc_level(clabel, seed, size, n_boxes, density, min_opt, max_opt)
        entries.append((level_id, f"procedural:seed={seed},density={density}", "Latent-Sokoban-8x8", lv, c_opt))

    for level_id, n, collection in CLASSIC_LEVEL_SPECS:
        raw = orig_levels[n]
        lv = parse_map(raw)
        entries.append((level_id, f"server/play-levels-original.txt#Level-{n}", collection, lv, -2))

    summary_rows = []
    for level_id, source_ref, collection, level, c_opt_dist in entries:
        map_path = maps_tmp / f"{level_id}.txt"
        map_path.write_text(level["raw"], encoding="utf-8")

        # 1. Baseline: greedy weighted A* (w=5.0) — valid, fast, suboptimal moves
        b_run = subprocess.run(
            ["nice", "-n", "10", str(harness_bin), "--solve-opt", str(map_path), "3000000", "5.0"],
            text=True, capture_output=True, timeout=60, check=False,
        )
        b_json = json.loads(b_run.stdout)
        if not b_json.get("solved"):
            b_run = subprocess.run(
                ["nice", "-n", "10", str(harness_bin), "--solve-opt", str(map_path), "3000000", "2.0"],
                text=True, capture_output=True, timeout=60, check=False,
            )
            b_json = json.loads(b_run.stdout)
        assert b_json.get("solved"), f"Baseline failed to solve {level_id}"

        b_rep1 = independent_replay(level, list(b_json["actions"]))
        b_rep2 = independent_replay(level, list(b_json["actions"]))
        assert b_rep1 == b_rep2 and b_rep1["solved"], f"Baseline double-run mismatch on {level_id}"
        cpp_b = json.loads(
            subprocess.run(
                [str(harness_bin), "--replay", str(map_path), "".join(b_rep1["actions"])],
                text=True, capture_output=True, timeout=10, check=False,
            ).stdout
        )
        assert cpp_b["solved"] and cpp_b["moves"] == b_rep1["moves"] and cpp_b["pushes"] == b_rep1["pushes"]

        # 2. TAS optimizer: exact A* (w=1.0) first, fallback weighted A* (w=1.3, 2.0) on large classic boards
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
        assert opt_best is not None and opt_best.get("solved"), f"TAS opt failed to solve {level_id}"

        tas_rep = independent_replay(level, list(opt_best["actions"]))
        tas_rep2 = independent_replay(level, tas_rep["actions"])
        assert tas_rep == tas_rep2 and tas_rep["solved"], f"TAS double-run mismatch on {level_id}"
        cpp_t = json.loads(
            subprocess.run(
                [str(harness_bin), "--replay", str(map_path), "".join(tas_rep["actions"])],
                text=True, capture_output=True, timeout=10, check=False,
            ).stdout
        )
        assert cpp_t["solved"] and cpp_t["moves"] == tas_rep["moves"] and cpp_t["pushes"] == tas_rep["pushes"]

        # Cross-check exact optimality proof against upstream native C label_impl.c
        clabel_proof_match = False
        if c_opt_dist >= 0:
            assert tas_rep["moves"] == c_opt_dist, (
                f"Exact optimality mismatch on {level_id}: A*={tas_rep['moves']} vs liblabel_impl.so={c_opt_dist}"
            )
            clabel_proof_match = True

        tas_exact = bool(opt_best["exact_optimal"]) or clabel_proof_match
        tas_agent = "tas_astar_exact_opt" if tas_exact else f"tas_wastar_w{opt_best['weight']}"
        base_agent = f"baseline_greedy_w{b_json['weight']}"

        for variant, agent_id, rep, exact_opt, expanded, elapsed_ms in [
            ("baseline", base_agent, b_rep1, False, int(b_json["expanded"]), float(b_json["elapsed_ms"])),
            ("tas_opt", tas_agent, tas_rep, tas_exact, int(opt_best["expanded"]), float(opt_best["elapsed_ms"])),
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
                    f"Lulzx/latent-sokoban ({COMMIT_SHA}, MIT); collection={collection}, "
                    f"source={source_ref}, variant={variant}."
                ),
                "extra": {
                    "upstream_repo": "https://github.com/Lulzx/latent-sokoban",
                    "upstream_commit": FULL_COMMIT_SHA,
                    "upstream_source": source_ref,
                    "collection": collection,
                    "map_sha256": "sha256:" + level["map_sha256"],
                    "width": level["w"],
                    "height": level["h"],
                    "boxes": rep["total_boxes"],
                    "solved": rep["solved"],
                    "moves": rep["moves"],
                    "pushes": rep["pushes"],
                    "boxes_on_goal": rep["boxes_on_goal"],
                    "total_boxes": rep["total_boxes"],
                    "exact_optimal": exact_opt,
                    "native_c_label_optimal_dist": c_opt_dist if c_opt_dist >= 0 else None,
                    "native_c_label_proof_match": clabel_proof_match,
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
            "collection": collection,
            "source_ref": source_ref,
            "size": f"{level['w']}x{level['h']}",
            "boxes": b_rep1["total_boxes"],
            "map_sha256": "sha256:" + level["map_sha256"],
            "baseline_agent": base_agent,
            "baseline_moves": b_rep1["moves"],
            "baseline_pushes": b_rep1["pushes"],
            "baseline_hash": b_rep1["determinism_hash"],
            "baseline_actions_sha256": b_rep1["actions_sha256"],
            "tas_agent": tas_agent,
            "tas_moves": tas_rep["moves"],
            "tas_pushes": tas_rep["pushes"],
            "tas_exact_optimal": tas_exact,
            "native_c_label_optimal_dist": c_opt_dist if c_opt_dist >= 0 else None,
            "native_c_label_proof_match": clabel_proof_match,
            "tas_expanded": int(opt_best["expanded"]),
            "tas_hash": tas_rep["determinism_hash"],
            "tas_actions_sha256": tas_rep["actions_sha256"],
            "delta_moves": tas_rep["moves"] - b_rep1["moves"],
        })
        print(
            f"{level_id:22s} {level['w']:2d}x{level['h']:2d} b={b_rep1['total_boxes']} "
            f"base={b_rep1['moves']:3d}m/{b_rep1['pushes']:2d}p -> "
            f"tas={tas_rep['moves']:3d}m/{tas_rep['pushes']:2d}p "
            f"({tas_rep['moves']-b_rep1['moves']:+4d}m) exact={str(tas_exact):5s} "
            f"c_proof={str(clabel_proof_match):5s} agent={tas_agent}"
        )

    summary_path.write_text(json.dumps(summary_rows, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 7:
        print(
            "Usage: run_and_verify.py <repo_dir> <liblabel_so> <harness_bin> <maps_tmp> <out_runs_dir> <summary_json>",
            file=sys.stderr,
        )
        sys.exit(2)
    run_suite(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4]), Path(sys.argv[5]), Path(sys.argv[6]))
