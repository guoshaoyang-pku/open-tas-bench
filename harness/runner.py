#!/usr/bin/env python3
"""Unified deterministic TAS benchmark harness & double-run verifier.

Usage:
    python3 harness/runner.py --run-all
    python3 harness/runner.py --verify-all
"""
from __future__ import annotations

import abc
import argparse
import datetime as dt
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
RUNS_DIR = ROOT / "submissions" / "runs"
DATA_DIR = ROOT / "data"
LEADERBOARD_PATH = DATA_DIR / "leaderboard.json"


class BaseEnv(abc.ABC):
    """Minimal deterministic environment contract for open-tas-bench."""

    game_id: str
    tick_rate_hz: float
    metric_label: str
    higher_is_better: bool = True

    @abc.abstractmethod
    def reset(self, seed: int = 0, level_id: str = "default") -> Any:
        """Reset environment to initial deterministic state."""

    @abc.abstractmethod
    def step(self, action: Any) -> tuple[Any, float, bool, dict[str, Any]]:
        """Advance exactly one tick/move. Returns (obs, reward, done, info)."""

    @abc.abstractmethod
    def snapshot(self) -> Any:
        """Return a deep-copyable deterministic snapshot of internal state."""

    @abc.abstractmethod
    def restore(self, snap: Any) -> None:
        """Restore internal state from a prior snapshot."""

    @abc.abstractmethod
    def score(self) -> float:
        """Return primary scalar metric (higher or lower per higher_is_better)."""

    def state_hash(self) -> str:
        """SHA-256 hash of canonical JSON snapshot."""
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()

    def render_ascii(self) -> str:
        """Optional human-readable ASCII frame."""
        return json.dumps(self.snapshot(), sort_keys=True)

    def metadata(self) -> dict[str, Any]:
        return {
            "game_id": self.game_id,
            "tick_rate_hz": self.tick_rate_hz,
            "metric_label": self.metric_label,
            "higher_is_better": self.higher_is_better,
        }


def get_commit_sha() -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "0000000000000000000000000000000000000000"


def replay_once(env_cls: type[BaseEnv], level_id: str, rng_seed: int, actions: list[Any]) -> dict[str, Any]:
    env = env_cls()
    env.reset(seed=rng_seed, level_id=level_id)
    done = False
    steps = 0
    last_info: dict[str, Any] = {}
    for act in actions:
        if done:
            break
        _, _, done, last_info = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "done": done,
        "info": last_info,
    }


def verify_replay_double_run(env_cls: type[BaseEnv], replay: dict[str, Any]) -> tuple[bool, str]:
    """Replay the action tape twice from the same seed and assert identical hash & metric."""
    level_id = replay["level_id"]
    rng_seed = int(replay["rng_seed"])
    actions = replay["actions"]

    r1 = replay_once(env_cls, level_id, rng_seed, actions)
    r2 = replay_once(env_cls, level_id, rng_seed, actions)

    if r1["determinism_hash"] != r2["determinism_hash"]:
        return False, f"non-deterministic hash: run1={r1['determinism_hash']} run2={r2['determinism_hash']}"
    if r1["final_score"] != r2["final_score"]:
        return False, f"non-deterministic score: run1={r1['final_score']} run2={r2['final_score']}"
    if r1["determinism_hash"] != replay["determinism_hash"]:
        return False, f"hash mismatch vs recorded: got={r1['determinism_hash']} recorded={replay['determinism_hash']}"
    if r1["final_score"] != replay["final_score"]:
        return False, f"score mismatch vs recorded: got={r1['final_score']} recorded={replay['final_score']}"
    return True, f"OK ({r1['final_score']} in {r1['frames_or_moves']} steps, {r1['determinism_hash'][:19]}...)"


def build_registry() -> dict[str, type[BaseEnv]]:
    # Ensure repo root is importable when invoked as script
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    from harness.envs.env_2048 import Env2048
    from harness.envs.env_sokoban import EnvSokoban
    from harness.envs.env_flappy import EnvFlappy
    from harness.envs.env_snake import EnvSnake

    return {
        Env2048.game_id: Env2048,
        EnvSokoban.game_id: EnvSokoban,
        EnvFlappy.game_id: EnvFlappy,
        EnvSnake.game_id: EnvSnake,
    }


