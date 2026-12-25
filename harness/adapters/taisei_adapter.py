"""Integration adapter stub for Taisei Project (taisei-project/taisei, .tsr replay).

Setup notes:
  1. Build taisei-project/taisei with Meson (`-Ddeveloper_mode=true`) for headless replay verification.
  2. Taisei uses a fixed-timestep deterministic PRNG replay format (`.tsr`).
  3. Feed per-frame action bitmask (directions, shot, focus, bomb) and invoke native replay
     verification mode to confirm final score, lives, and clear frame count.
"""
from __future__ import annotations
from typing import Any
from harness.runner import BaseEnv


class TaiseiAdapter(BaseEnv):
    game_id = "taisei"
    tick_rate_hz = 60.0
    metric_label = "score (higher is better)"
    higher_is_better = True

    def __init__(self, binary_path: str | None = None) -> None:
        self.binary_path = binary_path

    def reset(self, seed: int = 0, level_id: str = "stage1-lunatic") -> Any:
        raise NotImplementedError("Attach built Taisei headless verifier / library.")

    def step(self, action: Any) -> tuple[Any, float, bool, dict[str, Any]]:
        raise NotImplementedError("Advance 1 60Hz logic frame.")

    def snapshot(self) -> Any:
        raise NotImplementedError("Serialize bullet/player/PRNG state.")

    def restore(self, snap: Any) -> None:
        raise NotImplementedError("Restore serialized state.")

    def score(self) -> float:
        raise NotImplementedError("Return final run score.")
