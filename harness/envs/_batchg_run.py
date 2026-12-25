#!/usr/bin/env python3
"""Runner & double-run SHA-256 verifier for Batch G environments."""
from __future__ import annotations

import datetime as dt
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.envs.bomberman_micro import (
    BombermanMicroEnv,
    random_walk_bomb_baseline,
    safe_bfs_bomber_agent,
)
from harness.envs.centipede_micro import (
    CentipedeMicroEnv,
    sweep_fire_baseline,
    target_clear_agent,
)
from harness.envs.frogger_micro import (
    FroggerMicroEnv,
    bfs_timing_solver,
    rush_up_baseline,
)
from harness.envs.galaga_micro import (
    GalagaMicroEnv,
    dodge_dive_aim_agent,
    sweep_baseline,
)

SHA_RE = re.compile(r"^sha256:[0-9a-f]{64}$")
REQUIRED_FIELDS = (
    "schema_version",
    "game_id",
    "commit_sha",
    "level_id",
    "rng_seed",
    "tick_rate_hz",
    "actions",
    "final_score",
    "frames_or_moves",
    "metric_label",
    "higher_is_better",
    "determinism_hash",
    "agent_id",
    "verified_at",
)


def _commit_sha(root: Path) -> str:
    try:
        r = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=root,
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip()
    except Exception:
        pass
    return "0" * 40


def _replay(env_cls: type[Any], level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = env_cls()
    env.reset(seed=seed, level_id=level_id)
    steps = 0
    last_info: dict[str, Any] = {}
    for a in actions:
        if env.done:
            break
        _, _, _, last_info = env.step(a)
        steps += 1
    return {
        "score": env.score(),
        "steps": steps,
        "hash": env.state_hash(),
        "info": last_info,
    }


def _verify_snapshot_restore(env_cls: type[Any], level_id: str, seed: int, actions: list[str], expected_hash: str) -> None:
    env = env_cls()
    env.reset(seed=seed, level_id=level_id)
    mid = len(actions) // 2
    for a in actions[:mid]:
        if env.done:
            break
        env.step(a)
    snap = env.snapshot()
    mid_hash = env.state_hash()
    for a in actions[mid:]:
        if env.done:
            break
        env.step(a)
    env.restore(snap)
    assert env.state_hash() == mid_hash, f"{env_cls.game_id}: restore hash mismatch"
    for a in actions[mid:]:
        if env.done:
            break
        env.step(a)
    assert env.state_hash() == expected_hash, f"{env_cls.game_id}: post-restore final hash mismatch"


def _validate_doc(doc: dict[str, Any]) -> None:
    for k in REQUIRED_FIELDS:
        assert k in doc, f"Missing required schema field: {k}"
    assert doc["schema_version"] == "1.0"
    assert isinstance(doc["game_id"], str) and len(doc["game_id"]) >= 1
    assert isinstance(doc["commit_sha"], str) and len(doc["commit_sha"]) >= 7
    assert isinstance(doc["level_id"], str) and len(doc["level_id"]) >= 1
    assert isinstance(doc["rng_seed"], (int, str))
    assert isinstance(doc["tick_rate_hz"], (int, float)) and doc["tick_rate_hz"] >= 0
    assert isinstance(doc["actions"], list)
    assert isinstance(doc["final_score"], (int, float))
    assert isinstance(doc["frames_or_moves"], int) and doc["frames_or_moves"] >= 0
    assert isinstance(doc["metric_label"], str) and len(doc["metric_label"]) >= 1
    assert isinstance(doc["higher_is_better"], bool)
    assert isinstance(doc["determinism_hash"], str) and SHA_RE.match(doc["determinism_hash"])
    assert isinstance(doc["agent_id"], str) and len(doc["agent_id"]) >= 1
    assert isinstance(doc["verified_at"], str) and len(doc["verified_at"]) >= 10


def main() -> int:
    seed = 42
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    sha = _commit_sha(ROOT)
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    specs: list[tuple[type[Any], str, list[tuple[str, str, Callable[..., tuple[list[str], dict[str, Any]]]]]]] = [
        (
            GalagaMicroEnv,
            "formation-3x6",
            [
                ("sweep_baseline", "baseline", sweep_baseline),
                ("dodge_dive_aim_agent", "solver", dodge_dive_aim_agent),
            ],
        ),
        (
            FroggerMicroEnv,
            "highway-river-13x9",
            [
                ("rush_up_baseline", "baseline", rush_up_baseline),
                ("bfs_timing_solver", "solver", bfs_timing_solver),
            ],
        ),
        (
            BombermanMicroEnv,
            "arena-11x9",
            [
                ("random_walk_bomb_baseline", "baseline", random_walk_bomb_baseline),
                ("safe_bfs_bomber_agent", "solver", safe_bfs_bomber_agent),
            ],
        ),
        (
            CentipedeMicroEnv,
            "field-15x18",
            [
                ("sweep_fire_baseline", "baseline", sweep_fire_baseline),
                ("target_clear_agent", "solver", target_clear_agent),
            ],
        ),
    ]

    results: list[dict[str, Any]] = []
    for env_cls, level_id, agents in specs:
        for agent_id, tier, fn in agents:
            actions1, extra1 = fn(level_id=level_id, seed=seed)
            actions2, _ = fn(level_id=level_id, seed=seed)
            assert actions1 == actions2, f"{env_cls.game_id}/{agent_id}: action tape not deterministic"

            r1 = _replay(env_cls, level_id, seed, actions1)
            r2 = _replay(env_cls, level_id, seed, actions2)
            assert r1["hash"] == r2["hash"], f"{env_cls.game_id}/{agent_id}: hash mismatch"
            assert r1["score"] == r2["score"], f"{env_cls.game_id}/{agent_id}: score mismatch"
            assert r1["steps"] == r2["steps"], f"{env_cls.game_id}/{agent_id}: steps mismatch"

            _verify_snapshot_restore(env_cls, level_id, seed, actions1, r1["hash"])

            doc: dict[str, Any] = {
                "schema_version": "1.0",
                "game_id": env_cls.game_id,
                "commit_sha": sha,
                "level_id": level_id,
                "rng_seed": seed,
                "tick_rate_hz": env_cls.tick_rate_hz,
                "actions": actions1,
                "final_score": r1["score"],
                "frames_or_moves": r1["steps"],
                "metric_label": env_cls.metric_label,
                "higher_is_better": env_cls.higher_is_better,
                "determinism_hash": r1["hash"],
                "agent_id": agent_id,
                "agent_tier": tier,
                "verified_at": now,
                "verified_double_run": True,
                "notes": extra1.get("policy", ""),
                "extra": {**r1["info"], **extra1, "snapshot_restore_verified": True},
            }
            _validate_doc(doc)

            out = runs_dir / f"batchg_{env_cls.game_id}_{agent_id}_seed{seed}.json"
            out.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
            rec = {
                "path": str(out.relative_to(ROOT)),
                "game_id": env_cls.game_id,
                "agent_id": agent_id,
                "tier": tier,
                "metric_label": env_cls.metric_label,
                "higher_is_better": env_cls.higher_is_better,
                "final_score": r1["score"],
                "ticks": r1["steps"],
                "hash": r1["hash"],
                "info": r1["info"],
            }
            results.append(rec)
            print(
                f"[VERIFIED] {rec['path']} | {env_cls.metric_label}={r1['score']} | "
                f"ticks={r1['steps']} | info={r1['info']} | hash={r1['hash']}"
            )

    print(f"\nALL {len(results)} BATCH G REPLAYS DOUBLE-RUN VERIFIED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
