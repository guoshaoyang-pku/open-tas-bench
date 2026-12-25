#!/usr/bin/env python3
"""Deterministic match benchmarks & double-run SHA-256 verifier for arakan94/othello."""
from __future__ import annotations

import hashlib
import json
import os
import random
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
ADAPTER_DIR = Path(__file__).resolve().parent
BIN_PATH = ADAPTER_DIR / "bin" / "othello_cli"
RUNS_DIR = ROOT / "submissions" / "runs"
SUMMARY_PATH = ADAPTER_DIR / "summary.json"

GAME_ID = "ext_cpp_othello"
UPSTREAM_REPO = "https://github.com/arakan94/othello"
LICENSE = "MIT"
COMMIT_SHA = "ada654e337cbee5928185d4fcf8bd45da9b4d63b"
DEFAULT_SEED = 42

DIRS_8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

TURN_RE = re.compile(r"TAH:\s*(\d+)")
BLACK_RE = re.compile(r"(>)?\s*BLACK:\s*(\d+)")
WHITE_RE = re.compile(r"(>)?\s*WHITE:\s*(\d+)")
WINNER_RE = re.compile(r"(Black WINS!|White WINS!|It's a DRAW!)")


def pos_weight(x: int, y: int, size: int) -> int:
    last = size - 1
    if (x in (0, last)) and (y in (0, last)):
        return 100
    # X-squares (diagonally adjacent to corners)
    if (x in (1, last - 1)) and (y in (1, last - 1)):
        return -20
    # C-squares (orthogonally adjacent to corners)
    if (x in (0, last) and y in (1, last - 1)) or (y in (0, last) and x in (1, last - 1)):
        return -10
    if x in (0, last) or y in (0, last):
        return 5
    return 1


def count_flips(board: list[list[str]], x: int, y: int, color: str) -> int:
    size = len(board)
    opp = "W" if color == "B" else "B"
    total = 0
    for dx, dy in DIRS_8:
        cx, cy = x + dx, y + dy
        cnt = 0
        while 0 <= cx < size and 0 <= cy < size and board[cy][cx] == opp:
            cnt += 1
            cx += dx
            cy += dy
        if cnt > 0 and 0 <= cx < size and 0 <= cy < size and board[cy][cx] == color:
            total += cnt
    return total


def coord_to_str(x: int, y: int) -> str:
    return f"{chr(ord('A') + x)}{y + 1}"


def parse_snapshot(chunk: str, size: int) -> dict[str, Any]:
    lines = chunk.splitlines()
    board_rows: list[list[str]] = []
    valid_moves: list[tuple[int, int]] = []
    turn: int | None = None
    black_count: int | None = None
    white_count: int | None = None
    active_side: str | None = None

    for line in lines:
        if line.startswith("\u2503"):
            parts = line.split("\u2503")
            row_cells = parts[1 : size + 1]
            y = len(board_rows)
            row: list[str] = []
            for x, cell in enumerate(row_cells):
                ch = cell.strip()
                if ch == "\u25CF":
                    row.append("B")
                elif ch == "\u25CB":
                    row.append("W")
                elif ch == "\u25CC":
                    row.append(".")
                    valid_moves.append((x, y))
                else:
                    row.append(".")
            board_rows.append(row)

            m_turn = TURN_RE.search(line)
            if m_turn:
                turn = int(m_turn.group(1))
            m_black = BLACK_RE.search(line)
            if m_black:
                black_count = int(m_black.group(2))
                if m_black.group(1):
                    active_side = "B"
            m_white = WHITE_RE.search(line)
            if m_white:
                white_count = int(m_white.group(2))
                if m_white.group(1):
                    active_side = "W"

    winner = None
    m_win = WINNER_RE.search(chunk)
    if m_win:
        winner = m_win.group(1)

    return {
        "board": board_rows,
        "valid_moves": valid_moves,
        "turn": turn,
        "black": black_count,
        "white": white_count,
        "active": active_side,
        "is_ai_turn": "AI TURN confirm by hitting ENTER" in chunk,
        "must_pass": "Type 'pass' to pass turn" in chunk,
        "game_over": "End of game!" in chunk,
        "winner": winner,
    }


def board_to_string(board: list[list[str]]) -> str:
    return "/".join("".join(row) for row in board)


