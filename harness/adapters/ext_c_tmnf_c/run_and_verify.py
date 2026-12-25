#!/usr/bin/env python3
"""Run, double-verify SHA-256 determinism, and emit canonical open-tas-bench replays for ext_c_tmnf_c."""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ADAPTER_DIR = Path(__file__).resolve().parent
BIN = ADAPTER_DIR / "bin" / "ext_c_tmnf_c"
OUT_DIR = Path(sys.argv[1]) if len(sys.argv) > 1 else ADAPTER_DIR / "runs"
OUT_DIR.mkdir(parents=True, exist_ok=True)

COMMIT_SHA = "eb6be045970e"
GAME_ID = "ext_c_tmnf_c"
LEVEL_ID = "tmnf_c_synthetic_chicane"
UPSTREAM_REPO = "https://github.com/adonis-singh/TMNF-C"
METRIC_LABEL = "finish_time_ms (100 Hz tick * 10 ms; lower is better)"
BEAM_WIDTH = int(sys.argv[2]) if len(sys.argv) > 2 else 64
MAX_TICKS = int(sys.argv[3]) if len(sys.argv) > 3 else 2000


def parse_summary(line: str) -> dict:
    assert line.startswith("SUMMARY "), f"Unexpected summary line: {line!r}"
    out: dict = {}
    int_keys = {"finished", "ticks", "finish_time_ms", "checkpoints", "total_checkpoints", "off_track_ticks"}
    for part in line[len("SUMMARY "):].split():
        k, v = part.split("=", 1)
        out[k] = int(v) if k in int_keys else float(v)
    return out


def replay_once(actions: list[str]) -> tuple[dict, str, float]:
    inp = (" ".join(actions) + "\n").encode("ascii")
    t0 = time.perf_counter()
    proc = subprocess.run([str(BIN), "replay", "trace"], input=inp, capture_output=True, check=True)
    elapsed = time.perf_counter() - t0
    lines = proc.stdout.decode("ascii").splitlines()
    assert lines and lines[-1].startswith("SUMMARY "), "Missing SUMMARY line"
    trace_bytes = ("\n".join(lines[:-1]) + "\n").encode("ascii")
    det_hash = "sha256:" + hashlib.sha256(trace_bytes).hexdigest()
    summary = parse_summary(lines[-1])
    return summary, det_hash, elapsed


