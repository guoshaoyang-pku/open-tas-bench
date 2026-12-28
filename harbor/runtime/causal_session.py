#!/usr/bin/env python3
"""Causal online pause-and-plan controller for TASBench strategy and real-time games.

Implements the interactive "enhanced ARC-AGI" evaluation protocol:
  1. History-only observability: agents observe ONLY states and events up to
     `current_tick` (strictly zero future waves, future spawns, or RNG state).
  2. Pause-and-plan timed execution: agents may pause, inspect history, submit a
     single action or a timestamped action macro `[{"tick": t, "action": a}]`,
     and advance causally until an explicit `pause_at_tick` (or terminal state).
  3. Locked RNG seed: `seed_modifiable=False` by default on TASBench tasks; any
     attempt to mutate the seed raises `PermissionError`.
  4. Retry & wall-clock accounting: agents may retry from t=0 under the same
     locked seed while the session strictly records `retry_count`, per-attempt
     scores, and cumulative `total_wall_time_sec`.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib
import json
import sys
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


def _json_safe(value: Any) -> Any:
    """Convert nested Python objects (e.g. tuples/sets) into detached JSON-safe values."""
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    if isinstance(value, (set, frozenset)):
        return sorted((_json_safe(v) for v in value), key=lambda x: json.dumps(x, sort_keys=True))
    return str(value)


def _ensure_repo_on_path(repo_root: Path) -> None:
    root_str = str(repo_root.resolve())
    if root_str not in sys.path:
        sys.path.insert(0, root_str)


class CausalAdapter(ABC):
    """Minimal causal environment adapter exposing strictly past/present state."""

    game_id: str
    level_id: str
    rng_seed: int
    tick_rate_hz: float
    higher_is_better: bool = True

    @abstractmethod
    def reset(self) -> dict[str, Any]:
        """Reset to t=0 under the fixed seed and return the initial causal observation."""

    @abstractmethod
    def current_tick(self) -> int:
        """Return the current simulation tick (integer)."""

    @abstractmethod
    def is_done(self) -> bool:
        """Return True if the episode has reached a terminal state."""

    @abstractmethod
    def step_to(
        self,
        timed_actions: list[dict[str, Any]],
        pause_at_tick: int,
    ) -> list[dict[str, Any]]:
        """Execute timestamped actions up to `pause_at_tick` and return newly observed snapshots."""

    @abstractmethod
    def score(self) -> float:
        """Return current scalar score."""

    @abstractmethod
    def state_hash(self) -> str:
        """Return deterministic SHA-256 digest of the current state."""

    def export_actions(self, timed_log: list[dict[str, Any]]) -> list[Any]:
        """Format recorded actions for `export_receipt()['actions']` (Harbor-compatible)."""
        return json.loads(json.dumps(timed_log))


class PvZRhythmCausalAdapter(CausalAdapter):
    """Causal history-only wrapper around `harness.envs.pvz_rhythm_micro.PvZRhythmMicroEnv`.

    Strictly masks out all future waves (`spawn_tick > self.env.tick`), future spawn
    lists, and scenario internals from every observation returned to the agent.
    """

    def __init__(self, level_id: str = "pe_p6_cycle", rng_seed: int = 42) -> None:
        from harness.envs.pvz_rhythm_micro import PvZRhythmMicroEnv

        self.game_id = "pvz_rhythm_micro"
        self.level_id = level_id
        self.rng_seed = int(rng_seed)
        self.tick_rate_hz = 100.0
        self._env = PvZRhythmMicroEnv(level_id=level_id, seed=self.rng_seed)
        self._spawned_wave_indices: set[int] = set()

    def _causal_obs(self) -> dict[str, Any]:
        env = self._env
        # Strictly past/present waves only — NEVER include waves with spawn_tick > env.tick
        observed_waves = [
            {
                "wave_index": w.wave_index,
                "spawn_tick": w.spawn_tick,
                "is_flag": w.is_flag,
                "spawned_count": len(w.spawns),
            }
            for w in env.scenario.waves
            if w.spawn_tick <= env.tick
        ]
        live_zombies = [
            {
                "wave_index": z.wave_index,
                "kind": z.kind,
                "row": z.row,
                "x": round(z.x, 4),
                "hp": round(z.hp, 2),
                "frozen": z.freeze_cs > 0,
                "slowed": z.slow_cs > 0,
            }
            for z in env.zombies
            if z.hp > 0
        ]
        pending_player_events = [
            {
                "kind": ev.kind,
                "row": ev.row,
                "col": ev.col,
                "impact_tick": ev.impact_tick,
            }
            for ev in env.pending
        ]
        return {
            "tick": int(env.tick),
            "sun": int(env.sun),
            "kills": int(env.kills),
            "total_spawned_so_far": int(env.total_spawned),
            "plants_lost": int(env.plants_lost),
            "lawnmowers_lost": int(env.lawnmowers_lost),
            "cob_ready_at": list(env.cob_ready_at),
            "instant_ready_at": dict(env.instant_ready_at),
            "observed_waves": observed_waves,
            "live_zombies": live_zombies,
            "pending_events": pending_player_events,
            "done": bool(env.done),
            "won": bool(env.won),
        }

    def reset(self) -> dict[str, Any]:
        from harness.envs.pvz_rhythm_micro import PvZRhythmMicroEnv

        self._env = PvZRhythmMicroEnv(level_id=self.level_id, seed=self.rng_seed)
        self._spawned_wave_indices = set()
        return self._causal_obs()

    def current_tick(self) -> int:
        return int(self._env.tick)

    def is_done(self) -> bool:
        return bool(self._env.done)

    def step_to(
        self,
        timed_actions: list[dict[str, Any]],
        pause_at_tick: int,
    ) -> list[dict[str, Any]]:
        by_tick: dict[int, list[dict[str, Any]]] = {}
        for item in timed_actions:
            tk = int(item["tick"])
            act = item["action"]
            by_tick.setdefault(tk, []).append(act)

        snapshots: list[dict[str, Any]] = []
        while self._env.tick < pause_at_tick and not self._env.done:
            acts = by_tick.get(self._env.tick)
            self._env.step(acts)
            if self._env.tick == pause_at_tick or self._env.done or self._env.tick % 100 == 0:
                snapshots.append(self._causal_obs())
        if not snapshots:
            snapshots.append(self._causal_obs())
        return snapshots

    def score(self) -> float:
        return float(self._env.summary()["score"])

    def state_hash(self) -> str:
        return f"sha256:{self._env.state_digest()}"


class BaseEnvCausalAdapter(CausalAdapter):
    """Causal history-only wrapper around any `harness.runner.BaseEnv` subclass.

    Enables pause-and-plan causal evaluation across all `python_base_env` Harbor v1.0
    tasks without exposing RNG internals, future state, or `submissions/runs/`.
    Supports optional `default_action` for sparse macros on real-time tick envs and
    validates every planned action batch against `action_schema` before stepping.
    """

    def __init__(
        self,
        env_module: str,
        env_class: str,
        level_id: str,
        rng_seed: int,
        *,
        action_schema: dict[str, Any] | None = None,
        default_action: Any = None,
        repo_root: Path | None = None,
    ) -> None:
        resolved_root = repo_root.resolve() if repo_root is not None else Path(__file__).resolve().parents[2]
        _ensure_repo_on_path(resolved_root)
        mod = importlib.import_module(env_module)
        env_cls = getattr(mod, env_class)

        self._env_module = env_module
        self._env_class = env_class
        self._env_cls = env_cls
        self._repo_root = resolved_root
        self.action_schema = json.loads(json.dumps(action_schema)) if action_schema is not None else None
        self.default_action = default_action

        self._env = env_cls()
        self.game_id = str(self._env.game_id)
        self.level_id = str(level_id)
        self.rng_seed = int(rng_seed)
        self.tick_rate_hz = float(self._env.tick_rate_hz)
        self.higher_is_better = bool(getattr(self._env, "higher_is_better", True))

        self._tick: int = 0
        self._done: bool = False
        self._last_obs: Any = None
        self._last_info: dict[str, Any] = {}
        self._executed_actions: list[Any] = []

    def _causal_obs(self) -> dict[str, Any]:
        return {
            "tick": int(self._tick),
            "obs": _json_safe(self._last_obs),
            "score": float(self._env.score()),
            "done": bool(self._done),
            "info": _json_safe(self._last_info),
        }

    def reset(self) -> dict[str, Any]:
        self._env = self._env_cls()
        self._last_obs = self._env.reset(seed=self.rng_seed, level_id=self.level_id)
        self._tick = 0
        self._done = False
        self._last_info = {}
        self._executed_actions = []
        return self._causal_obs()

    def current_tick(self) -> int:
        return int(self._tick)

    def is_done(self) -> bool:
        return bool(self._done)

    def step_to(
        self,
        timed_actions: list[dict[str, Any]],
        pause_at_tick: int,
    ) -> list[dict[str, Any]]:
        by_tick: dict[int, Any] = {}
        for item in timed_actions:
            tk = int(item["tick"])
            if tk in by_tick:
                raise ValueError(f"Duplicate action at tick {tk} for {self.game_id}/{self.level_id}")
            by_tick[tk] = item["action"]

        planned: list[Any] = []
        for tk in range(self._tick, pause_at_tick):
            if tk in by_tick:
                planned.append(by_tick[tk])
            elif self.default_action is not None:
                planned.append(self.default_action)
            else:
                raise ValueError(
                    f"Missing action for tick {tk} in [{self._tick}, {pause_at_tick}); "
                    "provide one action per tick or configure default_action."
                )

        if self.action_schema is not None and planned:
            from harbor.runtime.evaluator import validate_actions_schema

            schema_check = dict(self.action_schema)
            schema_check["non_empty"] = False
            validate_actions_schema(planned, schema_check)

        snapshots: list[dict[str, Any]] = []
        for act in planned:
            if self._done:
                break
            obs, _reward, done, info = self._env.step(act)
            self._tick += 1
            self._last_obs = obs
            self._done = bool(done)
            self._last_info = info if isinstance(info, dict) else {"value": info}
            self._executed_actions.append(act)
            snapshots.append(self._causal_obs())

        if not snapshots:
            snapshots.append(self._causal_obs())
        return snapshots

    def score(self) -> float:
        return float(self._env.score())

    def state_hash(self) -> str:
        return str(self._env.state_hash())

    def export_actions(self, timed_log: list[dict[str, Any]]) -> list[Any]:
        del timed_log
        return json.loads(json.dumps(self._executed_actions))


@dataclass
class AttemptSummary:
    attempt_index: int
    ticks_elapsed: int
    score: float
    wall_time_sec: float
    pause_count: int
    action_count: int
    determinism_hash: str
    done: bool


@dataclass
class CausalPausePlanSession:
    """Stateful causal session enforcing history-only access, locked seed, and retry logs."""

    adapter: CausalAdapter
    seed_modifiable: bool = False
    max_retries: int | None = None
    _history: list[dict[str, Any]] = field(default_factory=list, init=False)
    _timed_log: list[dict[str, Any]] = field(default_factory=list, init=False)
    _attempts: list[AttemptSummary] = field(default_factory=list, init=False)
    _attempt_start_wall: float = field(default_factory=time.monotonic, init=False)
    _prior_wall_time_sec: float = field(default=0.0, init=False)
    _retry_count: int = field(default=0, init=False)
    _pause_count: int = field(default=0, init=False)
    _max_observed_tick: int = field(default=0, init=False)
    _best_score: float | None = field(default=None, init=False)
    _best_actions: list[dict[str, Any]] = field(default_factory=list, init=False)
    _best_hash: str = field(default="", init=False)

    def __post_init__(self) -> None:
        obs = self.adapter.reset()
        self._history = [obs]
        self._max_observed_tick = self.adapter.current_tick()
        self._attempt_start_wall = time.monotonic()

    def set_seed(self, new_seed: int) -> None:
        if not self.seed_modifiable:
            raise PermissionError(
                f"RNG seed is locked ({self.adapter.rng_seed}) for TASBench task "
                f"{self.adapter.game_id}/{self.adapter.level_id}."
            )
        self.adapter.rng_seed = int(new_seed)
        self.retry()

    def get_history(self) -> list[dict[str, Any]]:
        """Return a deep JSON-cloned copy of strictly past/present causal observations."""
        return json.loads(json.dumps(self._history))

    def current_tick(self) -> int:
        return self.adapter.current_tick()

    def execute_timed_actions(
        self,
        timed_actions: list[dict[str, Any]],
        pause_at_tick: int,
    ) -> dict[str, Any]:
        """Execute timestamped actions within `[current_tick, pause_at_tick]` and pause."""
        now = self.adapter.current_tick()
        target = int(pause_at_tick)
        if target < now:
            raise ValueError(f"pause_at_tick ({target}) must be >= current_tick ({now})")

        validated: list[dict[str, Any]] = []
        for item in timed_actions:
            tk = int(item["tick"])
            if tk < now or tk >= target:
                raise ValueError(
                    f"Action tick {tk} outside causal execution window [{now}, {target})"
                )
            validated.append({"tick": tk, "action": item["action"]})

        validated.sort(key=lambda x: x["tick"])
        self._timed_log.extend(validated)

        snaps = self.adapter.step_to(validated, target)
        self._history.extend(snaps)
        self._pause_count += 1
        self._max_observed_tick = max(self._max_observed_tick, self.adapter.current_tick())
        return json.loads(json.dumps(snaps[-1]))

    def _is_better_score(
        self, candidate: float, best: float | None, *, allow_equal: bool = False
    ) -> bool:
        if best is None:
            return True
        higher_is_better = bool(getattr(self.adapter, "higher_is_better", True))
        if higher_is_better:
            return candidate >= best if allow_equal else candidate > best
        return candidate <= best if allow_equal else candidate < best

    def _record_current_attempt(self) -> AttemptSummary:
        elapsed = max(0.0, time.monotonic() - self._attempt_start_wall)
        score = float(self.adapter.score())
        digest = str(self.adapter.state_hash())
        exported = self.adapter.export_actions(self._timed_log)
        summary = AttemptSummary(
            attempt_index=self._retry_count,
            ticks_elapsed=self.adapter.current_tick(),
            score=score,
            wall_time_sec=round(elapsed, 6),
            pause_count=self._pause_count,
            action_count=len(exported),
            determinism_hash=digest,
            done=self.adapter.is_done(),
        )
        self._attempts.append(summary)
        self._prior_wall_time_sec += elapsed
        if self._is_better_score(score, self._best_score, allow_equal=False):
            self._best_score = score
            self._best_actions = exported
            self._best_hash = digest
        return summary

    def retry(self) -> dict[str, Any]:
        """Reset to t=0 under the locked RNG seed, incrementing `retry_count` and wall time."""
        if self.max_retries is not None and self._retry_count >= self.max_retries:
            raise RuntimeError(f"Retry budget exhausted (max_retries={self.max_retries})")
        self._record_current_attempt()
        self._retry_count += 1
        self._timed_log = []
        self._pause_count = 0
        obs = self.adapter.reset()
        self._history = [obs]
        self._attempt_start_wall = time.monotonic()
        return json.loads(json.dumps(obs))

    def total_wall_time_sec(self) -> float:
        return round(self._prior_wall_time_sec + max(0.0, time.monotonic() - self._attempt_start_wall), 6)

    def export_receipt(self) -> dict[str, Any]:
        """Export a Harbor-compatible solution + causal pause-and-plan audit receipt."""
        cur_score = float(self.adapter.score())
        cur_hash = str(self.adapter.state_hash())
        cur_actions = self.adapter.export_actions(self._timed_log)
        use_current = self._is_better_score(cur_score, self._best_score, allow_equal=True)
        best_score = cur_score if use_current else float(self._best_score)
        best_actions = cur_actions if use_current else self._best_actions
        best_hash = cur_hash if use_current else self._best_hash

        payload_digest = hashlib.sha256(
            json.dumps(best_actions, sort_keys=True, separators=(",", ":")).encode("utf-8")
        ).hexdigest()

        return {
            "schema_version": "1.0",
            "game_id": self.adapter.game_id,
            "level_id": self.adapter.level_id,
            "rng_seed": self.adapter.rng_seed,
            "causal_protocol": {
                "history_only": True,
                "future_visible": False,
                "pause_and_plan": True,
                "seed_modifiable": self.seed_modifiable,
                "retry_count": self._retry_count,
                "total_wall_time_sec": self.total_wall_time_sec(),
                "pause_count": self._pause_count,
                "max_observed_tick": self._max_observed_tick,
                "attempts": [a.__dict__ for a in self._attempts],
            },
            "verifier_receipt": {
                "final_score": best_score,
                "determinism_hash": best_hash,
                "action_tape_sha256": f"sha256:{payload_digest}",
            },
            "actions": best_actions,
        }


def load_causal_session_from_task(
    task_json_path: str | Path,
    *,
    repo_root: Path | None = None,
    seed_modifiable: bool = False,
    max_retries: int | None = None,
    default_action: Any = None,
) -> CausalPausePlanSession:
    """Instantiate a causal pause-and-plan session from an agent-facing `environment/task.json`.

    Supports all `python_base_env` Harbor tasks and `pvz_rhythm_micro` (`python_micro`).
    Never reads `submissions/runs/` or verifier-only reference fields.
    """
    path = Path(task_json_path).resolve()
    task = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(task, dict):
        raise ValueError(f"Expected JSON object in {path}")
    for forbidden in ("actions", "reference_run_file", "reference_determinism_hash"):
        if forbidden in task:
            raise ValueError(
                f"Anti-leakage violation: {path} contains verifier-only key {forbidden!r}; "
                "pass agent-facing environment/task.json."
            )

    adapter_type = str(task.get("adapter_type") or "")
    level_id = str(task["level_id"])
    rng_seed = int(task["rng_seed"])

    adapter: CausalAdapter
    if adapter_type == "python_base_env":
        adapter = BaseEnvCausalAdapter(
            env_module=str(task["env_module"]),
            env_class=str(task["env_class"]),
            level_id=level_id,
            rng_seed=rng_seed,
            action_schema=task.get("action_schema"),
            default_action=default_action,
            repo_root=repo_root,
        )
    elif adapter_type == "python_micro" and task.get("micro_handler") == "pvz_rhythm_micro":
        resolved_root = repo_root.resolve() if repo_root is not None else Path(__file__).resolve().parents[2]
        _ensure_repo_on_path(resolved_root)
        adapter = PvZRhythmCausalAdapter(level_id=level_id, rng_seed=rng_seed)
    else:
        raise ValueError(
            f"Unsupported causal adapter_type={adapter_type!r} "
            f"(micro_handler={task.get('micro_handler')!r}) in {path}"
        )

    return CausalPausePlanSession(
        adapter=adapter,
        seed_modifiable=seed_modifiable,
        max_retries=max_retries,
    )


def main() -> int:
    ap = argparse.ArgumentParser(description="Inspect causal pause-and-plan session contract.")
    ap.add_argument(
        "--task-json",
        default=None,
        help="Optional path to agent-facing harbor/tasks/<task_id>/environment/task.json.",
    )
    ap.add_argument("--level-id", default="pe_p6_cycle")
    ap.add_argument("--pause-tick", type=int, default=600)
    args = ap.parse_args()

    if args.task_json is not None:
        sess = load_causal_session_from_task(args.task_json, seed_modifiable=False)
        initial = sess.get_history()[0]
        print(
            json.dumps(
                {
                    "game_id": sess.adapter.game_id,
                    "level_id": sess.adapter.level_id,
                    "tick": initial["tick"],
                    "higher_is_better": getattr(sess.adapter, "higher_is_better", True),
                    "seed_locked": not sess.seed_modifiable,
                },
                ensure_ascii=False,
            )
        )
        return 0

    adapter = PvZRhythmCausalAdapter(level_id=args.level_id, rng_seed=42)
    sess = CausalPausePlanSession(adapter=adapter, seed_modifiable=False)
    obs = sess.execute_timed_actions([], pause_at_tick=args.pause_tick)
    print(json.dumps({"tick": obs["tick"], "observed_waves": len(obs["observed_waves"]), "seed_locked": not sess.seed_modifiable}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
