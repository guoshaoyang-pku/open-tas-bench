"""Deterministic grid tower-defense wave survival (Batch K).

Pure stdlib Python. Evaluates build/upgrade timing and gold efficiency across
4 escalating waves on a fixed 8x5 winding lane map.
"""
from __future__ import annotations

import copy
import math
from typing import Any

from harness.runner import BaseEnv

GRID_W = 8
GRID_H = 5
PATH: list[tuple[int, int]] = [
    (0, 1), (1, 1), (2, 1),
    (2, 2), (2, 3),
    (3, 3), (4, 3),
    (4, 2), (4, 1),
    (5, 1), (6, 1),
    (6, 2), (6, 3),
    (7, 3),
]
PATH_SET = set(PATH)

TOWER_SPECS: dict[str, dict[str, Any]] = {
    "archer": {
        "cost": 40,
        "upg_cost": 35,
        "dmg": 12,
        "dmg_inc": 10,
        "range": 2.25,
        "range_inc": 0.35,
        "cooldown": 1,
        "splash": 0.0,
        "slow": 0,
    },
    "cannon": {
        "cost": 65,
        "upg_cost": 50,
        "dmg": 22,
        "dmg_inc": 16,
        "range": 1.9,
        "range_inc": 0.25,
        "cooldown": 2,
        "splash": 1.15,
        "slow": 0,
    },
    "frost": {
        "cost": 50,
        "upg_cost": 40,
        "dmg": 6,
        "dmg_inc": 5,
        "range": 2.1,
        "range_inc": 0.25,
        "cooldown": 1,
        "splash": 0.0,
        "slow": 2,
    },
}


def _build_wave_schedule() -> list[tuple[int, str, int, int]]:
    """Returns list of (spawn_tick, kind, max_hp, bounty)."""
    sched: list[tuple[int, str, int, int]] = []
    # Wave 1: scouts
    for i in range(6):
        sched.append((i * 2 + 1, "scout", 24, 14))
    # Wave 2: runners + brute
    for i in range(6):
        sched.append((18 + i * 2, "runner", 34, 18))
    sched.append((30, "brute", 85, 35))
    # Wave 3: mixed swarm
    for i in range(5):
        sched.append((38 + i * 2, "brute", 95, 32))
        sched.append((39 + i * 2, "runner", 40, 18))
    # Wave 4: boss push
    for i in range(4):
        sched.append((54 + i * 2, "knight", 120, 35))
    sched.append((63, "boss", 260, 100))
    sched.sort(key=lambda x: x[0])
    return sched


WAVE_SCHEDULE = _build_wave_schedule()
MAX_TICKS = 90


def _tower_stats(t: dict[str, Any]) -> tuple[int, float, int, float, int]:
    spec = TOWER_SPECS[t["kind"]]
    lvl = t["level"]
    dmg = spec["dmg"] + (lvl - 1) * spec["dmg_inc"]
    rng = spec["range"] + (lvl - 1) * spec["range_inc"]
    return dmg, rng, spec["cooldown"], spec["splash"], spec["slow"]


