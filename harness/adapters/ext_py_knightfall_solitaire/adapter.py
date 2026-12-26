"""open-tas-bench adapter for knightfall-cs/solitaire-ai (pure-Python Klondike Solitaire)."""

from __future__ import annotations

import argparse
import copy
import hashlib
import heapq
import json
import os
import random
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_knightfall_solitaire"
COMMIT_SHA = "2c7784ae00e4"
TICK_RATE_HZ = 1.0
MAX_STEPS = 600
MAX_SEARCH_NODES = 12000

METRIC_LABEL = "Score (Klondike Draw-3, foundation/reveal points, 52-card win)"

SCENARIOS: list[tuple[str, int]] = [
    (f"deal_{seed}", seed) for seed in range(10000, 10008)
]


def _load_upstream(upstream_dir: Path) -> Any:
    src_str = str(upstream_dir.resolve())
    if src_str not in sys.path:
        sys.path.insert(0, src_str)
    from solitaire_engine import SolitaireEngine

    return SolitaireEngine


def _clone_engine(SolitaireEngine: Any, eng: Any) -> Any:
    e = SolitaireEngine.__new__(SolitaireEngine)
    e.mid_deck_strats = eng.mid_deck_strats
    e.random_strats = eng.random_strats
    e.board_range_val = eng.board_range_val
    e.enable_history = False
    e.tableau = [[copy.copy(c) for c in col] for col in eng.tableau]
    e.stock = [copy.copy(c) for c in eng.stock]
    e.waste = [copy.copy(c) for c in eng.waste]
    e.foundation = {s: [copy.copy(c) for c in eng.foundation[s]] for s in (1, 2, 3, 4)}
    e.score = eng.score
    e.move_count = eng.move_count
    e.deck_loc = eng.deck_loc
    e.last_shift = eng.last_shift
    e.stock_draws_without_card_move = eng.stock_draws_without_card_move
    e.history = []
    e.rev = []
    e.visited_states = set()
    return e


def _state_key(eng: Any) -> tuple[Any, ...]:
    f = tuple(len(eng.foundation[s]) for s in (1, 2, 3, 4))
    t = tuple(tuple((c.rank, c.suit, c.face_up) for c in col) for col in eng.tableau)
    w = tuple((c.rank, c.suit) for c in eng.waste)
    st = tuple((c.rank, c.suit) for c in eng.stock)
    return (f, t, w, st)


def _apply_action(eng: Any, action: list[Any] | tuple[Any, ...]) -> bool:
    kind = action[0]
    if kind == "draw_stock":
        return eng.draw_stock_cards() > 0
    if kind == "tableau_to_foundation":
        return eng.move_tableau_to_foundation(action[1])
    if kind == "waste_to_foundation":
        return eng.move_waste_to_foundation()
    if kind == "tableau_to_tableau":
        return eng.move_tableau_to_tableau(action[1], action[2], action[3])
    if kind == "waste_to_tableau":
        return eng.move_waste_to_tableau(action[1])
    raise ValueError(f"Unknown action kind: {kind}")


def _encode_action(action: tuple[Any, ...] | list[Any]) -> str:
    return ":".join(str(x) for x in action)


def _decode_action(encoded: str) -> tuple[Any, ...]:
    parts = encoded.split(":")
    kind = parts[0]
    if kind in ("draw_stock", "waste_to_foundation"):
        return (kind,)
    return (kind, *(int(p) for p in parts[1:]))


