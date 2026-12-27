#!/usr/bin/env python3
"""Shared zero-duplication Python external-adapter replay dispatcher for Wave 6 Harbor v1.0 tasks.

Replays candidate action tapes directly against self-contained, in-repo pure-Python
vendored adapters under `<repo_root>/harness/adapters/ext_py_*/` without duplicating
any game kernels or requiring external network, third-party packages, or temp-dir paths.
"""
from __future__ import annotations

import contextlib
import importlib.util
import io
import random
import sys
import types
import warnings
from pathlib import Path
from typing import Any


_MOD_CACHE: dict[tuple[str, str], Any] = {}


def _ensure_colorama_stub() -> None:
    """Provide a pure-stdlib ANSI no-op stub for `colorama` if not installed."""
    if "colorama" in sys.modules:
        return
    try:
        import colorama  # noqa: F401
        return
    except ModuleNotFoundError:
        pass
    mod = types.ModuleType("colorama")
    mod.init = lambda *args, **kwargs: None  # type: ignore[attr-defined]

    class _ColorStub:
        WHITE = ""
        BLACK = ""
        RED = ""
        GREEN = ""
        YELLOW = ""
        BLUE = ""
        MAGENTA = ""
        CYAN = ""
        RESET = ""
        DIM = ""
        NORMAL = ""
        BRIGHT = ""
        RESET_ALL = ""

    mod.Fore = _ColorStub  # type: ignore[attr-defined]
    mod.Back = _ColorStub  # type: ignore[attr-defined]
    mod.Style = _ColorStub  # type: ignore[attr-defined]
    sys.modules["colorama"] = mod


def _load_py_module(
    module_key: str,
    file_path: Path,
    extra_sys_paths: list[Path] | None = None,
    evict_modules: tuple[str, ...] = (),
) -> Any:
    cache_key = (module_key, str(file_path.resolve()))
    if cache_key in _MOD_CACHE:
        return _MOD_CACHE[cache_key]

    saved_path = list(sys.path)
    for mod_name in evict_modules:
        for k in [k for k in list(sys.modules) if k == mod_name or k.startswith(mod_name + ".")]:
            sys.modules.pop(k, None)
    for p in reversed(extra_sys_paths or []):
        ps = str(p.resolve())
        if ps in sys.path:
            sys.path.remove(ps)
        sys.path.insert(0, ps)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", SyntaxWarning)
            spec = importlib.util.spec_from_file_location(module_key, str(file_path))
            if spec is None or spec.loader is None:
                raise RuntimeError(f"Failed to load module spec from {file_path}")
            mod = importlib.util.module_from_spec(spec)
            sys.modules[module_key] = mod
            spec.loader.exec_module(mod)
        _MOD_CACHE[cache_key] = mod
        return mod
    finally:
        sys.path[:] = saved_path


def _require_non_empty_list(actions: Any, label: str) -> None:
    if not isinstance(actions, list) or not actions:
        raise ValueError(f"{label} actions must be a non-empty JSON list")


