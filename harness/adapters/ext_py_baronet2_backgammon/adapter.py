#!/usr/bin/env python3
"""open-tas-bench adapter for baronet2/Backgammon (MIT, commit 58b8b30c9903).

Adapts the unmodified upstream Python 3 Backgammon engine (`upstream/board.py`,
`upstream/dice.py`, `upstream/game.py`) with:
  - Deterministic RNG shim on `dice.roll_die()` / `dice.roll_dice()`
  - Stdin prompt shim on `game.prompt_for_input_from_list()`
  - Deduplicated legal-turn generation strictly matching upstream rules
  - 8 diverse seeded Backgammon games x 2 policies (`baseline` vs `tas`)
    against a fixed deterministic opponent (`fixed_opp`)
  - 100% double-run verification on determinism_hash, actions_sha256, state_sha256
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import random
import sys
import time
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

import board as up_board  # type: ignore  # noqa: E402
import dice as up_dice  # type: ignore  # noqa: E402
import game as up_game  # type: ignore  # noqa: E402

GAME_ID = "ext_py_baronet2_backgammon"
COMMIT_SHA = "58b8b30c9903dbd224587c54890f4402ae4539da"
UPSTREAM_REPO = "baronet2/Backgammon"
UPSTREAM_URL = "https://github.com/baronet2/Backgammon"
LICENSE = "MIT"
METRIC_LABEL = "backgammon_margin_score (win: 200+10*opp_left-turns, loss: -200-10*own_left+turns)"
MAX_TURNS = 250

SCENARIOS = [
    {"id": f"seed_{s}", "name": f"Standard Backgammon (seed={s})", "rng_seed": s}
    for s in (101, 202, 303, 404, 505, 606, 707, 808)
]


def _sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


class DeterministicEnvShim:
    """Temporarily shims upstream dice RNG and stdin prompt_for_input_from_list."""

    def __init__(self, rng_seed: int, input_queue: list[str] | None = None) -> None:
        self.rng = random.Random(rng_seed)
        self.input_queue = input_queue if input_queue is not None else []
        self._orig_roll_die = None
        self._orig_roll_dice = None
        self._orig_game_roll_die = None
        self._orig_game_roll_dice = None
        self._orig_prompt = None

    def _roll_die(self) -> int:
        return self.rng.randint(1, 6)

    def _roll_dice(self) -> tuple[int, int]:
        return self._roll_die(), self._roll_die()

    def _prompt(self, options: set) -> str:
        str_opts = {str(x) for x in options}
        if not self.input_queue:
            raise RuntimeError(f"Stdin shim queue exhausted (options={sorted(options)})")
        val = str(self.input_queue.pop(0))
        if val not in str_opts:
            raise RuntimeError(f"Stdin shim value {val!r} not in valid options {sorted(options)}")
        return val

    def __enter__(self) -> "DeterministicEnvShim":
        self._orig_roll_die = up_dice.roll_die
        self._orig_roll_dice = up_dice.roll_dice
        self._orig_game_roll_die = up_game.roll_die
        self._orig_game_roll_dice = up_game.roll_dice
        self._orig_prompt = up_game.prompt_for_input_from_list
        up_dice.roll_die = self._roll_die
        up_dice.roll_dice = self._roll_dice
        up_game.roll_die = self._roll_die
        up_game.roll_dice = self._roll_dice
        up_game.prompt_for_input_from_list = self._prompt
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        up_dice.roll_die = self._orig_roll_die
        up_dice.roll_dice = self._orig_roll_dice
        up_game.roll_die = self._orig_game_roll_die
        up_game.roll_dice = self._orig_game_roll_dice
        up_game.prompt_for_input_from_list = self._orig_prompt


def _move_die_used(move: tuple[int, int]) -> int:
    s, e = move
    sc = max(min(s, 25), 0)
    ec = max(min(e, 25), 0)
    return abs(ec - sc)


def _raw_die(move: tuple[int, int]) -> int:
    return abs(move[1] - move[0])


def generate_unique_legal_turns(
    game_state: up_board.Backgammon, dice_list: list[int]
) -> list[tuple[list[tuple[int, int]], list[int]]]:
    """Generate legal turns strictly matching upstream board.py rules, deduplicated by afterstate."""
    is_white = game_state.white_to_move

    # BFS/DFS with memoization on (board_tuple, remaining_dice_tuple)
    visited: set[tuple[tuple[int, ...], tuple[int, ...]]] = set()
    best_len = 0
    best_sum = 0
    # map afterstate board_tuple -> (first_canonical_turn, board_list)
    afterstates: dict[tuple[int, ...], list[tuple[int, int]]] = {}
    partial_moves_1: list[tuple[int, list[tuple[int, int]], list[int]]] = []

    dice_sorted_init = tuple(sorted(dice_list, reverse=True))
    stack: list[tuple[list[int], tuple[int, ...], list[tuple[int, int]]]] = [
        (game_state.board[:], dice_sorted_init, [])
    ]

    while stack:
        b, rem, seq = stack.pop()
        state_key = (tuple(b), rem)
        if state_key in visited:
            continue
        visited.add(state_key)

        g = up_board.Backgammon(b[:], is_white)
        if (is_white and g.white_won) or (not is_white and g.black_won):
            tlen = len(seq)
            tsum = sum(_move_die_used(m) for m in seq)
            if tlen > best_len or (tlen == best_len and tsum > best_sum):
                best_len = tlen
                best_sum = tsum
                afterstates.clear()
                afterstates[tuple(b)] = seq
            elif tlen == best_len and tsum == best_sum:
                bt = tuple(b)
                if bt not in afterstates:
                    afterstates[bt] = seq
            continue

        if not rem:
            tlen = len(seq)
            tsum = sum(_move_die_used(m) for m in seq)
            if tlen > best_len or (tlen == best_len and tsum > best_sum):
                best_len = tlen
                best_sum = tsum
                afterstates.clear()
                afterstates[tuple(b)] = seq
            elif tlen == best_len and tsum == best_sum:
                bt = tuple(b)
                if bt not in afterstates:
                    afterstates[bt] = seq
            continue

        unique_dice = sorted(set(rem), reverse=True)
        valid_moves = g.generate_valid_moves(unique_dice)
        if not valid_moves:
            tlen = len(seq)
            tsum = sum(_move_die_used(m) for m in seq)
            if tlen == 1:
                partial_moves_1.append((_raw_die(seq[0]), seq, b))
            if tlen > best_len or (tlen == best_len and tsum > best_sum):
                best_len = tlen
                best_sum = tsum
                afterstates.clear()
                if tlen > 0:
                    afterstates[tuple(b)] = seq
            elif tlen == best_len and tsum == best_sum and tlen > 0:
                bt = tuple(b)
                if bt not in afterstates:
                    afterstates[bt] = seq
            continue

        for mv in valid_moves:
            d = _raw_die(mv)
            rem_list = list(rem)
            rem_list.remove(d)
            g2 = g.copy()
            g2.move(*mv)
            stack.append((g2.board, tuple(rem_list), seq + [mv]))

    if best_len == 0 or not afterstates:
        return []

    if best_len == 1:
        has_win = any(
            (is_white and up_board.Backgammon(list(bt), True).white_won)
            or (not is_white and up_board.Backgammon(list(bt), False).black_won)
            for bt in afterstates
        )
        if not has_win and partial_moves_1:
            max_raw = max(_raw_die(seq[0]) for seq in afterstates.values())
            afterstates = {bt: seq for bt, seq in afterstates.items() if _raw_die(seq[0]) == max_raw}

    return [(seq, list(bt)) for bt, seq in sorted(afterstates.items(), key=lambda kv: kv[1])]


def count_checkers(b: list[int]) -> tuple[int, int]:
    """Return (white_checkers_on_board_or_bar, black_checkers_on_board_or_bar)."""
    w = sum(x for x in b if x > 0)
    k = sum(-x for x in b if x < 0)
    return w, k


def pip_counts(b: list[int]) -> tuple[int, int]:
    """Return (white_pip_count, black_pip_count)."""
    wp = sum(x * (25 - i) for i, x in enumerate(b) if x > 0)
    bp = sum((-x) * i for i, x in enumerate(b) if x < 0)
    return wp, bp


def eval_baseline_white(b: list[int]) -> float:
    """Naive greedy pip-advance baseline for White (ignores safety, anchors, primes)."""
    w_left, k_left = count_checkers(b)
    if w_left == 0:
        return 100000.0
    wp, _ = pip_counts(b)
    w_off = 15 - w_left
    return -float(wp) + 30.0 * w_off + 2.0 * (-b[25])


def _opponent_can_hit_prob(b: list[int], target_pt: int) -> float:
    """Approximate probability (0..1) that Black hits a White blot at target_pt on next roll."""
    # Black moves from higher index toward 0; bar is index 25.
    direct_dice = 0
    for d in range(1, 7):
        src = target_pt + d
        if src <= 25 and b[src] < 0:
            direct_dice += 1
    if direct_dice >= 6:
        p = 1.0
    else:
        # Approximate probability of rolling at least one of `direct_dice` faces on 2 dice
        p = 1.0 - ((6 - direct_dice) / 6.0) ** 2
    # Add small combo probability if Black has checkers 7..12 pips behind
    if b[25] == 0:
        combo = 0
        for d in range(7, 13):
            src = target_pt + d
            if src <= 24 and b[src] < 0:
                combo += 1
        p = min(1.0, p + 0.03 * combo)
    return p


def _longest_prime(b: list[int], is_white: bool) -> int:
    best = 0
    cur = 0
    for i in range(1, 25):
        made = (b[i] >= 2) if is_white else (b[i] <= -2)
        if made:
            cur += 1
            if cur > best:
                best = cur
        else:
            cur = 0
    return best


def eval_tas_white(b: list[int]) -> float:
    """Strong TAS afterstate equity for White: race, bar, blots/hit-risk, anchors, primes, bear-off."""
    w_left, k_left = count_checkers(b)
    if w_left == 0:
        return 100000.0 + k_left * 50.0
    if k_left == 0:
        return -100000.0

    wp, bp = pip_counts(b)
    w_bar = b[0]
    b_bar = -b[25]
    w_off = 15 - w_left
    b_off = 15 - k_left

    # Determine whether contact still exists
    w_indices = [i for i in range(0, 25) if b[i] > 0]
    b_indices = [i for i in range(1, 26) if b[i] < 0]
    w_min = min(w_indices) if w_indices else 25
    b_max = max(b_indices) if b_indices else 0
    in_contact = (w_min < b_max) or w_bar > 0 or b_bar > 0

    score = 0.0

    # Pip race differential
    if in_contact:
        score += 0.55 * (bp - wp)
    else:
        # Pure race / bear-off: strongly prioritize pip lead and bearing off
        score += 1.45 * (bp - wp)
        score += 35.0 * (w_off - b_off)
        # Penalize checkers left on high points (farthest from bearing off)
        for i in range(19, 25):
            if b[i] > 0:
                score -= 0.4 * b[i] * (25 - i)
        return score

    # Bar pressure
    score -= 28.0 * w_bar
    score += 24.0 * b_bar

    # Home board strength (points 19..24 for White; indices 20=5pt, 21=4pt, 22=3pt, 19=6pt)
    w_home_made = sum(1 for i in range(19, 25) if b[i] >= 2)
    b_home_made = sum(1 for i in range(1, 7) if b[i] <= -2)
    score += 5.5 * w_home_made
    # Extra value for hitting while opponent has a weak home board, and for closing own home board
    if b_bar > 0:
        score += 4.5 * w_home_made
    score -= 2.2 * b_home_made * w_bar

    # Bearing off during contact
    score += 22.0 * (w_off - b_off)

    # Made points, golden anchors, and key points (5-pt=20, 4-pt=21, bar-pt=18)
    home_weights = {18: 4.0, 19: 5.5, 20: 8.0, 21: 6.5, 22: 4.5, 23: 2.5, 24: 1.5}
    anchor_weights = {1: 2.0, 2: 2.5, 3: 3.5, 4: 6.0, 5: 7.5, 6: 3.0}
    for i in range(1, 25):
        cnt = b[i]
        if cnt >= 2:
            if i in home_weights:
                score += home_weights[i]
            elif i in anchor_weights:
                score += anchor_weights[i]
            else:
                score += 2.2
            # Over-stacking penalty (>3 checkers reduces builders/flexibility)
            if cnt >= 4 and i not in (19, 20, 21):
                score -= 1.8 * (cnt - 3)
            elif cnt >= 5:
                score -= 1.5 * (cnt - 4)
        elif cnt == 1:
            # Blot exposed to opponent hit
            if i < b_max or b_bar > 0:
                hit_p = _opponent_can_hit_prob(b, i)
                # Deeper checkers cost more pips if sent to bar
                pip_loss_factor = 1.0 + 0.06 * i
                home_danger = 1.0 + 0.22 * b_home_made
                score -= 14.5 * hit_p * pip_loss_factor * home_danger
            else:
                score -= 1.0

    # Prime bonus (consecutive made points)
    w_prime = _longest_prime(b, True)
    if w_prime >= 3:
        score += {3: 4.5, 4: 11.0, 5: 20.0, 6: 34.0}.get(w_prime, 34.0)
    b_prime = _longest_prime(b, False)
    if b_prime >= 4:
        score -= {4: 8.0, 5: 16.0, 6: 26.0}.get(b_prime, 26.0)

    return score


def eval_fixed_opp_black(b: list[int]) -> float:
    """Fixed deterministic opponent heuristic for Black (moves toward index 0)."""
    w_left, k_left = count_checkers(b)
    if k_left == 0:
        return 100000.0
    if w_left == 0:
        return -100000.0
    wp, bp = pip_counts(b)
    b_off = 15 - k_left
    score = 0.65 * (wp - bp) + 20.0 * b_off + 14.0 * b[0] - 14.0 * (-b[25])
    # Slightly favor made points and penalize blots
    for i in range(1, 25):
        if b[i] <= -2:
            score += 3.0 if 1 <= i <= 6 else 1.5
        elif b[i] == -1:
            score -= 3.8
    return score


def choose_turn(
    game_state: up_board.Backgammon,
    dice_list: list[int],
    policy: str,
) -> tuple[list[tuple[int, int]], list[int], int]:
    """Return (chosen_move_seq, afterstate_board, states_evaluated)."""
    turns = generate_unique_legal_turns(game_state, dice_list)
    if not turns:
        return [], game_state.board[:], 0
    if len(turns) == 1:
        return turns[0][0], turns[0][1], 1

    if policy == "baseline":
        scorer = eval_baseline_white
    elif policy == "tas":
        scorer = eval_tas_white
    elif policy == "fixed_opp":
        scorer = eval_fixed_opp_black
    else:
        raise ValueError(f"Unknown policy: {policy}")

    best_score = -1e18
    best_seq = turns[0][0]
    best_board = turns[0][1]
    for seq, after_b in turns:
        sc = scorer(after_b)
        if sc > best_score:
            best_score = sc
            best_seq = seq
            best_board = after_b
    return best_seq, best_board, len(turns)


def _compute_final_score(solved: bool, w_left: int, k_left: int, turns: int) -> int:
    if solved:
        return 200 + 10 * k_left - turns
    return -200 - 10 * w_left + turns


def run_match(scenario: dict[str, Any], policy: str) -> dict[str, Any]:
    """Run one complete deterministic Backgammon game against fixed_opp."""
    rng_seed = int(scenario["rng_seed"])
    t0 = time.perf_counter()
    actions: list[dict[str, Any]] = []
    states_evaluated_total = 0
    agent_turns = 0
    winner: str | None = None
    turn_idx = 0

    with DeterministicEnvShim(rng_seed) as shim:
        # Determine starting player using upstream dice.roll_die()
        while True:
            w_init = up_dice.roll_die()
            b_init = up_dice.roll_die()
            if w_init != b_init:
                white_to_move = w_init > b_init
                break

        g = up_board.Backgammon(list(up_board.Backgammon.START_BOARD), white_to_move)

        while turn_idx < MAX_TURNS:
            turn_idx += 1
            d1, d2 = up_dice.roll_dice()
            dice_list = [d1] * 4 if d1 == d2 else [d1, d2]
            side = "WHITE" if g.white_to_move else "BLACK"
            cur_policy = policy if g.white_to_move else "fixed_opp"

            seq, _after_b, n_eval = choose_turn(g, dice_list, cur_policy)
            if g.white_to_move:
                states_evaluated_total += n_eval
                agent_turns += 1

            # Replay selected moves through upstream stdin prompt shim & board.move()
            queue: list[str] = []
            for s, e in seq:
                queue.append(str(s))
                queue.append(str(e))
            shim.input_queue = queue

            for s, e in seq:
                # Validate via upstream prompt_for_input_from_list + valid_move + move
                picked_s = int(up_game.prompt_for_input_from_list({s}))
                picked_e = int(up_game.prompt_for_input_from_list({e}))
                assert g.valid_move(picked_s, picked_e), f"Illegal move {(picked_s, picked_e)}"
                g.move(picked_s, picked_e)

            actions.append({
                "turn": turn_idx,
                "player": side,
                "dice": [d1, d2],
                "moves": [[s, e] for s, e in seq],
            })

            if g.white_won:
                winner = "WHITE"
                break
            if g.black_won:
                winner = "BLACK"
                break

            g.white_to_move = not g.white_to_move

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    w_left, k_left = count_checkers(g.board)
    wp, bp = pip_counts(g.board)
    solved = winner == "WHITE"
    outcome = "win" if solved else ("loss" if winner == "BLACK" else "timeout")
    final_score = _compute_final_score(solved, w_left, k_left, turn_idx)

    actions_sha256 = _sha256_json(actions)
    state_obj = {
        "final_board": g.board,
        "winner": winner,
        "turn_count": turn_idx,
        "w_left": w_left,
        "k_left": k_left,
        "w_pip": wp,
        "b_pip": bp,
    }
    state_sha256 = _sha256_json(state_obj)
    determinism_hash = _sha256_json({
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "rng_seed": rng_seed,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    })

    agent_id = "tas_afterstate_equity" if policy == "tas" else "baseline_greedy_pip"
    level_id = f"{scenario['id']}_{policy}"

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": rng_seed,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": turn_idx,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": determinism_hash,
        "agent_id": agent_id,
        "verified_at": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": (
            f"{scenario['name']} | policy={policy} | opp=fixed_opp | outcome={outcome} | "
            f"left={w_left}v{k_left} | pip={wp}v{bp} | turns={turn_idx} | score={final_score} | "
            f"verified step-by-step via upstream board.Backgammon + shimmed dice/stdin."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "scenario_id": scenario["id"],
            "scenario_name": scenario["name"],
            "policy": policy,
            "opponent": "fixed_opp",
            "outcome": outcome,
            "winner": winner,
            "solved": solved,
            "is_cleared": solved,
            "turns": turn_idx,
            "max_turns": MAX_TURNS,
            "agent_turns": agent_turns,
            "final_checkers_left": {"WHITE": w_left, "BLACK": k_left},
            "final_pip_count": {"WHITE": wp, "BLACK": bp},
            "final_board": g.board,
            "states_evaluated": states_evaluated_total,
            "elapsed_ms": elapsed_ms,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        },
    }


def verify_replay_double_run(record: dict[str, Any]) -> bool:
    """Re-execute the entire recorded action stream from scratch using upstream engine & shims."""
    rng_seed = int(record["rng_seed"])
    recorded_actions = record["actions"]
    replayed_actions: list[dict[str, Any]] = []
    winner: str | None = None

    with DeterministicEnvShim(rng_seed) as shim:
        while True:
            w_init = up_dice.roll_die()
            b_init = up_dice.roll_die()
            if w_init != b_init:
                white_to_move = w_init > b_init
                break

        g = up_board.Backgammon(list(up_board.Backgammon.START_BOARD), white_to_move)

        for entry in recorded_actions:
            d1, d2 = up_dice.roll_dice()
            expected_side = "WHITE" if g.white_to_move else "BLACK"
            assert entry["player"] == expected_side, "Player mismatch"
            assert entry["dice"] == [d1, d2], f"Dice mismatch: {entry['dice']} vs {[d1, d2]}"

            moves = [(int(m[0]), int(m[1])) for m in entry["moves"]]
            queue: list[str] = []
            for s, e in moves:
                queue.append(str(s))
                queue.append(str(e))
            shim.input_queue = queue

            for s, e in moves:
                picked_s = int(up_game.prompt_for_input_from_list({s}))
                picked_e = int(up_game.prompt_for_input_from_list({e}))
                assert g.valid_move(picked_s, picked_e), f"Replay illegal move {(picked_s, picked_e)}"
                g.move(picked_s, picked_e)

            replayed_actions.append({
                "turn": entry["turn"],
                "player": expected_side,
                "dice": [d1, d2],
                "moves": [[s, e] for s, e in moves],
            })

            if g.white_won:
                winner = "WHITE"
                break
            if g.black_won:
                winner = "BLACK"
                break
            g.white_to_move = not g.white_to_move

    w_left, k_left = count_checkers(g.board)
    wp, bp = pip_counts(g.board)
    turn_idx = len(replayed_actions)
    actions_sha256 = _sha256_json(replayed_actions)
    state_obj = {
        "final_board": g.board,
        "winner": winner,
        "turn_count": turn_idx,
        "w_left": w_left,
        "k_left": k_left,
        "w_pip": wp,
        "b_pip": bp,
    }
    state_sha256 = _sha256_json(state_obj)
    determinism_hash = _sha256_json({
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "rng_seed": rng_seed,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    })

    ok = (
        actions_sha256 == record["extra"]["actions_sha256"]
        and state_sha256 == record["extra"]["state_sha256"]
        and determinism_hash == record["determinism_hash"]
    )
    if not ok:
        raise AssertionError(f"Double-run hash mismatch for {record['level_id']}")
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_baronet2_backgammon benchmark.")
    parser.add_argument("--runs-dir", type=Path, required=True, help="Output dir for replay JSONs.")
    parser.add_argument("--summary-out", type=Path, default=ADAPTER_DIR / "summary.json")
    args = parser.parse_args()

    args.runs_dir.mkdir(parents=True, exist_ok=True)
    args.summary_out.parent.mkdir(parents=True, exist_ok=True)

    rows: list[dict[str, Any]] = []
    double_run_ok = 0

    for sc in SCENARIOS:
        for policy in ("baseline", "tas"):
            rec = run_match(sc, policy)
            verified = verify_replay_double_run(rec)
            # Also verify a second full independent policy run matches hashes
            rec2 = run_match(sc, policy)
            assert rec2["determinism_hash"] == rec["determinism_hash"], f"Policy run mismatch {rec['level_id']}"
            assert rec2["extra"]["actions_sha256"] == rec["extra"]["actions_sha256"]
            assert rec2["extra"]["state_sha256"] == rec["extra"]["state_sha256"]

            rec["verified_double_run"] = bool(verified)
            double_run_ok += 1

            fname = f"{GAME_ID}_{sc['id']}_{policy}.json"
            out_path = args.runs_dir / fname
            out_path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")

            rows.append({
                "scenario_id": sc["id"],
                "rng_seed": sc["rng_seed"],
                "policy": policy,
                "filename": fname,
                "outcome": rec["extra"]["outcome"],
                "solved": rec["solved"],
                "turns": rec["frames_or_moves"],
                "final_score": rec["final_score"],
                "w_left": rec["extra"]["final_checkers_left"]["WHITE"],
                "k_left": rec["extra"]["final_checkers_left"]["BLACK"],
                "w_pip": rec["extra"]["final_pip_count"]["WHITE"],
                "b_pip": rec["extra"]["final_pip_count"]["BLACK"],
                "states_evaluated": rec["extra"]["states_evaluated"],
                "elapsed_ms": rec["extra"]["elapsed_ms"],
                "determinism_hash": rec["determinism_hash"],
                "actions_sha256": rec["extra"]["actions_sha256"],
                "state_sha256": rec["extra"]["state_sha256"],
                "verified_double_run": rec["verified_double_run"],
            })
            print(
                f"{fname}: outcome={rec['extra']['outcome']} solved={rec['solved']} "
                f"turns={rec['frames_or_moves']} score={rec['final_score']} "
                f"left={rec['extra']['final_checkers_left']['WHITE']}v{rec['extra']['final_checkers_left']['BLACK']} "
                f"states={rec['extra']['states_evaluated']} ms={rec['extra']['elapsed_ms']}"
            )

    base_wins = sum(1 for r in rows if r["policy"] == "baseline" and r["solved"])
    tas_wins = sum(1 for r in rows if r["policy"] == "tas" and r["solved"])
    base_avg = round(sum(r["final_score"] for r in rows if r["policy"] == "baseline") / len(SCENARIOS), 2)
    tas_avg = round(sum(r["final_score"] for r in rows if r["policy"] == "tas") / len(SCENARIOS), 2)

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "scenarios": len(SCENARIOS),
        "total_runs": len(rows),
        "double_run_verified": double_run_ok,
        "baseline_wins": base_wins,
        "tas_wins": tas_wins,
        "baseline_avg_score": base_avg,
        "tas_avg_score": tas_avg,
        "runs": rows,
    }
    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"\nSUMMARY: double_run_verified={double_run_ok}/{len(rows)} | "
        f"baseline={base_wins}/{len(SCENARIOS)} (avg {base_avg}) | "
        f"tas={tas_wins}/{len(SCENARIOS)} (avg {tas_avg})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
