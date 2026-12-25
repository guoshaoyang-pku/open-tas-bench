#!/usr/bin/env python3
"""open-tas-bench adapter for canmayda17/PegSolitaireSolver (MIT, commit bab4db6).

Strictly excludes upstream d_dfs_random.py (RNG). Uses unmodified upstream utils.py
for move validation, state transitions, peg counting, and goal checking (Version A:
1 peg remaining in center hole 17).

Benchmarks:
  - Baseline: baseline_dfs_canonical (exact upstream b_dfs.py LIFO canonical move order,
    deterministic node-expansion budget instead of wall-clock time_limit)
  - Optimal TAS: tas_d4_pagoda_dfs (D4 dihedral symmetry canonicalization + verified
    BCG pagoda & mod-3 diagonal parity pruning + center-weighted deterministic ordering)
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

import utils  # noqa: E402

GAME_ID = "ext_py_peg_solitaire"
UPSTREAM_REPO = "canmayda17/PegSolitaireSolver"
UPSTREAM_URL = "https://github.com/canmayda17/PegSolitaireSolver"
COMMIT_SHA = "bab4db6ae3cdb265e6fff935a9159875dc400e2f"
LICENSE = "MIT"
METRIC_LABEL = "final_pegs_remaining (minimize remaining pegs; 1 in center = solved)"

# Precompute 33-hole bitmask helpers mapped 1:1 to upstream utils.BOARD_POSITIONS
HOLES = list(range(1, 34))
HOLE_BIT = {h: 1 << (h - 1) for h in HOLES}
CENTER_HOLE = 17
GOAL_MASK = HOLE_BIT[CENTER_HOLE]

# Precompute all valid jump tuples (from_h, over_h, to_h, mask_clear, mask_set, flip_mask)
MOVES: list[tuple[int, int, int, int, int, int]] = []
for _h in HOLES:
    _r, _c = utils.HOLE_TO_POS[_h]
    for _dr, _dc in utils.DIRECTIONS:
        _over = (_r + _dr, _c + _dc)
        _to = (_r + 2 * _dr, _c + 2 * _dc)
        if _over in utils.VALID_POSITIONS and _to in utils.VALID_POSITIONS:
            _oh = utils.BOARD_POSITIONS[_over]
            _th = utils.BOARD_POSITIONS[_to]
            _req = HOLE_BIT[_h] | HOLE_BIT[_oh]
            _to_b = HOLE_BIT[_th]
            MOVES.append((_h, _oh, _th, _req, _to_b, _req | _to_b))

# Canonical move order matching upstream utils.get_canonical_moves: (removed, from, to)
MOVES_CANONICAL = sorted(MOVES, key=lambda m: (m[1], m[0], m[2]))


def _dist_to_center(h: int) -> int:
    r, c = utils.HOLE_TO_POS[h]
    return abs(r - 3) + abs(c - 3)


# Heuristic move order matching upstream e_heuristic_dfs.py
MOVES_HEURISTIC = sorted(
    MOVES_CANONICAL,
    key=lambda m: _dist_to_center(m[2]) - _dist_to_center(m[0]) - 0.5 * _dist_to_center(m[1]),
)

# Precompute D4 dihedral symmetry permutations (8 symmetries of the 7x7 English cross)
def _build_d4_tables() -> list[list[int]]:
    transforms = [
        lambda r, c: (r, c),
        lambda r, c: (c, 6 - r),
        lambda r, c: (6 - r, 6 - c),
        lambda r, c: (6 - c, r),
        lambda r, c: (r, 6 - c),
        lambda r, c: (6 - r, c),
        lambda r, c: (c, r),
        lambda r, c: (6 - c, 6 - r),
    ]
    tables: list[list[int]] = []
    for fn in transforms:
        tbl = [0] * 34
        for h in HOLES:
            r, c = utils.HOLE_TO_POS[h]
            nr, nc = fn(r, c)
            tbl[h] = utils.BOARD_POSITIONS[(nr, nc)]
        tables.append(tbl)
    return tables


D4_TABLES = _build_d4_tables()
# Precompute 1-based bit shift maps for fast canonicalization
D4_BIT_MAPS: list[list[int]] = [[0] + [HOLE_BIT[t[h]] for h in HOLES] for t in D4_TABLES]


def canonical_mask(mask: int) -> int:
    best = mask
    for bmap in D4_BIT_MAPS[1:]:
        m = mask
        nm = 0
        while m:
            lsb = m & -m
            idx = lsb.bit_length()
            nm |= bmap[idx]
            m ^= lsb
        if nm < best:
            best = nm
    return best


# Mod-3 diagonal parity classes (two independent Klein-4 invariants for English cross)
# Goal (center 17 at r=3, c=3) has (r+c)%3 = 0, (r-c)%3 = 0
DIAG_A = [0, 0, 0]
DIAG_B = [0, 0, 0]
for _h in HOLES:
    _r, _c = utils.HOLE_TO_POS[_h]
    DIAG_A[(_r + _c) % 3] |= HOLE_BIT[_h]
    DIAG_B[(_r - _c) % 3] |= HOLE_BIT[_h]

GOAL_PARITY_A = (
    (GOAL_MASK & DIAG_A[0]).bit_count() & 1,
    (GOAL_MASK & DIAG_A[1]).bit_count() & 1,
    (GOAL_MASK & DIAG_A[2]).bit_count() & 1,
)
GOAL_PARITY_B = (
    (GOAL_MASK & DIAG_B[0]).bit_count() & 1,
    (GOAL_MASK & DIAG_B[1]).bit_count() & 1,
    (GOAL_MASK & DIAG_B[2]).bit_count() & 1,
)


def parity_ok(mask: int) -> bool:
    # Each jump removes 2 pegs and adds 1 peg across all 3 residue classes mod 3,
    # so all 3 class parities flip together; the differences (p0^p1, p1^p2) are invariant.
    p0 = (mask & DIAG_A[0]).bit_count() & 1
    p1 = (mask & DIAG_A[1]).bit_count() & 1
    p2 = (mask & DIAG_A[2]).bit_count() & 1
    if (p0 ^ p1, p1 ^ p2) != (GOAL_PARITY_A[0] ^ GOAL_PARITY_A[1], GOAL_PARITY_A[1] ^ GOAL_PARITY_A[2]):
        return False
    q0 = (mask & DIAG_B[0]).bit_count() & 1
    q1 = (mask & DIAG_B[1]).bit_count() & 1
    q2 = (mask & DIAG_B[2]).bit_count() & 1
    return (q0 ^ q1, q1 ^ q2) == (GOAL_PARITY_B[0] ^ GOAL_PARITY_B[1], GOAL_PARITY_B[1] ^ GOAL_PARITY_B[2])


# Classic English cross BCG pagoda function (centered at 17: P(17) = 1).
# Verified against every valid jump: P(from) + P(over) >= P(to).
# Four D4 rotations of this single pagoda give 4 independent sound lower bounds.
_PAGODA_BASE: dict[tuple[int, int], int] = {
    (0, 2): 0, (0, 3): 0, (0, 4): 0,
    (1, 2): 0, (1, 3): 1, (1, 4): 0,
    (2, 0): 0, (2, 1): 0, (2, 2): 0, (2, 3): 0, (2, 4): 0, (2, 5): 0, (2, 6): 0,
    (3, 0): 0, (3, 1): 1, (3, 2): 0, (3, 3): 1, (3, 4): 0, (3, 5): 1, (3, 6): 0,
    (4, 0): 0, (4, 1): 0, (4, 2): 0, (4, 3): 0, (4, 4): 0, (4, 5): 0, (4, 6): 0,
    (5, 2): 0, (5, 3): 1, (5, 4): 0,
    (6, 2): 0, (6, 3): 0, (6, 4): 0,
}

# Build D4-rotated pagoda masks: (pos_mask, neg_mask, goal_val)
PAGODAS: list[tuple[int, int, int]] = []
_seen_p: set[tuple[int, int]] = set()
for _tbl in D4_TABLES:
    _pos = 0
    _neg = 0
    _valid = True
    for _h in HOLES:
        _r, _c = utils.HOLE_TO_POS[_tbl[_h]]
        _w = _PAGODA_BASE[(_r, _c)]
        if _w > 0:
            _pos |= HOLE_BIT[_h]
        elif _w < 0:
            _neg |= HOLE_BIT[_h]
    # Verify soundness across every move
    for _fh, _oh, _th, _, _, _ in MOVES:
        def _pw(h: int) -> int:
            b = HOLE_BIT[h]
            return 1 if (_pos & b) else (-1 if (_neg & b) else 0)
        if _pw(_fh) + _pw(_oh) < _pw(_th):
            _valid = False
            break
    if _valid and (_pos, _neg) not in _seen_p:
        _seen_p.add((_pos, _neg))
        _gval = (1 if (_pos & GOAL_MASK) else 0) - (1 if (_neg & GOAL_MASK) else 0)
        PAGODAS.append((_pos, _neg, _gval))


def pagoda_ok(mask: int) -> bool:
    for pos, neg, gval in PAGODAS:
        if (mask & pos).bit_count() - (mask & neg).bit_count() < gval:
            return False
    return True


def holes_to_mask(holes: list[int] | frozenset[int]) -> int:
    m = 0
    for h in holes:
        m |= HOLE_BIT[h]
    return m


def mask_to_frozenset(mask: int) -> frozenset[int]:
    return frozenset(h for h in HOLES if mask & HOLE_BIT[h])


def _is_goal_state(mask: int) -> bool:
    return mask == GOAL_MASK


# Curated 8 diverse deterministic boards on the 33-hole English cross.
# All boards are classic or reverse-play verified solvable to center hole 17.
BOARDS: list[dict[str, Any]] = [
    {
        "level_id": "endgame_6peg",
        "name": "Corner Endgame (6 pegs)",
        "tier": "warmup",
        "description": "Compact 6-peg endgame position derived from the canonical English Cross (5 moves to center).",
        "holes": [17, 18, 24, 25, 26, 33],
    },
    {
        "level_id": "plus_midgame_9peg",
        "name": "Symmetric Plus (9 pegs)",
        "tier": "easy",
        "description": "Classic 9-peg symmetric plus formation around center hole 17.",
        "holes": [2, 5, 10, 15, 16, 18, 19, 24, 29],
    },
    {
        "level_id": "fireplace_11peg",
        "name": "Fireplace Formation (11 pegs)",
        "tier": "easy",
        "description": "Classic 11-peg Peg Solitaire Fireplace pattern.",
        "holes": [1, 2, 3, 4, 5, 6, 9, 10, 11, 16, 18],
    },
    {
        "level_id": "pyramid_16peg",
        "name": "Pyramid (16 pegs)",
        "tier": "medium",
        "description": "Classic 16-peg symmetric pyramid formation.",
        "holes": [5, 9, 10, 11, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27],
    },
    {
        "level_id": "midgame_20peg",
        "name": "Asymmetric Midgame (20 pegs)",
        "tier": "hard",
        "description": "20-peg asymmetric English Cross midgame snapshot (12 moves played, 19 to center).",
        "holes": [3, 6, 8, 9, 10, 11, 13, 16, 17, 18, 20, 21, 22, 23, 24, 25, 26, 27, 31, 33],
    },
    {
        "level_id": "midgame_24peg",
        "name": "Wide Midgame (24 pegs)",
        "tier": "hard",
        "description": "24-peg English Cross midgame snapshot (8 moves played, 23 to center).",
        "holes": [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 13, 15, 16, 17, 18, 20, 21, 23, 24, 25, 26, 27, 31, 33],
    },
    {
        "level_id": "early_28peg",
        "name": "Early Opening (28 pegs)",
        "tier": "expert",
        "description": "28-peg English Cross opening snapshot (4 moves played, 27 to center).",
        "holes": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27, 28, 33],
    },
    {
        "level_id": "english_cross_full_32peg",
        "name": "Standard English Cross (32 pegs)",
        "tier": "expert",
        "description": "Canonical 33-hole English Peg Solitaire with center hole 17 empty (31 moves to center).",
        "holes": [h for h in HOLES if h != 17],
    },
]

def _reconstruct(parent: dict[int, tuple[int, tuple[int, int, int]]], state: int) -> list[tuple[int, int, int]]:
    path: list[tuple[int, int, int]] = []
    cur = state
    while cur in parent:
        prev, mv = parent[cur]
        path.append(mv)
        cur = prev
    path.reverse()
    return path


def verify_replay_upstream(initial_holes: list[int], moves: list[tuple[int, int, int]]) -> tuple[int, bool, list[dict[str, int]]]:
    """Step-by-step verification against unmodified upstream utils.py."""
    state = frozenset(initial_holes)
    actions_out: list[dict[str, int]] = []
    for fh, oh, th in moves:
        valid = utils.get_valid_moves(state)
        if (fh, oh, th) not in valid:
            raise AssertionError(f"Illegal move {(fh, oh, th)} from state {sorted(state)}")
        state = utils.apply_move(state, (fh, oh, th))
        actions_out.append({"from": fh, "over": oh, "to": th})
    remaining = utils.count_pegs(state)
    solved = bool(utils.is_goal_state_version_a(state))
    return remaining, solved, actions_out


def solve_baseline_dfs(initial_mask: int, max_expanded: int = 50000) -> dict[str, Any]:
    """Deterministic LIFO DFS matching upstream b_dfs.py canonical move order."""
    t0 = time.perf_counter()
    if _is_goal_state(initial_mask):
        return {
            "solved": True,
            "moves": [],
            "final_pegs": initial_mask.bit_count(),
            "nodes_expanded": 1,
            "visited": 1,
            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 3),
            "termination": "solved",
        }

    stack: list[int] = [initial_mask]
    visited: set[int] = {initial_mask}
    parent: dict[int, tuple[int, tuple[int, int, int]]] = {}
    expanded = 0
    best_state = initial_mask
    best_pegs = initial_mask.bit_count()

    while stack:
        if expanded >= max_expanded:
            return {
                "solved": False,
                "moves": _reconstruct(parent, best_state),
                "final_pegs": best_pegs,
                "nodes_expanded": expanded,
                "visited": len(visited),
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 3),
                "termination": "budget_exceeded",
            }
        cur = stack.pop()
        expanded += 1
        if _is_goal_state(cur):
            return {
                "solved": True,
                "moves": _reconstruct(parent, cur),
                "final_pegs": 1,
                "nodes_expanded": expanded,
                "visited": len(visited),
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 3),
                "termination": "solved",
            }
        # Push in reverse canonical order (LIFO), matching upstream b_dfs.py
        children: list[tuple[int, tuple[int, int, int]]] = []
        for fh, oh, th, req, to_b, flip in MOVES_CANONICAL:
            if (cur & req) == req and not (cur & to_b):
                children.append((cur ^ flip, (fh, oh, th)))
        for nxt, mv in reversed(children):
            if nxt not in visited:
                visited.add(nxt)
                parent[nxt] = (cur, mv)
                stack.append(nxt)
                p = nxt.bit_count()
                if p < best_pegs:
                    best_pegs = p
                    best_state = nxt

    return {
        "solved": False,
        "moves": _reconstruct(parent, best_state),
        "final_pegs": best_pegs,
        "nodes_expanded": expanded,
        "visited": len(visited),
        "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 3),
        "termination": "exhausted",
    }


def solve_tas_d4_pagoda(initial_mask: int, max_expanded: int = 500000) -> dict[str, Any]:
    """Deterministic D4-symmetry + BCG pagoda + mod-3 diagonal parity pruned DFS."""
    t0 = time.perf_counter()
    if _is_goal_state(initial_mask):
        return {
            "solved": True,
            "moves": [],
            "final_pegs": initial_mask.bit_count(),
            "nodes_expanded": 1,
            "visited": 1,
            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 3),
            "termination": "solved",
        }

    if not parity_ok(initial_mask) or not pagoda_ok(initial_mask):
        return {
            "solved": False,
            "moves": [],
            "final_pegs": initial_mask.bit_count(),
            "nodes_expanded": 1,
            "visited": 1,
            "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 3),
            "termination": "pruned_unsolvable",
        }

    stack: list[int] = [initial_mask]
    seen_canon: set[int] = {canonical_mask(initial_mask)}
    parent: dict[int, tuple[int, tuple[int, int, int]]] = {}
    expanded = 0
    best_state = initial_mask
    best_pegs = initial_mask.bit_count()

    while stack:
        if expanded >= max_expanded:
            return {
                "solved": False,
                "moves": _reconstruct(parent, best_state),
                "final_pegs": best_pegs,
                "nodes_expanded": expanded,
                "visited": len(seen_canon),
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 3),
                "termination": "budget_exceeded",
            }
        cur = stack.pop()
        expanded += 1
        if _is_goal_state(cur):
            return {
                "solved": True,
                "moves": _reconstruct(parent, cur),
                "final_pegs": 1,
                "nodes_expanded": expanded,
                "visited": len(seen_canon),
                "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 3),
                "termination": "solved",
            }

        children: list[tuple[int, tuple[int, int, int]]] = []
        for fh, oh, th, req, to_b, flip in MOVES_HEURISTIC:
            if (cur & req) == req and not (cur & to_b):
                nxt = cur ^ flip
                if pagoda_ok(nxt):
                    children.append((nxt, (fh, oh, th)))

        for nxt, mv in reversed(children):
            ck = canonical_mask(nxt)
            if ck not in seen_canon:
                seen_canon.add(ck)
                parent[nxt] = (cur, mv)
                stack.append(nxt)
                p = nxt.bit_count()
                if p < best_pegs:
                    best_pegs = p
                    best_state = nxt

    return {
        "solved": False,
        "moves": _reconstruct(parent, best_state),
        "final_pegs": best_pegs,
        "nodes_expanded": expanded,
        "visited": len(seen_canon),
        "elapsed_ms": round((time.perf_counter() - t0) * 1000.0, 3),
        "termination": "exhausted",
    }


def _sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def build_replay(board: dict[str, Any], policy: str, res: dict[str, Any]) -> dict[str, Any]:
    initial_holes = sorted(board["holes"])
    remaining, solved, actions = verify_replay_upstream(initial_holes, res["moves"])
    assert remaining == res["final_pegs"], f"Peg count mismatch: {remaining} vs {res['final_pegs']}"
    assert solved == res["solved"], f"Solved mismatch: {solved} vs {res['solved']}"

    actions_sha = _sha256_json(actions)
    state_obj = {
        "initial_holes": initial_holes,
        "final_pegs_remaining": remaining,
        "solved": solved,
        "goal_hole": CENTER_HOLE,
    }
    state_sha = _sha256_json(state_obj)
    det_sha = _sha256_json({
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{board['level_id']}_{policy}",
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": remaining,
        "frames_or_moves": len(actions),
        "solved": solved,
    })

    agent_id = "baseline_dfs_canonical" if policy == "baseline" else "tas_d4_pagoda_dfs"
    notes = (
        f"{board['name']} ({board['tier']}) | initial_pegs={len(initial_holes)} | "
        f"policy={policy} | solved={solved} | final_pegs={remaining} | "
        f"moves={len(actions)} | expanded={res['nodes_expanded']} | "
        f"term={res['termination']} | verified step-by-step against unmodified upstream utils.py."
    )
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{board['level_id']}_{policy}",
        "rng_seed": 0,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": remaining,
        "frames_or_moves": len(actions),
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": det_sha,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": True,
        "solved": solved,
        "is_cleared": solved,
        "notes": notes,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "excluded_files": ["d_dfs_random.py"],
            "board_type": "english_33_hole",
            "goal_hole": CENTER_HOLE,
            "initial_pegs": len(initial_holes),
            "difficulty_tier": board["tier"],
            "policy": policy,
            "solved": solved,
            "is_cleared": solved,
            "final_pegs_remaining": remaining,
            "moves_count": len(actions),
            "nodes_expanded": res["nodes_expanded"],
            "visited_states": res["visited"],
            "termination": res["termination"],
            "elapsed_ms": res["elapsed_ms"],
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_peg_solitaire adapter benchmark.")
    parser.add_argument("--out-runs", type=Path, required=True, help="Output directory for replay JSONs")
    parser.add_argument("--out-summary", type=Path, required=True, help="Output summary JSON path")
    parser.add_argument("--baseline-budget", type=int, default=50000)
    parser.add_argument("--tas-budget", type=int, default=500000)
    args = parser.parse_args()

    args.out_runs.mkdir(parents=True, exist_ok=True)
    args.out_summary.parent.mkdir(parents=True, exist_ok=True)

    # Sanity-check pagoda soundness at runtime
    assert len(PAGODAS) >= 1, "Expected at least one sound BCG pagoda function"

    summary_rows: list[dict[str, Any]] = []
    double_run_ok = True

    for board in BOARDS:
        mask = holes_to_mask(board["holes"])
        for policy in ("baseline", "tas"):
            if policy == "baseline":
                r1 = solve_baseline_dfs(mask, max_expanded=args.baseline_budget)
                r2 = solve_baseline_dfs(mask, max_expanded=args.baseline_budget)
            else:
                r1 = solve_tas_d4_pagoda(mask, max_expanded=args.tas_budget)
                r2 = solve_tas_d4_pagoda(mask, max_expanded=args.tas_budget)

            rep1 = build_replay(board, policy, r1)
            rep2 = build_replay(board, policy, r2)

            match = (
                rep1["determinism_hash"] == rep2["determinism_hash"]
                and rep1["extra"]["actions_sha256"] == rep2["extra"]["actions_sha256"]
                and rep1["extra"]["state_sha256"] == rep2["extra"]["state_sha256"]
            )
            if not match:
                double_run_ok = False
                raise AssertionError(f"Non-deterministic replay on {board['level_id']}_{policy}")

            fname = f"{GAME_ID}_{board['level_id']}_{policy}.json"
            (args.out_runs / fname).write_text(json.dumps(rep1, indent=2) + "\n", encoding="utf-8")

            summary_rows.append({
                "level_id": board["level_id"],
                "tier": board["tier"],
                "initial_pegs": len(board["holes"]),
                "policy": policy,
                "solved": rep1["solved"],
                "final_pegs": rep1["final_score"],
                "moves": rep1["frames_or_moves"],
                "nodes_expanded": rep1["extra"]["nodes_expanded"],
                "visited": rep1["extra"]["visited_states"],
                "termination": rep1["extra"]["termination"],
                "elapsed_ms": rep1["extra"]["elapsed_ms"],
                "replay_file": fname,
                "determinism_hash": rep1["determinism_hash"],
                "actions_sha256": rep1["extra"]["actions_sha256"],
                "state_sha256": rep1["extra"]["state_sha256"],
                "double_run_match": match,
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "excluded_files": ["d_dfs_random.py"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "pagodas_verified": len(PAGODAS),
        "double_run_all_match": double_run_ok,
        "runs_count": len(summary_rows),
        "baseline_budget": args.baseline_budget,
        "tas_budget": args.tas_budget,
        "rows": summary_rows,
    }
    args.out_summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(summary_rows)} replays; double_run_all_match={double_run_ok}; pagodas={len(PAGODAS)}")
    for row in summary_rows:
        print(
            f"{row['level_id']:26s} | {row['policy']:8s} | init={row['initial_pegs']:2d} | "
            f"solved={str(row['solved']):5s} | pegs={row['final_pegs']:2d} | moves={row['moves']:2d} | "
            f"exp={row['nodes_expanded']:6d} | term={row['termination']:17s} | {row['elapsed_ms']:7.2f}ms"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
