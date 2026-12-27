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

import hashlib
import json
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


class CausalAdapter(ABC):
    """Minimal causal environment adapter exposing strictly past/present state."""

    game_id: str
    level_id: str
    rng_seed: int
    tick_rate_hz: float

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

    def _record_current_attempt(self) -> AttemptSummary:
        elapsed = max(0.0, time.monotonic() - self._attempt_start_wall)
        score = float(self.adapter.score())
        digest = str(self.adapter.state_hash())
        summary = AttemptSummary(
            attempt_index=self._retry_count,
            ticks_elapsed=self.adapter.current_tick(),
            score=score,
            wall_time_sec=round(elapsed, 6),
            pause_count=self._pause_count,
            action_count=len(self._timed_log),
            determinism_hash=digest,
            done=self.adapter.is_done(),
        )
        self._attempts.append(summary)
        self._prior_wall_time_sec += elapsed
        if self._best_score is None or score > self._best_score:
            self._best_score = score
            self._best_actions = json.loads(json.dumps(self._timed_log))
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
        use_current = self._best_score is None or cur_score >= self._best_score
        best_score = cur_score if use_current else float(self._best_score)
        best_actions = self._timed_log if use_current else self._best_actions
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


def main() -> int:
    ap = None
    import argparse

    ap = argparse.ArgumentParser(description="Inspect causal pause-and-plan session contract.")
    ap.add_argument("--level-id", default="pe_p6_cycle")
    ap.add_argument("--pause-tick", type=int, default=600)
    args = ap.parse_args()

    adapter = PvZRhythmCausalAdapter(level_id=args.level_id, rng_seed=42)
    sess = CausalPausePlanSession(adapter=adapter, seed_modifiable=False)
    obs = sess.execute_timed_actions([], pause_at_tick=args.pause_tick)
    print(json.dumps({"tick": obs["tick"], "observed_waves": len(obs["observed_waves"]), "seed_locked": not sess.seed_modifiable}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