# ---------------------------------------------------------------------------
# 1. ext_py_abalone (Scriptim/Abalone-BoAI, step-by-step upstream Game verify)
# ---------------------------------------------------------------------------
def _replay_abalone(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    _ensure_colorama_stub()
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_abalone"
    mod = _load_py_module(
        "_tasbench_w6_abalone",
        ad_dir / "adapter.py",
        [ad_dir, ad_dir / "upstream"],
    )

    level_id = task["level_id"]
    if level_id.endswith("_tas"):
        pos_id = level_id[:-4]
        policy = "tas"
    elif level_id.endswith("_baseline"):
        pos_id = level_id[:-9]
        policy = "baseline"
    else:
        pos_id = level_id
        policy = str((task.get("replay_params") or {}).get("policy", "tas"))

    positions = mod.get_positions()
    pos = next((p for p in positions if p["id"] == pos_id), None)
    if pos is None:
        raise ValueError(f"Unknown ext_py_abalone level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_abalone")

    game = mod.instantiate_position(pos)
    board = mod.board_from_upstream(game)
    side = mod.BLACK if game.turn is mod.Player.BLACK else mod.WHITE
    agent_side = pos["agent_side"]
    max_plies = int(pos["max_plies"])
    if len(actions) > max_plies:
        raise ValueError(f"ext_py_abalone action count {len(actions)} exceeds max_plies {max_plies}")

    start_b, start_w = mod.count_marbles(board)
    agent_start = start_b if agent_side == mod.BLACK else start_w
    opp_start = start_w if agent_side == mod.BLACK else start_b

    state_trace: list[str] = [mod.board_state_signature(board, side)]
    outcome = "draw"

    for idx, act in enumerate(actions):
        if not isinstance(act, dict) or not isinstance(act.get("move"), str):
            raise ValueError(f"Invalid ext_py_abalone action at index {idx}: {act!r}")
        move_str = act["move"]
        raw_legal = mod.generate_moves(board, side)
        legal = [
            m[1] if (isinstance(m, tuple) and len(m) == 2 and isinstance(m[1], tuple)) else m
            for m in raw_legal
        ]
        mv = next((m for m in legal if mod.format_move_str(m) == move_str), None)
        if mv is None:
            raise ValueError(f"Illegal ext_py_abalone move at ply {idx + 1}: {move_str!r}")

        expected_player = "BLACK" if side == mod.BLACK else "WHITE"
        if "player" in act and act["player"] != expected_player:
            raise ValueError(
                f"Player mismatch at ply {idx + 1}: got {act['player']!r}, expected {expected_player!r}"
            )

        h = mod.board_hash(board, side)
        _, _ej = mod.apply_move(board, side, mv, h)
        mod.apply_move_upstream(game, mv)
        side = mod.OPP_SIDE[side]

        ub, uw = game.get_score()
        fb, fw = mod.count_marbles(board)
        if (fb, fw) != (ub, uw):
            raise ValueError(f"Upstream Abalone score divergence: fast={(fb, fw)} upstream={(ub, uw)}")

        state_trace.append(mod.board_state_signature(board, side))

        if fb <= mod.WIN_MARBLE_THRESHOLD:
            outcome = "win" if agent_side == mod.WHITE else "loss"
            if idx + 1 != len(actions):
                raise ValueError(f"Extra actions after terminal win/loss at ply {idx + 1}")
            break
        if fw <= mod.WIN_MARBLE_THRESHOLD:
            outcome = "win" if agent_side == mod.BLACK else "loss"
            if idx + 1 != len(actions):
                raise ValueError(f"Extra actions after terminal win/loss at ply {idx + 1}")
            break

    final_b, final_w = mod.count_marbles(board)
    agent_final = final_b if agent_side == mod.BLACK else final_w
    opp_final = final_w if agent_side == mod.BLACK else final_b
    own_lost = agent_start - agent_final
    opp_lost = opp_start - opp_final
    plies = len(actions)
    final_score = mod.compute_score(outcome, opp_lost, own_lost, plies)
    solved = outcome == "win"

    actions_sha = mod.sha256_hex(actions)
    state_sha = mod.sha256_hex(state_trace)
    det_sha = mod.sha256_hex(
        {
            "game_id": mod.GAME_ID,
            "commit_sha": mod.UPSTREAM_COMMIT,
            "position_id": pos["id"],
            "policy": policy,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "final_score": final_score,
            "outcome": outcome,
        }
    )
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies,
        "determinism_hash": det_sha,
        "done": True,
        "solved": solved,
        "info": {"outcome": outcome, "opp_lost": opp_lost, "own_lost": own_lost},
    }


