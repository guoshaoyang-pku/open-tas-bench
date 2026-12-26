#!/usr/bin/env python3
"""open-tas-bench adapter for thomasahle/sunfish (GPL-3.0, commit e396948acbd8).

Runs deterministic fixed-depth MTD-bi games against a fixed sunfish opponent
across 8 curated opening seeds (baseline depth=1 vs tas_solver depth=3,
opponent depth=2), performs double-run hash verification on every replay, and
saves 16 canonical replay JSONs under submissions/runs/.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sys
import time
from typing import Any

HERE = Path(__file__).resolve().parent
UPSTREAM_DIR = HERE / "upstream"
if str(UPSTREAM_DIR) not in sys.path:
    sys.path.insert(0, str(UPSTREAM_DIR))

import sunfish  # noqa: E402

GAME_ID = "ext_py_sunfish"
UPSTREAM_REPO = "thomasahle/sunfish"
UPSTREAM_URL = "https://github.com/thomasahle/sunfish"
COMMIT_SHA = "e396948acbd80cdcbad3dccfb07e878fba9df8f4"
LICENSE_NAME = "GPL-3.0"
MAX_PLIES = 120
OPPONENT_DEPTH = 2
BASELINE_DEPTH = 1
TAS_DEPTH = 3

METRIC_LABEL = (
    "centipawn_outcome_score "
    "(win: 10000+material_margin-plies, draw: material_margin, "
    "loss: -10000+material_margin+plies)"
)

SEEDS: list[dict[str, Any]] = [
    {
        "id": "open_italian",
        "name": "Italian Game (Giuoco Piano)",
        "rng_seed": 101,
        "moves": ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5"],
    },
    {
        "id": "open_sicilian",
        "name": "Sicilian Defense (Open)",
        "rng_seed": 102,
        "moves": ["e2e4", "c7c5", "g1f3", "d7d6", "d2d4", "c5d4", "f3d4"],
    },
    {
        "id": "open_qgd",
        "name": "Queen's Gambit Declined",
        "rng_seed": 103,
        "moves": ["d2d4", "d7d5", "c2c4", "e7e6", "b1c3", "g8f6"],
    },
    {
        "id": "open_ruy_lopez",
        "name": "Ruy Lopez (Morphy Defense)",
        "rng_seed": 104,
        "moves": ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6", "b5a4"],
    },
    {
        "id": "open_french",
        "name": "French Defense (Classical)",
        "rng_seed": 105,
        "moves": ["e2e4", "e7e6", "d2d4", "d7d5", "b1c3", "g8f6"],
    },
    {
        "id": "open_caro_kann",
        "name": "Caro-Kann Defense (Classical)",
        "rng_seed": 106,
        "moves": ["e2e4", "c7c6", "d2d4", "d7d5", "b1c3", "d5e4", "c3e4"],
    },
    {
        "id": "open_kings_indian",
        "name": "King's Indian Defense",
        "rng_seed": 107,
        "moves": ["d2d4", "g8f6", "c2c4", "g7g6", "b1c3", "f8g7", "e2e4", "d7d6"],
    },
    {
        "id": "open_scandinavian",
        "name": "Scandinavian Defense",
        "rng_seed": 108,
        "moves": ["e2e4", "d7d5", "e4d5", "d8d5", "b1c3", "d5a5"],
    },
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def move_to_uci(move: sunfish.Move, is_black_to_move: bool) -> str:
    i, j, prom = move.i, move.j, move.prom
    if is_black_to_move:
        i, j = 119 - i, 119 - j
    return f"{sunfish.render(i)}{sunfish.render(j)}{prom.lower()}"


def uci_to_move(uci: str, is_black_to_move: bool) -> sunfish.Move:
    i = sunfish.parse(uci[:2])
    j = sunfish.parse(uci[2:4])
    prom = uci[4:].upper()
    if is_black_to_move:
        i, j = 119 - i, 119 - j
    return sunfish.Move(i, j, prom)


def legal_moves(pos: sunfish.Position) -> list[sunfish.Move]:
    return [m for m in pos.gen_moves() if pos.move(m).king_capture() is None]


def is_in_check(pos: sunfish.Position) -> bool:
    return pos.rotate(nullmove=True).king_capture() is not None


def material_cp(pos: sunfish.Position, is_black_to_move: bool) -> tuple[int, int]:
    """Return (white_cp, black_cp) excluding kings."""
    side_to_move_cp = 0
    other_cp = 0
    for ch in pos.board:
        if ch in "PNBRQ":
            side_to_move_cp += sunfish.piece[ch]
        elif ch in "pnbrq":
            other_cp += sunfish.piece[ch.upper()]
    if is_black_to_move:
        return other_cp, side_to_move_cp
    return side_to_move_cp, other_cp


def rep_key(pos: sunfish.Position, is_black_to_move: bool) -> tuple[str, tuple[bool, bool], tuple[bool, bool], int, bool]:
    return (pos.board, pos.wc, pos.bc, pos.ep, is_black_to_move)


def build_seed_history(seed: dict[str, Any]) -> tuple[list[sunfish.Position], bool]:
    pos = sunfish.Position(sunfish.initial, 0, (True, True), (True, True), 0, 0)
    history = [pos]
    is_black = False
    for uci in seed["moves"]:
        mv = uci_to_move(uci, is_black)
        legal = legal_moves(pos)
        if mv not in legal:
            raise ValueError(f"Illegal opening move {uci} in seed {seed['id']}")
        pos = pos.move(mv)
        history.append(pos)
        is_black = not is_black
    return history, is_black


def search_fixed_depth(history: list[sunfish.Position], target_depth: int) -> tuple[sunfish.Move, int, int]:
    """Run deterministic fixed-depth MTD-bi search using unmodified sunfish.Searcher.

    Returns (best_move, eval_score, nodes_searched).
    """
    pos = history[-1]
    legal = legal_moves(pos)
    if not legal:
        raise RuntimeError("search_fixed_depth called on terminal position")

    searcher = sunfish.Searcher()
    searcher.deadline = 1 << 63
    searcher.soft = 1 << 63

    best_move: sunfish.Move | None = None
    best_score = 0
    cand_move: sunfish.Move | None = None
    cand_score = 0
    cur_depth = 1

    for depth, gamma, score, move in searcher.search(history):
        if depth > cur_depth:
            if cand_move is not None and cand_move in legal:
                best_move, best_score = cand_move, cand_score
            cur_depth = depth
            cand_move = None
            if depth > target_depth:
                break
        if score >= gamma and move is not None:
            cand_move, cand_score = move, score

    if best_move is None:
        if cand_move is not None and cand_move in legal:
            best_move, best_score = cand_move, cand_score
        else:
            best_move = legal[0]
            best_score = pos.value(best_move)

    return best_move, int(best_score), int(searcher.nodes)


def play_game(seed: dict[str, Any], policy: str) -> dict[str, Any]:
    if policy == "baseline":
        agent_depth = BASELINE_DEPTH
        agent_id = f"baseline_mtd_d{BASELINE_DEPTH}"
    elif policy == "tas_solver":
        agent_depth = TAS_DEPTH
        agent_id = f"tas_mtd_d{TAS_DEPTH}"
    else:
        raise ValueError(f"Unknown policy: {policy}")

    history, is_black = build_seed_history(seed)
    pos = history[-1]
    start_w_cp, start_b_cp = material_cp(pos, is_black)

    rep_counts: dict[tuple[str, tuple[bool, bool], tuple[bool, bool], int, bool], int] = {}
    rk0 = rep_key(pos, is_black)
    rep_counts[rk0] = 1

    halfmove_clock = 0
    actions: list[dict[str, Any]] = []
    agent_nodes = 0
    opp_nodes = 0
    agent_moves = 0
    outcome = "draw"
    winner: str | None = None
    draw_reason: str | None = None
    t0 = time.perf_counter()

    for ply in range(1, MAX_PLIES + 1):
        legal = legal_moves(pos)
        if not legal:
            if is_in_check(pos):
                if is_black:
                    outcome, winner = "win", "WHITE"
                else:
                    outcome, winner = "loss", "BLACK"
            else:
                outcome, draw_reason = "draw", "stalemate"
            break

        role = "opponent" if is_black else "agent"
        depth = OPPONENT_DEPTH if is_black else agent_depth
        mv, score, nodes = search_fixed_depth(history, depth)
        if is_black:
            opp_nodes += nodes
        else:
            agent_nodes += nodes
            agent_moves += 1

        uci = move_to_uci(mv, is_black)
        piece_moved = pos.board[mv.i]
        captured_sq = pos.board[mv.j]
        is_ep = piece_moved == "P" and mv.j == pos.ep and captured_sq == "."
        is_capture = (captured_sq in "pnbrqk") or is_ep
        if piece_moved == "P" or is_capture:
            halfmove_clock = 0
        else:
            halfmove_clock += 1

        actions.append({
            "ply": ply,
            "player": "BLACK" if is_black else "WHITE",
            "role": role,
            "move": uci,
            "depth": depth,
            "eval_cp": score,
            "nodes": nodes,
            "capture": is_capture,
            "promotion": mv.prom.lower() if mv.prom else None,
        })

        pos = pos.move(mv)
        history.append(pos)
        is_black = not is_black

        rk = rep_key(pos, is_black)
        rep_counts[rk] = rep_counts.get(rk, 0) + 1
        if rep_counts[rk] >= 3:
            outcome, draw_reason = "draw", "threefold_repetition"
            break
        if halfmove_clock >= 100:
            outcome, draw_reason = "draw", "fifty_move_rule"
            break
    else:
        outcome, draw_reason = "draw", "budget_exceeded"

    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
    plies = len(actions)
    final_w_cp, final_b_cp = material_cp(pos, is_black)
    mat_margin = final_w_cp - final_b_cp

    if outcome == "win":
        final_score = 10000 + mat_margin - plies
        solved = True
    elif outcome == "loss":
        final_score = -10000 + mat_margin + plies
        solved = False
    else:
        final_score = mat_margin
        solved = False

    actions_hash = sha256_json(actions)
    state_hash = sha256_json({
        "board": pos.board,
        "wc": list(pos.wc),
        "bc": list(pos.bc),
        "ep": pos.ep,
        "is_black": is_black,
        "outcome": outcome,
        "draw_reason": draw_reason,
    })
    det_hash = sha256_json({
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "seed_id": seed["id"],
        "policy": policy,
        "agent_id": agent_id,
        "actions_sha256": actions_hash,
        "state_sha256": state_hash,
        "final_score": final_score,
        "frames_or_moves": plies,
    })

    reason_str = f"({draw_reason})" if draw_reason else ""
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": f"{seed['id']}_{policy}",
        "rng_seed": seed["rng_seed"],
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": int(final_score),
        "frames_or_moves": int(plies),
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "determinism_hash": det_hash,
        "agent_id": agent_id,
        "verified_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "verified_double_run": False,
        "solved": solved,
        "is_cleared": solved,
        "notes": (
            f"{seed['name']} (Agent=White) | policy={policy} (d={agent_depth}) | "
            f"opp=sunfish_d{OPPONENT_DEPTH} | outcome={outcome}{reason_str} | "
            f"mat={final_w_cp}-{final_b_cp} (margin={mat_margin:+d}) | "
            f"plies={plies} | score={final_score} | verified on unmodified upstream sunfish.py."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE_NAME,
            "position_id": seed["id"],
            "position_name": seed["name"],
            "opening_moves": seed["moves"],
            "agent_player": "WHITE",
            "policy": policy,
            "agent_depth": agent_depth,
            "opponent": f"sunfish_mtd_d{OPPONENT_DEPTH}",
            "opponent_depth": OPPONENT_DEPTH,
            "outcome": outcome,
            "winner": winner,
            "is_draw": outcome == "draw",
            "draw_reason": draw_reason,
            "solved": solved,
            "is_cleared": solved,
            "plies": plies,
            "max_plies": MAX_PLIES,
            "agent_moves": agent_moves,
            "start_material_cp": {"WHITE": start_w_cp, "BLACK": start_b_cp},
            "final_material_cp": {"WHITE": final_w_cp, "BLACK": final_b_cp},
            "material_margin_cp": mat_margin,
            "agent_nodes": agent_nodes,
            "opponent_nodes": opp_nodes,
            "elapsed_ms": elapsed_ms,
            "actions_sha256": actions_hash,
            "state_sha256": state_hash,
        },
    }


def run_double_verified(task: tuple[dict[str, Any], str]) -> dict[str, Any]:
    seed, policy = task
    r1 = play_game(seed, policy)
    r2 = play_game(seed, policy)
    for key in ("determinism_hash", "final_score", "frames_or_moves", "solved"):
        if r1[key] != r2[key]:
            raise AssertionError(f"Double-run mismatch for {seed['id']}_{policy} on {key}: {r1[key]} vs {r2[key]}")
    for key in ("actions_sha256", "state_sha256", "outcome", "draw_reason"):
        if r1["extra"][key] != r2["extra"][key]:
            raise AssertionError(f"Double-run mismatch for {seed['id']}_{policy} on extra.{key}")
    r1["verified_double_run"] = True
    r1["extra"]["solved"] = r1["solved"]
    return r1


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, required=True, help="Output directory for replay JSONs")
    parser.add_argument("--summary", type=Path, default=None, help="Path to write summary.json")
    parser.add_argument("--workers", type=int, default=8, help="Parallel worker processes")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    tasks = [(seed, policy) for seed in SEEDS for policy in ("baseline", "tas_solver")]

    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        results = list(pool.map(run_double_verified, tasks))

    saved_files: list[str] = []
    stats = {
        "baseline": {"win": 0, "draw": 0, "loss": 0, "scores": [], "plies": [], "nodes": []},
        "tas_solver": {"win": 0, "draw": 0, "loss": 0, "scores": [], "plies": [], "nodes": []},
    }
    for r in results:
        policy = r["extra"]["policy"]
        pos_id = r["extra"]["position_id"]
        out_path = args.out_dir / f"{GAME_ID}_{pos_id}_{policy}.json"
        out_path.write_text(json.dumps(r, indent=2) + "\n", encoding="utf-8")
        saved_files.append(str(out_path))
        st = stats[policy]
        st[r["extra"]["outcome"]] += 1
        st["scores"].append(r["final_score"])
        st["plies"].append(r["frames_or_moves"])
        st["nodes"].append(r["extra"]["agent_nodes"])

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE_NAME,
        "metric_label": METRIC_LABEL,
        "opponent": f"sunfish_mtd_d{OPPONENT_DEPTH}",
        "total_replays": len(results),
        "all_double_run_verified": all(r["verified_double_run"] for r in results),
        "baseline": {
            "agent_id": f"baseline_mtd_d{BASELINE_DEPTH}",
            "win": stats["baseline"]["win"],
            "draw": stats["baseline"]["draw"],
            "loss": stats["baseline"]["loss"],
            "avg_score": round(sum(stats["baseline"]["scores"]) / len(stats["baseline"]["scores"]), 2),
            "avg_plies": round(sum(stats["baseline"]["plies"]) / len(stats["baseline"]["plies"]), 2),
            "avg_agent_nodes": round(sum(stats["baseline"]["nodes"]) / len(stats["baseline"]["nodes"]), 1),
        },
        "tas_solver": {
            "agent_id": f"tas_mtd_d{TAS_DEPTH}",
            "win": stats["tas_solver"]["win"],
            "draw": stats["tas_solver"]["draw"],
            "loss": stats["tas_solver"]["loss"],
            "avg_score": round(sum(stats["tas_solver"]["scores"]) / len(stats["tas_solver"]["scores"]), 2),
            "avg_plies": round(sum(stats["tas_solver"]["plies"]) / len(stats["tas_solver"]["plies"]), 2),
            "avg_agent_nodes": round(sum(stats["tas_solver"]["nodes"]) / len(stats["tas_solver"]["nodes"]), 1),
        },
        "replays": [
            {
                "file": f"{GAME_ID}_{r['extra']['position_id']}_{r['extra']['policy']}.json",
                "position_id": r["extra"]["position_id"],
                "policy": r["extra"]["policy"],
                "outcome": r["extra"]["outcome"],
                "draw_reason": r["extra"]["draw_reason"],
                "solved": r["solved"],
                "final_score": r["final_score"],
                "plies": r["frames_or_moves"],
                "material_margin_cp": r["extra"]["material_margin_cp"],
                "agent_nodes": r["extra"]["agent_nodes"],
                "verified_double_run": r["verified_double_run"],
                "determinism_hash": r["determinism_hash"],
            }
            for r in results
        ],
    }

    if args.summary is not None:
        args.summary.parent.mkdir(parents=True, exist_ok=True)
        args.summary.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "status": "OK",
        "total_replays": summary["total_replays"],
        "all_double_run_verified": summary["all_double_run_verified"],
        "baseline": summary["baseline"],
        "tas_solver": summary["tas_solver"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
