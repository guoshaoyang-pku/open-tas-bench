#!/usr/bin/env python3
"""Deterministic 5x5 Lights Out environment and exact GF(2) solver for open-tas-bench.

Action space:
    Integer cell index 0..24 (row = idx // 5, col = idx % 5).
    Pressing (r, c) toggles (r, c) and its orthogonal neighbors.
    Goal state: all 25 lights OFF (0).

Solvers:
    - run_naive_chase_lights: Single-pass greedy "chase the lights" (rows 0..3).
    - run_gf2_min_press_solver: Exact GF(2) Gaussian elimination over the 25x25 toggle
      matrix, enumerating all 2^k nullspace coset members to guarantee minimum presses.
"""
from __future__ import annotations

import datetime as dt
import json
import random
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from harness.runner import BaseEnv, get_commit_sha, verify_replay_double_run

SIZE = 5
N_CELLS = SIZE * SIZE

# Precompute toggle bitmask for each press index 0..24
TOGGLE_MASKS: list[int] = [0] * N_CELLS
for _idx in range(N_CELLS):
    _r, _c = divmod(_idx, SIZE)
    _mask = 1 << _idx
    for _dr, _dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        _nr, _nc = _r + _dr, _c + _dc
        if 0 <= _nr < SIZE and 0 <= _nc < SIZE:
            _mask |= 1 << (_nr * SIZE + _nc)
    TOGGLE_MASKS[_idx] = _mask


def board_to_mask(board: list[int] | tuple[int, ...]) -> int:
    m = 0
    for i, v in enumerate(board):
        if v:
            m |= 1 << i
    return m


def mask_to_board(mask: int) -> list[int]:
    return [(mask >> i) & 1 for i in range(N_CELLS)]


def generate_board(seed: int = 0, level_id: str = "standard-5x5") -> tuple[list[int], list[int]]:
    """Generate a guaranteed-solvable 5x5 Lights Out board by applying seeded presses.

    Returns (initial_board, generating_presses).
    """
    rng = random.Random(seed)
    if level_id == "sparse-10":
        presses = sorted(rng.sample(range(N_CELLS), 10))
    elif level_id == "dense-18":
        presses = sorted(rng.sample(range(N_CELLS), 18))
    else:
        presses = [i for i in range(N_CELLS) if rng.getrandbits(1)]
        if not presses:
            presses = [0, 6, 12, 18, 24]

    mask = 0
    for p in presses:
        mask ^= TOGGLE_MASKS[p]
    return mask_to_board(mask), presses


