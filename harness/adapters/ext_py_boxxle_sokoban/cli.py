#!/usr/bin/env python3
"""CLI runner for ext_py_boxxle_sokoban (bravegnu/python-sokoban, Boxxle 1 levels)."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import adapter  # noqa: E402


def _run_one(
    world_cls: Any,
    engine_cls: Any,
    dir_enum: Any,
    level_meta: dict[str, Any],
    lines: list[str],
    variant: str,
    max_nodes: int,
    verified_at: str,
) -> tuple[dict[str, Any], dict[str, Any]]:
    agent_id = (
        "baseline_greedy_weighted_h100"
        if variant == "baseline"
        else "tas_exact_push_astar_moves"
    )
    res1 = adapter.solve_level(world_cls, lines, variant, max_nodes=max_nodes)
    rep1 = adapter.replay_through_upstream(world_cls, engine_cls, dir_enum, lines, res1["actions"])
    a_sha1, d_sha1 = adapter.compute_replay_hashes(
        level_meta["level_id"],
        agent_id,
        res1["actions"],
        rep1["state_sha256"],
        res1["solved"] and rep1["is_game_over"],
        res1["moves"],
        res1["pushes"],
    )

    # Double-run determinism verification
    res2 = adapter.solve_level(world_cls, lines, variant, max_nodes=max_nodes)
    rep2 = adapter.replay_through_upstream(world_cls, engine_cls, dir_enum, lines, res2["actions"])
    a_sha2, d_sha2 = adapter.compute_replay_hashes(
        level_meta["level_id"],
        agent_id,
        res2["actions"],
        rep2["state_sha256"],
        res2["solved"] and rep2["is_game_over"],
        res2["moves"],
        res2["pushes"],
    )

    hash_match = (
        d_sha1 == d_sha2
        and a_sha1 == a_sha2
        and rep1["state_sha256"] == rep2["state_sha256"]
    )
    if not hash_match:
        raise RuntimeError(
            f"Determinism mismatch on {level_meta['level_id']} [{variant}]: {d_sha1} != {d_sha2}"
        )

    solved = bool(res1["solved"] and rep1["is_game_over"])
    final_score = int(res1["moves"]) if solved else adapter.UNSOLVED_SENTINEL_SCORE
    frames_or_moves = int(res1["moves"]) if solved else 0
    map_sha = adapter._sha256_json(lines)

    record: dict[str, Any] = {
        "schema_version": "1.0",
        "game_id": adapter.GAME_ID,
        "commit_sha": adapter.COMMIT_SHA,
        "level_id": level_meta["level_id"],
        "rng_seed": 0,
        "tick_rate_hz": 1,
        "actions": res1["actions"],
        "final_score": final_score,
        "frames_or_moves": frames_or_moves,
        "metric_label": adapter.METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": d_sha1,
        "actions_sha256": a_sha1,
        "state_sha256": rep1["state_sha256"],
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": True,
        "solved": solved,
        "notes": (
            f"{adapter.UPSTREAM_REPO} ({adapter.COMMIT_SHORT}, {adapter.LICENSE}); "
            f"source=upstream_levels_json[{level_meta['level_index']}], "
            f"difficulty={level_meta['difficulty']}, variant={variant}, "
            f"solved={solved}, budget_exceeded={res1['budget_exceeded']}, "
            f"moves={frames_or_moves}, pushes={res1['pushes']}."
        ),
        "extra": {
            "upstream_repo": adapter.UPSTREAM_REPO,
            "upstream_url": adapter.UPSTREAM_URL,
            "upstream_commit": adapter.COMMIT_SHA,
            "license": adapter.LICENSE,
            "level_source": f"upstream_levels_json[{level_meta['level_index']}]",
            "level_index": level_meta["level_index"],
            "difficulty": level_meta["difficulty"],
            "level_note": level_meta["note"],
            "variant": variant,
            "map_sha256": map_sha,
            "actions_sha256": a_sha1,
            "state_sha256": rep1["state_sha256"],
            "rows": res1["nrows"],
            "cols": res1["ncols"],
            "total_boxes": res1["total_boxes"],
            "boxes_on_goal": rep1["boxes_on_goal"],
            "solved": solved,
            "budget_exceeded": bool(res1["budget_exceeded"]),
            "moves": frames_or_moves,
            "pushes": int(res1["pushes"]),
            "invalid_moves": int(rep1["invalid_moves"]),
            "exact_optimal": bool(variant == "tas_opt" and solved),
            "expanded_nodes": int(res1["expanded_nodes"]),
            "max_nodes_budget": int(max_nodes),
            "solve_ms": float(res1["solve_ms"]),
            "double_run_hash_match": True,
            "upstream_goal_test_verified": bool(rep1["is_game_over"]),
            "pygame_stub": "sys.modules['pygame'] = types.ModuleType('pygame')",
            "action_encoding": "UDLR (upstream sokoban.Dir UP/DN/LT/RT)",
        },
    }

    row = {
        "level_id": level_meta["level_id"],
        "level_index": level_meta["level_index"],
        "difficulty": level_meta["difficulty"],
        "variant": variant,
        "agent_id": agent_id,
        "solved": solved,
        "budget_exceeded": bool(res1["budget_exceeded"]),
        "moves": frames_or_moves,
        "pushes": int(res1["pushes"]),
        "final_score": final_score,
        "expanded_nodes": int(res1["expanded_nodes"]),
        "solve_ms": float(res1["solve_ms"]),
        "determinism_hash": d_sha1,
        "actions_sha256": a_sha1,
        "state_sha256": rep1["state_sha256"],
        "double_run_hash_match": True,
    }
    return record, row


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--upstream-dir", type=Path, required=True)
    ap.add_argument("--out-dir", type=Path, required=True)
    ap.add_argument("--summary-out", type=Path, required=True)
    ap.add_argument("--baseline-budget", type=int, default=8000)
    ap.add_argument("--tas-budget", type=int, default=30000)
    args = ap.parse_args()

    world_cls, engine_cls, dir_enum, levels = adapter.load_upstream(args.upstream_dir)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.summary_out.parent.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    rows: list[dict[str, Any]] = []
    replay_files: list[str] = []
    for lvl in adapter.CURATED_LEVELS:
        lines = levels[lvl["level_index"]]
        for variant, budget in (
            ("baseline", args.baseline_budget),
            ("tas_opt", args.tas_budget),
        ):
            rec, row = _run_one(
                world_cls, engine_cls, dir_enum, lvl, lines, variant, budget, verified_at
            )
            fname = f"{adapter.GAME_ID}_{lvl['level_id']}_{variant}.json"
            out_path = args.out_dir / fname
            out_path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            row["file"] = fname
            rows.append(row)
            replay_files.append(fname)
            print(
                f"{fname}: solved={row['solved']} budget_exceeded={row['budget_exceeded']} "
                f"moves={row['moves']} pushes={row['pushes']} nodes={row['expanded_nodes']} "
                f"ms={row['solve_ms']:.1f} det={row['determinism_hash'][:18]}...",
                flush=True,
            )

    base_solved = sum(1 for r in rows if r["variant"] == "baseline" and r["solved"])
    tas_solved = sum(1 for r in rows if r["variant"] == "tas_opt" and r["solved"])
    summary = {
        "game_id": adapter.GAME_ID,
        "upstream_repo": adapter.UPSTREAM_REPO,
        "upstream_url": adapter.UPSTREAM_URL,
        "commit_sha": adapter.COMMIT_SHA,
        "license": adapter.LICENSE,
        "total_upstream_levels": len(levels),
        "curated_levels": len(adapter.CURATED_LEVELS),
        "total_runs": len(rows),
        "baseline_solved": base_solved,
        "tas_opt_solved": tas_solved,
        "double_run_verified": all(r["double_run_hash_match"] for r in rows),
        "metric_label": adapter.METRIC_LABEL,
        "higher_is_better": False,
        "baseline_budget": args.baseline_budget,
        "tas_budget": args.tas_budget,
        "verified_at": verified_at,
        "replay_files": replay_files,
        "results": rows,
    }
    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(rows)} replays and summary to {args.summary_out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
