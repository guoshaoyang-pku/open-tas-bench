"""Deterministic 2D dash-platformer micro-benchmark (Celeste-style).

Features:
- Jump, coyote time, variable gravity, wall-slide, wall-jump, wall-grab with stamina.
- 8-direction air-dash with dash-refill crystals and bounce springs.
- 3 handcrafted rooms leading to the summit goal (min total frames, lower is better).
- Pure Python stdlib, bit-exact deterministic snapshot/restore.
"""
from __future__ import annotations

import heapq
import math
from typing import Any

from harness.runner import BaseEnv

# Tile size in world units
TILE = 16.0
PLAYER_W = 10.0
PLAYER_H = 14.0

# Physics constants (60 Hz tick)
GRAVITY = 0.28
MAX_FALL = 4.6
JUMP_VY = -4.85
WALL_JUMP_VX = 3.1
WALL_JUMP_VY = -4.6
MOVE_SPEED = 2.15
ACCEL_GROUND = 0.72
ACCEL_AIR = 0.45
DRAG_GROUND = 0.60
DRAG_AIR = 0.12

DASH_SPEED = 5.4
DASH_TICKS = 9
DASH_COOLDOWN = 4
SPRING_VY = -6.2

MAX_STAMINA = 110.0
CLIMB_UP_SPEED = -1.35
CLIMB_DOWN_SPEED = 1.6
CLIMB_COST_HOLD = 0.22
CLIMB_COST_UP = 0.85
WALL_SLIDE_MAX = 1.4

COYOTE_TICKS = 5
RESPAWN_DELAY = 8
MAX_TOTAL_FRAMES = 900

# Rooms: '#' solid, '^' spike, 'S' spring, 'C' dash crystal, 'P' spawn, 'G' goal
ROOMS: list[dict[str, Any]] = [
    {
        "id": "room-1",
        "name": "Forsaken Ledge",
        "grid": [
            "####################",
            "#.................G#",
            "#................###",
            "#...........C......#",
            "#.........#####....#",
            "#...###...#...#....#",
            "#...#.#...#...#^^^^#",
            "#P..#.#^^^#...######",
            "####################",
        ],
    },
    {
        "id": "room-2",
        "name": "Crystal Shaft",
        "grid": [
            "####################",
            "#G.................#",
            "####...............#",
            "#......C....#......#",
            "#....####...#...S..#",
            "#...........#..#####",
            "#...#^^^#...#..#...#",
            "#P..#####^^^#..#...#",
            "####################",
        ],
    },
    {
        "id": "room-3",
        "name": "Summit Spire",
        "grid": [
            "####################",
            "#.................G#",
            "#...............####",
            "#..........C.......#",
            "#.......#####......#",
            "#..S...............#",
            "#.####^^^^C^^^##...#",
            "#P...######^^^##...#",
            "####################",
        ],
    },
]

LEVEL_SUITES: dict[str, list[int]] = {
    "summit-3rooms": [0, 1, 2],
    "room-1": [0],
    "room-2": [1],
    "room-3": [2],
}

# Action encoding: compact string tokens e.g. "0", "R", "R+J", "RU+D", "G+U"
# Parsed into (mx, my, jump, dash, grab)
def parse_action(action: Any) -> tuple[int, int, bool, bool, bool]:
    if isinstance(action, (list, tuple)) and len(action) == 5:
        return int(action[0]), int(action[1]), bool(action[2]), bool(action[3]), bool(action[4])
    if action in (None, "", "0", 0):
        return 0, 0, False, False, False
    s = str(action).upper()
    parts = [p for p in s.replace(",", "+").split("+") if p]
    mx, my = 0, 0
    jump = False
    dash = False
    grab = False
    for p in parts:
        if p == "J":
            jump = True
        elif p == "D":
            dash = True
        elif p == "G":
            grab = True
        elif p in ("N", "0", "IDLE"):
            continue
        else:
            for ch in p:
                if ch == "L":
                    mx = -1
                elif ch == "R":
                    mx = 1
                elif ch == "U":
                    my = -1
                elif ch == "V":  # down alias
                    my = 1
                elif ch == "D" and len(p) == 1:
                    dash = True
                elif ch == "S":  # down alias
                    my = 1
                elif ch == "B":  # down (bottom)
                    my = 1
    return mx, my, jump, dash, grab