def verify_double_run(actions: list[str]) -> tuple[dict, str, str, float]:
    s1, h1, t1 = replay_once(actions)
    s2, h2, t2 = replay_once(actions)
    assert h1 == h2, f"Non-determinism detected: {h1} != {h2}"
    assert s1 == s2, f"Summary mismatch: {s1} != {s2}"
    actions_hash = "sha256:" + hashlib.sha256(
        json.dumps(actions[: s1["ticks"]], separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return s1, h1, actions_hash, round(min(t1, t2), 6)


def run_cmd(args: list[str]) -> tuple[list[str], dict, float]:
    t0 = time.perf_counter()
    proc = subprocess.run([str(BIN), *args], capture_output=True, check=True, text=True)
    elapsed = round(time.perf_counter() - t0, 4)
    lines = proc.stdout.splitlines()
    act_line = next(l for l in lines if l.startswith("ACTIONS "))
    sum_line = next(l for l in lines if l.startswith("SUMMARY "))
    actions = act_line[len("ACTIONS "):].split()
    return actions, parse_summary(sum_line), elapsed


def write_replay(
    filename: str,
    agent_id: str,
    actions: list[str],
    summary: dict,
    det_hash: str,
    actions_hash: str,
    elapsed_sec: float,
    policy_description: str,
    search_elapsed_sec: float | None = None,
    baseline_summary: dict | None = None,
) -> dict:
    executed = actions[: summary["ticks"]]
    extra = {
        "finished": bool(summary["finished"]),
        "cleared": bool(summary["finished"]),
        "ticks": summary["ticks"],
        "finish_time_ms": summary["finish_time_ms"],
        "finish_time_sec": round(summary["finish_time_ms"] / 1000.0, 3),
        "checkpoints": summary["checkpoints"],
        "total_checkpoints": summary["total_checkpoints"],
        "off_track_ticks": summary["off_track_ticks"],
        "progress_m": summary["progress"],
        "finish_dist_m": summary["finish_dist"],
        "final_lateral_m": summary["lateral"],
        "final_pos": {"x": summary["x"], "y": summary["y"], "z": summary["z"]},
        "final_vel": {"vx": summary["vx"], "vz": summary["vz"]},
        "final_speed_mps": summary["speed"],
        "final_yaw_rad": summary["yaw"],
        "rng_calls": 0,
        "tick_hz": 100,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": COMMIT_SHA,
        "upstream_license": "MIT",
        "asset_note": "Synthetic S-chicane & Stadium-like tuning fixture (upstream TMNF-C does not bundle proprietary TrackMania game assets).",
        "fp_flags": "-std=c11 -O2 -ffp-contract=off -fno-fast-math -fno-math-errno -fno-tree-slp-vectorize",
        "actions_sha256": actions_hash,
        "replay_elapsed_sec": elapsed_sec,
        "search_elapsed_sec": search_elapsed_sec,
        "policy_description": policy_description,
    }
    if baseline_summary is not None:
        extra["delta_ticks_vs_baseline"] = summary["ticks"] - baseline_summary["ticks"]
        extra["delta_ms_vs_baseline"] = summary["finish_time_ms"] - baseline_summary["finish_time_ms"]
        extra["delta_off_track_ticks_vs_baseline"] = summary["off_track_ticks"] - baseline_summary["off_track_ticks"]
        extra["speedup_pct_vs_baseline"] = round(
            100.0 * (baseline_summary["ticks"] - summary["ticks"]) / max(1, baseline_summary["ticks"]), 2
        )

    payload = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "level_id": LEVEL_ID,
        "agent_id": agent_id,
        "rng_seed": 0,
        "frames_or_moves": summary["ticks"],
        "final_score": summary["finish_time_ms"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "actions": executed,
        "determinism_hash": det_hash,
        "verified_double_run": True,
        "commit_sha": COMMIT_SHA,
        "tick_rate_hz": 100,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "created_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "extra": extra,
    }
    out_path = OUT_DIR / filename
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def main() -> None:
    base_actions, _, base_search_s = run_cmd(["baseline", "naive_center", str(MAX_TICKS)])
    base_sum, base_h, base_ah, base_t = verify_double_run(base_actions)
    base_payload = write_replay(
        filename="ext_c_tmnf_c_synthetic_chicane_naive_baseline.json",
        agent_id="naive_center_baseline",
        actions=base_actions,
        summary=base_sum,
        det_hash=base_h,
        actions_hash=base_ah,
        elapsed_sec=base_t,
        search_elapsed_sec=base_search_s,
        policy_description="Full-throttle proportional steering toward next centerline/checkpoint waypoint (no braking, no apex lookahead).",
    )

    tas_actions, _, tas_search_s = run_cmd(["solve", str(BEAM_WIDTH), str(MAX_TICKS)])
    tas_sum, tas_h, tas_ah, tas_t = verify_double_run(tas_actions)
    tas_payload = write_replay(
        filename="ext_c_tmnf_c_synthetic_chicane_beam_coord_tas.json",
        agent_id=f"beam{BEAM_WIDTH}_coord_tas",
        actions=tas_actions,
        summary=tas_sum,
        det_hash=tas_h,
        actions_hash=tas_ah,
        elapsed_sec=tas_t,
        search_elapsed_sec=tas_search_s,
        baseline_summary=base_sum,
        policy_description=f"Stage 1 lookahead beam search (width={BEAM_WIDTH}, 8-tick macro actions over 9 throttle/brake/steer controls) + Stage 2 multi-scale coordinate-descent polish (windows 16, 8, 4, 2 ticks).",
    )

    summary = {
        "game_id": GAME_ID,
        "level_id": LEVEL_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": COMMIT_SHA,
        "verified_double_run": True,
        "baseline": {
            "agent_id": base_payload["agent_id"],
            "finished": base_sum["finished"],
            "ticks": base_sum["ticks"],
            "finish_time_ms": base_sum["finish_time_ms"],
            "checkpoints": base_sum["checkpoints"],
            "off_track_ticks": base_sum["off_track_ticks"],
            "final_speed_mps": base_sum["speed"],
            "determinism_hash": base_h,
            "actions_sha256": base_ah,
        },
        "tas": {
            "agent_id": tas_payload["agent_id"],
            "finished": tas_sum["finished"],
            "ticks": tas_sum["ticks"],
            "finish_time_ms": tas_sum["finish_time_ms"],
            "checkpoints": tas_sum["checkpoints"],
            "off_track_ticks": tas_sum["off_track_ticks"],
            "final_speed_mps": tas_sum["speed"],
            "determinism_hash": tas_h,
            "actions_sha256": tas_ah,
            "search_elapsed_sec": tas_search_s,
            "delta_ticks_vs_baseline": tas_sum["ticks"] - base_sum["ticks"],
            "delta_ms_vs_baseline": tas_sum["finish_time_ms"] - base_sum["finish_time_ms"],
            "delta_off_track_ticks_vs_baseline": tas_sum["off_track_ticks"] - base_sum["off_track_ticks"],
            "speedup_pct_vs_baseline": round(
                100.0 * (base_sum["ticks"] - tas_sum["ticks"]) / max(1, base_sum["ticks"]), 2
            ),
        },
    }
    (ADAPTER_DIR / "verify_summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
