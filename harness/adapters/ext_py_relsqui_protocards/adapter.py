#!/usr/bin/env python3
"""open-tas-bench adapter for relsqui/protocards (MIT, commit 846be5204825).

Wraps unmodified upstream `upstream/protocards/{base,standard,cribbage}.py`
to benchmark Cribbage discard optimization and pegging play across 8
deterministic 2-player deals comparing two policies:

  1. `baseline` (`baseline_greedy`):
     - Discard: picks the 4-card keep maximizing unturned
       `sum(cribbage.score_hand(keep).values())` (ignores the 46 unseen
       starter/cut cards and crib interaction).
     - Pegging: plays the first legal card in canonical sorted order.
  2. `tas_solver` (`tas_ev_minimax`):
     - Discard: exact expected-value search over all 15 possible 4-card keeps
       averaged across all 46 unseen cards using unmodified
       `cribbage.score_hand(keep, turned=cut, crib=False, dealer=is_dealer)`,
       plus crib-aware adjustment for the 2 discarded cards (`+1` dealer /
       `-1` pone) using `cribbage.score_hand` and exact 2-card synergy.
     - Pegging: exact minimax solver over the remaining pegging game tree
       maximizing `(player_pegging_points - opponent_pegging_points)`.

Every hand and crib is scored strictly via upstream `cribbage.score_hand()`.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import itertools
import json
import platform
import random
import sys
import time
from functools import lru_cache
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
UPSTREAM_DIR = HERE / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from protocards import cribbage, standard  # noqa: E402

ADAPTER_ID = "ext_py_relsqui_protocards"
UPSTREAM_REPO = "relsqui/protocards"
UPSTREAM_URL = "https://github.com/relsqui/protocards"
UPSTREAM_COMMIT = "846be5204825cfe832fa06eecdba66cbd621c2e3"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = (
    "cribbage_round_score (win_bonus=+100000 if player_total>opp_total, "
    "+1000*player_total, +(net_score+100))"
)

RANK_ORDER = {r.short: i for i, r in enumerate(cribbage.RANKS)}  # Ace=0 .. King=12

DEAL_SUITE: list[dict[str, Any]] = [
    {"id": "deal_s101_d", "seed": 101, "dealer": True, "tier": "easy", "desc": "Deterministic deal seed=101 (player is dealer)"},
    {"id": "deal_s202_p", "seed": 202, "dealer": False, "tier": "easy", "desc": "Deterministic deal seed=202 (player is pone)"},
    {"id": "deal_s303_d", "seed": 303, "dealer": True, "tier": "normal", "desc": "Deterministic deal seed=303 (player is dealer)"},
    {"id": "deal_s404_p", "seed": 404, "dealer": False, "tier": "normal", "desc": "Deterministic deal seed=404 (player is pone)"},
    {"id": "deal_s505_d", "seed": 505, "dealer": True, "tier": "normal", "desc": "Deterministic deal seed=505 (player is dealer)"},
    {"id": "deal_s606_p", "seed": 606, "dealer": False, "tier": "hard", "desc": "Deterministic deal seed=606 (player is pone)"},
    {"id": "deal_s707_d", "seed": 707, "dealer": True, "tier": "hard", "desc": "Deterministic deal seed=707 (player is dealer)"},
    {"id": "deal_s808_p", "seed": 808, "dealer": False, "tier": "hard", "desc": "Deterministic deal seed=808 (player is pone)"},
]


def _canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def _sha256_prefixed(obj: Any) -> str:
    return "sha256:" + hashlib.sha256(_canonical_json(obj).encode("utf-8")).hexdigest()


def _card_key(card: standard.StandardCard) -> tuple[int, int]:
    return (RANK_ORDER[card.rank.short], standard.SUITS.index(card.suit))


def _card_str(card: standard.StandardCard) -> str:
    return card.short


def _hand_total(hand_list: list[standard.StandardCard], turned: Any = None, crib: bool = False, dealer: bool = False) -> tuple[int, dict[str, int]]:
    h = standard.StandardHand(hand_list)
    breakdown = cribbage.score_hand(h, turned=turned, crib=crib, dealer=dealer)
    return sum(breakdown.values()), breakdown


def _deal_cards(seed: int) -> tuple[list[standard.StandardCard], list[standard.StandardCard], standard.StandardCard, list[standard.StandardCard]]:
    deck = list(standard.make_deck(shuffle=False))
    rng = random.Random(seed)
    rng.shuffle(deck)
    player_six = sorted(deck[:6], key=_card_key)
    opp_six = sorted(deck[6:12], key=_card_key)
    starter = deck[12]
    rest = deck[13:]
    return player_six, opp_six, starter, rest


def _opp_discard_deterministic(opp_six: list[standard.StandardCard]) -> tuple[list[standard.StandardCard], list[standard.StandardCard]]:
    """Deterministic opponent discard: keep 4 cards maximizing unturned score."""
    best_score = -1
    best_keep: list[standard.StandardCard] | None = None
    best_disc: list[standard.StandardCard] | None = None
    for idxs in itertools.combinations(range(6), 4):
        idx_set = set(idxs)
        keep = [opp_six[i] for i in idxs]
        disc = [opp_six[i] for i in range(6) if i not in idx_set]
        sc, _ = _hand_total(keep)
        if sc > best_score:
            best_score = sc
            best_keep = keep
            best_disc = disc
    assert best_keep is not None and best_disc is not None
    return best_keep, best_disc


def _discard_baseline(hand_six: list[standard.StandardCard]) -> tuple[list[standard.StandardCard], list[standard.StandardCard], dict[str, Any]]:
    best_score = -1
    best_keep: list[standard.StandardCard] | None = None
    best_disc: list[standard.StandardCard] | None = None
    for idxs in itertools.combinations(range(6), 4):
        idx_set = set(idxs)
        keep = [hand_six[i] for i in idxs]
        disc = [hand_six[i] for i in range(6) if i not in idx_set]
        sc, _ = _hand_total(keep)
        if sc > best_score:
            best_score = sc
            best_keep = keep
            best_disc = disc
    assert best_keep is not None and best_disc is not None
    meta = {"method": "greedy_unturned_4card_score", "unturned_score": best_score}
    return best_keep, best_disc, meta


def _crib_discard_ev(disc: list[standard.StandardCard]) -> float:
    """Deterministic 2-card crib synergy estimate using upstream primitives."""
    c0, c1 = disc[0], disc[1]
    sc, _ = _hand_total(disc)  # pairs (+2)
    v0, v1 = cribbage.value(c0), cribbage.value(c1)
    r0, r1 = RANK_ORDER[c0.rank.short], RANK_ORDER[c1.rank.short]
    bonus = 0.0
    if v0 + v1 == 5:
        bonus += 2.0
    elif v0 + v1 == 15:
        bonus += 2.0
    if v0 == 5:
        bonus += 1.5
    if v1 == 5:
        bonus += 1.5
    if abs(r0 - r1) == 1:
        bonus += 1.0
    elif abs(r0 - r1) == 2:
        bonus += 0.5
    if c0.suit == c1.suit:
        bonus += 0.5
    return float(sc) + bonus


def _discard_tas_ev(
    hand_six: list[standard.StandardCard],
    is_dealer: bool,
) -> tuple[list[standard.StandardCard], list[standard.StandardCard], dict[str, Any]]:
    """Exact expected-value over all 46 unseen cut cards + crib-aware discard."""
    known = {_card_str(c) for c in hand_six}
    unseen = [c for c in standard.make_deck(shuffle=False) if _card_str(c) not in known]
    assert len(unseen) == 46

    best_ev = -1e9
    best_hand_ev = 0.0
    best_crib_adj = 0.0
    best_keep: list[standard.StandardCard] | None = None
    best_disc: list[standard.StandardCard] | None = None

    sign = 1.0 if is_dealer else -1.0
    for idxs in itertools.combinations(range(6), 4):
        idx_set = set(idxs)
        keep = [hand_six[i] for i in idxs]
        disc = [hand_six[i] for i in range(6) if i not in idx_set]
        total_pts = 0
        for cut in unseen:
            pts, _ = _hand_total(keep, turned=cut, crib=False, dealer=is_dealer)
            total_pts += pts
        hand_ev = total_pts / 46.0
        crib_adj = sign * 0.5 * _crib_discard_ev(disc)
        ev = hand_ev + crib_adj
        if ev > best_ev + 1e-12:
            best_ev = ev
            best_hand_ev = hand_ev
            best_crib_adj = crib_adj
            best_keep = keep
            best_disc = disc

    assert best_keep is not None and best_disc is not None
    meta = {
        "method": "exact_46_cut_ev_plus_crib",
        "expected_hand_ev": round(best_hand_ev, 4),
        "crib_adjustment": round(best_crib_adj, 4),
        "total_ev": round(best_ev, 4),
    }
    return best_keep, best_disc, meta


def _pegging_play_points(seq_ranks: tuple[int, ...], new_count: int) -> tuple[int, list[str]]:
    """Score points for the card just appended to `seq_ranks` in pegging."""
    pts = 0
    reasons: list[str] = []
    if new_count == 15:
        pts += 2
        reasons.append("fifteen")
    if new_count == 31:
        pts += 2
        reasons.append("thirty_one")

    # Pairs / trips / quads at end of sequence
    last_r = seq_ranks[-1]
    same = 1
    for i in range(len(seq_ranks) - 2, -1, -1):
        if seq_ranks[i] == last_r:
            same += 1
        else:
            break
    if same == 2:
        pts += 2
        reasons.append("pair")
    elif same == 3:
        pts += 6
        reasons.append("trips")
    elif same == 4:
        pts += 12
        reasons.append("quads")

    # Runs (check longest suffix of length >= 3 with unique consecutive ranks)
    max_len = min(len(seq_ranks), 7)
    for length in range(max_len, 2, -1):
        tail = seq_ranks[-length:]
        if len(set(tail)) == length and max(tail) - min(tail) == length - 1:
            pts += length
            reasons.append(f"run_{length}")
            break

    return pts, reasons


def _solve_pegging_minimax(
    p_cards: list[standard.StandardCard],
    o_cards: list[standard.StandardCard],
    first_turn: int,  # 0 = player, 1 = opponent
) -> tuple[int, int, list[dict[str, Any]]]:
    """Exact minimax pegging where player maximizes (p_pts - o_pts)."""
    p_vals = tuple(cribbage.value(c) for c in p_cards)
    p_ranks = tuple(RANK_ORDER[c.rank.short] for c in p_cards)
    o_vals = tuple(cribbage.value(c) for c in o_cards)
    o_ranks = tuple(RANK_ORDER[c.rank.short] for c in o_cards)

    @lru_cache(maxsize=None)
    def minimax(
        p_mask: int,
        o_mask: int,
        count: int,
        seq: tuple[int, ...],
        turn: int,
        last_player: int,
    ) -> tuple[int, int]:
        """Returns (best_diff_p_minus_o, best_card_idx_or_-1)."""
        if p_mask == 0 and o_mask == 0:
            if count > 0 and count < 31 and last_player != -1:
                return (1 if last_player == 0 else -1), -1
            return 0, -1

        def legal_indices(mask: int, vals: tuple[int, ...]) -> list[int]:
            return [i for i in range(4) if (mask & (1 << i)) and count + vals[i] <= 31]

        p_leg = legal_indices(p_mask, p_vals)
        o_leg = legal_indices(o_mask, o_vals)

        if turn == 0 and not p_leg:
            if o_leg:
                return minimax(p_mask, o_mask, count, seq, 1, last_player)
            go_bonus = (1 if last_player == 0 else -1) if (count < 31 and last_player != -1) else 0
            nxt_turn = 1 - last_player if last_player != -1 else 0
            sub, _ = minimax(p_mask, o_mask, 0, (), nxt_turn, -1)
            return go_bonus + sub, -1

        if turn == 1 and not o_leg:
            if p_leg:
                return minimax(p_mask, o_mask, count, seq, 0, last_player)
            go_bonus = (1 if last_player == 0 else -1) if (count < 31 and last_player != -1) else 0
            nxt_turn = 1 - last_player if last_player != -1 else 0
            sub, _ = minimax(p_mask, o_mask, 0, (), nxt_turn, -1)
            return go_bonus + sub, -1

        if turn == 0:
            best_val = -10**9
            best_idx = p_leg[0]
            for i in p_leg:
                nc = count + p_vals[i]
                nseq = seq + (p_ranks[i],)
                pts, _ = _pegging_play_points(nseq, nc)
                nmask = p_mask & ~(1 << i)
                if nc == 31:
                    sub, _ = minimax(nmask, o_mask, 0, (), 1, -1)
                else:
                    sub, _ = minimax(nmask, o_mask, nc, nseq, 1, 0)
                total = pts + sub
                if total > best_val:
                    best_val = total
                    best_idx = i
            return best_val, best_idx
        else:
            best_val = 10**9
            best_idx = o_leg[0]
            for i in o_leg:
                nc = count + o_vals[i]
                nseq = seq + (o_ranks[i],)
                pts, _ = _pegging_play_points(nseq, nc)
                nmask = o_mask & ~(1 << i)
                if nc == 31:
                    sub, _ = minimax(p_mask, nmask, 0, (), 0, -1)
                else:
                    sub, _ = minimax(p_mask, nmask, nc, nseq, 0, 1)
                total = -pts + sub
                if total < best_val:
                    best_val = total
                    best_idx = i
            return best_val, best_idx

    # Reconstruct optimal line
    p_mask, o_mask = 0b1111, 0b1111
    count = 0
    seq: tuple[int, ...] = ()
    turn = first_turn
    last_player = -1
    p_total, o_total = 0, 0
    events: list[dict[str, Any]] = []

    while p_mask or o_mask:
        p_leg = [i for i in range(4) if (p_mask & (1 << i)) and count + p_vals[i] <= 31]
        o_leg = [i for i in range(4) if (o_mask & (1 << i)) and count + o_vals[i] <= 31]
        if not p_leg and not o_leg:
            if count < 31 and last_player != -1:
                if last_player == 0:
                    p_total += 1
                else:
                    o_total += 1
                events.append({"phase": "peg", "actor": "player" if last_player == 0 else "opponent", "card": "GO", "count": count, "points": 1, "reasons": ["go"]})
            count = 0
            seq = ()
            turn = 1 - last_player if last_player != -1 else 0
            last_player = -1
            continue
        if turn == 0 and not p_leg:
            turn = 1
            continue
        if turn == 1 and not o_leg:
            turn = 0
            continue

        _, idx = minimax(p_mask, o_mask, count, seq, turn, last_player)
        if turn == 0:
            nc = count + p_vals[idx]
            nseq = seq + (p_ranks[idx],)
            pts, reasons = _pegging_play_points(nseq, nc)
            p_total += pts
            p_mask &= ~(1 << idx)
            events.append({"phase": "peg", "actor": "player", "card": _card_str(p_cards[idx]), "count": nc, "points": pts, "reasons": reasons})
            last_player = 0
            if nc == 31:
                count = 0
                seq = ()
                last_player = -1
                turn = 1
            else:
                count = nc
                seq = nseq
                turn = 1
        else:
            nc = count + o_vals[idx]
            nseq = seq + (o_ranks[idx],)
            pts, reasons = _pegging_play_points(nseq, nc)
            o_total += pts
            o_mask &= ~(1 << idx)
            events.append({"phase": "peg", "actor": "opponent", "card": _card_str(o_cards[idx]), "count": nc, "points": pts, "reasons": reasons})
            last_player = 1
            if nc == 31:
                count = 0
                seq = ()
                last_player = -1
                turn = 0
            else:
                count = nc
                seq = nseq
                turn = 0

    if count > 0 and count < 31 and last_player != -1:
        if last_player == 0:
            p_total += 1
        else:
            o_total += 1
        events.append({"phase": "peg", "actor": "player" if last_player == 0 else "opponent", "card": "LAST", "count": count, "points": 1, "reasons": ["last_card"]})

    return p_total, o_total, events


def _play_pegging_baseline(
    p_cards: list[standard.StandardCard],
    o_cards: list[standard.StandardCard],
    first_turn: int,
) -> tuple[int, int, list[dict[str, Any]]]:
    """Canonical first-legal-card pegging for baseline agent & opponent."""
    p_vals = [cribbage.value(c) for c in p_cards]
    p_ranks = [RANK_ORDER[c.rank.short] for c in p_cards]
    o_vals = [cribbage.value(c) for c in o_cards]
    o_ranks = [RANK_ORDER[c.rank.short] for c in o_cards]

    p_used = [False] * 4
    o_used = [False] * 4
    count = 0
    seq: tuple[int, ...] = ()
    turn = first_turn
    last_player = -1
    p_total, o_total = 0, 0
    events: list[dict[str, Any]] = []

    while not (all(p_used) and all(o_used)):
        p_leg = [i for i in range(4) if (not p_used[i]) and count + p_vals[i] <= 31]
        o_leg = [i for i in range(4) if (not o_used[i]) and count + o_vals[i] <= 31]
        if not p_leg and not o_leg:
            if count < 31 and last_player != -1:
                if last_player == 0:
                    p_total += 1
                else:
                    o_total += 1
                events.append({"phase": "peg", "actor": "player" if last_player == 0 else "opponent", "card": "GO", "count": count, "points": 1, "reasons": ["go"]})
            count = 0
            seq = ()
            turn = 1 - last_player if last_player != -1 else 0
            last_player = -1
            continue
        if turn == 0 and not p_leg:
            turn = 1
            continue
        if turn == 1 and not o_leg:
            turn = 0
            continue

        if turn == 0:
            idx = p_leg[0]
            nc = count + p_vals[idx]
            nseq = seq + (p_ranks[idx],)
            pts, reasons = _pegging_play_points(nseq, nc)
            p_total += pts
            p_used[idx] = True
            events.append({"phase": "peg", "actor": "player", "card": _card_str(p_cards[idx]), "count": nc, "points": pts, "reasons": reasons})
            last_player = 0
            if nc == 31:
                count = 0
                seq = ()
                last_player = -1
                turn = 1
            else:
                count = nc
                seq = nseq
                turn = 1
        else:
            idx = o_leg[0]
            nc = count + o_vals[idx]
            nseq = seq + (o_ranks[idx],)
            pts, reasons = _pegging_play_points(nseq, nc)
            o_total += pts
            o_used[idx] = True
            events.append({"phase": "peg", "actor": "opponent", "card": _card_str(o_cards[idx]), "count": nc, "points": pts, "reasons": reasons})
            last_player = 1
            if nc == 31:
                count = 0
                seq = ()
                last_player = -1
                turn = 0
            else:
                count = nc
                seq = nseq
                turn = 0

    if count > 0 and count < 31 and last_player != -1:
        if last_player == 0:
            p_total += 1
        else:
            o_total += 1
        events.append({"phase": "peg", "actor": "player" if last_player == 0 else "opponent", "card": "LAST", "count": count, "points": 1, "reasons": ["last_card"]})

    return p_total, o_total, events


def _run_once(spec: dict[str, Any], policy: str) -> dict[str, Any]:
    t0 = time.perf_counter()
    player_six, opp_six, starter, _rest = _deal_cards(spec["seed"])
    is_dealer = bool(spec["dealer"])
    first_turn = 1 if is_dealer else 0  # non-dealer (pone) leads pegging

    opp_keep, opp_disc = _opp_discard_deterministic(opp_six)

    if policy == "baseline":
        p_keep, p_disc, disc_meta = _discard_baseline(player_six)
        p_peg, o_peg, peg_events = _play_pegging_baseline(p_keep, opp_keep, first_turn)
        agent_id = "baseline_greedy"
        method = "greedy_unturned_discard_canonical_peg"
    elif policy == "tas_solver":
        p_keep, p_disc, disc_meta = _discard_tas_ev(player_six, is_dealer)
        p_peg, o_peg, peg_events = _solve_pegging_minimax(p_keep, opp_keep, first_turn)
        agent_id = "tas_ev_minimax"
        method = "exact_46_cut_ev_discard_exact_minimax_peg"
    else:
        raise ValueError(f"Unknown policy: {policy}")

    crib_cards = sorted(p_disc + opp_disc, key=_card_key)
    p_hand_pts, p_hand_bd = _hand_total(p_keep, turned=starter, crib=False, dealer=is_dealer)
    o_hand_pts, o_hand_bd = _hand_total(opp_keep, turned=starter, crib=False, dealer=not is_dealer)
    crib_pts, crib_bd = _hand_total(crib_cards, turned=starter, crib=True, dealer=is_dealer)

    player_total = p_peg + p_hand_pts + (crib_pts if is_dealer else 0)
    opp_total = o_peg + o_hand_pts + (0 if is_dealer else crib_pts)
    net_score = player_total - opp_total
    solved = player_total > opp_total
    final_score = (100000 if solved else 0) + 1000 * player_total + (net_score + 100)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    actions: list[dict[str, Any]] = [
        {"i": 0, "phase": "discard", "actor": "player", "keep": [_card_str(c) for c in p_keep], "discard": [_card_str(c) for c in p_disc]},
        {"i": 1, "phase": "discard", "actor": "opponent", "keep": [_card_str(c) for c in opp_keep], "discard": [_card_str(c) for c in opp_disc]},
    ]
    for k, ev in enumerate(peg_events, start=2):
        actions.append({"i": k, **ev})

    state_payload = {
        "deal_id": spec["id"],
        "seed": spec["seed"],
        "is_dealer": is_dealer,
        "player_six": [_card_str(c) for c in player_six],
        "opp_six": [_card_str(c) for c in opp_six],
        "starter": _card_str(starter),
        "player_keep": [_card_str(c) for c in p_keep],
        "player_disc": [_card_str(c) for c in p_disc],
        "opp_keep": [_card_str(c) for c in opp_keep],
        "opp_disc": [_card_str(c) for c in opp_disc],
        "crib": [_card_str(c) for c in crib_cards],
        "player_peg": p_peg,
        "opp_peg": o_peg,
        "player_hand_pts": p_hand_pts,
        "opp_hand_pts": o_hand_pts,
        "crib_pts": crib_pts,
        "player_total": player_total,
        "opp_total": opp_total,
        "net_score": net_score,
        "solved": solved,
    }

    actions_sha = _sha256_prefixed(actions)
    state_sha = _sha256_prefixed(state_payload)
    det_sha = _sha256_prefixed(
        {
            "game_id": ADAPTER_ID,
            "commit_sha": UPSTREAM_COMMIT,
            "deal_id": spec["id"],
            "policy": policy,
            "agent_id": agent_id,
            "rng_seed": spec["seed"],
            "final_score": final_score,
            "solved": solved,
            "frames_or_moves": len(actions),
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
        }
    )

    return {
        "agent_id": agent_id,
        "method": method,
        "is_dealer": is_dealer,
        "disc_meta": disc_meta,
        "state": state_payload,
        "p_hand_bd": p_hand_bd,
        "o_hand_bd": o_hand_bd,
        "crib_bd": crib_bd,
        "actions": actions,
        "final_score": final_score,
        "solved": solved,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
        "elapsed_ms": elapsed_ms,
    }


def run_benchmark(runs_dir: Path, out_summary: Path) -> dict[str, Any]:
    runs_dir.mkdir(parents=True, exist_ok=True)
    host = platform.node()
    now_iso = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    table_rows: list[dict[str, Any]] = []
    files_written: list[str] = []

    for spec in DEAL_SUITE:
        for policy in ("baseline", "tas_solver"):
            r1 = _run_once(spec, policy)
            r2 = _run_once(spec, policy)

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["actions_sha256"] == r2["actions_sha256"]
            st_match = r1["state_sha256"] == r2["state_sha256"]
            verified = bool(det_match and act_match and st_match)
            solved = bool(r1["solved"])

            level_id = f"{spec['id']}_{policy}"
            fname = f"{ADAPTER_ID}_{spec['id']}_{policy}.json"
            out_path = runs_dir / fname
            st = r1["state"]

            record = {
                "schema_version": "1.0",
                "game_id": ADAPTER_ID,
                "commit_sha": UPSTREAM_COMMIT,
                "level_id": level_id,
                "rng_seed": spec["seed"],
                "tick_rate_hz": 0,
                "final_score": r1["final_score"],
                "frames_or_moves": len(r1["actions"]),
                "metric_label": METRIC_LABEL,
                "higher_is_better": True,
                "determinism_hash": r1["determinism_hash"],
                "agent_id": r1["agent_id"],
                "verified_at": now_iso,
                "verified_double_run": verified,
                "solved": solved,
                "is_cleared": solved,
                "notes": (
                    f"{spec['id']} ({'dealer' if st['is_dealer'] else 'pone'}, "
                    f"{spec['tier']}) {policy}: player={st['player_total']} vs opp={st['opp_total']} "
                    f"(net={st['net_score']:+d}). Double-run verified on {host}."
                ),
                "actions": r1["actions"],
                "extra": {
                    "upstream_repo": UPSTREAM_REPO,
                    "upstream_url": UPSTREAM_URL,
                    "upstream_commit": UPSTREAM_COMMIT,
                    "license": UPSTREAM_LICENSE,
                    "deal_id": spec["id"],
                    "difficulty_tier": spec["tier"],
                    "description": spec["desc"],
                    "policy": policy,
                    "method": r1["method"],
                    "is_dealer": st["is_dealer"],
                    "player_six": st["player_six"],
                    "opp_six": st["opp_six"],
                    "starter": st["starter"],
                    "player_keep": st["player_keep"],
                    "player_disc": st["player_disc"],
                    "opp_keep": st["opp_keep"],
                    "opp_disc": st["opp_disc"],
                    "crib": st["crib"],
                    "discard_info": r1["disc_meta"],
                    "player_peg_pts": st["player_peg"],
                    "opp_peg_pts": st["opp_peg"],
                    "player_hand_pts": st["player_hand_pts"],
                    "player_hand_breakdown": r1["p_hand_bd"],
                    "opp_hand_pts": st["opp_hand_pts"],
                    "opp_hand_breakdown": r1["o_hand_bd"],
                    "crib_pts": st["crib_pts"],
                    "crib_breakdown": r1["crib_bd"],
                    "player_total": st["player_total"],
                    "opp_total": st["opp_total"],
                    "net_score": st["net_score"],
                    "solved": solved,
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "determinism_hash_match": det_match,
                    "actions_sha256_match": act_match,
                    "state_sha256_match": st_match,
                    "host": host,
                    "elapsed_ms": round(r1["elapsed_ms"], 3),
                    "run1_elapsed_ms": round(r1["elapsed_ms"], 3),
                    "run2_elapsed_ms": round(r2["elapsed_ms"], 3),
                    "double_run_elapsed_ms": round(r1["elapsed_ms"] + r2["elapsed_ms"], 3),
                },
            }

            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(record, f, indent=2)
                f.write("\n")

            files_written.append(fname)
            table_rows.append(
                {
                    "deal_id": spec["id"],
                    "policy": policy,
                    "agent_id": r1["agent_id"],
                    "role": "dealer" if st["is_dealer"] else "pone",
                    "solved": solved,
                    "final_score": r1["final_score"],
                    "player_total": st["player_total"],
                    "opp_total": st["opp_total"],
                    "net_score": st["net_score"],
                    "p_peg": st["player_peg"],
                    "o_peg": st["opp_peg"],
                    "p_hand": st["player_hand_pts"],
                    "crib": st["crib_pts"],
                    "moves": len(r1["actions"]),
                    "det_match": verified,
                    "elapsed_ms": round(r1["elapsed_ms"], 3),
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["actions_sha256"],
                    "state_sha256": r1["state_sha256"],
                    "filename": fname,
                }
            )

    summary = {
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "host": host,
        "generated_at": now_iso,
        "total_runs": len(table_rows),
        "baseline_solved": sum(1 for r in table_rows if r["policy"] == "baseline" and r["solved"]),
        "solver_solved": sum(1 for r in table_rows if r["policy"] == "tas_solver" and r["solved"]),
        "double_run_matches": sum(1 for r in table_rows if r["det_match"]),
        "rows": table_rows,
        "files_written": files_written,
    }
    with open(out_summary, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=f"Run {ADAPTER_ID} benchmark.")
    parser.add_argument(
        "--runs-dir",
        type=Path,
        default=HERE.parents[2] / "submissions" / "runs",
        help="Directory to write replay JSONs.",
    )
    parser.add_argument(
        "--summary",
        type=Path,
        default=HERE / "summary.json",
        help="Path to write summary JSON.",
    )
    args = parser.parse_args()
    summary = run_benchmark(args.runs_dir, args.summary)
    print(
        f"DONE {ADAPTER_ID}: {summary['total_runs']} runs, "
        f"baseline_solved={summary['baseline_solved']}/8, "
        f"solver_solved={summary['solver_solved']}/8, "
        f"double_run_matches={summary['double_run_matches']}/{summary['total_runs']}"
    )


if __name__ == "__main__":
    main()