def run_all() -> int:
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    from harness.envs.env_2048 import Env2048, run_random_baseline as g2048_rand, run_expectimax_agent as g2048_exp
    from harness.envs.env_sokoban import EnvSokoban, run_greedy_baseline as sok_rand, run_bfs_solver as sok_bfs
    from harness.envs.env_flappy import EnvFlappy, run_periodic_baseline as flp_base, run_lookahead_pilot as flp_opt
    from harness.envs.env_snake import EnvSnake, run_greedy_baseline as snk_base, run_safe_bfs_agent as snk_opt

    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        (Env2048, "standard-4x4", 42, "random_baseline", "baseline", g2048_rand, "Uniform random legal moves."),
        (Env2048, "standard-4x4", 42, "expectimax_corner_d2", "solver", g2048_exp, "Depth-2 Expectimax with corner-monotonicity + empty-cell heuristic."),
        (EnvSokoban, "microban-01", 0, "greedy_baseline", "baseline", sok_rand, "Simple random/greedy non-revisiting baseline (capped at 120 moves)."),
        (EnvSokoban, "microban-01", 0, "bfs_shortest_path", "solver", sok_bfs, "Exact BFS state-space solver guaranteeing minimum moves."),
        (EnvFlappy, "classic-60hz", 7, "periodic_flap_baseline", "baseline", flp_base, "Naive fixed-interval periodic flap policy (every 26 ticks)."),
        (EnvFlappy, "classic-60hz", 7, "lookahead_gap_pilot", "solver", flp_opt, "Physics-informed gap-targeting pilot capped at 50 pipes (3,600 ticks)."),
        (EnvSnake, "grid-8x8", 13, "greedy_apple_baseline", "baseline", snk_base, "Greedy Manhattan shortest-step policy ignoring tail reachability."),
        (EnvSnake, "grid-8x8", 13, "safe_bfs_tail", "solver", snk_opt, "BFS to apple when tail stays reachable after virtual eat, else safe tail-chase."),
    ]

    leaderboard_entries: list[dict[str, Any]] = []
    for env_cls, level_id, seed, agent_id, tier, fn, notes in suites:
        actions, extra = fn(level_id=level_id, seed=seed)
        res = replay_once(env_cls, level_id, seed, actions)
        replay = {
            "schema_version": "1.0",
            "game_id": env_cls.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": env_cls.tick_rate_hz,
            "actions": actions,
            "final_score": res["final_score"],
            "frames_or_moves": res["frames_or_moves"],
            "metric_label": env_cls.metric_label,
            "higher_is_better": env_cls.higher_is_better,
            "determinism_hash": res["determinism_hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": False,
            "notes": notes,
            "extra": {**res.get("info", {}), **(extra or {})},
        }
        ok, msg = verify_replay_double_run(env_cls, replay)
        if not ok:
            print(f"[FAIL] {env_cls.game_id} / {agent_id}: {msg}", file=sys.stderr)
            return 1
        replay["verified_double_run"] = True

        out_name = f"{env_cls.game_id}__{level_id}__{agent_id}.json"
        out_path = RUNS_DIR / out_name
        out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {out_name} -> {msg}")

        leaderboard_entries.append({
            "run_file": f"submissions/runs/{out_name}",
            "game_id": replay["game_id"],
            "level_id": replay["level_id"],
            "agent_id": replay["agent_id"],
            "agent_tier": tier,
            "rng_seed": replay["rng_seed"],
            "tick_rate_hz": replay["tick_rate_hz"],
            "final_score": replay["final_score"],
            "frames_or_moves": replay["frames_or_moves"],
            "metric_label": replay["metric_label"],
            "higher_is_better": replay["higher_is_better"],
            "determinism_hash": replay["determinism_hash"],
            "verified_double_run": True,
            "verified_at": replay["verified_at"],
            "notes": notes,
            "extra": replay["extra"],
        })

    leaderboard = {
        "schema_version": "1.0",
        "generated_at": now_iso,
        "commit_sha": commit_sha,
        "total_runs": len(leaderboard_entries),
        "total_envs": len({e["game_id"] for e in leaderboard_entries}),
        "entries": leaderboard_entries,
    }
    LEADERBOARD_PATH.write_text(json.dumps(leaderboard, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {LEADERBOARD_PATH} ({len(leaderboard_entries)} verified runs).")
    return 0


def verify_all() -> int:
    registry = build_registry()
    files = sorted(RUNS_DIR.glob("*.json"))
    if not files:
        print("No replay files found in submissions/runs/. Run with --run-all first.", file=sys.stderr)
        return 1
    failures = 0
    for fp in files:
        replay = json.loads(fp.read_text(encoding="utf-8"))
        gid = replay.get("game_id")
        if gid not in registry:
            print(f"[SKIP] {fp.name}: unknown harness env '{gid}'")
            continue
        ok, msg = verify_replay_double_run(registry[gid], replay)
        status = "PASS" if ok else "FAIL"
        print(f"[{status}] {fp.name}: {msg}")
        if not ok:
            failures += 1
    if failures:
        print(f"FAILED: {failures} replay(s) failed double-run determinism verification.", file=sys.stderr)
        return 1
    print(f"OK: All {len(files)} replay(s) passed double-run determinism verification.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="open-tas-bench deterministic harness runner.")
    parser.add_argument("--run-all", action="store_true", help="Generate baseline + solver replays and leaderboard.json.")
    parser.add_argument("--verify-all", action="store_true", help="Double-run verify every replay in submissions/runs/.")
    args = parser.parse_args()
    if args.run_all:
        rc = run_all()
        if rc != 0:
            return rc
    if args.verify_all or not args.run_all:
        return verify_all()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
