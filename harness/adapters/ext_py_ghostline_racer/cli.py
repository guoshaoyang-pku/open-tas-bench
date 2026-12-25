#!/usr/bin/env python3
"""CLI runner for ext_py_ghostline_racer (Ghostline2DRacerRL)."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from adapter import (
    COMMIT_SHA,
    DEFAULT_TRACK_ID,
    GAME_ID,
    build_submission_payload,
    double_run_verify,
    solve_baseline_pure_pursuit,
    solve_tas_mpc_racing_line,
)


def _write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def _run_one(
    repo_dir: Path,
    out_dir: Path,
    track_id: str,
    seed: int,
    agent_id: str,
    *,
    opt_iters: int,
    time_budget_s: float,
) -> dict:
    if agent_id == "baseline_pure_pursuit":
        actions, meta = solve_baseline_pure_pursuit(repo_dir, track_id, seed)
        notes = (
            f"mreinhofferxd-pixel/Ghostline2DRacerRL ({COMMIT_SHA}, MIT) zero-dep Python 3.10 "
            "headless harness; double-run exact-eq verified. Upstream pure-pursuit autopilot "
            "(kp=2.5, cruise=320.0, switch_dist=90.0). Physics has zero RNG; identical across seeds."
        )
    elif agent_id == "tas_mpc_racing_line":
        actions, meta = solve_tas_mpc_racing_line(
            repo_dir, track_id, seed, opt_iters=opt_iters, time_budget_s=time_budget_s
        )
        notes = (
            f"mreinhofferxd-pixel/Ghostline2DRacerRL ({COMMIT_SHA}, MIT) zero-dep Python 3.10 "
            "headless harness; double-run exact-eq verified. Multi-stage TAS solver: "
            "pure-pursuit/drift-catch sweep + receding-horizon beam MPC + snapshot/restore "
            f"coordinate/window mutation polish (strict zero wall hits/scrapes; warmstart: {meta['warmstart_source']})."
        )
    else:
        raise ValueError(f"Unknown agent_id: {agent_id}")

    result, ok = double_run_verify(repo_dir, track_id, seed, actions)
    if not ok:
        raise RuntimeError(f"Double-run verification FAILED for {agent_id} seed={seed}")

    payload = build_submission_payload(
        track_id=track_id,
        seed=seed,
        agent_id=agent_id,
        result=result,
        verified_double_run=ok,
        notes=notes,
        meta=meta,
    )
    out_path = out_dir / f"{GAME_ID}_{track_id}_s{seed}_{agent_id}.json"
    _write_json(out_path, payload)
    print(
        f"[OK] {out_path.name}: valid={result.valid} ticks={result.lap_ticks} "
        f"lap_time={result.lap_time:.6f}s hits={result.wall_hits} "
        f"scrape={result.wall_scrape_time:.6f}s boosts={result.boosts_used} "
        f"top_speed={result.top_speed:.2f} drift={result.drift_time:.3f}s "
        f"hash={result.determinism_hash[:18]}..."
    )
    return payload


def _verify_files(repo_dir: Path, files: list[str]) -> int:
    failures = 0
    for fpath in files:
        p = Path(fpath)
        data = json.loads(p.read_text(encoding="utf-8"))
        track_id = data["level_id"]
        seed = int(data["rng_seed"])
        actions = data["actions"]
        res, ok = double_run_verify(repo_dir, track_id, seed, actions)
        match = (
            ok
            and res.determinism_hash == data["determinism_hash"]
            and res.actions_sha256 == data["actions_sha256"]
            and res.steps == data["frames_or_moves"]
        )
        status = "PASS" if match else "FAIL"
        print(
            f"[{status}] {p.name}: ticks={res.lap_ticks} lap_time={res.lap_time:.6f}s "
            f"det_match={res.determinism_hash == data['determinism_hash']} "
            f"act_match={res.actions_sha256 == data['actions_sha256']}"
        )
        if not match:
            failures += 1
    return 1 if failures else 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Ghostline2DRacerRL headless adapter & TAS runner")
    parser.add_argument(
        "--repo-dir",
        default="/tmp/open-tas-ext-batch39/mreinhofferxd-pixel__Ghostline2DRacerRL",
        help="Path to staged mreinhofferxd-pixel/Ghostline2DRacerRL checkout",
    )
    parser.add_argument("--track", default=DEFAULT_TRACK_ID)
    parser.add_argument("--mode", choices=("all", "baseline", "tas", "verify"), default="all")
    parser.add_argument("--seeds", type=int, nargs="+", default=[42, 99])
    parser.add_argument("--out-dir", default="/tmp/open-tas-ext-batch39/runs_ghostline")
    parser.add_argument("--opt-iters", type=int, default=2500)
    parser.add_argument("--time-budget", type=float, default=18.0)
    parser.add_argument("--verify-files", nargs="*", default=[])
    args = parser.parse_args()

    repo_dir = Path(args.repo_dir).resolve()
    out_dir = Path(args.out_dir).resolve()

    if args.mode == "verify":
        return _verify_files(repo_dir, args.verify_files)

    agents = (
        ["baseline_pure_pursuit", "tas_mpc_racing_line"]
        if args.mode == "all"
        else ["baseline_pure_pursuit"]
        if args.mode == "baseline"
        else ["tas_mpc_racing_line"]
    )
    for seed in args.seeds:
        for agent_id in agents:
            _run_one(
                repo_dir,
                out_dir,
                args.track,
                seed,
                agent_id,
                opt_iters=args.opt_iters,
                time_budget_s=args.time_budget,
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