def choose_baseline_action(eng: Any) -> tuple[Any, ...] | None:
    """Naive fixed-order greedy baseline: no sub-stack search, no cycle avoidance, no lookahead."""
    if eng.is_stalemate():
        return None
    if eng.waste and eng.can_move_to_foundation(eng.waste[-1]):
        return ("waste_to_foundation",)
    for i, col in enumerate(eng.tableau):
        if col and col[-1].face_up and eng.can_move_to_foundation(col[-1]):
            return ("tableau_to_foundation", i)
    if eng.waste:
        for j in range(7):
            if eng.can_move_to_tableau(eng.waste[-1], j):
                return ("waste_to_tableau", j)
    for i, col in enumerate(eng.tableau):
        first_up = next((idx for idx, c in enumerate(col) if c.face_up), None)
        if first_up is None:
            continue
        card = col[first_up]
        for j in range(7):
            if j == i:
                continue
            if eng.can_move_to_tableau(card, j):
                if card.rank == 13 and first_up == 0 and not eng.tableau[j]:
                    continue
                return ("tableau_to_tableau", i, first_up, j)
    if eng.stock or eng.waste:
        return ("draw_stock",)
    return None


def _candidate_actions(eng: Any) -> list[tuple[Any, ...]]:
    acts: list[tuple[Any, ...]] = []
    if eng.waste and eng.can_move_to_foundation(eng.waste[-1]):
        acts.append(("waste_to_foundation",))
    for i, col in enumerate(eng.tableau):
        if col and col[-1].face_up and eng.can_move_to_foundation(col[-1]):
            acts.append(("tableau_to_foundation", i))
    if eng.waste:
        for j in range(7):
            if eng.can_move_to_tableau(eng.waste[-1], j):
                acts.append(("waste_to_tableau", j))
    for i, col in enumerate(eng.tableau):
        first_up = next((idx for idx, c in enumerate(col) if c.face_up), None)
        if first_up is None:
            continue
        for ci in range(first_up, len(col)):
            card = col[ci]
            for j in range(7):
                if j == i or not eng.can_move_to_tableau(card, j):
                    continue
                if ci == 0 and card.rank == 13 and not eng.tableau[j]:
                    continue
                if ci > first_up and not eng.tableau[j]:
                    continue
                if ci > first_up:
                    below = col[ci - 1]
                    if not eng.can_move_to_foundation(below) and not any(
                        oc != i and eng.can_move_to_tableau(below, oc) for oc in range(7)
                    ):
                        continue
                acts.append(("tableau_to_tableau", i, ci, j))
    if eng.stock or eng.waste:
        acts.append(("draw_stock",))
    return acts


def _heuristic(eng: Any) -> float:
    f_cards = sum(len(eng.foundation[s]) for s in (1, 2, 3, 4))
    hidden = sum(1 for col in eng.tableau for c in col if not c.face_up)
    empty_cols = sum(1 for col in eng.tableau if not col)
    return f_cards * 120.0 - hidden * 35.0 + empty_cols * 20.0 - eng.stock_draws_without_card_move * 3.0


def plan_tas_actions(SolitaireEngine: Any, start_eng: Any) -> tuple[list[tuple[Any, ...]], str]:
    """Run upstream AI first; if unsolved, run deterministic best-first lookahead search."""
    up = _clone_engine(SolitaireEngine, start_eng)
    up_acts: list[tuple[Any, ...]] = []
    for _ in range(MAX_STEPS):
        if up.is_won() or up.is_stalemate():
            break
        act = up.get_ai_best_move()
        if not act:
            break
        if not _apply_action(up, act):
            break
        up_acts.append(tuple(act))
    if up.is_won():
        return up_acts, "upstream_ai"

    visited = {_state_key(start_eng)}
    heap: list[tuple[float, int, int, Any, list[tuple[Any, ...]]]] = []
    counter = 0
    best_acts = up_acts
    best_f = sum(len(up.foundation[s]) for s in (1, 2, 3, 4))
    best_h = _heuristic(up)

    heapq.heappush(heap, (-_heuristic(start_eng), 0, counter, _clone_engine(SolitaireEngine, start_eng), []))
    counter += 1
    nodes = 0
    while heap and nodes < MAX_SEARCH_NODES:
        _neg_h, depth, _, eng, path = heapq.heappop(heap)
        nodes += 1
        if depth >= MAX_STEPS:
            continue
        if eng.is_won():
            return path, f"lookahead_nodes={nodes}"
        fc = sum(len(eng.foundation[s]) for s in (1, 2, 3, 4))
        hh = _heuristic(eng)
        if fc > best_f or (fc == best_f and hh > best_h):
            best_f = fc
            best_h = hh
            best_acts = path
        if eng.is_stalemate():
            continue
        for act in _candidate_actions(eng):
            nxt = _clone_engine(SolitaireEngine, eng)
            if not _apply_action(nxt, act):
                continue
            k = _state_key(nxt)
            if k in visited:
                continue
            visited.add(k)
            if nxt.is_won():
                return path + [act], f"lookahead_nodes={nodes}"
            nh = _heuristic(nxt)
            heapq.heappush(heap, (-nh + (depth + 1) * 0.5, depth + 1, counter, nxt, path + [act]))
            counter += 1

    return best_acts, f"best_partial_nodes={nodes}"


