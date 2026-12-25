#!/usr/bin/env python3
"""Deterministic runner & verifier for native C ghewgill/puzzles batch 5 API adapters.

For each of the 6 puzzles reusing harness/adapters/ext_tatham_b4_api/headless_solve.c
(fifteen, netslide, untangle, twiddle, sixteen, net):
  1. Runs `<puzzle>_solve 42` twice and verifies identical SHA-256 hashes & status_solved == 1.
  2. Runs `<puzzle>_solve 99` and verifies a distinct SHA-256 hash.
  3. Emits a canonical replay JSON under `submissions/runs/ext_tatham_b5_api_<puzzle>.json`
     matching `harness/schema/replay.schema.json`.
  4. Writes `verify_summary.json` in this adapter directory.
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
REPO_ROOT = ADAPTER_DIR.parent.parent.parent
BIN_DIR = ADAPTER_DIR / "bin"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

COMMIT_SHA = "01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241"
CANONICAL_SEED = "42"
ALT_SEED = "99"

PUZZLES = [
    {"name": "fifteen", "params": ""},
    {"name": "netslide", "params": ""},
    {"name": "untangle", "params": ""},
    {"name": "twiddle", "params": ""},
    {"name": "sixteen", "params": ""},
    {"name": "net", "params": ""},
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


def run_cmd(args: list[str]) -> tuple[int, bytes, bytes, float]:
    t0 = time.perf_counter()
    proc = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    dt_ms = (time.perf_counter() - t0) * 1000.0
    return proc.returncode, proc.stdout, proc.stderr, dt_ms


def verify_puzzle(spec: dict[str, str]) -> dict[str, Any]:
    name = spec["name"]
    params = spec["params"]
    solve_bin = BIN_DIR / f"{name}_solve"

    run_args = [str(solve_bin), CANONICAL_SEED] + ([params] if params else [])
    alt_args = [str(solve_bin), ALT_SEED] + ([params] if params else [])

    rc1, out1, err1, ms1 = run_cmd(run_args)
    if rc1 != 0:
        raise RuntimeError(f"{name}_solve run 1 failed (rc={rc1}): {err1.decode(errors='replace')}")
    rc2, out2, err2, ms2 = run_cmd(run_args)
    if rc2 != 0:
        raise RuntimeError(f"{name}_solve run 2 failed (rc={rc2}): {err2.decode(errors='replace')}")

    sha1 = sha256_bytes(out1)
    sha2 = sha256_bytes(out2)
    if sha1 != sha2:
        raise RuntimeError(f"{name}_solve nondeterministic: {sha1} != {sha2}")

    rc_alt, out_alt, err_alt, _ = run_cmd(alt_args)
    if rc_alt != 0:
        raise RuntimeError(f"{name}_solve alt seed failed (rc={rc_alt}): {err_alt.decode(errors='replace')}")
    alt_sha = sha256_bytes(out_alt)
    if alt_sha == sha1:
        raise RuntimeError(f"{name}_solve seed {ALT_SEED} collided with seed {CANONICAL_SEED}")

    parsed = parse_kv(out1.decode("utf-8"))
    game_id_str = parsed["GAME_ID"]
    solve_move = parsed["SOLVE_MOVE"]
    status_orig = int(parsed["STATUS_ORIG"])
    status_solved = int(parsed["STATUS_SOLVED"])
    if status_solved != 1:
        raise RuntimeError(f"{name}_solve status_solved={status_solved} (expected 1)")

    canonical_payload = {
        "puzzle": name,
        "commit_sha": COMMIT_SHA,
        "seed": CANONICAL_SEED,
        "game_id": game_id_str,
        "solve_move": solve_move,
        "status_solved": status_solved,
        "stdout_sha256": sha1,
    }
    det_hash = "sha256:" + sha256_bytes(
        json.dumps(canonical_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    )

    actions = [tok for tok in solve_move.split(",") if tok] or [solve_move]

    replay = {
        "schema_version": "1.0",
        "game_id": f"tatham-{name}",
        "commit_sha": COMMIT_SHA,
        "level_id": f"default-{parsed['PARAMS']}-seed{CANONICAL_SEED}",
        "rng_seed": int(CANONICAL_SEED),
        "tick_rate_hz": 0.0,
        "actions": actions,
        "final_score": float(status_solved),
        "frames_or_moves": len(actions),
        "metric_label": "solved (1=verified)",
        "higher_is_better": True,
        "determinism_hash": det_hash,
        "agent_id": f"tatham_native_c_api_solver:{name}",
        "verified_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "verified_double_run": True,
        "notes": (
            f"Native C headless API build of ghewgill/puzzles ({COMMIT_SHA[:8]}) "
            f"with clang -O2 + ext_tatham_b4_api/headless_solve.c (read-only) + nullfe.c; "
            f"seed={CANONICAL_SEED} double-run SHA-256 verified with status_solved=+1."
        ),
        "extra": {
            "upstream_repo": "https://github.com/ghewgill/puzzles",
            "upstream_license": "MIT",
            "puzzle": name,
            "driver": "ext_tatham_b4_api/headless_solve.c",
            "params": parsed["PARAMS"],
            "generated_game_id": game_id_str,
            "status_orig": status_orig,
            "status_solved": status_solved,
            "stdout_sha256": sha1,
            "alt_seed": int(ALT_SEED),
            "alt_seed_stdout_sha256": alt_sha,
            "run1_time_ms": round(ms1, 2),
            "run2_time_ms": round(ms2, 2),
            "binary_bytes": solve_bin.stat().st_size,
        },
    }

    out_path = RUNS_DIR / f"ext_tatham_b5_api_{name}.json"
    out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
    return {
        "puzzle": name,
        "path": str(out_path.relative_to(REPO_ROOT)),
        "params": parsed["PARAMS"],
        "moves": len(actions),
        "status_solved": status_solved,
        "run1_time_ms": round(ms1, 2),
        "run2_time_ms": round(ms2, 2),
        "sha256": sha1,
        "alt_seed_sha256": alt_sha,
        "determinism_hash": det_hash,
    }


def main() -> None:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    results = [verify_puzzle(spec) for spec in PUZZLES]
    summary_path = ADAPTER_DIR / "verify_summary.json"
    summary_path.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
