#!/usr/bin/env python3
import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

WORK = Path("/dev/shm/mss_engine_work")
BIN = WORK / "mss_harness"
OUT_RUNS = WORK / "runs_out"
OUT_RUNS.mkdir(exist_ok=True)

COMMIT_SHA = "3407b0271d5fc4a03ec7763abbc0b31e3a6994f9"
GAME_ID = "ext_cpp_mss_engine"
UPSTREAM_REPO = "SigmaSagittari/mss-engine"
UPSTREAM_URL = "https://" + "github.com/" + UPSTREAM_REPO
NOW_ISO = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

BOARDS = [
    ("beginner_s1", 9, 9, 10, 1, 4, 4),
    ("beginner_s2", 9, 9, 10, 2, 4, 4),
    ("beginner_s3", 9, 9, 10, 3, 4, 4),
    ("intermediate_s1", 16, 16, 40, 1, 8, 8),
    ("intermediate_s2", 16, 16, 40, 2, 8, 8),
    ("intermediate_s3", 16, 16, 40, 3, 8, 8),
    ("expert_s1", 16, 30, 99, 1, 15, 8),
    ("expert_s2", 16, 30, 99, 2, 15, 8),
    ("expert_s3", 16, 30, 99, 3, 15, 8),
]

AGENTS = [
    ("baseline_safe_scan", "baseline_safe_scan"),
    ("tas_winrate_lowrisk", "tas_winrate_lowrisk"),
    ("tas_winrate_anytime", "tas_winrate_anytime"),
]


def trace_hash(d: dict) -> str:
    payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "rows": d["rows"],
        "cols": d["cols"],
        "mines": d["mines"],
        "seed": d["seed"],
        "actual_seed_lo": d["actual_seed_lo"],
        "actual_seed_hi": d["actual_seed_hi"],
        "first_x": d["first_x"],
        "first_y": d["first_y"],
        "state": d["state"],
        "solved": d["solved"],
        "clicks": d["clicks"],
        "safe_revealed": d["safe_revealed"],
        "remaining_safe": d["remaining_safe"],
        "actions": d["actions"],
        "outcomes": d["outcomes"],
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def actions_hash(actions: list) -> str:
    raw = json.dumps(actions, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def run_once(r, c, m, s, fx, fy, agent):
    out = subprocess.check_output(
        ["nice", "-n", "10", str(BIN), "run", str(r), str(c), str(m), str(s), str(fx), str(fy), agent],
        text=True,
    )
    return json.loads(out)


def replay_once(r, c, m, s, fx, fy, actions):
    inp = "\n".join(f"{x} {y}" for x, y in actions) + "\n"
    out = subprocess.check_output(
        ["nice", "-n", "10", str(BIN), "replay", str(r), str(c), str(m), str(s), str(fx), str(fy)],
        input=inp,
        text=True,
    )
    return json.loads(out)


rows_summary = []
for level_id, r, c, m, s, fx, fy in BOARDS:
    for agent_id, variant in AGENTS:
        d1 = run_once(r, c, m, s, fx, fy, agent_id)
        d2 = run_once(r, c, m, s, fx, fy, agent_id)
        dr = replay_once(r, c, m, s, fx, fy, d1["actions"])

        h1 = trace_hash(d1)
        h2 = trace_hash(d2)
        hr = trace_hash(dr)
        assert h1 == h2, f"Double-run mismatch for {level_id}/{agent_id}: {h1} != {h2}"
        assert h1 == hr, f"Replay mismatch for {level_id}/{agent_id}: {h1} != {hr}"

        ah = actions_hash(d1["actions"])
        fname = f"{GAME_ID}_{level_id}_{variant}.json"
        st = d1["state"]
        solved_str = str(d1["solved"]).lower()
        sr = d1["safe_revealed"]
        ts = d1["total_safe"]
        ck = d1["clicks"]
        n_act = len(d1["actions"])
        replay_obj = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": f"{level_id}-{c}x{r}-{m}m",
            "rng_seed": s,
            "tick_rate_hz": 0,
            "actions": d1["actions"],
            "final_score": sr,
            "frames_or_moves": n_act,
            "metric_label": "safe_revealed_count",
            "higher_is_better": True,
            "determinism_hash": h1,
            "agent_id": agent_id,
            "verified_at": NOW_ISO,
            "verified_double_run": True,
            "notes": (
                f"{UPSTREAM_REPO} ({agent_id}) on {level_id} "
                f"({c}x{r}, {m} mines, seed={s}, open=({fx},{fy})): "
                f"state={st}, solved={solved_str}, safe_revealed={sr}/{ts}, "
                f"clicks={ck}, actions={n_act}."
            ),
            "extra": {
                "upstream_repo": UPSTREAM_REPO,
                "upstream_url": UPSTREAM_URL,
                "upstream_license": "MIT",
                "board": {
                    "rows": r,
                    "cols": c,
                    "mines": m,
                    "total_cells": r * c,
                    "total_safe": ts,
                    "first_click": [fx, fy],
                    "actual_seed_lo": d1["actual_seed_lo"],
                    "actual_seed_hi": d1["actual_seed_hi"],
                },
                "state": st,
                "solved": d1["solved"],
                "clicks": ck,
                "safe_revealed_count": sr,
                "remaining_safe": d1["remaining_safe"],
                "actions_sha256": ah,
                "safe_moves": d1["safe_moves"],
                "guess_or_engine_moves": d1["guess_or_engine_moves"],
                "engine_calls": d1["engine_calls"],
                "verified_double_run_hashes": [h1, h2, hr],
                "compiler": "g++ (Ubuntu 11.4.0-1ubuntu1~22.04) 11.4.0 -std=c++20 -O2",
            },
        }
        (OUT_RUNS / fname).write_text(json.dumps(replay_obj, indent=2) + "\n", encoding="utf-8")
        rows_summary.append({
            "file": f"submissions/runs/{fname}",
            "level_id": level_id,
            "board": f"{c}x{r} ({m}m)",
            "seed": s,
            "agent_id": agent_id,
            "state": st,
            "solved": d1["solved"],
            "safe_revealed": sr,
            "total_safe": ts,
            "clicks": ck,
            "actions_count": n_act,
            "determinism_hash": h1,
            "actions_sha256": ah,
            "verified_double_run": True,
            "verified_replay": True,
        })

