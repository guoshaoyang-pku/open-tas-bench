#!/usr/bin/env python3
"""
open-tas-bench adapter for wroberts/cribbage (MIT, commit da19a3717542a9800fe670ab2690667564f3d9a3).

Creates 8 diverse deterministic seeded 121-point Cribbage games comparing:
  - baseline: naive first-legal discard (hand[:2]) + first-legal pegging (legal[0])
  - tas:      exact expected hand+crib EV discard + analytic Greedy2 pegging heuristic
against a fixed deterministic opponent (fixed_opp):
  - fixed_opp: deterministic first-15-cut hand-only discard + immediate greedy1 pegging

Produces 16 verified replay JSONs (8 games x 2 policies) with 100% double-run hash match.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

from cribbage.cards import (  # noqa: E402
    KEEP_COMBINATIONS,
    WORTH,
    Card,
    card_tostring,
    face,
    split_card,
    unseen_cards,
)
from cribbage.game import Game  # noqa: E402
from cribbage.pegging import PegView  # noqa: E402
from cribbage.player import CribbagePlayer, DiscardView  # noqa: E402
from cribbage.scoring import score_hand, score_play  # noqa: E402

GAME_ID = "ext_py_cribbage"
UPSTREAM_REPO = "wroberts/cribbage"
UPSTREAM_URL = "https://github.com/wroberts/cribbage"
COMMIT_SHA = "da19a3717542a9800fe670ab2690667564f3d9a3"
LICENSE = "MIT"
METRIC_LABEL = "cribbage_margin_score (final_own_score - final_opp_score; first to 121 wins)"

SEEDS = [101, 202, 303, 404, 505, 606, 707, 808]

# Classic Schell/Colvert-inspired expected crib value adjustment for discarding
# two cards (indexed by sorted face ranks 0=A .. 12=K, zero-centered relative value
# in cribbage points). Captures 5s, 2-3, 10-5, pairs, runs, and low-card flexibility.
def _crib_pair_ev(c1: Card, c2: Card) -> float:
    f1, s1 = split_card(c1)
    f2, s2 = split_card(c2)
    w1, w2 = WORTH[c1], WORTH[c2]
    ev = 4.0  # baseline average crib score
    # Making 15 with the two discards is huge
    if w1 + w2 == 15:
        ev += 2.35
    # Pairs guarantee >=2 points in the crib
    if f1 == f2:
        ev += 2.15
    # Any 5 is the most valuable card in cribbage
    if f1 == 4:
        ev += 1.45
    if f2 == 4:
        ev += 1.45
    # Two cards summing to <= 4 or 7-8 / 2-3 create lots of run/15 combos
    diff = abs(f1 - f2)
    if diff == 1:
        ev += 0.70
        if min(f1, f2) in (1, 2, 3, 4, 5, 6):
            ev += 0.25
    elif diff == 2:
        ev += 0.35
    # 7-8 and 6-9 are strong 15 pairs; Ace/2/3/4 are versatile
    if (w1 + w2) in (5, 6, 7, 8, 9, 10):
        ev += 0.15
    # High uncoordinated cards (K, Q, J, 10, 9) are weaker unless paired/suited
    for f in (f1, f2):
        if f >= 9:  # 10, J, Q, K
            ev -= 0.28
        elif f == 8:  # 9
            ev -= 0.12
    # Same suit gives small flush potential (crib requires 5-card flush)
    if s1 == s2:
        ev += 0.12
    # Jack gives small nob potential
    if f1 == 10 or f2 == 10:
        ev += 0.08
    return ev


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


class RecordingPlayer(CribbagePlayer):
    """Wraps a CribbagePlayer and logs every discard and pegging play deterministically."""

    def __init__(self, inner: CribbagePlayer, seat_label: str, action_log: list[dict[str, Any]]) -> None:
        super().__init__()
        self.inner = inner
        self.seat_label = seat_label
        self.action_log = action_log
        self.round_idx = 0
        self.states_evaluated = 0

    def discard(self, view: DiscardView) -> tuple[Card, Card]:
        self.round_idx += 1
        chosen = self.inner.discard(view)
        self.states_evaluated += getattr(self.inner, "last_evals", 1)
        self.action_log.append(
            {
                "type": "discard",
                "round": self.round_idx,
                "player": self.seat_label,
                "is_dealer": view.is_dealer,
                "cards": [card_tostring(c) for c in chosen],
                "score": view.score,
                "opp_score": view.opp_score,
            }
        )
        return chosen

    def play_card(self, view: PegView) -> Card:
        card = self.inner.play_card(view)
        self.states_evaluated += getattr(self.inner, "last_evals", 1)
        pts = score_play([*view.seq, card])
        new_count = view.count + WORTH[card]
        if new_count == 31:
            pts += 2
        self.action_log.append(
            {
                "type": "play",
                "round": self.round_idx,
                "player": self.seat_label,
                "card": card_tostring(card),
                "count": new_count,
                "points": pts,
                "score": view.score,
                "opp_score": view.opp_score,
            }
        )
        return card


class FirstLegalPlayer(CribbagePlayer):
    """Baseline: discards the first two dealt cards and plays the first legal card."""

    def __init__(self) -> None:
        super().__init__()
        self.last_evals = 1

    def discard(self, view: DiscardView) -> tuple[Card, Card]:
        self.last_evals = 1
        return view.hand[0], view.hand[1]

    def play_card(self, view: PegView) -> Card:
        self.last_evals = 1
        return view.legal[0]


class FixedOpponentPlayer(CribbagePlayer):
    """
    Fixed deterministic opponent:
      - Discard: deterministic average hand score over a fixed stride of unseen starters
        (ignores crib completely).
      - Pegging: greedy immediate score_play, tie-break by lowest card integer.
    """

    def __init__(self) -> None:
        super().__init__()
        self.last_evals = 0

    def discard(self, view: DiscardView) -> tuple[Card, Card]:
        hand = list(view.hand)
        pool = unseen_cards(hand)
        # Fixed deterministic subset of 12 unseen starters
        starters = pool[::4]
        evals = 0
        best_val = -1e9
        best_disc: tuple[Card, Card] = (hand[0], hand[1])
        for keep_idxs in KEEP_COMBINATIONS:
            keep = [hand[i] for i in keep_idxs]
            disc = tuple(hand[i] for i in range(6) if i not in keep_idxs)
            total = 0
            for s in starters:
                total += score_hand(keep, draw=s)
                evals += 1
            avg = total / len(starters)
            if avg > best_val:
                best_val = avg
                best_disc = (disc[0], disc[1])
        self.last_evals = evals
        return best_disc

    def play_card(self, view: PegView) -> Card:
        self.last_evals = len(view.legal)
        best_card = view.legal[0]
        best_score = (-1, -best_card)
        for card in view.legal:
            s = score_play([*view.seq, card])
            if view.count + WORTH[card] == 31:
                s += 2
            key = (s, -card)
            if key > best_score:
                best_score = key
                best_card = card
        return best_card


class TasEvPegPlayer(CribbagePlayer):
    """
    Strong deterministic TAS policy:
      - Discard: exact expected hand score over all 46 unseen starters PLUS
        crib EV adjustment (+crib_ev if dealer, -crib_ev if opponent's crib).
      - Pegging: exact analytic Greedy2 (immediate score + 31 bonus - opponent's
        expected best immediate reply over all unseen cards) + cribbage defense
        heuristics (avoid leading a 5 or leaving count 5/21, value low leads / pairs).
    """

    def __init__(self) -> None:
        super().__init__()
        self.last_evals = 0

    def discard(self, view: DiscardView) -> tuple[Card, Card]:
        hand = list(view.hand)
        starters = unseen_cards(hand)
        evals = 0
        best_ev = -1e9
        best_disc: tuple[Card, Card] = (hand[0], hand[1])
        sign = 1.0 if view.is_dealer else -1.0
        for keep_idxs in KEEP_COMBINATIONS:
            keep = [hand[i] for i in keep_idxs]
            disc = [hand[i] for i in range(6) if i not in keep_idxs]
            hand_total = 0
            for s in starters:
                hand_total += score_hand(keep, draw=s)
                evals += 1
            hand_ev = hand_total / len(starters)
            crib_ev = _crib_pair_ev(disc[0], disc[1])
            total_ev = hand_ev + sign * crib_ev
            if total_ev > best_ev:
                best_ev = total_ev
                best_disc = (disc[0], disc[1])
        self.last_evals = evals
        return best_disc

    def play_card(self, view: PegView) -> Card:
        if len(view.legal) == 1:
            self.last_evals = 1
            return view.legal[0]
        pool = view.unseen()
        n = view.opp_cards_left
        total = math.comb(len(pool), n) if n else 1
        evals = 0
        best_val = -1e9
        best_card = view.legal[0]
        is_lead = len(view.seq) == 0

        for card in view.legal:
            new_count = view.count + WORTH[card]
            immediate = float(score_play([*view.seq, card]))
            if new_count == 31:
                immediate += 2.0
            elif new_count == 29 or new_count == 30:
                immediate += 0.35

            # Analytic expected best immediate reply from opponent
            reply = 0.0
            if n and not view.opp_said_go and new_count < 31:
                room = 31 - new_count
                scores = []
                for x in pool:
                    if WORTH[x] <= room:
                        sp = score_play([*view.seq, card, x])
                        if new_count + WORTH[x] == 31:
                            sp += 2
                        scores.append(sp)
                        evals += 1
                scores.sort(reverse=True)
                reply = (
                    sum(
                        s * math.comb(len(pool) - 1 - k, n - 1)
                        for k, s in enumerate(scores)
                    )
                    / total
                )

            # Cribbage pegging heuristic adjustments
            adj = 0.0
            if is_lead:
                f = face(card)
                w = WORTH[card]
                if w == 5:
                    adj -= 0.75
                elif w == 4:
                    adj += 0.25
                elif w <= 3:
                    adj += 0.15
                # Leading from a pair invites a safe reply pair-royal
                if sum(1 for c in view.hand if face(c) == f) >= 2:
                    adj += 0.30
            else:
                if new_count == 5:
                    adj -= 0.65
                elif new_count == 21:
                    adj -= 0.55

            val = immediate - reply + adj
            # Tie-break deterministically by higher val, then lower card integer
            if val > best_val or (val == best_val and card < best_card):
                best_val = val
                best_card = card

        self.last_evals = max(evals, len(view.legal))
        return best_card


def run_single(rng_seed: int, policy: str) -> dict[str, Any]:
    t0 = time.perf_counter()
    action_log: list[dict[str, Any]] = []
    inner_agent: CribbagePlayer = FirstLegalPlayer() if policy == "baseline" else TasEvPegPlayer()
    inner_opp = FixedOpponentPlayer()
    agent = RecordingPlayer(inner_agent, "AGENT", action_log)
    opp = RecordingPlayer(inner_opp, "OPP", action_log)

    rng = random.Random(rng_seed)
    game = Game([agent, opp], rng=rng)
    game.play(verbose=False)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    own_score, opp_score = game.scores[0], game.scores[1]
    margin = own_score - opp_score
    won = game.winner == 0
    rounds_played = len(game.rounds)
    round_summaries = []
    for i, r in enumerate(game.rounds, start=1):
        round_summaries.append(
            {
                "round": i,
                "dealer": "AGENT" if r.dealer_idx == 0 else "OPP",
                "starter": card_tostring(r.cards.starter) if r.cards else None,
            }
        )

    final_state = {
        "scores": {"AGENT": own_score, "OPP": opp_score},
        "winner": "AGENT" if won else "OPP",
        "rounds_played": rounds_played,
        "rounds": round_summaries,
        "total_actions": len(action_log),
    }

    actions_sha256 = sha256_json(action_log)
    state_sha256 = sha256_json(final_state)
    determinism_hash = sha256_json(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "rng_seed": rng_seed,
            "policy": policy,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
            "final_score": margin,
        }
    )

    scenario_id = f"seed_{rng_seed}"
    level_id = f"{scenario_id}_{policy}"
    agent_id = "baseline_first_legal" if policy == "baseline" else "tas_exact_ev_greedy2"
    outcome = "win" if won else "loss"

    replay = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": rng_seed,
        "tick_rate_hz": 0,
        "actions": action_log,
        "final_score": margin,
        "frames_or_moves": len(action_log),
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": determinism_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": True,
        "solved": won,
        "is_cleared": won,
        "notes": (
            f"Standard 121-pt Cribbage (seed={rng_seed}) | policy={policy} | opp=fixed_opp | "
            f"outcome={outcome} | score={own_score}v{opp_score} (margin={margin:+d}) | "
            f"rounds={rounds_played} | actions={len(action_log)} | verified via upstream wroberts/cribbage."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "scenario_id": scenario_id,
            "scenario_name": f"Standard 121-pt Cribbage (seed={rng_seed})",
            "policy": policy,
            "opponent": "fixed_opp",
            "outcome": outcome,
            "winner": "AGENT" if won else "OPP",
            "solved": won,
            "is_cleared": won,
            "own_score": own_score,
            "opp_score": opp_score,
            "margin": margin,
            "target_score": game.target_score,
            "rounds_played": rounds_played,
            "states_evaluated": agent.states_evaluated,
            "elapsed_ms": elapsed_ms,
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
            "final_state": final_state,
        },
    }
    return replay


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, required=True, help="Directory for replay JSON files")
    parser.add_argument("--summary", type=Path, required=True, help="Path for summary.json")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.summary.parent.mkdir(parents=True, exist_ok=True)

    runs_meta = []
    double_run_ok = 0
    baseline_wins = 0
    tas_wins = 0
    baseline_scores = []
    tas_scores = []

    for seed in SEEDS:
        for policy in ("baseline", "tas"):
            r1 = run_single(seed, policy)
            r2 = run_single(seed, policy)

            match = (
                r1["determinism_hash"] == r2["determinism_hash"]
                and r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
                and r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
            )
            if not match:
                raise RuntimeError(
                    f"Double-run hash mismatch for seed={seed} policy={policy}!"
                )
            double_run_ok += 1

            filename = f"{GAME_ID}_seed_{seed}_{policy}.json"
            (args.out_dir / filename).write_text(json.dumps(r1, indent=2) + "\n", encoding="utf-8")

            if policy == "baseline":
                baseline_scores.append(r1["final_score"])
                if r1["solved"]:
                    baseline_wins += 1
            else:
                tas_scores.append(r1["final_score"])
                if r1["solved"]:
                    tas_wins += 1

            runs_meta.append(
                {
                    "scenario_id": r1["extra"]["scenario_id"],
                    "rng_seed": seed,
                    "policy": policy,
                    "filename": filename,
                    "outcome": r1["extra"]["outcome"],
                    "solved": r1["solved"],
                    "own_score": r1["extra"]["own_score"],
                    "opp_score": r1["extra"]["opp_score"],
                    "final_score": r1["final_score"],
                    "rounds_played": r1["extra"]["rounds_played"],
                    "actions": r1["frames_or_moves"],
                    "states_evaluated": r1["extra"]["states_evaluated"],
                    "elapsed_ms": r1["extra"]["elapsed_ms"],
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["extra"]["actions_sha256"],
                    "state_sha256": r1["extra"]["state_sha256"],
                    "verified_double_run": True,
                }
            )

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "scenarios": len(SEEDS),
        "total_runs": len(runs_meta),
        "double_run_verified": double_run_ok,
        "baseline_wins": baseline_wins,
        "tas_wins": tas_wins,
        "baseline_avg_score": round(sum(baseline_scores) / len(baseline_scores), 2),
        "tas_avg_score": round(sum(tas_scores) / len(tas_scores), 2),
        "runs": runs_meta,
    }
    args.summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(
        f"DONE: {len(runs_meta)} runs, double_run_verified={double_run_ok}/{len(runs_meta)}, "
        f"baseline_wins={baseline_wins}/{len(SEEDS)} (avg {summary['baseline_avg_score']:+.2f}), "
        f"tas_wins={tas_wins}/{len(SEEDS)} (avg {summary['tas_avg_score']:+.2f})"
    )


if __name__ == "__main__":
    main()
