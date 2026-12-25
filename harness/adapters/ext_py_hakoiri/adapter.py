#!/usr/bin/env python3
"""open-tas-bench adapter for tarohs/hakoiri (MIT, commit 50909f33ef29f935146b9c1a4fb287b0c64bfb4d).

Curates 8 diverse Klotski / Hakoiri-musume XML puzzles from upstream puzzles/
(spanning 2x3 to 4x5 boards, BYID & BYCLSHASH goals, mirror symmetry, internal
extwalls, and optimal depths from 4 to 416 single-unit moves), benchmarks a
deterministic greedy Manhattan baseline against an exact piece-class + mirror
symmetry-hashed BFS optimal TAS solver (minimizing single-unit move_count),
verifies every replay step-by-step against the unmodified upstream engine
(readxml, createbmx, drawerasebmx, collidep, hashcolist, isgoal), and performs
100% double-run determinism checks.
"""
from __future__ import annotations

import argparse
import contextlib
import hashlib
import heapq
import io
import json
import sys
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_hakoiri"
UPSTREAM_REPO = "tarohs/hakoiri"
UPSTREAM_URL = "https://github.com/tarohs/hakoiri"
COMMIT_SHA = "50909f33ef29f935146b9c1a4fb287b0c64bfb4d"
LICENSE = "MIT"
METRIC_LABEL = "move_count (minimize single-unit slides to goal)"

HERE = Path(__file__).resolve().parent
DEFAULT_UPSTREAM_DIR = HERE / "upstream"

# 8 curated diverse XML puzzles from upstream puzzles/
PUZZLES: list[dict[str, Any]] = [
    {
        "level_id": "debug_2x3",
        "xml": "debug.xml",
        "difficulty_tier": "warmup",
        "description": "Minimal 2x3 4-piece sanity puzzle (BYCLSHASH, mirror-symmetric)",
    },
    {
        "level_id": "simplicity_4x4",
        "xml": "simplicity.xml",
        "difficulty_tier": "easy",
        "description": "Simplicity 4x4 4-piece sliding puzzle (BYID, asymmetric)",
    },
    {
        "level_id": "soap_4x5",
        "xml": "soap.xml",
        "difficulty_tier": "medium",
        "description": "Soap 4x5 6-piece polyomino puzzle (BYCLSHASH, asymmetric)",
    },
    {
        "level_id": "hakoiri_basic_4x5",
        "xml": "hakoiri-basic.xml",
        "difficulty_tier": "classic",
        "description": "Classic Hakoiri-musume / Klotski 4x5 10-piece puzzle (BYID, mirror-symmetric)",
    },
    {
        "level_id": "simplicity2_4x5",
        "xml": "simplicity2.xml",
        "difficulty_tier": "medium",
        "description": "Simplicity 2 4x5 4-piece puzzle with 3 internal walls (BYCLSHASH, asymmetric)",
    },
    {
        "level_id": "century_4x5",
        "xml": "century.xml",
        "difficulty_tier": "hard",
        "description": "Conway's Century 4x5 10-piece puzzle (BYID, mirror-symmetric)",
    },
    {
        "level_id": "gauntlet2_4x5",
        "xml": "gauntlet2.xml",
        "difficulty_tier": "hard",
        "description": "Gauntlet #2 by Bob Henderson 4x5 11-piece puzzle (BYID, mirror-symmetric)",
    },
    {
        "level_id": "superdries_4x5",
        "xml": "superdries.xml",
        "difficulty_tier": "extreme",
        "description": "Super Dries 4x5 10-piece puzzle with 1 internal wall (BYID, asymmetric)",
    },
]


def load_upstream(upstream_dir: Path | None = None):
    target = (upstream_dir or DEFAULT_UPSTREAM_DIR).resolve()
    target_str = str(target)
    if target_str not in sys.path:
        sys.path.insert(0, target_str)
    import hakocom as hi
    import readpuzzle as rp

    return hi, rp