def gf2_min_press_solve(board_mask: int) -> tuple[list[int] | None, dict[str, Any]]:
    """Exact GF(2) Gaussian elimination minimizing Hamming weight of press vector.

    Since the toggle matrix A is symmetric, row i of [A | b] has bit j set iff
    pressing j toggles cell i, which is equivalent to TOGGLE_MASKS[i] (since
    j in N[i] <=> i in N[j]).
    """
    n = N_CELLS
    # Augmented matrix rows: lower n bits = coefficients, bit n = target RHS
    rows: list[int] = [TOGGLE_MASKS[i] | (((board_mask >> i) & 1) << n) for i in range(n)]

    pivot_cols: list[int] = []
    pivot_row_for_col: dict[int, int] = {}
    r = 0
    for col in range(n):
        pivot = -1
        for i in range(r, n):
            if (rows[i] >> col) & 1:
                pivot = i
                break
        if pivot == -1:
            continue
        rows[r], rows[pivot] = rows[pivot], rows[r]
        pivot_val = rows[r]
        for i in range(n):
            if i != r and ((rows[i] >> col) & 1):
                rows[i] ^= pivot_val
        pivot_cols.append(col)
        pivot_row_for_col[col] = r
        r += 1

    # Check consistency: 0 = 1 row means unsolvable
    for i in range(r, n):
        if (rows[i] >> n) & 1:
            return None, {
                "matrix_rank": r,
                "nullspace_dim": n - r,
                "solvable": False,
            }

    free_cols = [c for c in range(n) if c not in pivot_row_for_col]

    # Particular solution (free variables = 0)
    x0 = 0
    for col, prow in pivot_row_for_col.items():
        if (rows[prow] >> n) & 1:
            x0 |= 1 << col

    # Nullspace basis vectors
    null_basis: list[int] = []
    for fcol in free_cols:
        vec = 1 << fcol
        for pcol, prow in pivot_row_for_col.items():
            if (rows[prow] >> fcol) & 1:
                vec |= 1 << pcol
        null_basis.append(vec)

    # Enumerate all 2^k coset members to guarantee strictly minimum Hamming weight
    k = len(null_basis)
    best_x = x0
    best_weight = x0.bit_count()
    n_candidates = 1 << k
    for combo in range(1, n_candidates):
        cand = x0
        for j in range(k):
            if (combo >> j) & 1:
                cand ^= null_basis[j]
        w = cand.bit_count()
        if w < best_weight:
            best_weight = w
            best_x = cand

    actions = [i for i in range(n) if (best_x >> i) & 1]
    return actions, {
        "matrix_rank": r,
        "nullspace_dim": k,
        "candidates_checked": n_candidates,
        "solvable": True,
        "min_presses": best_weight,
    }


class EnvLightsOut(BaseEnv):
    """Deterministic 5x5 Lights Out environment."""

    game_id = "lights_out"
    tick_rate_hz = 1.0
    metric_label = "Presses (lower is better)"
    higher_is_better = False

    def __init__(self) -> None:
        self.mask: int = 0
        self.presses: int = 0
        self.done: bool = True
        self.level_id: str = "standard-5x5"
        self.seed: int = 0

    def reset(self, seed: int = 0, level_id: str = "standard-5x5") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id
        board, _ = generate_board(self.seed, self.level_id)
        self.mask = board_to_mask(board)
        self.presses = 0
        self.done = self.mask == 0
        return self._obs()

    def legal_actions(self) -> list[int]:
        return list(range(N_CELLS))

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self._obs(), 0.0, True, self._info()
        idx = int(action)
        if not (0 <= idx < N_CELLS):
            raise ValueError(f"Invalid action {action!r}; expected integer 0..{N_CELLS - 1}")
        self.mask ^= TOGGLE_MASKS[idx]
        self.presses += 1
        self.done = self.mask == 0
        reward = 100.0 if self.done else -1.0
        return self._obs(), reward, self.done, self._info()

    def snapshot(self) -> dict[str, Any]:
        return {
            "board": mask_to_board(self.mask),
            "presses": self.presses,
            "done": self.done,
            "level_id": self.level_id,
            "seed": self.seed,
        }

    def restore(self, snap: dict[str, Any]) -> None:
        self.mask = board_to_mask(snap["board"])
        self.presses = int(snap["presses"])
        self.done = bool(snap["done"])
        self.level_id = str(snap["level_id"])
        self.seed = int(snap["seed"])

    def score(self) -> float:
        return float(self.presses)

    def render_ascii(self) -> str:
        board = mask_to_board(self.mask)
        lines: list[str] = []
        for r in range(SIZE):
            lines.append(" ".join("#" if v else "." for v in board[r * SIZE : (r + 1) * SIZE]))
        return "\n".join(lines)

    def _obs(self) -> dict[str, Any]:
        return {"board": tuple(mask_to_board(self.mask)), "presses": self.presses}

    def _info(self) -> dict[str, Any]:
        return {
            "solved": self.mask == 0,
            "lights_on": self.mask.bit_count(),
        }


