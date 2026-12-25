#!/usr/bin/env python3
"""Build check, dual-seed baseline vs TAS-optimized policy runner, double-run & replay verifier for kusum-bhattarai/Clash-Royale-Clone."""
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
SEARCH_ITERS = 6000

BIN = Path("/tmp/open-tas-build-cr/bin/ext_cpp_clash_royale_clone")
OUT_DIR = Path("/tmp/open-tas-build-cr/out")
OUT_DIR.mkdir(parents=True, exist_ok=True)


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


def run_cmd(args: list[str], dump_path: Path | None = None) -> tuple[dict, list[str]]:
    cmd = ["nice", "-n", "10", str(BIN), *args]
    out = subprocess.check_output(cmd, text=True).strip()
    meta = json.loads(out)
    actions: list[str] = []
    if dump_path is not None:
        actions = [line.strip() for line in dump_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return meta, actions


def verify_and_record(mode: str, agent_id: str, seed: int, now_iso: str, source_plan: Path | None = None) -> dict:
    tag = f"{agent_id}_seed{seed}"
    d1 = OUT_DIR / f"{tag}_r1.act"
    d2 = OUT_DIR / f"{tag}_r2.act"
    dr = OUT_DIR / f"{tag}_replay.act"

    if source_plan is None:
        # Baseline double-run directly from upstream StrategicAiController
        m1, a1 = run_cmd(["--mode", "baseline", "--seed", str(seed), "--max-ticks", str(MAX_TICKS), "--dump-actions", str(d1)], d1)
        m2, a2 = run_cmd(["--mode", "baseline", "--seed", str(seed), "--max-ticks", str(MAX_TICKS), "--dump-actions", str(d2)], d2)
    else:
        # TAS double-run replaying exact discovered plan
        m1, a1 = run_cmd(["--mode", "replay", "--seed", str(seed), "--max-ticks", str(MAX_TICKS), "--replay", str(source_plan), "--dump-actions", str(d1)], d1)
        m2, a2 = run_cmd(["--mode", "replay", "--seed", str(seed), "--max-ticks", str(MAX_TICKS), "--replay", str(source_plan), "--dump-actions", str(d2)], d2)

    h1, ah1 = canonical_hash(m1, a1)
    h2, ah2 = canonical_hash(m2, a2)
    assert h1 == h2 and ah1 == ah2, f"Double-run mismatch for {tag}: {h1} vs {h2} | {ah1} vs {ah2}"

    # Independent replay verification from d1
    mr, ar = run_cmd(["--mode", "replay", "--seed", str(seed), "--max-ticks", str(MAX_TICKS), "--replay", str(d1), "--dump-actions", str(dr)], dr)
    hr, ahr = canonical_hash(mr, ar)
    assert hr == h1 and ahr == ah1, f"Replay mismatch for {tag}: {hr} vs {h1} | {ahr} vs {ah1}"

    label = "baseline" if mode == "baseline" else "tas_opt"
    fname = f"{GAME_ID}_120s_{label}_seed{seed}.json"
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
        "agent_id": agent_id,
        "verified_at": now_iso,
        "verified_double_run": True,
        "notes": (
            f"kusum-bhattarai/Clash-Royale-Clone ({COMMIT_SHA}, MIT) headless C++20 Simulation library "
            f"(10 Hz fixed step 0.1s, 120s match, opponent: upstream cr::StrategicAiController, zero rule changes). "
            f"Double-run & independent --replay SHA-256 verified."
        ),
        "extra": {
            "repo_url": REPO_URL,
            "mode": mode,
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
        },
    }
    out_path = OUT_DIR / fname
    out_path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    return {
        "file": fname,
        "mode": mode,
        "agent_id": agent_id,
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
    }


def main() -> None:
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []

    for seed in (42, 99):
        base_row = verify_and_record("baseline", "baseline_strategic_ai", seed, now_iso)
        rows.append(base_row)

        plan_path = OUT_DIR / f"tas_search_seed{seed}.act"
        ms, _ = run_cmd(
            ["--mode", "search", "--seed", str(seed), "--max-ticks", str(MAX_TICKS), "--iters", str(SEARCH_ITERS), "--dump-actions", str(plan_path)],
            plan_path,
        )
        print(f"[SEARCH seed={seed}] result={ms['result']} ticks={ms['ticks_played']} hp={ms['p1_tower_hp']}-{ms['p2_tower_hp']} crowns={ms['p1_crowns']}-{ms['p2_crowns']} score={ms['final_score']}")
        tas_row = verify_and_record("tas", f"tas_sa_{SEARCH_ITERS}_deploy_opt_v1", seed, now_iso, source_plan=plan_path)
        tas_row["delta_score_vs_baseline"] = tas_row["final_score"] - base_row["final_score"]
        tas_row["delta_p1_hp_vs_baseline"] = tas_row["p1_tower_hp"] - base_row["p1_tower_hp"]
        tas_row["delta_p2_hp_vs_baseline"] = tas_row["p2_tower_hp"] - base_row["p2_tower_hp"]
        tas_row["delta_crowns_p1_vs_baseline"] = tas_row["p1_crowns"] - base_row["p1_crowns"]
        tas_row["delta_crowns_p2_vs_baseline"] = tas_row["p2_crowns"] - base_row["p2_crowns"]
        tas_row["delta_ticks_vs_baseline"] = tas_row["ticks_played"] - base_row["ticks_played"]
        rows.append(tas_row)

    summary = {
        "game_id": GAME_ID,
        "repo_url": REPO_URL,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "search_iters": SEARCH_ITERS,
        "verified_at": now_iso,
        "runs": rows,
    }
    (OUT_DIR / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
