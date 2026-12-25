#!/usr/bin/env python3
"""CLI entrypoint for ext_py_pac_man_42 adapter."""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import List

from adapter import (
    LEVEL_PRESETS,
    ensure_upstream_loaded,
    replay_actions,
    run_and_save,
    solve_baseline_greedy_bfs,
    solve_tas_portfolio,
    verify_double_run,
)


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="ext_py_pac_man_42 headless harness & TAS solver")
    p.add_argument("--mode", choices=("all", "baseline", "tas", "verify"), default="all")
    p.add_argument(
        "--upstream-dir",
        type=Path,
        default=Path("/dev/shm/pac_man_42_work/pac-man-42"),
        help="Path to checked-out Sabofxx/pac-man-42 repo",
    )
    p.add_argument("--levels", nargs="+", default=["fallback_7x7"], choices=sorted(LEVEL_PRESETS))
    p.add_argument("--seeds", nargs="+", type=int, default=[42, 99])
    p.add_argument("--out-dir", type=Path, default=Path("/dev/shm/pac_man_42_work/runs"))
    p.add_argument("--verify-files", nargs="+", type=Path, default=[])
    return p.parse_args()


def _fmt_summary(path: Path) -> str:
    d = json.loads(path.read_text(encoding="utf-8"))
    ex = d.get("extra", {})
    return (
        f"{path.name}: cleared={ex.get('cleared')} score={d['final_score']} "
        f"moves={d['frames_or_moves']} deaths={ex.get('deaths')} "
        f"pacgums={ex.get('pacgums_eaten')}/{ex.get('total_pacgums')} "
        f"ghosts_eaten={ex.get('ghosts_eaten')} "
        f"time_left={ex.get('time_left_s')}s "
        f"solver={ex.get('selected_solver')} "
        f"opt={ex.get('opt_seconds')}s "
        f"hash={d['determinism_hash']}"
    )


def main() -> int:
    args = parse_args()
    ensure_upstream_loaded(args.upstream_dir)

    if args.mode == "verify":
        if not args.verify_files:
            print("ERROR: --verify-files required for --mode verify", file=sys.stderr)
            return 2
        for fp in args.verify_files:
            d = json.loads(fp.read_text(encoding="utf-8"))
            r1 = replay_actions(d["level_id"], d["rng_seed"], d["actions"])
            for field in ("determinism_hash", "actions_sha256", "final_score", "frames_or_moves"):
                if r1[field] != d[field]:
                    raise AssertionError(
                        f"Verify mismatch in {fp.name} on {field}: saved={d[field]!r} vs replayed={r1[field]!r}"
                    )
            verify_double_run(d["level_id"], d["rng_seed"], d["actions"], r1)
            print(f"VERIFIED OK: {_fmt_summary(fp)}")
        return 0

    generated: List[Path] = []
    for level_id in args.levels:
        max_actions = LEVEL_PRESETS[level_id]["max_actions"]
        for seed in args.seeds:
            if args.mode in ("all", "baseline"):
                t0 = time.monotonic()
                acts = solve_baseline_greedy_bfs(level_id, seed, max_actions=max_actions)
                dt = time.monotonic() - t0
                fp = run_and_save(
                    level_id=level_id,
                    rng_seed=seed,
                    agent_id="baseline_greedy_bfs",
                    out_dir=args.out_dir,
                    selected_solver="baseline_greedy_bfs",
                    actions=acts,
                    opt_seconds=dt,
                )
                generated.append(fp)
                print(f"SAVED: {_fmt_summary(fp)}")

            if args.mode in ("all", "tas"):
                t0 = time.monotonic()
                acts, _stats, winner = solve_tas_portfolio(level_id, seed, max_actions=max_actions)
                dt = time.monotonic() - t0
                fp = run_and_save(
                    level_id=level_id,
                    rng_seed=seed,
                    agent_id="tas_beam_route",
                    out_dir=args.out_dir,
                    selected_solver=winner,
                    actions=acts,
                    opt_seconds=dt,
                )
                generated.append(fp)
                print(f"SAVED: {_fmt_summary(fp)}")

    print(f"Done: {len(generated)} replay file(s) written to {args.out_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