def run_naive_chase_lights(
    level_id: str = "standard-5x5", seed: int = 42
) -> tuple[list[int], dict[str, Any]]:
    """Single-pass greedy 'chase the lights' baseline across rows 0..3."""
    env = EnvLightsOut()
    env.reset(seed=seed, level_id=level_id)
    initial_lights_on = env.mask.bit_count()

    actions: list[int] = []
    for r in range(SIZE - 1):
        for c in range(SIZE):
            if env.done:
                break
            idx = r * SIZE + c
            if (env.mask >> idx) & 1:
                press = (r + 1) * SIZE + c
                env.step(press)
                actions.append(press)

    return actions, {
        "solver": "naive_chase_lights",
        "solved": env.done,
        "initial_lights_on": initial_lights_on,
        "final_lights_on": env.mask.bit_count(),
    }


def run_gf2_min_press_solver(
    level_id: str = "standard-5x5", seed: int = 42
) -> tuple[list[int], dict[str, Any]]:
    """Exact GF(2) Gaussian elimination solver minimizing total presses."""
    env = EnvLightsOut()
    env.reset(seed=seed, level_id=level_id)
    initial_mask = env.mask
    initial_lights_on = initial_mask.bit_count()

    t0 = time.perf_counter()
    sol, meta = gf2_min_press_solve(initial_mask)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    if sol is None:
        return [], {
            "solver": "gf2_gaussian_elimination_min_press",
            "solved": False,
            "initial_lights_on": initial_lights_on,
            "elapsed_ms": elapsed_ms,
            **meta,
        }

    return sol, {
        "solver": "gf2_gaussian_elimination_min_press",
        "solved": True,
        "initial_lights_on": initial_lights_on,
        "elapsed_ms": elapsed_ms,
        **meta,
    }


def _save_verified_runs(seed: int = 42, level_id: str = "standard-5x5") -> int:
    runs_dir = ROOT / "submissions" / "runs"
    runs_dir.mkdir(parents=True, exist_ok=True)
    commit_sha = get_commit_sha()
    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()

    suites = [
        (
            "naive_chase_lights",
            "baseline",
            run_naive_chase_lights,
            "Single-pass greedy 'chase the lights' baseline across rows 0..3.",
        ),
        (
            "gf2_min_press",
            "solver",
            run_gf2_min_press_solver,
            "Exact GF(2) Gaussian elimination over 25x25 toggle matrix with full nullspace weight minimization.",
        ),
    ]

    for agent_id, tier, fn, notes in suites:
        actions, extra = fn(level_id=level_id, seed=seed)
        env = EnvLightsOut()
        env.reset(seed=seed, level_id=level_id)
        done = False
        steps = 0
        last_info: dict[str, Any] = {}
        for act in actions:
            if done:
                break
            _, _, done, last_info = env.step(act)
            steps += 1

        replay = {
            "schema_version": "1.0",
            "game_id": EnvLightsOut.game_id,
            "commit_sha": commit_sha,
            "level_id": level_id,
            "rng_seed": seed,
            "tick_rate_hz": EnvLightsOut.tick_rate_hz,
            "actions": actions,
            "final_score": env.score(),
            "frames_or_moves": steps,
            "metric_label": EnvLightsOut.metric_label,
            "higher_is_better": EnvLightsOut.higher_is_better,
            "determinism_hash": env.state_hash(),
            "agent_id": agent_id,
            "agent_tier": tier,
            "verified_at": now_iso,
            "verified_double_run": False,
            "notes": notes,
            "extra": {**last_info, **extra},
        }
        ok, msg = verify_replay_double_run(EnvLightsOut, replay)
        if not ok:
            print(f"[FAIL] lights_out / {agent_id}: {msg}", file=sys.stderr)
            return 1
        replay["verified_double_run"] = True

        out_name = f"lights_out__{level_id}__{agent_id}.json"
        out_path = runs_dir / out_name
        out_path.write_text(json.dumps(replay, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[VERIFIED] {out_path} -> {msg} | solved={replay['extra'].get('solved')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(_save_verified_runs())
