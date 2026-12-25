#!/usr/bin/env python3
"""Deterministic 60 Hz Pong Micro (first to 7 vs deterministic opponent)."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import random
import subprocess
from pathlib import Path
from typing import Any

try:
    from harness.runner import BaseEnv
except Exception:
    class BaseEnv:  # type: ignore[no-redef]
        game_id: str
        tick_rate_hz: float
        metric_label: str
        higher_is_better: bool = True

        def state_hash(self) -> str:
            payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
            return "sha256:" + hashlib.sha256(payload).hexdigest()


ARENA_W = 320.0
ARENA_H = 200.0
PADDLE_H = 34.0
PADDLE_HALF = PADDLE_H / 2.0
PLAYER_X = 12.0
OPP_X = ARENA_W - 12.0
BALL_R = 4.0
PLAYER_SPEED = 4.0
OPP_SPEED = 2.6
TARGET_SCORE = 7
VALID_ACTIONS = ("up", "down", "noop")


def _q(val: float) -> float:
    return round(float(val), 4)


def _predict_ball_y_at_x(bx: float, by: float, vx: float, vy: float, target_x: float) -> float:
    """Predict ball y when it reaches target_x (reflecting off top/bottom walls)."""
    if vx == 0.0:
        return by
    t = (target_x - bx) / vx
    if t < 0.0:
        return ARENA_H / 2.0
    raw_y = by + vy * t
    span = ARENA_H - 2.0 * BALL_R
    y = (raw_y - BALL_R) % (2.0 * span)
    if y > span:
        y = 2.0 * span - y
    return y + BALL_R


class PongMicroEnv(BaseEnv):
    """Deterministic 60 Hz arcade Pong vs deterministic opponent, first to 7."""

    game_id: str = "pong_micro"
    tick_rate_hz: float = 60.0
    metric_label: str = "score_diff"
    higher_is_better: bool = True

    def __init__(self, max_ticks: int = 7200) -> None:
        self.max_ticks = max_ticks
        self.rng_seed: int = 0
        self.level_id: str = "first-to-7"
        self.player_y: float = ARENA_H / 2.0
        self.opp_y: float = ARENA_H / 2.0
        self.ball_x: float = ARENA_W / 2.0
        self.ball_y: float = ARENA_H / 2.0
        self.ball_vx: float = -3.4
        self.ball_vy: float = 1.2
        self.player_score: int = 0
        self.opp_score: int = 0
        self.serve_counter: int = 0
        self.rallies: int = 0
        self.ticks: int = 0
        self.won: bool = False
        self.done: bool = False
        self.reset(seed=0, level_id="first-to-7")

    def _serve(self, to_player: bool) -> None:
        mixed = (self.rng_seed * 6364136223846793005 + (self.serve_counter + 1) * 1442695040888963407) & 0xFFFFFFFFFFFFFFFF
        self.serve_counter += 1
        rng = random.Random(mixed)
        self.ball_x = _q(ARENA_W / 2.0)
        self.ball_y = _q(ARENA_H / 2.0 + rng.uniform(-20.0, 20.0))
        self.ball_vx = _q(-3.4 if to_player else 3.4)
        self.ball_vy = _q(rng.uniform(-1.8, 1.8))

    def reset(self, seed: int = 0, level_id: str = "first-to-7") -> dict[str, Any]:
        self.rng_seed = int(seed)
        self.level_id = str(level_id)
        self.player_y = _q(ARENA_H / 2.0)
        self.opp_y = _q(ARENA_H / 2.0)
        self.player_score = 0
        self.opp_score = 0
        self.serve_counter = 0
        self.rallies = 0
        self.ticks = 0
        self.won = False
        self.done = False
        self._serve(to_player=True)
        return self._obs()

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        act = str(action).lower()
        if act not in VALID_ACTIONS:
            raise ValueError(f"Invalid action '{action}'. Expected one of {VALID_ACTIONS}.")
        prev_diff = self.player_score - self.opp_score
        self.ticks += 1

        # Player paddle
        if act == "up":
            self.player_y = _q(max(PADDLE_HALF, self.player_y - PLAYER_SPEED))
        elif act == "down":
            self.player_y = _q(min(ARENA_H - PADDLE_HALF, self.player_y + PLAYER_SPEED))

        # Deterministic opponent AI (tracks ball y with limited speed)
        if self.ball_vx > 0:
            target = self.ball_y
        else:
            target = ARENA_H / 2.0
        dy = target - self.opp_y
        if dy > 1.5:
            self.opp_y = _q(min(ARENA_H - PADDLE_HALF, self.opp_y + OPP_SPEED))
        elif dy < -1.5:
            self.opp_y = _q(max(PADDLE_HALF, self.opp_y - OPP_SPEED))

        # Move ball
        self.ball_x = _q(self.ball_x + self.ball_vx)
        self.ball_y = _q(self.ball_y + self.ball_vy)

        # Top/bottom wall bounce
        if self.ball_y - BALL_R <= 0.0:
            self.ball_y = BALL_R
            self.ball_vy = _q(abs(self.ball_vy))
        elif self.ball_y + BALL_R >= ARENA_H:
            self.ball_y = _q(ARENA_H - BALL_R)
            self.ball_vy = _q(-abs(self.ball_vy))

        # Player paddle collision
        if self.ball_vx < 0 and self.ball_x - BALL_R <= PLAYER_X + 3.0 and self.ball_x >= PLAYER_X - 6.0:
            if abs(self.ball_y - self.player_y) <= PADDLE_HALF + BALL_R:
                offset = (self.ball_y - self.player_y) / PADDLE_HALF
                spd = min(5.8, abs(self.ball_vx) + 0.18)
                self.ball_x = _q(PLAYER_X + 3.0 + BALL_R)
                self.ball_vx = _q(spd)
                self.ball_vy = _q(max(-4.5, min(4.5, offset * 4.2)))
                self.rallies += 1

        # Opponent paddle collision
        if self.ball_vx > 0 and self.ball_x + BALL_R >= OPP_X - 3.0 and self.ball_x <= OPP_X + 6.0:
            if abs(self.ball_y - self.opp_y) <= PADDLE_HALF + BALL_R:
                offset = (self.ball_y - self.opp_y) / PADDLE_HALF
                spd = min(5.8, abs(self.ball_vx) + 0.18)
                self.ball_x = _q(OPP_X - 3.0 - BALL_R)
                self.ball_vx = _q(-spd)
                self.ball_vy = _q(max(-4.5, min(4.5, offset * 4.2)))
                self.rallies += 1

        # Scoring
        if self.ball_x < 0.0:
            self.opp_score += 1
            if self.opp_score >= TARGET_SCORE:
                self.done = True
            else:
                self._serve(to_player=True)
        elif self.ball_x > ARENA_W:
            self.player_score += 1
            if self.player_score >= TARGET_SCORE:
                self.won = True
                self.done = True
            else:
                self._serve(to_player=False)

        if not self.done and self.ticks >= self.max_ticks:
            self.done = True

        diff = self.player_score - self.opp_score
        return self._obs(), float(diff - prev_diff), self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "ticks": self.ticks,
            "player_score": self.player_score,
            "opp_score": self.opp_score,
            "score_diff": self.player_score - self.opp_score,
            "frames_to_win": self.ticks if self.won else None,
            "won": self.won,
            "rallies": self.rallies,
        }

    def _obs(self) -> dict[str, Any]:
        return {
            "player_y": self.player_y,
            "opp_y": self.opp_y,
            "ball": [self.ball_x, self.ball_y, self.ball_vx, self.ball_vy],
            "score": [self.player_score, self.opp_score],
            "ticks": self.ticks,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "rng_seed": self.rng_seed,
            "level_id": self.level_id,
            "max_ticks": self.max_ticks,
            "player_y": self.player_y,
            "opp_y": self.opp_y,
            "ball_x": self.ball_x,
            "ball_y": self.ball_y,
            "ball_vx": self.ball_vx,
            "ball_vy": self.ball_vy,
            "player_score": self.player_score,
            "opp_score": self.opp_score,
            "serve_counter": self.serve_counter,
            "rallies": self.rallies,
            "ticks": self.ticks,
            "won": self.won,
            "done": self.done,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.rng_seed = int(snap["rng_seed"])
        self.level_id = str(snap["level_id"])
        self.max_ticks = int(snap["max_ticks"])
        self.player_y = float(snap["player_y"])
        self.opp_y = float(snap["opp_y"])
        self.ball_x = float(snap["ball_x"])
        self.ball_y = float(snap["ball_y"])
        self.ball_vx = float(snap["ball_vx"])
        self.ball_vy = float(snap["ball_vy"])
        self.player_score = int(snap["player_score"])
        self.opp_score = int(snap["opp_score"])
        self.serve_counter = int(snap["serve_counter"])
        self.rallies = int(snap["rallies"])
        self.ticks = int(snap["ticks"])
        self.won = bool(snap["won"])
        self.done = bool(snap["done"])

    def score(self) -> float:
        return float(self.player_score - self.opp_score)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def follow_baseline(level_id: str = "first-to-7", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    env = PongMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    while not env.done:
        if env.ball_y < env.player_y - 3.0:
            act = "up"
        elif env.ball_y > env.player_y + 3.0:
            act = "down"
        else:
            act = "noop"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "follow_baseline", "policy": "naive paddle-follows-ball-y baseline"}


def intercept_spin_agent(level_id: str = "first-to-7", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Predicts exact wall-bounced intercept y and offsets contact to impart sharp spin away from opponent."""
    env = PongMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    while not env.done:
        if env.ball_vx < 0:
            pred_y = _predict_ball_y_at_x(env.ball_x, env.ball_y, env.ball_vx, env.ball_vy, PLAYER_X + 3.0 + BALL_R)
            # Aim toward the corner farthest from opponent by offsetting paddle contact
            if env.opp_y > ARENA_H * 0.5:
                # Hit with upper half of paddle (ball_y above center -> negative vy -> up)
                aim_offset = PADDLE_HALF * 0.72
            else:
                # Hit with lower half of paddle (ball_y below center -> positive vy -> down)
                aim_offset = -PADDLE_HALF * 0.72
            target_y = max(PADDLE_HALF, min(ARENA_H - PADDLE_HALF, pred_y + aim_offset))
        else:
            target_y = ARENA_H * 0.5

        if target_y < env.player_y - 2.0:
            act = "up"
        elif target_y > env.player_y + 2.0:
            act = "down"
        else:
            act = "noop"
        actions.append(act)
        env.step(act)
    return actions, {"agent": "intercept_spin_agent", "policy": "wall-bounce intercept prediction + corner-offset spin return"}


