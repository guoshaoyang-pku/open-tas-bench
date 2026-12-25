"""Deterministic 4-key rhythm chart timing puzzle (Batch K).

Pure stdlib Python. Exact tick hit windows at 120 Hz:
  - PERFECT (|dt| <= 1): 300 pts
  - GREAT   (|dt| <= 3): 200 pts
  - GOOD    (|dt| <= 5): 100 pts
  - MISS    (past +5 or ghost tap): 0 pts, resets combo
Action per tick: integer bitmask 0..15 (bit i = lane i edge-press).
"""
from __future__ import annotations

import copy
from typing import Any

from harness.runner import BaseEnv

WIN_PERFECT = 1
WIN_GREAT = 3
WIN_GOOD = 5
PTS_PERFECT = 300
PTS_GREAT = 200
PTS_GOOD = 100
COMBO_BONUS_CAP = 50
COMBO_BONUS_MULT = 5


def _build_chart(level_id: str) -> tuple[list[dict[str, Any]], int]:
    """Deterministic 4-key chart with stairs, jacks, streams, and chords."""
    notes: list[dict[str, Any]] = []
    nid = 1
    tick = 16

    def add(t: int, lane: int) -> None:
        nonlocal nid
        notes.append({"id": nid, "tick": t, "lane": lane, "hit": False, "judgment": None})
        nid += 1

    # Section 1: Quarter-note warm-up (16 notes)
    for i in range(16):
        add(tick, i % 4)
        tick += 12

    # Section 2: Ascending/descending stairs (16 notes)
    stair = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 3, 2, 1, 0, 1, 2]
    for lane in stair:
        add(tick, lane)
        tick += 8

    # Section 3: Jumps / chords (8 chords = 16 notes)
    chords = [(0, 3), (1, 2), (0, 2), (1, 3), (0, 1), (2, 3), (0, 3), (1, 2)]
    for a, b in chords:
        add(tick, a)
        add(tick, b)
        tick += 12

    # Section 4: Fast 16th stream (24 notes)
    stream = [0, 2, 1, 3, 0, 1, 2, 3, 2, 0, 3, 1, 0, 2, 3, 1, 2, 3, 1, 0, 1, 2, 0, 3]
    for lane in stream:
        add(tick, lane)
        tick += 6

    # Section 5: Finale jacks & triple chord (11 notes)
    for lane in (0, 0, 2, 2, 1, 1, 3, 3):
        add(tick, lane)
        tick += 7
    for lane in (0, 1, 3):
        add(tick, lane)
    tick += 12

    total_ticks = tick + WIN_GOOD + 4
    notes.sort(key=lambda n: (n["tick"], n["lane"]))
    return notes, total_ticks


