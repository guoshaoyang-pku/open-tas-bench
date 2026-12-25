#!/usr/bin/env python3
"""CLI runner & double-run verifier for ext_py_sokobot (rumbleFTW/sokobot)."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from adapter import (
    CURATED_LEVELS,
    GAME_ID,
    build_replay_record,
    cross_check_upstream,
    load_curated_boards,
    replay_actions,
    solve_baseline_bfs,
    solve_tas_astar_deadlock,
)


def cmd_run(args: argparse.Namespace) -> int:
    boards = load_curated_boards(args.repo_path)
    if args.levels:
        wanted = set(args.levels)
        boards = [b for b in boards if b.level_id in wanted]
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    summary_rows = []
    for board in boards:
        # 1. Baseline BFS (upstream move order + corner check + visited set)
        bfs_res = solve_baseline_bfs(
            board,
            max_expansions=args.bfs_max_expansions,
            time_limit_sec=args.bfs_time_limit,
        )
        bfs_rec = build_replay_record(
            board,
            agent_id="baseline_bfs",
            solver_name="bfs_upstream_order_corner_prune",
            solver_res=bfs_res,
            repo_path=args.repo_path,
        )
        bfs_path = out_dir / f"{GAME_ID}_{board.level_id}_baseline_bfs.json"
        bfs_path.write_text(json.dumps(bfs_rec, separators=(",", ":")) + "\n", encoding="utf-8")

        # 2. Optimal TAS A* + reverse-push matching + deadlock pruning
        astar_res = solve_tas_astar_deadlock(
            board,
            max_expansions=args.astar_max_expansions,
            time_limit_sec=args.astar_time_limit,
        )
        astar_rec = build_replay_record(
            board,
            agent_id="tas_astar_deadlock",
            solver_name="astar_w1_bipartite_push_deadlock",
            solver_res=astar_res,
            repo_path=args.repo_path,
        )
        astar_path = out_dir / f"{GAME_ID}_{board.level_id}_tas_astar_deadlock.json"
        astar_path.write_text(json.dumps(astar_rec, separators=(",", ":")) + "\n", encoding="utf-8")

        summary_rows.append((bfs_rec, bfs_path.name))
        summary_rows.append((astar_rec, astar_path.name))
        print(
            f"[{board.level_id}] "
            f"BFS: solved={bfs_rec['solved']} moves={bfs_rec['extra']['move_count']} "
            f"pushes={bfs_rec['extra']['push_count']} exp={bfs_rec['extra']['expanded_states']} "
            f"t={bfs_rec['extra']['solve_elapsed_sec']:.4f}s | "
            f"A*: solved={astar_rec['solved']} moves={astar_rec['extra']['move_count']} "
            f"pushes={astar_rec['extra']['push_count']} exp={astar_rec['extra']['expanded_states']} "
            f"pruned={astar_rec['extra']['deadlocks_pruned']} "
            f"opt={astar_rec['extra']['optimal_proven']} "
            f"t={astar_rec['extra']['solve_elapsed_sec']:.4f}s"
        )

    print(f"Wrote {len(summary_rows)} replays to {out_dir}")
    return 0


def cmd_verify(args: argparse.Namespace) -> int:
    boards_by_id = {b.level_id: b for b in load_curated_boards(args.repo_path)}
    files = [Path(p) for p in args.verify_files]
    if not files:
        print("No files passed to --verify-files", file=sys.stderr)
        return 1
    ok = 0
    failed = 0
    for fp in sorted(files):
        rec = json.loads(fp.read_text(encoding="utf-8"))
        lid = rec["level_id"]
        board = boards_by_id[lid]
        r1 = replay_actions(board, rec["actions"])
        r2 = replay_actions(board, rec["actions"])
        upstream_ok = cross_check_upstream(args.repo_path, board, rec["actions"]) if rec["actions"] else r1["solved"]
        matches = (
            r1["determinism_hash"] == r2["determinism_hash"] == rec["determinism_hash"]
            and r1["state_sha256"] == r2["state_sha256"] == rec["extra"]["state_sha256"]
            and r1["actions_sha256"] == r2["actions_sha256"] == rec["extra"]["actions_sha256"]
            and r1["final_score"] == rec["final_score"]
            and r1["frames_or_moves"] == rec["frames_or_moves"]
            and r1["solved"] == rec["solved"] == rec["extra"]["solved"]
            and (upstream_ok if r1["solved"] else True)
        )
        status = "PASS" if matches else "FAIL"
        if matches:
            ok += 1
        else:
            failed += 1
        print(
            f"{status} {fp.name} solved={r1['solved']} moves={r1['move_count']} pushes={r1['push_count']} "
            f"det={r1['determinism_hash'][:19]}... act={r1['actions_sha256'][:19]}... "
            f"state={r1['state_sha256'][:19]}... upstream={upstream_ok}"
        )
    print(f"Double-run verify: {ok}/{ok + failed} passed")
    return 0 if failed == 0 else 1


def main() -> int:
    ap = argparse.ArgumentParser(description="ext_py_sokobot adapter CLI")
    ap.add_argument("--repo-path", required=True, help="Path to rumbleFTW/sokobot checkout")
    ap.add_argument("--mode", choices=("all", "verify"), default="all")
    ap.add_argument("--levels", nargs="*", help=f"Subset of {[x[0] for x in CURATED_LEVELS]}")
    ap.add_argument("--out-dir", default="submissions/runs")
    ap.add_argument("--bfs-max-expansions", type=int, default=250000)
    ap.add_argument("--bfs-time-limit", type=float, default=15.0)
    ap.add_argument("--astar-max-expansions", type=int, default=500000)
    ap.add_argument("--astar-time-limit", type=float, default=30.0)
    ap.add_argument("--verify-files", nargs="*", default=[])
    args = ap.parse_args()
    if args.mode == "verify":
        return cmd_verify(args)
    return cmd_run(args)


if __name__ == "__main__":
    raise SystemExit(main())