def choose_move(
    policy: str,
    valid_moves: list[tuple[int, int]],
    board: list[list[str]],
    color: str,
    rng: random.Random,
) -> tuple[int, int]:
    size = len(board)
    if policy == "first_valid_scan":
        # Matches TAiEasy's actual scan order (column-major: i=x outer, j=y inner)
        return min(valid_moves, key=lambda c: (c[0], c[1]))
    if policy == "greedy_max_flip":
        # Deterministic tie-break by (x, y)
        return max(valid_moves, key=lambda c: (count_flips(board, c[0], c[1], color), -c[0], -c[1]))
    if policy == "positional":
        # Positional square weights + flip count tie-break
        return max(
            valid_moves,
            key=lambda c: (pos_weight(c[0], c[1], size), count_flips(board, c[0], c[1], color), -c[0], -c[1]),
        )
    if policy == "random":
        return rng.choice(sorted(valid_moves, key=lambda c: (c[0], c[1])))
    raise ValueError(f"Unknown policy: {policy}")


def read_until_prompt(proc: subprocess.Popen[str]) -> str:
    buf: list[str] = []
    assert proc.stdout is not None
    while True:
        ch = proc.stdout.read(1)
        if not ch:
            break
        buf.append(ch)
        if len(buf) >= 20:
            tail = "".join(buf[-80:])
            if (
                tail.endswith("Command: ")
                or tail.endswith("Set to: ")
                or tail.endswith("Type 'pass' to pass turn to your enemy: \n")
                or tail.endswith("Press enter to continue\n")
            ):
                break
    return "".join(buf)


def send_line(proc: subprocess.Popen[str], text: str) -> str:
    assert proc.stdin is not None
    proc.stdin.write(text + "\n")
    proc.stdin.flush()
    return read_until_prompt(proc)


