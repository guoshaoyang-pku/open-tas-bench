#!/usr/bin/env python3
"""Deterministic 60 Hz Panel Attack Micro (6x12 rising swap-to-match-3 cascade)."""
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


BOARD_W = 6
BOARD_H = 12
NUM_COLORS = 5
VALID_ACTIONS = ("left", "right", "up", "down", "swap", "raise", "noop")


def _row_for(seed: int, row_idx: int, prev_row: list[int] | None = None) -> list[int]:
    mixed = (seed * 6364136223846793005 + (row_idx + 1) * 1442695040888963407) & 0xFFFFFFFFFFFFFFFF
    rng = random.Random(mixed)
    row: list[int] = []
    for x in range(BOARD_W):
        choices = list(range(1, NUM_COLORS + 1))
        if x >= 2 and row[x - 1] == row[x - 2]:
            choices = [c for c in choices if c != row[x - 1]]
        if prev_row is not None and len(choices) > 1:
            choices = [c for c in choices if c != prev_row[x]] or choices
        row.append(rng.choice(choices))
    return row


def _apply_gravity(grid: list[list[int]]) -> bool:
    moved = False
    for x in range(BOARD_W):
        write_y = BOARD_H - 1
        for y in range(BOARD_H - 1, -1, -1):
            if grid[y][x] != 0:
                if y != write_y:
                    grid[write_y][x] = grid[y][x]
                    grid[y][x] = 0
                    moved = True
                write_y -= 1
    return moved


def _find_matches(grid: list[list[int]]) -> set[tuple[int, int]]:
    matched: set[tuple[int, int]] = set()
    # Horizontal
    for y in range(BOARD_H):
        run = 1
        for x in range(1, BOARD_W):
            if grid[y][x] != 0 and grid[y][x] == grid[y][x - 1]:
                run += 1
            else:
                if run >= 3:
                    for rx in range(x - run, x):
                        matched.add((rx, y))
                run = 1
        if run >= 3:
            for rx in range(BOARD_W - run, BOARD_W):
                matched.add((rx, y))
    # Vertical
    for x in range(BOARD_W):
        run = 1
        for y in range(1, BOARD_H):
            if grid[y][x] != 0 and grid[y][x] == grid[y - 1][x]:
                run += 1
            else:
                if run >= 3:
                    for ry in range(y - run, y):
                        matched.add((x, ry))
                run = 1
        if run >= 3:
            for ry in range(BOARD_H - run, BOARD_H):
                matched.add((x, ry))
    return matched


def _resolve_cascades(grid: list[list[int]]) -> tuple[int, int, int]:
    """Resolve gravity and matches until settled. Returns (score_gain, total_cleared, max_chain)."""
    _apply_gravity(grid)
    total_cleared = 0
    score_gain = 0
    chain = 0
    while True:
        matches = _find_matches(grid)
        if not matches:
            break
        chain += 1
        for mx, my in matches:
            grid[my][mx] = 0
        c = len(matches)
        total_cleared += c
        score_gain += c * 10 * chain + (chain - 1) * 100
        _apply_gravity(grid)
    return score_gain, total_cleared, chain


