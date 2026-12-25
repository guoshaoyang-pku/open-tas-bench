"""Integration adapter stub for Ninja Game (tombackert/ninja-game, TrainingEnv).

Setup notes:
  1. Clone tombackert/ninja-game (MIT license, zero external assets).
  2. Expose/wrap its self-contained TrainingEnv fixed-dt loop via IPC/FFI or Python bindings.
  3. Record per-frame bitmask actions (left, right, jump) and verify final frame count
     with double-run determinism hashing on player (x, y, vx, vy, collected_gold).
"""
from __future__ import annotations
from typing import Any
from harness.runner import BaseEnv


class NinjaGameAdapter(BaseEnv):
    game_id = "ninja-game"
    tick_rate_hz = 60.0
    metric_label = "frames to clear (lower is better)"
    higher_is_better = False

    def __init__(self, binary_path: str | None = None) -> None:
        self.binary_path = binary_path

    def reset(self, seed: int = 0, level_id: str = "level-01") -> Any:
        raise NotImplementedError("Attach built Ninja Game TrainingEnv binary.")

    def step(self, action: Any) -> tuple[Any, float, bool, dict[str, Any]]:
        raise NotImplementedError("Step 1 fixed frame with bitmask input.")

    def snapshot(self) -> Any:
        raise NotImplementedError("Serialize player kinematics + level entity state.")

    def restore(self, snap: Any) -> None:
        raise NotImplementedError("Restore serialized physics snapshot.")

    def score(self) -> float:
        raise NotImplementedError("Return frame count on exit reached.")
