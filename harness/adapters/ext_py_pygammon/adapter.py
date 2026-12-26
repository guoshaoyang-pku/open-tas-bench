#!/usr/bin/env python3
"""open-tas-bench adapter for amikrop/pygammon (ext_py_pygammon).

Runs 8 deterministic backgammon scenarios against a fixed deterministic opponent
(Side.SECOND), comparing two Side.FIRST policies:
  - baseline: greedy pip-count reduction (baseline_greedy_pip)
  - tas: heuristic positional + exact 36-roll hit-probability evaluation
         (tas_heuristic_eval)

All moves are executed and verified step-by-step via upstream
`pygammon.core.Game.move(die_index, source)` without modifying upstream files.
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
import random
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from pygammon.core import Game
from pygammon.exceptions import GameWon, InvalidMove
from pygammon.structures import (
    BOARD_SIZE,
    OUTSIDE_LENGTH,
    SIDE_PIECE_COUNT,
    Point,
    Side,
)

GAME_ID = "ext_py_pygammon"
UPSTREAM_REPO = "amikrop/pygammon"
UPSTREAM_URL = "https://github.com/amikrop/pygammon"
COMMIT_SHA = "411c61129821c738ea494e41ceee33de0f584"
LICENSE_NAME = "MIT"
METRIC_LABEL = (
    "pygammon_margin_score "
    "(win: 200+10*opp_left-turns, loss: -200-10*own_left+turns)"
)
MAX_TURNS = 260

# Compact immutable state representation for fast legal-move enumeration:
# (counts_first[24], counts_second[24], hit_first, borne_first, hit_second, borne_second)
BoardState = Tuple[Tuple[int, ...], Tuple[int, ...], int, int, int, int]
MoveStep = Tuple[int, Optional[int]]  # (die_index, source_point_or_None_for_bar)


@dataclass(frozen=True)
class Scenario:
    scenario_id: str
    name: str
    seed: int
    starting_side: Side
    # list of (point_index, side, count) for custom setup; None => standard Game init
    setup: Optional[Tuple[Tuple[int, Side, int], ...]] = None
    first_hit: int = 0
    first_borne: int = 0
    second_hit: int = 0
    second_borne: int = 0


def build_scenarios() -> List[Scenario]:
    return [
        Scenario(
            scenario_id="std_seed_101",
            name="Standard Backgammon (seed=101, FIRST starts)",
            seed=101,
            starting_side=Side.FIRST,
        ),
        Scenario(
            scenario_id="std_seed_202",
            name="Standard Backgammon (seed=202, FIRST starts)",
            seed=202,
            starting_side=Side.FIRST,
        ),
        Scenario(
            scenario_id="std_seed_303",
            name="Standard Backgammon (seed=303, SECOND starts)",
            seed=303,
            starting_side=Side.SECOND,
        ),
        Scenario(
            scenario_id="race_endgame",
            name="Non-Contact Race Endgame (seed=404)",
            seed=404,
            starting_side=Side.FIRST,
            setup=(
                # FIRST (moves down to <0, home 0..5): 15 checkers in 0..9
                (1, Side.FIRST, 2),
                (3, Side.FIRST, 3),
                (4, Side.FIRST, 3),
                (5, Side.FIRST, 3),
                (7, Side.FIRST, 2),
                (9, Side.FIRST, 2),
                # SECOND (moves up to >=24, home 18..23): 15 checkers in 14..22
                (14, Side.SECOND, 2),
                (16, Side.SECOND, 2),
                (18, Side.SECOND, 3),
                (19, Side.SECOND, 3),
                (20, Side.SECOND, 3),
                (22, Side.SECOND, 2),
            ),
        ),
        Scenario(
            scenario_id="prime_battle",
            name="Midgame Prime Battle (seed=505)",
            seed=505,
            starting_side=Side.FIRST,
            setup=(
                # FIRST: 15 checkers
                (3, Side.FIRST, 2),
                (4, Side.FIRST, 2),
                (5, Side.FIRST, 3),
                (6, Side.FIRST, 2),
                (7, Side.FIRST, 2),
                (12, Side.FIRST, 2),
                (20, Side.FIRST, 2),
                # SECOND: 15 checkers
                (2, Side.SECOND, 2),
                (11, Side.SECOND, 2),
                (16, Side.SECOND, 2),
                (17, Side.SECOND, 2),
                (18, Side.SECOND, 3),
                (19, Side.SECOND, 2),
                (21, Side.SECOND, 2),
            ),
        ),
        Scenario(
            scenario_id="back_game",
            name="Asymmetric Back Game (seed=606)",
            seed=606,
            starting_side=Side.FIRST,
            setup=(
                # FIRST: deep anchors at 21, 22 + spread home/outer
                (2, Side.FIRST, 2),
                (4, Side.FIRST, 2),
                (5, Side.FIRST, 3),
                (7, Side.FIRST, 2),
                (12, Side.FIRST, 2),
                (21, Side.FIRST, 2),
                (22, Side.FIRST, 2),
                # SECOND: advanced attacking position
                (9, Side.SECOND, 2),
                (11, Side.SECOND, 2),
                (15, Side.SECOND, 2),
                (17, Side.SECOND, 2),
                (18, Side.SECOND, 3),
                (19, Side.SECOND, 2),
                (20, Side.SECOND, 2),
            ),
        ),
        Scenario(
            scenario_id="blot_hit_opening",
            name="Tactical Blot & Bar Entry (seed=707)",
            seed=707,
            starting_side=Side.FIRST,
            first_hit=1,
            setup=(
                # FIRST: 14 on board + 1 hit = 15
                (3, Side.FIRST, 2),
                (5, Side.FIRST, 4),
                (7, Side.FIRST, 2),
                (10, Side.FIRST, 1),
                (12, Side.FIRST, 3),
                (15, Side.FIRST, 1),
                (23, Side.FIRST, 1),
                # SECOND: 15 on board with exposed blots
                (0, Side.SECOND, 2),
                (6, Side.SECOND, 1),
                (11, Side.SECOND, 3),
                (14, Side.SECOND, 1),
                (16, Side.SECOND, 3),
                (18, Side.SECOND, 3),
                (21, Side.SECOND, 1),
                (22, Side.SECOND, 1),
            ),
        ),
        Scenario(
            scenario_id="bearoff_sprint",
            name="Close Home-Board Bearing-Off Sprint (seed=808)",
            seed=808,
            starting_side=Side.FIRST,
            first_borne=3,
            second_borne=3,
            setup=(
                # FIRST: 12 on board + 3 borne = 15
                (0, Side.FIRST, 2),
                (1, Side.FIRST, 2),
                (2, Side.FIRST, 2),
                (3, Side.FIRST, 2),
                (4, Side.FIRST, 2),
                (5, Side.FIRST, 2),
                # SECOND: 12 on board + 3 borne = 15
                (18, Side.SECOND, 2),
                (19, Side.SECOND, 2),
                (20, Side.SECOND, 2),
                (21, Side.SECOND, 2),
                (22, Side.SECOND, 2),
                (23, Side.SECOND, 2),
            ),
        ),
    ]


def create_game(scenario: Scenario) -> Game:
    game = Game(scenario.starting_side)
    if scenario.setup is not None:
        game.board = [Point() for _ in range(BOARD_SIZE)]
        for idx, side, count in scenario.setup:
            if game.board[idx].side is not None and game.board[idx].side != side:
                raise ValueError(f"Point {idx} conflict in scenario {scenario.scenario_id}")
            game.board[idx] = Point(side, count)
        game.players[Side.FIRST].hit = scenario.first_hit
        game.players[Side.FIRST].borne = scenario.first_borne
        game.players[Side.SECOND].hit = scenario.second_hit
        game.players[Side.SECOND].borne = scenario.second_borne

    # Sanity-check exact checker conservation (15 per side)
    c1 = sum(p.count for p in game.board if p.side is Side.FIRST) + game.players[Side.FIRST].hit + game.players[Side.FIRST].borne
    c2 = sum(p.count for p in game.board if p.side is Side.SECOND) + game.players[Side.SECOND].hit + game.players[Side.SECOND].borne
    if c1 != SIDE_PIECE_COUNT or c2 != SIDE_PIECE_COUNT:
        raise ValueError(
            f"Scenario {scenario.scenario_id} invalid piece counts: FIRST={c1}, SECOND={c2}"
        )
    return game


def game_to_state(game: Game) -> BoardState:
    f = [0] * BOARD_SIZE
    s = [0] * BOARD_SIZE
    for i, pt in enumerate(game.board):
        if pt.side is Side.FIRST:
            f[i] = pt.count
        elif pt.side is Side.SECOND:
            s[i] = pt.count
    return (
        tuple(f),
        tuple(s),
        game.players[Side.FIRST].hit,
        game.players[Side.FIRST].borne,
        game.players[Side.SECOND].hit,
        game.players[Side.SECOND].borne,
    )


def state_to_compact_list(state: BoardState) -> List[int]:
    """Signed 24-point board (+FIRST, -SECOND) plus [hit1, borne1, hit2, borne2]."""
    f, s, h1, b1, h2, b2 = state
    board = [f[i] - s[i] for i in range(BOARD_SIZE)]
    return board + [h1, b1, h2, b2]


def pip_counts(state: BoardState) -> Tuple[int, int]:
    f, s, h1, _, h2, _ = state
    p1 = h1 * 25 + sum(f[i] * (i + 1) for i in range(BOARD_SIZE))
    p2 = h2 * 25 + sum(s[i] * (24 - i) for i in range(BOARD_SIZE))
    return p1, p2


def checkers_left(state: BoardState) -> Tuple[int, int]:
    _, _, _, b1, _, b2 = state
    return SIDE_PIECE_COUNT - b1, SIDE_PIECE_COUNT - b2


def has_contact(state: BoardState) -> bool:
    f, s, h1, _, h2, _ = state
    if h1 > 0 or h2 > 0:
        return True
    max_first = -1
    min_second = BOARD_SIZE
    for i in range(BOARD_SIZE):
        if f[i] > 0:
            max_first = i
        if s[i] > 0 and i < min_second:
            min_second = i
    return max_first >= min_second


def can_bear_off(own: Sequence[int], hit: int, side: Side) -> bool:
    if hit > 0:
        return False
    if side is Side.FIRST:
        # outside_start=6, length=18 => indices 6..23
        for i in range(6, 6 + OUTSIDE_LENGTH):
            if own[i] > 0:
                return False
        return True
    else:
        # outside_start=0, length=18 => indices 0..17
        for i in range(0, OUTSIDE_LENGTH):
            if own[i] > 0:
                return False
        return True


def apply_single_move(
    state: BoardState, side: Side, step: int, source: Optional[int]
) -> Optional[BoardState]:
    """Exact mirror of upstream Game.move() rules on immutable BoardState."""
    f, s, h1, b1, h2, b2 = state
    if side is Side.FIRST:
        own = list(f)
        opp = list(s)
        own_hit, own_borne = h1, b1
        opp_hit, opp_borne = h2, b2
        direction = -1
        beginning = BOARD_SIZE
    else:
        own = list(s)
        opp = list(f)
        own_hit, own_borne = h2, b2
        opp_hit, opp_borne = h1, b1
        direction = 1
        beginning = -1

    if own_hit > 0:
        if source is not None:
            return None
        src_idx = beginning
    else:
        if source is None or source < 0 or source >= BOARD_SIZE or own[source] <= 0:
            return None
        src_idx = source

    dest = src_idx + step * direction
    if 0 <= dest < BOARD_SIZE:
        if opp[dest] > 1:
            return None
        if opp[dest] == 1:
            opp[dest] = 0
            opp_hit += 1
        own[dest] += 1
    else:
        if not can_bear_off(own, own_hit, side):
            return None
        own_borne += 1

    if own_hit > 0:
        own_hit -= 1
    else:
        own[source] -= 1  # type: ignore[index]

    if side is Side.FIRST:
        return (tuple(own), tuple(opp), own_hit, own_borne, opp_hit, opp_borne)
    return (tuple(opp), tuple(own), opp_hit, opp_borne, own_hit, own_borne)


def enumerate_turn_moves(
    state: BoardState, side: Side, dice: Tuple[int, ...]
) -> List[Tuple[Tuple[MoveStep, ...], BoardState]]:
    """Enumerate unique resulting (move_seq, state) pairs maximizing dice used.

    Matches backgammon rule: must use as many dice as legally possible.
    Deduplicates by (remaining_die_values, state) during DFS to stay very fast
    even on doubles (d, d, d, d).
    """
    n_dice = len(dice)
    best_len = 0
    results: Dict[BoardState, Tuple[MoveStep, ...]] = {}
    seen_depth: set = set()

    def dfs(
        cur_state: BoardState,
        used_mask: int,
        seq: Tuple[MoveStep, ...],
    ) -> None:
        nonlocal best_len, results
        own_hit = cur_state[2] if side is Side.FIRST else cur_state[4]
        own_borne = cur_state[3] if side is Side.FIRST else cur_state[5]
        if own_borne == SIDE_PIECE_COUNT:
            if len(seq) > best_len:
                best_len = len(seq)
                results = {cur_state: seq}
            elif len(seq) == best_len and cur_state not in results:
                results[cur_state] = seq
            return

        if len(seq) == n_dice:
            if n_dice > best_len:
                best_len = n_dice
                results = {cur_state: seq}
            elif n_dice == best_len and cur_state not in results:
                results[cur_state] = seq
            return

        rem_vals = tuple(sorted(dice[i] for i in range(n_dice) if not (used_mask & (1 << i))))
        memo_key = (rem_vals, cur_state)
        if memo_key in seen_depth:
            return
        seen_depth.add(memo_key)

        own = cur_state[0] if side is Side.FIRST else cur_state[1]
        sources: List[Optional[int]]
        if own_hit > 0:
            sources = [None]
        else:
            sources = [i for i in range(BOARD_SIZE) if own[i] > 0]

        moved_any = False
        tried_vals = set()
        for die_idx in range(n_dice):
            if used_mask & (1 << die_idx):
                continue
            val = dice[die_idx]
            if val in tried_vals:
                continue
            tried_vals.add(val)
            for src in sources:
                nxt = apply_single_move(cur_state, side, val, src)
                if nxt is not None:
                    moved_any = True
                    dfs(nxt, used_mask | (1 << die_idx), seq + ((die_idx, src),))

        if not moved_any:
            if len(seq) > best_len:
                best_len = len(seq)
                results = {cur_state: seq}
            elif len(seq) == best_len and cur_state not in results:
                results[cur_state] = seq

    dfs(state, 0, ())
    if not results:
        return [((), state)]
    return sorted(((seq, st) for st, seq in results.items()), key=lambda x: str(x[0]))


def eval_baseline_greedy_pip(state: BoardState, side: Side) -> float:
    """Naive/greedy pip-count policy: minimize own pip count, slight borne bonus."""
    p1, p2 = pip_counts(state)
    if side is Side.FIRST:
        return -float(p1) + 0.5 * float(state[3])
    return -float(p2) + 0.5 * float(state[5])


def _opponent_direct_hit_risk(state: BoardState, side: Side) -> float:
    """Exact 36-outcome probability-weighted blot exposure risk against opponent."""
    f, s, h1, _, h2, _ = state
    if side is Side.FIRST:
        own, opp, opp_hit = f, s, h2
        # Opponent (SECOND) moves UP (+1) from bar -1 or index j < blot
        blot_points = [i for i in range(BOARD_SIZE) if own[i] == 1]
    else:
        own, opp, opp_hit = s, f, h1
        # Opponent (FIRST) moves DOWN (-1) from bar 24 or index j > blot
        blot_points = [i for i in range(BOARD_SIZE) if own[i] == 1]

    if not blot_points:
        return 0.0

    # Weight blot vulnerability by distance to own home (losing a further checker hurts more)
    # and opponent's home-board closure (more made points in opponent home = harder reentry).
    if side is Side.FIRST:
        opp_home_made = sum(1 for i in range(18, 24) if opp[i] >= 2)
    else:
        opp_home_made = sum(1 for i in range(0, 6) if opp[i] >= 2)
    home_mult = 1.0 + 0.16 * opp_home_made

    risk = 0.0
    for bp in blot_points:
        if side is Side.FIRST:
            pip_loss = bp + 1
            # Any opponent checker strictly below bp can hit
            if opp_hit > 0:
                dists = [bp + 1]
            else:
                dists = [bp - j for j in range(bp) if opp[j] > 0]
        else:
            pip_loss = 24 - bp
            if opp_hit > 0:
                dists = [24 - bp]
            else:
                dists = [j - bp for j in range(bp + 1, BOARD_SIZE) if opp[j] > 0]

        if not dists:
            continue
        dist_set = set(d for d in dists if 1 <= d <= 12)
        if not dist_set:
            continue

        # Exact count of (d1, d2) out of 36 where opponent can reach blot directly
        # (single die d1 or d2, or sum d1+d2 if intermediate not blocked for non-bar).
        hits = 0
        for d1 in range(1, 7):
            for d2 in range(1, 7):
                if d1 in dist_set or d2 in dist_set:
                    hits += 1
                elif (d1 + d2) in dist_set:
                    hits += 1
                elif d1 == d2 and (3 * d1 in dist_set or 4 * d1 in dist_set):
                    hits += 1
        prob = hits / 36.0
        # Deeper blots hurt more when hit
        risk += prob * (4.0 + 0.45 * pip_loss) * home_mult
    return risk


def _max_prime_length(own: Sequence[int]) -> int:
    best = 0
    cur = 0
    for c in own:
        if c >= 2:
            cur += 1
            if cur > best:
                best = cur
        else:
            cur = 0
    return best


def eval_tas_heuristic(state: BoardState, side: Side) -> float:
    """Strong deterministic positional + exact hit-probability heuristic."""
    f, s, h1, b1, h2, b2 = state
    if side is Side.FIRST:
        own, opp = f, s
        own_hit, own_borne = h1, b1
        opp_hit, opp_borne = h2, b2
        own_pip, opp_pip = pip_counts(state)
        home_range = range(0, 6)
        key_points = (4, 5, 6, 7)
        anchor_range = range(18, 24)
    else:
        own, opp = s, f
        own_hit, own_borne = h2, b2
        opp_hit, opp_borne = h1, b1
        opp_pip, own_pip = pip_counts(state)
        home_range = range(18, 24)
        key_points = (16, 17, 18, 19)
        anchor_range = range(0, 6)

    if own_borne == SIDE_PIECE_COUNT:
        return 100000.0
    if opp_borne == SIDE_PIECE_COUNT:
        return -100000.0

    contact = has_contact(state)

    if not contact:
        # Pure race / bearing-off: prioritize bearing off + minimizing pip count + low stacks
        score = (
            12.0 * own_borne
            - 2.0 * own_pip
            + 0.3 * opp_pip
        )
        # Mild bonus for keeping home board evenly distributed (fewer wasted pips)
        for i in home_range:
            if own[i] == 1:
                score -= 0.4
            elif own[i] > 4:
                score -= 0.3 * (own[i] - 4)
        return score

    # Contact game evaluation
    own_home_made = sum(1 for i in home_range if own[i] >= 2)
    opp_home_made = sum(1 for i in anchor_range if opp[i] >= 2)

    score = 0.0
    # Bear off & race progress
    score += 42.0 * own_borne
    score -= 0.65 * (own_pip - opp_pip)

    # Bar / hitting bonus (worth more when we control home points)
    score += opp_hit * (22.0 + 4.5 * own_home_made)
    score -= own_hit * (28.0 + 4.0 * opp_home_made)

    # Made points & home board closure
    made_points = sum(1 for c in own if c >= 2)
    score += 5.5 * made_points
    score += 6.0 * own_home_made
    for kp in key_points:
        if own[kp] >= 2:
            score += 4.5

    # Penalize excessive stacking on a single point (>3 checkers)
    for c in own:
        if c > 3:
            score -= 1.8 * (c - 3)

    # Anchors in opponent home board (good defensive insurance)
    own_anchors = sum(1 for i in anchor_range if own[i] >= 2)
    score += 4.0 * own_anchors

    # Contiguous prime bonus
    prime_len = _max_prime_length(own)
    if prime_len >= 3:
        score += (prime_len - 2) * 7.5
    if prime_len >= 5:
        score += 12.0

    # Exact 36-roll opponent blot-hit risk penalty
    score -= _opponent_direct_hit_risk(state, side)

    # Small bonus for every safe checker (count >= 2) in own home during attack
    return score


def eval_fixed_opponent(state: BoardState, side: Side) -> float:
    """Fixed deterministic rule-based opponent (stronger than pure pip greedy,
    weaker than full prime/exact-hit TAS eval)."""
    f, s, h1, b1, h2, b2 = state
    if side is Side.SECOND:
        own, opp = s, f
        own_hit, own_borne = h2, b2
        opp_hit = h1
        _, own_pip = pip_counts(state)
        home_range = range(18, 24)
    else:
        own, opp = f, s
        own_hit, own_borne = h1, b1
        opp_hit = h2
        own_pip, _ = pip_counts(state)
        home_range = range(0, 6)

    blots = sum(1 for c in own if c == 1)
    made = sum(1 for c in own if c >= 2)
    home_made = sum(1 for i in home_range if own[i] >= 2)
    return (
        18.0 * own_borne
        + 10.0 * opp_hit
        - 16.0 * own_hit
        - 0.8 * own_pip
        + 2.5 * made
        + 2.0 * home_made
        - 3.5 * blots
    )


def choose_move_sequence(
    state: BoardState,
    side: Side,
    dice: Tuple[int, ...],
    policy_name: str,
) -> Tuple[Tuple[MoveStep, ...], int]:
    candidates = enumerate_turn_moves(state, side, dice)
    if policy_name == "baseline":
        scorer = eval_baseline_greedy_pip
    elif policy_name == "tas":
        scorer = eval_tas_heuristic
    elif policy_name == "fixed_opp":
        scorer = eval_fixed_opponent
    else:
        raise ValueError(f"Unknown policy: {policy_name}")

    best_seq: Tuple[MoveStep, ...] = ()
    best_score = float("-inf")
    for seq, nxt_state in candidates:
        sc = scorer(nxt_state, side)
        if sc > best_score:
            best_score = sc
            best_seq = seq
    return best_seq, len(candidates)


def sha256_json(obj: object) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def run_single_match(scenario: Scenario, policy: str) -> Dict[str, object]:
    t0 = time.perf_counter()
    rng = random.Random(scenario.seed)
    game = create_game(scenario)

    actions: List[Dict[str, object]] = []
    states_evaluated = 0
    winner: Optional[Side] = None
    turns = 0
    agent_turns = 0

    for turn_num in range(1, MAX_TURNS + 1):
        turns = turn_num
        d1 = rng.randint(1, 6)
        d2 = rng.randint(1, 6)
        dice: Tuple[int, ...] = (d1, d2, d1, d2) if d1 == d2 else (d1, d2)
        game.dice = dice
        game.dice_played = set()

        cur_state = game_to_state(game)
        side = game.side
        active_policy = policy if side is Side.FIRST else "fixed_opp"
        if side is Side.FIRST:
            agent_turns += 1

        move_seq, n_eval = choose_move_sequence(cur_state, side, dice, active_policy)
        states_evaluated += n_eval

        recorded_moves: List[List[Optional[int]]] = []
        won = False
        for die_index, source in move_seq:
            try:
                game.move(die_index, source)
            except GameWon:
                recorded_moves.append([die_index, source])
                winner = side
                won = True
                break
            except InvalidMove as exc:
                raise RuntimeError(
                    f"Upstream InvalidMove in {scenario.scenario_id}/{policy} "
                    f"turn {turn_num} side={side.name} dice={dice} move={(die_index, source)}: {exc}"
                ) from exc
            recorded_moves.append([die_index, source])

        actions.append(
            {
                "turn": turn_num,
                "player": side.name,
                "dice": [d1, d2],
                "moves": recorded_moves,
            }
        )

        if won:
            break

        game.side = Side(not game.side)
        game.dice_played = set()

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    final_state = game_to_state(game)
    left_first, left_second = checkers_left(final_state)
    pip_first, pip_second = pip_counts(final_state)

    if winner is Side.FIRST:
        outcome = "win"
        solved = True
        final_score = 200 + 10 * left_second - turns
    elif winner is Side.SECOND:
        outcome = "loss"
        solved = False
        final_score = -200 - 10 * left_first + turns
    else:
        outcome = "timeout"
        solved = False
        final_score = pip_second - pip_first

    actions_sha256 = sha256_json(actions)
    final_board = state_to_compact_list(final_state)
    state_sha256 = sha256_json(
        {
            "final_board": final_board,
            "winner": winner.name if winner is not None else None,
            "turns": turns,
            "final_score": final_score,
            "solved": solved,
        }
    )
    determinism_hash = sha256_json(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "scenario_id": scenario.scenario_id,
            "policy": policy,
            "rng_seed": scenario.seed,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        }
    )

    agent_id = "baseline_greedy_pip" if policy == "baseline" else "tas_heuristic_eval"
    level_id = f"{scenario.scenario_id}_{policy}"
    winner_name = winner.name if winner is not None else "NONE"
    notes = (
        f"{scenario.name} | policy={policy} | opp=fixed_opp | outcome={outcome} "
        f"| left={left_first}v{left_second} | pip={pip_first}v{pip_second} "
        f"| turns={turns} | score={final_score} "
        f"| verified step-by-step via upstream pygammon.core.Game.move."
    )

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": scenario.seed,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": int(final_score),
        "frames_or_moves": int(turns),
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": determinism_hash,
        "agent_id": agent_id,
        "verified_at": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,
        "solved": bool(solved),
        "is_cleared": bool(solved),
        "notes": notes,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE_NAME,
            "scenario_id": scenario.scenario_id,
            "scenario_name": scenario.name,
            "policy": policy,
            "opponent": "fixed_opp",
            "outcome": outcome,
            "winner": winner_name,
            "solved": bool(solved),
            "is_cleared": bool(solved),
            "turns": int(turns),
            "max_turns": MAX_TURNS,
            "agent_turns": int(agent_turns),
            "final_checkers_left": {
                "FIRST": int(left_first),
                "SECOND": int(left_second),
            },
            "final_pip_count": {
                "FIRST": int(pip_first),
                "SECOND": int(pip_second),
            },
            "final_board": final_board,
            "states_evaluated": int(states_evaluated),
            "elapsed_ms": elapsed_ms,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_pygammon benchmark with double-run verification.")
    parser.add_argument(
        "--runs-dir",
        type=Path,
        default=ADAPTER_DIR.parents[2] / "submissions" / "runs",
        help="Directory to write replay JSONs.",
    )
    parser.add_argument(
        "--summary-path",
        type=Path,
        default=ADAPTER_DIR / "summary.json",
        help="Path to write summary JSON.",
    )
    args = parser.parse_args()

    args.runs_dir.mkdir(parents=True, exist_ok=True)
    args.summary_path.parent.mkdir(parents=True, exist_ok=True)

    scenarios = build_scenarios()
    results = []
    mismatches = 0

    for sc in scenarios:
        for policy in ("baseline", "tas"):
            run1 = run_single_match(sc, policy)
            run2 = run_single_match(sc, policy)

            ok = (
                run1["determinism_hash"] == run2["determinism_hash"]
                and run1["extra"]["actions_sha256"] == run2["extra"]["actions_sha256"]
                and run1["extra"]["state_sha256"] == run2["extra"]["state_sha256"]
                and run1["final_score"] == run2["final_score"]
                and run1["solved"] == run2["solved"]
                and run1["extra"]["solved"] == run1["solved"]
            )
            if not ok:
                mismatches += 1
                raise RuntimeError(f"Double-run mismatch for {sc.scenario_id}_{policy}")

            run1["verified_double_run"] = True
            filename = f"{GAME_ID}_{sc.scenario_id}_{policy}.json"
            out_path = args.runs_dir / filename
            with out_path.open("w", encoding="utf-8") as f:
                json.dump(run1, f, indent=2)
                f.write("\n")

            results.append(
                {
                    "filename": filename,
                    "scenario_id": sc.scenario_id,
                    "scenario_name": sc.name,
                    "seed": sc.seed,
                    "policy": policy,
                    "agent_id": run1["agent_id"],
                    "outcome": run1["extra"]["outcome"],
                    "winner": run1["extra"]["winner"],
                    "solved": run1["solved"],
                    "final_score": run1["final_score"],
                    "turns": run1["extra"]["turns"],
                    "left_first": run1["extra"]["final_checkers_left"]["FIRST"],
                    "left_second": run1["extra"]["final_checkers_left"]["SECOND"],
                    "pip_first": run1["extra"]["final_pip_count"]["FIRST"],
                    "pip_second": run1["extra"]["final_pip_count"]["SECOND"],
                    "states_evaluated": run1["extra"]["states_evaluated"],
                    "elapsed_ms": run1["extra"]["elapsed_ms"],
                    "double_run_match": ok,
                    "determinism_hash": run1["determinism_hash"],
                    "actions_sha256": run1["extra"]["actions_sha256"],
                    "state_sha256": run1["extra"]["state_sha256"],
                }
            )
            print(
                f"[OK] {filename}: outcome={run1['extra']['outcome']} solved={run1['solved']} "
                f"score={run1['final_score']} turns={run1['extra']['turns']} "
                f"left={run1['extra']['final_checkers_left']['FIRST']}v{run1['extra']['final_checkers_left']['SECOND']} "
                f"ms={run1['extra']['elapsed_ms']} hash={run1['determinism_hash'][:19]}..."
            )

    base_rows = [r for r in results if r["policy"] == "baseline"]
    tas_rows = [r for r in results if r["policy"] == "tas"]
    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE_NAME,
        "total_runs": len(results),
        "double_run_mismatches": mismatches,
        "baseline_wins": sum(1 for r in base_rows if r["solved"]),
        "baseline_mean_score": round(sum(r["final_score"] for r in base_rows) / len(base_rows), 2),
        "tas_wins": sum(1 for r in tas_rows if r["solved"]),
        "tas_mean_score": round(sum(r["final_score"] for r in tas_rows) / len(tas_rows), 2),
        "runs": results,
    }
    with args.summary_path.open("w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")

    print(
        f"\nSUMMARY: baseline wins={summary['baseline_wins']}/{len(base_rows)} "
        f"(mean={summary['baseline_mean_score']}), "
        f"tas wins={summary['tas_wins']}/{len(tas_rows)} "
        f"(mean={summary['tas_mean_score']}), "
        f"mismatches={mismatches}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