def load_puzzle(hi, rp, upstream_dir: Path, xml_name: str):
    opts = hi.Options(filename=str(upstream_dir / "puzzles" / xml_name))
    with contextlib.redirect_stdout(io.StringIO()):
        return rp.readxml(opts)


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def goal_manhattan(hi, puzzle, colist: tuple[int, ...]) -> int:
    dist = 0
    for kid, gco in puzzle.goalkoma:
        cy, cx = hi.co2yx(colist[kid])
        gy, gx = hi.co2yx(gco)
        dist += abs(cy - gy) + abs(cx - gx)
    return dist


def legal_moves(hi, puzzle, colist: tuple[int, ...]) -> list[tuple[int, int, tuple[int, ...]]]:
    """Return list of (kid, dirid, next_colist) using unmodified upstream bmatrix/collidep."""
    base_bmx = hi.createbmx(puzzle)
    bmx = base_bmx[:]
    nk = puzzle.nkoma
    kcls_arr = puzzle.komacls
    clssiz = puzzle.clssiz
    clsshape = puzzle.clsshape
    dirvec = hi.dirvec

    for kid in range(1, nk + 1):
        c = colist[kid]
        if c:
            hi.drawerasebmx(puzzle, kcls_arr[kid], c, bmx, mode=1)

    moves: list[tuple[int, int, tuple[int, ...]]] = []
    for kid in range(1, nk + 1):
        c = colist[kid]
        if not c:
            continue
        kc = kcls_arr[kid]
        ks = clssiz[kc]
        ksh = clsshape[kc]
        hi.drawerasebmx(puzzle, kc, c, bmx, mode=0)
        for dirid, dv in enumerate(dirvec):
            nc = c + dv
            if not hi.collidep(nc, ks, ksh, bmx):
                nl = list(colist)
                nl[kid] = nc
                moves.append((kid, dirid, tuple(nl)))
        hi.drawerasebmx(puzzle, kc, c, bmx, mode=1)
    return moves


def format_action(hi, puzzle, kid: int, dirid: int) -> dict[str, Any]:
    return {"koma": puzzle.komanam[kid], "koma_id": kid, "dir": hi.dirname[dirid]}


def reconstruct_moves(hi, puzzle, parent, goal_state) -> list[dict[str, Any]]:
    rev: list[dict[str, Any]] = []
    cur = goal_state
    while cur is not None:
        prev, mv = parent[cur]
        if mv is not None:
            rev.append(format_action(hi, puzzle, mv[0], mv[1]))
        cur = prev
    rev.reverse()
    return rev


def replay_verify(hi, puzzle, actions: list[dict[str, Any]]) -> tuple[bool, tuple[int, ...], int]:
    """Step-by-step verify every move against unmodified upstream collision & goal checks."""
    colist = tuple(puzzle.initcolist)
    kcls_arr = puzzle.komacls
    clssiz = puzzle.clssiz
    clsshape = puzzle.clsshape
    dir_to_id = {d: i for i, d in enumerate(hi.dirname)}

    for idx, act in enumerate(actions):
        kid = int(act["koma_id"])
        dirid = dir_to_id[act["dir"]]
        if not (1 <= kid <= puzzle.nkoma) or puzzle.komanam[kid] != act["koma"]:
            raise AssertionError(f"Invalid koma at step {idx}: {act}")
        bmx = hi.makebmatrix(puzzle, colist, xkoma=kid)
        nc = colist[kid] + hi.dirvec[dirid]
        if hi.collidep(nc, clssiz[kcls_arr[kid]], clsshape[kcls_arr[kid]], bmx):
            raise AssertionError(f"Illegal move (collision) at step {idx}: {act}")
        nl = list(colist)
        nl[kid] = nc
        colist = tuple(nl)

    h = hi.hashcolist(puzzle, colist)
    solved = bool(hi.isgoal(puzzle, colist, h))
    return solved, colist, goal_manhattan(hi, puzzle, colist)


