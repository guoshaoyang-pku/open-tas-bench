#!/usr/bin/env python3
"""Deterministic headless adapter for xusheng6/cch-cms1 (Xiangqi C11 UCI/UCCI engine)."""
from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

GAME_ID = "ext_c_cch_cms1"
UPSTREAM_REPO = "https://github.com/xusheng6/cch-cms1"
COMMIT_SHA = "2ce3aa5358f07df9a5994b8f326ca0f341ef7e48"
LICENSE = "MIT"
RNG_SEED = 42
OPPONENT_DEPTH = 2
BASELINE_DEPTH = 1
TAS_DEPTH = 4
MAX_PLIES = 160
METRIC_LABEL = "xiangqi_game_score_vs_depth2"

# Standard Xiangqi starting position (rank 9 down to rank 0, files a..i)
START_ROWS = [
    "rheakaehr",  # rank 9 (Black back rank)
    ".........",  # rank 8
    ".c.....c.",  # rank 7
    "p.p.p.p.p",  # rank 6
    ".........",  # rank 5
    ".........",  # rank 4
    "P.P.P.P.P",  # rank 3
    ".C.....C.",  # rank 2
    ".........",  # rank 1
    "RHEAKAEHR",  # rank 0 (Red back rank)
]

POSITIONS: list[dict[str, Any]] = [
    {
        "level_id": "01_central_cannon_screen_horses",
        "title": "Central Cannon vs Screen Horses",
        "opening_moves": ["h2e2", "h9g7", "h0g2", "b9c7", "i0h0", "a9b9"],
    },
    {
        "level_id": "02_same_direction_cannons",
        "title": "Same-Direction Cannons",
        "opening_moves": ["h2e2", "h7e7", "h0g2", "h9g7", "i0h0", "i9h9"],
    },
    {
        "level_id": "03_opposite_direction_cannons",
        "title": "Opposite-Direction Cannons",
        "opening_moves": ["h2e2", "b7e7", "h0g2", "b9c7", "i0h0", "a9b9"],
    },
    {
        "level_id": "04_elephant_opening",
        "title": "Elephant Opening",
        "opening_moves": ["g0e2", "h7e7", "h0g2", "h9g7", "i0h0", "i9h9"],
    },
    {
        "level_id": "05_angels_pointing_path",
        "title": "Pawn Opening (Angel's Path)",
        "opening_moves": ["c3c4", "h7e7", "b0c2", "b9c7", "a0b0", "a9b9"],
    },
    {
        "level_id": "06_horse_opening",
        "title": "Horse Opening",
        "opening_moves": ["h0g2", "b7e7", "c0e2", "b9c7", "b2c2", "a9b9"],
    },
    {
        "level_id": "07_tactical_mid_red_attack",
        "title": "Tactical Middlegame (Audit Case 0001)",
        "opening_moves": [
            "h2i2", "d9e8", "c0e2", "b9c7", "a0a1", "h7e7",
            "b2b4", "e6e5", "b4b6", "e7f7", "i2i1", "f7f3",
        ],
    },
    {
        "level_id": "08_tactical_open_files",
        "title": "Open-File Rook Battle (Audit Case 0009)",
        "opening_moves": [
            "b2b4", "i9i8", "b0a2", "i8g8", "b4b5", "g9e7",
            "b5b2", "e6e5", "h2h1", "h7g7", "h1i1", "g7f7",
        ],
    },
]


def sha256_prefixed(payload: Any) -> str:
    if isinstance(payload, bytes):
        raw = payload
    else:
        raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


class XiangqiBoard:
    """Minimal board state tracker for exact hashing and repetition detection."""

    def __init__(self) -> None:
        self.grid = [list(row) for row in START_ROWS]
        self.side = "red"
        self.halfmove_clock = 0

    def apply(self, uci_move: str) -> str:
        f1 = ord(uci_move[0]) - ord("a")
        r1 = int(uci_move[1])
        f2 = ord(uci_move[2]) - ord("a")
        r2 = int(uci_move[3])
        src_row, dst_row = 9 - r1, 9 - r2
        piece = self.grid[src_row][f1]
        captured = self.grid[dst_row][f2]
        self.grid[dst_row][f2] = piece
        self.grid[src_row][f1] = "."
        if captured != "." or piece.lower() == "p":
            self.halfmove_clock = 0
        else:
            self.halfmove_clock += 1
        self.side = "black" if self.side == "red" else "red"
        return captured

    def state_key(self) -> str:
        rows = "/".join("".join(r) for r in self.grid)
        return f"{rows} {self.side}"


