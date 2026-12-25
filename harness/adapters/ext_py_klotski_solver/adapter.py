#!/usr/bin/env python3
"""open-tas-bench adapter for zFa3/KlotskiSolver (MIT, commit f9dbb4c06b91512d1e7a29607452c8628218d566).

Curates 8 diverse Klotski / Hua Rong Dao boards from upstream src/Custom Positions.txt
(including the classic default 116-move Heng Dao Li Ma position), benchmarks a deterministic
greedy Manhattan baseline against an exact symmetry-canonicalized BFS optimal solver
(minimizing single-unit move_count), verifies every replay step-by-step against the
unmodified upstream engine (legal_moves, playMove, drawShadow, isWon), and performs
100% double-run determinism checks.
"""
from __future__ import annotations

import argparse
import hashlib
import heapq
import importlib.util
import json
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_klotski_solver"
UPSTREAM_REPO = "zFa3/KlotskiSolver"
UPSTREAM_URL = "https://github.com/zFa3/KlotskiSolver"
COMMIT_SHA = "f9dbb4c06b91512d1e7a29607452c8628218d566"
LICENSE = "MIT"
METRIC_LABEL = "move_count (minimize single-unit slides to exit)"

HERE = Path(__file__).resolve().parent
UPSTREAM_FILE = HERE / "upstream" / "src" / "KlotskiV1.1.4.py"

# 8 curated diverse boards directly from upstream src/Custom Positions.txt
# Legend: 0=empty, 1=vertical 2x1, 2=general 2x2, 3=soldier 1x1, 4=horizontal 1x2
BOARDS: list[dict[str, Any]] = [
    {
        "level_id": "custom_15_easy_29",
        "difficulty_tier": "easy",
        "source": "upstream_custom_positions_idx15",
        "description": "General surrounded by sixteen 1x1 soldiers (2 empty cells)",
        "board": [
            [0, 2, 0, 0],
            [3, 3, 3, 3],
            [3, 3, 3, 3],
            [3, 3, 3, 3],
            [3, 3, 3, 3],
        ],
    },
    {
        "level_id": "custom_07_easy_27",
        "difficulty_tier": "easy",
        "source": "upstream_custom_positions_idx07",
        "description": "Symmetric twin vertical flanks with 8 soldiers (2 empty cells)",
        "board": [
            [3, 2, 0, 3],
            [3, 0, 0, 3],
            [1, 3, 3, 1],
            [0, 3, 3, 0],
            [3, 0, 0, 3],
        ],
    },
    {
        "level_id": "custom_02_open_36",
        "difficulty_tier": "easy",
        "source": "upstream_custom_positions_idx02",
        "description": "Open asymmetric layout with 4 empty cells",
        "board": [
            [0, 3, 4, 0],
            [0, 1, 2, 0],
            [0, 0, 0, 0],
            [4, 1, 4, 0],
            [4, 0, 3, 0],
        ],
    },
    {
        "level_id": "custom_03_med_44",
        "difficulty_tier": "medium",
        "source": "upstream_custom_positions_idx03",
        "description": "Mid-board general flanked by soldiers and dual bottom horizontals",
        "board": [
            [1, 1, 0, 0],
            [0, 0, 4, 0],
            [3, 2, 0, 3],
            [3, 0, 0, 3],
            [4, 0, 4, 0],
        ],
    },
    {
        "level_id": "custom_13_corridor_82",
        "difficulty_tier": "medium",
        "source": "upstream_custom_positions_idx13",
        "description": "Narrow four-horizontal-bar corridor blocking bottom-left general",
        "board": [
            [1, 1, 0, 0],
            [0, 0, 4, 0],
            [3, 3, 4, 0],
            [2, 0, 4, 0],
            [0, 0, 4, 0],
        ],
    },
    {
        "level_id": "classic_hengdaolima_116",
        "difficulty_tier": "hard",
        "source": "upstream_default_position_heng_dao_li_ma",
        "description": "Classic Hua Rong Dao / Heng Dao Li Ma (横刀立马, default upstream board)",
        "board": [
            [1, 2, 0, 1],
            [0, 0, 0, 0],
            [1, 4, 0, 1],
            [0, 3, 3, 0],
            [3, 0, 0, 3],
        ],
    },
    {
        "level_id": "custom_05_hard_131",
        "difficulty_tier": "hard",
        "source": "upstream_custom_positions_idx05",
        "description": "Asymmetric guard formation with double bottom horizontal lock",
        "board": [
            [3, 2, 0, 3],
            [1, 0, 0, 1],
            [0, 1, 0, 0],
            [3, 0, 0, 3],
            [4, 0, 4, 0],
        ],
    },
    {
        "level_id": "custom_10_extreme_179",
        "difficulty_tier": "extreme",
        "source": "upstream_custom_positions_idx10",
        "description": "Deepest solvable position in upstream Custom Positions.txt",
        "board": [
            [1, 3, 3, 3],
            [0, 1, 2, 0],
            [1, 0, 0, 0],
            [0, 4, 0, 3],
            [0, 0, 4, 0],
        ],
    },
]


