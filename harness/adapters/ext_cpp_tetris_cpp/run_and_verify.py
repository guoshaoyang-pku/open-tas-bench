#!/usr/bin/env python3
"""Build check, dual-seed baseline vs TAS-2ply-well runner, double-run & replay verifier for CrazyFox04/Tetris-cpp."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

GAME_ID = "ext_cpp_tetris_cpp"
REPO_URL = "https://github.com/CrazyFox04/Tetris-cpp"
COMMIT_SHA = "2e0417a30dad4e40b36926da127acd29f64d144d"
LEVEL_ID = "10x20-d1-l1-1000p"
MAX_PIECES = 1000
BIN = Path("/tmp/open-tas-build-tetris-cpp/bin/ext_cpp_tetris_cpp")
OUT_DIR = Path("/tmp/open-tas-build-tetris-cpp/out")
OUT_DIR.mkdir(parents=True, exist_ok=True)

TAS_FLAGS = [
    "--w-well-bonus", "6.0",
    "--w-line-1", "-6.0",
    "--w-line-2", "-10.0",
    "--w-line-3", "-4.0",
    "--w-line-4", "100.0",
    "--w-score-pts", "0.0",
    "--w-holes", "-24.0",
    "--w-agg-height", "-0.35",
    "--w-bumpiness", "-0.30",
    "--danger-height", "16",
    "--w-row-trans", "-0.20",
    "--w-col-trans", "-0.25",
    "--w-well-pen", "-0.4",
    "--w-covered", "-0.5",
    "--w-landing", "-0.02",
]

RUNS = [
    ("baseline", "baseline_greedy_1ply", [], 42),
    ("baseline", "baseline_greedy_1ply", [], 99),
    ("tas_2ply", "tas_2ply_well_v1", TAS_FLAGS, 42),
    ("tas_2ply", "tas_2ply_well_v1", TAS_FLAGS, 99),
]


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
        "max_pieces": meta["max_pieces"],
        "pieces_placed": meta["pieces_placed"],
        "final_score": meta["final_score"],
        "lines_cleared": meta["lines_cleared"],
        "level": meta["level"],
        "singles": meta["singles"],
        "doubles": meta["doubles"],
        "triples": meta["triples"],
        "tetrises": meta["tetrises"],
        "game_over": meta["game_over"],
        "board_hex": meta["board_hex"],
        "actions_sha256": actions_sha,
    }
    det_sha = sha256_bytes(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8"))
    return det_sha, actions_sha


def run_once(mode: str, extra_flags: list[str], seed: int, dump_path: Path) -> tuple[dict, list[str]]:
    cmd = [
        str(BIN), "--mode", mode, "--seed", str(seed), "--max-pieces", str(MAX_PIECES),
        "--dump-actions", str(dump_path), *extra_flags
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    meta = json.loads(out)
    actions = [line.strip() for line in dump_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return meta, actions


def main() -> None:
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    summary_rows = []

    for mode, agent_id, flags, seed in RUNS:
        tag = f"{agent_id}_seed{seed}"
        d1 = OUT_DIR / f"{tag}_r1.act"
        d2 = OUT_DIR / f"{tag}_r2.act"
        d3 = OUT_DIR / f"{tag}_replay.act"

        m1, a1 = run_once(mode, flags, seed, d1)
        m2, a2 = run_once(mode, flags, seed, d2)

        h1, ah1 = canonical_hash(m1, a1)
        h2, ah2 = canonical_hash(m2, a2)
        assert h1 == h2 and ah1 == ah2, f"Double-run mismatch for {tag}: {h1} vs {h2}"

        # Independent replay execution from recorded action list
        out_rp = subprocess.check_output(
            [str(BIN), "--replay", str(d1), "--seed", str(seed), "--max-pieces", str(MAX_PIECES), "--dump-actions", str(d3)],
            text=True,
        ).strip()
        mrp = json.loads(out_rp)
        arp = [line.strip() for line in d3.read_text(encoding="utf-8").splitlines() if line.strip()]
        hrp, ahrp = canonical_hash(mrp, arp)
        assert hrp == h1 and ahrp == ah1, f"Replay mismatch for {tag}: {hrp} vs {h1}"

        label = "baseline" if mode == "baseline" else "tas_2ply_well"
        fname = f"{GAME_ID}_1000p_{label}_seed{seed}.json"
        record = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": LEVEL_ID,
            "rng_seed": seed,
            "tick_rate_hz": 0,
            "actions": a1,
            "final_score": m1["final_score"],
            "frames_or_moves": m1["pieces_placed"],
            "metric_label": "score (upstream Game::getPoints)",
            "higher_is_better": True,
            "determinism_hash": h1,
            "agent_id": agent_id,
            "verified_at": now_iso,
            "verified_double_run": True,
            "notes": (
                f"CrazyFox04/Tetris-cpp ({COMMIT_SHA[:12]}, MIT) headless Qt-free C++20 model "
                f"(deterministic seed replacing std::random_device in Bag.cpp/Board.cpp, zero rule changes). "
                f"Double-run & independent --replay SHA-256 verified."
            ),
            "extra": {
                "repo_url": REPO_URL,
                "mode": mode,
                "horizon_pieces": MAX_PIECES,
                "pieces_placed": m1["pieces_placed"],
                "lines_cleared": m1["lines_cleared"],
                "level": m1["level"],
                "singles": m1["singles"],
                "doubles": m1["doubles"],
                "triples": m1["triples"],
                "tetrises": m1["tetrises"],
                "tetris_line_share_pct": round(100.0 * (4 * m1["tetrises"]) / max(1, m1["lines_cleared"]), 2),
                "game_over": m1["game_over"],
                "board_hex": m1["board_hex"],
                "actions_sha256": ah1,
                "run2_determinism_hash": h2,
                "replay_determinism_hash": hrp,
                "replay_verified": True,
                "action_encoding": "D<down_pre>R<rot_cw>X<signed_dx> followed by hard drop",
                "solver_flags": flags,
            },
        }
        (OUT_DIR / fname).write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
        summary_rows.append({
            "file": fname,
            "agent_id": agent_id,
            "seed": seed,
            "final_score": m1["final_score"],
            "pieces_placed": m1["pieces_placed"],
            "lines_cleared": m1["lines_cleared"],
            "level": m1["level"],
            "singles": m1["singles"],
            "doubles": m1["doubles"],
            "triples": m1["triples"],
            "tetrises": m1["tetrises"],
            "game_over": m1["game_over"],
            "determinism_hash": h1,
            "actions_sha256": ah1,
            "verified_double_run": True,
            "replay_verified": True,
        })

    # Compute deltas
    b42 = next(r for r in summary_rows if r["agent_id"] == "baseline_greedy_1ply" and r["seed"] == 42)
    b99 = next(r for r in summary_rows if r["agent_id"] == "baseline_greedy_1ply" and r["seed"] == 99)
    t42 = next(r for r in summary_rows if r["agent_id"] == "tas_2ply_well_v1" and r["seed"] == 42)
    t99 = next(r for r in summary_rows if r["agent_id"] == "tas_2ply_well_v1" and r["seed"] == 99)
    summary = {
        "game_id": GAME_ID,
        "repo_url": REPO_URL,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "verified_at": now_iso,
        "runs": summary_rows,
        "deltas_vs_baseline": {
            "seed42_score_delta": t42["final_score"] - b42["final_score"],
            "seed42_score_pct": round(100.0 * (t42["final_score"] - b42["final_score"]) / b42["final_score"], 2),
            "seed42_ratio": round(t42["final_score"] / b42["final_score"], 3),
            "seed99_score_delta": t99["final_score"] - b99["final_score"],
            "seed99_score_pct": round(100.0 * (t99["final_score"] - b99["final_score"]) / b99["final_score"], 2),
            "seed99_ratio": round(t99["final_score"] / b99["final_score"], 3),
            "mean_baseline_score": (b42["final_score"] + b99["final_score"]) / 2.0,
            "mean_tas_score": (t42["final_score"] + t99["final_score"]) / 2.0,
            "mean_score_pct": round(
                100.0 * (((t42["final_score"] + t99["final_score"]) / 2.0) - ((b42["final_score"] + b99["final_score"]) / 2.0))
                / ((b42["final_score"] + b99["final_score"]) / 2.0),
                2,
            ),
        },
    }
    (OUT_DIR / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
