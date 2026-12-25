#!/usr/bin/env python3
"""Double-run SHA-256 verifier and replay emitter for ext_crisp_c_b2."""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import subprocess
import tempfile

ADAPTER_DIR = pathlib.Path(__file__).resolve().parent
REPO_ROOT = ADAPTER_DIR.parent.parent.parent
BIN_DIR = ADAPTER_DIR / "bin"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"
SUMMARY_PATH = ADAPTER_DIR / "verify_summary.json"

COMMIT_SHA = "7c318dc87f1f6fb8cc03449613d8fdba73b380e9"
MAX_FRAMES = 1800
TICK_RATE_HZ = 60

GAMES = [
    {
        "id": "castn",
        "source": "src/games/gameCastN.c",
        "register_fn": "addGameCastN",
        "description": "Timed pulse A input for Cast N",
        "scripted_agent": "pulse_a_p45_w4",
        "scripted_fn": lambda n: [1 if (i % 45) < 4 else 0 for i in range(n)],
    },
    {
        "id": "colorroll",
        "source": "src/games/gameColorRoll.c",
        "register_fn": "addGameColorRoll",
        "description": "Tap A periodically to shoot rolling color bars",
        "scripted_agent": "pulse_a_p30_w3",
        "scripted_fn": lambda n: [1 if (i % 30) < 3 else 0 for i in range(n)],
    },
    {
        "id": "fracave",
        "source": "src/games/gameFracave.c",
        "register_fn": "addGameFracave",
        "description": "Timed A taps to navigate procedural cave",
        "scripted_agent": "pulse_a_p90_w2",
        "scripted_fn": lambda n: [1 if (i % 90) < 2 else 0 for i in range(n)],
    },
    {
        "id": "froooog",
        "source": "src/games/gameFroooog.c",
        "register_fn": "addGameFroooog",
        "description": "Hold and release A to bend and jump",
        "scripted_agent": "pulse_a_p45_w4",
        "scripted_fn": lambda n: [1 if (i % 45) < 4 else 0 for i in range(n)],
    },
    {
        "id": "grapplingh",
        "source": "src/games/gameGrapplingH.c",
        "register_fn": "addGameGrapplingH",
        "description": "Pulse A to release hook and hold anchor",
        "scripted_agent": "pulse_a_p15_w3",
        "scripted_fn": lambda n: [1 if (i % 15) < 3 else 0 for i in range(n)],
    },
    {
        "id": "hexmin",
        "source": "src/games/gameHexmin.c",
        "register_fn": "addGameHexmin",
        "description": "Pulse A to roll hexagons into matching slots",
        "scripted_agent": "pulse_a_p15_w3",
        "scripted_fn": lambda n: [1 if (i % 15) < 3 else 0 for i in range(n)],
    },
]


