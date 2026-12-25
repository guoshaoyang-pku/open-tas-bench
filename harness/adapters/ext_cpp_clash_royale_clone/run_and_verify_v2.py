#!/usr/bin/env python3
"""Double-run & independent replay verifier for ext_cpp_clash_royale_clone v2 TAS plans."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

GAME_ID = "ext_cpp_clash_royale_clone"
REPO_URL = "https://github.com/kusum-bhattarai/Clash-Royale-Clone"
COMMIT_SHA = "11f872cd"
LEVEL_ID = "standard-41x35-120s-10hz-vs-strategic-ai"
TICK_RATE_HZ = 10
MAX_TICKS = 1201
AGENT_ID = "tas_sa_mt24_600k_polish_v2"

BIN = Path("/tmp/open-tas-build-cr/bin/ext_cpp_clash_royale_clone")
OUT_DIR = Path("/tmp/open-tas-build-cr/out")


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
        "ticks_played": meta["ticks_played"],
        "result": meta["result"],
        "p1_tower_hp": meta["p1_tower_hp"],
        "p2_tower_hp": meta["p2_tower_hp"],
        "p1_crowns": meta["p1_crowns"],
        "p2_crowns": meta["p2_crowns"],
        "final_score": meta["final_score"],
        "p1_deploys": meta["p1_deploys"],
        "p2_deploys": meta["p2_deploys"],
        "state_hash_hex": meta["state_hash_hex"],
        "actions_sha256": actions_sha,
    }
    det_sha = sha256_bytes(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8"))
    return det_sha, actions_sha


def run_cmd(args: list[str], dump_path: Path) -> tuple[dict, list[str]]:
    cmd = ["nice", "-n", "10", str(BIN), *args]
    out = subprocess.check_output(cmd, text=True).strip()
    meta = json.loads(out)
    actions = [line.strip() for line in dump_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return meta, actions


def verify_seed(seed: int, source_plan: Path, now_iso: str) -> dict:
    tag = f"{AGENT_ID}_seed{seed}"
    d1 = OUT_DIR / f"{tag}_r1.act"
    d2 = OUT_DIR / f"{tag}_r2.act"
    dr = OUT_DIR / f"{tag}_replay.act"

    m1, a1 = run_cmd(["--mode", "replay", "--seed", str(seed), "--max-ticks", str(MAX_TICKS), "--replay", str(source_plan), "--dump-actions", str(d1)], d1)
    m2, a2 = run_cmd(["--mode", "replay", "--seed", str(seed), "--max-ticks", str(MAX_TICKS), "--replay", str(source_plan), "--dump-actions", str(d2)], d2)
    h1, ah1 = canonical_hash(m1, a1)
    h2, ah2 = canonical_hash(m2, a2)
    assert h1 == h2 and ah1 == ah2, f"Double-run mismatch for {tag}: {h1} vs {h2} | {ah1} vs {ah2}"

    mr, ar = run_cmd(["--mode", "replay", "--seed", str(seed), "--max-ticks", str(MAX_TICKS), "--replay", str(d1), "--dump-actions", str(dr)], dr)
    hr, ahr = canonical_hash(mr, ar)
    assert hr == h1 and ahr == ah1, f"Replay mismatch for {tag}: {hr} vs {h1} | {ahr} vs {ah1}"

    # Load v1 records for exact delta reporting
    v1_base = json.loads((OUT_DIR / f"{GAME_ID}_120s_baseline_seed{seed}.json").read_text(encoding="utf-8"))
    v1_tas = json.loads((OUT_DIR / f"{GAME_ID}_120s_tas_opt_seed{seed}.json").read_text(encoding="utf-8"))

    fname = f"{GAME_ID}_120s_tas_opt_v2_seed{seed}.json"
    record = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "rng_seed": seed,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": a1,
        "final_score": m1["final_score"],
        "frames_or_moves": m1["ticks_played"],
        "metric_label": "tower_hp_diff (P1_tower_HP - P2_tower_HP; max +7000)",
        "higher_is_better": True,
        "determinism_hash": h1,
        "agent_id": AGENT_ID,
        "verified_at": now_iso,
        "verified_double_run": True,
        "notes": (
            f"kusum-bhattarai/Clash-Royale-Clone ({COMMIT_SHA}, MIT) headless C++20 Simulation library "
            f"(10 Hz fixed step 0.1s, 120s match, opponent: upstream cr::StrategicAiController, zero rule changes). "
            f"v2 multi-threaded SA (24 threads x 25,000 iters = 600,000 evals + coordinate-descent timing polish). "
            f"Double-run & independent --replay SHA-256 verified against unmodified v1 harness binary."
        ),
        "extra": {
            "repo_url": REPO_URL,
            "mode": "tas",
            "version": "v2",
            "opponent": "upstream cr::StrategicAiController (default tuning)",
            "max_ticks": MAX_TICKS,
            "elapsed_s": m1["elapsed_s"],
            "result": m1["result"],
            "p1_tower_hp": m1["p1_tower_hp"],
            "p2_tower_hp": m1["p2_tower_hp"],
            "p1_crowns": m1["p1_crowns"],
            "p2_crowns": m1["p2_crowns"],
            "p1_deploys": m1["p1_deploys"],
            "p2_deploys": m1["p2_deploys"],
            "p1_elixir_end": m1["p1_elixir"],
            "p2_elixir_end": m1["p2_elixir"],
            "state_hash_hex": m1["state_hash_hex"],
            "actions_sha256": ah1,
            "run2_determinism_hash": h2,
            "replay_determinism_hash": hr,
            "replay_verified": True,
            "action_encoding": "sparse deploy list: '<tick>:<card_id>:<L|R>'",
            "delta_score_vs_v1_baseline": m1["final_score"] - v1_base["final_score"],
            "delta_ticks_vs_v1_baseline": m1["ticks_played"] - v1_base["frames_or_moves"],
            "delta_score_vs_v1_tas": m1["final_score"] - v1_tas["final_score"],
            "delta_p1_hp_vs_v1_tas": m1["p1_tower_hp"] - v1_tas["extra"]["p1_tower_hp"],
            "delta_p2_hp_vs_v1_tas": m1["p2_tower_hp"] - v1_tas["extra"]["p2_tower_hp"],
            "delta_crowns_p1_vs_v1_tas": m1["p1_crowns"] - v1_tas["extra"]["p1_crowns"],
            "delta_ticks_vs_v1_tas": m1["ticks_played"] - v1_tas["frames_or_moves"],
            "delta_deploys_vs_v1_tas": m1["p1_deploys"] - v1_tas["extra"]["p1_deploys"],
        },
    }
    (OUT_DIR / fname).write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    return {
        "file": fname,
        "mode": "tas",
        "version": "v2",
        "agent_id": AGENT_ID,
        "seed": seed,
        "result": m1["result"],
        "ticks_played": m1["ticks_played"],
        "elapsed_s": m1["elapsed_s"],
        "p1_tower_hp": m1["p1_tower_hp"],
        "p2_tower_hp": m1["p2_tower_hp"],
        "p1_crowns": m1["p1_crowns"],
        "p2_crowns": m1["p2_crowns"],
        "final_score": m1["final_score"],
        "p1_deploys": m1["p1_deploys"],
        "p2_deploys": m1["p2_deploys"],
        "determinism_hash": h1,
        "actions_sha256": ah1,
        "state_hash_hex": m1["state_hash_hex"],
        "verified_double_run": True,
        "replay_verified": True,
        "delta_score_vs_v1_tas": record["extra"]["delta_score_vs_v1_tas"],
        "delta_ticks_vs_v1_tas": record["extra"]["delta_ticks_vs_v1_tas"],
        "delta_p1_hp_vs_v1_tas": record["extra"]["delta_p1_hp_vs_v1_tas"],
        "delta_p2_hp_vs_v1_tas": record["extra"]["delta_p2_hp_vs_v1_tas"],
        "delta_crowns_p1_vs_v1_tas": record["extra"]["delta_crowns_p1_vs_v1_tas"],
        "delta_deploys_vs_v1_tas": record["extra"]["delta_deploys_vs_v1_tas"],
    }


def main() -> None:
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = [
        verify_seed(42, OUT_DIR / "tas_v2_seed42.act", now_iso),
        verify_seed(99, OUT_DIR / "tas_v2_seed99.act", now_iso),
    ]
    summary = {
        "game_id": GAME_ID,
        "repo_url": REPO_URL,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "version": "v2",
        "agent_id": AGENT_ID,
        "search_budget": "24 threads x 25,000 SA iters (600,000 evals) + coordinate-descent timing polish",
        "verified_at": now_iso,
        "runs": rows,
    }
    (OUT_DIR / "summary_v2.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