def load_upstream(path: Path | None = None):
    target = path or UPSTREAM_FILE
    spec = importlib.util.spec_from_file_location("klotski_upstream_v114", str(target))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Failed to load upstream module from {target}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def anchors_tuple(board: list[list[int]]) -> tuple[int, ...]:
    return tuple(v if v > 0 else 0 for row in board for v in row)


def canonical_key(board: list[list[int]]) -> tuple[int, ...]:
    """Canonicalize board under horizontal mirror symmetry (goal col 1 is symmetric)."""
    t1 = anchors_tuple(board)
    m = [0] * 20
    for r in range(5):
        base = r * 4
        for c in range(4):
            v = t1[base + c]
            if v == 1 or v == 3:
                m[base + (3 - c)] = v
            elif v == 2 or v == 4:
                m[base + (2 - c)] = v
    t2 = tuple(m)
    return t1 if t1 <= t2 else t2


def find_general(board: list[list[int]]) -> tuple[int, int]:
    for r in range(5):
        for c in range(4):
            if board[r][c] == 2:
                return r, c
    raise ValueError("Board missing General (pieceType=2)")


def general_manhattan(board: list[list[int]]) -> int:
    gr, gc = find_general(board)
    return abs(gr - 3) + abs(gc - 1)


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def format_action(move: list[tuple[int, int]]) -> dict[str, Any]:
    (r1, c1), (r2, c2) = move
    dr, dc = r2 - r1, c2 - c1
    direction = {(0, 1): "R", (0, -1): "L", (1, 0): "D", (-1, 0): "U"}[(dr, dc)]
    return {"from": [r1, c1], "to": [r2, c2], "dir": direction}


def replay_verify(up, initial_board: list[list[int]], actions: list[dict[str, Any]]) -> tuple[bool, list[list[int]], int]:
    """Step-by-step verify every action against unmodified upstream legal_moves/playMove/drawShadow/isWon."""
    cur = up.drawShadow([r[:] for r in initial_board])
    for idx, act in enumerate(actions):
        mv = [(act["from"][0], act["from"][1]), (act["to"][0], act["to"][1])]
        legal = up.legal_moves(cur)
        if mv not in legal:
            raise AssertionError(f"Illegal move at step {idx}: {mv}")
        cur = up.playMove([r[:] for r in cur], mv)
        expected = up.drawShadow([r[:] for r in cur])
        if cur != expected:
            raise AssertionError(f"Shadow mismatch at step {idx}")
    return bool(up.isWon(cur)), cur, general_manhattan(cur)


def reconstruct_moves(
    parent: dict[tuple[int, ...], tuple[tuple[int, ...] | None, list[tuple[int, int]] | None]],
    goal_state: tuple[int, ...],
) -> list[dict[str, Any]]:
    rev: list[dict[str, Any]] = []
    cur: tuple[int, ...] | None = goal_state
    while cur is not None:
        prev, mv = parent[cur]
        if mv is not None:
            rev.append(format_action(mv))
        cur = prev
    rev.reverse()
    return rev


def solve_baseline_gbfs(up, initial_board: list[list[int]], max_expanded: int = 25000) -> dict[str, Any]:
    """Deterministic Greedy Best-First Search on General Manhattan distance to (3,1)."""
    t0 = time.perf_counter()
    s0 = up.drawShadow([r[:] for r in initial_board])
    k0 = tuple(v for r in s0 for v in r)
    if up.isWon(s0):
        return {
            "solved": True,
            "actions": [],
            "expanded": 1,
            "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
            "best_manhattan": 0,
        }

    parent: dict[tuple[int, ...], tuple[tuple[int, ...] | None, list[tuple[int, int]] | None]] = {k0: (None, None)}
    visited = {k0}
    counter = 0
    h0 = general_manhattan(s0)
    heap: list[tuple[int, int, tuple[int, ...], list[list[int]]]] = [(h0, counter, k0, s0)]
    best_h = h0
    best_state = k0
    expanded = 0

    while heap and expanded < max_expanded:
        h, _, sk, cur = heapq.heappop(heap)
        expanded += 1
        if h < best_h:
            best_h = h
            best_state = sk
        if up.isWon(cur):
            actions = reconstruct_moves(parent, sk)
            return {
                "solved": True,
                "actions": actions,
                "expanded": expanded,
                "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
                "best_manhattan": 0,
            }
        for mv in up.legal_moves(cur):
            nb = up.playMove([r[:] for r in cur], mv)
            nk = tuple(v for r in nb for v in r)
            if nk not in visited:
                visited.add(nk)
                parent[nk] = (sk, mv)
                counter += 1
                nh = general_manhattan(nb)
                heapq.heappush(heap, (nh, counter, nk, nb))

    actions = reconstruct_moves(parent, best_state)
    return {
        "solved": False,
        "actions": actions,
        "expanded": expanded,
        "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
        "best_manhattan": best_h,
    }


