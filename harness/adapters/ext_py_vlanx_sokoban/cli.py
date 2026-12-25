#!/usr/bin/env python3
"""Benchmark & replay generator for ext_py_vlanx_sokoban."""
from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from adapter import (  # noqa: E402
    COMMIT_SHA,
    COMMIT_SHORT,
    CURATED_LEVELS,
    GAME_ID,
    LICENSE,
    METRIC_LABEL,
    UPSTREAM_REPO,
    UPSTREAM_URL,
    VlanxSokobanShim,
    double_run_verify,
    parse_board_from_map,
    solve_push_astar,
    verify_update_keeper_transition,
)


def make_replay(
    level_meta: dict[str, str],
    variant: str,
    agent_id: str,
    result: dict,
    snap: dict,
    det_hash: str,
    actions_sha: str,
    state_sha: str,
    map_sha: str,
    width: int,
    height: int,
    double_ok: bool,
    update_keeper_ok: bool | None,
    opt_moves: int | None,
    verified_at: str,
) -> dict:
    solved = bool(snap["solved"])
    moves = int(snap["moves"])
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_meta["level_id"],
        "rng_seed": 0,
        "tick_rate_hz": 1,
        "actions": result["actions"],
        "final_score": moves if solved else 10000 + moves,
        "frames_or_moves": int(snap["steps"]),
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": det_hash,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": bool(double_ok),
        "solved": solved,
        "notes": (
            f"{UPSTREAM_REPO} ({COMMIT_SHORT}, {LICENSE}); "
            f"level={level_meta['file']}, difficulty={level_meta['difficulty']}, "
            f"variant={variant}, solved={solved}, moves={moves}, pushes={snap['pushes']}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "upstream_commit": COMMIT_SHA,
            "license": LICENSE,
            "level_file": level_meta["file"],
            "difficulty": level_meta["difficulty"],
            "level_note": level_meta["note"],
            "variant": variant,
            "map_sha256": map_sha,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "width": width,
            "height": height,
            "total_boxes": snap["total_boxes"],
            "boxes_on_goal": snap["boxes_on_goal"],
            "solved": solved,
            "moves": moves,
            "pushes": snap["pushes"],
            "invalid_moves": snap["invalid_moves"],
            "upstream_reduce_score": snap["upstream_reduce_score"],
            "exact_optimal": bool(result["exact_optimal"]),
            "optimal_moves_ref": opt_moves,
            "expanded_nodes": result["expanded_nodes"],
            "solve_ms": result["elapsed_ms"],
            "double_run_hash_match": bool(double_ok),
            "update_keeper_new_map_verified": update_keeper_ok,
            "action_encoding": "wasd (upstream Game.move directions)",
        },
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--upstream-dir", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--summary-out", required=True)
    ap.add_argument("--opt-max-expansions", type=int, default=250000)
    ap.add_argument("--opt-timeout-s", type=float, default=30.0)
    ap.add_argument("--base-max-expansions", type=int, default=5000)
    ap.add_argument("--base-timeout-s", type=float, default=5.0)
    args = ap.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_rows = []
    all_ok = True

    for lvl in CURATED_LEVELS:
        shim = VlanxSokobanShim(args.upstream_dir, lvl["file"])
        board = parse_board_from_map(shim.game.map)

        opt_res = solve_push_astar(
            board,
            mode="optimal_moves",
            max_expansions=args.opt_max_expansions,
            timeout_s=args.opt_timeout_s,
        )
        base_res = solve_push_astar(
            board,
            mode="baseline_greedy",
            max_expansions=args.base_max_expansions,
            timeout_s=args.base_timeout_s,
        )

        opt_moves_ref = opt_res["moves"] if (opt_res["solved"] and opt_res["exact_optimal"]) else None

        for variant, agent_id, res in (
            ("baseline", "baseline_greedy_weighted_h100", base_res),
            ("tas_opt", "tas_exact_push_astar_moves", opt_res),
        ):
            ok, snap, det_hash, act_sha, st_sha = double_run_verify(
                args.upstream_dir, lvl["level_id"], lvl["file"], res["actions"], rng_seed=0
            )
            if not ok:
                all_ok = False
            uk_ok = None
            if snap["solved"]:
                uk_ok = verify_update_keeper_transition(args.upstream_dir, lvl["file"], res["actions"])
                if not uk_ok:
                    all_ok = False

            replay = make_replay(
                level_meta=lvl,
                variant=variant,
                agent_id=agent_id,
                result=res,
                snap=snap,
                det_hash=det_hash,
                actions_sha=act_sha,
                state_sha=st_sha,
                map_sha=shim.map_sha256,
                width=shim.width,
                height=shim.height,
                double_ok=ok,
                update_keeper_ok=uk_ok,
                opt_moves=opt_moves_ref,
                verified_at=now_iso,
            )
            fname = f"{GAME_ID}_{lvl['level_id']}_{variant}.json"
            (out_dir / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            summary_rows.append({
                "file": fname,
                "level_id": lvl["level_id"],
                "xsb": lvl["file"],
                "difficulty": lvl["difficulty"],
                "size": f"{shim.width}x{shim.height}",
                "boxes": snap["total_boxes"],
                "variant": variant,
                "solved": snap["solved"],
                "moves": snap["moves"],
                "pushes": snap["pushes"],
                "steps": snap["steps"],
                "invalid_moves": snap["invalid_moves"],
                "exact_optimal": res["exact_optimal"],
                "expanded_nodes": res["expanded_nodes"],
                "solve_ms": res["elapsed_ms"],
                "double_run_ok": ok,
                "update_keeper_ok": uk_ok,
                "determinism_hash": det_hash,
                "actions_sha256": act_sha,
                "state_sha256": st_sha,
            })
            print(
                f"[{lvl['level_id']} | {variant}] solved={snap['solved']} "
                f"moves={snap['moves']} pushes={snap['pushes']} invalid={snap['invalid_moves']} "
                f"exp={res['expanded_nodes']} ms={res['elapsed_ms']} "
                f"double_ok={ok} uk_ok={uk_ok}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "verified_at": now_iso,
        "total_runs": len(summary_rows),
        "solved_runs": sum(1 for r in summary_rows if r["solved"]),
        "double_run_verified": sum(1 for r in summary_rows if r["double_run_ok"]),
        "all_ok": all_ok,
        "runs": summary_rows,
    }
    Path(args.summary_out).write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    if not all_ok:
        sys.exit(2)


if __name__ == "__main__":
    main()