def _replay(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = PongMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    steps = 0
    last_info: dict[str, Any] = {}
    for a in actions:
        if env.done:
            break
        _, _, _, last_info = env.step(a)
        steps += 1
    return {"score": env.score(), "steps": steps, "hash": env.state_hash(), "info": last_info}


def _commit_sha(root: Path) -> str:
    try:
        r = subprocess.run(["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True, timeout=5, check=False)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip()
    except Exception:
        pass
    return "0" * 40


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    seed = args.seed
    level_id = "first-to-7"
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    sha = _commit_sha(root)
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    for agent_id, tier, fn in [
        ("follow_baseline", "baseline", follow_baseline),
        ("intercept_spin_agent", "solver", intercept_spin_agent),
    ]:
        actions, extra = fn(level_id=level_id, seed=seed)
        r1 = _replay(level_id, seed, actions)
        r2 = _replay(level_id, seed, actions)
        assert r1["hash"] == r2["hash"] and r1["score"] == r2["score"]
        env = PongMicroEnv()
        env.reset(seed=seed, level_id=level_id)
        mid = len(actions) // 2
        for a in actions[:mid]:
            if env.done:
                break
            env.step(a)
        snap = env.snapshot()
        hb = env.state_hash()
        for a in actions[mid:]:
            if env.done:
                break
            env.step(a)
        env.restore(snap)
        assert env.state_hash() == hb
        for a in actions[mid:]:
            if env.done:
                break
            env.step(a)
        assert env.state_hash() == r1["hash"]

        doc = {
            "schema_version": "1.0",
            "game_id": PongMicroEnv.game_id,
            "commit_sha": sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": PongMicroEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["score"],
            "frames_or_moves": r1["steps"],
            "metric_label": PongMicroEnv.metric_label,
            "higher_is_better": True,
            "determinism_hash": r1["hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now,
            "verified_double_run": True,
            "notes": extra.get("policy", ""),
            "extra": {**r1["info"], **extra, "snapshot_restore_verified": True},
        }
        out = runs_dir / f"pong_micro_{agent_id}_seed{seed}.json"
        out.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {out.relative_to(root)} | score_diff={r1['score']} ({r1['info']['player_score']}-{r1['info']['opp_score']}) frames_to_win={r1['info']['frames_to_win']} won={r1['info']['won']} rallies={r1['info']['rallies']} ticks={r1['steps']} hash={r1['hash']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
