#!/usr/bin/env python3
"""Strict survival/score-milestone verifier and replay emitter for ext_crisp_c_hard.

Reuses compiled native binaries from ext_crisp_c/bin/ and ext_crisp_c_b2/bin/ read-only.
Only writes inside harness/adapters/ext_crisp_c_hard/ and submissions/runs/ext_crisp_c_hard_*.json.
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import subprocess
import tempfile

ADAPTER_DIR = pathlib.Path(__file__).resolve().parent
REPO_ROOT = ADAPTER_DIR.parent.parent.parent
BIN_C = REPO_ROOT / "harness" / "adapters" / "ext_crisp_c" / "bin"
BIN_C_B2 = REPO_ROOT / "harness" / "adapters" / "ext_crisp_c_b2" / "bin"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = ADAPTER_DIR / "summary.json"

COMMIT_SHA = "7c318dc87f1f6fb8cc03449613d8fdba73b380e9"
MAX_FRAMES = 3600
TICK_RATE_HZ = 60

GAMES = [
    {
        "id": "pinclimb",
        "binary": BIN_C / "pinclimb",
        "binary_rel": "harness/adapters/ext_crisp_c/bin/pinclimb",
        "source": "src/games/gamePinClimb.c",
        "scripted_agent": "pulse_a_p30_w15",
        "scripted_fn": lambda n: [1 if (i % 30) < 15 else 0 for i in range(n)],
        "target_score": 1000.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 1000 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
    {
        "id": "thunder",
        "binary": BIN_C / "thunder",
        "binary_rel": "harness/adapters/ext_crisp_c/bin/thunder",
        "source": "src/games/gameThunder.c",
        "scripted_agent": "pulse_a_p150_w1",
        "scripted_fn": lambda n: [1 if ((i + 20) % 150) == 0 else 0 for i in range(n)],
        "target_score": 1000.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 1000 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
    {
        "id": "survivor",
        "binary": BIN_C / "survivor",
        "binary_rel": "harness/adapters/ext_crisp_c/bin/survivor",
        "source": "src/games/gameSurvivor.c",
        "scripted_agent": "pulse_a_p45_w4",
        "scripted_fn": lambda n: [1 if (i % 45) < 4 else 0 for i in range(n)],
        "target_score": 100.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 100 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
    {
        "id": "colorroll",
        "binary": BIN_C_B2 / "colorroll",
        "binary_rel": "harness/adapters/ext_crisp_c_b2/bin/colorroll",
        "source": "src/games/gameColorRoll.c",
        "scripted_agent": "pulse_a_p30_w3",
        "scripted_fn": lambda n: [1 if (i % 30) < 3 else 0 for i in range(n)],
        "target_score": 2500.0,
        "target_survive_frames": None,
        "allow_survive_clear": False,
        "clear_rule": "score >= 2500 (score-only; passive survival is trivial)",
    },
    {
        "id": "hexmin",
        "binary": BIN_C_B2 / "hexmin",
        "binary_rel": "harness/adapters/ext_crisp_c_b2/bin/hexmin",
        "source": "src/games/gameHexmin.c",
        "scripted_agent": "pulse_a_p15_w3",
        "scripted_fn": lambda n: [1 if (i % 15) < 3 else 0 for i in range(n)],
        "target_score": 500.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 500 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
    {
        "id": "grapplingh",
        "binary": BIN_C_B2 / "grapplingh",
        "binary_rel": "harness/adapters/ext_crisp_c_b2/bin/grapplingh",
        "source": "src/games/gameGrapplingH.c",
        "scripted_agent": "pulse_a_p15_w3",
        "scripted_fn": lambda n: [1 if (i % 15) < 3 else 0 for i in range(n)],
        "target_score": 100.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 100 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
]


def is_cleared(res: dict, game_cfg: dict) -> bool:
    score_ok = float(res["final_score"]) >= float(game_cfg["target_score"])
    if game_cfg["allow_survive_clear"] and game_cfg["target_survive_frames"] is not None:
        survive_ok = (not bool(res["game_over"])) and (int(res["frames"]) >= int(game_cfg["target_survive_frames"]))
        return score_ok or survive_ok
    return score_ok


def run_binary(binary: pathlib.Path, seed: int, max_frames: int, tape: list[int]) -> dict:
    if not binary.exists():
        raise FileNotFoundError(f"Missing binary {binary}")
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile("w", delete=False, suffix=".tape") as tf:
            tf.write("\n".join(str(v) for v in tape) + "\n")
            tmp_path = pathlib.Path(tf.name)
        cmd = [str(binary), "--seed", str(seed), "--max-frames", str(max_frames), "--tape", str(tmp_path)]
        out = subprocess.check_output(cmd, text=True).strip()
        return json.loads(out)
    finally:
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink()


def compress_actions(tape: list[int], frames_used: int) -> list[list[int]]:
    """Run-length encode [start_frame, duration, button_mask] for nonzero spans."""
    trimmed = tape[:frames_used]
    spans: list[list[int]] = []
    i = 0
    while i < len(trimmed):
        val = trimmed[i]
        if val == 0:
            i += 1
            continue
        j = i + 1
        while j < len(trimmed) and trimmed[j] == val:
            j += 1
        spans.append([i, j - i, val])
        i = j
    return spans


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    summary_games = []
    all_det_ok = True
    cleared_count = 0

    for g in GAMES:
        gid = g["id"]
        bp = g["binary"]
        noop_tape = [0] * MAX_FRAMES
        script_tape = g["scripted_fn"](MAX_FRAMES)

        # baseline_noop: double-run seed 42 + seed 99 distinctness
        b1 = run_binary(bp, 42, MAX_FRAMES, noop_tape)
        b2 = run_binary(bp, 42, MAX_FRAMES, noop_tape)
        b99 = run_binary(bp, 99, MAX_FRAMES, noop_tape)
        base_det = b1["sha256"] == b2["sha256"] and b1["final_score"] == b2["final_score"] and b1["frames"] == b2["frames"]
        base_s99_diff = b1["sha256"] != b99["sha256"]
        base_cleared = is_cleared(b1, g)

        # pulse_a scripted: double-run seed 42 + seed 99 distinctness
        s1 = run_binary(bp, 42, MAX_FRAMES, script_tape)
        s2 = run_binary(bp, 42, MAX_FRAMES, script_tape)
        s99 = run_binary(bp, 99, MAX_FRAMES, script_tape)
        scr_det = s1["sha256"] == s2["sha256"] and s1["final_score"] == s2["final_score"] and s1["frames"] == s2["frames"]
        scr_s99_diff = s1["sha256"] != s99["sha256"]
        scr_cleared = is_cleared(s1, g)

        if base_cleared:
            cleared_count += 1
        if scr_cleared:
            cleared_count += 1
        if not (base_det and base_s99_diff and scr_det and scr_s99_diff):
            all_det_ok = False

        base_file = RUNS_DIR / f"ext_crisp_c_hard_{gid}_baseline_noop_seed42.json"
        scr_file = RUNS_DIR / f"ext_crisp_c_hard_{gid}_{g['scripted_agent']}_seed42.json"

        for fp, agent_id, res, tape, det_ok, s99_res, cleared in [
            (base_file, "baseline_noop", b1, noop_tape, base_det, b99, base_cleared),
            (scr_file, g["scripted_agent"], s1, script_tape, scr_det, s99, scr_cleared),
        ]:
            payload = {
                "schema_version": "1.0",
                "game_id": f"ext_crisp_c_hard_{gid}",
                "commit_sha": COMMIT_SHA,
                "level_id": "hard_60s",
                "rng_seed": 42,
                "tick_rate_hz": TICK_RATE_HZ,
                "actions": compress_actions(tape, res["frames"]),
                "final_score": res["final_score"],
                "frames_or_moves": res["frames"],
                "metric_label": "score",
                "higher_is_better": True,
                "determinism_hash": f"sha256:{res['sha256']}",
                "agent_id": agent_id,
                "verified_at": now_iso,
                "verified_double_run": det_ok,
                "notes": (
                    f"ext_crisp_c_hard strict benchmark ({g['source']}, binary={g['binary_rel']}); "
                    f"clear_rule: {g['clear_rule']}; cleared={cleared}. "
                    "Actions are RLE [start_frame, duration, mask] (a=0x01)."
                ),
                "extra": {
                    "cleared": cleared,
                    "clear_rule": g["clear_rule"],
                    "target_score": g["target_score"],
                    "target_survive_frames": g["target_survive_frames"],
                    "allow_survive_clear": g["allow_survive_clear"],
                    "game_over": res["game_over"],
                    "view": res["view"],
                    "draw_calls": res["draw_calls"],
                    "seed99_hash": f"sha256:{s99_res['sha256']}",
                    "seed99_distinct": res["sha256"] != s99_res["sha256"],
                    "max_frames": MAX_FRAMES,
                    "binary_reused_readonly": g["binary_rel"],
                },
            }
            fp.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

        entry = {
            "game_id": gid,
            "source": g["source"],
            "binary_reused_readonly": g["binary_rel"],
            "clear_rule": g["clear_rule"],
            "target_score": g["target_score"],
            "target_survive_frames": g["target_survive_frames"],
            "allow_survive_clear": g["allow_survive_clear"],
            "baseline": {
                "agent_id": "baseline_noop",
                "score": b1["final_score"],
                "frames": b1["frames"],
                "game_over": b1["game_over"],
                "cleared": base_cleared,
                "draw_calls": b1["draw_calls"],
                "sha256": f"sha256:{b1['sha256']}",
                "double_run_match": base_det,
                "seed99_distinct": base_s99_diff,
                "seed99_sha256": f"sha256:{b99['sha256']}",
                "replay_file": str(base_file.relative_to(REPO_ROOT)),
            },
            "scripted": {
                "agent_id": g["scripted_agent"],
                "score": s1["final_score"],
                "frames": s1["frames"],
                "game_over": s1["game_over"],
                "cleared": scr_cleared,
                "draw_calls": s1["draw_calls"],
                "sha256": f"sha256:{s1['sha256']}",
                "double_run_match": scr_det,
                "seed99_distinct": scr_s99_diff,
                "seed99_sha256": f"sha256:{s99['sha256']}",
                "replay_file": str(scr_file.relative_to(REPO_ROOT)),
            },
        }
        summary_games.append(entry)
        print(
            f"[{gid:10s}] base={b1['final_score']:6.1f} ({b1['frames']:4d}f, go={str(b1['game_over']):5s}, cleared={base_cleared}) | "
            f"{g['scripted_agent']:15s}={s1['final_score']:6.1f} ({s1['frames']:4d}f, go={str(s1['game_over']):5s}, cleared={scr_cleared}) | "
            f"det={base_det and scr_det} s99_diff={base_s99_diff and scr_s99_diff}"
        )

    summary = {
        "adapter_id": "ext_crisp_c_hard",
        "upstream_repo": "https://github.com/abagames/crisp-game-lib-portable",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "max_frames": MAX_FRAMES,
        "tick_rate_hz": TICK_RATE_HZ,
        "binaries_reused_readonly": [
            "harness/adapters/ext_crisp_c/bin/",
            "harness/adapters/ext_crisp_c_b2/bin/",
        ],
        "verified_at": now_iso,
        "all_deterministic": all_det_ok,
        "game_count": len(summary_games),
        "replay_count": len(summary_games) * 2,
        "cleared_count": cleared_count,
        "games": summary_games,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"Wrote {SUMMARY_PATH.relative_to(REPO_ROOT)} "
        f"(all_deterministic={all_det_ok}, cleared={cleared_count}/{len(summary_games) * 2})"
    )
    return 0 if all_det_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
