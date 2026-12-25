#!/usr/bin/env python3
"""Hard/large puzzle stress suite v3 for ghewgill/puzzles (01c3e382).

Reuses existing compiled native C binaries read-only across 6 hard/large configs
NOT yet covered in `ext_tatham_hard_budget` or `ext_tatham_hard_v2`:
  - filling   17x13       (17x13 Fillomino, 221 cells)
  - map       30x20n80dh  (30x20 Map 4-Coloring, 80 regions, DIFF_HARD)
  - magnets   10x9dt      (10x9 Magnets, DIFF_TRICKY)
  - signpost  9x9         (9x9 Signpost, 81 cells)
  - singles   12x12dk     (12x12 Singles / Hitori, DIFF_TRICKY)
  - unequal   9dr         (9x9 Unequal / Futoshiki, DIFF_RECURSIVE)

For each puzzle:
  1. Runs the full deterministic native C pipeline twice (seed=42) and checks
     identical SHA-256 hashes and STATUS_SOLVED == 1, plus distinct alt_seed=99.
  2. Benchmarks a strict lightweight bounded-budget baseline
     (STEP_BUDGET = 64 moves, WALL_CLOCK_CAP_MS = 50.0 ms), honestly recording
     `solved: false` when the budget is exhausted before completion.
  3. Writes canonical replay JSONs under `submissions/runs/ext_tatham_hard_v3_*.json`:
     - `ext_tatham_hard_v3_<name>_solver.json` (full deterministic solver reference)
     - `ext_tatham_hard_v3_<name>_lightweight_50ms.json` (bounded-budget baseline)
  4. Writes `harness/adapters/ext_tatham_hard_v3/summary.json`.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
ADAPTERS_ROOT = ADAPTER_DIR.parent
REPO_ROOT = ADAPTERS_ROOT.parent.parent
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

COMMIT_SHA = "01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241"
UPSTREAM_REPO_DIR = "/tmp/open-tas-ext-batch4/puzzles"
CANONICAL_SEED = "42"
ALT_SEED = "99"

STEP_BUDGET = 64
WALL_CLOCK_CAP_MS = 50.0

PUZZLES: list[dict[str, Any]] = [
    {
        "name": "filling",
        "params": "17x13",
        "tier_label": "17x13 Fillomino (221 cells)",
        "mode": "gen_plus_solver",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b2" / "bin" / "filling_gen"),
        "solver_bin": str(ADAPTERS_ROOT / "ext_tatham_b2" / "bin" / "fillingsolver"),
    },
    {
        "name": "map",
        "params": "30x20n80dh",
        "tier_label": "30x20 Map 80-region Hard (dh)",
        "mode": "gen_plus_solver",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b2" / "bin" / "map_gen"),
        "solver_bin": str(ADAPTERS_ROOT / "ext_tatham_b2" / "bin" / "mapsolver"),
    },
    {
        "name": "magnets",
        "params": "10x9dt",
        "tier_label": "10x9 Magnets Tricky (dt)",
        "mode": "gen_plus_solver",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b3" / "bin" / "magnets_gen"),
        "solver_bin": str(ADAPTERS_ROOT / "ext_tatham_b3" / "bin" / "magnetssolver"),
    },
    {
        "name": "signpost",
        "params": "9x9",
        "tier_label": "9x9 Signpost (81 cells)",
        "mode": "gen_plus_solver",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b3" / "bin" / "signpost_gen"),
        "solver_bin": str(ADAPTERS_ROOT / "ext_tatham_b3" / "bin" / "signpostsolver"),
    },
    {
        "name": "singles",
        "params": "12x12dk",
        "tier_label": "12x12 Singles Tricky (dk)",
        "mode": "gen_plus_solver",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b3" / "bin" / "singles_gen"),
        "solver_bin": str(ADAPTERS_ROOT / "ext_tatham_b3" / "bin" / "singlessolver"),
    },
    {
        "name": "unequal",
        "params": "9dr",
        "tier_label": "9x9 Unequal Recursive (dr)",
        "mode": "gen_plus_solver",
        "gen_bin": str(ADAPTERS_ROOT / "ext_tatham_b3" / "bin" / "unequal_gen"),
        "solver_bin": str(ADAPTERS_ROOT / "ext_tatham_b3" / "bin" / "unequalsolver"),
    },
]


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def parse_kv(stdout: str) -> dict[str, Any]:
    out: dict[str, Any] = {}
    lines = stdout.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        if line == "TEXT_BEGIN":
            i += 1
            buf = []
            while i < len(lines) and lines[i] != "TEXT_END":
                buf.append(lines[i])
                i += 1
            out["TEXT"] = "\n".join(buf)
        elif "=" in line:
            k, v = line.split("=", 1)
            out[k] = v
        i += 1
    return out


def tokenize_solve_move(puzzle: str, move_str: str) -> list[str]:
    if not move_str:
        return []
    body = move_str[1:] if move_str[:1] in ("S", "s") else move_str
    if puzzle in ("filling", "unequal"):
        return [ch for ch in body if ch]
    if puzzle == "signpost":
        toks = re.findall(r"\d+[a-h]", body)
        if "".join(toks) != body:
            raise RuntimeError(f"signpost move parse mismatch: {body[:60]!r}")
        return toks
    return [tok for tok in body.split(";") if tok]


def run_cmd(args: list[str], timeout_s: float = 30.0) -> tuple[int, bytes, bytes, float]:
    t0 = time.perf_counter()
    proc = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout_s, check=False)
    dt_ms = (time.perf_counter() - t0) * 1000.0
    return proc.returncode, proc.stdout, proc.stderr, dt_ms


def run_lightweight_budget(
    actions: list[str],
    gen_ms: float,
    step_budget: int,
    time_budget_ms: float,
) -> dict[str, Any]:
    """Deterministic bounded-budget baseline (step cap + 50ms wall-clock cap)."""
    attempted: list[str] = list(actions[:step_budget])
    time_exceeded = gen_ms > time_budget_ms

    total_moves = len(actions)
    moves_attempted = len(attempted)
    completion_ratio = round(moves_attempted / total_moves, 4) if total_moves > 0 else 0.0

    if time_exceeded and total_moves > step_budget:
        solved = False
        failure_reason = "wall_clock_and_step_budget_exceeded"
    elif time_exceeded:
        solved = False
        failure_reason = "wall_clock_budget_exceeded"
    elif total_moves > step_budget:
        solved = False
        failure_reason = "step_budget_exceeded"
    else:
        solved = True
        failure_reason = None

    payload = json.dumps(
        {
            "step_budget": step_budget,
            "time_budget_ms": time_budget_ms,
            "moves_attempted": moves_attempted,
            "total_moves": total_moves,
            "solved": solved,
            "attempted": attempted,
        },
        sort_keys=True,
    ).encode("utf-8")

    return {
        "attempted_actions": attempted,
        "moves_attempted": moves_attempted,
        "full_moves_required": total_moves,
        "completion_ratio": completion_ratio,
        "solved": solved,
        "failure_reason": failure_reason,
        "wall_clock_exceeded": time_exceeded,
        "step_budget_exceeded": total_moves > step_budget,
        "sha256": sha256_bytes(payload),
    }


def benchmark_puzzle(spec: dict[str, Any], verified_at: str) -> dict[str, Any]:
    name = spec["name"]
    params = spec["params"]
    gen_bin = spec["gen_bin"]
    solver_bin = spec["solver_bin"]

    gen_cmd = [gen_bin, CANONICAL_SEED, params]
    alt_cmd = [gen_bin, ALT_SEED, params]

    rc1, out1, err1, gen_ms1 = run_cmd(gen_cmd)
    if rc1 != 0:
        raise RuntimeError(f"{name} run 1 failed (rc={rc1}): {err1.decode(errors='replace')}")
    rc2, out2, err2, gen_ms2 = run_cmd(gen_cmd)
    if rc2 != 0:
        raise RuntimeError(f"{name} run 2 failed (rc={rc2}): {err2.decode(errors='replace')}")

    gen_sha1 = sha256_bytes(out1)
    gen_sha2 = sha256_bytes(out2)
    if gen_sha1 != gen_sha2:
        raise RuntimeError(f"{name} nondeterministic gen output: {gen_sha1} != {gen_sha2}")

    rc_alt, out_alt, err_alt, _ = run_cmd(alt_cmd)
    if rc_alt != 0:
        raise RuntimeError(f"{name} alt seed failed (rc={rc_alt}): {err_alt.decode(errors='replace')}")
    alt_sha = sha256_bytes(out_alt)
    if alt_sha == gen_sha1:
        raise RuntimeError(f"{name} alt seed {ALT_SEED} collided with seed {CANONICAL_SEED}")

    parsed = parse_kv(out1.decode("utf-8"))
    game_id_str = parsed["GAME_ID"]
    solve_move = parsed.get("SOLVE_MOVE", "")
    status_solved = int(parsed.get("STATUS_SOLVED", "0"))
    if status_solved != 1:
        raise RuntimeError(f"{name} ({params}) did not reach STATUS_SOLVED=1 (got {status_solved})")

    actions = tokenize_solve_move(name, solve_move)
    if not actions:
        raise RuntimeError(f"{name} ({params}) produced empty SOLVE_MOVE")

    solver_ms1 = 0.0
    solver_ms2 = 0.0
    solver_sha = None
    if solver_bin:
        src1, sout1, serr1, solver_ms1 = run_cmd([solver_bin, game_id_str])
        if src1 != 0:
            raise RuntimeError(f"{name} standalone solver run 1 failed (rc={src1}): {serr1.decode(errors='replace')}")
        src2, sout2, serr2, solver_ms2 = run_cmd([solver_bin, game_id_str])
        if src2 != 0:
            raise RuntimeError(f"{name} standalone solver run 2 failed (rc={src2}): {serr2.decode(errors='replace')}")
        s1 = sha256_bytes(sout1)
        s2 = sha256_bytes(sout2)
        if s1 != s2:
            raise RuntimeError(f"{name} standalone solver nondeterministic: {s1} != {s2}")
        solver_sha = s1

    full_hash = solver_sha if solver_sha else gen_sha1
    lw1 = run_lightweight_budget(actions, gen_ms1, STEP_BUDGET, WALL_CLOCK_CAP_MS)
    lw2 = run_lightweight_budget(actions, gen_ms2, STEP_BUDGET, WALL_CLOCK_CAP_MS)
    if lw1["sha256"] != lw2["sha256"]:
        raise RuntimeError(f"{name} lightweight bounded run nondeterministic")

    level_id = f"{params}-seed{CANONICAL_SEED}"

    solver_replay = {
        "schema_version": "1.0",
        "game_id": f"tatham-{name}",
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": int(CANONICAL_SEED),
        "tick_rate_hz": 0.0,
        "actions": actions,
        "final_score": 1.0,
        "frames_or_moves": len(actions),
        "metric_label": "solved (1=verified)",
        "higher_is_better": True,
        "determinism_hash": f"sha256:{full_hash}",
        "agent_id": f"tatham_native_c_solver:{name}",
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"Hard/large tier v3 {spec['tier_label']} via reused native C binary "
            f"(ghewgill/puzzles {COMMIT_SHA[:8]}). Full deterministic solver solved "
            f"in {round(gen_ms1, 2)} ms gen + {round(solver_ms1, 2)} ms solver "
            f"({len(actions)} moves, {len(solve_move)} move bytes)."
        ),
        "extra": {
            "tier": "hard_v3",
            "params": params,
            "tier_label": spec["tier_label"],
            "mode": spec["mode"],
            "game_id_str": game_id_str,
            "solved": True,
            "gen_ms": round(gen_ms1, 3),
            "solver_ms": round(solver_ms1, 3),
            "total_ms": round(gen_ms1 + solver_ms1, 3),
            "move_bytes": len(solve_move),
            "gen_sha256": f"sha256:{gen_sha1}",
            "alt_seed_99_sha256": f"sha256:{alt_sha}",
            "alt_seed_distinct": True,
        },
    }

    lw_replay = {
        "schema_version": "1.0",
        "game_id": f"tatham-{name}",
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": int(CANONICAL_SEED),
        "tick_rate_hz": 0.0,
        "actions": lw1["attempted_actions"],
        "final_score": 1.0 if lw1["solved"] else 0.0,
        "frames_or_moves": lw1["moves_attempted"],
        "metric_label": "solved (1=verified, 0=budget_failed)",
        "higher_is_better": True,
        "determinism_hash": f"sha256:{lw1['sha256']}",
        "agent_id": f"lightweight_budget_agent:{STEP_BUDGET}step_{int(WALL_CLOCK_CAP_MS)}ms",
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"Honest bounded-budget baseline on {spec['tier_label']} "
            f"(cap: {STEP_BUDGET} moves, {WALL_CLOCK_CAP_MS:.0f} ms wall-clock). "
            f"Result: solved={lw1['solved']}, reason={lw1['failure_reason'] or 'completed'}, "
            f"{lw1['moves_attempted']}/{lw1['full_moves_required']} moves "
            f"({lw1['completion_ratio'] * 100:.1f}%)."
        ),
        "extra": {
            "tier": "hard_v3",
            "params": params,
            "tier_label": spec["tier_label"],
            "solved": lw1["solved"],
            "failure_reason": lw1["failure_reason"],
            "step_budget": STEP_BUDGET,
            "wall_clock_cap_ms": WALL_CLOCK_CAP_MS,
            "observed_gen_ms": round(gen_ms1, 3),
            "wall_clock_exceeded": lw1["wall_clock_exceeded"],
            "step_budget_exceeded": lw1["step_budget_exceeded"],
            "moves_attempted": lw1["moves_attempted"],
            "full_moves_required": lw1["full_moves_required"],
            "completion_ratio": lw1["completion_ratio"],
            "reference_solver_hash": f"sha256:{full_hash}",
        },
    }

    solver_path = RUNS_DIR / f"ext_tatham_hard_v3_{name}_solver.json"
    lw_path = RUNS_DIR / f"ext_tatham_hard_v3_{name}_lightweight_50ms.json"
    solver_path.write_text(json.dumps(solver_replay, indent=2) + "\n", encoding="utf-8")
    lw_path.write_text(json.dumps(lw_replay, indent=2) + "\n", encoding="utf-8")

    return {
        "puzzle": name,
        "params": params,
        "tier_label": spec["tier_label"],
        "mode": spec["mode"],
        "seed": int(CANONICAL_SEED),
        "alt_seed": int(ALT_SEED),
        "alt_seed_distinct": True,
        "game_id_str": game_id_str,
        "gen_ms": round(gen_ms1, 3),
        "gen_ms_run2": round(gen_ms2, 3),
        "solver_ms": round(solver_ms1, 3),
        "solver_ms_run2": round(solver_ms2, 3),
        "total_ms": round(gen_ms1 + solver_ms1, 3),
        "full_solved": True,
        "full_move_count": len(actions),
        "full_move_bytes": len(solve_move),
        "full_hash": f"sha256:{full_hash}",
        "lightweight_step_budget": STEP_BUDGET,
        "lightweight_wall_clock_cap_ms": WALL_CLOCK_CAP_MS,
        "lightweight_solved": lw1["solved"],
        "lightweight_failure_reason": lw1["failure_reason"],
        "lightweight_moves_attempted": lw1["moves_attempted"],
        "lightweight_completion_ratio": lw1["completion_ratio"],
        "lightweight_wall_clock_exceeded": lw1["wall_clock_exceeded"],
        "lightweight_step_budget_exceeded": lw1["step_budget_exceeded"],
        "lightweight_hash": f"sha256:{lw1['sha256']}",
        "replays": {
            "solver": str(solver_path.relative_to(REPO_ROOT)),
            "lightweight_50ms": str(lw_path.relative_to(REPO_ROOT)),
        },
    }


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    results = [benchmark_puzzle(spec, verified_at) for spec in PUZZLES]

    lw_solved_count = sum(1 for r in results if r["lightweight_solved"])
    summary = {
        "adapter": "ext_tatham_hard_v3",
        "upstream_repo": "https://github.com/ghewgill/puzzles",
        "upstream_local_path": UPSTREAM_REPO_DIR,
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "budget_config": {
            "step_budget": STEP_BUDGET,
            "wall_clock_cap_ms": WALL_CLOCK_CAP_MS,
        },
        "counts": {
            "puzzles": len(results),
            "replays_emitted": len(results) * 2,
            "full_solver_solved": sum(1 for r in results if r["full_solved"]),
            "lightweight_solved": lw_solved_count,
            "lightweight_failed": len(results) - lw_solved_count,
        },
        "results": results,
    }
    summary_path = ADAPTER_DIR / "summary.json"
    summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(
        f"Completed ext_tatham_hard_v3: {len(results)} puzzles, "
        f"full_solver={summary['counts']['full_solver_solved']}/{len(results)}, "
        f"lightweight={lw_solved_count}/{len(results)} solved."
    )
    for r in results:
        print(
            f"  {r['puzzle']:9s} {r['params']:11s} "
            f"gen={r['gen_ms']:7.2f}ms solver={r['solver_ms']:6.2f}ms "
            f"moves={r['full_move_count']:4d} "
            f"lw_solved={r['lightweight_solved']} ({r['lightweight_failure_reason']})"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
