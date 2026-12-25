#!/usr/bin/env python3
"""Run and double-run SHA-256 verify ext_c_pacman_hard (10-round sudden-death endurance gauntlet).

Strictly reuses harness/adapters/ext_c_pacman/bin/pacman_headless read-only.
Writes ONLY inside harness/adapters/ext_c_pacman_hard/ and submissions/runs/ext_c_pacman_hard_*.json.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

ADAPTER_DIR = Path(__file__).resolve().parent
ROOT = ADAPTER_DIR.parents[2]
BIN = ROOT / "harness" / "adapters" / "ext_c_pacman" / "bin" / "pacman_headless"
RUNS_DIR = ROOT / "submissions" / "runs"

ADAPTER_ID = "ext_c_pacman_hard"
UPSTREAM_REPO = "https://github.com/marianodato/Pacman"
LICENSE = "MIT"
COMMIT_SHA = "80794bbc891da57fa6bd8adcda28538d8a201b03"
LEVEL_ID = "gauntlet-10r-1000pts-sudden-death-153x38"
TICK_RATE_HZ = 60.0
METRIC_LABEL = "cumulative_player_score"

ROUNDS = 10
POINTS_PER_PICKUP = 10
TARGET_SCORE = ROUNDS * 100
TOTAL_PELLETS = ROUNDS * 10
MAX_TOTAL_TICKS = 2000
MAX_ENEMY_SCORE_FOR_CLEAR = 200


def run_single_round(
    mode: str,
    seed: int,
    max_ticks: int,
    actions: str | None = None,
) -> dict:
    cmd = [
        str(BIN),
        "--mode",
        mode,
        "--seed",
        str(seed),
        "--max-ticks",
        str(max_ticks),
    ]
    if actions is not None:
        cmd.extend(["--actions", actions])
    proc = subprocess.run(cmd, capture_output=True, text=True, check=True)
    line = proc.stdout.strip().splitlines()[-1]
    return json.loads(line)


def run_gauntlet(
    mode: str,
    base_seed: int,
    replay_rounds: list[str] | None = None,
) -> dict:
    rounds_meta: list[dict] = []
    round_action_tapes: list[str] = []
    flat_actions: list[str] = []

    cumulative_score = 0
    cumulative_enemy_score = 0
    total_ticks = 0
    total_food_spawns = 0
    rounds_won = 0
    outcome = "timeout"
    death_tick: int | None = None
    death_round: int | None = None

    for r_idx in range(ROUNDS):
        remaining_budget = MAX_TOTAL_TICKS - total_ticks
        if remaining_budget <= 0:
            outcome = "timeout"
            break

        round_seed = base_seed * 1000 + r_idx
        if replay_rounds is not None:
            meta = run_single_round(
                "replay",
                round_seed,
                max_ticks=remaining_budget,
                actions=replay_rounds[r_idx],
            )
        else:
            meta = run_single_round(
                mode,
                round_seed,
                max_ticks=remaining_budget,
            )

        cumulative_score += int(meta["score_good"])
        cumulative_enemy_score += int(meta["score_bad"])
        total_ticks += int(meta["ticks"])
        total_food_spawns += int(meta["food_spawns"])
        round_action_tapes.append(meta["actions"])
        flat_actions.extend(list(meta["actions"]))

        rounds_meta.append({
            "round": r_idx,
            "seed": round_seed,
            "outcome": meta["outcome"],
            "won": bool(meta["won"]),
            "score_good": int(meta["score_good"]),
            "score_bad": int(meta["score_bad"]),
            "ticks": int(meta["ticks"]),
            "food_spawns": int(meta["food_spawns"]),
            "final_px": int(meta["final_px"]),
            "final_py": int(meta["final_py"]),
            "final_food_x": int(meta["final_food_x"]),
            "final_food_y": int(meta["final_food_y"]),
            "trace_fnv1a64": meta["trace_fnv1a64"],
        })

        if meta["won"]:
            rounds_won += 1
        elif meta["outcome"] == "lose":
            outcome = "lose"
            death_tick = total_ticks
            death_round = r_idx
            break
        else:
            outcome = "timeout"
            break

    pellets_cleared = cumulative_score // POINTS_PER_PICKUP
    remaining_pellets = max(0, TOTAL_PELLETS - pellets_cleared)
    strict_clear = (
        rounds_won == ROUNDS
        and cumulative_score == TARGET_SCORE
        and remaining_pellets == 0
        and cumulative_enemy_score <= MAX_ENEMY_SCORE_FOR_CLEAR
        and total_ticks <= MAX_TOTAL_TICKS
        and outcome != "lose"
    )
    if rounds_won == ROUNDS and outcome != "lose":
        outcome = "win" if strict_clear else "partial_margin_fail"

    return {
        "base_seed": base_seed,
        "mode": mode,
        "outcome": outcome,
        "solved": strict_clear,
        "rounds_attempted": len(rounds_meta),
        "rounds_won": rounds_won,
        "rounds_target": ROUNDS,
        "cumulative_score": cumulative_score,
        "cumulative_enemy_score": cumulative_enemy_score,
        "target_score": TARGET_SCORE,
        "pellets_cleared": pellets_cleared,
        "remaining_pellets": remaining_pellets,
        "total_pellets": TOTAL_PELLETS,
        "total_ticks": total_ticks,
        "max_total_ticks": MAX_TOTAL_TICKS,
        "death_tick": death_tick,
        "death_round": death_round,
        "total_food_spawns": total_food_spawns,
        "rounds": rounds_meta,
        "round_action_tapes": round_action_tapes,
        "actions": flat_actions,
    }


def canonical_hash(result: dict) -> str:
    payload = {
        "base_seed": result["base_seed"],
        "outcome": result["outcome"],
        "solved": result["solved"],
        "rounds_attempted": result["rounds_attempted"],
        "rounds_won": result["rounds_won"],
        "cumulative_score": result["cumulative_score"],
        "cumulative_enemy_score": result["cumulative_enemy_score"],
        "remaining_pellets": result["remaining_pellets"],
        "total_ticks": result["total_ticks"],
        "death_tick": result["death_tick"],
        "death_round": result["death_round"],
        "rounds": result["rounds"],
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def verify_agent(mode: str, agent_id: str, out_filename: str, notes: str) -> tuple[dict, dict]:
    r1 = run_gauntlet(mode, 42)
    r2 = run_gauntlet(mode, 42)
    h1 = canonical_hash(r1)
    h2 = canonical_hash(r2)
    double_run_match = (h1 == h2)

    rt = run_gauntlet("replay", 42, replay_rounds=r1["round_action_tapes"])
    ht = canonical_hash(rt)
    tape_replay_match = (h1 == ht)

    r99 = run_gauntlet(mode, 99)
    h99 = canonical_hash(r99)
    seed99_distinct = (h99 != h1)

    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    replay_doc = {
        "schema_version": "1.0",
        "game_id": ADAPTER_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "rng_seed": 42,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": r1["actions"],
        "final_score": r1["cumulative_score"],
        "frames_or_moves": r1["total_ticks"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": f"sha256:{h1}",
        "agent_id": agent_id,
        "verified_at": now,
        "verified_double_run": double_run_match and tape_replay_match,
        "notes": notes,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "license": LICENSE,
            "binary_reused_readonly": "harness/adapters/ext_c_pacman/bin/pacman_headless",
            "clear_rule": (
                f"rounds_won == {ROUNDS} AND cumulative_score == {TARGET_SCORE} "
                f"AND remaining_pellets == 0 AND cumulative_enemy_score <= {MAX_ENEMY_SCORE_FOR_CLEAR} "
                f"AND total_ticks <= {MAX_TOTAL_TICKS}"
            ),
            "outcome": r1["outcome"],
            "solved": r1["solved"],
            "rounds_attempted": r1["rounds_attempted"],
            "rounds_won": r1["rounds_won"],
            "rounds_target": ROUNDS,
            "cumulative_score": r1["cumulative_score"],
            "cumulative_enemy_score": r1["cumulative_enemy_score"],
            "pellets_cleared": r1["pellets_cleared"],
            "remaining_pellets": r1["remaining_pellets"],
            "total_pellets": TOTAL_PELLETS,
            "death_tick": r1["death_tick"],
            "death_round": r1["death_round"],
            "total_food_spawns": r1["total_food_spawns"],
            "rounds": r1["rounds"],
            "double_run_match": double_run_match,
            "tape_replay_match": tape_replay_match,
            "seed99_sha256": f"sha256:{h99}",
            "seed99_outcome": r99["outcome"],
            "seed99_solved": r99["solved"],
            "seed99_score": r99["cumulative_score"],
            "seed99_enemy_score": r99["cumulative_enemy_score"],
            "seed99_remaining_pellets": r99["remaining_pellets"],
            "seed99_rounds_won": r99["rounds_won"],
            "seed99_ticks": r99["total_ticks"],
            "seed99_death_tick": r99["death_tick"],
            "seed99_death_round": r99["death_round"],
            "seed99_distinct": seed99_distinct,
        },
    }

    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = RUNS_DIR / out_filename
    out_path.write_text(json.dumps(replay_doc, indent=2) + "\n", encoding="utf-8")

    summary_entry = {
        "mode": mode,
        "agent_id": agent_id,
        "seed": 42,
        "sha256": f"sha256:{h1}",
        "double_run_match": double_run_match,
        "tape_replay_match": tape_replay_match,
        "seed99_sha256": f"sha256:{h99}",
        "seed99_distinct": seed99_distinct,
        "seed99_outcome": r99["outcome"],
        "seed99_solved": r99["solved"],
        "seed99_score": r99["cumulative_score"],
        "seed99_enemy_score": r99["cumulative_enemy_score"],
        "seed99_remaining_pellets": r99["remaining_pellets"],
        "seed99_rounds_won": r99["rounds_won"],
        "seed99_ticks": r99["total_ticks"],
        "seed99_death_tick": r99["death_tick"],
        "solved": r1["solved"],
        "outcome": r1["outcome"],
        "rounds_attempted": r1["rounds_attempted"],
        "rounds_won": r1["rounds_won"],
        "cumulative_score": r1["cumulative_score"],
        "cumulative_enemy_score": r1["cumulative_enemy_score"],
        "pellets_cleared": r1["pellets_cleared"],
        "remaining_pellets": r1["remaining_pellets"],
        "total_ticks": r1["total_ticks"],
        "death_tick": r1["death_tick"],
        "death_round": r1["death_round"],
        "replay_file": f"submissions/runs/{out_filename}",
        "rounds": r1["rounds"],
    }
    return replay_doc, summary_entry


def main() -> int:
    if not BIN.exists():
        raise SystemExit(f"Read-only binary not found: {BIN}")

    base_doc, base_sum = verify_agent(
        mode="baseline",
        agent_id="baseline_noop",
        out_filename="ext_c_pacman_hard_baseline_noop_seed42.json",
        notes=(
            "No-op baseline on 10-round sudden-death endurance gauntlet reusing unmodified "
            "marianodato/Pacman (153x38 arena, target 1000 pts / 100 pickups)."
        ),
    )
    scr_doc, scr_sum = verify_agent(
        mode="scripted",
        agent_id="scripted_food_racer",
        out_filename="ext_c_pacman_hard_scripted_food_racer_seed42.json",
        notes=(
            "Greedy hitbox-interior food racer on 10-round sudden-death endurance gauntlet "
            "reusing unmodified marianodato/Pacman. Honest non-clear if beaten or over budget."
        ),
    )

    all_passed = all([
        base_sum["double_run_match"],
        base_sum["tape_replay_match"],
        base_sum["seed99_distinct"],
        scr_sum["double_run_match"],
        scr_sum["tape_replay_match"],
        scr_sum["seed99_distinct"],
    ])
    beats_baseline = (
        scr_doc["final_score"] > base_doc["final_score"]
        or (scr_doc["extra"]["solved"] and not base_doc["extra"]["solved"])
    )

    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    summary = {
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "license": LICENSE,
        "commit_sha": COMMIT_SHA,
        "binary_reused_readonly": "harness/adapters/ext_c_pacman/bin/pacman_headless",
        "verified_at": now,
        "all_deterministic": all_passed,
        "beats_baseline": beats_baseline,
        "cleared_count": int(base_sum["solved"]) + int(scr_sum["solved"]),
        "replay_count": 2,
        "gauntlet_spec": {
            "rounds": ROUNDS,
            "target_score": TARGET_SCORE,
            "total_pellets": TOTAL_PELLETS,
            "max_total_ticks": MAX_TOTAL_TICKS,
            "max_enemy_score_for_clear": MAX_ENEMY_SCORE_FOR_CLEAR,
            "sudden_death_on_loss": True,
            "round_seed_formula": "base_seed * 1000 + round_idx",
        },
        "replays": [
            "submissions/runs/ext_c_pacman_hard_baseline_noop_seed42.json",
            "submissions/runs/ext_c_pacman_hard_scripted_food_racer_seed42.json",
        ],
        "baseline": base_sum,
        "scripted": scr_sum,
    }
    (ADAPTER_DIR / "summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(summary, indent=2))
    return 0 if all_passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
