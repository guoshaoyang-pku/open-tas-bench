#!/usr/bin/env python3
"""Run and double-verify HaccerKat/Othello-Zero (MIT, 8a22698d366e) matches.

Executes curated Othello opening/midgame/endgame positions comparing:
  - Baseline: greedy_disc (immediate disc-count maximizer)
  - TAS:      ab_d4 (upstream deterministic iterative-deepening alpha-beta, max_depth=4)
against a fixed deterministic opponent:
  - Opponent: ab_d2 (upstream deterministic iterative-deepening alpha-beta, max_depth=2)

Can run against a prebuilt binary (--bin) and output directory (--out-dir).
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import subprocess
import sys
import time
from pathlib import Path

GAME_ID = "ext_cpp_othello_zero"
UPSTREAM_REPO = "https://github.com/HaccerKat/Othello-Zero"
COMMIT_SHA = "8a22698d366e1c05f25cf0b6adf863c8b0062bd4"
LICENSE = "MIT"
OPPONENT_POLICY = "ab_d2"
RNG_SEED = 42

POSITIONS = [
    {
        "level_id": "opening_standard",
        "phase": "opening",
        "source": "standard_othello_start",
        "notes": "Standard 8x8 start (4 discs, 60 empty, Black to move).",
        "pos65": "...........................10......01...........................0",
    },
    {
        "level_id": "opening_pos21_e56",
        "phase": "opening",
        "source": "engine/tests/data/positions.txt#21",
        "notes": "Early opening (8 discs, 56 empty, Black to move, upstream d6 eval +0.035).",
        "pos65": "...........................111.....00.....000...................0",
    },
    {
        "level_id": "opening_pos37_e54",
        "phase": "opening",
        "source": "engine/tests/data/positions.txt#37",
        "notes": "Early opening (10 discs, 54 empty, Black to move, upstream d6 eval -0.143).",
        "pos65": "...................0.......0000...111.......1.......1...........0",
    },
    {
        "level_id": "midgame_pos30_e40",
        "phase": "midgame",
        "source": "engine/tests/data/positions.txt#30",
        "notes": "Balanced midgame (24 discs, 40 empty, Black to move, upstream d6 eval -0.138).",
        "pos65": "..........10.......1..0.0000100....110....1011...10.1......110..0",
    },
    {
        "level_id": "midgame_pos03_e26",
        "phase": "midgame",
        "source": "engine/tests/data/positions.txt#3",
        "notes": "Equal-disc midgame (38 discs, 26 empty, B=19/W=19, Black to move, upstream d6 eval -0.483).",
        "pos65": ".1....0..10...00.100110....00111..011111.0110000...11000...10.1.0",
    },
    {
        "level_id": "midgame_pos00_e26",
        "phase": "midgame",
        "source": "engine/tests/data/positions.txt#0",
        "notes": "Mobility-trap midgame (38 discs, 26 empty, B=25/W=13 lead yet upstream d6 eval -0.083).",
        "pos65": ".....1.10...111..011.10...10000...1000..0.10000.0110000.0..0000.0",
    },
    {
        "level_id": "latemid_pos07_e13",
        "phase": "late_midgame",
        "source": "engine/tests/data/positions.txt#7",
        "notes": "Late midgame (51 discs, 13 empty, B=21/W=30, White to move, upstream d6 eval +0.148).",
        "pos65": ".0000...101.1.1..0010000100011.0.10111000111111001111111.11111..1",
    },
    {
        "level_id": "endgame_pos44_e08",
        "phase": "endgame",
        "source": "engine/tests/data/positions.txt#44",
        "notes": "Tactical endgame (56 discs, 8 empty, B=24/W=32, Black to move, upstream d6 eval +0.989).",
        "pos65": "00000000001000000001111100100111011110111.111111..1111.1..11.1.10",
    },
]

AGENTS = [
    {
        "agent_id": "greedy_disc",
        "policy": "greedy_disc",
        "label": "greedy_disc (baseline)",
    },
    {
        "agent_id": "tas_id_ab_d4",
        "policy": "ab_d4",
        "label": "ab_d4 (upstream ID alpha-beta d4)",
    },
]


def sha256_canonical(obj: object) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_once(binary: Path, pos65: str, agent_policy: str, opponent_policy: str) -> dict:
    proc = subprocess.run(
        [str(binary), pos65, agent_policy, opponent_policy],
        check=True,
        capture_output=True,
        text=True,
    )
    return json.loads(proc.stdout)


def compute_hashes(raw: dict) -> tuple[str, str, str]:
    actions_h = sha256_canonical(raw["actions"])
    state_obj = {
        "initial_board": raw["initial_board"],
        "final_board": raw["final_board"],
        "final_black": raw["final_black"],
        "final_white": raw["final_white"],
        "agent_discs": raw["agent_discs"],
        "opponent_discs": raw["opponent_discs"],
        "disc_diff": raw["disc_diff"],
        "outcome": raw["outcome"],
        "passes": raw["passes"],
        "total_plies": raw["total_plies"],
    }
    state_h = sha256_canonical(state_obj)
    det_h = sha256_canonical({"actions_sha256": actions_h, "state_sha256": state_h})
    return det_h, actions_h, state_h


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--bin", type=Path, required=True, help="Path to compiled othello_zero_harness")
    parser.add_argument("--out-dir", type=Path, required=True, help="Output directory for replay JSONs")
    parser.add_argument("--summary-out", type=Path, required=True, help="Output path for summary.json")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.summary_out.parent.mkdir(parents=True, exist_ok=True)

    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = []
    all_det_ok = True

    for pos in POSITIONS:
        for ag in AGENTS:
            t0 = time.monotonic()
            r1 = run_once(args.bin, pos["pos65"], ag["policy"], OPPONENT_POLICY)
            elapsed_ms = round((time.monotonic() - t0) * 1000.0, 2)
            r2 = run_once(args.bin, pos["pos65"], ag["policy"], OPPONENT_POLICY)

            det1, act1, st1 = compute_hashes(r1)
            det2, act2, st2 = compute_hashes(r2)
            det_ok = (det1 == det2) and (act1 == act2) and (st1 == st2)
            if not det_ok:
                all_det_ok = False
                print(f"DETERMINISM FAIL: {pos['level_id']} / {ag['agent_id']}", file=sys.stderr)

            solved = bool(r1["game_ended"] and r1["disc_diff"] > 0)
            fname = f"{GAME_ID}_{pos['level_id']}_{ag['agent_id']}_vs_{OPPONENT_POLICY}_seed{RNG_SEED}.json"

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": pos["level_id"],
                "rng_seed": RNG_SEED,
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["disc_diff"],
                "frames_or_moves": r1["total_plies"],
                "metric_label": "disc_diff (agent - opponent)",
                "higher_is_better": True,
                "solved": solved,
                "determinism_hash": det1,
                "actions_sha256": act1,
                "state_sha256": st1,
                "agent_id": ag["agent_id"],
                "verified_at": verified_at,
                "verified_double_run": det_ok,
                "notes": f"{pos['notes']} Agent={ag['label']} ({r1['agent_side']}) vs {OPPONENT_POLICY} ({r1['opponent_side']}).",
                "extra": {
                    "solved": solved,
                    "phase": pos["phase"],
                    "source": pos["source"],
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_license": LICENSE,
                    "initial_board": r1["initial_board"],
                    "final_board": r1["final_board"],
                    "agent_side": r1["agent_side"],
                    "opponent_side": r1["opponent_side"],
                    "agent_policy": r1["agent_policy"],
                    "opponent_policy": r1["opponent_policy"],
                    "init_black": r1["init_black"],
                    "init_white": r1["init_white"],
                    "final_black": r1["final_black"],
                    "final_white": r1["final_white"],
                    "agent_discs": r1["agent_discs"],
                    "opponent_discs": r1["opponent_discs"],
                    "disc_diff": r1["disc_diff"],
                    "outcome": r1["outcome"],
                    "game_ended": r1["game_ended"],
                    "passes": r1["passes"],
                    "total_plies": r1["total_plies"],
                    "actions_sha256": act1,
                    "state_sha256": st1,
                    "run2_determinism_hash": det2,
                    "run2_actions_sha256": act2,
                    "run2_state_sha256": st2,
                    "run1_elapsed_ms": elapsed_ms,
                },
            }

            (args.out_dir / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

            row = {
                "file": fname,
                "level_id": pos["level_id"],
                "phase": pos["phase"],
                "agent_id": ag["agent_id"],
                "agent_side": r1["agent_side"],
                "opponent_policy": OPPONENT_POLICY,
                "agent_discs": r1["agent_discs"],
                "opponent_discs": r1["opponent_discs"],
                "disc_diff": r1["disc_diff"],
                "outcome": r1["outcome"],
                "solved": solved,
                "total_plies": r1["total_plies"],
                "passes": r1["passes"],
                "elapsed_ms": elapsed_ms,
                "verified_double_run": det_ok,
                "determinism_hash": det1,
                "actions_sha256": act1,
                "state_sha256": st1,
            }
            rows.append(row)
            print(
                f"{pos['level_id']:20s} | {ag['agent_id']:12s} | side={r1['agent_side']} "
                f"| {r1['agent_discs']:2d}-{r1['opponent_discs']:2d} (diff={r1['disc_diff']:+3d}) "
                f"| {r1['outcome']:10s} | solved={str(solved):5s} | plies={r1['total_plies']:2d} "
                f"| {elapsed_ms:7.1f}ms | det={'OK' if det_ok else 'FAIL'}"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "opponent_policy": OPPONENT_POLICY,
        "total_runs": len(rows),
        "all_verified_double_run": all_det_ok,
        "generated_at": verified_at,
        "by_agent": {},
        "runs": rows,
    }
    for ag in AGENTS:
        aid = ag["agent_id"]
        sub = [r for r in rows if r["agent_id"] == aid]
        wins = sum(1 for r in sub if r["outcome"] == "agent_win")
        draws = sum(1 for r in sub if r["outcome"] == "draw")
        losses = sum(1 for r in sub if r["outcome"] == "agent_loss")
        avg_diff = round(sum(r["disc_diff"] for r in sub) / len(sub), 2) if sub else 0.0
        summary["by_agent"][aid] = {
            "runs": len(sub),
            "wins": wins,
            "draws": draws,
            "losses": losses,
            "solved_count": wins,
            "avg_disc_diff": avg_diff,
        }

    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_det_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
