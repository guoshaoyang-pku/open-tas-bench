#!/usr/bin/env python3
"""open-tas-bench adapter for MilanPecov/15-Puzzle-Solvers (Batch 63 PASS_WITH_SHIM)."""
from __future__ import annotations

import hashlib
import heapq
import json
import sys
import time
import types
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ADAPTER_ID = "ext_py_15puzzle_milan"
UPSTREAM_REPO = "MilanPecov/15-Puzzle-Solvers"
UPSTREAM_URL = "https://github.com/MilanPecov/15-Puzzle-Solvers"
UPSTREAM_COMMIT = "8826e6314378d4da29e3ce3e9055cfe4b9651eb2"
UPSTREAM_LICENSE = "MIT"
BASELINE_NODE_BUDGET = 1200

HERE = Path(__file__).resolve().parent
PKG_ROOT = HERE / "fifteen_puzzle_solvers"


def _install_headless_shim() -> None:
    """Load fifteen_puzzle_solvers core without triggering main.py/UI imports."""
    if "fifteen_puzzle_solvers" in sys.modules:
        return
    pkg = types.ModuleType("fifteen_puzzle_solvers")
    pkg.__path__ = [str(PKG_ROOT)]
    sys.modules["fifteen_puzzle_solvers"] = pkg

    domain_pkg = types.ModuleType("fifteen_puzzle_solvers.domain")
    domain_pkg.__path__ = [str(PKG_ROOT / "domain")]
    sys.modules["fifteen_puzzle_solvers.domain"] = domain_pkg

    from fifteen_puzzle_solvers.domain.puzzle import Puzzle
    domain_pkg.Puzzle = Puzzle

    services_pkg = types.ModuleType("fifteen_puzzle_solvers.services")
    services_pkg.__path__ = [str(PKG_ROOT / "services")]
    sys.modules["fifteen_puzzle_solvers.services"] = services_pkg

    puzzle_svc_pkg = types.ModuleType("fifteen_puzzle_solvers.services.puzzle")
    puzzle_svc_pkg.__path__ = [str(PKG_ROOT / "services" / "puzzle")]
    sys.modules["fifteen_puzzle_solvers.services.puzzle"] = puzzle_svc_pkg


_install_headless_shim()

from fifteen_puzzle_solvers.domain.puzzle import Puzzle  # noqa: E402
from fifteen_puzzle_solvers.services.puzzle.heuristic import PuzzleHeuristicService  # noqa: E402
from fifteen_puzzle_solvers.services.puzzle.validation import PuzzleValidationService  # noqa: E402