def run_match(spec: dict[str, Any]) -> dict[str, Any]:
    size: int = spec["board_size"]
    black_policy: str = spec["black_policy"]
    white_policy: str = spec["white_policy"]
    mode: str = spec["mode"]  # "single" (White=upstream easy AI) or "multi" (both driven via CLI)
    seed: int = spec["seed"]
    rng = random.Random(seed)

    env = os.environ.copy()
    env["LC_ALL"] = "C.UTF-8"

    proc = subprocess.Popen(
        [str(BIN_PATH)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        bufsize=0,
        env=env,
    )

    actions: list[dict[str, Any]] = []
    passes = 0
    final_snap: dict[str, Any] | None = None
    prev_board: list[list[str]] | None = None
    prev_side: str | None = None

    try:
        read_until_prompt(proc)  # initial menu
        if size != 8:
            send_line(proc, "size")
            send_line(proc, str(size))
        if mode == "multi":
            send_line(proc, "style")
        chunk = send_line(proc, "start")

        max_steps = size * size * 2 + 20
        for step in range(max_steps):
            snap = parse_snapshot(chunk, size)
            assert len(snap["board"]) == size, f"Parsed {len(snap['board'])} rows, expected {size}"

            # If previous turn was upstream AI, infer the square it placed
            if actions and actions[-1]["move"] == "AI_ENTER" and prev_board is not None and prev_side is not None:
                placed = []
                for y in range(size):
                    for x in range(size):
                        if prev_board[y][x] == "." and snap["board"][y][x] == prev_side:
                            placed.append(coord_to_str(x, y))
                actions[-1]["inferred_move"] = placed[0] if len(placed) == 1 else "PASS"
                if actions[-1]["inferred_move"] == "PASS":
                    passes += 1

            if snap["game_over"]:
                final_snap = snap
                send_line(proc, "")  # Press enter to continue
                send_line(proc, "exit")
                break

            side = snap["active"]
            prev_board = snap["board"]
            prev_side = side

            if snap["is_ai_turn"]:
                actions.append({
                    "ply": len(actions) + 1,
                    "turn": snap["turn"],
                    "side": side,
                    "policy": "upstream_easy_ai",
                    "move": "AI_ENTER",
                    "black_before": snap["black"],
                    "white_before": snap["white"],
                })
                chunk = send_line(proc, "")
            elif snap["must_pass"]:
                passes += 1
                actions.append({
                    "ply": len(actions) + 1,
                    "turn": snap["turn"],
                    "side": side,
                    "policy": black_policy if side == "B" else white_policy,
                    "move": "pass",
                    "black_before": snap["black"],
                    "white_before": snap["white"],
                })
                chunk = send_line(proc, "pass")
            else:
                pol = black_policy if side == "B" else white_policy
                x, y = choose_move(pol, snap["valid_moves"], snap["board"], side, rng)
                mv = coord_to_str(x, y)
                actions.append({
                    "ply": len(actions) + 1,
                    "turn": snap["turn"],
                    "side": side,
                    "policy": pol,
                    "move": mv,
                    "black_before": snap["black"],
                    "white_before": snap["white"],
                })
                chunk = send_line(proc, mv.lower())
        else:
            raise RuntimeError(f"Match {spec['id']} exceeded max steps ({max_steps})")

        proc.wait(timeout=10)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)

    assert final_snap is not None, f"Match {spec['id']} did not reach End of game!"
    black_discs = final_snap["black"]
    white_discs = final_snap["white"]
    assert isinstance(black_discs, int) and isinstance(white_discs, int)

    # Verify board disc counts match CLI counter
    board_b = sum(r.count("B") for r in final_snap["board"])
    board_w = sum(r.count("W") for r in final_snap["board"])
    assert board_b == black_discs and board_w == white_discs, (
        f"Disc count mismatch: cli=({black_discs},{white_discs}) board=({board_b},{board_w})"
    )

    if black_discs > white_discs:
        outcome = "black_win"
    elif white_discs > black_discs:
        outcome = "white_win"
    else:
        outcome = "draw"

    payload_for_hash = {
        "spec_id": spec["id"],
        "board_size": size,
        "mode": mode,
        "black_policy": black_policy,
        "white_policy": white_policy,
        "seed": seed,
        "actions": actions,
        "final_board": board_to_string(final_snap["board"]),
        "black_discs": black_discs,
        "white_discs": white_discs,
        "winner": final_snap["winner"],
    }
    digest = "sha256:" + hashlib.sha256(
        json.dumps(payload_for_hash, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()

    return {
        "actions": actions,
        "final_board": board_to_string(final_snap["board"]),
        "black_discs": black_discs,
        "white_discs": white_discs,
        "disc_diff": black_discs - white_discs,
        "winner_text": final_snap["winner"],
        "outcome": outcome,
        "passes": passes,
        "total_turns": final_snap["turn"],
        "determinism_hash": digest,
    }


MATCH_SPECS: list[dict[str, Any]] = [
    {
        "id": "8x8_greedy_vs_easy",
        "level_id": "8x8-greedy-vs-upstream-easy",
        "agent_id": "greedy_max_flip",
        "replay_name": "ext_cpp_othello_8x8_greedy_vs_easy_seed42.json",
        "board_size": 8,
        "mode": "single",
        "black_policy": "greedy_max_flip",
        "white_policy": "upstream_easy_ai",
        "seed": DEFAULT_SEED,
        "notes": "8x8 single-player: Black greedy max-flip vs unmodified upstream TAiEasy (deterministic first-valid-scan due to src/ai_easy.cc bug).",
    },
    {
        "id": "8x8_random_vs_easy",
        "level_id": "8x8-random-vs-upstream-easy",
        "agent_id": "random_seeded",
        "replay_name": "ext_cpp_othello_8x8_random_vs_easy_seed42.json",
        "board_size": 8,
        "mode": "single",
        "black_policy": "random",
        "white_policy": "upstream_easy_ai",
        "seed": DEFAULT_SEED,
        "notes": "8x8 single-player: Black seeded random (seed=42) vs unmodified upstream TAiEasy.",
    },
    {
        "id": "8x8_positional_vs_easy",
        "level_id": "8x8-positional-vs-upstream-easy",
        "agent_id": "positional_weights",
        "replay_name": "ext_cpp_othello_8x8_positional_vs_easy_seed42.json",
        "board_size": 8,
        "mode": "single",
        "black_policy": "positional",
        "white_policy": "upstream_easy_ai",
        "seed": DEFAULT_SEED,
        "notes": "8x8 single-player: Black positional weight heuristic (corners +100, X -20, C -10, edges +5) vs unmodified upstream TAiEasy.",
    },
    {
        "id": "8x8_easy_mirror_selfplay",
        "level_id": "8x8-easy-mirror-selfplay",
        "agent_id": "first_valid_scan",
        "replay_name": "ext_cpp_othello_8x8_easy_mirror_selfplay_seed42.json",
        "board_size": 8,
        "mode": "single",
        "black_policy": "first_valid_scan",
        "white_policy": "upstream_easy_ai",
        "seed": DEFAULT_SEED,
        "notes": "8x8 single-player mirror self-play: Black column-major first-valid-scan vs unmodified upstream TAiEasy.",
    },
    {
        "id": "8x8_easy_black_vs_positional",
        "level_id": "8x8-easy-black-vs-positional-white",
        "agent_id": "first_valid_scan_vs_positional",
        "replay_name": "ext_cpp_othello_8x8_easy_black_vs_positional_seed42.json",
        "board_size": 8,
        "mode": "multi",
        "black_policy": "first_valid_scan",
        "white_policy": "positional",
        "seed": DEFAULT_SEED,
        "notes": "8x8 multi-player seat-swap: Black first-valid-scan vs White positional heuristic on unmodified CLI.",
    },
    {
        "id": "6x6_greedy_vs_easy",
        "level_id": "6x6-greedy-vs-upstream-easy",
        "agent_id": "greedy_max_flip",
        "replay_name": "ext_cpp_othello_6x6_greedy_vs_easy_seed42.json",
        "board_size": 6,
        "mode": "single",
        "black_policy": "greedy_max_flip",
        "white_policy": "upstream_easy_ai",
        "seed": DEFAULT_SEED,
        "notes": "6x6 single-player: Black greedy max-flip vs unmodified upstream TAiEasy.",
    },
]


def main() -> int:
    if not BIN_PATH.exists():
        print(f"ERROR: binary not found at {BIN_PATH}", file=sys.stderr)
        return 1

    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    verified_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    summary_runs: list[dict[str, Any]] = []
    wins = losses = draws = 0
    all_matched = True

    for spec in MATCH_SPECS:
        r1 = run_match(spec)
        r2 = run_match(spec)
        matched = r1["determinism_hash"] == r2["determinism_hash"]
        if not matched:
            all_matched = False

        if r1["outcome"] == "black_win":
            wins += 1
        elif r1["outcome"] == "white_win":
            losses += 1
        else:
            draws += 1

        replay_path = RUNS_DIR / spec["replay_name"]
        replay_doc = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": spec["level_id"],
            "rng_seed": spec["seed"],
            "tick_rate_hz": 0,
            "actions": r1["actions"],
            "final_score": r1["disc_diff"],
            "frames_or_moves": len(r1["actions"]),
            "metric_label": "disc_diff (black - white)",
            "higher_is_better": True,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": spec["agent_id"],
            "verified_at": verified_at,
            "verified_double_run": matched,
            "notes": spec["notes"],
            "extra": {
                "board_size": spec["board_size"],
                "mode": spec["mode"],
                "black_policy": spec["black_policy"],
                "white_policy": spec["white_policy"],
                "black_discs": r1["black_discs"],
                "white_discs": r1["white_discs"],
                "disc_diff": r1["disc_diff"],
                "outcome": r1["outcome"],
                "winner_text": r1["winner_text"],
                "passes": r1["passes"],
                "total_turns": r1["total_turns"],
                "final_board": r1["final_board"],
                "run2_hash": r2["determinism_hash"],
            },
        }
        replay_path.write_text(json.dumps(replay_doc, indent=2) + "\n", encoding="utf-8")

        summary_runs.append({
            "id": spec["id"],
            "level_id": spec["level_id"],
            "board_size": spec["board_size"],
            "mode": spec["mode"],
            "black_policy": spec["black_policy"],
            "white_policy": spec["white_policy"],
            "seed": spec["seed"],
            "moves": len(r1["actions"]),
            "passes": r1["passes"],
            "total_turns": r1["total_turns"],
            "black_discs": r1["black_discs"],
            "white_discs": r1["white_discs"],
            "disc_diff": r1["disc_diff"],
            "outcome": r1["outcome"],
            "winner_text": r1["winner_text"],
            "double_run_match": matched,
            "determinism_hash": r1["determinism_hash"],
            "run2_hash": r2["determinism_hash"],
            "replay_file": f"submissions/runs/{spec['replay_name']}",
        })
        print(
            f"[{spec['id']}] B={r1['black_discs']} W={r1['white_discs']} "
            f"(diff={r1['disc_diff']:+d}, {r1['outcome']}) moves={len(r1['actions'])} "
            f"double_run={matched} {r1['determinism_hash'][:19]}..."
        )

    summary = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "license": LICENSE,
        "commit_sha": COMMIT_SHA,
        "verified_at": verified_at,
        "binary": "harness/adapters/ext_cpp_othello/bin/othello_cli",
        "all_double_run_verified": all_matched,
        "black_record": {"wins": wins, "losses": losses, "draws": draws},
        "upstream_notes": {
            "ai_easy_behavior": "Deterministic first-valid-scan (column-major) due to bug in src/ai_easy.cc passing stale (x, y) to get_flipped instead of tmp[i].x, tmp[i].y.",
            "ai_simple_excluded": "TAiSimple calls srand(time(NULL)) on every move in src/ai_simple.cc, making it wall-clock non-deterministic without modifying upstream source.",
        },
        "runs": summary_runs,
    }
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {SUMMARY_PATH} ({len(summary_runs)} matches, W={wins} L={losses} D={draws}, all_double_run={all_matched})")
    return 0 if all_matched else 1


if __name__ == "__main__":
    raise SystemExit(main())