def solve_optimal_bfs_canonical(up, initial_board: list[list[int]], max_expanded: int = 200000) -> dict[str, Any]:
    """Exact BFS with horizontal-mirror canonical state pruning (guaranteed minimum move_count)."""
    t0 = time.perf_counter()
    s0 = up.drawShadow([r[:] for r in initial_board])
    sk0 = tuple(v for r in s0 for v in r)
    if up.isWon(s0):
        return {
            "solved": True,
            "actions": [],
            "expanded": 1,
            "visited_canonical": 1,
            "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
        }

    parent: dict[tuple[int, ...], tuple[tuple[int, ...] | None, list[tuple[int, int]] | None]] = {sk0: (None, None)}
    visited_canon = {canonical_key(s0)}
    q: deque[tuple[list[list[int]], tuple[int, ...]]] = deque([(s0, sk0)])
    expanded = 0

    while q and expanded < max_expanded:
        cur, sk = q.popleft()
        expanded += 1
        for mv in up.legal_moves(cur):
            nb = up.playMove([r[:] for r in cur], mv)
            nk = tuple(v for r in nb for v in r)
            if up.isWon(nb):
                parent[nk] = (sk, mv)
                actions = reconstruct_moves(parent, nk)
                return {
                    "solved": True,
                    "actions": actions,
                    "expanded": expanded,
                    "visited_canonical": len(visited_canon),
                    "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
                }
            ck = canonical_key(nb)
            if ck not in visited_canon:
                visited_canon.add(ck)
                parent[nk] = (sk, mv)
                q.append((nb, nk))

    return {
        "solved": False,
        "actions": [],
        "expanded": expanded,
        "visited_canonical": len(visited_canon),
        "elapsed_ms": (time.perf_counter() - t0) * 1000.0,
    }


def run_once(up, spec: dict[str, Any], policy: str) -> dict[str, Any]:
    if policy == "baseline":
        res = solve_baseline_gbfs(up, spec["board"])
        agent_id = "baseline_greedy_manhattan"
    elif policy == "tas":
        res = solve_optimal_bfs_canonical(up, spec["board"])
        agent_id = "tas_bfs_canonical_optimal"
    else:
        raise ValueError(f"Unknown policy: {policy}")

    solved, final_board, final_manhattan = replay_verify(up, spec["board"], res["actions"])
    assert solved == res["solved"], f"Verify mismatch for {spec['level_id']} ({policy})"
    actions_sha256 = sha256_json(res["actions"])
    state_sha256 = sha256_json(final_board)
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
            f"{spec['description']} | policy={policy} | solved={solved} | "
            f"moves={len(res['actions'])} | expanded={res['expanded']} | "
            f"verified step-by-step against upstream KlotskiV1.1.4.py."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "difficulty_tier": spec["difficulty_tier"],
            "board_source": spec["source"],
            "policy": policy,
            "solved": solved,
            "is_cleared": solved,
            "move_count": len(res["actions"]),
            "expanded_nodes": res["expanded"],
            "visited_canonical": res.get("visited_canonical"),
            "elapsed_ms": round(res["elapsed_ms"], 3),
            "final_general_manhattan": final_manhattan,
            "actions_sha256": f"sha256:{actions_sha256}",
            "state_sha256": f"sha256:{state_sha256}",
            "initial_board": spec["board"],
            "final_board": final_board,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--upstream", type=Path, default=UPSTREAM_FILE)
    parser.add_argument("--out-dir", type=Path, default=HERE / "out")
    parser.add_argument("--summary", type=Path, default=HERE / "summary.json")
    args = parser.parse_args()

    up = load_upstream(args.upstream)
    args.out_dir.mkdir(parents=True, exist_ok=True)

    rows = []
    for spec in BOARDS:
        for policy in ("baseline", "tas"):
            r1 = run_once(up, spec, policy)
            r2 = run_once(up, spec, policy)
            assert r1["determinism_hash"] == r2["determinism_hash"], f"Determinism mismatch on {r1['level_id']}"
            assert r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
            assert r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
            fname = f"{GAME_ID}_{spec['level_id']}_{policy}.json"
            out_path = args.out_dir / fname
            out_path.write_text(json.dumps(r1, indent=2), encoding="utf-8")
            rows.append({
                "file": fname,
                "level_id": spec["level_id"],
                "difficulty_tier": spec["difficulty_tier"],
                "policy": policy,
                "solved": r1["solved"],
                "move_count": r1["frames_or_moves"],
                "expanded_nodes": r1["extra"]["expanded_nodes"],
                "elapsed_ms": r1["extra"]["elapsed_ms"],
                "determinism_hash": r1["determinism_hash"],
                "actions_sha256": r1["extra"]["actions_sha256"],
                "state_sha256": r1["extra"]["state_sha256"],
            })
            print(
                f"{spec['level_id']:24s} | {policy:8s} | solved={str(r1['solved']):5s} | "
                f"moves={r1['frames_or_moves']:4d} | exp={r1['extra']['expanded_nodes']:6d} | "
                f"ms={r1['extra']['elapsed_ms']:7.1f} | {r1['determinism_hash'][:22]}..."
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "total_runs": len(rows),
        "double_run_verified": len(rows),
        "runs": rows,
    }
    args.summary.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"DONE: {len(rows)} replays written to {args.out_dir} and summary to {args.summary}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