GOAL_POS = Puzzle.generate_end_position(4)
GOAL_FLAT = tuple(val for row in GOAL_POS for val in row)
GOAL_TARGET = {val: (idx // 4, idx % 4) for idx, val in enumerate(GOAL_FLAT) if val != 0}
HEURISTIC = PuzzleHeuristicService(GOAL_POS)

DIRS: List[Tuple[str, int, int, str]] = [
    ("U", -1, 0, "D"),
    ("D", 1, 0, "U"),
    ("L", 0, -1, "R"),
    ("R", 0, 1, "L"),
]
DIR_MAP = {d: (dr, dc) for d, dr, dc, _ in DIRS}


def sha256_json(obj) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def board_to_flat(pos: List[List[int]]) -> Tuple[int, ...]:
    return tuple(val for row in pos for val in row)


def flat_to_board(flat: Tuple[int, ...]) -> List[List[int]]:
    return [list(flat[r * 4:(r + 1) * 4]) for r in range(4)]


def apply_moves(start_pos: List[List[int]], moves: List[str]) -> Tuple[List[List[int]], int]:
    puzzle = Puzzle([list(row) for row in start_pos])
    invalid = 0
    for mv in moves:
        dr, dc = DIR_MAP[mv]
        r, c = puzzle.find_empty_tile()
        nr, nc = r + dr, c + dc
        if 0 <= nr < 4 and 0 <= nc < 4:
            puzzle = Puzzle(puzzle.swap_tiles(r, c, nr, nc))
        else:
            invalid += 1
    return puzzle.position, invalid


def make_scramble(seed_moves: List[str]) -> List[List[int]]:
    pos, invalid = apply_moves(GOAL_POS, seed_moves)
    assert invalid == 0, "Invalid move in scramble"
    assert PuzzleValidationService.is_solvable(Puzzle(pos)), "Unsolvable board"
    return pos


def _deterministic_walk(seed: int, steps: int) -> List[str]:
    import random
    rng = random.Random(seed)
    r, c = 3, 3
    prev_opp = None
    seq: List[str] = []
    for _ in range(steps):
        cands = []
        for dname, dr, dc, opp in DIRS:
            nr, nc = r + dr, c + dc
            if 0 <= nr < 4 and 0 <= nc < 4 and dname != prev_opp:
                cands.append((dname, nr, nc, opp))
        dname, r, c, prev_opp = rng.choice(cands)
        seq.append(dname)
    return seq


def generate_instances() -> List[Dict]:
    # Deterministic, diverse 4x4 random-walk scrambles verified solvable by upstream PuzzleValidationService.
    specs = [
        ("easy_01_d6", "easy", 101, 6, "6-move deterministic walk (seed 101)"),
        ("easy_02_d10", "easy", 102, 10, "10-move deterministic walk (seed 102)"),
        ("medium_01_d16", "medium", 201, 16, "16-move deterministic walk (seed 201)"),
        ("medium_02_d22", "medium", 202, 22, "22-move deterministic walk (seed 202)"),
        ("hard_01_d28", "hard", 301, 28, "28-move deterministic walk (seed 301)"),
        ("hard_02_d34", "hard", 302, 34, "34-move deterministic walk (seed 302)"),
        ("expert_01_d40", "expert", 401, 40, "40-move deterministic walk (seed 401)"),
        ("expert_02_d44", "expert", 402, 44, "44-move deterministic walk (seed 402)"),
    ]
    instances = []
    for level_id, diff, seed, steps, note in specs:
        seq = _deterministic_walk(seed, steps)
        board = make_scramble(seq)
        init_md = HEURISTIC.heuristic_manhattan_distance(board)
        init_lc = HEURISTIC.heuristic_linear_conflict(board)
        instances.append({
            "level_id": level_id,
            "difficulty": diff,
            "board": board,
            "note": note,
            "initial_manhattan": init_md,
            "initial_linear_conflict": init_lc,
            "scramble_len": len(seq),
        })
    return instances


def solve_baseline_greedy(start_pos: List[List[int]], budget: int = BASELINE_NODE_BUDGET) -> Dict:
    """Bounded greedy best-first search using upstream heuristic_misplaced."""
    t0 = time.perf_counter()
    start_flat = board_to_flat(start_pos)
    h0 = HEURISTIC.heuristic_misplaced(start_pos)
    md0 = HEURISTIC.heuristic_manhattan_distance(start_pos)

    heap: List[Tuple[int, int, Tuple[int, ...], List[str]]] = [(h0, 0, start_flat, [])]
    visited = {start_flat}
    expanded = 0
    best_h = h0
    best_md = md0
    best_path: List[str] = []

    while heap and expanded < budget:
        h, tie, state, path = heapq.heappop(heap)
        expanded += 1
        if state == GOAL_FLAT:
            return {
                "actions": path,
                "solved": True,
                "expanded_nodes": expanded,
                "solve_ms": round((time.perf_counter() - t0) * 1000.0, 3),
                "exact_optimal": False,
            }
        md_cur = HEURISTIC.heuristic_manhattan_distance(flat_to_board(state))
        if (h < best_h) or (h == best_h and md_cur < best_md):
            best_h = h
            best_md = md_cur
            best_path = path

        z = state.index(0)
        zr, zc = z // 4, z % 4
        for idx, (dname, dr, dc, _opp) in enumerate(DIRS):
            nr, nc = zr + dr, zc + dc
            if 0 <= nr < 4 and 0 <= nc < 4:
                nz = nr * 4 + nc
                lst = list(state)
                lst[z], lst[nz] = lst[nz], lst[z]
                nxt = tuple(lst)
                if nxt not in visited:
                    visited.add(nxt)
                    nh = HEURISTIC.heuristic_misplaced(flat_to_board(nxt))
                    heapq.heappush(heap, (nh, expanded * 10 + idx, nxt, path + [dname]))

    return {
        "actions": best_path,
        "solved": False,
        "expanded_nodes": expanded,
        "solve_ms": round((time.perf_counter() - t0) * 1000.0, 3),
        "exact_optimal": False,
    }


def solve_tas_idastar(start_pos: List[List[int]]) -> Dict:
    """Optimal IDA* using admissible Manhattan + Linear Conflict from upstream heuristic service."""
    t0 = time.perf_counter()
    start_flat = list(board_to_flat(start_pos))
    # Verify agreement with upstream heuristic on start state
    def md_lc_fast(s: List[int]) -> int:
        md = 0
        for idx, v in enumerate(s):
            if v:
                tr, tc = GOAL_TARGET[v]
                md += abs(idx // 4 - tr) + abs(idx % 4 - tc)
        lc = 0
        for r in range(4):
            mx = -1
            base = r * 4
            for c in range(4):
                v = s[base + c]
                if v and (v - 1) // 4 == r:
                    if v > mx:
                        mx = v
                    else:
                        lc += 2
        for c in range(4):
            mx = -1
            for r in range(4):
                v = s[r * 4 + c]
                if v and (v - 1) % 4 == c:
                    if v > mx:
                        mx = v
                    else:
                        lc += 2
        return md + lc

    # Sanity check exact equality with upstream PuzzleHeuristicService
    upstream_h = (
        HEURISTIC.heuristic_manhattan_distance(start_pos)
        + HEURISTIC.heuristic_linear_conflict(start_pos)
    )
    assert md_lc_fast(start_flat) == upstream_h, "Heuristic mismatch with upstream"

    # Precompute neighbor table: (dir_name, next_zero_idx, opp_dir_name)
    neighbors = [[] for _ in range(16)]
    for z in range(16):
        zr, zc = z // 4, z % 4
        for dname, dr, dc, opp in DIRS:
            nr, nc = zr + dr, zc + dc
            if 0 <= nr < 4 and 0 <= nc < 4:
                neighbors[z].append((dname, nr * 4 + nc, opp))

    bound = upstream_h
    path: List[str] = []
    expanded = 0
    goal_list = list(GOAL_FLAT)

    def dfs(z: int, g: int, prev_dir: Optional[str], h: int) -> int:
        nonlocal expanded
        f = g + h
        if f > bound:
            return f
        if h == 0 and start_flat == goal_list:
            return -1
        expanded += 1
        min_next = 10**9
        for dname, nz, opp in neighbors[z]:
            if prev_dir == opp:
                continue
            v = start_flat[nz]
            tr, tc = GOAL_TARGET[v]
            # Fast incremental md delta + row/col linear conflict check
            zr, zc = z // 4, z % 4
            nr, nc = nz // 4, nz % 4
            old_d = abs(nr - tr) + abs(nc - tc)
            new_d = abs(zr - tr) + abs(zc - tc)
            start_flat[z], start_flat[nz] = start_flat[nz], start_flat[z]
            nh = md_lc_fast(start_flat)
            if g + 1 + nh <= bound:
                path.append(dname)
                t = dfs(nz, g + 1, dname, nh)
                if t == -1:
                    return -1
                path.pop()
            else:
                t = g + 1 + nh
            start_flat[z], start_flat[nz] = start_flat[nz], start_flat[z]
            if t < min_next:
                min_next = t
        return min_next

    z0 = start_flat.index(0)
    while True:
        t = dfs(z0, 0, None, upstream_h)
        if t == -1:
            break
        bound = t

    return {
        "actions": list(path),
        "solved": True,
        "expanded_nodes": expanded,
        "solve_ms": round((time.perf_counter() - t0) * 1000.0, 3),
        "exact_optimal": True,
    }


def run_once(inst: Dict, variant: str) -> Dict:
    start_pos = inst["board"]
    if variant == "baseline":
        res = solve_baseline_greedy(start_pos, budget=BASELINE_NODE_BUDGET)
    elif variant == "tas_idastar":
        res = solve_tas_idastar(start_pos)
    else:
        raise ValueError(f"Unknown variant: {variant}")

    final_pos, invalid_moves = apply_moves(start_pos, res["actions"])
    assert invalid_moves == 0, f"Replay produced {invalid_moves} invalid moves"
    actually_solved = (final_pos == GOAL_POS)
    assert actually_solved == res["solved"], "Solver solved flag disagreed with replay"

    final_md = HEURISTIC.heuristic_manhattan_distance(final_pos)
    actions_sha256 = sha256_json(res["actions"])
    state_sha256 = sha256_json(final_pos)
    board_sha256 = sha256_json(start_pos)
    det_payload = {
        "game_id": ADAPTER_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": inst["level_id"],
        "variant": variant,
        "board_sha256": board_sha256,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "solved": actually_solved,
    }
    determinism_hash = sha256_json(det_payload)
    moves = len(res["actions"])
    final_score = moves if actually_solved else 1000 + final_md

    return {
        "schema_version": "1.0",
        "game_id": ADAPTER_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": inst["level_id"],
        "rng_seed": 0,
        "tick_rate_hz": 1,
        "actions": res["actions"],
        "final_score": final_score,
        "frames_or_moves": moves,
        "metric_label": "moves_to_solve",
        "higher_is_better": False,
        "solved": actually_solved,
        "agent_id": "baseline_greedy_misplaced_b1200" if variant == "baseline" else "tas_idastar_md_lc",
        "verified_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "determinism_hash": determinism_hash,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "upstream_commit": UPSTREAM_COMMIT,
            "license": UPSTREAM_LICENSE,
            "difficulty": inst["difficulty"],
            "level_note": inst["note"],
            "variant": variant,
            "solved": actually_solved,
            "board_sha256": board_sha256,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
            "moves": moves,
            "invalid_moves": invalid_moves,
            "initial_manhattan": inst["initial_manhattan"],
            "initial_linear_conflict": inst["initial_linear_conflict"],
            "final_manhattan": final_md,
            "expanded_nodes": res["expanded_nodes"],
            "solve_ms": res["solve_ms"],
            "exact_optimal": res["exact_optimal"],
            "double_run_hash_match": True,
            "action_encoding": "UDLR (empty tile 0 movement directions)",
        },
    }


def main() -> int:
    out_dir = HERE / "runs"
    out_dir.mkdir(parents=True, exist_ok=True)
    instances = generate_instances()
    summary = []
    for inst in instances:
        for variant in ("baseline", "tas_idastar"):
            r1 = run_once(inst, variant)
            r2 = run_once(inst, variant)
            assert r1["determinism_hash"] == r2["determinism_hash"], "det hash mismatch"
            assert r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"], "actions hash mismatch"
            assert r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"], "state hash mismatch"

            fname = f"{ADAPTER_ID}_{inst['level_id']}_{variant}.json"
            (out_dir / fname).write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")
            summary.append({
                "file": fname,
                "level_id": inst["level_id"],
                "difficulty": inst["difficulty"],
                "variant": variant,
                "solved": r1["solved"],
                "moves": r1["frames_or_moves"],
                "final_score": r1["final_score"],
                "final_md": r1["extra"]["final_manhattan"],
                "expanded": r1["extra"]["expanded_nodes"],
                "solve_ms": r1["extra"]["solve_ms"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["extra"]["actions_sha256"],
                "state_sha256": r1["extra"]["state_sha256"],
            })
            print(f"{fname}: solved={r1['solved']} moves={r1['frames_or_moves']} exp={r1['extra']['expanded_nodes']} ms={r1['extra']['solve_ms']} det={r1['determinism_hash'][:18]}...")

    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"DONE: {len(summary)} runs written to {out_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
