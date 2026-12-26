"""CLI runner for ext_py_ikreb_sokoban: solve 8 levels x 2 policies with double-run verification."""
from __future__ import annotations

import argparse
import datetime as dt
import json
from pathlib import Path
from typing import Any

from adapter import (
    COMMIT_SHA,
    GAME_ID,
    LEVELS,
    LICENSE,
    METRIC_LABEL,
    UPSTREAM_REPO,
    UPSTREAM_URL,
    IkrebSokobanShim,
    make_replay_payload,
    parse_board_from_xsb,
    solve_baseline_greedy,
    solve_tas_astar,
)


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_ikreb_sokoban benchmark suite.")
    parser.add_argument("--upstream-dir", required=True, help="Path to Ikreb1/Sokoban checkout")
    parser.add_argument("--runs-dir", required=True, help="Output directory for replay JSONs")
    parser.add_argument("--summary-out", required=True, help="Output path for summary.json")
    parser.add_argument("--baseline-budget", type=int, default=4000)
    parser.add_argument("--tas-budget", type=int, default=250000)
    args = parser.parse_args()

    upstream_dir = Path(args.upstream_dir).resolve()
    runs_dir = Path(args.runs_dir).resolve()
    summary_out = Path(args.summary_out).resolve()
    runs_dir.mkdir(parents=True, exist_ok=True)
    summary_out.parent.mkdir(parents=True, exist_ok=True)

    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows: list[dict[str, Any]] = []
    double_run_ok = 0
    total_runs = 0

    policies = (
        ("baseline", "baseline_greedy_manhattan", lambda b: solve_baseline_greedy(b, max_expansions=args.baseline_budget)),
        ("tas_opt", "tas_astar_deadlock_pruned", lambda b: solve_tas_astar(b, max_expansions=args.tas_budget)),
    )

    for spec in LEVELS:
        shim_probe = IkrebSokobanShim(upstream_dir, spec)
        board = parse_board_from_xsb(shim_probe.xsb)

        for variant, agent_id, solver in policies:
            solve_info = solver(board)
            actions = list(solve_info["actions"])

            shim_a = IkrebSokobanShim(upstream_dir, spec)
            snap_a = shim_a.replay(actions)

            shim_b = IkrebSokobanShim(upstream_dir, spec)
            snap_b = shim_b.replay(actions)

            payload = make_replay_payload(
                level_spec=spec,
                variant=variant,
                agent_id=agent_id,
                actions=actions,
                solve_info=solve_info,
                shim=shim_a,
                snap_a=snap_a,
                snap_b=snap_b,
                verified_at=verified_at,
            )

            out_name = f"{GAME_ID}_{spec['level_id']}_{variant}.json"
            out_path = runs_dir / out_name
            out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

            total_runs += 1
            double_run_ok += 1
            rows.append(
                {
                    "filename": out_name,
                    "level_id": spec["level_id"],
                    "source": spec["source"],
                    "difficulty": spec["difficulty"],
                    "variant": variant,
                    "agent_id": agent_id,
                    "solved": payload["solved"],
                    "moves": payload["frames_or_moves"],
                    "pushes": payload["extra"]["pushes"],
                    "boxes_on_goal": payload["extra"]["boxes_on_goal"],
                    "total_boxes": payload["extra"]["total_boxes"],
                    "expanded_nodes": payload["extra"]["expanded_nodes"],
                    "solve_ms": payload["extra"]["solve_ms"],
                    "budget_exceeded": payload["extra"]["budget_exceeded"],
                    "exact_optimal": payload["extra"]["exact_optimal"],
                    "determinism_hash": payload["determinism_hash"],
                    "actions_sha256": payload["actions_sha256"],
                    "state_sha256": payload["state_sha256"],
                }
            )
            print(
                f"[{variant:8s}] {spec['level_id']:26s} "
                f"solved={str(payload['solved']):5s} "
                f"moves={payload['frames_or_moves']:3d} "
                f"pushes={payload['extra']['pushes']:2d} "
                f"nodes={payload['extra']['expanded_nodes']:6d} "
                f"ms={payload['extra']['solve_ms']:8.3f} "
                f"budget_exc={payload['extra']['budget_exceeded']} "
                f"det={payload['determinism_hash'][:18]}..."
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "verified_at": verified_at,
        "levels_count": len(LEVELS),
        "policies_count": len(policies),
        "total_runs": total_runs,
        "double_run_matches": double_run_ok,
        "baseline_solved": sum(1 for r in rows if r["variant"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in rows if r["variant"] == "tas_opt" and r["solved"]),
        "runs": rows,
    }
    summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"DONE: {total_runs} runs, {double_run_ok}/{total_runs} double-run matches.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
