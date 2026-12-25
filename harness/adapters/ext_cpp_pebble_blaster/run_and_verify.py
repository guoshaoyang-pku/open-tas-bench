#!/usr/bin/env python3
"""Build check, dual-seed baseline vs TAS predictive aim/evade runner, double-run & replay verifier for OMerkel/pebble_blaster."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

GAME_ID = "ext_cpp_pebble_blaster"
REPO_URL = "https://github.com/OMerkel/pebble_blaster"
COMMIT_SHA = "647df998"
LEVEL_ID = "1200x800-120hz-7200f"
TICK_RATE_HZ = 120
MAX_FRAMES = 7200

BIN = Path("/tmp/open-tas-build-pebble-blaster/bin/ext_cpp_pebble_blaster")
OUT_DIR = Path("/tmp/open-tas-build-pebble-blaster/out")
OUT_DIR.mkdir(parents=True, exist_ok=True)

TAS_FLAGS = [
    "--w-angle", "5.0",
    "--w-time", "0.8",
    "--fire-tol", "0.065",
    "--w-large", "-0.35",
    "--w-medium", "-0.1575",
]

RUNS = [
    ("baseline", "baseline_greedy_aim", [], 42),
    ("baseline", "baseline_greedy_aim", [], 99),
    ("tas", "tas_predictive_aim_evade_v1", TAS_FLAGS, 42),
    ("tas", "tas_predictive_aim_evade_v1", TAS_FLAGS, 99),
]


def sha256_bytes(b: bytes) -> str:
    return "sha256:" + hashlib.sha256(b).hexdigest()


def canonical_hash(meta: dict, actions: list[str]) -> tuple[str, str]:
    act_str = json.dumps(actions, separators=(",", ":"))
    actions_sha = sha256_bytes(act_str.encode("utf-8"))
    payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "rng_seed": meta["seed"],
        "tick_rate_hz": TICK_RATE_HZ,
        "max_frames": meta["max_frames"],
        "frames_played": meta["frames_played"],
        "final_score": meta["final_score"],
        "wave": meta["wave"],
        "waves_cleared": meta["waves_cleared"],
        "lives": meta["lives"],
        "deaths": meta["deaths"],
        "rocks_remaining": meta["rocks_remaining"],
        "shots_fired": meta["shots_fired"],
        "game_over": meta["game_over"],
        "world_hex": meta["world_hex"],
        "actions_sha256": actions_sha,
    }
    det_sha = sha256_bytes(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8"))
    return det_sha, actions_sha


def run_once(mode: str, extra_flags: list[str], seed: int, dump_path: Path) -> tuple[dict, list[str]]:
    cmd = [
        str(BIN), "--mode", mode, "--seed", str(seed), "--max-frames", str(MAX_FRAMES),
        "--dump-actions", str(dump_path), *extra_flags,
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    meta = json.loads(out)
    actions = [line.strip() for line in dump_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return meta, actions


def main() -> None:
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    summary_rows = []

    for mode, agent_id, flags, seed in RUNS:
        tag = f"{agent_id}_seed{seed}"
        d1 = OUT_DIR / f"{tag}_r1.act"
        d2 = OUT_DIR / f"{tag}_r2.act"
        d3 = OUT_DIR / f"{tag}_replay.act"

        m1, a1 = run_once(mode, flags, seed, d1)
        m2, a2 = run_once(mode, flags, seed, d2)

        h1, ah1 = canonical_hash(m1, a1)
        h2, ah2 = canonical_hash(m2, a2)
        assert h1 == h2 and ah1 == ah2, f"Double-run mismatch for {tag}: {h1} vs {h2}"

        out_rp = subprocess.check_output(
            [str(BIN), "--replay", str(d1), "--seed", str(seed), "--dump-actions", str(d3)],
            text=True,
        ).strip()
        mrp = json.loads(out_rp)
        arp = [line.strip() for line in d3.read_text(encoding="utf-8").splitlines() if line.strip()]
        hrp, ahrp = canonical_hash(mrp, arp)
        assert hrp == h1 and ahrp == ah1, f"Replay mismatch for {tag}: {hrp} vs {h1}"

        label = "baseline" if mode == "baseline" else "tas_opt"
        fname = f"{GAME_ID}_7200f_{label}_seed{seed}.json"
        record = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": LEVEL_ID,
            "rng_seed": seed,
            "tick_rate_hz": TICK_RATE_HZ,
            "actions": a1,
            "final_score": m1["final_score"],
            "frames_or_moves": m1["frames_played"],
            "metric_label": "score (upstream Game::award points)",
            "higher_is_better": True,
            "determinism_hash": h1,
            "agent_id": agent_id,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": (
                f"OMerkel/pebble_blaster ({COMMIT_SHA}, MIT) headless C++20 core.cpp driver "
                f"(120 Hz fixed step 1/120s, zero rule changes, 0 RNG/clock hits in core.hpp/core.cpp). "
                f"Double-run & independent --replay SHA-256 verified."
            ),
            "extra": {
                "repo_url": REPO_URL,
                "mode": mode,
                "horizon_frames": MAX_FRAMES,
                "elapsed_s": m1["elapsed_s"],
                "wave": m1["wave"],
                "waves_cleared": m1["waves_cleared"],
                "max_wave_reached": m1["max_wave_reached"],
                "first_wave1_clear_frame": m1["first_wave1_clear_frame"],
                "first_wave2_clear_frame": m1["first_wave2_clear_frame"],
                "first_wave3_clear_frame": m1["first_wave3_clear_frame"],
                "lives": m1["lives"],
                "deaths": m1["deaths"],
                "rocks_remaining": m1["rocks_remaining"],
                "saucer_active": m1["saucer_active"],
                "shots_fired": m1["shots_fired"],
                "game_over": m1["game_over"],
                "world_hex": m1["world_hex"],
                "actions_sha256": ah1,
                "run2_determinism_hash": h2,
                "replay_determinism_hash": hrp,
                "replay_verified": True,
                "action_encoding": "per-tick discrete button string (subset of L,R,T,F; N = none)",
                "solver_flags": flags,
            },
        }
        (OUT_DIR / fname).write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
        summary_rows.append({
            "file": fname,
            "agent_id": agent_id,
            "seed": seed,
            "final_score": m1["final_score"],
            "frames_played": m1["frames_played"],
            "wave": m1["wave"],
            "waves_cleared": m1["waves_cleared"],
            "first_wave1_clear_frame": m1["first_wave1_clear_frame"],
            "first_wave2_clear_frame": m1["first_wave2_clear_frame"],
            "first_wave3_clear_frame": m1["first_wave3_clear_frame"],
            "lives": m1["lives"],
            "deaths": m1["deaths"],
            "rocks_remaining": m1["rocks_remaining"],
            "shots_fired": m1["shots_fired"],
            "game_over": m1["game_over"],
            "world_hex": m1["world_hex"],
            "determinism_hash": h1,
            "actions_sha256": ah1,
            "verified_double_run": True,
            "replay_verified": True,
        })

    b42 = next(r for r in summary_rows if r["agent_id"] == "baseline_greedy_aim" and r["seed"] == 42)
    b99 = next(r for r in summary_rows if r["agent_id"] == "baseline_greedy_aim" and r["seed"] == 99)
    t42 = next(r for r in summary_rows if r["agent_id"] == "tas_predictive_aim_evade_v1" and r["seed"] == 42)
    t99 = next(r for r in summary_rows if r["agent_id"] == "tas_predictive_aim_evade_v1" and r["seed"] == 99)

    mean_b = (b42["final_score"] + b99["final_score"]) / 2.0
    mean_t = (t42["final_score"] + t99["final_score"]) / 2.0
    summary = {
        "game_id": GAME_ID,
        "repo_url": REPO_URL,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "tick_rate_hz": TICK_RATE_HZ,
        "verified_at": now_iso,
        "runs": summary_rows,
        "deltas_vs_baseline": {
            "seed42_score_delta": t42["final_score"] - b42["final_score"],
            "seed42_score_pct": round(100.0 * (t42["final_score"] - b42["final_score"]) / b42["final_score"], 2),
            "seed42_ratio": round(t42["final_score"] / b42["final_score"], 3),
            "seed42_waves_delta": t42["waves_cleared"] - b42["waves_cleared"],
            "seed42_wave1_speedup": round(b42["first_wave1_clear_frame"] / t42["first_wave1_clear_frame"], 3),
            "seed42_deaths_delta": t42["deaths"] - b42["deaths"],
            "seed99_score_delta": t99["final_score"] - b99["final_score"],
            "seed99_score_pct": round(100.0 * (t99["final_score"] - b99["final_score"]) / b99["final_score"], 2),
            "seed99_ratio": round(t99["final_score"] / b99["final_score"], 3),
            "seed99_waves_delta": t99["waves_cleared"] - b99["waves_cleared"],
            "seed99_wave1_speedup": round(b99["first_wave1_clear_frame"] / t99["first_wave1_clear_frame"], 3),
            "seed99_deaths_delta": t99["deaths"] - b99["deaths"],
            "mean_baseline_score": mean_b,
            "mean_tas_score": mean_t,
            "mean_score_delta": mean_t - mean_b,
            "mean_score_pct": round(100.0 * (mean_t - mean_b) / mean_b, 2),
            "mean_ratio": round(mean_t / mean_b, 3),
        },
    }
    (OUT_DIR / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