class CchEngine:
    def __init__(self, binary_path: str) -> None:
        self.proc = subprocess.Popen(
            [binary_path],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            bufsize=1,
        )
        self._send("uci")
        self._wait_for("uciok")
        self._send("isready")
        self._wait_for("readyok")

    def _send(self, cmd: str) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.write(cmd + "\n")
        self.proc.stdin.flush()

    def _wait_for(self, token: str) -> list[str]:
        assert self.proc.stdout is not None
        lines: list[str] = []
        while True:
            line = self.proc.stdout.readline()
            if not line:
                raise RuntimeError(f"Engine EOF while waiting for {token}")
            s = line.strip()
            lines.append(s)
            if s == token or s.startswith(token + " "):
                return lines

    def search_move(self, moves: list[str], depth: int) -> tuple[str, int, int]:
        if moves:
            self._send("position startpos moves " + " ".join(moves))
        else:
            self._send("position startpos")
        self._send(f"go depth {depth}")
        lines = self._wait_for("bestmove")
        bestmove = lines[-1].split()[1]
        score_cp = 0
        nodes = 0
        for line in lines:
            if line.startswith("info "):
                parts = line.split()
                for i, tok in enumerate(parts):
                    if tok == "cp" and i + 1 < len(parts):
                        score_cp = int(parts[i + 1])
                    elif tok == "nodes" and i + 1 < len(parts):
                        nodes = int(parts[i + 1])
        return bestmove, score_cp, nodes

    def close(self) -> None:
        try:
            self._send("quit")
            self.proc.wait(timeout=3)
        except Exception:
            self.proc.kill()


def play_single_match(
    binary_path: str,
    opening_moves: list[str],
    agent_depth: int,
    opponent_depth: int,
    max_plies: int,
) -> dict[str, Any]:
    board = XiangqiBoard()
    history: list[str] = []
    for mv in opening_moves:
        board.apply(mv)
        history.append(mv)

    rep_counts: dict[str, int] = {board.state_key(): 1}
    played_actions: list[str] = []
    total_nodes_agent = 0
    total_nodes_opp = 0
    last_agent_cp = 0
    termination = "max_plies_draw"
    result = "draw"

    red_eng = CchEngine(binary_path)
    black_eng = CchEngine(binary_path)
    try:
        for _ply in range(max_plies):
            is_red = board.side == "red"
            eng = red_eng if is_red else black_eng
            depth = agent_depth if is_red else opponent_depth
            mv, cp, nodes = eng.search_move(history, depth)
            if is_red:
                total_nodes_agent += nodes
                last_agent_cp = cp
            else:
                total_nodes_opp += nodes

            if mv == "0000":
                # In Xiangqi, both checkmate and stalemate are losses for side to move.
                termination = "checkmate_or_stalemate"
                result = "loss" if is_red else "win"
                break

            captured = board.apply(mv)
            history.append(mv)
            played_actions.append(mv)

            if captured == "k":
                termination = "king_captured"
                result = "win"
                break
            if captured == "K":
                termination = "king_captured"
                result = "loss"
                break

            key = board.state_key()
            rep_counts[key] = rep_counts.get(key, 0) + 1
            if rep_counts[key] >= 3:
                termination = "threefold_repetition"
                result = "draw"
                break

            if board.halfmove_clock >= 120:
                termination = "sixty_move_rule"
                result = "draw"
                break
    finally:
        red_eng.close()
        black_eng.close()

    final_score = 1.0 if result == "win" else (0.5 if result == "draw" else 0.0)
    solved = result == "win"
    actions_sha = sha256_prefixed(played_actions)
    state_payload = {
        "opening_moves": opening_moves,
        "final_state": board.state_key(),
        "result": result,
        "termination": termination,
        "plies_played": len(played_actions),
        "total_nodes_agent": total_nodes_agent,
        "total_nodes_opponent": total_nodes_opp,
        "last_agent_cp": last_agent_cp,
    }
    state_sha = sha256_prefixed(state_payload)
    det_payload = {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "opening_moves": opening_moves,
        "agent_depth": agent_depth,
        "opponent_depth": opponent_depth,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    }
    det_sha = sha256_prefixed(det_payload)

    return {
        "played_actions": played_actions,
        "final_score": final_score,
        "solved": solved,
        "result": result,
        "termination": termination,
        "final_state": board.state_key(),
        "plies_played": len(played_actions),
        "total_plies_from_start": len(history),
        "total_nodes_agent": total_nodes_agent,
        "total_nodes_opponent": total_nodes_opp,
        "last_agent_cp": last_agent_cp,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "determinism_hash": det_sha,
    }


