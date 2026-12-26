#!/usr/bin/env python3
"""open-tas-bench adapter for qqpann/Mancala (commit 3e12b8330515, MIT).

Imports and executes unmodified upstream MancalaState and agents (MaxAgent,
MiniMaxAgent, NegaScoutAgent, RandomAgent) via lightweight stdlib-only shims
for optional `gym` and `numpy` imports plus package namespace shims to avoid
pulling in optional `torch`/`pandas` dependencies from upstream __init__.py.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import random
import socket
import sys
import time
import types
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

GAME_ID = "ext_py_qqpann_mancala"
UPSTREAM_REPO = "qqpann/Mancala"
COMMIT_SHA = "3e12b8330515f067ae4e758d1ac5c72df5320e99"
LICENSE = "MIT"
METRIC_LABEL = "mancala_score_margin (agent_stones - opp_stones; win>0, draw=0, loss<0)"
MAX_PLIES = 200


class _MiniArray(list):
    """Minimal stdlib ndarray shim supporting shape, copy, and slicing."""

    def __init__(self, iterable=(), dtype=int):
        super().__init__(dtype(x) for x in iterable)
        self.dtype = dtype

    @property
    def shape(self) -> Tuple[int, ...]:
        return (len(self),)

    def copy(self) -> "_MiniArray":
        return _MiniArray(self, dtype=self.dtype)

    def __getitem__(self, idx):
        res = super().__getitem__(idx)
        if isinstance(idx, slice):
            return _MiniArray(res, dtype=self.dtype)
        return res


def _install_shims(upstream_root: Path) -> None:
    """Install minimal stdlib shims for gym, numpy, and upstream packages."""
    if "numpy" not in sys.modules:
        np_mod = types.ModuleType("numpy")
        np_mod.ndarray = _MiniArray
        np_mod.int32 = int
        np_mod.float16 = float
        np_mod.zeros = lambda shape, dtype=int: _MiniArray(
            [0] * (shape[0] if isinstance(shape, (tuple, list)) else int(shape)),
            dtype=dtype,
        )

        def _concatenate(seq, axis=0):
            out = []
            for item in seq:
                out.extend(item)
            return _MiniArray(out, dtype=int)

        np_mod.concatenate = _concatenate
        sys.modules["numpy"] = np_mod

    if "gym" not in sys.modules:
        gym_mod = types.ModuleType("gym")

        class _Env:
            pass

        class _Space:
            def __init__(self, *args, **kwargs):
                pass

        gym_spaces = types.ModuleType("gym.spaces")
        gym_spaces.Discrete = _Space
        gym_spaces.Dict = _Space
        gym_spaces.Box = _Space

        gym_error = types.ModuleType("gym.error")
        gym_utils = types.ModuleType("gym.utils")
        gym_seeding = types.ModuleType("gym.utils.seeding")
        gym_seeding.np_random = lambda seed=None: (random.Random(seed), seed)
        gym_utils.seeding = gym_seeding

        gym_mod.Env = _Env
        gym_mod.error = gym_error
        gym_mod.spaces = gym_spaces
        gym_mod.utils = gym_utils

        sys.modules["gym"] = gym_mod
        sys.modules["gym.spaces"] = gym_spaces
        sys.modules["gym.error"] = gym_error
        sys.modules["gym.utils"] = gym_utils
        sys.modules["gym.utils.seeding"] = gym_seeding

    mancala_dir = upstream_root / "mancala"
    if "mancala" not in sys.modules:
        pkg = types.ModuleType("mancala")
        pkg.__path__ = [str(mancala_dir)]
        sys.modules["mancala"] = pkg

    if "mancala.state" not in sys.modules:
        state_pkg = types.ModuleType("mancala.state")
        state_pkg.__path__ = [str(mancala_dir / "state")]
        sys.modules["mancala.state"] = state_pkg

    if "mancala.agents" not in sys.modules:
        agents_pkg = types.ModuleType("mancala.agents")
        agents_pkg.__path__ = [str(mancala_dir / "agents")]
        # Stub init_agent needed by top-level import in mancala/mancala.py
        agents_pkg.init_agent = lambda *args, **kwargs: None
        sys.modules["mancala.agents"] = agents_pkg
        from mancala.agents.base import BaseAgent  # noqa: E402

        agents_pkg.BaseAgent = BaseAgent


def _sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def _final_stone_scores(state) -> Tuple[int, int]:
    """Compute final Kalah scores including remaining-side sweep at game over."""
    p0_actions = state.filter_available_actions(list(state._player0_field_range))
    p1_actions = state.filter_available_actions(list(state._player1_field_range))
    p0_pts = int(state.board[state._player0_point_index])
    p1_pts = int(state.board[state._player1_point_index])
    if len(p0_actions) == 0:
        p1_pts += sum(int(state.board[i]) for i in p1_actions)
    if len(p1_actions) == 0:
        p0_pts += sum(int(state.board[i]) for i in p0_actions)
    return p0_pts, p1_pts


# 8 deterministic scenarios (seed, opening plies, agent_player, tier)
SCENARIOS = [
    {"id": "kalah_s01_open_p0", "rng_seed": 1001, "opening_plies": 0, "agent_player": 0, "tier": "opening"},
    {"id": "kalah_s02_open_p1", "rng_seed": 1002, "opening_plies": 0, "agent_player": 1, "tier": "opening"},
    {"id": "kalah_s03_early2_p0", "rng_seed": 1003, "opening_plies": 2, "agent_player": 0, "tier": "early"},
    {"id": "kalah_s04_early2_p1", "rng_seed": 1004, "opening_plies": 2, "agent_player": 1, "tier": "early"},
    {"id": "kalah_s05_mid4_p0", "rng_seed": 1005, "opening_plies": 4, "agent_player": 0, "tier": "midgame"},
    {"id": "kalah_s06_mid4_p1", "rng_seed": 1006, "opening_plies": 4, "agent_player": 1, "tier": "midgame"},
    {"id": "kalah_s07_mid6_p0", "rng_seed": 1007, "opening_plies": 6, "agent_player": 0, "tier": "midgame"},
    {"id": "kalah_s08_mid6_p1", "rng_seed": 1008, "opening_plies": 6, "agent_player": 1, "tier": "midgame"},
]


def _build_initial_state(MancalaState, scenario: Dict[str, Any]) -> Tuple[Any, List[Dict[str, Any]]]:
    """Create a legal reachable MancalaState via deterministic opening moves."""
    rng = random.Random(scenario["rng_seed"])
    state = MancalaState()
    opening_trace: List[Dict[str, Any]] = []
    for i in range(scenario["opening_plies"]):
        if state._done:
            break
        legal = state.legal_actions(state.turn)
        if legal is None:
            act = None
        else:
            act = rng.choice(legal)
        opening_trace.append({"i": i, "player": int(state.turn), "action": act, "opening": True})
        state.proceed_action(act)
    return state, opening_trace


def _make_agent(kind: str, player_id: int, seed: int, depth: int):
    from mancala.agents.max import MaxAgent
    from mancala.agents.minimax import MiniMaxAgent
    from mancala.agents.negascout import NegaScoutAgent
    from mancala.agents.random import RandomAgent

    if kind == "random":
        return RandomAgent(id=player_id, deterministic=False, seed=seed)
    if kind == "max":
        return MaxAgent(id=player_id, deterministic=False, seed=seed)
    if kind == "minimax":
        agent = MiniMaxAgent(id=player_id, depth=depth)
        agent._seed = seed
        return agent
    if kind == "negascout":
        agent = NegaScoutAgent(id=player_id, depth=depth)
        agent._seed = seed
        return agent
    raise ValueError(f"Unknown agent kind: {kind}")


def _run_episode(
    scenario: Dict[str, Any],
    policy_name: str,
    agent_kind: str,
    agent_depth: int,
    opp_kind: str,
    opp_depth: int,
) -> Dict[str, Any]:
    from mancala.mancala import MancalaState

    seed = scenario["rng_seed"]
    agent_player = scenario["agent_player"]
    opp_player = 1 - agent_player

    # Deterministic global RNG seed so upstream random.choice tie-breaks reproduce exactly
    random.seed(seed * 97 + (1 if policy_name == "tas_solver" else 0))

    state, opening_trace = _build_initial_state(MancalaState, scenario)
    agent = _make_agent(agent_kind, agent_player, seed, agent_depth)
    opp = _make_agent(opp_kind, opp_player, seed + 500, opp_depth)

    players = {agent_player: agent, opp_player: opp}
    actions: List[Dict[str, Any]] = []
    ply = 0
    agent_moves = 0
    opp_moves = 0

    while not state._done and ply < MAX_PLIES:
        turn = int(state.turn)
        actor = players[turn]
        legal = state.legal_actions(turn)
        if legal is None:
            act = None
        else:
            act = actor.policy(state.clone())
            if act is not None:
                act = int(act)
        if turn == agent_player:
            agent_moves += 1
        else:
            opp_moves += 1

        state.proceed_action(act)
        p0_s, p1_s = [int(x) for x in state.scores]
        actions.append(
            {
                "i": ply,
                "player": turn,
                "action": act,
                "is_skip": act is None,
                "p0_score": p0_s,
                "p1_score": p1_s,
            }
        )
        ply += 1

    if state._done:
        termination_reason = "game_over"
        p0_final, p1_final = _final_stone_scores(state)
        agent_final = p0_final if agent_player == 0 else p1_final
        opp_final = p1_final if agent_player == 0 else p0_final
        if agent_final > opp_final:
            outcome = "win"
        elif agent_final < opp_final:
            outcome = "loss"
        else:
            outcome = "draw"
    else:
        termination_reason = "budget_exceeded"
        p0_final, p1_final = [int(x) for x in state.scores]
        agent_final = p0_final if agent_player == 0 else p1_final
        opp_final = p1_final if agent_player == 0 else p0_final
        outcome = "budget_exceeded"

    final_board = [int(x) for x in state.board]
    margin = int(agent_final - opp_final)
    solved = outcome == "win"

    state_payload = {
        "final_board": final_board,
        "p0_final": p0_final,
        "p1_final": p1_final,
        "outcome": outcome,
        "termination_reason": termination_reason,
        "plies": ply,
    }
    actions_sha256 = _sha256_json(actions)
    state_sha256 = _sha256_json(state_payload)
    determinism_hash = _sha256_json(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": f"{scenario['id']}_{policy_name}",
            "rng_seed": seed,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        }
    )

    return {
        "opening_trace": opening_trace,
        "actions": actions,
        "final_board": final_board,
        "p0_final": p0_final,
        "p1_final": p1_final,
        "agent_final": agent_final,
        "opp_final": opp_final,
        "margin": margin,
        "outcome": outcome,
        "termination_reason": termination_reason,
        "solved": solved,
        "plies": ply,
        "agent_moves": agent_moves,
        "opp_moves": opp_moves,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "determinism_hash": determinism_hash,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run qqpann/Mancala open-tas-bench adapter")
    parser.add_argument(
        "--upstream-root",
        type=Path,
        default=Path(__file__).resolve().parent / "upstream",
        help="Path containing upstream mancala/ directory",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        required=True,
        help="Directory to write replay JSON files",
    )
    parser.add_argument(
        "--summary-path",
        type=Path,
        default=None,
        help="Optional path to write summary.json",
    )
    parser.add_argument("--baseline-kind", default="max", choices=["random", "max"])
    parser.add_argument("--tas-kind", default="minimax", choices=["minimax", "negascout"])
    parser.add_argument("--tas-depth", type=int, default=4)
    parser.add_argument("--opp-kind", default="minimax", choices=["random", "max", "minimax"])
    parser.add_argument("--opp-depth", type=int, default=2)
    args = parser.parse_args()

    upstream_root = args.upstream_root.resolve()
    sys.path.insert(0, str(upstream_root))
    _install_shims(upstream_root)

    args.output_dir.mkdir(parents=True, exist_ok=True)
    host = socket.gethostname()

    policies = [
        {
            "policy_name": "baseline",
            "agent_id": f"baseline_{args.baseline_kind}",
            "agent_kind": args.baseline_kind,
            "agent_depth": 1,
        },
        {
            "policy_name": "tas_solver",
            "agent_id": f"tas_{args.tas_kind}_depth{args.tas_depth}",
            "agent_kind": args.tas_kind,
            "agent_depth": args.tas_depth,
        },
    ]

    summary_runs = []
    counts = {
        "baseline": {"win": 0, "draw": 0, "loss": 0, "budget_exceeded": 0},
        "tas_solver": {"win": 0, "draw": 0, "loss": 0, "budget_exceeded": 0},
    }
    all_matched = True

    for scenario in SCENARIOS:
        for pol in policies:
            t0 = time.perf_counter()
            r1 = _run_episode(
                scenario,
                pol["policy_name"],
                pol["agent_kind"],
                pol["agent_depth"],
                args.opp_kind,
                args.opp_depth,
            )
            t1 = time.perf_counter()
            r2 = _run_episode(
                scenario,
                pol["policy_name"],
                pol["agent_kind"],
                pol["agent_depth"],
                args.opp_kind,
                args.opp_depth,
            )
            t2 = time.perf_counter()

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            st_match = r1["state_sha256"] == r2["state_sha256"]
            matched = det_match and act_match and st_match
            if not matched:
                all_matched = False

            level_id = f"{scenario['id']}_{pol['policy_name']}"
            filename = f"{GAME_ID}_{level_id}.json"
            out_path = args.output_dir / filename

            run1_ms = round((t1 - t0) * 1000.0, 3)
            run2_ms = round((t2 - t1) * 1000.0, 3)
            double_ms = round((t2 - t0) * 1000.0, 3)

            replay = {
                "schema_version": "1.0",
                "game_id": GAME_ID,
                "commit_sha": COMMIT_SHA,
                "level_id": level_id,
                "rng_seed": scenario["rng_seed"],
                "tick_rate_hz": 0,
                "actions": r1["actions"],
                "final_score": r1["margin"],
                "frames_or_moves": r1["plies"],
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": pol["agent_id"],
                "verified_at": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
                "verified_double_run": matched,
                "solved": r1["solved"],
                "is_cleared": r1["solved"],
                "notes": (
                    f"{scenario['id']} ({scenario['tier']}, agent=P{scenario['agent_player']}, "
                    f"opening={scenario['opening_plies']}) {pol['policy_name']}: "
                    f"{r1['outcome']} ({r1['agent_final']}-{r1['opp_final']}, margin={r1['margin']:+d}) "
                    f"in {r1['plies']} plies vs {args.opp_kind}_depth{args.opp_depth}. "
                    f"Double-run verified on {host}."
                ),
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_commit": COMMIT_SHA,
                    "license": LICENSE,
                    "shim_notes": "stdlib shims for optional gym/numpy and package __init__ (no upstream logic modified)",
                    "scenario_id": scenario["id"],
                    "difficulty_tier": scenario["tier"],
                    "opening_plies": scenario["opening_plies"],
                    "opening_trace": r1["opening_trace"],
                    "policy": pol["policy_name"],
                    "agent_kind": pol["agent_kind"],
                    "agent_player": scenario["agent_player"],
                    "agent_depth": pol["agent_depth"],
                    "opp_kind": args.opp_kind,
                    "opp_depth": args.opp_depth,
                    "agent_final_stones": r1["agent_final"],
                    "opp_final_stones": r1["opp_final"],
                    "p0_final_stones": r1["p0_final"],
                    "p1_final_stones": r1["p1_final"],
                    "final_board": r1["final_board"],
                    "score_margin": r1["margin"],
                    "outcome": r1["outcome"],
                    "termination_reason": r1["termination_reason"],
                    "solved": r1["solved"],
                    "agent_moves": r1["agent_moves"],
                    "opp_moves": r1["opp_moves"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": act_match,
                    "state_sha256_match": st_match,
                    "run1_elapsed_ms": run1_ms,
                    "run2_elapsed_ms": run2_ms,
                    "double_run_elapsed_ms": double_ms,
                    "host": host,
                },
            }

            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            counts[pol["policy_name"]][r1["outcome"]] += 1
            summary_runs.append(
                {
                    "filename": filename,
                    "scenario": scenario["id"],
                    "tier": scenario["tier"],
                    "agent_player": scenario["agent_player"],
                    "policy": pol["policy_name"],
                    "agent_id": pol["agent_id"],
                    "outcome": r1["outcome"],
                    "termination_reason": r1["termination_reason"],
                    "solved": r1["solved"],
                    "plies": r1["plies"],
                    "agent_final_stones": r1["agent_final"],
                    "opp_final_stones": r1["opp_final"],
                    "final_score": r1["margin"],
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "verified_double_run": matched,
                    "run1_ms": run1_ms,
                    "run2_ms": run2_ms,
                }
            )
            print(
                f"[{pol['policy_name']:10s}] {scenario['id']:20s} "
                f"{r1['outcome']:7s} {r1['agent_final']:2d}-{r1['opp_final']:2d} "
                f"(margin={r1['margin']:+3d}, plies={r1['plies']:2d}) "
                f"match={matched} ({run1_ms:.1f}/{run2_ms:.1f}ms)"
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "host": host,
        "total_runs": len(summary_runs),
        "all_double_run_matched": all_matched,
        "baseline_wins": counts["baseline"]["win"],
        "baseline_draws": counts["baseline"]["draw"],
        "baseline_losses": counts["baseline"]["loss"],
        "baseline_budget_exceeded": counts["baseline"]["budget_exceeded"],
        "tas_wins": counts["tas_solver"]["win"],
        "tas_draws": counts["tas_solver"]["draw"],
        "tas_losses": counts["tas_solver"]["loss"],
        "tas_budget_exceeded": counts["tas_solver"]["budget_exceeded"],
        "opp_kind": args.opp_kind,
        "opp_depth": args.opp_depth,
        "baseline_kind": args.baseline_kind,
        "tas_kind": args.tas_kind,
        "tas_depth": args.tas_depth,
        "runs": summary_runs,
    }
    if args.summary_path:
        args.summary_path.parent.mkdir(parents=True, exist_ok=True)
        args.summary_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(
        f"SUMMARY: total={len(summary_runs)} all_matched={all_matched} "
        f"baseline(W/D/L)={counts['baseline']['win']}/{counts['baseline']['draw']}/{counts['baseline']['loss']} "
        f"tas_solver(W/D/L)={counts['tas_solver']['win']}/{counts['tas_solver']['draw']}/{counts['tas_solver']['loss']}"
    )
    return 0 if all_matched else 1


if __name__ == "__main__":
    raise SystemExit(main())
