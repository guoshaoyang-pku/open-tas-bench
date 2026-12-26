#!/usr/bin/env python3
"""CLI runner and double-run verifier for ext_py_minorail."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import adapter


DEFAULT_SEEDS = [42, 99, 101, 202, 303, 404, 505, 606]


def main() -> int:
    parser = argparse.ArgumentParser(description="Run and verify ext_py_minorail TAS replays.")
    parser.add_argument("--repo-path", required=True, help="Path to ruelalarcon/minorail checkout")
    parser.add_argument("--mode", choices=["all", "baseline", "tas", "verify"], default="all")
    parser.add_argument("--seeds", type=int, nargs="+", default=DEFAULT_SEEDS)
    parser.add_argument("--max-pieces", type=int, default=adapter.DEFAULT_MAX_PIECES)
    parser.add_argument("--out-dir", default=".")
    parser.add_argument("--verify-files", nargs="*", default=[])
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.mode == "verify":
        ok_all = True
        for fp in args.verify_files:
            p = Path(fp)
            data = json.loads(p.read_text(encoding="utf-8"))
            ok, msg = adapter.verify_replay_dict(args.repo_path, data)
            print(f"[VERIFY] {p.name}: {'PASS' if ok else 'FAIL'} ({msg})")
            if not ok:
                ok_all = False
        return 0 if ok_all else 1

    agents = []
    if args.mode in ("all", "baseline"):
        agents.append("baseline")
    if args.mode in ("all", "tas"):
        agents.append("tas_solver")

    summary = []
    for seed in args.seeds:
        for agent_id in agents:
            if agent_id == "baseline":
                res = adapter.run_baseline(args.repo_path, seed, max_pieces=args.max_pieces)
                notes = "Naive 1-ply greedy stacker (active piece only, no hold) on unmodified minorail GameState."
            else:
                res = adapter.run_tas_solver(args.repo_path, seed, max_pieces=args.max_pieces)
                prof = res.extra_solver.get("selected_profile", "portfolio")
                notes = (
                    f"Deterministic 2-ply hold-aware placement-search TAS portfolio "
                    f"(selected: {prof}) optimizing Modern Guideline attack, T-spins, B2B, and PCs."
                )

            payload = adapter.result_to_replay_json(res, double_run_ok=False, notes=notes)
            ok, msg = adapter.verify_replay_dict(args.repo_path, payload)
            if not ok:
                raise RuntimeError(f"Double-run verification failed for {agent_id} seed={seed}: {msg}")
            payload["verified_double_run"] = True
            payload["extra"]["double_run_match"] = True

            out_path = out_dir / f"{adapter.GAME_ID}_{agent_id}_s{seed}.json"
            out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

            line = (
                f"{agent_id:10s} s{seed:3d} | atk={res.final_score:3d} lines={res.lines_cleared:2d} "
                f"PC={res.perfect_clears} TS={res.t_spins} T4={res.tetrises} "
                f"pieces={res.pieces_placed:3d} solved={str(res.solved):5s} top={str(res.topped_out):5s} "
                f"t={res.elapsed_s:6.2f}s | {out_path.name}"
            )
            print(line, flush=True)
            summary.append(payload)

    print(f"DONE: {len(summary)} double-run verified replays written to {out_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
