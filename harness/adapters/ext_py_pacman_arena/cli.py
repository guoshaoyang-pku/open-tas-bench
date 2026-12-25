#!/usr/bin/env python3
"""CLI runner for ext_py_pacman_arena (hakan-gecili/pacman-arena)."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from adapter import (
    GAME_ID,
    LEVEL_ID,
    build_replay_record,
    optimize_tas_portfolio,
    solve_baseline_greedy,
    solve_tas_bfs_evade,
    verify_double_run,
)


def _write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description="Deterministic harness for pacman-arena")
    ap.add_argument(
        "--pacman-arena-path",
        default="/tmp/open-tas-ext-batch38/hakan-gecili__pacman-arena",
        help="Path to staged hakan-gecili/pacman-arena checkout",
    )
    ap.add_argument("--mode", choices=["baseline", "bfs", "tas", "all", "verify"], default="all")
    ap.add_argument("--seeds", type=int, nargs="+", default=[42, 99])
    ap.add_argument("--max-steps", type=int, default=600)
    ap.add_argument("--out-dir", default="/tmp/open-tas-ext-batch38/runs")
    ap.add_argument("--verify-files", nargs="*", default=[])
    args = ap.parse_args()

    out_dir = Path(args.out_dir)

    if args.mode == "verify":
        all_ok = True
        for fp in args.verify_files:
            data = json.loads(Path(fp).read_text(encoding="utf-8"))
            ok, r1, r2 = verify_double_run(int(data["rng_seed"]), data["actions"], args.pacman_arena_path)
            hash_match = (
                r1["determinism_hash"] == data["determinism_hash"] == r2["determinism_hash"]
                and r1["actions_sha256"] == data["actions_sha256"] == r2["actions_sha256"]
            )
            status = "PASS" if (ok and hash_match) else "FAIL"
            print(
                f"{status} {fp}: score={r1['score']} steps={r1['actions_executed']} "
                f"deaths={r1['lives_lost']} cleared={r1['cleared']} det={r1['determinism_hash']}"
            )
            if not (ok and hash_match):
                all_ok = False
        return 0 if all_ok else 1

    for seed in args.seeds:
        if args.mode in ("baseline", "all"):
            actions, elapsed = solve_baseline_greedy(seed, args.pacman_arena_path, args.max_steps)
            rec = build_replay_record(
                seed=seed,
                actions=actions,
                agent_id="baseline_greedy_d4",
                repo_path=args.pacman_arena_path,
                opt_seconds=elapsed,
                extra_notes="Upstream greedy heuristic (paths.candidate_options depth=4).",
            )
            out_path = out_dir / f"{GAME_ID}_{LEVEL_ID}_s{seed}_baseline_greedy_d4.json"
            _write_json(out_path, rec)
            print(
                f"WROTE {out_path.name}: score={rec['final_score']} steps={rec['frames_or_moves']} "
                f"deaths={rec['extra']['deaths']} cleared={rec['extra']['cleared']} ({elapsed:.2f}s)"
            )

        if args.mode == "bfs":
            actions, elapsed = solve_tas_bfs_evade(seed, args.pacman_arena_path, args.max_steps)
            rec = build_replay_record(
                seed=seed,
                actions=actions,
                agent_id="tas_bfs_evade",
                repo_path=args.pacman_arena_path,
                opt_seconds=elapsed,
                extra_notes="BFS nearest-safe-pellet routing with ghost-evasion blocking.",
            )
            out_path = out_dir / f"{GAME_ID}_{LEVEL_ID}_s{seed}_tas_bfs_evade.json"
            _write_json(out_path, rec)
            print(
                f"WROTE {out_path.name}: score={rec['final_score']} steps={rec['frames_or_moves']} "
                f"deaths={rec['extra']['deaths']} cleared={rec['extra']['cleared']} ({elapsed:.2f}s)"
            )

        if args.mode in ("tas", "all"):
            actions, solver_name, elapsed = optimize_tas_portfolio(seed, args.pacman_arena_path)
            rec = build_replay_record(
                seed=seed,
                actions=actions,
                agent_id="tas_beam_pellet_route",
                repo_path=args.pacman_arena_path,
                opt_seconds=elapsed,
                extra_notes=f"TAS BFS/beam pellet-routing & ghost-evasion portfolio (winner: {solver_name}).",
                selected_solver=solver_name,
            )
            out_path = out_dir / f"{GAME_ID}_{LEVEL_ID}_s{seed}_tas_beam_pellet_route.json"
            _write_json(out_path, rec)
            print(
                f"WROTE {out_path.name}: score={rec['final_score']} steps={rec['frames_or_moves']} "
                f"deaths={rec['extra']['deaths']} cleared={rec['extra']['cleared']} winner={solver_name} ({elapsed:.2f}s)"
            )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
