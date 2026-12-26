#!/usr/bin/env python3
"""open-tas-bench adapter for dsmiller95/SplendorSimulator (MIT, commit 0157ce702788).

Loads the unmodified pure-stdlib upstream `game_model` / `game_data` / `utilities`
package from ./upstream, runs deterministic seeded 2-player and 3-player Splendor
scenarios comparing a greedy baseline (`greedy_vp`) against a deterministic multi-ply
beam/lookahead TAS agent (`tas_lookahead_beam`) versus a fixed deterministic opponent
(`opp_fixed_balanced`), verifies 100% double-run determinism, and emits
open-tas-bench schema v1.0 replay JSON files.
"""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
import os
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
REPO_ROOT = ADAPTER_DIR.parents[2]

UPSTREAM_REPO = "dsmiller95/SplendorSimulator"
UPSTREAM_URL = "https://github.com/dsmiller95/SplendorSimulator"
UPSTREAM_COMMIT = "0157ce7027880912219a688c665dd63632a1f42f"
UPSTREAM_LICENSE = "MIT"
GAME_ID = "ext_py_splendor"

METRIC_LABEL = (
    "win_margin_score (win: 200+15*vp_margin-rounds, "
    "draw: 15*vp_margin, loss: -200+15*vp_margin+rounds)"
)

COLOR_NAMES = ["R", "E", "S", "D", "O", "G"]
DEFAULT_DISCARD = [0.06, 0.05, 0.04, 0.03, 0.02, 0.01]

# Ensure upstream imports work (turn.py reads ./game_data/cards.csv at import time).
_ORIG_CWD = os.getcwd()
os.chdir(UPSTREAM_DIR)
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from game_data.game_config_data import GameConfigData  # noqa: E402
from game_model.actor import Actor  # noqa: E402
from game_model.card import Card  # noqa: E402
from game_model.game import Game  # noqa: E402
from game_model.game_runner import step_game  # noqa: E402
from game_model.resource_types import ResourceType  # noqa: E402
from game_model.turn import Action_Type, Turn  # noqa: E402

CARDS_CSV = str(UPSTREAM_DIR / "game_data" / "cards.csv")
os.chdir(_ORIG_CWD)


SCENARIOS: list[dict[str, Any]] = [
    {
        "id": "seed_101_2p_p0",
        "name": "Standard 2P Seed 101 (Agent=P0)",
        "kind": "opening",
        "difficulty": "medium",
        "player_count": 2,
        "rng_seed": 101,
        "agent_seat": 0,
        "warmup_plies": 0,
        "max_plies": 120,
    },
    {
        "id": "seed_101_2p_p1",
        "name": "Standard 2P Seed 101 (Agent=P1)",
        "kind": "opening",
        "difficulty": "hard",
        "player_count": 2,
        "rng_seed": 101,
        "agent_seat": 1,
        "warmup_plies": 0,
        "max_plies": 120,
    },
    {
        "id": "seed_202_2p_p0",
        "name": "Standard 2P Seed 202 (Agent=P0)",
        "kind": "opening",
        "difficulty": "medium",
        "player_count": 2,
        "rng_seed": 202,
        "agent_seat": 0,
        "warmup_plies": 0,
        "max_plies": 120,
    },
    {
        "id": "seed_303_2p_p0",
        "name": "Standard 2P Seed 303 (Agent=P0)",
        "kind": "opening",
        "difficulty": "medium",
        "player_count": 2,
        "rng_seed": 303,
        "agent_seat": 0,
        "warmup_plies": 0,
        "max_plies": 120,
    },
    {
        "id": "seed_404_2p_p1",
        "name": "Standard 2P Seed 404 (Agent=P1)",
        "kind": "opening",
        "difficulty": "hard",
        "player_count": 2,
        "rng_seed": 404,
        "agent_seat": 1,
        "warmup_plies": 0,
        "max_plies": 120,
    },
    {
        "id": "seed_505_3p_p0",
        "name": "Standard 3P Seed 505 (Agent=P0 vs 2 Opps)",
        "kind": "multiplayer",
        "difficulty": "hard",
        "player_count": 3,
        "rng_seed": 505,
        "agent_seat": 0,
        "warmup_plies": 0,
        "max_plies": 150,
    },
    {
        "id": "midgame_race_2p_p0",
        "name": "Midgame Engine Race 2P Seed 606 (14-ply warmup)",
        "kind": "midgame",
        "difficulty": "medium",
        "player_count": 2,
        "rng_seed": 606,
        "agent_seat": 0,
        "warmup_plies": 14,
        "max_plies": 120,
    },
    {
        "id": "endgame_sprint_2p_p0",
        "name": "Endgame Noble Sprint 2P Seed 707 (28-ply warmup)",
        "kind": "endgame",
        "difficulty": "hard",
        "player_count": 2,
        "rng_seed": 707,
        "agent_seat": 0,
        "warmup_plies": 28,
        "max_plies": 120,
    },
]


