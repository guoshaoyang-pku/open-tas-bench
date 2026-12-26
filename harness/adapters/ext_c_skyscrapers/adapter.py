#!/usr/bin/env python3
"""Adapter for cadenegr/skyscrapers (MIT, C99) -> open-tas-bench ext_c_skyscrapers."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent.parent
ADAPTER_DIR = Path(__file__).resolve().parent
RUNS_DIR = ROOT / "submissions" / "runs"

GAME_ID = "ext_c_skyscrapers"
REPO_URL = "https://github.com/cadenegr/skyscrapers"
COMMIT_SHA = "42291ee3fe6d9ac94a8f871fb110a8bd84d6a9f0"
LICENSE = "MIT"
BASELINE_BUDGET = 250000
PENALTY_BASE = 1000000
REMOTE_HOST = "pro5kvrdma2"
REMOTE_WORK = "/dev/shm/skyscrapers_work"

POLICIES = [
    ("baseline", "naive_backtrack_baseline"),
    ("tas", "mrv_csp_tas"),
]


def _vis(seq: list[int]) -> int:
    seen = 0
    tallest = 0
    for h in seq:
        if h > tallest:
            tallest = h
            seen += 1
    return seen


def _clues_from_grid(grid: list[list[int]]) -> tuple[list[int], list[int], list[int], list[int]]:
    n = len(grid)
    top = [_vis([grid[r][c] for r in range(n)]) for c in range(n)]
    bot = [_vis([grid[n - 1 - r][c] for r in range(n)]) for c in range(n)]
    left = [_vis(grid[r]) for r in range(n)]
    right = [_vis(list(reversed(grid[r]))) for r in range(n)]
    return top, bot, left, right


def _fmt_clues(top: list[int], bot: list[int], left: list[int], right: list[int]) -> str:
    vals = top + bot + left + right
    return " ".join("." if v == 0 else str(v) for v in vals)


def build_puzzles() -> list[dict]:
    # 1. Upstream README 4x4 (full clues)
    p1 = {
        "level_id": "4x4_readme_classic",
        "n": 4,
        "clues": "4 3 2 1 1 2 2 2 4 3 2 1 1 2 2 2",
        "givens": "",
        "source": "upstream engine/tests/run_tests.sh (README 4x4)",
    }

    # 2. 4x4 sparse clues (derived from valid Latin square, several blanked)
    g2 = [
        [2, 1, 4, 3],
        [3, 4, 1, 2],
        [1, 3, 2, 4],
        [4, 2, 3, 1],
    ]
    t, b, l, r = _clues_from_grid(g2)
    p2 = {
        "level_id": "4x4_sparse_clues",
        "n": 4,
        "clues": _fmt_clues(
            [t[0], 0, t[2], 0],
            [0, b[1], 0, b[3]],
            [l[0], 0, l[2], 0],
            [0, r[1], 0, r[3]],
        ),
        "givens": "",
        "source": "deterministic 4x4 sparse-clue instance",
    }

    # 3. 4x4 full clues (asymmetric Latin square)
    g3 = [
        [3, 4, 1, 2],
        [2, 1, 4, 3],
        [4, 2, 3, 1],
        [1, 3, 2, 4],
    ]
    t, b, l, r = _clues_from_grid(g3)
    p3 = {
        "level_id": "4x4_asymmetric_full",
        "n": 4,
        "clues": _fmt_clues(t, b, l, r),
        "givens": "",
        "source": "deterministic 4x4 full-clue instance",
    }

    # 4. 5x5 full clues
    g4 = [
        [2, 1, 5, 3, 4],
        [5, 3, 4, 2, 1],
        [1, 4, 2, 5, 3],
        [3, 5, 1, 4, 2],
        [4, 2, 3, 1, 5],
    ]
    t, b, l, r = _clues_from_grid(g4)
    p4 = {
        "level_id": "5x5_full_clues",
        "n": 5,
        "clues": _fmt_clues(t, b, l, r),
        "givens": "",
        "source": "deterministic 5x5 full-clue instance",
    }

    # 5. 5x5 sparse clues + 1 given
    g5 = [
        [3, 5, 1, 4, 2],
        [4, 1, 5, 2, 3],
        [5, 2, 4, 3, 1],
        [1, 3, 2, 5, 4],
        [2, 4, 3, 1, 5],
    ]
    t, b, l, r = _clues_from_grid(g5)
    p5 = {
        "level_id": "5x5_sparse_clues",
        "n": 5,
        "clues": _fmt_clues(
            [t[0], t[1], 0, t[3], 0],
            [0, b[1], b[2], 0, b[4]],
            [l[0], 0, l[2], l[3], 0],
            [0, r[1], r[2], 0, r[4]],
        ),
        "givens": "..... ..5.. ..... ..... .....",
        "source": "deterministic 5x5 sparse-clue + 1 given",
    }

    # 6. 5x5 givens-guided (more blanks + 3 givens)
    g6 = [
        [4, 2, 3, 1, 5],
        [1, 5, 4, 2, 3],
        [2, 3, 5, 4, 1],
        [5, 4, 1, 3, 2],
        [3, 1, 2, 5, 4],
    ]
    t, b, l, r = _clues_from_grid(g6)
    p6 = {
        "level_id": "5x5_givens_guided",
        "n": 5,
        "clues": _fmt_clues(
            [t[0], 0, t[2], 0, t[4]],
            [0, b[1], 0, b[3], 0],
            [l[0], l[1], 0, 0, l[4]],
            [r[0], 0, r[2], r[3], 0],
        ),
        "givens": ".2... ..... ..5.. ...3. 3....",
        "source": "deterministic 5x5 sparse-clue + 3 givens",
    }

    # 7. Upstream real 6x6 puzzle from engine/tests/run_tests.sh
    p7 = {
        "level_id": "6x6_upstream_real",
        "n": 6,
        "clues": "4 . 3 4 . . . . . . . 3 2 3 . 2 3 . . . 3 3 . 4",
        "givens": "...... ...... ...... .....4 ...... ......",
        "source": "upstream engine/tests/run_tests.sh (real 6x6)",
    }

    # 8. 6x6 full clues (harder for naive cell-by-cell backtrack)
    g8 = [
        [2, 4, 1, 6, 3, 5],
        [5, 1, 6, 3, 4, 2],
        [3, 6, 4, 2, 5, 1],
        [4, 2, 5, 1, 6, 3],
        [1, 5, 3, 4, 2, 6],
        [6, 3, 2, 5, 1, 4],
    ]
    t, b, l, r = _clues_from_grid(g8)
    p8 = {
        "level_id": "6x6_full_clues_hard",
        "n": 6,
        "clues": _fmt_clues(t, b, l, r),
        "givens": "",
        "source": "deterministic 6x6 full-clue instance",
    }

    return [p1, p2, p3, p4, p5, p6, p7, p8]


def _sha256_prefixed(payload: str) -> str:
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _grid_to_actions(grid_str: str, n: int) -> list[str]:
    actions = []
    for idx, ch in enumerate(grid_str):
        r, c = divmod(idx, n)
        actions.append(f"{r},{c}={ch}")
    return actions


def run_remote(puzzles: list[dict]) -> tuple[dict, list[dict]]:
    # Stream adapter source (excluding __pycache__ / summary.json) to pro5kvrdma2:/dev/shm/skyscrapers_work
    stream_cmd = (
        f"tar -C {ADAPTER_DIR} -cf - driver.c upstream | "
        f"ssh -o BatchMode=yes {REMOTE_HOST} "
        f"'rm -rf {REMOTE_WORK} && mkdir -p {REMOTE_WORK} && tar -C {REMOTE_WORK} -xf -'"
    )
    subprocess.run(stream_cmd, shell=True, check=True)

    # Compile with strict C99 flags using nice -n 10 (CPU only, zero GPU)
    compile_cmd = [
        "ssh", "-o", "BatchMode=yes", REMOTE_HOST,
        f"cd {REMOTE_WORK} && nice -n 10 gcc -std=c99 -O2 -Wall -Wextra -Werror "
        f"-Iupstream/core/include -Iupstream/puzzles/skyscrapers "
        f"driver.c upstream/core/src/*.c upstream/puzzles/skyscrapers/*.c "
        f"-o skyscrapers_driver && gcc --version | head -n 1",
    ]
    comp_res = subprocess.run(compile_cmd, check=True, capture_output=True, text=True)
    gcc_ver = comp_res.stdout.strip()

    # Build a single remote batch script to avoid 32 SSH round-trips
    jobs = []
    for p in puzzles:
        for policy, agent_id in POLICIES:
            jobs.append((p, policy, agent_id))

    lines = ["set -e", f"cd {REMOTE_WORK}"]
    for idx, (p, policy, _agent_id) in enumerate(jobs):
        clues_q = "'" + p["clues"] + "'"
        givens_q = "'" + p["givens"] + "'"
        args = f"{policy} {BASELINE_BUDGET} {clues_q}" + (f" {givens_q}" if p["givens"] else "")
        lines.append(f"nice -n 10 ./skyscrapers_driver {args} > run1_{idx}.json")
        lines.append(f"nice -n 10 ./skyscrapers_driver {args} > run2_{idx}.json")
        lines.append(f"cmp -s run1_{idx}.json run2_{idx}.json")
    lines.append("echo '---BATCH_RESULTS---'")
    for idx in range(len(jobs)):
        lines.append(f"cat run1_{idx}.json")
    lines.append("echo '---BATCH_RUN2---'")
    for idx in range(len(jobs)):
        lines.append(f"cat run2_{idx}.json")

    remote_script = "\n".join(lines) + "\n"
    run_res = subprocess.run(
        ["ssh", "-o", "BatchMode=yes", REMOTE_HOST, "sh -s"],
        input=remote_script,
        check=True,
        capture_output=True,
        text=True,
    )
    out = run_res.stdout
    marker1 = "---BATCH_RESULTS---\n"
    marker2 = "---BATCH_RUN2---\n"
    body1, body2 = out.split(marker1, 1)[1].split(marker2, 1)
    r1_lines = [ln for ln in body1.splitlines() if ln.strip()]
    r2_lines = [ln for ln in body2.splitlines() if ln.strip()]
    assert len(r1_lines) == len(jobs) == len(r2_lines), "Mismatched batch output count"

    results = []
    for (p, policy, agent_id), s1, s2 in zip(jobs, r1_lines, r2_lines):
        d1 = json.loads(s1)
        d2 = json.loads(s2)
        assert d1 == d2, f"Non-deterministic output on {p['level_id']} {agent_id}"
        results.append({
            "puzzle": p,
            "policy": policy,
            "agent_id": agent_id,
            "raw1": d1,
            "raw2": d2,
        })

    # Clean up remote /dev/shm/skyscrapers_work
    subprocess.run(
        ["ssh", "-o", "BatchMode=yes", REMOTE_HOST, f"rm -rf {REMOTE_WORK} && test ! -e {REMOTE_WORK}"],
        check=True,
    )
    return {"gcc_version": gcc_ver, "remote_host": REMOTE_HOST, "remote_cleaned": True}, results


def main() -> int:
    puzzles = build_puzzles()
    meta, results = run_remote(puzzles)
    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    RUNS_DIR.mkdir(parents=True, exist_ok=True)

    summary_rows = []
    for item in results:
        p = item["puzzle"]
        agent_id = item["agent_id"]
        d1 = item["raw1"]
        d2 = item["raw2"]

        actions1 = _grid_to_actions(d1["final_grid"], p["n"])
        actions2 = _grid_to_actions(d2["final_grid"], p["n"])
        actions_sha1 = _sha256_prefixed(json.dumps(actions1, separators=(",", ":")))
        actions_sha2 = _sha256_prefixed(json.dumps(actions2, separators=(",", ":")))

        state_obj1 = {
            "game_id": GAME_ID,
            "level_id": p["level_id"],
            "agent_id": agent_id,
            "solved": d1["solved"],
            "budget_exceeded": d1["budget_exceeded"],
            "nodes_expanded": d1["nodes_expanded"],
            "backtracks": d1["backtracks"],
            "guesses": d1["guesses"],
            "final_grid": d1["final_grid"],
        }
        state_obj2 = {
            "game_id": GAME_ID,
            "level_id": p["level_id"],
            "agent_id": agent_id,
            "solved": d2["solved"],
            "budget_exceeded": d2["budget_exceeded"],
            "nodes_expanded": d2["nodes_expanded"],
            "backtracks": d2["backtracks"],
            "guesses": d2["guesses"],
            "final_grid": d2["final_grid"],
        }
        state_sha1 = _sha256_prefixed(json.dumps(state_obj1, sort_keys=True, separators=(",", ":")))
        state_sha2 = _sha256_prefixed(json.dumps(state_obj2, sort_keys=True, separators=(",", ":")))
        det_hash1 = _sha256_prefixed(f"{actions_sha1}|{state_sha1}")
        det_hash2 = _sha256_prefixed(f"{actions_sha2}|{state_sha2}")

        assert actions_sha1 == actions_sha2, f"actions_sha256 mismatch on {p['level_id']} {agent_id}"
        assert state_sha1 == state_sha2, f"state_sha256 mismatch on {p['level_id']} {agent_id}"
        assert det_hash1 == det_hash2, f"determinism_hash mismatch on {p['level_id']} {agent_id}"

        solved = bool(d1["solved"])
        nodes = int(d1["nodes_expanded"])
        final_score = nodes if solved else (PENALTY_BASE + nodes)

        replay = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": p["level_id"],
            "rng_seed": 0,
            "tick_rate_hz": 0,
            "actions": actions1,
            "final_score": final_score,
            "frames_or_moves": nodes,
            "metric_label": "nodes_expanded (lower is better; unsolved penalized)",
            "higher_is_better": False,
            "solved": solved,
            "determinism_hash": det_hash1,
            "actions_sha256": actions_sha1,
            "state_sha256": state_sha1,
            "agent_id": agent_id,
            "verified_at": verified_at,
            "verified_double_run": True,
            "notes": f"cadenegr/skyscrapers ({p['source']}) verified via C99 driver over unmodified upstream engine/core + engine/puzzles/skyscrapers",
            "extra": {
                "solved": solved,
                "budget_exceeded": bool(d1["budget_exceeded"]),
                "grid_size": p["n"],
                "nodes_expanded": nodes,
                "backtracks": int(d1["backtracks"]),
                "guesses": int(d1["guesses"]),
                "solutions_found": int(d1["solutions_found"]),
                "candidates_initial": int(d1["candidates_initial"]),
                "candidates_after_prop": int(d1["candidates_after_prop"]),
                "verified_solution": bool(d1["verified"]),
                "search_budget": BASELINE_BUDGET,
                "clues": p["clues"],
                "givens": p["givens"],
                "final_grid": d1["final_grid"],
                "repo_url": REPO_URL,
                "license": LICENSE,
                "double_run_match": True,
                "actions_sha256": actions_sha1,
                "state_sha256": state_sha1,
                "remote_host": meta["remote_host"],
                "gcc_version": meta["gcc_version"],
            },
        }
        run_filename = f"{GAME_ID}_{p['level_id']}_{agent_id}.json"
        run_path = RUNS_DIR / run_filename
        run_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")

        summary_rows.append({
            "run_file": f"submissions/runs/{run_filename}",
            "level_id": p["level_id"],
            "grid_size": p["n"],
            "agent_id": agent_id,
            "solved": solved,
            "budget_exceeded": bool(d1["budget_exceeded"]),
            "solutions_found": int(d1["solutions_found"]),
            "verified_solution": bool(d1["verified"]),
            "nodes_expanded": nodes,
            "guesses": int(d1["guesses"]),
            "final_score": final_score,
            "determinism_hash": det_hash1,
            "actions_sha256": actions_sha1,
            "state_sha256": state_sha1,
        })

    summary = {
        "game_id": GAME_ID,
        "repo_url": REPO_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "verified_at": verified_at,
        "remote_host": meta["remote_host"],
        "gcc_version": meta["gcc_version"],
        "remote_cleaned": meta["remote_cleaned"],
        "total_runs": len(summary_rows),
        "solved_count": sum(1 for r in summary_rows if r["solved"]),
        "double_run_match_count": len(summary_rows),
        "runs": summary_rows,
    }
    (ADAPTER_DIR / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"OK: Generated {len(summary_rows)} verified replays ({summary['solved_count']}/{len(summary_rows)} solved), 100% double-run match on {meta['remote_host']}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
