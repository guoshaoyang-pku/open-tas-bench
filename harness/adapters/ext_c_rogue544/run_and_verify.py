#!/usr/bin/env python3
"""Deterministic PTY runner & double-run SHA-256 verifier for Davidslv/rogue (5.4.4).

Builds/uses unmodified upstream Rogue 5.4.4 C engine at commit f4653c2a2ee6 with
a link-time deterministic seed shim (det_seed_link.c: overrides time()/getpid()
when ROGUE_SEED is set). Upstream C source files are untouched.
"""
from __future__ import annotations

import collections
import datetime
import fcntl
import hashlib
import json
import os
import pty
import re
import select
import struct
import termios
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent.parent
BIN_PATH = HERE / "bin" / "rogue54"
RUNS_DIR = REPO_ROOT / "submissions" / "runs"

GAME_ID = "ext_c_rogue544"
COMMIT_SHA = "f4653c2a2ee6981a73abe9dfda055134285e1e79"
LEVEL_ID = "dungeon_amulet_of_yendor"
ROWS = 24
COLS = 80
MAX_TICKS = 1500
SEED = 42

STATUS_RE = re.compile(
    r"Level:\s*(\d+)\s+Gold:\s*(\d+)\s+Hp:\s*(-?\d+)\((\d+)\)\s+"
    r"Str:\s*(\d+)\((\d+)\)\s+Arm:\s*(-?\d+)\s+Exp:\s*(\d+)/(\d+)"
)
RIP_CAUSE_RE = re.compile(r"Killed by\s+([^\n|]+)|Starved(?:\s+to\s+death)?", re.I)