def run_binary(game_id: str, seed: int, max_frames: int, tape: list[int] | None) -> dict:
    binary = BIN_DIR / game_id
    if not binary.exists():
        raise FileNotFoundError(f"Missing binary {binary}; run ./build.sh first")
    cmd = [str(binary), "--seed", str(seed), "--max-frames", str(max_frames)]
    tmp_path = None
    try:
        if tape is not None:
            tf = tempfile.NamedTemporaryFile("w", delete=False, suffix=".tape")
            tf.write("\n".join(str(v) for v in tape) + "\n")
            tf.close()
            tmp_path = pathlib.Path(tf.name)
            cmd.extend(["--tape", str(tmp_path)])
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
    all_ok = True

    for g in GAMES:
        gid = g["id"]
        noop_tape = [0] * MAX_FRAMES
        script_tape = g["scripted_fn"](MAX_FRAMES)

        # Baseline double-run seed 42 + distinct seed 99
        b1 = run_binary(gid, 42, MAX_FRAMES, noop_tape)
        b2 = run_binary(gid, 42, MAX_FRAMES, noop_tape)
        b99 = run_binary(gid, 99, MAX_FRAMES, noop_tape)
        base_det = b1["sha256"] == b2["sha256"] and b1["final_score"] == b2["final_score"] and b1["frames"] == b2["frames"]
        base_s99_diff = b1["sha256"] != b99["sha256"]

        # Scripted double-run seed 42 + distinct seed 99
        s1 = run_binary(gid, 42, MAX_FRAMES, script_tape)
        s2 = run_binary(gid, 42, MAX_FRAMES, script_tape)
        s99 = run_binary(gid, 99, MAX_FRAMES, script_tape)
        scr_det = s1["sha256"] == s2["sha256"] and s1["final_score"] == s2["final_score"] and s1["frames"] == s2["frames"]
        scr_s99_diff = s1["sha256"] != s99["sha256"]
        beats_baseline = (s1["final_score"] > b1["final_score"]) or (
            s1["final_score"] == b1["final_score"] and s1["frames"] > b1["frames"]
        )

        if not (base_det and base_s99_diff and scr_det and scr_s99_diff and beats_baseline):
            all_ok = False

        base_file = RUNS_DIR / f"ext_crisp_c_b2_{gid}_baseline_noop_seed42.json"
        scr_file = RUNS_DIR / f"ext_crisp_c_b2_{gid}_{g['scripted_agent']}_seed42.json"

        for fp, agent_id, res, tape, det_ok, s99_res in [
            (base_file, "baseline_noop", b1, noop_tape, base_det, b99),
            (scr_file, g["scripted_agent"], s1, script_tape, scr_det, s99),
        ]:
            payload = {
                "schema_version": "1.0",
                "game_id": f"ext_crisp_c_b2_{gid}",
                "commit_sha": COMMIT_SHA,
                "level_id": "default",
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
                "notes": f"crisp-game-lib-portable batch-2 headless native C adapter ({g['source']}, reusing ext_crisp_c/headless_driver.c read-only); actions are RLE [start_frame, duration, mask] (a=0x01,b=0x02,down=0x04,up=0x08,right=0x10,left=0x20).",
                "extra": {
                    "game_over": res["game_over"],
                    "view": res["view"],
                    "draw_calls": res["draw_calls"],
                    "seed99_hash": f"sha256:{s99_res['sha256']}",
                    "seed99_distinct": res["sha256"] != s99_res["sha256"],
                    "max_frames": MAX_FRAMES,
                },
            }
            fp.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

        entry = {
            "game_id": gid,
            "source": g["source"],
            "register_fn": g["register_fn"],
            "baseline": {
                "agent_id": "baseline_noop",
                "score": b1["final_score"],
                "frames": b1["frames"],
                "game_over": b1["game_over"],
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
                "draw_calls": s1["draw_calls"],
                "sha256": f"sha256:{s1['sha256']}",
                "double_run_match": scr_det,
                "seed99_distinct": scr_s99_diff,
                "seed99_sha256": f"sha256:{s99['sha256']}",
                "replay_file": str(scr_file.relative_to(REPO_ROOT)),
            },
            "beats_baseline": beats_baseline,
        }
        summary_games.append(entry)
        print(
            f"[{gid:10s}] base={b1['final_score']:6.1f} ({b1['frames']:4d}f) "
            f"scr={s1['final_score']:6.1f} ({s1['frames']:4d}f) "
            f"det={base_det and scr_det} s99_diff={base_s99_diff and scr_s99_diff} "
            f"beat={beats_baseline}"
        )

    summary = {
        "adapter_id": "ext_crisp_c_b2",
        "upstream_repo": "https://github.com/abagames/crisp-game-lib-portable",
        "license": "MIT",
        "commit_sha": COMMIT_SHA,
        "driver_reused_readonly": "harness/adapters/ext_crisp_c/headless_driver.c",
        "verified_at": now_iso,
        "all_passed": all_ok,
        "game_count": len(summary_games),
        "replay_count": len(summary_games) * 2,
        "games": summary_games,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {SUMMARY_PATH.relative_to(REPO_ROOT)} (all_passed={all_ok})")
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