exp_stats = {}
for agent_id in ["baseline_safe_scan", "tas_winrate_lowrisk"]:
    wins = 0
    total_safe_rev = 0
    total_clicks = 0
    for s in range(1, 51):
        d = run_once(16, 30, 99, s, 15, 8, agent_id)
        if d["solved"]:
            wins += 1
        total_safe_rev += d["safe_revealed"]
        total_clicks += d["clicks"]
    exp_stats[agent_id] = {
        "boards": 50,
        "wins": wins,
        "win_rate": round(wins / 50.0, 4),
        "mean_safe_revealed": round(total_safe_rev / 50.0, 2),
        "mean_clicks": round(total_clicks / 50.0, 2),
    }

summary = {
    "game_id": GAME_ID,
    "upstream_repo": UPSTREAM_REPO,
    "upstream_url": UPSTREAM_URL,
    "upstream_license": "MIT",
    "commit_sha": COMMIT_SHA,
    "batch_ref": "Batch 43 #8",
    "generated_at": NOW_ISO,
    "host": "pro5kvrdma2",
    "compiler": "g++ 11.4.0 -std=c++20 -O2",
    "metric_label": "safe_revealed_count",
    "higher_is_better": True,
    "total_replays": len(rows_summary),
    "all_double_run_verified": all(x["verified_double_run"] for x in rows_summary),
    "all_replay_verified": all(x["verified_replay"] for x in rows_summary),
    "expert_50seed_benchmark": exp_stats,
    "runs": rows_summary,
}
(WORK / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
print(f"OK: Generated {len(rows_summary)} verified replays.")
print("Expert 50-seed benchmark:", json.dumps(exp_stats, indent=2))
