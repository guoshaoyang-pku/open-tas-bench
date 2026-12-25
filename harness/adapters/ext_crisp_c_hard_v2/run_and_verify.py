#!/usr/bin/env python3
"""Strict survival/score-milestone verifier and replay emitter for ext_crisp_c_hard_v2.

Reuses compiled native binaries from ext_crisp_c/bin/, ext_crisp_c_b2/bin/, and
ext_crisp_c_b3/bin/ read-only.
Only writes inside harness/adapters/ext_crisp_c_hard_v2/ and
submissions/runs/ext_crisp_c_hard_v2_*.json.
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
BIN_C_B3 = REPO_ROOT / "harness" / "adapters" / "ext_crisp_c_b3" / "bin"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = ADAPTER_DIR / "summary.json"

COMMIT_SHA = "7c318dc87f1f6fb8cc03449613d8fdba73b380e9"
MAX_FRAMES = 3600
TICK_RATE_HZ = 60

GAMES = [
    {
        "id": "pakupaku",
        "binary": BIN_C / "pakupaku",
        "binary_rel": "harness/adapters/ext_crisp_c/bin/pakupaku",
        "source": "src/games/gamePakuPaku.c",
        "scripted_agent": "pulse_a_p15_w3",
        "scripted_fn": lambda n: [1 if (i % 15) < 3 else 0 for i in range(n)],
        "target_score": 100.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 100 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
    {
        "id": "rwheel",
        "binary": BIN_C / "rwheel",
        "binary_rel": "harness/adapters/ext_crisp_c/bin/rwheel",
        "source": "src/games/gameRWheel.c",
        "scripted_agent": "pulse_a_p15_w3",
        "scripted_fn": lambda n: [1 if (i % 15) < 3 else 0 for i in range(n)],
        "target_score": 25.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 25 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
    {
        "id": "fracave",
        "binary": BIN_C_B2 / "fracave",
        "binary_rel": "harness/adapters/ext_crisp_c_b2/bin/fracave",
        "source": "src/games/gameFracave.c",
        "scripted_agent": "pulse_a_p30_w15",
        "scripted_fn": lambda n: [1 if (i % 30) < 15 else 0 for i in range(n)],
        "target_score": 50.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 50 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
    {
        "id": "froooog",
        "binary": BIN_C_B2 / "froooog",
        "binary_rel": "harness/adapters/ext_crisp_c_b2/bin/froooog",
        "source": "src/games/gameFroooog.c",
        "scripted_agent": "pulse_a_p60_w4",
        "scripted_fn": lambda n: [1 if (i % 60) < 4 else 0 for i in range(n)],
        "target_score": 25.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 25 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
    {
        "id": "intow",
        "binary": BIN_C_B3 / "intow",
        "binary_rel": "harness/adapters/ext_crisp_c_b3/bin/intow",
        "source": "src/games/gameInTow.c",
        "scripted_agent": "pulse_a_p30_w15",
        "scripted_fn": lambda n: [1 if (i % 30) < 15 else 0 for i in range(n)],
        "target_score": 25.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 25 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
    {
        "id": "timbertest",
        "binary": BIN_C_B3 / "timbertest",
        "binary_rel": "harness/adapters/ext_crisp_c_b3/bin/timbertest",
        "source": "src/games/gameTimberTest.c",
        "scripted_agent": "pulse_a_p15_w3",
        "scripted_fn": lambda n: [1 if (i % 15) < 3 else 0 for i in range(n)],
        "target_score": 100.0,
        "target_survive_frames": MAX_FRAMES,
        "allow_survive_clear": True,
        "clear_rule": f"score >= 100 OR survive {MAX_FRAMES} frames (game_over == false)",
    },
]


def is_solved(res: dict, game_cfg: dict) -> bool:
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
    solved_count = 0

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
        base_solved = is_solved(b1, g)
        base_death_tick = int(b1["frames"]) if bool(b1["game_over"]) else None

        # pulse_a reflex: double-run seed 42 + seed 99 distinctness
        s1 = run_binary(bp, 42, MAX_FRAMES, script_tape)
        s2 = run_binary(bp, 42, MAX_FRAMES, script_tape)
        s99 = run_binary(bp, 99, MAX_FRAMES, script_tape)
        scr_det = s1["sha256"] == s2["sha256"] and s1["final_score"] == s2["final_score"] and s1["frames"] == s2["frames"]
        scr_s99_diff = s1["sha256"] != s99["sha256"]
        scr_solved = is_solved(s1, g)
        scr_death_tick = int(s1["frames"]) if bool(s1["game_over"]) else None

        if base_solved:
            solved_count += 1
        if scr_solved:
            solved_count += 1
        if not (base_det and base_s99_diff and scr_det and scr_s99_diff):
            all_det_ok = False

        base_file = RUNS_DIR / f"ext_crisp_c_hard_v2_{gid}_baseline_noop_seed42.json"
        scr_file = RUNS_DIR / f"ext_crisp_c_hard_v2_{gid}_{g['scripted_agent']}_seed42.json"

        for fp, agent_id, res, tape, det_ok, s99_res, solved, death_tick in [
            (base_file, "baseline_noop", b1, noop_tape, base_det, b99, base_solved, base_death_tick),
            (scr_file, g["scripted_agent"], s1, script_tape, scr_det, s99, scr_solved, scr_death_tick),
        ]:
            payload = {
                "schema_version": "1.0",
                "game_id": f"ext_crisp_c_hard_v2_{gid}",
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
                    f"ext_crisp_c_hard_v2 strict benchmark ({g['source']}, binary={g['binary_rel']}); "
                    f"clear_rule: {g['clear_rule']}; solved={solved}; death_tick={death_tick}. "
                    "Actions are RLE [start_frame, duration, mask] (a=0x01)."
                ),
                "extra": {
                    "solved": solved,
                    "cleared": solved,
                    "death_tick": death_tick,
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
                "death_tick": base_death_tick,
                "solved": base_solved,
                "cleared": base_solved,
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
                "death_tick": scr_death_tick,
                "solved": scr_solved,
                "cleared": scr_solved,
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
            f"[{gid:10s}] base={b1['final_score']:6.1f} ({b1['frames']:4d}f, death={base_death_tick}, solved={base_solved}) | "
            f"{g['scripted_agent']:15s}={s1['final_score']:6.1f} ({s1['frames']:4d}f, death={scr_death_tick}, solved={scr_solved}) | "
            f"det={base_det and scr_det} s99_diff={base_s99_diff and scr_s99_diff}"
        )

    summary = {
        "adapter_id": "ext_crisp_c_hard_v2",
        "upstream_repo": "https://github.com/abagames/crisp-game-lib-portable",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "max_frames": MAX_FRAMES,
        "tick_rate_hz": TICK_RATE_HZ,
        "binaries_reused_readonly": [
            "harness/adapters/ext_crisp_c/bin/",
            "harness/adapters/ext_crisp_c_b2/bin/",
            "harness/adapters/ext_crisp_c_b3/bin/",
        ],
        "verified_at": now_iso,
        "all_deterministic": all_det_ok,
        "game_count": len(summary_games),
        "replay_count": len(summary_games) * 2,
        "solved_count": solved_count,
        "cleared_count": solved_count,
        "games": summary_games,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"Wrote {SUMMARY_PATH.relative_to(REPO_ROOT)} "
        f"(all_deterministic={all_det_ok}, solved={solved_count}/{len(summary_games) * 2})"
    )
    return 0 if all_det_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