def _state_hash_payload(eng: Any, rng_seed: int, actions_len: int, reason: str) -> dict[str, Any]:
    return {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "rng_seed": rng_seed,
        "reason": reason,
        "score": int(eng.score),
        "move_count": int(eng.move_count),
        "actions_len": int(actions_len),
        "foundation": [
            [[c.rank, c.suit] for c in eng.foundation[s]] for s in (1, 2, 3, 4)
        ],
        "tableau": [
            [[c.rank, c.suit, bool(c.face_up)] for c in col] for col in eng.tableau
        ],
        "waste": [[c.rank, c.suit] for c in eng.waste],
        "stock": [[c.rank, c.suit] for c in eng.stock],
    }


def _sha256_json(obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def run_episode(
    upstream_dir: Path,
    level_id: str,
    rng_seed: int,
    agent_id: str,
    replay_actions: list[str] | None = None,
) -> dict[str, Any]:
    SolitaireEngine = _load_upstream(upstream_dir)
    random.seed(rng_seed)
    eng = SolitaireEngine()
    eng.enable_history = False

    solver_method = "replay" if replay_actions is not None else agent_id
    actions: list[str] = []

    if replay_actions is not None:
        for encoded in replay_actions:
            if eng.is_won():
                break
            act = _decode_action(encoded)
            if not _apply_action(eng, act):
                raise RuntimeError(f"Replay action failed: {encoded}")
            actions.append(encoded)
    elif agent_id == "baseline":
        for _ in range(MAX_STEPS):
            if eng.is_won() or eng.is_stalemate():
                break
            act = choose_baseline_action(eng)
            if act is None:
                break
            if not _apply_action(eng, act):
                break
            actions.append(_encode_action(act))
    elif agent_id == "tas_solver":
        planned, solver_method = plan_tas_actions(SolitaireEngine, eng)
        for act in planned:
            if eng.is_won():
                break
            if not _apply_action(eng, act):
                break
            actions.append(_encode_action(act))
    else:
        raise ValueError(f"Unknown agent_id: {agent_id}")

    cards_cleared = sum(len(p) for p in eng.foundation.values())
    solved = bool(eng.is_won() or cards_cleared == 52)
    if solved:
        reason = "win"
    elif eng.is_stalemate():
        reason = "stalemate"
    elif len(actions) >= MAX_STEPS:
        reason = "max_steps"
    else:
        reason = "search_budget_exhausted" if agent_id == "tas_solver" else "no_moves"

    payload = _state_hash_payload(eng, rng_seed, len(actions), reason)
    det_hash = _sha256_json(payload)
    act_hash = _sha256_json(actions)

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": rng_seed,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": actions,
        "final_score": int(eng.score),
        "frames_or_moves": len(actions),
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "solved": solved,
        "determinism_hash": det_hash,
        "actions_sha256": act_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "verified_double_run": False,
        "notes": (
            "Naive fixed-order greedy Klondike baseline (no sub-stack search, no cycle avoidance, no lookahead)."
            if agent_id == "baseline"
            else f"Upstream AI + deterministic best-first lookahead TAS solver ({solver_method})."
        ),
        "extra": {
            "solved": solved,
            "reason": reason,
            "cards_cleared": cards_cleared,
            "cards_total": 52,
            "foundation_piles": {str(s): len(eng.foundation[s]) for s in (1, 2, 3, 4)},
            "hidden_cards_remaining": sum(1 for col in eng.tableau for c in col if not c.face_up),
            "solver_method": solver_method,
            "double_run_hash_match": False,
        },
    }


