#!/usr/bin/env python3
"""Build, solve, double-run verify, and emit canonical replays for h8man/Load-n-Lock."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
import sys
from pathlib import Path

GAME_ROOT = Path("/tmp/open-tas-ext-batch39/h8man__Load-n-Lock")
WORK_DIR = Path("/tmp/open-tas-ext-batch39/load_n_lock_adapter")
BIN_PATH = WORK_DIR / "load_n_lock_harness"
OUT_DIR = WORK_DIR / "runs"

GAME_ID = "ext_cpp_load_n_lock"
COMMIT_SHA = "17feb4be"
LEVELS = ["level01", "level02", "level03"]
SOLVERS = ["baseline_greedy", "tas_min_moves", "tas_min_pushes"]


def sha256_hex(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


def build_binary() -> None:
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    cmd = [
        "nice", "-n", "10",
        "g++", "-std=c++17", "-O2", "-Wall", "-Wextra",
        f"-I{GAME_ROOT / 'src' / 'game'}",
        str(WORK_DIR / "harness.cpp"),
        str(GAME_ROOT / "src" / "game" / "GameLogic.cpp"),
        str(GAME_ROOT / "src" / "game" / "Cutscene.cpp"),
        "-o", str(BIN_PATH),
    ]
    print("Building:", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)


def run_cmd_json(args: list[str]) -> dict:
    proc = subprocess.run(
        ["nice", "-n", "10", str(BIN_PATH), *args],
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(proc.stdout)


def determinism_digest(level_id: str, replay: dict, actions_list: list[str]) -> str:
    payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "solved": replay["solved"],
        "valid": replay["valid"],
        "moves": replay["moves"],
        "pushes": replay["pushes"],
        "invalid_moves": replay["invalid_moves"],
        "final_player_x": replay["final_player_x"],
        "final_player_y": replay["final_player_y"],
        "state_digest_u64": replay["state_digest_u64"],
        "final_board": replay["final_board"],
        "actions": actions_list,
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return sha256_hex(raw)


def main() -> int:
    build_binary()
    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    summary: list[dict] = []

    for level_id in LEVELS:
        level_path = GAME_ROOT / "assets" / "levels" / f"{level_id}.sok"
        if not level_path.exists():
            raise FileNotFoundError(f"Missing level: {level_path}")

        for solver in SOLVERS:
            solve_res = run_cmd_json([
                "--mode", "solve",
                "--level", str(level_path),
                "--solver", solver,
                "--max-expansions", "500000",
            ])
            actions_str = solve_res["actions"]
            actions_list = list(actions_str)

            # Double-run replay verification through GameLogic directly
            r1 = run_cmd_json(["--mode", "replay", "--level", str(level_path), "--actions", actions_str])
            r2 = run_cmd_json(["--mode", "replay", "--level", str(level_path), "--actions", actions_str])

            h1 = determinism_digest(level_id, r1, actions_list)
            h2 = determinism_digest(level_id, r2, actions_list)
            if h1 != h2 or r1 != r2:
                raise RuntimeError(f"Non-deterministic replay detected for {level_id}/{solver}: {h1} != {h2}")

            actions_sha = sha256_hex(json.dumps(actions_list, separators=(",", ":")).encode("utf-8"))
            metric_label = "pushes" if solver == "tas_min_pushes" else "moves"
            final_score = float(r1["pushes"] if solver == "tas_min_pushes" else r1["moves"])

            record = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": 0,
                "tick_rate_hz": 0,
                "actions": actions_list,
                "final_score": final_score,
                "frames_or_moves": int(r1["moves"]),
                "metric_label": metric_label,
                "higher_is_better": False,
                "determinism_hash": h1,
                "actions_sha256": actions_sha,
                "agent_id": solver,
                "verified_at": verified_at,
                "verified_double_run": True,
                "notes": (
                    f"h8man/Load-n-Lock ({COMMIT_SHA}, MIT) C++17 headless harness driving "
                    f"src/game/GameLogic.cpp directly on pro5kvrdma2; double-run bit-identical."
                ),
                "extra": {
                    "solved": bool(r1["solved"]),
                    "valid_replay": bool(r1["valid"]),
                    "moves": int(r1["moves"]),
                    "pushes": int(r1["pushes"]),
                    "invalid_moves": int(r1["invalid_moves"]),
                    "expansions": int(solve_res["expansions"]),
                    "elapsed_ms": round(float(solve_res["elapsed_ms"]), 3),
                    "stop_reason": solve_res["stop_reason"],
                    "width": int(solve_res["width"]),
                    "height": int(solve_res["height"]),
                    "boxes": int(solve_res["boxes"]),
                    "state_digest_u64": r1["state_digest_u64"],
                    "final_player_x": int(r1["final_player_x"]),
                    "final_player_y": int(r1["final_player_y"]),
                },
            }

            out_path = OUT_DIR / f"{GAME_ID}_{level_id}_{solver}.json"
            out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
            summary.append({
                "level": level_id,
                "solver": solver,
                "solved": r1["solved"],
                "stop_reason": solve_res["stop_reason"],
                "moves": r1["moves"],
                "pushes": r1["pushes"],
                "expansions": solve_res["expansions"],
                "elapsed_ms": round(float(solve_res["elapsed_ms"]), 2),
                "determinism_hash": h1,
                "actions_sha256": actions_sha,
            })

    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
