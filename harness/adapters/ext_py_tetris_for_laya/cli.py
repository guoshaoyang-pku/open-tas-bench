#!/usr/bin/env python3
"""CLI runner & verifier for ext_py_tetris_for_laya."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from adapter import (
    DEFAULT_MAX_PIECES,
    GAME_ID,
    build_replay_record,
    solve_baseline,
    solve_dellacherie,
    solve_tas_portfolio,
    verify_double_run,
)


def _run_and_write(
    *,
    name: str,
    agent_id: str,
    seed: int,
    actions: list[str],
    solver_info: dict[str, Any],
    repo_path: str,
    out_dir: Path,
    max_pieces: int,
    notes: str,
) -> tuple[Path, dict[str, Any]]:
    ok, r1, r2 = verify_double_run(seed, actions, repo_path, max_pieces=max_pieces)
    if not ok:
        raise RuntimeError(
            f"DOUBLE-RUN MISMATCH for {name} seed={seed}: "
            f"{r1['determinism_hash']} != {r2['determinism_hash']}"
        )
    extra: dict[str, Any] = {
        "lines": r1["lines"],
        "level": r1["level"],
        "game_over": r1["game_over"],
        "line_clear_counts": r1["line_clear_counts"],
        "tetrises": int(r1["line_clear_counts"].get("4", 0)),
        "max_pieces": max_pieces,
        "double_run_match": True,
        "solver": solver_info,
    }
    rec = build_replay_record(
        seed=seed,
        agent_id=agent_id,
        actions=actions,
        verify_info=r1,
        verified_double_run=True,
        notes=notes,
        extra=extra,
    )
    out_path = out_dir / f"{GAME_ID}_{name}_s{seed}.json"
    out_path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
    return out_path, rec


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--repo-path",
        default="/tmp/open-tas-ext-batch39/fchange__tetris_for_laya",
        help="Path to cloned fchange/tetris_for_laya repository",
    )
    ap.add_argument("--out-dir", default="/tmp/open-tas-ext-batch39/runs")
    ap.add_argument(
        "--mode",
        choices=("baseline", "dellacherie", "beam", "all", "verify"),
        default="all",
    )
    ap.add_argument("--seeds", nargs="+", type=int, default=[42, 99])
    ap.add_argument("--max-pieces", type=int, default=DEFAULT_MAX_PIECES)
    ap.add_argument("--verify-files", nargs="*", default=[])
    args = ap.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.mode == "verify":
        all_ok = True
        for fp_str in args.verify_files:
            fp = Path(fp_str)
            data = json.loads(fp.read_text(encoding="utf-8"))
            ok, r1, _ = verify_double_run(
                int(data["rng_seed"]),
                data["actions"],
                args.repo_path,
                max_pieces=int(data.get("extra", {}).get("max_pieces", args.max_pieces)),
            )
            match_saved = (
                ok
                and r1["determinism_hash"] == data["determinism_hash"]
                and r1["actions_sha256"] == data["actions_sha256"]
                and r1["score"] == data["final_score"]
            )
            print(
                f"[VERIFY] {fp.name}: {'PASS' if match_saved else 'FAIL'} "
                f"score={r1['score']} lines={r1['lines']} tetrises={r1['line_clear_counts'].get('4', 0)} "
                f"pieces={r1['actions_executed']} det={r1['determinism_hash']}"
            )
            if not match_saved:
                all_ok = False
        return 0 if all_ok else 1

    modes = (
        ["baseline", "dellacherie", "beam"]
        if args.mode == "all"
        else [args.mode]
    )
    results: list[dict[str, Any]] = []
    for seed in args.seeds:
        for m in modes:
            if m == "baseline":
                acts, info = solve_baseline(seed, args.repo_path, max_pieces=args.max_pieces)
                name, agent_id = "baseline", "baseline_naive_height"
                notes = "1-ply greedy placement minimizing holes, height, and bumpiness on unmodified TetrisGame."
            elif m == "dellacherie":
                acts, info = solve_dellacherie(seed, args.repo_path, max_pieces=args.max_pieces)
                name, agent_id = "dellacherie", "tas_dellacherie"
                notes = "1-ply Pierre Dellacherie / El-Tetris feature heuristic on unmodified TetrisGame."
            else:
                acts, info = solve_tas_portfolio(seed, args.repo_path, max_pieces=args.max_pieces)
                name, agent_id = "tas", "tas_beam_tetris"
                notes = (
                    f"Deterministic multi-weight beam search TAS portfolio "
                    f"(selected: {info['selected_profile']}) on unmodified TetrisGame."
                )
            path, rec = _run_and_write(
                name=name,
                agent_id=agent_id,
                seed=seed,
                actions=acts,
                solver_info=info,
                repo_path=args.repo_path,
                out_dir=out_dir,
                max_pieces=args.max_pieces,
                notes=notes,
            )
            summary = {
                "file": path.name,
                "seed": seed,
                "agent_id": agent_id,
                "score": rec["final_score"],
                "lines": rec["extra"]["lines"],
                "level": rec["extra"]["level"],
                "tetrises": rec["extra"]["tetrises"],
                "pieces": rec["frames_or_moves"],
                "game_over": rec["extra"]["game_over"],
                "determinism_hash": rec["determinism_hash"],
                "actions_sha256": rec["actions_sha256"],
                "elapsed_s": info.get("elapsed_s"),
                "selected_profile": info.get("selected_profile"),
            }
            results.append(summary)
            print(json.dumps(summary))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
