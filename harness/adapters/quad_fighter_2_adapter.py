"""Integration adapter stub for Quad-Fighter-2 (ValorZard/Quad-Fighter-2, GGRS rollback).

Setup notes:
  1. Clone ValorZard/Quad-Fighter-2 (MIT, Rust/Macroquad).
  2. Use its GGRS-compatible rollback frame state interface to save/restore cleanly
     without rendering a GPU window.
  3. Feed per-frame 2-player controller bitmasks and score fastest KO / remaining HP.
"""
from __future__ import annotations
from typing import Any
from harness.runner import BaseEnv


class QuadFighter2Adapter(BaseEnv):
    game_id = "quad-fighter-2"
    tick_rate_hz = 60.0
    metric_label = "frames to KO (lower is better)"
    higher_is_better = False

    def __init__(self, binary_path: str | None = None) -> None:
        self.binary_path = binary_path

    def reset(self, seed: int = 0, level_id: str = "arcade-p1") -> Any:
        raise NotImplementedError("Attach built Quad-Fighter-2 headless rollback library.")

    def step(self, action: Any) -> tuple[Any, float, bool, dict[str, Any]]:
        raise NotImplementedError("Advance 1 GGRS frame with player input bitmask.")

    def snapshot(self) -> Any:
        raise NotImplementedError("Dump rollback game state buffer.")

    def restore(self, snap: Any) -> None:
        raise NotImplementedError("Load rollback game state buffer.")

    def score(self) -> float:
        raise NotImplementedError("Return frame count on opponent KO.")