# ---------------------------------------------------------------------------
# 2. ext_py_gym_hearts (zmcx16/OpenAI-Gym-Hearts, py3.11+ shuffle compat)
# ---------------------------------------------------------------------------
def _replay_gym_hearts(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_gym_hearts"
    mod = _load_py_module(
        "_tasbench_w6_gym_hearts",
        ad_dir / "adapter.py",
        [ad_dir, ad_dir / "upstream"],
    )

    level_id = task["level_id"]
    deal_id = level_id
    for suf in ("_tas_solver", "_baseline"):
        if deal_id.endswith(suf):
            deal_id = deal_id[: -len(suf)]
            break
    deal = next((d for d in mod.DEALS if d["deal_id"] == deal_id), None)
    if deal is None:
        raise ValueError(f"Unknown ext_py_gym_hearts level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_gym_hearts")

    seed = int(task["rng_seed"])
    orig_shuffle = random.shuffle

    def _py310_compat_shuffle(x: list[Any], random_fn: Any = None) -> None:
        if random_fn is None:
            orig_shuffle(x)
            return
        _int = int
        for i in reversed(range(1, len(x))):
            j = _int(random_fn() * (i + 1))
            x[i], x[j] = x[j], x[i]

    random.shuffle = _py310_compat_shuffle  # type: ignore[assignment]
    try:
        random.seed(seed)
        env = mod.HeartsEnv(list(mod.PLAYER_NAMES), maxScore=1)
        all_scores: dict[str, int] = {}
        winner_name = ""
        shooting_moon = False
        p0_final_score = 0
        idx = 0

        with contextlib.redirect_stdout(io.StringIO()):
            env.reset()
            random.seed(seed)
            obs, _reward, done, _info = env.step(None)
            obs, _reward, done, _info = env.step(None)

            while env.event == "PassCards":
                if idx >= len(actions):
                    raise ValueError(f"Action tape ended early during PassCards at step {idx}")
                act = actions[idx]
                idx += 1
                if not isinstance(act, dict) or act.get("phase") != "PassCards":
                    raise ValueError(f"Expected PassCards action at index {idx - 1}: {act!r}")
                p_name = obs["data"]["playerName"]
                hand = list(obs["data"]["hand"])
                if act.get("player") != p_name:
                    raise ValueError(
                        f"PassCards player mismatch at index {idx - 1}: {act.get('player')!r} != {p_name!r}"
                    )
                pass_cards = act.get("pass_cards")
                if (
                    not isinstance(pass_cards, list)
                    or len(pass_cards) != 3
                    or len(set(pass_cards)) != 3
                    or not all(isinstance(c, str) and c in hand for c in pass_cards)
                ):
                    raise ValueError(f"Illegal pass_cards at index {idx - 1}: {pass_cards!r}")
                obs, _reward, done, _info = env.step(
                    {
                        "event_name": "PassCards_Action",
                        "data": {"playerName": p_name, "action": {"passCards": list(pass_cards)}},
                    }
                )

            while env.event == "ShowPlayerHand":
                obs, _reward, done, _info = env.step(None)

            safety = 0
            while not done and safety < 500:
                safety += 1
                if env.event == "PlayTrick":
                    if not obs or obs.get("event_name") != "PlayTrick":
                        obs, _reward, done, _info = env.step(None)
                    obs_data = obs["data"]
                    p_name = obs_data["playerName"]
                    hand = list(obs_data["hand"])
                    trick_num = int(obs_data["trickNum"])
                    trick_suit = obs_data["trickSuit"]
                    current_trick = list(obs_data["currentTrick"])
                    hearts_broken = bool(obs_data["IsHeartsBroken"])
                    legal = mod.get_legal_cards(hand, trick_num, trick_suit, current_trick, hearts_broken)

                    if idx >= len(actions):
                        raise ValueError(f"Action tape ended early during PlayTrick at step {idx}")
                    act = actions[idx]
                    idx += 1
                    if not isinstance(act, dict) or act.get("phase") != "PlayTrick":
                        raise ValueError(f"Expected PlayTrick action at index {idx - 1}: {act!r}")
                    if act.get("player") != p_name:
                        raise ValueError(
                            f"PlayTrick player mismatch at index {idx - 1}: {act.get('player')!r} != {p_name!r}"
                        )
                    chosen = act.get("card")
                    if not isinstance(chosen, str) or chosen not in legal:
                        raise ValueError(f"Illegal Hearts card {chosen!r} at index {idx - 1}; legal={legal}")
                    obs, _reward, done, _info = env.step(
                        {
                            "event_name": "PlayTrick_Action",
                            "data": {"playerName": p_name, "action": {"card": chosen}},
                        }
                    )
                elif env.event == "ShowTrickEnd":
                    obs, _reward, done, _info = env.step(None)
                elif env.event == "RoundEnd":
                    obs, _reward, done, _info = env.step(None)
                    if obs and "data" in obs:
                        shooting_moon = bool(obs["data"].get("ShootingMoon", False))
                elif env.event == "GameOver":
                    obs, _reward, done, _info = env.step(None)
                    if obs and "data" in obs:
                        for p_entry in obs["data"].get("players", []):
                            all_scores[p_entry["playerName"]] = int(p_entry["score"])
                        winner_name = str(obs["data"].get("Winner", ""))
                        p0_final_score = all_scores.get("p0", 0)
                else:
                    obs, _reward, done, _info = env.step(None)
    finally:
        random.shuffle = orig_shuffle

    if idx != len(actions):
        raise ValueError(f"Unused trailing actions: consumed {idx} of {len(actions)}")
    if len(all_scores) != 4 or sum(all_scores.values()) not in (26, 78):
        raise ValueError(f"Incomplete or invalid Hearts round scores: {all_scores}")

    min_score = min(all_scores.values())
    solved = p0_final_score == min_score
    final_state = {
        "deal_id": deal["deal_id"],
        "rng_seed": seed,
        "scores": all_scores,
        "winner": winner_name,
        "shooting_moon": shooting_moon,
        "tricks_played": 13,
        "total_actions": len(actions),
        "p0_score": p0_final_score,
        "solved": solved,
    }
    actions_hash = mod.canonical_sha256(actions)
    state_hash = mod.canonical_sha256(final_state)
    determinism_hash = mod.canonical_sha256({"actions": actions_hash, "state": state_hash})
    return {
        "final_score": float(p0_final_score),
        "frames_or_moves": len(actions),
        "determinism_hash": determinism_hash,
        "done": True,
        "solved": solved,
        "info": {"all_scores": all_scores, "winner": winner_name, "shooting_moon": shooting_moon},
    }


HANDLERS = {
    "ext_py_abalone": _replay_abalone,
    "ext_py_gym_hearts": _replay_gym_hearts,
}


def replay_python_ext_wave6(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    adapter = task["py_adapter"]
    handler = HANDLERS.get(adapter)
    if handler is None:
        raise ValueError(f"Unsupported Wave 6 Python adapter: {adapter!r}")
    return handler(task, actions, repo_root)