def solve_baseline_gbfs(hi, puzzle, max_expanded: int = 25000) -> dict[str, Any]:
    """Deterministic Greedy Best-First Search on goal-piece Manhattan distance."""
    t0 = time.perf_counter()
    s0 = tuple(puzzle.initcolist)
    h0_sym = hi.hashcolist(puzzle, s0)
    if hi.isgoal(puzzle, s0, h0_sym):
        return {
            "solved": True,
            "actions": [],
            "expanded": 1,
            "visited_states": 1,
            "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
            "best_manhattan": 0,
        }

    parent: dict[tuple[int, ...], tuple[tuple[int, ...] | None, tuple[int, int] | None]] = {s0: (None, None)}
    visited = {s0}
    counter = 0
    best_h = goal_manhattan(hi, puzzle, s0)
    best_state = s0
    heap: list[tuple[int, int, tuple[int, ...]]] = [(best_h, counter, s0)]
    expanded = 0

    while heap and expanded < max_expanded:
        cur_h, _, cur = heapq.heappop(heap)
        expanded += 1
        if cur_h < best_h:
            best_h = cur_h
            best_state = cur
        if hi.isgoal(puzzle, cur, hi.hashcolist(puzzle, cur)):
            return {
                "solved": True,
                "actions": reconstruct_moves(hi, puzzle, parent, cur),
                "expanded": expanded,
                "visited_states": len(visited),
                "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
                "best_manhattan": 0,
            }
        for kid, dirid, nxt in legal_moves(hi, puzzle, cur):
            if nxt not in visited:
                visited.add(nxt)
                parent[nxt] = (cur, (kid, dirid))
                counter += 1
                nh = goal_manhattan(hi, puzzle, nxt)
                heapq.heappush(heap, (nh, counter, nxt))

    return {
        "solved": False,
        "actions": reconstruct_moves(hi, puzzle, parent, best_state),
        "expanded": expanded,
        "visited_states": len(visited),
        "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
        "best_manhattan": best_h,
    }


def solve_optimal_bfs_symmetry(hi, puzzle, max_expanded: int = 200000) -> dict[str, Any]:
    """Exact BFS using upstream hashcolist (piece-class + mirror symmetry hashing)."""
    t0 = time.perf_counter()
    s0 = tuple(puzzle.initcolist)
    h0 = hi.hashcolist(puzzle, s0)
    if hi.isgoal(puzzle, s0, h0):
        return {
            "solved": True,
            "actions": [],
            "expanded": 1,
            "visited_symmetric": 1,
            "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
        }

    parent: dict[tuple[int, ...], tuple[tuple[int, ...] | None, tuple[int, int] | None]] = {s0: (None, None)}
    visited_sym = {h0}
    q: deque[tuple[int, ...]] = deque([s0])
    expanded = 0

    while q and expanded < max_expanded:
        cur = q.popleft()
        expanded += 1
        for kid, dirid, nxt in legal_moves(hi, puzzle, cur):
            nh = hi.hashcolist(puzzle, nxt)
            if hi.isgoal(puzzle, nxt, nh):
                parent[nxt] = (cur, (kid, dirid))
                return {
                    "solved": True,
                    "actions": reconstruct_moves(hi, puzzle, parent, nxt),
                    "expanded": expanded,
                    "visited_symmetric": len(visited_sym),
                    "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
                }
            if nh not in visited_sym:
                visited_sym.add(nh)
                parent[nxt] = (cur, (kid, dirid))
                q.append(nxt)

    return {
        "solved": False,
        "actions": [],
        "expanded": expanded,
        "visited_symmetric": len(visited_sym),
        "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
    }


