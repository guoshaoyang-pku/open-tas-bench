"""Integration adapter stub for DDNet (ddnet/ddnet, .demo / FrameTee 50 Hz physics).

Setup notes:
  1. Clone ddnet/ddnet (or ddnet/ddnet-rs for pure Rust headless stepping).
  2. Build headless server or physics core with CMake (`-DCLIENT=OFF -DSERVER=ON`).
  3. Feed per-tick CNetObj_PlayerInput structs (direction, jump, hook, fire, target_x, target_y)
     at 50 Hz and hash serialized character positions/velocities + tick index.
  4. Cross-verify emitted `.demo` files with the official DDNet client demo player.
"""
from __future__ import annotations
from typing import Any
from harness.runner import BaseEnv


class DDNetAdapter(BaseEnv):
    game_id = "ddnet"
    tick_rate_hz = 50.0
    metric_label = "completion ticks (lower is better)"
    higher_is_better = False

    def __init__(self, binary_path: str | None = None) -> None:
        self.binary_path = binary_path

    def reset(self, seed: int = 0, level_id: str = "Tutorial") -> Any:
        raise NotImplementedError("Attach built DDNet headless binary / ddnet-rs FFI core.")

    def step(self, action: Any) -> tuple[Any, float, bool, dict[str, Any]]:
        raise NotImplementedError("Step 1 tick (20 ms) with CNetObj_PlayerInput.")

    def snapshot(self) -> Any:
        raise NotImplementedError("Serialize CCharacterCore + tick + game timer.")

    def restore(self, snap: Any) -> None:
        raise NotImplementedError("Restore CCharacterCore from snapshot bytes.")

    def score(self) -> float:
        raise NotImplementedError("Return finish tick count.")
