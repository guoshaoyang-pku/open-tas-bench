#!/usr/bin/env python3
"""CLI runner for ext_py_mtafoya_sokoban benchmark and double-run verification."""
from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path
from typing import Any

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
    MtafoyaSokobanShim,
    double_run_verify,
    solve_sokoban,
)


def _utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def run_suite(
    upstream_dir: Path,
    out_dir: Path,
    summary_out: Path,
    max_expansions_baseline: int = 80000,
    max_expansions_opt: int = 150000,
    max_seconds: float = 20.0,
) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    summary_out.parent.mkdir(parents=True, exist_ok=True)

    results: list[dict[str, Any]] = []
    for spec in CURATED_LEVELS:
        level_id = spec["level_id"]
        init_shim = MtafoyaSokobanShim(upstream_dir, spec)
        map_sha = init_shim.map_sha256

        # Run optimal A* first to record exact reference move count when solved
        opt_res = solve_sokoban(
            upstream_dir,
            spec,
            mode="optimal_moves",
            max_expansions=max_expansions_opt,
            max_seconds=max_seconds,
        )
        base_res = solve_sokoban(
            upstream_dir,
            spec,
            mode="greedy_baseline",
            max_expansions=max_expansions_baseline,
            max_seconds=max_seconds,
        )
        optimal_moves_ref = opt_res["moves"] if opt_res["solved"] else None

        for variant, agent_id, res in (
            ("baseline", "baseline_greedy_weighted_h100", base_res),
            ("tas_opt", "tas_exact_push_astar_moves", opt_res),
        ):
            actions = res["actions"]
            ok, snap, det_hash, actions_sha, state_sha = double_run_verify(
                upstream_dir, spec, actions, rng_seed=0
            )
            solved = bool(snap["solved"])
            if solved != bool(res["solved"]):
                raise RuntimeError(
                    f"Replay mismatch on {level_id} ({variant}): solver={res['solved']} vs replay={solved}"
                )
            # Final score is moves_to_solve (lower is better). For unsolved runs, record
            # actual moves executed plus a clear unsolved flag.
            final_score = int(snap["moves"])
            now = _utc_now()
            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": 1,
                "actions": actions,
                "final_score": final_score,
                "frames_or_moves": int(snap["moves"]),
                "metric_label": METRIC_LABEL,
                "higher_is_better": False,
                "determinism_hash": det_hash,
                "actions_sha256": actions_sha,
                "state_sha256": state_sha,
                "agent_id": agent_id,
                "verified_at": now,
                "verified_double_run": bool(ok),
                "solved": solved,
                "notes": (
                    f"{UPSTREAM_REPO} ({COMMIT_SHORT}, {LICENSE}); "
                    f"source={spec['source']}, difficulty={spec['difficulty']}, "
                    f"variant={variant}, solved={solved}, "
                    f"budget_exceeded={res['budget_exceeded']}, "
                    f"moves={snap['moves']}, pushes={snap['pushes']}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_commit": COMMIT_SHA,
                    "license": LICENSE,
                    "level_source": spec["source"],
                    "difficulty": spec["difficulty"],
                    "level_note": spec["note"],
                    "variant": variant,
                    "map_sha256": map_sha,
                    "actions_sha256": actions_sha,
                    "state_sha256": state_sha,
                    "rows": snap["rows"],
                    "cols": snap["cols"],
                    "total_boxes": snap["total_boxes"],
                    "boxes_on_goal": snap["boxes_on_goal"],
                    "solved": solved,
                    "budget_exceeded": bool(res["budget_exceeded"]),
                    "moves": snap["moves"],
                    "pushes": snap["pushes"],
                    "invalid_moves": snap["invalid_moves"],
                    "exact_optimal": bool(res["exact_optimal"]),
                    "optimal_moves_ref": optimal_moves_ref,
                    "expanded_nodes": res["expanded_nodes"],
                    "solve_ms": res["elapsed_ms"],
                    "double_run_hash_match": bool(ok),
                    "upstream_goal_test_verified": solved,
                    "action_encoding": "UDLR (upstream game.py UP/DOWN/LEFT/RIGHT)",
                },
            }
            filename = f"{GAME_ID}_{level_id}_{variant}.json"
            out_path = out_dir / filename
            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            results.append(
                {
                    "file": filename,
                    "level_id": level_id,
                    "difficulty": spec["difficulty"],
                    "source": spec["source"],
                    "variant": variant,
                    "agent_id": agent_id,
                    "solved": solved,
                    "budget_exceeded": bool(res["budget_exceeded"]),
                    "moves": snap["moves"],
                    "pushes": snap["pushes"],
                    "boxes_on_goal": snap["boxes_on_goal"],
                    "total_boxes": snap["total_boxes"],
                    "expanded_nodes": res["expanded_nodes"],
                    "solve_ms": res["elapsed_ms"],
                    "exact_optimal": bool(res["exact_optimal"]),
                    "double_run_ok": bool(ok),
                    "determinism_hash": det_hash,
                    "actions_sha256": actions_sha,
                    "state_sha256": state_sha,
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "generated_at": _utc_now(),
        "total_levels": len(CURATED_LEVELS),
        "total_runs": len(results),
        "solved_runs": sum(1 for r in results if r["solved"]),
        "baseline_solved": sum(1 for r in results if r["variant"] == "baseline" and r["solved"]),
        "tas_opt_solved": sum(1 for r in results if r["variant"] == "tas_opt" and r["solved"]),
        "double_run_verified": sum(1 for r in results if r["double_run_ok"]),
        "runs": results,
    }
    summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return summary


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--upstream-dir", required=True, type=Path)
    ap.add_argument("--out-dir", required=True, type=Path)
    ap.add_argument("--summary-out", required=True, type=Path)
    ap.add_argument("--max-expansions-baseline", type=int, default=80000)
    ap.add_argument("--max-expansions-opt", type=int, default=150000)
    ap.add_argument("--max-seconds", type=float, default=20.0)
    args = ap.parse_args()

    summary = run_suite(
        upstream_dir=args.upstream_dir,
        out_dir=args.out_dir,
        summary_out=args.summary_out,
        max_expansions_baseline=args.max_expansions_baseline,
        max_expansions_opt=args.max_expansions_opt,
        max_seconds=args.max_seconds,
    )
    print(
        f"Done: {summary['total_runs']} runs, "
        f"solved={summary['solved_runs']}/{summary['total_runs']} "
        f"(baseline={summary['baseline_solved']}/{summary['total_levels']}, "
        f"tas_opt={summary['tas_opt_solved']}/{summary['total_levels']}), "
        f"double_run={summary['double_run_verified']}/{summary['total_runs']}"
    )
    for r in summary["runs"]:
        print(
            f"  {r['level_id']:32s} {r['variant']:8s} solved={str(r['solved']):5s} "
            f"budget={str(r['budget_exceeded']):5s} moves={r['moves']:3d} pushes={r['pushes']:2d} "
            f"exp={r['expanded_nodes']:6d} ms={r['solve_ms']:8.2f} det={r['double_run_ok']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
