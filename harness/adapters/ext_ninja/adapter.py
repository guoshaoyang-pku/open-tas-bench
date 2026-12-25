"""Headless deterministic wrapper around tombackert/ninja-game TrainingEnv.

Strictly isolated under harness/adapters/ext_ninja/ without modifying core
open-tas-bench runner, validator, data catalogs, or site files.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import BaseEnv  # noqa: E402

DEFAULT_UPSTREAM_DIR = Path("/tmp/open-tas-external-check/ninja-game")
PINNED_COMMIT_SHA = "095b9d244dffd9b275c2b43b3fa41fc362af259a"


@contextmanager
def _pushd(path: Path) -> Iterator[None]:
    prev = os.getcwd()
    os.chdir(path)
    try:
        yield
    finally:
        os.chdir(prev)


def _parse_level_id(level_id: str | int) -> int:
    if isinstance(level_id, int):
        return level_id
    s = str(level_id).strip().lower()
    if s.startswith("level-"):
        return int(s.split("-", 1)[1])
    if s.startswith("level"):
        return int(s[5:])
    if s.startswith("l") and s[1:].isdigit():
        return int(s[1:])
    return int(s)


def _round_float(val: Any) -> float:
    return round(float(val), 6)


class NinjaGameTrainingEnvAdapter(BaseEnv):
    """Deterministic BaseEnv adapter wrapping tombackert/ninja-game TrainingEnv."""

    game_id = "ninja-game"
    tick_rate_hz = 60.0
    metric_label = "frames"
    higher_is_better = False

    def __init__(
        self,
        upstream_dir: str | Path | None = None,
        action_space: str = "basic",
        max_steps: int = 3600,
        fast_sim: bool = True,
        enemy_active_radius: float | None = 480.0,
    ) -> None:
        self.upstream_dir = Path(upstream_dir or os.environ.get("NINJA_GAME_DIR", DEFAULT_UPSTREAM_DIR)).resolve()
        if not self.upstream_dir.is_dir():
            raise FileNotFoundError(
                f"Upstream tombackert/ninja-game repo not found at {self.upstream_dir}. "
                "See harness/adapters/ext_ninja/UPSTREAM.md."
            )

        os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
        os.environ.setdefault("SDL_AUDIODRIVER", "dummy")

        upstream_str = str(self.upstream_dir)
        if upstream_str not in sys.path:
            sys.path.insert(0, upstream_str)

        self.action_space = action_space
        self.max_steps = int(max_steps)
        self.fast_sim = bool(fast_sim)
        self.enemy_active_radius = enemy_active_radius
        self._env: Any = None
        self._level_int: int = 0
        self._seed: int = 42
        self._last_info: dict[str, Any] = {}
        self._last_done: bool = False
        self._level_cleared: bool = False
        self._player_dead: bool = False

    def _ensure_env(self, seed: int, level_int: int) -> None:
        from scripts.training_env import TrainingEnv

        with _pushd(self.upstream_dir):
            if self._env is None or self._env.level_id != level_int:
                self._env = TrainingEnv(
                    seed=seed,
                    level_id=level_int,
                    max_steps=self.max_steps,
                    headless=True,
                    fast_sim=self.fast_sim,
                    obs_mode="dict",
                    shaped_rewards=False,
                    action_repeat=1,
                    action_space=self.action_space,
                    enemy_active_radius=self.enemy_active_radius,
                )
            else:
                self._env.max_steps = self.max_steps

    @property
    def raw_env(self) -> Any:
        if self._env is None:
            raise RuntimeError("Environment not initialized; call reset() first.")
        return self._env

    @property
    def n_actions(self) -> int:
        return int(self.raw_env.n_actions)

    def reset(self, seed: int = 42, level_id: str | int = "level-00") -> Any:
        self._seed = int(seed)
        self._level_int = _parse_level_id(level_id)
        self._ensure_env(self._seed, self._level_int)
        with _pushd(self.upstream_dir):
            obs = self._env.reset(seed=self._seed)
        self._last_info = {
            "tick": 0,
            "lives": int(self._env.game.player.lives),
            "coins": int(self._env.game.cm.coins),
            "done": False,
            "level_cleared": False,
            "player_dead": False,
        }
        self._last_done = False
        self._level_cleared = False
        self._player_dead = False
        return obs

    def step(self, action: Any) -> tuple[Any, float, bool, dict[str, Any]]:
        act_idx = int(action)
        with _pushd(self.upstream_dir):
            obs, reward, done, info = self.raw_env.step(act_idx)
        self._last_info = dict(info)
        self._last_done = bool(done)
        self._level_cleared = bool(info.get("level_cleared", False))
        self._player_dead = bool(info.get("player_dead", False))
        return obs, float(reward), self._last_done, self._last_info

    def snapshot(self) -> dict[str, Any]:
        env = self.raw_env
        g = env.game
        p = g.player
        enemies = sorted(
            [
                {
                    "x": _round_float(e.pos[0]),
                    "y": _round_float(e.pos[1]),
                    "vx": _round_float(e.velocity[0]),
                    "vy": _round_float(e.velocity[1]),
                    "alive": bool(getattr(e, "alive", True)),
                }
                for e in g.enemies
            ],
            key=lambda d: (d["x"], d["y"]),
        )
        return {
            "level_id": int(self._level_int),
            "seed": int(self._seed),
            "steps": int(env.steps),
            "game_tick": int(g.tick),
            "player": {
                "x": _round_float(p.pos[0]),
                "y": _round_float(p.pos[1]),
                "vx": _round_float(p.velocity[0]),
                "vy": _round_float(p.velocity[1]),
                "lives": int(p.lives),
                "dashing": int(getattr(p, "dashing", 0)),
                "jumps": int(getattr(p, "jumps", 0)),
                "air_jumps": int(getattr(p, "air_jumps", 0)),
                "flip": bool(getattr(p, "flip", False)),
                "rolling": bool(getattr(p, "rolling", False)),
            },
            "coins": int(g.cm.coins),
            "ammo": int(getattr(g.cm, "ammo", 0)),
            "dead": int(g.dead),
            "endpoint": bool(g.endpoint),
            "enemies_count": len(enemies),
            "enemies": enemies,
            "projectiles_count": len(getattr(g.projectiles, "projectiles", g.projectiles))
            if hasattr(g.projectiles, "__len__") or hasattr(g.projectiles, "projectiles")
            else 0,
            "checkpoints_reached": sum(1 for cp in g.checkpoints if getattr(cp, "reached", False)),
        }

    def restore(self, snap: Any) -> None:
        raise NotImplementedError(
            "In-place state restore is not supported by upstream TrainingEnv; replay from seed + action tape."
        )

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()

    def score(self) -> float:
        return float(self.raw_env.steps)

    def progress_metrics(self) -> dict[str, Any]:
        g = self.raw_env.game
        p = g.player
        flag_x = float(g.flags[0].x) if g.flags else None
        dist_to_flag = round(abs(flag_x - float(p.pos[0])), 3) if flag_x is not None else None
        return {
            "player_x": _round_float(p.pos[0]),
            "player_y": _round_float(p.pos[1]),
            "flag_x": flag_x,
            "dist_to_flag_x": dist_to_flag,
            "coins": int(g.cm.coins),
            "lives": int(p.lives),
            "enemies_remaining": len(g.enemies),
            "level_cleared": bool(g.endpoint),
            "player_dead": bool(p.lives <= 0 or g.dead),
        }


def replay_tape(
    level_id: str | int,
    seed: int,
    actions: list[int],
    *,
    action_space: str = "basic",
    max_steps: int = 3600,
    upstream_dir: str | Path | None = None,
) -> dict[str, Any]:
    env = NinjaGameTrainingEnvAdapter(
        upstream_dir=upstream_dir,
        action_space=action_space,
        max_steps=max_steps,
    )
    env.reset(seed=seed, level_id=level_id)
    done = False
    steps = 0
    for act in actions:
        if done:
            break
        _, _, done, _ = env.step(act)
        steps += 1
    return {
        "final_score": env.score(),
        "frames_or_moves": steps,
        "determinism_hash": env.state_hash(),
        "done": done,
        "progress": env.progress_metrics(),
        "snapshot": env.snapshot(),
    }
