#!/usr/bin/env python3
"""Double-run SHA-256 verifier and replay emitter for ext_jvns_snake."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import pathlib
import subprocess
import tempfile

ADAPTER_DIR = pathlib.Path(__file__).resolve().parent
REPO_ROOT = ADAPTER_DIR.parent.parent.parent
BIN_PATH = ADAPTER_DIR / "bin" / "snake_headless"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = ADAPTER_DIR / "verify_summary.json"

COMMIT_SHA = "7b900e732b39c58bccfa8fab9fef9a36d4161392"
WIDTH = 20
HEIGHT = 15
NUM_FOODS = 6
MAX_STEPS = 200
TICK_RATE_HZ = 10  # matches timeout(100) in src/main.c


def run_driver(seed: int, mode: str, tape: str | None = None) -> tuple[dict, str]:
    if not BIN_PATH.exists():
        raise FileNotFoundError(f"Missing {BIN_PATH}; run ./build.sh first")

    base_cmd = [
        str(BIN_PATH),
        "--seed", str(seed),
        "--width", str(WIDTH),
        "--height", str(HEIGHT),
        "--foods", str(NUM_FOODS),
        "--max-steps", str(MAX_STEPS),
        "--mode", mode,
    ]
    tmp_path: pathlib.Path | None = None
    try:
        if tape is not None:
            tf = tempfile.NamedTemporaryFile("w", delete=False, suffix=".tape")
            tf.write(tape)
            tf.close()
            tmp_path = pathlib.Path(tf.name)
            base_cmd.extend(["--tape", str(tmp_path)])

        meta_out = subprocess.check_output(base_cmd, text=True).strip()
        meta = json.loads(meta_out)
        trace_out = subprocess.check_output(base_cmd + ["--dump-trace"], text=True)
        digest = hashlib.sha256(trace_out.encode("utf-8")).hexdigest()
        return meta, digest
    finally:
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink()


def verify_mode(mode: str, agent_id: str, seed: int) -> dict:
    r1, h1 = run_driver(seed, mode)
    r2, h2 = run_driver(seed, mode)
    rt, ht = run_driver(seed, mode, tape=r1["actions"])
    r99, h99 = run_driver(99, mode)

    det_ok = (
        h1 == h2 == ht
        and r1["score"] == r2["score"] == rt["score"]
        and r1["steps"] == r2["steps"] == rt["steps"]
        and r1["snake_length"] == r2["snake_length"] == rt["snake_length"]
    )
    seed99_diff = h1 != h99

    return {
        "mode": mode,
        "agent_id": agent_id,
        "seed": seed,
        "meta": r1,
        "sha256": h1,
        "double_run_match": det_ok,
        "tape_replay_match": (h1 == ht),
        "seed99_sha256": h99,
        "seed99_score": r99["score"],
        "seed99_steps": r99["steps"],
        "seed99_distinct": seed99_diff,
    }


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")

    base = verify_mode("baseline", "baseline_straight_right", 42)
    scr = verify_mode("scripted", "scripted_food_seeker", 42)
    beats = (
        scr["meta"]["score"] > base["meta"]["score"]
        and scr["meta"]["snake_length"] > base["meta"]["snake_length"]
    )
    all_ok = (
        base["double_run_match"]
        and base["seed99_distinct"]
        and scr["double_run_match"]
        and scr["seed99_distinct"]
        and beats
    )

    out_files = []
    for res, fname in [
        (base, "ext_jvns_snake_baseline_straight_seed42.json"),
        (scr, "ext_jvns_snake_scripted_food_seeker_seed42.json"),
    ]:
        fp = RUNS_DIR / fname
        actions_list = list(res["meta"]["actions"])
        payload = {
            "schema_version": "1.0",
            "game_id": "ext_jvns_snake",
            "commit_sha": COMMIT_SHA,
            "level_id": f"{WIDTH}x{HEIGHT}_f{NUM_FOODS}",
            "rng_seed": 42,
            "tick_rate_hz": TICK_RATE_HZ,
            "actions": actions_list,
            "final_score": res["meta"]["score"],
            "frames_or_moves": res["meta"]["steps"],
            "metric_label": "foods_eaten",
            "higher_is_better": True,
            "determinism_hash": f"sha256:{res['sha256']}",
            "agent_id": res["agent_id"],
            "verified_at": now_iso,
            "verified_double_run": res["double_run_match"],
            "notes": (
                "jvns/snake headless native C adapter linking src/backend.c without ncurses; "
                "calls create_board(snake, foods, xmax, ymax) matching src/backend.c parameter order. "
                "actions are per-tick direction chars (U/D/L/R)."
            ),
            "extra": {
                "snake_length": res["meta"]["snake_length"],
                "game_over": res["meta"]["game_over"],
                "tape_replay_match": res["tape_replay_match"],
                "max_steps": MAX_STEPS,
                "seed99_hash": f"sha256:{res['seed99_sha256']}",
                "seed99_distinct": res["seed99_distinct"],
                "seed99_score": res["seed99_score"],
                "seed99_steps": res["seed99_steps"],
            },
        }
        fp.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        out_files.append(str(fp.relative_to(REPO_ROOT)))
        print(
            f"[{res['mode']:8s}] score={res['meta']['score']:3d} len={res['meta']['snake_length']:3d} "
            f"steps={res['meta']['steps']:3d} over={res['meta']['game_over']} "
            f"det={res['double_run_match']} s99_diff={res['seed99_distinct']} "
            f"hash={res['sha256'][:16]}..."
        )

    summary = {
        "adapter_id": "ext_jvns_snake",
        "upstream_repo": "https://github.com/jvns/snake",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "verified_at": now_iso,
        "all_passed": all_ok,
        "beats_baseline": beats,
        "board": {"width": WIDTH, "height": HEIGHT, "foods": NUM_FOODS, "max_steps": MAX_STEPS},
        "replays": out_files,
        "baseline": {k: v for k, v in base.items() if k != "meta"} | {"meta": {k: v for k, v in base["meta"].items() if k != "actions"}},
        "scripted": {k: v for k, v in scr.items() if k != "meta"} | {"meta": {k: v for k, v in scr["meta"].items() if k != "actions"}},
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {SUMMARY_PATH.relative_to(REPO_ROOT)} (all_passed={all_ok}, beats_baseline={beats})")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
