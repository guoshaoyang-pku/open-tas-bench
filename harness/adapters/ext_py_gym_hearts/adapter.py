#!/usr/bin/env python3
"""open-tas-bench adapter for zmcx16/OpenAI-Gym-Hearts (commit 50a73c48ccee, MIT).

Directly imports and runs upstream HeartsEnv using a minimal 5-line gym.Env stub.
Compares two deterministic policies for seat p0 against fixed deterministic opponents
(p1, p2, p3) across 8 deterministic Hearts deals (1 full 13-trick round each):
  - baseline: deterministic RNG-seeded random legal card play, naive pass
  - tas_solver: penalty-avoiding card-counting heuristic solver (ducking, void creation,
    queen-of-spades dumping, lead safety, and trick-penalty lookahead)
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import random
import socket
import sys
import time
import types
from contextlib import redirect_stdout
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# Minimal gym.Env + gym.envs.registration.register stub for upstream import
if "gym" not in sys.modules:
    _gym_mod = types.ModuleType("gym")
    _gym_mod.Env = type("Env", (), {})
    _gym_envs = types.ModuleType("gym.envs")
    _gym_reg = types.ModuleType("gym.envs.registration")
    _gym_reg.register = lambda *args, **kwargs: None
    sys.modules.update({"gym": _gym_mod, "gym.envs": _gym_envs, "gym.envs.registration": _gym_reg})

SCRIPT_DIR = Path(__file__).resolve().parent
UPSTREAM_ROOT = SCRIPT_DIR / "upstream"
if not (UPSTREAM_ROOT / "Hearts").exists():
    # Allow running directly from streamed remote dir `/dev/shm/gym_hearts_tas`
    alt_src = SCRIPT_DIR / "src"
    if (alt_src / "Hearts").exists():
        UPSTREAM_ROOT = alt_src
if str(UPSTREAM_ROOT) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_ROOT))

from Hearts.Hearts import HeartsEnv  # noqa: E402

GAME_ID = "ext_py_gym_hearts"
UPSTREAM_REPO = "zmcx16/OpenAI-Gym-Hearts"
COMMIT_SHA = "50a73c48ccee5cce900e6b72b4195dd5d5035e76"
LICENSE_NAME = "MIT"
METRIC_LABEL = "hearts_penalty_points (lower is better; 0-26 per round; solved = lowest/tied-lowest score)"
PLAYER_NAMES = ["p0", "p1", "p2", "p3"]

RANK_ORDER = {
    "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9,
    "T": 10, "J": 11, "Q": 12, "K": 13, "A": 14,
}
SUIT_ORDER = {"c": 0, "d": 1, "s": 2, "h": 3}

DEALS: List[Dict[str, Any]] = [
    {"deal_id": "hearts_deal_01", "rng_seed": 6601, "tier": "standard"},
    {"deal_id": "hearts_deal_02", "rng_seed": 6602, "tier": "standard"},
    {"deal_id": "hearts_deal_03", "rng_seed": 6603, "tier": "standard"},
    {"deal_id": "hearts_deal_04", "rng_seed": 6604, "tier": "standard"},
    {"deal_id": "hearts_deal_05", "rng_seed": 6605, "tier": "hard"},
    {"deal_id": "hearts_deal_06", "rng_seed": 6606, "tier": "hard"},
    {"deal_id": "hearts_deal_07", "rng_seed": 6607, "tier": "hard"},
    {"deal_id": "hearts_deal_08", "rng_seed": 6608, "tier": "hard"},
]


def parse_card(card_str: str) -> Tuple[int, str]:
    return RANK_ORDER[card_str[:-1].upper()], card_str[-1].lower()


def card_points(card_str: str) -> int:
    r, s = parse_card(card_str)
    if s == "h":
        return 1
    if s == "s" and r == 12:
        return 13
    return 0


def canonical_sha256(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def get_legal_cards(
    hand: List[str],
    trick_num: int,
    trick_suit: str,
    current_trick: List[Dict[str, str]],
    hearts_broken: bool,
) -> List[str]:
    """Return legal card strings matching upstream HeartsEnv._event_PlayTrick_Action."""
    shift = len(current_trick)
    if trick_num == 1 and shift == 0:
        return ["2c"] if "2c" in hand else list(hand)

    if shift == 0:
        if hearts_broken:
            return list(hand)
        non_hearts = [c for c in hand if parse_card(c)[1] != "h"]
        return non_hearts if non_hearts else list(hand)

    follow = [c for c in hand if parse_card(c)[1] == trick_suit]
    if follow:
        return follow

    if trick_num == 1:
        safe = [c for c in hand if parse_card(c)[1] != "h" and c != "Qs"]
        return safe if safe else list(hand)

    return list(hand)


def choose_pass_baseline(hand: List[str]) -> List[str]:
    """Naive deterministic pass: first 3 cards in sorted suit/rank order."""
    ordered = sorted(hand, key=lambda c: (SUIT_ORDER[parse_card(c)[1]], parse_card(c)[0]))
    return ordered[:3]


def choose_pass_opponent(hand: List[str]) -> List[str]:
    """Fixed deterministic opponent pass: highest 3 cards by rank, then suit."""
    ordered = sorted(hand, key=lambda c: (-parse_card(c)[0], -SUIT_ORDER[parse_card(c)[1]]))
    return ordered[:3]


def choose_pass_tas(hand: List[str]) -> List[str]:
    """Strategic penalty-avoiding pass: shed Qs/As/Ks, high hearts, and create voids."""
    suit_counts = {s: sum(1 for c in hand if parse_card(c)[1] == s) for s in "cdsh"}

    def danger(card: str) -> Tuple[float, int, int]:
        r, s = parse_card(card)
        score = 0.0
        if card == "Qs":
            score = 120.0 if suit_counts["s"] <= 4 else 40.0
        elif s == "s" and r == 14:
            score = 105.0 if suit_counts["s"] <= 4 else 55.0
        elif s == "s" and r == 13:
            score = 98.0 if suit_counts["s"] <= 4 else 50.0
        elif s == "h":
            score = 60.0 + r * 2.2
        else:
            # Prefer shedding high cards in short suits to open void opportunities
            void_bonus = 28.0 if suit_counts[s] <= 2 else (14.0 if suit_counts[s] == 3 else 0.0)
            score = r * 2.5 + void_bonus
        return (-score, -r, -SUIT_ORDER[s])

    return sorted(hand, key=danger)[:3]


def choose_card_baseline(legal: List[str], rng: random.Random) -> str:
    """Deterministic RNG-seeded random legal card play."""
    return rng.choice(sorted(legal))


def choose_card_opponent(
    legal: List[str],
    trick_suit: str,
    current_trick: List[Dict[str, str]],
) -> str:
    """Fixed deterministic moderate opponent: avoids Qs when possible, plays mid-low."""
    if len(current_trick) == 0:
        # Lead lowest non-Qs card
        return min(legal, key=lambda c: (1 if c == "Qs" else 0, parse_card(c)[0], SUIT_ORDER[parse_card(c)[1]]))

    trick_cards = [t["card"] for t in current_trick]
    lead_rank = max(parse_card(c)[0] for c in trick_cards if parse_card(c)[1] == trick_suit)
    follow = [c for c in legal if parse_card(c)[1] == trick_suit]
    if follow:
        under = [c for c in follow if parse_card(c)[0] < lead_rank]
        if under:
            return max(under, key=lambda c: parse_card(c)[0])
        return min(follow, key=lambda c: parse_card(c)[0])

    if "Qs" in legal:
        return "Qs"
    hearts = [c for c in legal if parse_card(c)[1] == "h"]
    if hearts:
        return max(hearts, key=lambda c: parse_card(c)[0])
    return max(legal, key=lambda c: (parse_card(c)[0], SUIT_ORDER[parse_card(c)[1]]))


def choose_card_tas(
    hand: List[str],
    legal: List[str],
    trick_num: int,
    trick_suit: str,
    current_trick: List[Dict[str, str]],
    hearts_broken: bool,
    seen_cards: set[str],
) -> str:
    """Penalty-avoiding card-counting heuristic solver."""
    if len(legal) == 1:
        return legal[0]

    qs_out = "Qs" not in seen_cards and "Qs" not in hand
    suit_counts = {s: sum(1 for c in hand if parse_card(c)[1] == s) for s in "cdsh"}
    shift = len(current_trick)
    trick_cards = [t["card"] for t in current_trick]
    trick_pts = sum(card_points(c) for c in trick_cards)
    qs_in_trick = "Qs" in trick_cards

    # Leading a trick
    if shift == 0:
        def lead_score(c: str) -> Tuple[float, int, int]:
            r, s = parse_card(c)
            pts_risk = 0.0
            if s == "h":
                pts_risk += 40.0 + r * 3.0
            elif c == "Qs":
                pts_risk += 150.0
            elif s == "s" and r in (13, 14) and qs_out:
                pts_risk += 95.0 + r
            else:
                # Prefer low cards in suits where few higher cards remain
                higher_unseen = sum(
                    1 for hr in range(r + 1, 15)
                    if f"{'TJQKA'[hr-10] if hr>=10 else hr}{s}" not in seen_cards
                    and f"{'TJQKA'[hr-10] if hr>=10 else hr}{s}" not in hand
                )
                # Lower rank is safer; more unseen higher cards means others are more likely to take it
                pts_risk += r * 2.4 - higher_unseen * 0.8
                if s == "s" and r < 12 and qs_out:
                    # Low spade can safely flush out Qs if opponents hold it
                    pts_risk -= 6.0
                if suit_counts[s] == 1 and r <= 9:
                    pts_risk -= 3.5
            return (pts_risk, r, SUIT_ORDER[s])

        return min(legal, key=lead_score)

    # Following suit
    follow = [c for c in legal if parse_card(c)[1] == trick_suit]
    if follow:
        lead_rank = max(parse_card(c)[0] for c in trick_cards if parse_card(c)[1] == trick_suit)
        under = [c for c in follow if parse_card(c)[0] < lead_rank]
        over = [c for c in follow if parse_card(c)[0] > lead_rank]
        last_to_act = (shift == 3)

        # Avoid taking penalty points at almost all costs
        if trick_pts > 0 or qs_in_trick:
            if under:
                # Duck with the highest safe losing card
                return max(under, key=lambda c: parse_card(c)[0])
            # Forced to win: if spades and we must win, never play Qs unless it's the only option
            if trick_suit == "s" and "Qs" in over and len(over) > 1:
                over_no_qs = [c for c in over if c != "Qs"]
                return max(over_no_qs, key=lambda c: parse_card(c)[0])
            # Last to act and forced to win: dump highest card (since points are already fixed)
            if last_to_act:
                return max(over, key=lambda c: parse_card(c)[0])
            # Earlier seat forced to win: play lowest winning card to minimize over-trumping loss
            return min(over, key=lambda c: parse_card(c)[0])

        # Trick currently has 0 penalty points
        if last_to_act:
            # Guaranteed safe trick! Dump the highest card in this suit (except Qs unless safe)
            if trick_suit == "s" and "Qs" in follow and len(follow) > 1:
                # Playing Qs as last card when taking the trick would give ourselves 13 pts!
                safe_follow = [c for c in follow if c != "Qs"]
                if under:
                    return max(under, key=lambda c: parse_card(c)[0])
                return max(safe_follow, key=lambda c: parse_card(c)[0])
            return max(follow, key=lambda c: parse_card(c)[0])

        # Players remain after us: check Qs danger on spades
        if trick_suit == "s" and qs_out:
            if under:
                return max(under, key=lambda c: parse_card(c)[0])
            safe_over = [c for c in over if c != "Qs"]
            return min(safe_over if safe_over else over, key=lambda c: parse_card(c)[0])

        # Trick 1 usually has no points; dump high club safely
        if trick_num == 1 and trick_suit == "c":
            return max(follow, key=lambda c: parse_card(c)[0])

        # Otherwise duck safely under current winner with highest losing card, else lowest card
        if under:
            return max(under, key=lambda c: parse_card(c)[0])
        return min(follow, key=lambda c: parse_card(c)[0])

    # Void in trick suit: discard highest-danger card!
    def discard_priority(c: str) -> Tuple[float, int, int]:
        r, s = parse_card(c)
        if c == "Qs":
            return (-200.0, -r, -SUIT_ORDER[s])
        if s == "s" and r in (13, 14) and qs_out:
            return (-140.0 - r, -r, -SUIT_ORDER[s])
        if s == "h":
            return (-90.0 - r * 2.0, -r, -SUIT_ORDER[s])
        # Create voids in short non-heart suits
        short_bonus = 25.0 if suit_counts[s] == 1 else (12.0 if suit_counts[s] == 2 else 0.0)
        return (-r * 2.5 - short_bonus, -r, -SUIT_ORDER[s])

    return min(legal, key=discard_priority)


def run_single_episode(deal: Dict[str, Any], policy: str) -> Dict[str, Any]:
    """Run one deterministic full 13-trick round of Hearts for deal & policy."""
    seed = int(deal["rng_seed"])
    random.seed(seed)
    base_rng = random.Random(seed + 10000)

    env = HeartsEnv(list(PLAYER_NAMES), maxScore=1)
    actions: List[Dict[str, Any]] = []
    seen_cards: set[str] = set()
    p0_final_score = 0
    all_scores: Dict[str, int] = {}
    winner_name = ""
    shooting_moon = False

    with redirect_stdout(io.StringIO()):
        env.reset()
        # Enter NewRound -> deals cards deterministically using seeded random
        random.seed(seed)
        obs, reward, done, info = env.step(None)

        # Enter PassCards phase
        obs, reward, done, info = env.step(None)
        while env.event == "PassCards":
            p_name = obs["data"]["playerName"]
            hand = list(obs["data"]["hand"])
            if p_name == "p0":
                pass_cards = choose_pass_baseline(hand) if policy == "baseline" else choose_pass_tas(hand)
            else:
                pass_cards = choose_pass_opponent(hand)

            actions.append({
                "i": len(actions),
                "phase": "PassCards",
                "player": p_name,
                "pass_cards": list(pass_cards),
            })
            obs, reward, done, info = env.step({
                "event_name": "PassCards_Action",
                "data": {"playerName": p_name, "action": {"passCards": pass_cards}},
            })

        # Step through ShowPlayerHand until PlayTrick
        while env.event == "ShowPlayerHand":
            obs, reward, done, info = env.step(None)

        # Main 13-trick loop
        safety_steps = 0
        while not done and safety_steps < 500:
            safety_steps += 1
            if env.event == "PlayTrick":
                if not obs or obs.get("event_name") != "PlayTrick":
                    obs, reward, done, info = env.step(None)
                obs_data = obs["data"]
                p_name = obs_data["playerName"]
                hand = list(obs_data["hand"])
                trick_num = int(obs_data["trickNum"])
                trick_suit = obs_data["trickSuit"]
                current_trick = list(obs_data["currentTrick"])
                hearts_broken = bool(obs_data["IsHeartsBroken"])

                legal = get_legal_cards(hand, trick_num, trick_suit, current_trick, hearts_broken)
                if p_name == "p0":
                    if policy == "baseline":
                        chosen = choose_card_baseline(legal, base_rng)
                    else:
                        chosen = choose_card_tas(hand, legal, trick_num, trick_suit, current_trick, hearts_broken, seen_cards)
                else:
                    chosen = choose_card_opponent(legal, trick_suit, current_trick)

                seen_cards.add(chosen)
                actions.append({
                    "i": len(actions),
                    "phase": "PlayTrick",
                    "trick": trick_num,
                    "player": p_name,
                    "card": chosen,
                    "pts": card_points(chosen),
                })
                obs, reward, done, info = env.step({
                    "event_name": "PlayTrick_Action",
                    "data": {"playerName": p_name, "action": {"card": chosen}},
                })
            elif env.event == "ShowTrickEnd":
                obs, reward, done, info = env.step(None)
            elif env.event == "RoundEnd":
                obs, reward, done, info = env.step(None)
                if obs and "data" in obs:
                    shooting_moon = bool(obs["data"].get("ShootingMoon", False))
            elif env.event == "GameOver":
                obs, reward, done, info = env.step(None)
                if obs and "data" in obs:
                    for p_entry in obs["data"].get("players", []):
                        all_scores[p_entry["playerName"]] = int(p_entry["score"])
                    winner_name = str(obs["data"].get("Winner", ""))
                    p0_final_score = all_scores.get("p0", 0)
            else:
                obs, reward, done, info = env.step(None)

    assert len(all_scores) == 4, f"Expected 4 player scores, got {all_scores}"
    assert sum(all_scores.values()) in (26, 78), f"Unexpected Hearts score sum: {all_scores}"

    min_score = min(all_scores.values())
    solved = (p0_final_score == min_score)
    strict_win = (p0_final_score < min(v for k, v in all_scores.items() if k != "p0"))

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
    actions_hash = canonical_sha256(actions)
    state_hash = canonical_sha256(final_state)
    determinism_hash = canonical_sha256({"actions": actions_hash, "state": state_hash})

    return {
        "actions": actions,
        "final_score": p0_final_score,
        "frames_or_moves": len(actions),
        "all_scores": all_scores,
        "winner": winner_name,
        "shooting_moon": shooting_moon,
        "solved": solved,
        "strict_win": strict_win,
        "actions_sha256": actions_hash,
        "state_sha256": state_hash,
        "determinism_hash": determinism_hash,
    }


def build_replay(deal: Dict[str, Any], policy: str, host: str) -> Dict[str, Any]:
    t0 = time.perf_counter()
    r1 = run_single_episode(deal, policy)
    t1 = time.perf_counter()
    r2 = run_single_episode(deal, policy)
    t2 = time.perf_counter()

    det_match = r1["determinism_hash"] == r2["determinism_hash"]
    act_match = r1["actions_sha256"] == r2["actions_sha256"]
    st_match = r1["state_sha256"] == r2["state_sha256"]
    verified = det_match and act_match and st_match

    if not verified:
        raise RuntimeError(f"Double-run mismatch for {deal['deal_id']} ({policy})")

    agent_id = "baseline_random_legal" if policy == "baseline" else "tas_penalty_avoid_heuristic"
    level_id = f"{deal['deal_id']}_{policy}"
    scores_str = ", ".join(f"{k}={v}" for k, v in r1["all_scores"].items())
    outcome = "strict_win" if r1["strict_win"] else ("tied_win" if r1["solved"] else "loss")

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": int(deal["rng_seed"]),
        "tick_rate_hz": 0,
        "actions": r1["actions"],
        "final_score": int(r1["final_score"]),
        "frames_or_moves": int(r1["frames_or_moves"]),
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": r1["determinism_hash"],
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": True,
        "solved": bool(r1["solved"]),
        "is_cleared": bool(r1["solved"]),
        "notes": (
            f"{deal['deal_id']} ({deal['tier']}) {policy}: p0={r1['final_score']} pts "
            f"({outcome}, winner={r1['winner']}, {scores_str}). Double-run verified on {host}."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit": COMMIT_SHA,
            "license": LICENSE_NAME,
            "deal_id": deal["deal_id"],
            "difficulty_tier": deal["tier"],
            "policy": policy,
            "agent_seat": "p0",
            "scores": r1["all_scores"],
            "winner": r1["winner"],
            "outcome": outcome,
            "shooting_moon": r1["shooting_moon"],
            "solved": bool(r1["solved"]),
            "strict_win": bool(r1["strict_win"]),
            "actions_sha256": r1["actions_sha256"],
            "state_sha256": r1["state_sha256"],
            "determinism_hash_match": det_match,
            "actions_sha256_match": act_match,
            "state_sha256_match": st_match,
            "run1_elapsed_ms": round((t1 - t0) * 1000.0, 3),
            "run2_elapsed_ms": round((t2 - t1) * 1000.0, 3),
            "double_run_elapsed_ms": round((t2 - t0) * 1000.0, 3),
            "host": host,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run ext_py_gym_hearts double-run benchmark")
    parser.add_argument("--out-dir", type=Path, required=True, help="Directory for replay JSONs")
    parser.add_argument("--summary-out", type=Path, required=True, help="Path for summary.json")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    host = socket.gethostname()
    results: List[Dict[str, Any]] = []

    for deal in DEALS:
        for policy in ("baseline", "tas_solver"):
            replay = build_replay(deal, policy, host)
            out_path = args.out_dir / f"{GAME_ID}_{deal['deal_id']}_{policy}.json"
            out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            results.append({
                "file": out_path.name,
                "deal_id": deal["deal_id"],
                "policy": policy,
                "p0_score": replay["final_score"],
                "solved": replay["solved"],
                "strict_win": replay["extra"]["strict_win"],
                "winner": replay["extra"]["winner"],
                "determinism_hash": replay["determinism_hash"],
                "double_run_elapsed_ms": replay["extra"]["double_run_elapsed_ms"],
            })
            print(
                f"{deal['deal_id']} [{policy:10s}] p0={replay['final_score']:2d} "
                f"solved={str(replay['solved']):5s} winner={replay['extra']['winner']} "
                f"hash={replay['determinism_hash'][:19]}..."
            )

    base = [r for r in results if r["policy"] == "baseline"]
    tas = [r for r in results if r["policy"] == "tas_solver"]
    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE_NAME,
        "host": host,
        "total_runs": len(results),
        "verified_double_runs": len(results),
        "baseline_solved": sum(1 for r in base if r["solved"]),
        "baseline_strict_wins": sum(1 for r in base if r["strict_win"]),
        "baseline_total_penalty": sum(r["p0_score"] for r in base),
        "baseline_avg_penalty": round(sum(r["p0_score"] for r in base) / len(base), 3),
        "tas_solved": sum(1 for r in tas if r["solved"]),
        "tas_strict_wins": sum(1 for r in tas if r["strict_win"]),
        "tas_total_penalty": sum(r["p0_score"] for r in tas),
        "tas_avg_penalty": round(sum(r["p0_score"] for r in tas) / len(tas), 3),
        "runs": results,
    }
    args.summary_out.parent.mkdir(parents=True, exist_ok=True)
    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"\nSUMMARY: baseline solved={summary['baseline_solved']}/8 "
        f"(avg_pts={summary['baseline_avg_penalty']}) vs "
        f"tas_solver solved={summary['tas_solved']}/8 "
        f"(avg_pts={summary['tas_avg_penalty']})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
