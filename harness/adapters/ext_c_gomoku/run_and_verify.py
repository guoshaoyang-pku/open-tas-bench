#!/usr/bin/env python3
"""Deterministic double-run harness for kigster/gomoku-ansi-c (ext_c_gomoku).

Evaluates the unmodified C Gomocup engine (compiled with clang -O2 -DNO_JSON) on:
  1. hard-tactical-v1: 6 classic Standard Gomoku tactical positions
     (gapped-4 win, diagonal gapped-4 block, double-open-three fork,
      four-three VCF, anti-four-three block, exact-5 vs overline trap)
     comparing kig-standard C engine vs a deterministic naive_adjacent baseline.
  2. match-vs-naive-black-v1: Full 15x15 Standard Gomoku match (engine Black).
  3. match-vs-naive-white-v1: Full 15x15 Standard Gomoku match (engine White).

Writes SHA-256 double-run verified replays to submissions/runs/ext_c_gomoku_*.json.
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
ADAPTER_DIR = Path(__file__).resolve().parent
BIN_PATH = ADAPTER_DIR / "bin" / "gomoku"
RUNS_DIR = ROOT / "submissions" / "runs"

GAME_ID = "ext_c_gomoku"
UPSTREAM_REPO = "https://github.com/kigster/gomoku-ansi-c"
COMMIT_SHA = "8c72aa931c5190e4e35732d4ebf5c864f46ad7d9"
BOARD_SIZE = 15
TIMEOUT_TURN_MS = 5000
TIMEOUT_MATCH_MS = 120000
MAX_MATCH_MOVES = 120

# Stones in Gomocup BOARD command: 1 = self (engine), 2 = opponent.
TACTICAL_PUZZLES: list[dict[str, Any]] = [
    {
        "id": "p1_broken_four_win",
        "kind": "gapped_four_immediate_win",
        "description": "Own horizontal gapped-4 (7,5)-(7,6)-(7,8)-(7,9); only (7,7) completes exact 5.",
        "self_stones": [[7, 5], [7, 6], [7, 8], [7, 9]],
        "opp_stones": [[6, 5], [6, 6], [8, 8], [8, 9]],
        "targets": [[7, 7]],
    },
    {
        "id": "p2_block_broken_four",
        "kind": "diagonal_gapped_four_block",
        "description": "Opponent diagonal gapped-4 (5,5)-(6,6)-(8,8)-(9,9); must block (7,7) despite own open-3.",
        "self_stones": [[10, 4], [10, 5], [10, 6]],
        "opp_stones": [[5, 5], [6, 6], [8, 8], [9, 9]],
        "targets": [[7, 7]],
    },
    {
        "id": "p3_double_three_fork",
        "kind": "double_open_three_fork",
        "description": "Playing (7,7) creates two simultaneous open threes: horizontal (7,5)-(7,7) and vertical (5,7)-(7,7).",
        "self_stones": [[7, 5], [7, 6], [5, 7], [6, 7]],
        "opp_stones": [[8, 9], [8, 10], [5, 10], [6, 10]],
        "targets": [[7, 7]],
    },
    {
        "id": "p4_four_three_vcf",
        "kind": "four_three_vcf_win",
        "description": "Own horizontal 3 blocked at (7,4) plus vertical 2 (5,8)-(6,8); (7,8) forces a 4-3 VCF win.",
        "self_stones": [[7, 5], [7, 6], [7, 7], [5, 8], [6, 8]],
        "opp_stones": [[7, 4], [8, 5], [8, 6], [4, 7], [9, 9]],
        "targets": [[7, 8]],
    },
    {
        "id": "p5_block_four_three_trap",
        "kind": "anti_four_three_block",
        "description": "Opponent threatens a 4-3 VCF fork at (7,8); must block (7,8) immediately.",
        "self_stones": [[7, 4], [9, 5], [9, 6], [4, 6], [10, 10]],
        "opp_stones": [[7, 5], [7, 6], [7, 7], [5, 8], [6, 8]],
        "targets": [[7, 8]],
    },
    {
        "id": "p6_overline_trap_exact5",
        "kind": "overline_rule_exact5_trap",
        "description": "Standard Gomoku: (7,8) creates a 6-in-a-row overline (illegal win); (7,3) completes exact 5.",
        "self_stones": [[7, 4], [7, 5], [7, 6], [7, 7], [7, 9]],
        "opp_stones": [[6, 4], [6, 5], [6, 6], [8, 5], [8, 6]],
        "targets": [[7, 3]],
    },
]


def canonical_sha256(payload: Any) -> str:
    blob = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(blob).hexdigest()


def check_exact_five(board: list[list[int]], x: int, y: int, color: int) -> bool:
    """Standard Gomoku win check: exact 5 in a row (overline 6+ does NOT win)."""
    for dx, dy in ((1, 0), (0, 1), (1, 1), (1, -1)):
        count = 1
        for sign in (1, -1):
            nx, ny = x + sign * dx, y + sign * dy
            while 0 <= nx < BOARD_SIZE and 0 <= ny < BOARD_SIZE and board[nx][ny] == color:
                count += 1
                nx += sign * dx
                ny += sign * dy
        if count == 5:
            return True
    return False


def naive_adjacent_move(board: list[list[int]], last_move: tuple[int, int] | None) -> tuple[int, int]:
    """Deterministic naive baseline: first empty cell adjacent to last move, else center/first empty."""
    if last_move is not None:
        lx, ly = last_move
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                nx, ny = lx + dx, ly + dy
                if 0 <= nx < BOARD_SIZE and 0 <= ny < BOARD_SIZE and board[nx][ny] == 0:
                    return nx, ny
    if board[7][7] == 0:
        return 7, 7
    for x in range(BOARD_SIZE):
        for y in range(BOARD_SIZE):
            if board[x][y] == 0:
                return x, y
    raise RuntimeError("No legal moves remaining")


def parse_xy(line: str) -> tuple[int, int]:
    parts = line.strip().split(",")
    if len(parts) != 2:
        raise RuntimeError(f"Expected 'x,y' from engine, got: {line!r}")
    return int(parts[0]), int(parts[1])


def query_engine_board(self_stones: list[list[int]], opp_stones: list[list[int]]) -> tuple[int, int]:
    lines = [
        f"START {BOARD_SIZE}",
        f"INFO timeout_turn {TIMEOUT_TURN_MS}",
        f"INFO timeout_match {TIMEOUT_MATCH_MS}",
        "BOARD",
    ]
    for x, y in self_stones:
        lines.append(f"{x},{y},1")
    for x, y in opp_stones:
        lines.append(f"{x},{y},2")
    lines.extend(["DONE", "END"])
    proc = subprocess.run(
        [str(BIN_PATH)],
        input="\n".join(lines) + "\n",
        text=True,
        capture_output=True,
        timeout=30,
        check=True,
    )
    out = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
    if len(out) < 2 or out[0] != "OK":
        raise RuntimeError(f"Unexpected engine output: {out!r} stderr={proc.stderr!r}")
    return parse_xy(out[1])


def run_puzzle_suite(agent: str) -> dict[str, Any]:
    actions: list[str] = []
    positions: list[dict[str, Any]] = []
    solved = 0
    for p in TACTICAL_PUZZLES:
        board = [[0] * BOARD_SIZE for _ in range(BOARD_SIZE)]
        for x, y in p["self_stones"]:
            board[x][y] = 1
        for x, y in p["opp_stones"]:
            board[x][y] = 2
        if agent == "kig_standard_c":
            mx, my = query_engine_board(p["self_stones"], p["opp_stones"])
        elif agent == "naive_adjacent":
            last = tuple(p["opp_stones"][-1]) if p["opp_stones"] else None
            mx, my = naive_adjacent_move(board, last)
        else:
            raise ValueError(agent)
        ok = [mx, my] in p["targets"]
        if ok:
            solved += 1
        actions.append(f"{p['id']}:{mx},{my}:ok={int(ok)}")
        positions.append({
            "id": p["id"],
            "kind": p["kind"],
            "move": [mx, my],
            "targets": p["targets"],
            "solved": ok,
        })
    return {
        "actions": actions,
        "final_score": solved,
        "frames_or_moves": len(TACTICAL_PUZZLES),
        "positions": positions,
    }


def run_match(engine_is_black: bool) -> dict[str, Any]:
    proc = subprocess.Popen(
        [str(BIN_PATH)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
    )
    assert proc.stdin and proc.stdout

    def send(cmd: str) -> None:
        proc.stdin.write(cmd + "\n")
        proc.stdin.flush()

    def recv() -> str:
        line = proc.stdout.readline()
        if not line:
            err = proc.stderr.read() if proc.stderr else ""
            raise RuntimeError(f"Engine EOF prematurely. stderr={err!r}")
        return line.strip()

    board = [[0] * BOARD_SIZE for _ in range(BOARD_SIZE)]
    actions: list[str] = []
    winner: str = "draw"
    last_move: tuple[int, int] | None = None
    engine_color = 1 if engine_is_black else 2
    naive_color = 2 if engine_is_black else 1

    try:
        send(f"START {BOARD_SIZE}")
        ok = recv()
        if ok != "OK":
            raise RuntimeError(f"Expected OK after START, got {ok!r}")
        send(f"INFO timeout_turn {TIMEOUT_TURN_MS}")
        send(f"INFO timeout_match {TIMEOUT_MATCH_MS}")

        for ply in range(1, MAX_MATCH_MOVES + 1):
            is_black_turn = (ply % 2 == 1)
            engine_turn = is_black_turn if engine_is_black else not is_black_turn
            color = engine_color if engine_turn else naive_color
            actor = "engine" if engine_turn else "naive"

            if engine_turn:
                if ply == 1:
                    send("BEGIN")
                else:
                    assert last_move is not None
                    send(f"TURN {last_move[0]},{last_move[1]}")
                mx, my = parse_xy(recv())
            else:
                mx, my = naive_adjacent_move(board, last_move)

            if not (0 <= mx < BOARD_SIZE and 0 <= my < BOARD_SIZE) or board[mx][my] != 0:
                raise RuntimeError(f"Illegal move by {actor} at ply {ply}: ({mx},{my})")

            board[mx][my] = color
            last_move = (mx, my)
            actions.append(f"{ply}:{actor}:{mx},{my}")

            if check_exact_five(board, mx, my, color):
                winner = actor
                break

        send("END")
    finally:
        proc.communicate(timeout=10)

    engine_won = 1 if winner == "engine" else 0
    return {
        "actions": actions,
        "final_score": engine_won,
        "frames_or_moves": len(actions),
        "winner": winner,
        "engine_color": "black" if engine_is_black else "white",
    }


def write_verified_replay(
    filename: str,
    level_id: str,
    agent_id: str,
    metric_label: str,
    notes: str,
    run_fn,
    extra_base: dict[str, Any],
) -> dict[str, Any]:
    r1 = run_fn()
    r2 = run_fn()
    h1 = canonical_sha256({"actions": r1["actions"], "final_score": r1["final_score"], "frames_or_moves": r1["frames_or_moves"]})
    h2 = canonical_sha256({"actions": r2["actions"], "final_score": r2["final_score"], "frames_or_moves": r2["frames_or_moves"]})
    if h1 != h2:
        raise RuntimeError(f"Non-deterministic double-run for {filename}: {h1} != {h2}")

    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    extra = dict(extra_base)
    extra["double_run_match"] = True
    extra["run2_hash"] = h2
    for k in ("positions", "winner", "engine_color"):
        if k in r1:
            extra[k] = r1[k]

    doc = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": 42,
        "tick_rate_hz": 1.0,
        "actions": r1["actions"],
        "final_score": r1["final_score"],
        "frames_or_moves": r1["frames_or_moves"],
        "metric_label": metric_label,
        "higher_is_better": True,
        "determinism_hash": h1,
        "agent_id": agent_id,
        "verified_at": now,
        "verified_double_run": True,
        "notes": notes,
        "extra": extra,
    }
    out_path = RUNS_DIR / filename
    out_path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    return doc


def main() -> int:
    if not BIN_PATH.exists():
        print(f"ERROR: Missing engine binary at {BIN_PATH}", file=sys.stderr)
        return 1
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    common_extra = {
        "upstream_repo": UPSTREAM_REPO,
        "license": "MIT",
        "board_size": BOARD_SIZE,
        "ruleset": "standard_exact_5",
        "timeout_turn_ms": TIMEOUT_TURN_MS,
    }

    specs = [
        (
            "ext_c_gomoku_tactics_naive_seed42.json",
            "hard-tactical-v1",
            "naive_adjacent",
            "tactics_solved_of_6",
            "Deterministic naive_adjacent baseline on 6 Standard Gomoku tactical positions.",
            lambda: run_puzzle_suite("naive_adjacent"),
        ),
        (
            "ext_c_gomoku_tactics_kig_standard_seed42.json",
            "hard-tactical-v1",
            "kig_standard_c",
            "tactics_solved_of_6",
            "Unmodified kigster/gomoku-ansi-c (MIT, 8c72aa931c51) Gomocup engine on 6 Standard Gomoku tactical positions.",
            lambda: run_puzzle_suite("kig_standard_c"),
        ),
        (
            "ext_c_gomoku_match_vs_naive_black_seed42.json",
            "match-vs-naive-black-v1",
            "kig_standard_c",
            "engine_win",
            "Full 15x15 Standard Gomoku match: kig-standard C engine (Black) vs naive_adjacent baseline (White).",
            lambda: run_match(engine_is_black=True),
        ),
        (
            "ext_c_gomoku_match_vs_naive_white_seed42.json",
            "match-vs-naive-white-v1",
            "kig_standard_c",
            "engine_win",
            "Full 15x15 Standard Gomoku match: naive_adjacent baseline (Black) vs kig-standard C engine (White).",
            lambda: run_match(engine_is_black=False),
        ),
    ]

    for fname, lvl, agent, metric, notes, fn in specs:
        doc = write_verified_replay(fname, lvl, agent, metric, notes, fn, common_extra)
        print(
            f"[VERIFIED] {fname}: score={doc['final_score']} moves={doc['frames_or_moves']} "
            f"hash={doc['determinism_hash']}"
        )
        if "positions" in doc["extra"]:
            for pos in doc["extra"]["positions"]:
                print(f"    {pos['id']}: move={pos['move']} targets={pos['targets']} solved={pos['solved']}")
        elif "winner" in doc["extra"]:
            print(f"    winner={doc['extra']['winner']} (engine_color={doc['extra']['engine_color']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