def clone_game(game: Game) -> Game:
    """Clone Game while preserving turn_n (upstream clone() omits turn_n)."""
    c = game.clone()
    c.turn_n = game.turn_n
    return c


def json_safe(obj: Any) -> Any:
    """Convert IntEnum and nested structures to plain JSON-serializable values."""
    if isinstance(obj, dict):
        return {str(k): json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [json_safe(x) for x in obj]
    if hasattr(obj, "value") and isinstance(obj, int):
        return int(obj.value)
    return obj


def sha256_json(obj: Any) -> str:
    payload = json.dumps(json_safe(obj), sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def make_discard_prefs(player: Actor, desired: list[int] | None = None) -> list[float]:
    """Deterministic discard priority: discard excess common tokens first, keep gold last."""
    counts = player.resource_tokens[:]
    if desired:
        for i in range(min(5, len(desired))):
            counts[i] += desired[i]
    # Higher float = discarded earlier. Gold (5) is kept unless forced.
    prefs = []
    for i in range(5):
        prefs.append(round(0.2 + 0.05 * counts[i] + 0.001 * (5 - i), 4))
    prefs.append(0.01)
    return prefs


def open_card_indices(game: Game) -> list[int]:
    tw = game.config.open_cards_per_tier + 1
    out = []
    for tier in range(game.config.tiers):
        for slot in range(1, tw):
            idx = tier * tw + slot
            if game.get_card_by_index(idx) is not None:
                out.append(idx)
    return out


def reserved_card_indices(game: Game, player: Actor) -> list[int]:
    base = game.config.total_available_card_indexes()
    out = []
    for i, card in enumerate(player.reserved_cards):
        if card is not None:
            out.append(base + i)
    return out


def card_deficit(player: Actor, card: Card) -> tuple[int, list[int]]:
    """Return (total_shortfall_after_gold, per_color_raw_shortfall_5)."""
    raw = [0, 0, 0, 0, 0]
    total = 0
    for i in range(5):
        need = max(0, card.costs[i] - player.resource_persistent[i] - player.resource_tokens[i])
        raw[i] = need
        total += need
    eff = max(0, total - player.resource_tokens[5])
    return eff, raw


def card_spend_tokens(player: Actor, card: Card) -> int:
    """Actual tokens spent to buy card (including gold)."""
    spent = 0
    for i in range(5):
        rem = max(0, card.costs[i] - player.resource_persistent[i])
        spent += rem
    return spent


def best_noble_preference(game: Game, player: Actor, card: Card | None = None) -> float:
    """Deterministically pick noble index if multiple become satisfied."""
    if not game.active_nobles:
        return 0.0
    if card is None:
        return 0.0
    proj = player.resource_persistent[:]
    proj[card.returns.value] += 1
    sat = [i for i, n in enumerate(game.active_nobles) if n.satisfied_by(proj)]
    return float(sat[0]) if sat else 0.0


def evaluate_player_state(game: Game, seat: int) -> float:
    """Rich static heuristic for Splendor state from `seat`'s perspective."""
    p = game.players[seat]
    vp = p.sum_points
    # Engine value: persistent discounts (slightly diminishing returns per color).
    eng = 0.0
    for c in p.resource_persistent:
        eng += 26.0 * min(c, 4) + 10.0 * max(0, c - 4)
    # Noble synergy & proximity.
    noble_bonus = 0.0
    for noble in game.active_nobles:
        missing = 0
        for i in range(5):
            if noble.costs[i] > p.resource_persistent[i]:
                missing += noble.costs[i] - p.resource_persistent[i]
        if missing == 0:
            noble_bonus += 240.0
        elif missing == 1:
            noble_bonus += 65.0
        elif missing == 2:
            noble_bonus += 26.0
        elif missing == 3:
            noble_bonus += 9.0
    # Token value (avoid wasting turns discarding above 10).
    tot_tok = sum(p.resource_tokens)
    tok_val = 7.5 * sum(p.resource_tokens[:5]) + 17.0 * p.resource_tokens[5]
    if tot_tok > 9:
        tok_val -= 4.0 * (tot_tok - 9)
    # Purchase readiness on open + reserved cards.
    best_ready = 0.0
    second_ready = 0.0
    tw = game.config.open_cards_per_tier + 1
    base = game.config.total_available_card_indexes()
    cand_cards: list[tuple[Card, bool]] = []
    for idx in open_card_indices(game):
        cand_cards.append((game.get_card_by_index(idx), False))
    for i, rc in enumerate(p.reserved_cards):
        if rc is not None:
            cand_cards.append((rc, True))
    for c, is_res in cand_cards:
        deficit, _ = card_deficit(p, c)
        # Value VP heavily when close to winning; value cheap Tier 0/1 engine cards early.
        card_val = c.points * 38.0 + (22.0 if vp < 8 else 8.0) + (6.0 if is_res else 0.0)
        if deficit == 0:
            score = card_val * 0.72
        elif deficit == 1:
            score = card_val * 0.42
        elif deficit == 2:
            score = card_val * 0.22
        elif deficit == 3:
            score = card_val * 0.10
        else:
            score = 0.0
        if score > best_ready:
            second_ready = best_ready
            best_ready = score
        elif score > second_ready:
            second_ready = score
    # Tie-breaker favors fewer purchased cards (Splendor rule).
    card_eff = -1.5 * len(p.purchased_cards)
    # Slight reserve bonus for holding a high-value card safely.
    res_bonus = sum(4.0 * c.points + 2.0 for c in p.reserved_cards if c is not None)
    return vp * 150.0 + eng + noble_bonus + tok_val + best_ready + 0.35 * second_ready + res_bonus + card_eff


def is_game_over(game: Game, max_plies: int) -> bool:
    if game.turn_n >= max_plies:
        return True
    if game.active_index == 0 and any(p.qualifies_to_win() for p in game.players):
        return True
    return False


def compute_standings(game: Game) -> tuple[int | None, bool, list[tuple[int, int, int]]]:
    """Return (winner_seat_or_None, is_draw, sorted [(vp, -cards, seat)])."""
    ranks = sorted(
        [(p.sum_points, -len(p.purchased_cards), i) for i, p in enumerate(game.players)],
        reverse=True,
    )
    top_vp, top_neg_cards, top_seat = ranks[0]
    tied = [r for r in ranks if r[0] == top_vp and r[1] == top_neg_cards]
    if len(tied) > 1:
        return None, True, ranks
    return top_seat, False, ranks


def evaluate_relative(game: Game, seat: int, max_plies: int) -> float:
    if is_game_over(game, max_plies):
        winner, is_draw, ranks = compute_standings(game)
        my_vp = game.players[seat].sum_points
        opp_vp = max(game.players[i].sum_points for i in range(len(game.players)) if i != seat)
        if winner == seat:
            return 10000.0 + 100.0 * (my_vp - opp_vp) - 2.0 * game.turn_n
        if is_draw:
            return 10.0 * (my_vp - opp_vp)
        return -10000.0 + 100.0 * (my_vp - opp_vp) + 2.0 * game.turn_n
    my_val = evaluate_player_state(game, seat)
    opp_vals = [evaluate_player_state(game, i) for i in range(len(game.players)) if i != seat]
    return my_val - max(opp_vals)


def generate_turns(game: Game, seat: int, mode: str = "tas") -> list[Turn]:
    """Generate legal Turn candidates deterministically."""
    player = game.players[seat]
    base = game.config.total_available_card_indexes()
    turns: list[Turn] = []

    # 1. All legal BUY_CARD moves (open + reserved).
    for idx in open_card_indices(game):
        c = game.get_card_by_index(idx)
        if c is not None and player.can_purchase(c):
            turns.append(
                Turn(
                    Action_Type.BUY_CARD,
                    card_index=idx,
                    noble_preference=best_noble_preference(game, player, c),
                    discard_preference_levels=make_discard_prefs(player),
                )
            )
    for idx in reserved_card_indices(game, player):
        c = player.get_reserved_card(idx - base)
        if c is not None and player.can_purchase(c):
            turns.append(
                Turn(
                    Action_Type.BUY_CARD,
                    card_index=idx,
                    noble_preference=best_noble_preference(game, player, c),
                    discard_preference_levels=make_discard_prefs(player),
                )
            )

    # 2. All legal TAKE_THREE_UNIQUE (or 2 or 1 if fewer colors available in bank).
    avail_colors = [i for i in range(5) if game.available_resources[i] > 0]
    k = min(3, len(avail_colors))
    if k > 0:
        combos = list(itertools.combinations(avail_colors, k))
        for combo in combos:
            res = [0, 0, 0, 0, 0]
            for c_idx in combo:
                res[c_idx] = 1
            turns.append(
                Turn(
                    Action_Type.TAKE_THREE_UNIQUE,
                    resources_desired=res,
                    discard_preference_levels=make_discard_prefs(player, res),
                )
            )

    # 3. All legal TAKE_TWO moves (bank >= 4).
    for i in range(5):
        if game.available_resources[i] >= 4:
            res = [0, 0, 0, 0, 0]
            res[i] = 2
            turns.append(
                Turn(
                    Action_Type.TAKE_TWO,
                    resources_desired=res,
                    discard_preference_levels=make_discard_prefs(player, res),
                )
            )

    # 4. Strategic RESERVE_CARD moves (open cards only; cap to top candidates for speed).
    if player.can_reserve_another():
        res_cands = []
        for idx in open_card_indices(game):
            c = game.get_card_by_index(idx)
            if c is None:
                continue
            deficit, _ = card_deficit(player, c)
            # Prioritize high-VP cards and cards opponents are close to buying.
            opp_threat = 0.0
            for oi, op in enumerate(game.players):
                if oi == seat:
                    continue
                odef, _ = card_deficit(op, c)
                if odef <= 1:
                    opp_threat = max(opp_threat, c.points * 3.0 + (2.0 if odef == 0 else 1.0))
            score = c.points * 4.0 + opp_threat - 0.5 * deficit
            res_cands.append((score, -idx, idx))
        res_cands.sort(reverse=True)
        limit = 3 if mode == "tas" else 2
        for _, _, idx in res_cands[:limit]:
            turns.append(
                Turn(
                    Action_Type.RESERVE_CARD,
                    card_index=idx,
                    discard_preference_levels=make_discard_prefs(player),
                )
            )

    # Filter strictly through upstream validate()
    valid = [t for t in turns if t.validate(game, player) is None]
    if not valid:
        valid = [Turn(Action_Type.NOOP)]
    return valid


def serialize_turn(turn: Turn, game: Game, seat: int, ply: int, role: str) -> dict[str, Any]:
    player = game.players[seat]
    base = game.config.total_available_card_indexes()
    entry: dict[str, Any] = {
        "ply": ply,
        "player": f"P{seat}",
        "role": role,
        "type": turn.action_type.name,
    }
    if turn.action_type in (Action_Type.TAKE_THREE_UNIQUE, Action_Type.TAKE_TWO):
        entry["tokens"] = [int(x) for x in (turn.resources_desired or [0, 0, 0, 0, 0])]
        tok_str = "".join(
            f"{COLOR_NAMES[i]}" * int(turn.resources_desired[i])
            for i in range(5)
            if turn.resources_desired and turn.resources_desired[i] > 0
        )
        entry["move"] = f"{turn.action_type.name}:{tok_str}"
    elif turn.action_type in (Action_Type.BUY_CARD, Action_Type.RESERVE_CARD):
        entry["card_index"] = int(turn.card_index)
        if turn.card_index >= base:
            c = player.get_reserved_card(turn.card_index - base)
            entry["source"] = "reserved"
        else:
            c = game.get_card_by_index(turn.card_index)
            entry["source"] = "open"
        if c is not None:
            entry["card_id"] = int(c.id)
            entry["card_points"] = int(c.points)
            entry["card_tier"] = int(c.tier + 1)
            entry["card_color"] = COLOR_NAMES[int(c.returns)]
            entry["move"] = f"{turn.action_type.name}:id{c.id}(T{c.tier+1},{c.points}vp,{COLOR_NAMES[int(c.returns)]})"
        else:
            entry["move"] = f"{turn.action_type.name}:idx{turn.card_index}"
    else:
        entry["move"] = "NOOP"
    return entry


def choose_baseline_greedy(game: Game, seat: int) -> tuple[Turn, dict[str, int]]:
    """Weaker baseline: greedy immediate VP / affordability heuristic, zero lookahead."""
    player = game.players[seat]
    base = game.config.total_available_card_indexes()
    cands = generate_turns(game, seat, mode="baseline")

    # If any card is buyable, pick highest points, then lowest spend, then lowest index.
    buy_moves = [t for t in cands if t.action_type == Action_Type.BUY_CARD]
    if buy_moves:
        def buy_key(t: Turn) -> tuple[int, int, int]:
            c = player.get_reserved_card(t.card_index - base) if t.card_index >= base else game.get_card_by_index(t.card_index)
            spend = card_spend_tokens(player, c)
            return (c.points, -spend, -t.card_index)
        buy_moves.sort(key=buy_key, reverse=True)
        return buy_moves[0], {"search_nodes": len(cands), "max_depth_reached": 0}

    # Otherwise, greedily pick tokens matching the single cheapest open card (by deficit).
    open_idxs = open_card_indices(game)
    need_weights = [0, 0, 0, 0, 0]
    if open_idxs:
        scored_cards = []
        for idx in open_idxs:
            c = game.get_card_by_index(idx)
            eff, raw = card_deficit(player, c)
            scored_cards.append((eff, sum(c.costs), -c.points, idx, raw))
        scored_cards.sort()
        for _, _, _, _, raw in scored_cards[:2]:
            for i in range(5):
                need_weights[i] += raw[i]

    take3 = [t for t in cands if t.action_type == Action_Type.TAKE_THREE_UNIQUE]
    if take3:
        take3.sort(
            key=lambda t: (
                sum(t.resources_desired[i] * need_weights[i] for i in range(5)),
                tuple(-i for i in range(5) if t.resources_desired[i] > 0),
            ),
            reverse=True,
        )
        return take3[0], {"search_nodes": len(cands), "max_depth_reached": 0}

    take2 = [t for t in cands if t.action_type == Action_Type.TAKE_TWO]
    if take2:
        take2.sort(
            key=lambda t: (
                sum(t.resources_desired[i] * need_weights[i] for i in range(5)),
                -t.resources_desired.index(2),
            ),
            reverse=True,
        )
        return take2[0], {"search_nodes": len(cands), "max_depth_reached": 0}

    return cands[0], {"search_nodes": len(cands), "max_depth_reached": 0}


def choose_fixed_opponent(game: Game, seat: int, max_plies: int = 120) -> Turn:
    """Deterministic fixed opponent: 1-ply balanced engine + VP + noble heuristic."""
    player = game.players[seat]
    base = game.config.total_available_card_indexes()
    cands = generate_turns(game, seat, mode="baseline")

    # Fast 1-ply ranking: prioritize buys & noble progress without full simulation overhead.
    best_turn = cands[0]
    best_score = -1e18
    for t in cands:
        if t.action_type == Action_Type.BUY_CARD:
            c = player.get_reserved_card(t.card_index - base) if t.card_index >= base else game.get_card_by_index(t.card_index)
            # Check noble satisfaction after buy.
            proj = player.resource_persistent[:]
            proj[c.returns.value] += 1
            noble_hit = sum(1 for n in game.active_nobles if n.satisfied_by(proj))
            spend = card_spend_tokens(player, c)
            score = 500.0 + c.points * 95.0 + noble_hit * 220.0 + (20.0 if player.sum_points < 8 else 6.0) - spend * 4.0 - t.card_index * 0.01
        elif t.action_type in (Action_Type.TAKE_THREE_UNIQUE, Action_Type.TAKE_TWO):
            sim_tok = player.resource_tokens[:]
            for i in range(5):
                sim_tok[i] += t.resources_desired[i]
            # How many open cards become 0 or 1 deficit closer?
            prog = 0.0
            for idx in open_card_indices(game):
                c = game.get_card_by_index(idx)
                before, raw = card_deficit(player, c)
                gain = sum(min(raw[i], t.resources_desired[i]) for i in range(5))
                if gain > 0:
                    w = (12.0 + c.points * 5.0) / max(1.0, float(before))
                    prog += gain * w
            over = max(0, sum(sim_tok) - 10)
            score = prog - over * 25.0 + sum(t.resources_desired) * 1.5
        elif t.action_type == Action_Type.RESERVE_CARD:
            c = game.get_card_by_index(t.card_index)
            gold_gain = 15.0 if game.available_resources[5] > 0 else 0.0
            score = 35.0 + c.points * 8.0 + gold_gain - t.card_index * 0.01
        else:
            score = -100.0
        if score > best_score:
            best_score = score
            best_turn = t
    return best_turn


def _rollout_value(
    game: Game,
    agent_seat: int,
    max_plies: int,
    depth_rounds_left: int,
    beam_widths: tuple[int, ...],
    stats: dict[str, int],
) -> float:
    """Recursive deterministic beam lookahead from `agent_seat`'s turn."""
    if depth_rounds_left <= 0 or is_game_over(game, max_plies):
        return evaluate_relative(game, agent_seat, max_plies)

    # Generate & rank candidate agent moves by 1-ply relative heuristic.
    cands = generate_turns(game, agent_seat, mode="tas")
    scored: list[tuple[float, int, Turn, Game]] = []
    for idx, t in enumerate(cands):
        g1 = clone_game(game)
        err = step_game(g1, t)
        if err is not None:
            continue
        stats["search_nodes"] += 1
        # Advance deterministic opponent turns until it's agent's turn or game ends.
        while g1.active_index != agent_seat and not is_game_over(g1, max_plies):
            opp_t = choose_fixed_opponent(g1, g1.active_index, max_plies)
            err2 = step_game(g1, opp_t)
            if err2 is not None:
                step_game(g1, Turn(Action_Type.NOOP))
            stats["search_nodes"] += 1
        val = evaluate_relative(g1, agent_seat, max_plies)
        scored.append((val, -idx, t, g1))

    if not scored:
        return evaluate_relative(game, agent_seat, max_plies)

    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    bw = beam_widths[0] if beam_widths else 3
    next_bws = beam_widths[1:] if len(beam_widths) > 1 else (2,)

    best_val = -1e18
    for val, _, _, g_next in scored[:bw]:
        if is_game_over(g_next, max_plies) or depth_rounds_left == 1:
            leaf = val
        else:
            leaf = _rollout_value(g_next, agent_seat, max_plies, depth_rounds_left - 1, next_bws, stats)
        if leaf > best_val:
            best_val = leaf
    return best_val


def choose_tas_beam(game: Game, seat: int, max_plies: int) -> tuple[Turn, dict[str, int]]:
    """Stronger deterministic TAS agent: 3-round beam lookahead against fixed opponent."""
    stats = {"search_nodes": 0, "max_depth_reached": 3}
    cands = generate_turns(game, seat, mode="tas")
    scored: list[tuple[float, int, Turn, Game]] = []
    for idx, t in enumerate(cands):
        g1 = clone_game(game)
        err = step_game(g1, t)
        if err is not None:
            continue
        stats["search_nodes"] += 1
        while g1.active_index != seat and not is_game_over(g1, max_plies):
            opp_t = choose_fixed_opponent(g1, g1.active_index, max_plies)
            err2 = step_game(g1, opp_t)
            if err2 is not None:
                step_game(g1, Turn(Action_Type.NOOP))
            stats["search_nodes"] += 1
        val = evaluate_relative(g1, seat, max_plies)
        scored.append((val, -idx, t, g1))

    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    # Keep top-8 at root, expand depth 2 (beam 4) and depth 3 (beam 2).
    root_beam = 8 if game.get_player_num() == 2 else 6
    best_turn = scored[0][2]
    best_leaf = -1e18
    for idx, (val, _, t, g1) in enumerate(scored[:root_beam]):
        if is_game_over(g1, max_plies):
            leaf = val
        else:
            # Slightly smaller beam in 3P for fast deterministic runtime.
            bws = (4, 2) if game.get_player_num() == 2 else (3, 2)
            leaf = _rollout_value(g1, seat, max_plies, 2, bws, stats)
        if leaf > best_leaf + 1e-9:
            best_leaf = leaf
            best_turn = t
    return best_turn, stats


def build_scenario(scenario: dict[str, Any]) -> Game:
    """Construct exact deterministic Game from seed + optional warmup plies."""
    random.seed(scenario["rng_seed"])
    cfg = GameConfigData.read_file(CARDS_CSV)
    game = Game(player_count=scenario["player_count"], game_config=cfg, force_shuffle=True)
    warmup = scenario.get("warmup_plies", 0)
    max_plies = scenario["max_plies"]
    for _ in range(warmup):
        if is_game_over(game, max_plies):
            break
        t = choose_fixed_opponent(game, game.active_index, max_plies)
        err = step_game(game, t)
        if err is not None:
            step_game(game, Turn(Action_Type.NOOP))
    return game


def run_episode(scenario: dict[str, Any], policy: str) -> dict[str, Any]:
    """Run one complete deterministic episode and return schema v1.0 replay dict."""
    t0 = time.perf_counter()
    game = build_scenario(scenario)
    agent_seat = scenario["agent_seat"]
    max_plies = scenario["max_plies"]
    num_players = scenario["player_count"]

    start_state_hash = sha256_json(game.as_serializable_data())
    actions: list[dict[str, Any]] = []
    total_nodes = 0
    max_depth = 0
    agent_moves = 0

    while not is_game_over(game, max_plies):
        seat = game.active_index
        ply = len(actions) + 1
        if seat == agent_seat:
            role = "agent"
            if policy == "baseline":
                turn, st = choose_baseline_greedy(game, seat)
            elif policy == "tas":
                turn, st = choose_tas_beam(game, seat, max_plies)
            else:
                raise ValueError(f"Unknown policy: {policy}")
            total_nodes += st["search_nodes"]
            max_depth = max(max_depth, st["max_depth_reached"])
            agent_moves += 1
        else:
            role = "opponent"
            turn = choose_fixed_opponent(game, seat, max_plies)

        rec = serialize_turn(turn, game, seat, ply, role)
        err = step_game(game, turn)
        if err is not None:
            # Should never happen since all candidates pass validate(); guard loudly.
            raise RuntimeError(f"Invalid move in {scenario['id']} ({policy}) ply {ply}: {err}")
        actions.append(rec)

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    winner, is_draw, ranks = compute_standings(game)
    plies = len(actions)
    rounds = max(1, (plies + num_players - 1) // num_players)
    vps = [p.sum_points for p in game.players]
    cards_bought = [len(p.purchased_cards) for p in game.players]
    agent_vp = vps[agent_seat]
    best_opp_vp = max(vps[i] for i in range(num_players) if i != agent_seat)
    vp_margin = agent_vp - best_opp_vp

    if winner == agent_seat:
        outcome = "win"
        solved = True
        final_score = 200 + 15 * vp_margin - rounds
    elif is_draw:
        outcome = "draw"
        solved = False
        final_score = 15 * vp_margin
    else:
        outcome = "loss"
        solved = False
        final_score = -200 + 15 * vp_margin + rounds

    final_state = game.as_serializable_data()
    actions_sha256 = sha256_json(actions)
    state_sha256 = sha256_json(final_state)
    determinism_hash = sha256_json(
        {
            "game_id": GAME_ID,
            "scenario_id": scenario["id"],
            "policy": policy,
            "start_state_hash": start_state_hash,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
            "final_score": final_score,
        }
    )

    level_id = f"{scenario['id']}_{policy}"
    agent_id = "greedy_vp_baseline" if policy == "baseline" else "tas_lookahead_beam"
    vp_summary = "/".join(f"P{i}:{vps[i]}({cards_bought[i]}c)" for i in range(num_players))

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": level_id,
        "rng_seed": scenario["rng_seed"],
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": int(final_score),
        "frames_or_moves": int(plies),
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": determinism_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,
        "solved": bool(solved),
        "is_cleared": bool(solved),
        "notes": (
            f"{scenario['name']} | policy={policy} | opp=opp_fixed_balanced | "
            f"outcome={outcome} | vps={vp_summary} | margin={vp_margin} | "
            f"plies={plies} ({rounds}r) | score={final_score} | "
            f"verified step-by-step against unmodified upstream game_model.game.Game."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": UPSTREAM_LICENSE,
            "scenario_id": scenario["id"],
            "scenario_name": scenario["name"],
            "scenario_kind": scenario["kind"],
            "difficulty_tier": scenario["difficulty"],
            "player_count": num_players,
            "agent_seat": agent_seat,
            "warmup_plies": scenario["warmup_plies"],
            "policy": policy,
            "opponent": "opp_fixed_balanced",
            "outcome": outcome,
            "winner": f"P{winner}" if winner is not None else None,
            "is_draw": bool(is_draw),
            "solved": bool(solved),
            "is_cleared": bool(solved),
            "plies": int(plies),
            "rounds": int(rounds),
            "max_plies": int(max_plies),
            "agent_moves": int(agent_moves),
            "final_vps": {f"P{i}": int(vps[i]) for i in range(num_players)},
            "final_cards_bought": {f"P{i}": int(cards_bought[i]) for i in range(num_players)},
            "final_nobles": {f"P{i}": len(game.players[i].claimed_nobles) for i in range(num_players)},
            "vp_margin": int(vp_margin),
            "search_nodes": int(total_nodes),
            "max_depth_reached": int(max_depth),
            "elapsed_ms": elapsed_ms,
            "start_state_hash": start_state_hash,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out-dir",
        type=str,
        default=str(REPO_ROOT / "submissions" / "runs"),
        help="Directory to write ext_py_splendor_*.json replay files",
    )
    parser.add_argument(
        "--summary-path",
        type=str,
        default=str(ADAPTER_DIR / "summary.json"),
        help="Path to write adapter summary.json",
    )
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    summary_path = Path(args.summary_path)
    summary_path.parent.mkdir(parents=True, exist_ok=True)

    rows = []
    double_run_ok = 0
    total_runs = 0

    for sc in SCENARIOS:
        for policy in ("baseline", "tas"):
            total_runs += 1
            r1 = run_episode(sc, policy)
            r2 = run_episode(sc, policy)
            match = (
                r1["determinism_hash"] == r2["determinism_hash"]
                and r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
                and r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
                and r1["final_score"] == r2["final_score"]
            )
            if not match:
                raise RuntimeError(
                    f"Determinism mismatch on {sc['id']} ({policy}): "
                    f"{r1['determinism_hash']} vs {r2['determinism_hash']}"
                )
            r1["verified_double_run"] = True
            double_run_ok += 1

            fname = f"{GAME_ID}_{sc['id']}_{policy}.json"
            fpath = out_dir / fname
            with open(fpath, "w", encoding="utf-8") as f:
                json.dump(r1, f, indent=2)

            ex = r1["extra"]
            print(
                f"[OK] {fname}: outcome={ex['outcome']} score={r1['final_score']} "
                f"vps={ex['final_vps']} plies={ex['plies']} nodes={ex['search_nodes']} "
                f"ms={ex['elapsed_ms']} hash={r1['determinism_hash'][:19]}..."
            )
            rows.append(
                {
                    "filename": fname,
                    "scenario_id": sc["id"],
                    "scenario_name": sc["name"],
                    "player_count": sc["player_count"],
                    "agent_seat": sc["agent_seat"],
                    "policy": policy,
                    "outcome": ex["outcome"],
                    "solved": r1["solved"],
                    "final_score": r1["final_score"],
                    "vp_margin": ex["vp_margin"],
                    "final_vps": ex["final_vps"],
                    "final_cards_bought": ex["final_cards_bought"],
                    "plies": ex["plies"],
                    "rounds": ex["rounds"],
                    "search_nodes": ex["search_nodes"],
                    "elapsed_ms": ex["elapsed_ms"],
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": ex["actions_sha256"],
                    "state_sha256": ex["state_sha256"],
                    "verified_double_run": True,
                }
            )

    base_wins = sum(1 for r in rows if r["policy"] == "baseline" and r["solved"])
    tas_wins = sum(1 for r in rows if r["policy"] == "tas" and r["solved"])
    base_avg_score = round(sum(r["final_score"] for r in rows if r["policy"] == "baseline") / len(SCENARIOS), 2)
    tas_avg_score = round(sum(r["final_score"] for r in rows if r["policy"] == "tas") / len(SCENARIOS), 2)

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "scenario_count": len(SCENARIOS),
        "total_runs": total_runs,
        "double_run_verified": f"{double_run_ok}/{total_runs}",
        "baseline_wins": base_wins,
        "tas_wins": tas_wins,
        "baseline_avg_score": base_avg_score,
        "tas_avg_score": tas_avg_score,
        "metric_label": METRIC_LABEL,
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "results": rows,
    }
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    print(
        f"\nSUMMARY: {len(SCENARIOS)} scenarios | "
        f"baseline wins={base_wins}/{len(SCENARIOS)} (avg {base_avg_score}) | "
        f"tas wins={tas_wins}/{len(SCENARIOS)} (avg {tas_avg_score}) | "
        f"double_run={double_run_ok}/{total_runs}"
    )


if __name__ == "__main__":
    main()