class TowerDefenseMicroEnv(BaseEnv):
    game_id = "tower_defense_micro"
    tick_rate_hz = 1.0
    metric_label = "td_efficiency_score"
    higher_is_better = True

    def __init__(self) -> None:
        self.reset()

    def reset(self, seed: int = 0, level_id: str = "lane-8x5-w4") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.tick = 0
        self.gold = 130
        self.base_hp = 20
        self.kills = 0
        self.leaks = 0
        self.next_eid = 1
        self.towers: list[dict[str, Any]] = []
        self.enemies: list[dict[str, Any]] = []
        self.spawned_idx = 0
        self.done = False
        self.victory = False
        self.invalid_actions = 0
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        return {
            "tick": self.tick,
            "gold": self.gold,
            "base_hp": self.base_hp,
            "towers": len(self.towers),
            "enemies": len(self.enemies),
            "kills": self.kills,
            "leaks": self.leaks,
        }

    def _find_tower(self, x: int, y: int) -> dict[str, Any] | None:
        for t in self.towers:
            if t["x"] == x and t["y"] == y:
                return t
        return None

    def _apply_action(self, action: Any) -> float:
        if not isinstance(action, str) or action == "NOOP":
            return 0.0
        parts = action.split(":")
        cmd = parts[0]
        if cmd == "BUILD" and len(parts) == 4:
            kind = parts[1]
            try:
                x, y = int(parts[2]), int(parts[3])
            except ValueError:
                self.invalid_actions += 1
                return -1.0
            if (
                kind not in TOWER_SPECS
                or not (0 <= x < GRID_W and 0 <= y < GRID_H)
                or (x, y) in PATH_SET
                or self._find_tower(x, y) is not None
            ):
                self.invalid_actions += 1
                return -1.0
            cost = TOWER_SPECS[kind]["cost"]
            if self.gold < cost:
                self.invalid_actions += 1
                return -1.0
            self.gold -= cost
            self.towers.append({"x": x, "y": y, "kind": kind, "level": 1, "cd": 0})
            return 0.0

        if cmd == "UPGRADE" and len(parts) == 3:
            try:
                x, y = int(parts[1]), int(parts[2])
            except ValueError:
                self.invalid_actions += 1
                return -1.0
            t = self._find_tower(x, y)
            if t is None or t["level"] >= 3:
                self.invalid_actions += 1
                return -1.0
            cost = TOWER_SPECS[t["kind"]]["upg_cost"]
            if self.gold < cost:
                self.invalid_actions += 1
                return -1.0
            self.gold -= cost
            t["level"] += 1
            return 0.0

        self.invalid_actions += 1
        return -1.0

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()

        reward = self._apply_action(action)
        self.tick += 1

        # Spawn enemies scheduled for this tick
        while self.spawned_idx < len(WAVE_SCHEDULE) and WAVE_SCHEDULE[self.spawned_idx][0] <= self.tick:
            _, kind, hp, bounty = WAVE_SCHEDULE[self.spawned_idx]
            self.enemies.append({
                "id": self.next_eid,
                "kind": kind,
                "path_idx": 0,
                "hp": hp,
                "bounty": bounty,
                "slow_timer": 0,
            })
            self.next_eid += 1
            self.spawned_idx += 1

        # Towers fire (deterministic target: furthest along path, then lowest id)
        for t in self.towers:
            if t["cd"] > 0:
                t["cd"] -= 1
                continue
            dmg, rng, cd, splash, slow = _tower_stats(t)
            best_target = None
            best_key = (-1, 10**9)
            for e in self.enemies:
                if e["hp"] <= 0:
                    continue
                ex, ey = PATH[e["path_idx"]]
                if math.hypot(ex - t["x"], ey - t["y"]) <= rng + 1e-9:
                    key = (e["path_idx"], -e["id"])
                    if key > best_key:
                        best_key = key
                        best_target = e
            if best_target is not None:
                tx, ty = PATH[best_target["path_idx"]]
                if splash > 0.0:
                    for e in self.enemies:
                        if e["hp"] <= 0:
                            continue
                        ex, ey = PATH[e["path_idx"]]
                        if math.hypot(ex - tx, ey - ty) <= splash + 1e-9:
                            e["hp"] -= dmg
                            if slow > 0:
                                e["slow_timer"] = max(e["slow_timer"], slow)
                else:
                    best_target["hp"] -= dmg
                    if slow > 0:
                        best_target["slow_timer"] = max(best_target["slow_timer"], slow)
                t["cd"] = cd - 1

        # Collect deaths and advance survivors
        surviving: list[dict[str, Any]] = []
        for e in self.enemies:
            if e["hp"] <= 0:
                self.gold += e["bounty"]
                self.kills += 1
                reward += 50.0 + e["bounty"] * 2.0
                continue
            if e["slow_timer"] > 0:
                e["slow_timer"] -= 1
                move_step = 0 if (self.tick % 2 == 1) else 1
            else:
                move_step = 1
            e["path_idx"] += move_step
            if e["path_idx"] >= len(PATH):
                dmg_base = 5 if e["kind"] == "boss" else (2 if e["kind"] in ("brute", "knight") else 1)
                self.base_hp = max(0, self.base_hp - dmg_base)
                self.leaks += 1
                reward -= 200.0
                continue
            surviving.append(e)
        self.enemies = surviving

        all_spawned = self.spawned_idx >= len(WAVE_SCHEDULE)
        if self.base_hp <= 0:
            self.done = True
            self.victory = False
        elif all_spawned and len(self.enemies) == 0:
            self.done = True
            self.victory = True
            reward += 1000.0
        elif self.tick >= MAX_TICKS:
            self.done = True
            self.victory = False

        return self._obs(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "victory": self.victory,
            "base_hp": self.base_hp,
            "gold": self.gold,
            "kills": self.kills,
            "leaks": self.leaks,
            "total_enemies": len(WAVE_SCHEDULE),
            "towers_built": len(self.towers),
            "invalid_actions": self.invalid_actions,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "tick": self.tick,
            "gold": self.gold,
            "base_hp": self.base_hp,
            "kills": self.kills,
            "leaks": self.leaks,
            "next_eid": self.next_eid,
            "spawned_idx": self.spawned_idx,
            "done": self.done,
            "victory": self.victory,
            "invalid_actions": self.invalid_actions,
            "towers": copy.deepcopy(self.towers),
            "enemies": copy.deepcopy(self.enemies),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = snap["seed"]
        self.tick = snap["tick"]
        self.gold = snap["gold"]
        self.base_hp = snap["base_hp"]
        self.kills = snap["kills"]
        self.leaks = snap["leaks"]
        self.next_eid = snap["next_eid"]
        self.spawned_idx = snap["spawned_idx"]
        self.done = snap["done"]
        self.victory = snap["victory"]
        self.invalid_actions = snap["invalid_actions"]
        self.towers = copy.deepcopy(snap["towers"])
        self.enemies = copy.deepcopy(snap["enemies"])

    def score(self) -> float:
        bonus = 1000 if self.victory else 0
        return float(self.base_hp * 250 + self.gold * 2 + self.kills * 50 + bonus - self.leaks * 200)


def run_single_archer_baseline(level_id: str = "lane-8x5-w4", seed: int = 0) -> tuple[list[str], dict[str, Any]]:
    """Naive baseline building one archer and waiting."""
    env = TowerDefenseMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    for t in range(MAX_TICKS):
        if env.done:
            break
        act = "BUILD:archer:1:2" if t == 0 else "NOOP"
        actions.append(act)
        env.step(act)
    return actions, {"strategy": "single_archer_baseline"}


def run_upgrade_timing_solver(level_id: str = "lane-8x5-w4", seed: int = 0) -> tuple[list[str], dict[str, Any]]:
    """Deterministic greedy coverage + upgrade timing planner minimizing leaks."""
    env = TowerDefenseMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    # High-coverage interior choke tiles touching many path segments
    plan: list[str] = [
        "BUILD:archer:3:2",   # covers left & mid bends (cost 40)
        "BUILD:frost:5:2",    # slows mid-right loop (cost 50)
        "BUILD:archer:1:2",   # early wave damage (cost 40)
        "UPGRADE:3:2",        # lvl 2 archer (cost 35)
        "BUILD:cannon:3:1",   # splash on top bends (cost 65)
        "UPGRADE:3:2",        # lvl 3 archer (cost 35)
        "UPGRADE:3:1",        # lvl 2 cannon (cost 50)
        "UPGRADE:5:2",        # lvl 2 frost (cost 40)
        "UPGRADE:1:2",        # lvl 2 archer (cost 35)
        "BUILD:cannon:5:3",   # exit choke splash (cost 65)
        "UPGRADE:3:1",        # lvl 3 cannon (cost 50)
        "UPGRADE:1:2",        # lvl 3 archer (cost 35)
    ]

    def _cost(act: str) -> int:
        parts = act.split(":")
        if parts[0] == "BUILD":
            return TOWER_SPECS[parts[1]]["cost"]
        if parts[0] == "UPGRADE":
            x, y = int(parts[1]), int(parts[2])
            t = env._find_tower(x, y)
            return TOWER_SPECS[t["kind"]]["upg_cost"] if t else 9999
        return 0

    actions: list[str] = []
    pi = 0
    for _ in range(MAX_TICKS):
        if env.done:
            break
        if pi < len(plan) and env.gold >= _cost(plan[pi]):
            act = plan[pi]
            pi += 1
        else:
            act = "NOOP"
        actions.append(act)
        env.step(act)
    return actions, {"strategy": "choke_coverage_upgrade_planner", "steps_executed": pi}
