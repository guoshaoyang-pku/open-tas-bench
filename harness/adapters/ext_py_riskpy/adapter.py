#!/usr/bin/env python3
"""open-tas-bench adapter for Mouwrice/RiskPy (ext_py_riskpy).

Wraps upstream Mouwrice/RiskPy (MIT, commit 6215030b432d8eccdc6f4f90cac93e1ccc533531)
without modifying upstream source files. Provides:
- Runtime tqdm stub (trange = range) for headless Python 3.10 stdlib execution
- Strictly deterministic territory/continent ordering and seeded RNG
- 8 diverse deterministic Risk scenarios (2- to 4-player, varied opponent aggression)
- Baseline greedy deterministic expansion policy vs. strategic continent-focused TAS policy
- Double-run verification on determinism_hash, actions_sha256, and state_sha256
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import socket
import sys
import time
import types
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ADAPTER_ID = "ext_py_riskpy"
UPSTREAM_REPO = "Mouwrice/RiskPy"
UPSTREAM_COMMIT = "6215030b432d8eccdc6f4f90cac93e1ccc533531"
UPSTREAM_LICENSE = "MIT"
METRIC_LABEL = (
    "risk_match_score "
    "(win=1000+10*territory_diff+5*army_adv+speed_bonus, "
    "loss=max(0,100+5*agent_territories+agent_armies//5))"
)

HERE = Path(__file__).resolve().parent
UPSTREAM_SRC = HERE / "upstream" / "src"


def _load_upstream():
    """Install minimal tqdm shim and import upstream RiskPy modules."""
    if "tqdm" not in sys.modules:
        tqdm_stub = types.ModuleType("tqdm")
        tqdm_stub.trange = range
        sys.modules["tqdm"] = tqdm_stub
    src_str = str(UPSTREAM_SRC)
    if src_str not in sys.path:
        sys.path.insert(0, src_str)
    from board import ClassicBoard  # type: ignore
    import dice  # type: ignore
    from game import Game, execute_free_move, first_player  # type: ignore
    from player import Player  # type: ignore
    from territory import Territory  # type: ignore
    return ClassicBoard, Game, Player, Territory, dice, execute_free_move, first_player


ClassicBoard, Game, Player, Territory, dice_mod, execute_free_move, first_player = _load_upstream()


def _sorted_territories(player) -> List:
    return sorted(player.territories, key=lambda t: t.id)


def _continent_stats(board, player) -> Dict[int, Tuple[int, int, int]]:
    """Return {continent_id: (owned_by_player, total_territories, bonus)}."""
    counts: Dict[int, int] = {}
    totals: Dict[int, int] = {}
    bonuses: Dict[int, int] = {}
    for c in board.continents:
        counts[c.id] = 0
        totals[c.id] = 0
        bonuses[c.id] = board.armies_per_continent.get(c, 0)
    for t in board.territories:
        cid = t.continent.id
        totals[cid] += 1
        if t.player == player:
            counts[cid] += 1
    return {cid: (counts[cid], totals[cid], bonuses[cid]) for cid in totals}


def _enemy_neighbors(territory, player) -> List:
    return sorted(
        [n for n in territory.connections if n.player is not None and n.player != player],
        key=lambda t: t.id,
    )


def _friendly_neighbors(territory, player) -> List:
    return sorted(
        [n for n in territory.connections if n.player == player],
        key=lambda t: t.id,
    )


class DeterministicRandomOpponent(Player):
    """Deterministic mirror of upstream RandomPlayer without set-order nondeterminism."""

    def __init__(self, name: str, color: str, attack_chance: float = 0.5):
        super().__init__(name, color)
        self.attack_chance = attack_chance

    def claim_territory(self, board):
        return random.randint(0, len(board.free_territories) - 1)

    def place_armies(self, board):
        if self.armies <= 0:
            return []
        terrs = _sorted_territories(self)
        if not terrs:
            return []
        placement = []
        amount = random.randint(1, len(terrs))
        armies_placed = 0
        for _ in range(amount):
            rem = self.armies - armies_placed
            if rem <= 0 or not terrs:
                break
            idx = random.randint(0, len(terrs) - 1)
            qty = random.randint(1, rem)
            placement.append((qty, terrs[idx]))
            del terrs[idx]
            armies_placed += qty
        if armies_placed < self.armies and placement:
            qty0, t0 = placement[0]
            placement[0] = (qty0 + (self.armies - armies_placed), t0)
        return placement

    def attack(self, board):
        if random.random() >= self.attack_chance:
            return None
        valid_attacks = []
        for terr in _sorted_territories(self):
            if terr.armies >= 2:
                enemies = _enemy_neighbors(terr, self)
                if enemies:
                    valid_attacks.append((terr, random.choice(enemies)))
        if not valid_attacks:
            return None
        attacker, defender = random.choice(valid_attacks)
        num_dice = random.randint(1, min(attacker.armies - 1, 3))
        return num_dice, attacker, defender

    def capture(self, num_dice: int, attacker, defender):
        return random.randint(num_dice, attacker.armies - 1)

    def defend(self, num_dice: int, attacker, defender, board):
        return min(2, defender.armies)

    def free_move(self, board):
        valid_origins = [t for t in _sorted_territories(self) if t.armies > 1]
        if not valid_origins:
            return None
        origin = random.choice(valid_origins)
        valid_dests = _friendly_neighbors(origin, self)
        if not valid_dests:
            return None
        dest = random.choice(valid_dests)
        armies = random.randint(1, origin.armies - 1)
        return armies, origin, dest


class BaselineGreedyPlayer(Player):
    """Simple deterministic expansion baseline (no continent planner or fortification)."""

    def __init__(self, name: str, color: str):
        super().__init__(name, color)
        self._attack_budget = 0

    def claim_territory(self, board):
        # Deterministically pick the first free territory by lowest territory ID.
        best_idx = 0
        best_id = board.free_territories[0].id
        for idx, t in enumerate(board.free_territories):
            if t.id < best_id:
                best_id = t.id
                best_idx = idx
        return best_idx

    def place_armies(self, board):
        self._attack_budget = 6
        if self.armies <= 0:
            return []
        terrs = _sorted_territories(self)
        border = [t for t in terrs if _enemy_neighbors(t, self)]
        target = border[0] if border else terrs[0]
        return [(self.armies, target)]

    def attack(self, board):
        if self._attack_budget <= 0:
            return None
        for terr in _sorted_territories(self):
            if terr.armies < 2:
                continue
            enemies = _enemy_neighbors(terr, self)
            for enemy in enemies:
                if terr.armies > enemy.armies:
                    self._attack_budget -= 1
                    num_dice = min(3, terr.armies - 1)
                    return num_dice, terr, enemy
        return None

    def capture(self, num_dice: int, attacker, defender):
        return min(attacker.armies - 1, max(num_dice, attacker.armies // 2))

    def defend(self, num_dice: int, attacker, defender, board):
        return min(2, defender.armies)

    def free_move(self, board):
        return None


class TasStrategicPlayer(Player):
    """Strategic continent-focused attack & reinforcement planner."""

    # Higher value = more desirable continent to claim/complete (small, high bonus/size).
    CONTINENT_PRIORITY = {
        6: 3.0,   # Australia (4 terr, bonus 2, 1 choke point)
        4: 2.6,   # South America (4 terr, bonus 2, 2 choke points)
        5: 2.1,   # Africa (6 terr, bonus 3)
        2: 1.9,   # Europe (7 terr, bonus 5)
        1: 1.8,   # North America (9 terr, bonus 5)
        3: 1.0,   # Asia (12 terr, bonus 7)
    }

    def __init__(self, name: str, color: str):
        super().__init__(name, color)
        self._attack_budget = 0

    def claim_territory(self, board):
        stats = _continent_stats(board, self)
        best_idx = 0
        best_score = (-1e9, -1)
        for idx, t in enumerate(board.free_territories):
            owned, total, bonus = stats[t.continent.id]
            base = self.CONTINENT_PRIORITY.get(t.continent.id, 1.0)
            progress = owned / max(1, total)
            adj_own = sum(1 for n in t.connections if n.player == self)
            score = (base * 10.0 + progress * 12.0 + adj_own * 2.5 + bonus * 0.4, -t.id)
            if score > best_score:
                best_score = score
                best_idx = idx
        return best_idx

    def _continent_target_id(self, board) -> Optional[int]:
        stats = _continent_stats(board, self)
        best_cid = None
        best_val = -1.0
        for cid, (owned, total, bonus) in stats.items():
            if owned == 0 or owned == total:
                continue
            ratio = owned / max(1, total)
            priority = self.CONTINENT_PRIORITY.get(cid, 1.0)
            val = ratio * 10.0 + priority * 2.0 + bonus * 0.5
            if val > best_val:
                best_val = val
                best_cid = cid
        return best_cid

    def place_armies(self, board):
        self._attack_budget = 20
        if self.armies <= 0:
            return []
        terrs = _sorted_territories(self)
        stats = _continent_stats(board, self)
        target_cid = self._continent_target_id(board)

        border_scores: List[Tuple[float, int, object]] = []
        for t in terrs:
            enemies = _enemy_neighbors(t, self)
            if not enemies:
                continue
            weakest_enemy = min(enemies, key=lambda e: (e.armies, e.id))
            # Prefer territories adjacent to target continent enemies or defending owned continents.
            owned_here, total_here, bonus_here = stats[t.continent.id]
            owns_continent = (owned_here == total_here)
            score = 0.0
            if owns_continent:
                score += 18.0 + bonus_here * 2.0
            if target_cid is not None:
                if any(e.continent.id == target_cid for e in enemies):
                    score += 22.0
                if t.continent.id == target_cid:
                    score += 10.0
            # Reward attacking weak neighbors where a single push breaks through.
            advantage = t.armies - weakest_enemy.armies
            score += max(-6.0, min(15.0, advantage * 1.5))
            if weakest_enemy.armies <= 2:
                score += 6.0
            # Slightly prefer territories facing fewer enemy neighbors (choke points).
            score -= len(enemies) * 0.5
            border_scores.append((score, -t.id, t))

        if not border_scores:
            return [(self.armies, terrs[0])]

        border_scores.sort(reverse=True)
        top = border_scores[0][2]
        if len(border_scores) >= 2 and self.armies >= 6:
            second = border_scores[1][2]
            primary = int(self.armies * 0.7)
            secondary = self.armies - primary
            if secondary > 0:
                return [(primary, top), (secondary, second)]
        return [(self.armies, top)]

    def attack(self, board):
        if self._attack_budget <= 0:
            return None
        stats = _continent_stats(board, self)
        target_cid = self._continent_target_id(board)

        # Check if any opponent owns an entire continent so we can break it.
        enemy_full_continents = set()
        players_seen = {t.player for t in board.territories if t.player is not None and t.player != self}
        for opp in players_seen:
            opp_stats = _continent_stats(board, opp)
            for cid, (owned, total, _) in opp_stats.items():
                if owned == total and total > 0:
                    enemy_full_continents.add(cid)

        candidates = []
        for attacker in _sorted_territories(self):
            if attacker.armies < 2:
                continue
            for defender in _enemy_neighbors(attacker, self):
                diff = attacker.armies - defender.armies
                ratio = attacker.armies / max(1, defender.armies)
                # Require a clear advantage for standard attacks, or slightly tighter if breaking a continent.
                breaks_continent = defender.continent.id in enemy_full_continents
                completes_target = (target_cid is not None and defender.continent.id == target_cid)
                if defender.armies == 1 and attacker.armies >= 2:
                    pass
                elif breaks_continent and diff >= 1:
                    pass
                elif completes_target and (diff >= 1 or ratio >= 1.2):
                    pass
                elif diff >= 2 and ratio >= 1.35:
                    pass
                else:
                    continue

                score = diff * 3.0 + ratio * 2.0
                if breaks_continent:
                    score += 20.0
                if completes_target:
                    owned, total, bonus = stats[defender.continent.id]
                    score += 14.0 + (owned / max(1, total)) * 12.0 + bonus
                if len(defender.player.territories) <= 2:
                    score += 18.0
                if defender.armies == 1:
                    score += 5.0
                candidates.append((score, -attacker.id, -defender.id, attacker, defender))

        if not candidates:
            return None
        candidates.sort(reverse=True)
        _, _, _, attacker, defender = candidates[0]
        self._attack_budget -= 1
        num_dice = min(3, attacker.armies - 1)
        return num_dice, attacker, defender

    def capture(self, num_dice: int, attacker, defender):
        max_move = attacker.armies - 1
        if max_move <= num_dice:
            return max_move
        attacker_enemies = _enemy_neighbors(attacker, self)
        if not attacker_enemies:
            return max_move
        # Keep a minimal garrison proportional to remaining enemy threat on attacker.
        max_threat = max(e.armies for e in attacker_enemies)
        desired_leave = max(1, min(max_threat - 1, max_move // 2))
        move = attacker.armies - desired_leave
        return max(num_dice, min(max_move, move))

    def defend(self, num_dice: int, attacker, defender, board):
        return min(2, defender.armies)

    def free_move(self, board):
        # Fortify toward the nearest frontline territory via deterministic BFS from the largest interior stack.
        from collections import deque
        interior = [t for t in _sorted_territories(self) if t.armies > 1 and not _enemy_neighbors(t, self)]
        if not interior:
            return None
        interior.sort(key=lambda t: (-t.armies, t.id))
        for origin in interior:
            friends = _friendly_neighbors(origin, self)
            if not friends:
                continue
            # Prefer immediate frontline neighbor first.
            frontline = [f for f in friends if _enemy_neighbors(f, self)]
            if frontline:
                frontline.sort(key=lambda f: (-max(e.armies for e in _enemy_neighbors(f, self)), f.id))
                return origin.armies - 1, origin, frontline[0]
            # Otherwise BFS across owned territories to move 1 hop closer to any frontline.
            q = deque([(f, f) for f in friends])
            seen = {origin.id} | {f.id for f in friends}
            while q:
                cur, first_hop = q.popleft()
                if _enemy_neighbors(cur, self):
                    return origin.armies - 1, origin, first_hop
                for nxt in _friendly_neighbors(cur, self):
                    if nxt.id not in seen:
                        seen.add(nxt.id)
                        q.append((nxt, first_hop))
        return None


SCENARIOS = [
    {"id": "duel_balanced_s1001", "seed": 1001, "opp_chances": [0.55], "max_turns": 160, "tier": "duel_balanced"},
    {"id": "duel_hostile_s1002", "seed": 1002, "opp_chances": [0.90], "max_turns": 160, "tier": "duel_hostile"},
    {"id": "duel_cautious_s1003", "seed": 1003, "opp_chances": [0.30], "max_turns": 160, "tier": "duel_cautious"},
    {"id": "tri_balanced_s2004", "seed": 2004, "opp_chances": [0.50, 0.60], "max_turns": 220, "tier": "tri_balanced"},
    {"id": "tri_hostile_s2005", "seed": 2005, "opp_chances": [0.85, 0.85], "max_turns": 220, "tier": "tri_hostile"},
    {"id": "tri_mixed_s2006", "seed": 2006, "opp_chances": [0.35, 0.85], "max_turns": 220, "tier": "tri_mixed"},
    {"id": "quad_balanced_s3007", "seed": 3007, "opp_chances": [0.50, 0.55, 0.50], "max_turns": 280, "tier": "quad_balanced"},
    {"id": "quad_hostile_s3008", "seed": 3008, "opp_chances": [0.85, 0.80, 0.90], "max_turns": 280, "tier": "quad_hostile"},
]

POLICIES = [
    ("baseline", "baseline_greedy_expand", BaselineGreedyPlayer),
    ("tas", "tas_continent_planner", TasStrategicPlayer),
]


def _sha256_json(obj) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def _board_snapshot(board) -> List[List[int]]:
    return [
        [t.id, (t.player.id if t.player is not None else -1), t.armies]
        for t in sorted(board.territories, key=lambda x: x.id)
    ]


def _run_once(scenario: Dict, policy_key: str, agent_id: str, policy_cls) -> Tuple[Dict, float]:
    t0 = time.perf_counter()
    random.seed(scenario["seed"])

    agent = policy_cls("Agent", "")
    opponents = [
        DeterministicRandomOpponent(f"Opp{i+1}", "", attack_chance=ch)
        for i, ch in enumerate(scenario["opp_chances"])
    ]
    players = [agent] + opponents
    num_players = len(players)
    board = ClassicBoard(num_players)
    game = Game(players, board)
    game.setup(verbose=False)

    # Decide starting player using upstream dice logic.
    cur_idx = first_player(game.players, verbose=False)

    actions = []
    turns_played = 0
    max_turns = scenario["max_turns"]
    attacks_agent = 0
    captures_agent = 0

    while not game.game_over and turns_played < max_turns and len(game.players) > 1:
        cur_idx %= len(game.players)
        cur = game.players[cur_idx]
        turns_played += 1

        game.accumulate_armies(cur, verbose=False)
        army_placement = cur.place_armies(game.board) or []
        placed_total = 0
        for qty, terr in army_placement:
            qty = min(int(qty), cur.armies)
            if qty > 0 and terr.player == cur:
                game.board.place_armies(terr, cur, qty)
                placed_total += qty

        turn_attacks = 0
        turn_captures = 0
        attack = cur.attack(game.board)
        safety = 0
        while attack is not None and not game.game_over and safety < 40:
            safety += 1
            num_dice, attacker, defender = attack
            if attacker.player != cur or defender.player == cur or attacker.armies < 2:
                break
            num_dice = max(1, min(3, attacker.armies - 1, int(num_dice)))
            prev_owner = defender.player
            game.simulate_attack(cur, num_dice, attacker, defender, verbose=False)
            turn_attacks += 1
            captured = (defender.player == cur and prev_owner != cur)
            if captured:
                turn_captures += 1
            if cur == agent:
                attacks_agent += 1
                if captured:
                    captures_agent += 1
            if len(cur.territories) == 0 or game.game_over:
                break
            attack = cur.attack(game.board)

        if not game.game_over and len(cur.territories) > 0:
            fm = cur.free_move(game.board)
            if fm is not None:
                armies, origin, dest = fm
                if (
                    origin.player == cur
                    and dest.player == cur
                    and origin != dest
                    and 0 < armies < origin.armies
                ):
                    execute_free_move(armies, origin, dest, cur)

        actions.append(
            {
                "t": turns_played,
                "p": cur.id,
                "placed": placed_total,
                "atk": turn_attacks,
                "cap": turn_captures,
                "terrs": len(cur.territories),
            }
        )

        # Advance to next surviving player by original id order.
        if cur in game.players:
            cur_idx = (game.players.index(cur) + 1) % len(game.players)
        else:
            cur_idx %= max(1, len(game.players))

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    snap = _board_snapshot(game.board)
    agent_terrs = sum(1 for _, pid, _ in snap if pid == 0)
    agent_armies = sum(a for _, pid, a in snap if pid == 0)
    opp_terrs = len(snap) - agent_terrs
    opp_armies = sum(a for _, pid, a in snap if pid != 0)
    territory_diff = agent_terrs - opp_terrs
    army_adv = agent_armies - opp_armies

    if game.game_over and len(game.players) == 1 and game.players[0] == agent:
        outcome = "win"
        solved = True
        termination_reason = "world_domination"
        speed_bonus = max(0, max_turns - turns_played)
        final_score = 1000 + 10 * territory_diff + 5 * army_adv + speed_bonus
    elif agent_terrs == 0:
        outcome = "loss"
        solved = False
        termination_reason = "eliminated"
        final_score = 0
    else:
        outcome = "loss"
        solved = False
        termination_reason = "turn_cap" if not game.game_over else "opponent_win"
        final_score = max(0, 100 + 5 * agent_terrs + agent_armies // 5)

    actions_sha = _sha256_json(actions)
    state_sha = _sha256_json(
        {
            "snap": snap,
            "outcome": outcome,
            "turns": turns_played,
            "final_score": final_score,
        }
    )
    det_sha = _sha256_json(
        {
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "game_id": ADAPTER_ID,
            "level_id": f"{scenario['id']}_{policy_key}",
            "rng_seed": scenario["seed"],
        }
    )

    result = {
        "schema_version": "1.0",
        "game_id": ADAPTER_ID,
        "commit_sha": UPSTREAM_COMMIT,
        "level_id": f"{scenario['id']}_{policy_key}",
        "rng_seed": scenario["seed"],
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": turns_played,
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": det_sha,
        "agent_id": agent_id,
        "verified_double_run": True,
        "solved": solved,
        "is_cleared": solved,
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit": UPSTREAM_COMMIT,
            "license": UPSTREAM_LICENSE,
            "scenario_id": scenario["id"],
            "difficulty_tier": scenario["tier"],
            "num_players": num_players,
            "opp_attack_chances": scenario["opp_chances"],
            "max_turns": max_turns,
            "policy": policy_key,
            "outcome": outcome,
            "termination_reason": termination_reason,
            "solved": solved,
            "agent_territories": agent_terrs,
            "opp_territories": opp_terrs,
            "territory_diff": territory_diff,
            "agent_armies": agent_armies,
            "opp_armies": opp_armies,
            "army_adv": army_adv,
            "attacks_agent": attacks_agent,
            "captures_agent": captures_agent,
            "actions_sha256": actions_sha,
            "state_sha256": state_sha,
            "final_board_snapshot": snap,
            "host": socket.gethostname(),
        },
    }
    return result, elapsed_ms


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", required=True, help="Directory to write replay JSONs")
    parser.add_argument("--summary-out", required=True, help="Path to write summary.json")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    summary_path = Path(args.summary_out)
    summary_path.parent.mkdir(parents=True, exist_ok=True)

    rows = []
    all_ok = True
    for scenario in SCENARIOS:
        for policy_key, agent_id, policy_cls in POLICIES:
            r1, ms1 = _run_once(scenario, policy_key, agent_id, policy_cls)
            r2, ms2 = _run_once(scenario, policy_key, agent_id, policy_cls)

            det_match = r1["determinism_hash"] == r2["determinism_hash"]
            act_match = r1["extra"]["actions_sha256"] == r2["extra"]["actions_sha256"]
            st_match = r1["extra"]["state_sha256"] == r2["extra"]["state_sha256"]
            if not (det_match and act_match and st_match):
                all_ok = False
                raise RuntimeError(
                    f"Double-run mismatch for {scenario['id']} {policy_key}: "
                    f"det={det_match} act={act_match} st={st_match}"
                )

            now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
            r1["verified_at"] = now_iso
            r1["verified_double_run"] = True
            r1["extra"]["determinism_hash_match"] = det_match
            r1["extra"]["actions_sha256_match"] = act_match
            r1["extra"]["state_sha256_match"] = st_match
            r1["extra"]["run1_elapsed_ms"] = ms1
            r1["extra"]["run2_elapsed_ms"] = ms2
            r1["extra"]["double_run_elapsed_ms"] = round(ms1 + ms2, 3)
            r1["notes"] = (
                f"{scenario['id']} ({scenario['tier']}, {len(scenario['opp_chances'])+1}p) "
                f"{policy_key}: {r1['extra']['outcome']} in {r1['frames_or_moves']} turns "
                f"(score={r1['final_score']}, terr={r1['extra']['agent_territories']}/42, "
                f"reason={r1['extra']['termination_reason']}). "
                f"Double-run verified on {r1['extra']['host']}."
            )

            fname = f"{ADAPTER_ID}_{scenario['id']}_{policy_key}.json"
            with open(out_dir / fname, "w", encoding="utf-8") as f:
                json.dump(r1, f, indent=2)

            rows.append(
                {
                    "file": fname,
                    "scenario": scenario["id"],
                    "tier": scenario["tier"],
                    "num_players": len(scenario["opp_chances"]) + 1,
                    "policy": policy_key,
                    "agent_id": agent_id,
                    "outcome": r1["extra"]["outcome"],
                    "termination_reason": r1["extra"]["termination_reason"],
                    "solved": r1["solved"],
                    "turns": r1["frames_or_moves"],
                    "score": r1["final_score"],
                    "agent_terrs": r1["extra"]["agent_territories"],
                    "agent_armies": r1["extra"]["agent_armies"],
                    "determinism_hash": r1["determinism_hash"],
                    "actions_sha256": r1["extra"]["actions_sha256"],
                    "state_sha256": r1["extra"]["state_sha256"],
                    "double_run_match": det_match and act_match and st_match,
                    "elapsed_ms": round(ms1 + ms2, 3),
                }
            )

    baseline_rows = [r for r in rows if r["policy"] == "baseline"]
    tas_rows = [r for r in rows if r["policy"] == "tas"]
    summary = {
        "adapter_id": ADAPTER_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_commit": UPSTREAM_COMMIT,
        "license": UPSTREAM_LICENSE,
        "host": socket.gethostname(),
        "python": sys.version.split()[0],
        "metric_label": METRIC_LABEL,
        "total_runs": len(rows),
        "all_double_run_match": all_ok,
        "baseline_wins": sum(1 for r in baseline_rows if r["solved"]),
        "tas_wins": sum(1 for r in tas_rows if r["solved"]),
        "baseline_avg_score": round(sum(r["score"] for r in baseline_rows) / len(baseline_rows), 2),
        "tas_avg_score": round(sum(r["score"] for r in tas_rows) / len(tas_rows), 2),
        "runs": rows,
    }
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print(
        f"DONE {ADAPTER_ID}: {len(rows)} runs, double_run_ok={all_ok}, "
        f"baseline_wins={summary['baseline_wins']}/{len(baseline_rows)}, "
        f"tas_wins={summary['tas_wins']}/{len(tas_rows)}, "
        f"baseline_avg={summary['baseline_avg_score']}, tas_avg={summary['tas_avg_score']}"
    )


if __name__ == "__main__":
    main()