class VT100Screen:
    """Minimal pure-Python 24x80 VT100 screen buffer sufficient for Rogue 5.4.4."""

    def __init__(self, rows: int = ROWS, cols: int = COLS) -> None:
        self.rows = rows
        self.cols = cols
        self.grid = [[" "] * cols for _ in range(rows)]
        self.r = 0
        self.c = 0
        self._buf = ""

    def feed(self, data: bytes) -> None:
        text = self._buf + data.decode("latin-1", errors="ignore")
        self._buf = ""
        i = 0
        n = len(text)
        while i < n:
            ch = text[i]
            if ch == "\x1b":
                if i + 1 >= n:
                    self._buf = text[i:]
                    return
                nxt = text[i + 1]
                if nxt == "[":
                    j = i + 2
                    while j < n and not ("@" <= text[j] <= "~"):
                        j += 1
                    if j >= n:
                        self._buf = text[i:]
                        return
                    params = text[i + 2 : j]
                    cmd = text[j]
                    self._csi(params, cmd)
                    i = j + 1
                    continue
                elif nxt in ("(", ")"):
                    i += 3
                    continue
                elif nxt == "M":  # reverse index
                    if self.r > 0:
                        self.r -= 1
                    i += 2
                    continue
                elif nxt == "c":  # reset
                    self.clear()
                    i += 2
                    continue
                else:
                    i += 2
                    continue
            elif ch == "\r":
                self.c = 0
            elif ch == "\n":
                if self.r < self.rows - 1:
                    self.r += 1
                else:
                    self.grid.pop(0)
                    self.grid.append([" "] * self.cols)
            elif ch == "\b":
                if self.c > 0:
                    self.c -= 1
            elif ch == "\t":
                self.c = min(self.cols - 1, ((self.c // 8) + 1) * 8)
            elif ch == "\x0c":
                self.clear()
            elif 32 <= ord(ch) < 127:
                if 0 <= self.r < self.rows and 0 <= self.c < self.cols:
                    self.grid[self.r][self.c] = ch
                if self.c < self.cols - 1:
                    self.c += 1
            i += 1

    def clear(self) -> None:
        self.grid = [[" "] * self.cols for _ in range(self.rows)]
        self.r = 0
        self.c = 0

    def _csi(self, params: str, cmd: str) -> None:
        p = params.lstrip("?")
        parts = [int(x) if x.isdigit() else 0 for x in p.split(";")] if p else []
        if cmd in ("H", "f"):
            row = (parts[0] if len(parts) >= 1 and parts[0] else 1) - 1
            col = (parts[1] if len(parts) >= 2 and parts[1] else 1) - 1
            self.r = max(0, min(self.rows - 1, row))
            self.c = max(0, min(self.cols - 1, col))
        elif cmd == "A":
            self.r = max(0, self.r - (parts[0] if parts and parts[0] else 1))
        elif cmd == "B":
            self.r = min(self.rows - 1, self.r + (parts[0] if parts and parts[0] else 1))
        elif cmd == "C":
            self.c = min(self.cols - 1, self.c + (parts[0] if parts and parts[0] else 1))
        elif cmd == "D":
            self.c = max(0, self.c - (parts[0] if parts and parts[0] else 1))
        elif cmd == "J":
            mode = parts[0] if parts else 0
            if mode == 2:
                self.clear()
            elif mode == 0:
                for cc in range(self.c, self.cols):
                    self.grid[self.r][cc] = " "
                for rr in range(self.r + 1, self.rows):
                    self.grid[rr] = [" "] * self.cols
        elif cmd == "K":
            mode = parts[0] if parts else 0
            if mode == 0:
                for cc in range(self.c, self.cols):
                    self.grid[self.r][cc] = " "
            elif mode == 1:
                for cc in range(0, self.c + 1):
                    self.grid[self.r][cc] = " "
            elif mode == 2:
                self.grid[self.r] = [" "] * self.cols

    def lines(self) -> list[str]:
        return ["".join(row) for row in self.grid]

    def text(self) -> str:
        return "\n".join(line.rstrip() for line in self.lines())


def parse_status(lines: list[str]) -> dict[str, int] | None:
    for line in (lines[23], lines[22]):
        m = STATUS_RE.search(line)
        if m:
            return {
                "level": int(m.group(1)),
                "gold": int(m.group(2)),
                "hp": int(m.group(3)),
                "max_hp": int(m.group(4)),
                "str": int(m.group(5)),
                "max_str": int(m.group(6)),
                "arm": int(m.group(7)),
                "exp_lvl": int(m.group(8)),
                "exp_pts": int(m.group(9)),
            }
    return None


def find_player(lines: list[str]) -> tuple[int, int] | None:
    for r in range(1, 22):
        c = lines[r].find("@")
        if c != -1:
            return (r, c)
    return None


def is_dead_screen(full_text: str) -> bool:
    return (
        "Rest in Peace" in full_text
        or "Killed by" in full_text
        or "You died" in full_text
        or "You starved" in full_text
        or "Press return to continue" in full_text
        or "top ten" in full_text.lower()
        or "Top Ten" in full_text
        or "________" in full_text
        and "gold" in full_text.lower()
        and "tasplayer" in full_text.lower()
    )


def extract_death_cause(full_text: str) -> str:
    lines = full_text.splitlines()
    for idx, line in enumerate(lines):
        m = re.search(r"\|\s*(killed by[^|]+?)\s*\|", line, re.I)
        if m:
            part1 = m.group(1).strip()
            if idx + 1 < len(lines):
                m2 = re.search(r"\|\s*([^|]+?)\s*\|", lines[idx + 1])
                if m2:
                    part2 = m2.group(1).strip()
                    if part2 and not part2.isdigit() and "*" not in part2:
                        return f"{part1} {part2}"
            return part1
        if "starved" in line.lower():
            return "starved to death"
    m = RIP_CAUSE_RE.search(full_text)
    if m:
        return m.group(0).strip().rstrip("_ ")
    return "died_in_dungeon"


DIRS = [
    (-1, 0, "k"),
    (1, 0, "j"),
    (0, -1, "h"),
    (0, 1, "l"),
    (-1, -1, "y"),
    (-1, 1, "u"),
    (1, -1, "b"),
    (1, 1, "n"),
]
WALKABLE = set(".#+*!?:)/]=%@^")
PASSABLE_MONSTER = set("ABCDEFGHIJKLMNOPQRSTUVWXYZ")


class ScriptedExplorer:
    """Lightweight BFS explorer/combat agent using only visible ASCII screen state."""

    def __init__(self) -> None:
        self.visited: set[tuple[int, int, int]] = set()
        self.last_pos: tuple[int, int] | None = None
        self.stairs_pos: tuple[int, int] | None = None
        self.stuck_count = 0
        self.ate_on_level = 0
        self.last_level = 1

    def choose_action(self, lines: list[str], status: dict[str, int] | None) -> str:
        msg = lines[0].strip()
        if "--More--" in msg:
            return " "
        if "(y/n)" in msg or "Really quit" in msg:
            return "n"
        if "eat" in msg.lower() and ("(" in msg or ":" in msg):
            return "a"
        if "Which object" in msg or "what do you want" in msg.lower():
            return "\x1b"

        level = status["level"] if status else self.last_level
        if level != self.last_level:
            self.last_level = level
            self.stuck_count = 0
            self.last_pos = None
            self.stairs_pos = None
            self.ate_on_level = 0

        pos = find_player(lines)
        if pos is None:
            return " "
        pr, pc = pos
        self.visited.add((level, pr, pc))

        if pos == self.last_pos:
            self.stuck_count += 1
        else:
            self.stuck_count = 0
        self.last_pos = pos

        # Record visible stairs '%' so we know when we step onto them (Rogue overwrites '%' with '@')
        for rr in range(1, 22):
            cc = lines[rr].find("%")
            if cc != -1:
                self.stairs_pos = (rr, cc)
                break

        # If standing on known stairs, descend!
        if self.stairs_pos == pos:
            return ">"

        # If prompt asks what to eat, press 'a' (default starting food slot) or ESC
        if "eat?" in msg.lower():
            return "a"

        # Eat food if Weak/Fainting (once per level to avoid spinning)
        if status and ("Weak" in lines[23] or "Faint" in lines[23]) and self.ate_on_level < 1:
            self.ate_on_level += 1
            return "e"
        # 1. Fight adjacent monsters immediately
        for dr, dc, key in DIRS:
            nr, nc = pr + dr, pc + dc
            if 1 <= nr <= 21 and 0 <= nc < COLS:
                ch = lines[nr][nc]
                if ch in PASSABLE_MONSTER:
                    return key

        # If stuck trying to move, search nearby secret doors or try random direction
        if self.stuck_count >= 3:
            if self.stuck_count % 2 == 1:
                return "s"
            dr, dc, key = DIRS[self.stuck_count % len(DIRS)]
            return key

        # BFS to find nearest target: stairs '%', gold/food '*:', unvisited floor/door/corridor
        q: collections.deque[tuple[int, int, str]] = collections.deque()
        seen = {(pr, pc)}
        best_loot: str | None = None
        best_unvisited: str | None = None
        best_frontier: str | None = None

        for dr, dc, key in DIRS:
            nr, nc = pr + dr, pc + dc
            if 1 <= nr <= 21 and 0 <= nc < COLS:
                ch = lines[nr][nc]
                if ch in WALKABLE:
                    # Avoid diagonal moves through door corners in classic Rogue
                    if dr != 0 and dc != 0:
                        if lines[pr][nc] in ("-", "|", " ", "+") or lines[nr][pc] in ("-", "|", " ", "+"):
                            continue
                    seen.add((nr, nc))
                    q.append((nr, nc, key))

        while q:
            r, c, first_key = q.popleft()
            ch = lines[r][c]
            if ch == "%":
                if (r, c) == (pr, pc):
                    return ">"
                return first_key
            if ch in ("*", ":") and best_loot is None:
                best_loot = first_key
            if (level, r, c) not in self.visited and best_unvisited is None:
                best_unvisited = first_key
            for dr, dc, _ in DIRS:
                nr, nc = r + dr, c + dc
                if 1 <= nr <= 21 and 0 <= nc < COLS and (nr, nc) not in seen:
                    nch = lines[nr][nc]
                    if nch == " " and best_frontier is None:
                        best_frontier = first_key
                    if nch in WALKABLE:
                        if dr != 0 and dc != 0:
                            if lines[r][nc] in ("-", "|", " ", "+") or lines[nr][c] in ("-", "|", " ", "+"):
                                continue
                        seen.add((nr, nc))
                        q.append((nr, nc, first_key))

        if best_loot:
            return best_loot
        if best_unvisited:
            return best_unvisited
        if best_frontier:
            return best_frontier
        return "s"


def read_drain(fd: int, screen: VT100Screen, wait_s: float = 0.04) -> bool:
    """Drain all available PTY output into screen. Returns True if EOF."""
    got_any = False
    deadline = time.monotonic() + wait_s
    while True:
        remaining = max(0.0, deadline - time.monotonic())
        timeout = 0.005 if got_any else remaining
        r, _, _ = select.select([fd], [], [], timeout)
        if not r:
            if got_any or time.monotonic() >= deadline:
                break
            continue
        try:
            chunk = os.read(fd, 8192)
            if not chunk:
                return True
            screen.feed(chunk)
            got_any = True
            deadline = time.monotonic() + 0.015
        except OSError:
            return True
    return False


def run_episode(agent_id: str, seed: int, max_ticks: int = MAX_TICKS) -> dict[str, Any]:
    if not BIN_PATH.exists():
        raise FileNotFoundError(f"Missing binary: {BIN_PATH}")

    pid, fd = pty.fork()
    if pid == 0:
        fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", ROWS, COLS, 0, 0))
        env = dict(os.environ)
        env.update(
            {
                "TERM": "vt100",
                "LINES": str(ROWS),
                "COLUMNS": str(COLS),
                "ROGUE_SEED": str(seed),
                "ROGUEOPTS": "name=tasplayer,terse,nopassgo,noflush",
                "HOME": "/tmp",
            }
        )
        os.execve(str(BIN_PATH), [str(BIN_PATH)], env)

    screen = VT100Screen()
    agent = ScriptedExplorer() if agent_id == "scripted_explorer_combat" else None
    actions: list[str] = []
    max_level = 1
    last_status: dict[str, int] = {
        "level": 1,
        "gold": 0,
        "hp": 12,
        "max_hp": 12,
        "str": 16,
        "max_str": 16,
        "arm": 4,
        "exp_lvl": 1,
        "exp_pts": 0,
    }
    death_cause: str | None = None
    death_tick: int | None = None
    solved = False
    amulet_seen = False

    eof = False
    # Wait for initial screen
    read_drain(fd, screen, wait_s=0.15)
    # Wait briefly if still digging dungeon
    for _ in range(10):
        st = parse_status(screen.lines())
        if st is not None:
            last_status = st
            break
        eof = read_drain(fd, screen, wait_s=0.05)
        if eof:
            break

    try:
        for tick in range(max_ticks):
            lines = screen.lines()
            full_text = screen.text()
            st = parse_status(lines)
            if st is not None:
                last_status = st
                if st["level"] > max_level:
                    max_level = st["level"]

            if "Amulet" in full_text:
                amulet_seen = True

            if eof or is_dead_screen(full_text):
                death_cause = extract_death_cause(full_text)
                death_tick = tick
                break

            if last_status["hp"] <= 0:
                death_cause = extract_death_cause(full_text)
                death_tick = tick
                break

            if agent is None:
                msg = lines[0].strip()
                act = " " if "--More--" in msg else "."
            else:
                act = agent.choose_action(lines, st)

            # Record safe printable representation for replay JSON
            actions.append("ESC" if act == "\x1b" else act)
            try:
                os.write(fd, act.encode("latin-1"))
            except OSError:
                death_cause = extract_death_cause(screen.text())
                death_tick = tick
                break

            eof = read_drain(fd, screen, wait_s=0.012)
            # Small extra drain if Rogue sent a tombstone right on EOF
            if eof:
                death_cause = extract_death_cause(screen.text())
                death_tick = tick + 1
                break
        else:
            death_cause = "timeout_max_ticks"
            death_tick = None
    finally:
        if not eof:
            try:
                os.write(fd, b"Q")
                time.sleep(0.02)
                os.write(fd, b"y")
                time.sleep(0.02)
            except OSError:
                pass
        try:
            os.close(fd)
        except OSError:
            pass
        try:
            os.kill(pid, 9)
        except OSError:
            pass
        try:
            os.waitpid(pid, 0)
        except OSError:
            pass

    final_text = screen.text()
    if death_cause is None:
        death_cause = "timeout_max_ticks"

    # Strict clear target: must retrieve Amulet of Yendor AND survive/escape (floor 26+)
    solved = bool(amulet_seen and max_level >= 26 and death_tick is None)

    digest_payload = json.dumps(
        {
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "agent_id": agent_id,
            "seed": seed,
            "actions": actions,
            "max_level": max_level,
            "final_status": last_status,
            "death_cause": death_cause,
            "death_tick": death_tick,
            "solved": solved,
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    det_hash = "sha256:" + hashlib.sha256(digest_payload).hexdigest()

    return {
        "agent_id": agent_id,
        "seed": seed,
        "solved": solved,
        "max_floor": max_level,
        "final_floor": last_status["level"],
        "gold": last_status["gold"],
        "hp": last_status["hp"],
        "max_hp": last_status["max_hp"],
        "exp_level": last_status["exp_lvl"],
        "exp_pts": last_status["exp_pts"],
        "death_cause": death_cause,
        "death_tick": death_tick,
        "ticks": len(actions),
        "actions": actions,
        "determinism_hash": det_hash,
        "final_screen_tail": [l for l in final_text.splitlines() if l.strip()][-6:],
    }


def main() -> int:
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    results: list[dict[str, Any]] = []

    specs = [
        ("baseline_noop", "ext_c_rogue544_baseline_noop_seed42.json"),
        ("scripted_explorer_combat", "ext_c_rogue544_scripted_explorer_seed42.json"),
    ]

    for agent_id, fname in specs:
        r1 = run_episode(agent_id, SEED)
        r2 = run_episode(agent_id, SEED)
        matched = r1["determinism_hash"] == r2["determinism_hash"]
        print(
            f"[{agent_id}] seed={SEED} solved={r1['solved']} floor={r1['max_floor']} "
            f"gold={r1['gold']} hp={r1['hp']}/{r1['max_hp']} ticks={r1['ticks']} "
            f"death={r1['death_cause']}@{r1['death_tick']} "
            f"hash={r1['determinism_hash'][:23]}... double_run={matched}"
        )
        if not matched:
            print(f"  WARN: run1 != run2 hash ({r1['determinism_hash']} vs {r2['determinism_hash']})")

        replay = {
            "schema_version": "1.0",
            "game_id": GAME_ID,
            "commit_sha": COMMIT_SHA,
            "level_id": LEVEL_ID,
            "rng_seed": SEED,
            "tick_rate_hz": 0,
            "actions": r1["actions"],
            "final_score": r1["gold"],
            "frames_or_moves": r1["ticks"],
            "metric_label": "gold",
            "higher_is_better": True,
            "determinism_hash": r1["determinism_hash"],
            "agent_id": agent_id,
            "verified_at": now,
            "verified_double_run": matched,
            "notes": (
                f"Strict clear target: retrieve Amulet of Yendor (floor >= 26) without dying. "
                f"solved={r1['solved']}, max_floor={r1['max_floor']}, "
                f"hp={r1['hp']}/{r1['max_hp']}, death_cause={r1['death_cause']!r}, "
                f"death_tick={r1['death_tick']}."
            ),
            "extra": {
                "solved": r1["solved"],
                "max_floor": r1["max_floor"],
                "final_floor": r1["final_floor"],
                "gold": r1["gold"],
                "hp": r1["hp"],
                "max_hp": r1["max_hp"],
                "exp_level": r1["exp_level"],
                "exp_pts": r1["exp_pts"],
                "death_cause": r1["death_cause"],
                "death_tick": r1["death_tick"],
                "clear_target": "Reach floor 26+, retrieve Amulet of Yendor, and escape alive",
                "final_screen_tail": r1["final_screen_tail"],
            },
        }
        out_path = RUNS_DIR / fname
        out_path.write_text(json.dumps(replay, indent=2) + "\n", encoding="utf-8")
        results.append(
            {
                "agent_id": agent_id,
                "run_file": f"submissions/runs/{fname}",
                "seed": SEED,
                "solved": r1["solved"],
                "max_floor": r1["max_floor"],
                "final_floor": r1["final_floor"],
                "gold": r1["gold"],
                "hp": r1["hp"],
                "max_hp": r1["max_hp"],
                "exp_level": r1["exp_level"],
                "exp_pts": r1["exp_pts"],
                "death_cause": r1["death_cause"],
                "death_tick": r1["death_tick"],
                "ticks": r1["ticks"],
                "determinism_hash": r1["determinism_hash"],
                "verified_double_run": matched,
            }
        )

    all_matched = all(x["verified_double_run"] for x in results)
    summary = {
        "game_id": GAME_ID,
        "upstream": "https://github.com/Davidslv/rogue",
        "license": "BSD-3-Clause",
        "commit_sha": COMMIT_SHA,
        "engine": "Classic Rogue 5.4.4 (native C + ncurses, unmodified upstream)",
        "build": "clang -O2 -DNCURSES_OPAQUE=0 -DHAVE_CONFIG_H + link-time det_seed_link.c shim",
        "clear_target": "Reach dungeon floor 26+, retrieve Amulet of Yendor, and escape alive",
        "max_ticks": MAX_TICKS,
        "all_double_run_verified": all_matched,
        "verified_at": now,
        "runs": results,
    }
    (HERE / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return 0 if all_matched else 1


if __name__ == "__main__":
    raise SystemExit(main())