def run_and_verify(
    upstream_dir: Path,
    level_id: str,
    rng_seed: int,
    agent_id: str,
) -> dict[str, Any]:
    r1 = run_episode(upstream_dir, level_id, rng_seed, agent_id, replay_actions=None)
    r2 = run_episode(upstream_dir, level_id, rng_seed, agent_id, replay_actions=r1["actions"])
    assert r1["determinism_hash"] == r2["determinism_hash"], (
        f"Double-run hash mismatch for {agent_id}/{level_id}: "
        f"{r1['determinism_hash']} != {r2['determinism_hash']}"
    )
    assert r1["actions_sha256"] == r2["actions_sha256"]
    assert r1["final_score"] == r2["final_score"]
    assert r1["solved"] == r2["solved"]
    r1["verified_double_run"] = True
    r1["extra"]["double_run_hash_match"] = True
    assert r1["extra"]["solved"] == r1["solved"]
    assert r1["determinism_hash"].startswith("sha256:")
    assert r1["actions_sha256"].startswith("sha256:")
    assert bool(r1["metric_label"])
    return r1


def main() -> None:
    parser = argparse.ArgumentParser(description="Run and double-run verify knightfall-cs/solitaire-ai adapter")
    parser.add_argument(
        "--upstream-dir",
        type=Path,
        default=Path(os.environ.get("SOLITAIRE_UPSTREAM_DIR", "/dev/shm/knightfall_solitaire_tas")),
    )
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--summary-out", type=Path, default=None)
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    results: list[dict[str, Any]] = []

    for level_id, seed in SCENARIOS:
        for agent_id in ("baseline", "tas_solver"):
            rec = run_and_verify(args.upstream_dir, level_id, seed, agent_id)
            out_path = args.out_dir / f"{GAME_ID}_{agent_id}_{level_id}.json"
            out_path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            results.append({
                "file": out_path.name,
                "agent_id": agent_id,
                "level_id": level_id,
                "seed": seed,
                "final_score": rec["final_score"],
                "solved": rec["solved"],
                "reason": rec["extra"]["reason"],
                "cards_cleared": rec["extra"]["cards_cleared"],
                "hidden_cards_remaining": rec["extra"]["hidden_cards_remaining"],
                "frames_or_moves": rec["frames_or_moves"],
                "solver_method": rec["extra"]["solver_method"],
                "verified_double_run": rec["verified_double_run"],
                "determinism_hash": rec["determinism_hash"],
                "actions_sha256": rec["actions_sha256"],
            })
            print(
                f"{agent_id:10s} {level_id:10s} | score={rec['final_score']:4d} | "
                f"solved={str(rec['solved']):5s} ({rec['extra']['reason']:23s}) | "
                f"cards={rec['extra']['cards_cleared']:2d}/52 | "
                f"moves={rec['frames_or_moves']:3d} | "
                f"method={rec['extra']['solver_method']} | "
                f"verified={rec['verified_double_run']}",
                flush=True,
            )

    summary = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "total_runs": len(results),
        "baseline_solved": sum(1 for r in results if r["agent_id"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in results if r["agent_id"] == "tas_solver" and r["solved"]),
        "runs": results,
    }
    if args.summary_out is not None:
        args.summary_out.parent.mkdir(parents=True, exist_ok=True)
        args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"\nSUMMARY: {summary['total_runs']} verified runs | "
        f"baseline_solved={summary['baseline_solved']}/8 | "
        f"tas_solved={summary['tas_solved']}/8"
    )


if __name__ == "__main__":
    main()