def run_job(job: tuple[dict[str, Any], str, int, str, int]) -> tuple[str, dict[str, Any]]:
    pos, policy_name, agent_depth, binary_path, max_plies = job
    agent_id = f"cch_cms1_depth{agent_depth}_{policy_name}"
    r1 = play_single_match(binary_path, pos["opening_moves"], agent_depth, OPPONENT_DEPTH, max_plies)
    r2 = play_single_match(binary_path, pos["opening_moves"], agent_depth, OPPONENT_DEPTH, max_plies)

    match_det = r1["determinism_hash"] == r2["determinism_hash"]
    match_act = r1["actions_sha256"] == r2["actions_sha256"]
    match_state = r1["state_sha256"] == r2["state_sha256"]
    if not (match_det and match_act and match_state):
        raise RuntimeError(
            f"Determinism mismatch on {pos['level_id']} ({policy_name}): "
            f"det={match_det} act={match_act} state={match_state}"
        )

    filename = f"{GAME_ID}_{pos['level_id']}_{policy_name}_d{agent_depth}_vs_d{OPPONENT_DEPTH}.json"
    verified_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    replay = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": pos["level_id"],
        "rng_seed": RNG_SEED,
        "tick_rate_hz": 1.0,
        "actions": r1["played_actions"],
        "final_score": r1["final_score"],
        "frames_or_moves": r1["plies_played"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": True,
        "solved": r1["solved"],
        "determinism_hash": r1["determinism_hash"],
        "actions_sha256": r1["actions_sha256"],
        "state_sha256": r1["state_sha256"],
        "agent_id": agent_id,
        "verified_at": verified_at,
        "verified_double_run": True,
        "notes": (
            f"Unmodified xusheng6/cch-cms1 (MIT, {COMMIT_SHA[:12]}) UCI fixed-depth Xiangqi match: "
            f"Red depth-{agent_depth} ({policy_name}) vs Black depth-{OPPONENT_DEPTH} on {pos['title']}. "
            f"Result: {r1['result']} ({r1['termination']}) in {r1['plies_played']} plies."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "license": LICENSE,
            "solved": r1["solved"],
            "result": r1["result"],
            "termination": r1["termination"],
            "policy": policy_name,
            "agent_depth": agent_depth,
            "opponent_depth": OPPONENT_DEPTH,
            "opening_title": pos["title"],
            "opening_moves": pos["opening_moves"],
            "final_state": r1["final_state"],
            "plies_played": r1["plies_played"],
            "total_plies_from_start": r1["total_plies_from_start"],
            "total_nodes_agent": r1["total_nodes_agent"],
            "total_nodes_opponent": r1["total_nodes_opponent"],
            "last_agent_cp": r1["last_agent_cp"],
            "double_run_match": True,
            "actions_sha256": r1["actions_sha256"],
            "state_sha256": r1["state_sha256"],
            "run2_determinism_hash": r2["determinism_hash"],
            "run2_actions_sha256": r2["actions_sha256"],
            "run2_state_sha256": r2["state_sha256"],
        },
    }
    return filename, replay


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--bin", default="/dev/shm/cch_cms1_work/cch", help="Path to compiled cch binary")
    parser.add_argument("--out-dir", required=True, help="Output directory for replay JSONs")
    parser.add_argument("--workers", type=int, default=4, help="Parallel worker count")
    parser.add_argument("--max-plies", type=int, default=MAX_PLIES)
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    jobs = []
    for pos in POSITIONS:
        jobs.append((pos, "baseline", BASELINE_DEPTH, args.bin, args.max_plies))
        jobs.append((pos, "tas", TAS_DEPTH, args.bin, args.max_plies))

    results: list[tuple[str, dict[str, Any]]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
        for fname, replay in ex.map(run_job, jobs):
            (out_dir / fname).write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
            results.append((fname, replay))
            print(
                f"{fname}: result={replay['extra']['result']} score={replay['final_score']} "
                f"solved={replay['solved']} plies={replay['frames_or_moves']} "
                f"term={replay['extra']['termination']} det={replay['determinism_hash'][:19]}...",
                flush=True,
            )

    print(f"DONE: {len(results)} verified double-run replays written to {out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
