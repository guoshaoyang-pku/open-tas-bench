#!/usr/bin/env python3
"""Run and double-run verify Eyad1-dev/connect4-ai benchmarks."""
from __future__ import annotations

import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent.parent
BIN = HERE / "bin" / "connect4_bench"
RUNS_DIR = ROOT / "submissions" / "runs"
SUMMARY_PATH = HERE / "summary.json"

COMMIT_SHA = "c5dc644290c6412caece361e89bb57988bbe22d0"
UPSTREAM_REPO = "https://github.com/Eyad1-dev/connect4-ai"
ZOBRIST_SEED = 42


def sha256_canonical(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_bin(args: list[str]) -> dict[str, Any]:
    proc = subprocess.run(
        [str(BIN), *args],
        capture_output=True,
        text=True,
        check=True,
        timeout=600,
    )
    return json.loads(proc.stdout)


def strip_timing_game(d: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in d.items() if k != "ai_elapsed_ms"}


def strip_timing_puzzles(d: dict[str, Any]) -> dict[str, Any]:
    out = dict(d)
    out["puzzles"] = [{k: v for k, v in pz.items() if k != "elapsed_ms"} for pz in d["puzzles"]]
    return out


def verify_and_save_game(
    run_id: str,
    level_id: str,
    agent_id: str,
    p1: str,
    p1_d: int,
    p2: str,
    p2_d: int,
    seed: int,
    verified_at: str,
    notes: str,
) -> dict[str, Any]:
    t0 = time.monotonic()
    r1 = run_bin(["game", p1, str(p1_d), p2, str(p2_d), str(seed)])
    t1 = time.monotonic()
    r2 = run_bin(["game", p1, str(p1_d), p2, str(p2_d), str(seed)])
    c1 = strip_timing_game(r1)
    c2 = strip_timing_game(r2)
    h1 = sha256_canonical(c1)
    h2 = sha256_canonical(c2)
    match = (h1 == h2)
    if not match:
        raise RuntimeError(f"Determinism mismatch for {run_id}: {h1} != {h2}")

    # Score from P1 perspective: +1 win, 0 draw, -1 loss
    winner = int(r1["winner"])
    final_score = 1 if winner == 1 else (-1 if winner == 2 else 0)
    outcome = "p1_win" if winner == 1 else ("p2_win" if winner == 2 else "draw")

    replay = {
        "schema_version": "1.0",
        "game_id": "ext_cpp_connect4_ai",
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": seed,
        "tick_rate_hz": 0,
        "actions": r1["moves"],
        "final_score": final_score,
        "frames_or_moves": int(r1["plies"]),
        "metric_label": "p1_outcome_score",
        "higher_is_better": True,
        "determinism_hash": h1,
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": match,
        "notes": notes,
        "extra": {
            "p1": p1,
            "p1_depth": p1_d,
            "p2": p2,
            "p2_depth": p2_d,
            "zobrist_seed": ZOBRIST_SEED,
            "winner": winner,
            "outcome": outcome,
            "final_board": r1["final_board"],
            "total_tt_lookups": int(r1["total_tt_lookups"]),
            "total_tt_hits": int(r1["total_tt_hits"]),
            "tt_hit_rate_pct": round(float(r1["tt_hit_rate_pct"]), 4),
            "ai_elapsed_ms_run1": round(float(r1["ai_elapsed_ms"]), 3),
            "wall_s_run1": round(t1 - t0, 4),
            "move_players": r1["move_players"],
            "move_scores": r1["move_scores"],
            "move_tt_lookups": r1["move_tt_lookups"],
            "move_tt_hits": r1["move_tt_hits"],
        },
    }

    replay_rel = f"submissions/runs/ext_cpp_connect4_ai_{run_id}.json"
    replay_path = ROOT / replay_rel
    replay_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

    return {
        "id": run_id,
        "level_id": level_id,
        "agent_id": agent_id,
        "p1": p1,
        "p1_depth": p1_d,
        "p2": p2,
        "p2_depth": p2_d,
        "rng_seed": seed,
        "plies": int(r1["plies"]),
        "winner": winner,
        "outcome": outcome,
        "final_score": final_score,
        "total_tt_lookups": int(r1["total_tt_lookups"]),
        "total_tt_hits": int(r1["total_tt_hits"]),
        "tt_hit_rate_pct": round(float(r1["tt_hit_rate_pct"]), 4),
        "ai_elapsed_ms": round(float(r1["ai_elapsed_ms"]), 3),
        "double_run_match": match,
        "determinism_hash": h1,
        "run2_hash": h2,
        "replay_file": replay_rel,
    }


def verify_and_save_puzzles(depth: int, verified_at: str) -> dict[str, Any]:
    t0 = time.monotonic()
    r1 = run_bin(["puzzles", str(depth)])
    t1 = time.monotonic()
    r2 = run_bin(["puzzles", str(depth)])
    c1 = strip_timing_puzzles(r1)
    c2 = strip_timing_puzzles(r2)
    h1 = sha256_canonical(c1)
    h2 = sha256_canonical(c2)
    match = (h1 == h2)
    if not match:
        raise RuntimeError(f"Determinism mismatch for puzzles d{depth}: {h1} != {h2}")

    actions = [int(pz["chosen_col"]) for pz in r1["puzzles"]]
    total_lookups = sum(int(pz["tt_lookups"]) for pz in r1["puzzles"])
    total_hits = sum(int(pz["tt_hits"]) for pz in r1["puzzles"])
    total_ms = sum(float(pz["elapsed_ms"]) for pz in r1["puzzles"])

    replay = {
        "schema_version": "1.0",
        "game_id": "ext_cpp_connect4_ai",
        "commit_sha": COMMIT_SHA,
        "level_id": f"tactical-puzzles-10-d{depth}",
        "rng_seed": ZOBRIST_SEED,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": int(r1["passed"]),
        "frames_or_moves": int(r1["total"]),
        "metric_label": "puzzles_passed",
        "higher_is_better": True,
        "determinism_hash": h1,
        "agent_id": f"connect4_ai_d{depth}",
        "verified_at": verified_at,
        "verified_double_run": match,
        "notes": "10 tactical puzzles: 6 exact upstream src/test.cpp cases + 4 custom tactical Connect Four positions.",
        "extra": {
            "depth": depth,
            "zobrist_seed": ZOBRIST_SEED,
            "passed": int(r1["passed"]),
            "total": int(r1["total"]),
            "total_tt_lookups": total_lookups,
            "total_tt_hits": total_hits,
            "tt_hit_rate_pct": round(100.0 * total_hits / total_lookups, 4) if total_lookups else 0.0,
            "ai_elapsed_ms_run1": round(total_ms, 3),
            "wall_s_run1": round(t1 - t0, 4),
            "puzzles": r1["puzzles"],
        },
    }
    replay_rel = f"submissions/runs/ext_cpp_connect4_ai_puzzles10_d{depth}.json"
    (ROOT / replay_rel).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

    return {
        "id": f"puzzles10_d{depth}",
        "level_id": f"tactical-puzzles-10-d{depth}",
        "depth": depth,
        "passed": int(r1["passed"]),
        "total": int(r1["total"]),
        "total_tt_lookups": total_lookups,
        "total_tt_hits": total_hits,
        "tt_hit_rate_pct": round(100.0 * total_hits / total_lookups, 4) if total_lookups else 0.0,
        "ai_elapsed_ms": round(total_ms, 3),
        "double_run_match": match,
        "determinism_hash": h1,
        "run2_hash": h2,
        "replay_file": replay_rel,
        "puzzles": r1["puzzles"],
    }


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    runs: list[dict[str, Any]] = []

    # 1. Self-play depths 2 / 4 / 6 / 8 / 10
    for d in (2, 4, 6, 8, 10):
        print(f"[selfplay] d{d} vs d{d} ...", flush=True)
        res = verify_and_save_game(
            run_id=f"selfplay_d{d}",
            level_id=f"selfplay-d{d}-vs-d{d}",
            agent_id=f"connect4_ai_d{d}",
            p1="ai", p1_d=d,
            p2="ai", p2_d=d,
            seed=ZOBRIST_SEED,
            verified_at=verified_at,
            notes=f"Deterministic self-play depth {d} vs depth {d} (upstream effective root+minimax = {d}+1 plies; Zobrist seed={ZOBRIST_SEED}).",
        )
        print(f"  -> plies={res['plies']} outcome={res['outcome']} ms={res['ai_elapsed_ms']} tt_hit={res['tt_hit_rate_pct']}% match={res['double_run_match']}", flush=True)
        runs.append(res)

    # 2. 10 tactical puzzles at depth 6
    print("[puzzles] 10 tactical puzzles at d6 ...", flush=True)
    puzzle_res = verify_and_save_puzzles(6, verified_at)
    print(f"  -> passed={puzzle_res['passed']}/{puzzle_res['total']} ms={puzzle_res['ai_elapsed_ms']} match={puzzle_res['double_run_match']}", flush=True)

    # 3. Depth-6 AI vs Random (multiple seeds, both colors)
    random_matches = [
        ("d6_vs_random_p1_s42", "ai", 6, "random", 0, 42),
        ("random_vs_d6_p2_s42", "random", 0, "ai", 6, 42),
        ("d6_vs_random_p1_s100", "ai", 6, "random", 0, 100),
        ("random_vs_d6_p2_s100", "random", 0, "ai", 6, 100),
        ("d6_vs_random_p1_s2026", "ai", 6, "random", 0, 2026),
        ("random_vs_d6_p2_s2026", "random", 0, "ai", 6, 2026),
    ]
    ai_vs_random_record = {"wins": 0, "losses": 0, "draws": 0}
    for rid, p1, p1d, p2, p2d, seed in random_matches:
        print(f"[vs_random] {rid} ...", flush=True)
        res = verify_and_save_game(
            run_id=rid,
            level_id=f"{p1}-d{p1d}-vs-{p2}-d{p2d}-s{seed}",
            agent_id="connect4_ai_d6",
            p1=p1, p1_d=p1d,
            p2=p2, p2_d=p2d,
            seed=seed,
            verified_at=verified_at,
            notes=f"Depth-6 AI vs deterministic mt19937 random baseline (seed={seed}, Zobrist seed={ZOBRIST_SEED}).",
        )
        ai_player = 1 if p1 == "ai" else 2
        if res["winner"] == ai_player:
            ai_vs_random_record["wins"] += 1
        elif res["winner"] == 0:
            ai_vs_random_record["draws"] += 1
        else:
            ai_vs_random_record["losses"] += 1
        print(f"  -> plies={res['plies']} winner=P{res['winner']} ms={res['ai_elapsed_ms']} match={res['double_run_match']}", flush=True)
        runs.append(res)

    # 4. Depth-6 AI vs Greedy (both colors)
    greedy_matches = [
        ("d6_vs_greedy_p1", "ai", 6, "greedy", 0, 42),
        ("greedy_vs_d6_p2", "greedy", 0, "ai", 6, 42),
    ]
    ai_vs_greedy_record = {"wins": 0, "losses": 0, "draws": 0}
    for rid, p1, p1d, p2, p2d, seed in greedy_matches:
        print(f"[vs_greedy] {rid} ...", flush=True)
        res = verify_and_save_game(
            run_id=rid,
            level_id=f"{p1}-d{p1d}-vs-{p2}-d{p2d}",
            agent_id="connect4_ai_d6",
            p1=p1, p1_d=p1d,
            p2=p2, p2_d=p2d,
            seed=seed,
            verified_at=verified_at,
            notes=f"Depth-6 AI vs 1-ply greedy window-heuristic baseline (Zobrist seed={ZOBRIST_SEED}).",
        )
        ai_player = 1 if p1 == "ai" else 2
        if res["winner"] == ai_player:
            ai_vs_greedy_record["wins"] += 1
        elif res["winner"] == 0:
            ai_vs_greedy_record["draws"] += 1
        else:
            ai_vs_greedy_record["losses"] += 1
        print(f"  -> plies={res['plies']} winner=P{res['winner']} ms={res['ai_elapsed_ms']} match={res['double_run_match']}", flush=True)
        runs.append(res)

    all_ok = all(r["double_run_match"] for r in runs) and puzzle_res["double_run_match"]
    summary = {
        "schema_version": "1.0",
        "game_id": "ext_cpp_connect4_ai",
        "upstream_repo": UPSTREAM_REPO,
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "compiler": "clang++ -std=c++17 -O3 -Wall -Wextra -DZOBRIST_SEED=42u",
        "binary": "harness/adapters/ext_cpp_connect4_ai/bin/connect4_bench",
        "zobrist_seed": ZOBRIST_SEED,
        "all_double_run_verified": all_ok,
        "total_replays": len(runs) + 1,
        "puzzles_summary": {
            "depth": puzzle_res["depth"],
            "passed": puzzle_res["passed"],
            "total": puzzle_res["total"],
            "total_tt_lookups": puzzle_res["total_tt_lookups"],
            "total_tt_hits": puzzle_res["total_tt_hits"],
            "tt_hit_rate_pct": puzzle_res["tt_hit_rate_pct"],
            "ai_elapsed_ms": puzzle_res["ai_elapsed_ms"],
            "double_run_match": puzzle_res["double_run_match"],
            "determinism_hash": puzzle_res["determinism_hash"],
            "replay_file": puzzle_res["replay_file"],
        },
        "d6_vs_random_record": ai_vs_random_record,
        "d6_vs_greedy_record": ai_vs_greedy_record,
        "upstream_notes": {
            "zobrist_determinism_patch": "ai_det.cpp replaces srand((unsigned)time(nullptr)) with srand((unsigned)(ZOBRIST_SEED)) (default 42u).",
            "effective_search_depth": "getBestMove() applies each root move then calls minimax(copy, depth, ...), so effective depth is maxDepth + 1 plies.",
            "relative_zobrist_hash": "currentHash is toggled incrementally around root moves rather than recomputed from existing discs; valid within each getBestMove() call because ttTable.clear() runs before iterative deepening.",
        },
        "runs": runs,
        "puzzles": puzzle_res["puzzles"],
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"\nDONE: {len(runs) + 1} replays verified, all_double_run_verified={all_ok}")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