class PanelAttackMicroEnv(BaseEnv):
    """Deterministic 60 Hz 6x12 rising swap-to-match-3 cascade environment."""

    game_id: str = "panel_attack_micro"
    tick_rate_hz: float = 60.0
    metric_label: str = "score"
    higher_is_better: bool = True

    def __init__(self, max_ticks: int = 1800, rise_interval: int = 90) -> None:
        self.max_ticks = max_ticks
        self.rise_interval = rise_interval
        self.grid: list[list[int]] = []
        self.rng_seed: int = 0
        self.level_id: str = "classic-6x12"
        self.row_counter: int = 0
        self.cx: int = 2
        self.cy: int = 8
        self.ticks: int = 0
        self.rise_timer: int = 0
        self.total_score: int = 0
        self.max_chain: int = 0
        self.total_cleared: int = 0
        self.swaps_made: int = 0
        self.done: bool = False
        self.top_out: bool = False
        self.reset(seed=0, level_id="classic-6x12")

    def reset(self, seed: int = 0, level_id: str = "classic-6x12") -> dict[str, Any]:
        self.rng_seed = int(seed)
        self.level_id = str(level_id)
        self.grid = [[0 for _ in range(BOARD_W)] for _ in range(BOARD_H)]
        self.row_counter = 0
        prev: list[int] | None = None
        for y in range(6, BOARD_H):
            row = _row_for(self.rng_seed, self.row_counter, prev)
            self.grid[y] = row
            prev = row
            self.row_counter += 1
        # Ensure clean starting board with no pre-existing matches
        _resolve_cascades(self.grid)
        self.cx = 2
        self.cy = 8
        self.ticks = 0
        self.rise_timer = 0
        self.total_score = 0
        self.max_chain = 0
        self.total_cleared = 0
        self.swaps_made = 0
        self.done = False
        self.top_out = False
        return self._obs()

    def _raise_one_row(self) -> None:
        if any(v != 0 for v in self.grid[0]):
            self.top_out = True
            self.done = True
            return
        for y in range(BOARD_H - 1):
            self.grid[y] = self.grid[y + 1][:]
        new_row = _row_for(self.rng_seed, self.row_counter, self.grid[BOARD_H - 2])
        self.grid[BOARD_H - 1] = new_row
        self.row_counter += 1
        if self.cy > 0:
            self.cy -= 1
        gain, cleared, chain = _resolve_cascades(self.grid)
        self.total_score += gain
        self.total_cleared += cleared
        if chain > self.max_chain:
            self.max_chain = chain

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        act = str(action).lower()
        if act not in VALID_ACTIONS:
            raise ValueError(f"Invalid action '{action}'. Expected one of {VALID_ACTIONS}.")
        prev_score = self.total_score
        self.ticks += 1
        self.rise_timer += 1

        if act == "left" and self.cx > 0:
            self.cx -= 1
        elif act == "right" and self.cx < BOARD_W - 2:
            self.cx += 1
        elif act == "up" and self.cy > 0:
            self.cy -= 1
        elif act == "down" and self.cy < BOARD_H - 1:
            self.cy += 1
        elif act == "swap":
            a = self.grid[self.cy][self.cx]
            b = self.grid[self.cy][self.cx + 1]
            if a != 0 or b != 0:
                self.grid[self.cy][self.cx] = b
                self.grid[self.cy][self.cx + 1] = a
                self.swaps_made += 1
                gain, cleared, chain = _resolve_cascades(self.grid)
                self.total_score += gain
                self.total_cleared += cleared
                if chain > self.max_chain:
                    self.max_chain = chain
        elif act == "raise":
            self._raise_one_row()
            self.rise_timer = 0
            self.total_score += 1

        if not self.done and self.rise_timer >= self.rise_interval:
            self.rise_timer = 0
            self._raise_one_row()

        if not self.done and self.ticks >= self.max_ticks:
            self.done = True

        return self._obs(), float(self.total_score - prev_score), self.done, self._info()

    def _info(self) -> dict[str, Any]:
        blocks = sum(1 for r in self.grid for v in r if v != 0)
        return {
            "ticks": self.ticks,
            "max_chain": self.max_chain,
            "total_cleared": self.total_cleared,
            "swaps_made": self.swaps_made,
            "blocks_remaining": blocks,
            "top_out": self.top_out,
        }

    def _obs(self) -> dict[str, Any]:
        return {
            "grid": [r[:] for r in self.grid],
            "cx": self.cx,
            "cy": self.cy,
            "score": self.total_score,
            "max_chain": self.max_chain,
            "ticks": self.ticks,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "rng_seed": self.rng_seed,
            "level_id": self.level_id,
            "max_ticks": self.max_ticks,
            "rise_interval": self.rise_interval,
            "grid": [r[:] for r in self.grid],
            "row_counter": self.row_counter,
            "cx": self.cx,
            "cy": self.cy,
            "ticks": self.ticks,
            "rise_timer": self.rise_timer,
            "total_score": self.total_score,
            "max_chain": self.max_chain,
            "total_cleared": self.total_cleared,
            "swaps_made": self.swaps_made,
            "done": self.done,
            "top_out": self.top_out,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.rng_seed = int(snap["rng_seed"])
        self.level_id = str(snap["level_id"])
        self.max_ticks = int(snap["max_ticks"])
        self.rise_interval = int(snap["rise_interval"])
        self.grid = [list(r) for r in snap["grid"]]
        self.row_counter = int(snap["row_counter"])
        self.cx = int(snap["cx"])
        self.cy = int(snap["cy"])
        self.ticks = int(snap["ticks"])
        self.rise_timer = int(snap["rise_timer"])
        self.total_score = int(snap["total_score"])
        self.max_chain = int(snap["max_chain"])
        self.total_cleared = int(snap["total_cleared"])
        self.swaps_made = int(snap["swaps_made"])
        self.done = bool(snap["done"])
        self.top_out = bool(snap["top_out"])

    def score(self) -> float:
        return float(self.total_score)

    def state_hash(self) -> str:
        payload = json.dumps(self.snapshot(), sort_keys=True, separators=(",", ":")).encode("utf-8")
        return "sha256:" + hashlib.sha256(payload).hexdigest()


def random_baseline(level_id: str = "classic-6x12", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    env = PanelAttackMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    rng = random.Random(seed + 101)
    actions: list[str] = []
    choices = ("left", "right", "up", "down", "swap", "noop")
    while not env.done:
        act = rng.choice(choices)
        actions.append(act)
        env.step(act)
    return actions, {"agent": "random_baseline", "policy": "uniform random cursor/swap actions"}


def chain_heuristic_agent(level_id: str = "classic-6x12", seed: int = 42) -> tuple[list[str], dict[str, Any]]:
    """Searches all swaps (x, y) maximizing cascade score + chain bonus, else raises for new panels."""
    env = PanelAttackMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    while not env.done:
        best_val = -1.0
        best_pos: tuple[int, int] | None = None
        for y in range(BOARD_H):
            for x in range(BOARD_W - 1):
                a = env.grid[y][x]
                b = env.grid[y][x + 1]
                if a == b:
                    continue
                sim = [r[:] for r in env.grid]
                sim[y][x], sim[y][x + 1] = b, a
                gain, cleared, chain = _resolve_cascades(sim)
                if cleared > 0:
                    dist = abs(env.cx - x) + abs(env.cy - y)
                    val = gain + chain * 50.0 + cleared * 5.0 - dist * 0.5
                    if val > best_val:
                        best_val = val
                        best_pos = (x, y)
        if best_pos is None:
            # Look for a swap that improves same-color adjacency or drops a tall column
            setup_val = 0.0
            setup_pos = None
            for y in range(BOARD_H):
                for x in range(BOARD_W - 1):
                    a = env.grid[y][x]
                    b = env.grid[y][x + 1]
                    if a == b:
                        continue
                    sim = [r[:] for r in env.grid]
                    sim[y][x], sim[y][x + 1] = b, a
                    _apply_gravity(sim)
                    # Count horizontal/vertical adjacent pairs of same color
                    adj = 0
                    for r in range(BOARD_H):
                        for c in range(BOARD_W):
                            v = sim[r][c]
                            if v == 0:
                                continue
                            if c + 1 < BOARD_W and sim[r][c + 1] == v:
                                adj += 1
                            if r + 1 < BOARD_H and sim[r + 1][c] == v:
                                adj += 1
                    # Also reward any immediate match created after gravity
                    g2, c2, ch2 = _resolve_cascades([rr[:] for rr in sim])
                    score_est = g2 * 2.0 + ch2 * 60.0 + adj * 0.25 - 0.1 * (abs(env.cx - x) + abs(env.cy - y))
                    if score_est > setup_val:
                        setup_val = score_est
                        setup_pos = (x, y)
            if setup_pos is not None and setup_val > 2.0:
                tx, ty = setup_pos
                if env.cx < tx:
                    act = "right"
                elif env.cx > tx:
                    act = "left"
                elif env.cy < ty:
                    act = "down"
                elif env.cy > ty:
                    act = "up"
                else:
                    act = "swap"
            else:
                stack_h = sum(1 for r in env.grid if any(v != 0 for v in r))
                act = "raise" if stack_h <= 6 else "noop"
            actions.append(act)
            env.step(act)
        else:
            tx, ty = best_pos
            if env.cx < tx:
                act = "right"
            elif env.cx > tx:
                act = "left"
            elif env.cy < ty:
                act = "down"
            elif env.cy > ty:
                act = "up"
            else:
                act = "swap"
            actions.append(act)
            env.step(act)
    return actions, {"agent": "chain_heuristic_agent", "policy": "1-step full cascade search maximizing score + chain bonus"}


def _replay(level_id: str, seed: int, actions: list[str]) -> dict[str, Any]:
    env = PanelAttackMicroEnv()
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
    level_id = "classic-6x12"
    root = Path(__file__).resolve().parent.parent.parent
    runs_dir = root / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    sha = _commit_sha(root)
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    for agent_id, tier, fn in [
        ("random_baseline", "baseline", random_baseline),
        ("chain_heuristic_agent", "solver", chain_heuristic_agent),
    ]:
        actions, extra = fn(level_id=level_id, seed=seed)
        r1 = _replay(level_id, seed, actions)
        r2 = _replay(level_id, seed, actions)
        assert r1["hash"] == r2["hash"] and r1["score"] == r2["score"]
        # Mid-episode snapshot/restore check
        env = PanelAttackMicroEnv()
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
            "game_id": PanelAttackMicroEnv.game_id,
            "commit_sha": sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": PanelAttackMicroEnv.tick_rate_hz,
            "actions": actions,
            "final_score": r1["score"],
            "frames_or_moves": r1["steps"],
            "metric_label": PanelAttackMicroEnv.metric_label,
            "higher_is_better": True,
            "determinism_hash": r1["hash"],
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now,
            "verified_double_run": True,
            "notes": extra.get("policy", ""),
            "extra": {**r1["info"], **extra, "snapshot_restore_verified": True},
        }
        out = runs_dir / f"panel_attack_micro_{agent_id}_seed{seed}.json"
        out.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {out.relative_to(root)} | score={r1['score']} max_chain={r1['info']['max_chain']} cleared={r1['info']['total_cleared']} ticks={r1['steps']} top_out={r1['info']['top_out']} hash={r1['hash']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