class Rhythm4KEnv(BaseEnv):
    game_id = "rhythm_4k"
    tick_rate_hz = 120.0
    metric_label = "rhythm_score"
    higher_is_better = True

    def __init__(self) -> None:
        self.reset()

    def reset(self, seed: int = 0, level_id: str = "chart-4k-140bpm") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        self.tick = 0
        self.notes, self.max_ticks = _build_chart(level_id)
        self.score_pts = 0
        self.combo = 0
        self.max_combo = 0
        self.perfect = 0
        self.great = 0
        self.good = 0
        self.miss = 0
        self.ghost_taps = 0
        self.done = False
        return self._obs()

    def _obs(self) -> dict[str, Any]:
        upcoming = [
            (n["tick"] - self.tick, n["lane"])
            for n in self.notes
            if (not n["hit"]) and -WIN_GOOD <= (n["tick"] - self.tick) <= 40
        ]
        return {
            "tick": self.tick,
            "score": self.score_pts,
            "combo": self.combo,
            "upcoming": upcoming[:12],
        }

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()

        mask = int(action) & 0x0F
        reward = 0.0

        # Resolve lane presses against closest unhit note within hit window
        for lane in range(4):
            if not (mask & (1 << lane)):
                continue
            best_note = None
            best_abs = WIN_GOOD + 1
            for n in self.notes:
                if n["hit"] or n["lane"] != lane:
                    continue
                dt = abs(n["tick"] - self.tick)
                if dt <= WIN_GOOD and dt < best_abs:
                    best_abs = dt
                    best_note = n
            if best_note is None:
                self.ghost_taps += 1
                self.combo = 0
                reward -= 25.0
                self.score_pts = max(0, self.score_pts - 25)
                continue

            best_note["hit"] = True
            if best_abs <= WIN_PERFECT:
                base = PTS_PERFECT
                best_note["judgment"] = "PERFECT"
                self.perfect += 1
            elif best_abs <= WIN_GREAT:
                base = PTS_GREAT
                best_note["judgment"] = "GREAT"
                self.great += 1
            else:
                base = PTS_GOOD
                best_note["judgment"] = "GOOD"
                self.good += 1
            self.combo += 1
            if self.combo > self.max_combo:
                self.max_combo = self.combo
            gain = base + min(self.combo, COMBO_BONUS_CAP) * COMBO_BONUS_MULT
            self.score_pts += gain
            reward += float(gain)

        # Auto-miss notes that passed beyond +WIN_GOOD
        for n in self.notes:
            if (not n["hit"]) and (self.tick - n["tick"]) >= WIN_GOOD:
                n["hit"] = True
                n["judgment"] = "MISS"
                self.miss += 1
                self.combo = 0
                reward -= 10.0

        self.tick += 1
        if self.tick >= self.max_ticks or all(n["hit"] for n in self.notes):
            self.done = True

        return self._obs(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        total = len(self.notes)
        weighted = self.perfect * 1.0 + self.great * 0.6667 + self.good * 0.3333
        acc = round((weighted / total) * 100.0, 2) if total else 0.0
        return {
            "total_notes": total,
            "perfect": self.perfect,
            "great": self.great,
            "good": self.good,
            "miss": self.miss,
            "ghost_taps": self.ghost_taps,
            "max_combo": self.max_combo,
            "accuracy_pct": acc,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "seed": self.seed,
            "tick": self.tick,
            "score_pts": self.score_pts,
            "combo": self.combo,
            "max_combo": self.max_combo,
            "perfect": self.perfect,
            "great": self.great,
            "good": self.good,
            "miss": self.miss,
            "ghost_taps": self.ghost_taps,
            "done": self.done,
            "notes": copy.deepcopy(self.notes),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.level_id = snap["level_id"]
        self.seed = snap["seed"]
        self.tick = snap["tick"]
        self.score_pts = snap["score_pts"]
        self.combo = snap["combo"]
        self.max_combo = snap["max_combo"]
        self.perfect = snap["perfect"]
        self.great = snap["great"]
        self.good = snap["good"]
        self.miss = snap["miss"]
        self.ghost_taps = snap["ghost_taps"]
        self.done = snap["done"]
        self.notes = copy.deepcopy(snap["notes"])

    def score(self) -> float:
        return float(self.score_pts)


def run_late_tap_baseline(level_id: str = "chart-4k-140bpm", seed: int = 0) -> tuple[list[int], dict[str, Any]]:
    """Reactive baseline hitting notes 3 ticks late and dropping extra chord notes."""
    env = Rhythm4KEnv()
    env.reset(seed=seed, level_id=level_id)
    actions = [0] * env.max_ticks
    by_tick: dict[int, list[int]] = {}
    for n in env.notes:
        by_tick.setdefault(n["tick"], []).append(n["lane"])

    for t, lanes in sorted(by_tick.items()):
        # Drop second+ chord lanes and react 3 ticks late (GREAT window)
        target_t = t + 3
        if target_t < env.max_ticks:
            actions[target_t] |= 1 << lanes[0]
    return actions, {"strategy": "reactive_late_single_lane"}


def run_exact_tick_solver(level_id: str = "chart-4k-140bpm", seed: int = 0) -> tuple[list[int], dict[str, Any]]:
    """Chart-aware exact tick solver composing full bitmasks for chords."""
    env = Rhythm4KEnv()
    env.reset(seed=seed, level_id=level_id)
    actions = [0] * env.max_ticks
    for n in env.notes:
        if 0 <= n["tick"] < env.max_ticks:
            actions[n["tick"]] |= 1 << n["lane"]
    return actions, {"strategy": "exact_tick_bitmask_full_combo"}