def encode_action(mx: int, my: int, jump: bool, dash: bool, grab: bool) -> str:
    d = ""
    if mx < 0:
        d += "L"
    elif mx > 0:
        d += "R"
    if my < 0:
        d += "U"
    elif my > 0:
        d += "B"
    tokens: list[str] = []
    if d:
        tokens.append(d)
    if grab:
        tokens.append("G")
    if jump:
        tokens.append("J")
    if dash:
        tokens.append("D")
    return "+".join(tokens) if tokens else "0"


def _r(val: float) -> float:
    return round(val, 4)


def _find_char(grid: list[str], ch: str) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for r, row in enumerate(grid):
        for c, cell in enumerate(row):
            if cell == ch:
                out.append((c, r))
    return out


class CelesteMicroEnv(BaseEnv):
    game_id = "celeste_micro"
    tick_rate_hz = 60.0
    metric_label = "total_frames"
    higher_is_better = False

    def __init__(self) -> None:
        self.level_id = "summit-3rooms"
        self.seed = 0
        self.room_indices: list[int] = [0, 1, 2]
        self.room_pos = 0
        self.total_frames = 0
        self.room_frames = 0
        self.room_times: list[int] = []
        self.deaths = 0
        self.dashes_used = 0
        self.crystals_taken = 0
        self.done = False
        self.reached_summit = False

        # Player state
        self.x = 0.0
        self.y = 0.0
        self.vx = 0.0
        self.vy = 0.0
        self.facing = 1
        self.on_ground = False
        self.on_wall = 0  # -1 left wall, +1 right wall, 0 none
        self.dashes = 1
        self.dash_timer = 0
        self.dash_cd = 0
        self.dash_dx = 0.0
        self.dash_dy = 0.0
        self.stamina = MAX_STAMINA
        self.coyote = 0
        self.respawn_wait = 0
        self.crystal_timers: dict[str, int] = {}

        # Current room geometry
        self.grid: list[str] = []
        self.w = 0
        self.h = 0
        self.spawn_x = 0.0
        self.spawn_y = 0.0
        self.goal_x = 0.0
        self.goal_y = 0.0

    def _load_room(self, room_idx: int) -> None:
        room = ROOMS[room_idx]
        self.grid = list(room["grid"])
        self.h = len(self.grid)
        self.w = len(self.grid[0])
        spawns = _find_char(self.grid, "P")
        goals = _find_char(self.grid, "G")
        sx, sy = spawns[0]
        gx, gy = goals[0]
        self.spawn_x = sx * TILE + (TILE - PLAYER_W) / 2.0
        self.spawn_y = sy * TILE + (TILE - PLAYER_H)
        self.goal_x = gx * TILE + TILE / 2.0
        self.goal_y = gy * TILE + TILE / 2.0
        self.room_frames = 0
        self._respawn_player()

    def _respawn_player(self) -> None:
        self.x = self.spawn_x
        self.y = self.spawn_y
        self.vx = 0.0
        self.vy = 0.0
        self.facing = 1
        self.on_ground = False
        self.on_wall = 0
        self.dashes = 1
        self.dash_timer = 0
        self.dash_cd = 0
        self.dash_dx = 0.0
        self.dash_dy = 0.0
        self.stamina = MAX_STAMINA
        self.coyote = 0
        self.crystal_timers = {}

    def _tile_at(self, tx: int, ty: int) -> str:
        if tx < 0 or ty < 0 or tx >= self.w or ty >= self.h:
            return "#"
        return self.grid[ty][tx]

    def _solid_at(self, x: float, y: float) -> bool:
        x0 = int(math.floor(x / TILE))
        x1 = int(math.floor((x + PLAYER_W - 0.001) / TILE))
        y0 = int(math.floor(y / TILE))
        y1 = int(math.floor((y + PLAYER_H - 0.001) / TILE))
        for ty in range(y0, y1 + 1):
            for tx in range(x0, x1 + 1):
                if self._tile_at(tx, ty) == "#":
                    return True
        return False

    def _detect_wall(self) -> int:
        if self._solid_at(self.x + 1.0, self.y + 1.0):
            return 1
        if self._solid_at(self.x - 1.0, self.y + 1.0):
            return -1
        return 0

    def reset(self, seed: int = 0, level_id: str = "summit-3rooms") -> dict[str, Any]:
        self.seed = int(seed)
        self.level_id = level_id if level_id in LEVEL_SUITES else "summit-3rooms"
        self.room_indices = list(LEVEL_SUITES[self.level_id])
        self.room_pos = 0
        self.total_frames = 0
        self.room_times = []
        self.deaths = 0
        self.dashes_used = 0
        self.crystals_taken = 0
        self.done = False
        self.reached_summit = False
        self.respawn_wait = 0
        self._load_room(self.room_indices[0])
        return self.snapshot()

    def _move_and_collide(self, dx: float, dy: float) -> None:
        # Substep horizontal
        steps_x = max(1, int(math.ceil(abs(dx) / 2.0)))
        step_x = dx / steps_x
        for _ in range(steps_x):
            nx = self.x + step_x
            if not self._solid_at(nx, self.y):
                self.x = nx
            else:
                self.vx = 0.0
                if self.dash_timer > 0:
                    self.dash_dx = 0.0
                break

        # Substep vertical
        steps_y = max(1, int(math.ceil(abs(dy) / 2.0)))
        step_y = dy / steps_y
        hit_floor = False
        for _ in range(steps_y):
            ny = self.y + step_y
            if not self._solid_at(self.x, ny):
                self.y = ny
            else:
                if step_y > 0:
                    hit_floor = True
                self.vy = 0.0
                if self.dash_timer > 0:
                    self.dash_dy = 0.0
                break

        self.on_ground = hit_floor or self._solid_at(self.x, self.y + 0.5)
        self.on_wall = self._detect_wall()

    def _check_interactions(self) -> tuple[bool, bool]:
        """Returns (died, hit_goal)."""
        cx = self.x + PLAYER_W / 2.0
        cy = self.y + PLAYER_H / 2.0
        if self.y > self.h * TILE + 8.0:
            return True, False

        # Goal check
        if math.hypot(cx - self.goal_x, cy - self.goal_y) <= 13.0:
            return False, True

        # Check overlapping tiles with slightly forgiving hitboxes
        x0 = int(math.floor((self.x + 1.5) / TILE))
        x1 = int(math.floor((self.x + PLAYER_W - 1.5) / TILE))
        y0 = int(math.floor((self.y + 2.0) / TILE))
        y1 = int(math.floor((self.y + PLAYER_H - 1.0) / TILE))

        for ty in range(y0, y1 + 1):
            for tx in range(x0, x1 + 1):
                t = self._tile_at(tx, ty)
                if t == "^":
                    # Forgiving spike hitbox on bottom half of tile
                    spike_top = ty * TILE + 6.0
                    if self.y + PLAYER_H > spike_top:
                        return True, False
                elif t == "S":
                    if self.vy >= -1.0:
                        self.vy = SPRING_VY
                        self.dashes = 1
                        self.stamina = MAX_STAMINA
                        self.dash_timer = 0
                        self.on_ground = False
                elif t == "C":
                    key = f"{tx},{ty}"
                    if self.crystal_timers.get(key, 0) <= 0:
                        if self.dashes < 1 or self.stamina < MAX_STAMINA:
                            self.dashes = 1
                            self.stamina = MAX_STAMINA
                            self.crystal_timers[key] = 150
                            self.crystals_taken += 1
        return False, False

    def step(self, action: Any) -> tuple[dict[str, Any], float, bool, dict[str, Any]]:
        if self.done:
            return self.snapshot(), 0.0, True, self._info()

        self.total_frames += 1
        self.room_frames += 1

        if self.respawn_wait > 0:
            self.respawn_wait -= 1
            if self.respawn_wait == 0:
                self._respawn_player()
            if self.total_frames >= MAX_TOTAL_FRAMES:
                self.done = True
            return self.snapshot(), -1.0, self.done, self._info()

        # Tick crystal respawn timers
        for k in list(self.crystal_timers.keys()):
            self.crystal_timers[k] -= 1
            if self.crystal_timers[k] <= 0:
                del self.crystal_timers[k]

        mx, my, jump, dash, grab = parse_action(action)
        if mx != 0:
            self.facing = mx
        if self.dash_cd > 0:
            self.dash_cd -= 1

        if self.on_ground:
            self.coyote = COYOTE_TICKS
            if self.dash_timer <= 0:
                self.dashes = 1
            self.stamina = MAX_STAMINA
        elif self.coyote > 0:
            self.coyote -= 1

        # Dash initiation
        if dash and self.dashes > 0 and self.dash_cd == 0:
            dx = float(mx)
            dy = float(my)
            if dx == 0.0 and dy == 0.0:
                dx = float(self.facing)
            norm = math.hypot(dx, dy)
            self.dash_dx = (dx / norm) * DASH_SPEED
            self.dash_dy = (dy / norm) * DASH_SPEED
            self.vx = self.dash_dx
            self.vy = self.dash_dy
            self.dash_timer = DASH_TICKS
            self.dash_cd = DASH_COOLDOWN
            self.dashes -= 1
            self.dashes_used += 1
            self.on_ground = False

        if self.dash_timer > 0:
            self.dash_timer -= 1
            self.vx = self.dash_dx
            self.vy = self.dash_dy
            if self.dash_timer == 0:
                self.vx *= 0.62
                self.vy *= 0.55
        else:
            # Wall grab & climb
            climbing = grab and self.on_wall != 0 and self.stamina > 0.0
            if climbing:
                self.vx = 0.0
                if my < 0:
                    self.vy = CLIMB_UP_SPEED
                    self.stamina = max(0.0, self.stamina - CLIMB_COST_UP)
                elif my > 0:
                    self.vy = CLIMB_DOWN_SPEED
                    self.stamina = max(0.0, self.stamina - CLIMB_COST_HOLD * 0.5)
                else:
                    self.vy = 0.0
                    self.stamina = max(0.0, self.stamina - CLIMB_COST_HOLD)
            else:
                # Horizontal accel
                accel = ACCEL_GROUND if self.on_ground else ACCEL_AIR
                drag = DRAG_GROUND if self.on_ground else DRAG_AIR
                if mx != 0:
                    target = mx * MOVE_SPEED
                    if self.vx < target:
                        self.vx = min(target, self.vx + accel)
                    elif self.vx > target:
                        self.vx = max(target, self.vx - accel)
                else:
                    if abs(self.vx) <= drag:
                        self.vx = 0.0
                    else:
                        self.vx -= math.copysign(drag, self.vx)

                # Gravity & wall slide
                self.vy = min(MAX_FALL, self.vy + GRAVITY)
                if self.on_wall != 0 and mx == self.on_wall and self.vy > WALL_SLIDE_MAX:
                    self.vy = WALL_SLIDE_MAX

            # Jump / wall-jump
            if jump:
                if self.coyote > 0:
                    self.vy = JUMP_VY
                    self.coyote = 0
                    self.on_ground = False
                elif self.on_wall != 0:
                    self.vx = -self.on_wall * WALL_JUMP_VX
                    self.vy = WALL_JUMP_VY
                    self.facing = -self.on_wall
                    if self.stamina > 0:
                        self.stamina = max(0.0, self.stamina - 12.0)

        self._move_and_collide(self.vx, self.vy)

        # Round for bit-exact determinism
        self.x = _r(self.x)
        self.y = _r(self.y)
        self.vx = _r(self.vx)
        self.vy = _r(self.vy)
        self.stamina = _r(self.stamina)

        died, hit_goal = self._check_interactions()
        reward = -1.0
        if died:
            self.deaths += 1
            self.respawn_wait = RESPAWN_DELAY
            reward = -10.0
        elif hit_goal:
            self.room_times.append(self.room_frames)
            reward = 50.0
            self.room_pos += 1
            if self.room_pos >= len(self.room_indices):
                self.reached_summit = True
                self.done = True
            else:
                self._load_room(self.room_indices[self.room_pos])

        if self.total_frames >= MAX_TOTAL_FRAMES:
            self.done = True

        return self.snapshot(), reward, self.done, self._info()

    def _info(self) -> dict[str, Any]:
        return {
            "level_id": self.level_id,
            "room_pos": self.room_pos,
            "rooms_cleared": len(self.room_times),
            "total_rooms": len(self.room_indices),
            "room_times": list(self.room_times),
            "total_frames": self.total_frames,
            "deaths": self.deaths,
            "dashes_used": self.dashes_used,
            "crystals_taken": self.crystals_taken,
            "reached_summit": self.reached_summit,
        }

    def snapshot(self) -> dict[str, Any]:
        return {
            "room_pos": self.room_pos,
            "total_frames": self.total_frames,
            "room_frames": self.room_frames,
            "room_times": list(self.room_times),
            "deaths": self.deaths,
            "dashes_used": self.dashes_used,
            "crystals_taken": self.crystals_taken,
            "done": self.done,
            "reached_summit": self.reached_summit,
            "x": _r(self.x),
            "y": _r(self.y),
            "vx": _r(self.vx),
            "vy": _r(self.vy),
            "facing": self.facing,
            "on_ground": self.on_ground,
            "on_wall": self.on_wall,
            "dashes": self.dashes,
            "dash_timer": self.dash_timer,
            "dash_cd": self.dash_cd,
            "dash_dx": _r(self.dash_dx),
            "dash_dy": _r(self.dash_dy),
            "stamina": _r(self.stamina),
            "coyote": self.coyote,
            "respawn_wait": self.respawn_wait,
            "crystal_timers": dict(sorted(self.crystal_timers.items())),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        if snap["room_pos"] != self.room_pos and snap["room_pos"] < len(self.room_indices):
            self.room_pos = snap["room_pos"]
            self._load_room(self.room_indices[self.room_pos])
        else:
            self.room_pos = snap["room_pos"]
        self.total_frames = snap["total_frames"]
        self.room_frames = snap["room_frames"]
        self.room_times = list(snap["room_times"])
        self.deaths = snap["deaths"]
        self.dashes_used = snap["dashes_used"]
        self.crystals_taken = snap["crystals_taken"]
        self.done = snap["done"]
        self.reached_summit = snap["reached_summit"]
        self.x = snap["x"]
        self.y = snap["y"]
        self.vx = snap["vx"]
        self.vy = snap["vy"]
        self.facing = snap["facing"]
        self.on_ground = snap["on_ground"]
        self.on_wall = snap["on_wall"]
        self.dashes = snap["dashes"]
        self.dash_timer = snap["dash_timer"]
        self.dash_cd = snap["dash_cd"]
        self.dash_dx = snap["dash_dx"]
        self.dash_dy = snap["dash_dy"]
        self.stamina = snap["stamina"]
        self.coyote = snap["coyote"]
        self.respawn_wait = snap["respawn_wait"]
        self.crystal_timers = dict(snap["crystal_timers"])

    def score(self) -> float:
        if self.reached_summit:
            return float(self.total_frames)
        # Unfinished penalty so shorter failures never beat actual clears
        rem_rooms = len(self.room_indices) - len(self.room_times)
        dist = math.hypot(self.x - self.goal_x, self.y - self.goal_y)
        return float(MAX_TOTAL_FRAMES + rem_rooms * 500 + round(dist))


def run_walk_jump_baseline(
    level_id: str = "summit-3rooms", seed: int = 0
) -> tuple[list[str], dict[str, Any]]:
    """Simple baseline: walk right and jump periodically without air-dashes."""
    env = CelesteMicroEnv()
    env.reset(seed=seed, level_id=level_id)
    actions: list[str] = []
    for t in range(MAX_TOTAL_FRAMES):
        if env.done:
            break
        if env.on_wall == 1 and env.stamina > 10:
            act = "R+G+U" if (t % 12 != 0) else "L+J"
        elif env.on_ground and (t % 18 == 0):
            act = "R+J"
        else:
            act = "R"
        actions.append(act)
        env.step(act)
    return actions, {"policy": "walk_jump_no_dash_baseline"}


def _solve_single_room(room_idx: int, max_frames: int = 260) -> tuple[list[str], bool]:
    """Coarse-to-fine beam search over macro-actions (held for 3 ticks) for a room."""
    env = CelesteMicroEnv()
    env.reset(seed=0, level_id="room-1")
    env.room_indices = [room_idx]
    env.room_pos = 0
    env._load_room(room_idx)

    macro_actions = [
        "R",
        "L",
        "R+J",
        "L+J",
        "R+D",
        "L+D",
        "RU+D",
        "LU+D",
        "U+D",
        "R+G+U",
        "L+G+U",
        "R+J+D",
        "RU+J+D",
    ]
    step_k = 3
    beam_width = 85

    def state_key(e: CelesteMicroEnv) -> tuple[int, int, int, int, int]:
        return (
            int(e.x // 5),
            int(e.y // 5),
            int(e.vx // 1.2),
            int(e.vy // 1.2),
            1 if e.dashes > 0 else 0,
        )

    def heuristic(e: CelesteMicroEnv) -> float:
        d = math.hypot(e.x + PLAYER_W / 2 - e.goal_x, e.y + PLAYER_H / 2 - e.goal_y)
        return d + e.total_frames * 0.25 - (12.0 if e.dashes > 0 else 0.0) - e.crystals_taken * 18.0

    # Each beam entry: (heuristic, snap, action_list)
    start_snap = env.snapshot()
    beam: list[tuple[float, dict[str, Any], list[str]]] = [(heuristic(env), start_snap, [])]
    visited: dict[tuple[int, int, int, int, int], int] = {state_key(env): 0}

    for depth in range(max_frames // step_k):
        candidates: list[tuple[float, dict[str, Any], list[str]]] = []
        for _, snap, tape in beam:
            for act in macro_actions:
                # Filter useless dash actions when no dash available
                if "D" in act.split("+") and snap["dashes"] <= 0:
                    continue
                if act in ("R+G+U", "L+G+U") and snap["on_wall"] == 0:
                    continue
                if act in ("L+J", "R+J") and snap["coyote"] <= 0 and snap["on_wall"] == 0:
                    continue

                env.restore(snap)
                sub_actions: list[str] = []
                died = False
                prev_deaths = env.deaths
                for j in range(step_k):
                    # Only press jump/dash on first tick of macro to avoid wasteful re-triggers
                    tick_act = act if j == 0 else act.replace("+J", "").replace("+D", "")
                    if tick_act == "J" or tick_act == "D":
                        tick_act = "0"
                    env.step(tick_act)
                    sub_actions.append(tick_act)
                    if env.deaths > prev_deaths:
                        died = True
                        break
                    if env.reached_summit:
                        return tape + sub_actions, True
                if died:
                    continue
                k = state_key(env)
                t_now = env.total_frames
                if k in visited and visited[k] <= t_now:
                    continue
                visited[k] = t_now
                candidates.append((heuristic(env), env.snapshot(), tape + sub_actions))
        if not candidates:
            break
        candidates.sort(key=lambda item: item[0])
        # Keep diverse top candidates
        beam = candidates[:beam_width]

    # Fallback: return best partial tape
    if beam:
        return beam[0][2], False
    return ["R"] * 60, False


def run_tas_search_solver(
    level_id: str = "summit-3rooms", seed: int = 0
) -> tuple[list[str], dict[str, Any]]:
    """Room-by-room beam search TAS solver using jumps, air-dashes, wall-climb & crystals."""
    room_indices = LEVEL_SUITES.get(level_id, [0, 1, 2])
    full_tape: list[str] = []
    solved_rooms = 0
    for ridx in room_indices:
        tape, ok = _solve_single_room(ridx, max_frames=280)
        full_tape.extend(tape)
        if ok:
            solved_rooms += 1
    return full_tape, {
        "policy": "beam_search_tas_solver",
        "solved_rooms": solved_rooms,
        "total_rooms": len(room_indices),
    }


__all__ = [
    "CelesteMicroEnv",
    "ROOMS",
    "LEVEL_SUITES",
    "run_walk_jump_baseline",
    "run_tas_search_solver",
]