def run_once(hi, rp, upstream_dir: Path, spec: dict[str, Any], policy: str) -> dict[str, Any]:
    puzzle = load_puzzle(hi, rp, upstream_dir, spec["xml"])
    by, bx = hi.co2yx(puzzle.bsize)
    if policy == "baseline":
        res = solve_baseline_gbfs(hi, puzzle)
        agent_id = "baseline_greedy_manhattan"
    elif policy == "tas":
        res = solve_optimal_bfs_symmetry(hi, puzzle)
        agent_id = "tas_bfs_symmetry_optimal"
    else:
        raise ValueError(f"Unknown policy: {policy}")

    solved, final_colist, final_manhattan = replay_verify(hi, puzzle, res["actions"])
    assert solved == res["solved"], f"Verify mismatch for {spec['level_id']} ({policy})"
    actions_sha256 = sha256_json(res["actions"])
    state_sha256 = sha256_json(list(final_colist))
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": spec["level_id"],
        "policy": policy,
        "solved": solved,
        "move_count": len(res["actions"]),
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    }
    det_hex = sha256_json(det_payload)
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{spec['level_id']}_{policy}",
        "rng_seed": 0,
        "tick_rate_hz": 0,
        "actions": res["actions"],
        "final_score": len(res["actions"]),
        "frames_or_moves": len(res["actions"]),
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": f"sha256:{det_hex}",
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": True,
        "solved": solved,
        "is_cleared": solved,
        "notes": (
            f"{spec['description']} | xml={spec['xml']} | policy={policy} | "
            f"solved={solved} | moves={len(res['actions'])} | expanded={res['expanded']} | "
            f"verified step-by-step against unmodified upstream hakocom.py/readpuzzle.py."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "xml_file": spec["xml"],
            "puzzle_name": puzzle.name,
            "board_size": f"{bx - 2}x{by - 2}",
            "num_koma": puzzle.nkoma,
            "num_classes": len(puzzle.clsn) - 1,
            "goal_type": puzzle.goaltype.name,
            "mirror_ident": puzzle.ismirrorident,
            "ext_walls": len(puzzle.extwall),
            "difficulty_tier": spec["difficulty_tier"],
            "policy": policy,
            "solved": solved,
            "is_cleared": solved,
            "move_count": len(res["actions"]),
            "expanded_nodes": res["expanded"],
            "visited_symmetric": res.get("visited_symmetric"),
            "visited_states": res.get("visited_states"),
            "elapsed_ms": round(res["elapsed_ms"], 3),
            "final_goal_manhattan": final_manhattan,
            "actions_sha256": f"sha256:{actions_sha256}",
            "state_sha256": f"sha256:{state_sha256}",
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--upstream-dir", type=Path, default=DEFAULT_UPSTREAM_DIR)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--summary-out", type=Path, required=True)
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.summary_out.parent.mkdir(parents=True, exist_ok=True)
    hi, rp = load_upstream(args.upstream_dir)

    summary_rows: list[dict[str, Any]] = []
    double_run_ok = 0
    total_runs = 0

    for spec in PUZZLES:
        for policy in ("baseline", "tas"):
            r1 = run_once(hi, rp, args.upstream_dir, spec, policy)
            r2 = run_once(hi, rp, args.upstream_dir, spec, policy)
            assert r1["determinism_hash"] == r2["determinism_hash"], (
                f"Non-deterministic hash for {spec['level_id']}_{policy}"
            )
            assert r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"], (
                f"Non-deterministic actions for {spec['level_id']}_{policy}"
            )
            assert r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"], (
                f"Non-deterministic state for {spec['level_id']}_{policy}"
            )
            total_runs += 1
            double_run_ok += 1

            fname = f"{GAME_ID}_{spec['level_id']}_{policy}.json"
            (args.out_dir / fname).write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")

            summary_rows.append(
                {
                    "file": fname,
                    "level_id": spec["level_id"],
                    "xml": spec["xml"],
                    "difficulty_tier": spec["difficulty_tier"],
                    "board_size": r1["extra"]["board_size"],
                    "goal_type": r1["extra"]["goal_type"],
                    "mirror_ident": r1["extra"]["mirror_ident"],
                    "ext_walls": r1["extra"]["ext_walls"],
                    "policy": policy,
                    "agent_id": r1["agent_id"],
                    "solved": r1["solved"],
                    "moves": r1["frames_or_moves"],
                    "expanded": r1["extra"]["expanded_nodes"],
                    "elapsed_ms": r1["extra"]["elapsed_ms"],
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["extra"]["actions_sha256"],
                    "state_sha256": r1["extra"]["state_sha256"],
                }
            )
            print(
                f"{fname:52s} | solved={str(r1['solved']):5s} | "
                f"moves={r1['frames_or_moves']:4d} | exp={r1['extra']['expanded_nodes']:6d} | "
                f"{r1['extra']['elapsed_ms']:8.1f} ms | det=OK"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "total_runs": total_runs,
        "double_run_verified": double_run_ok,
        "solved_count": sum(1 for r in summary_rows if r["solved"]),
        "runs": summary_rows,
    }
    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"DONE: {double_run_ok}/{total_runs} double-run verified, {summary['solved_count']}/{total_runs} solved.")


if __name__ == "__main__":
    main()
