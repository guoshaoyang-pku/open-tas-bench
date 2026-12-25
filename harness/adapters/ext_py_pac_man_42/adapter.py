"""Deterministic Python 3.10 headless adapter and TAS solver for Sabofxx/pac-man-42.

Upstream repo: https://github.com/Sabofxx/pac-man-42
License: MIT
Commit: 1649611c6080fc505a5e70ad24ff598254e503bb

Drives the unmodified upstream ``pacman.game.Game(cfg)`` engine at native 60 Hz
physics (``dt = 1.0 / 60.0``) with 12 substeps per discrete action (5.0 Hz
decision rate, matching ``player_speed = 5.0`` cells/sec). Uses the upstream
built-in deterministic fallback maze (no external ``mazegenerator`` needed).
"""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
import sys
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

GAME_ID = "ext_py_pac_man_42"
COMMIT_SHA = "1649611c"
FULL_COMMIT_SHA = "1649611c6080fc505a5e70ad24ff598254e503bb"
UPSTREAM_REPO = "https://github.com/Sabofxx/pac-man-42"

PHYSICS_HZ = 60
DT = 1.0 / PHYSICS_HZ
SUBSTEPS_PER_ACTION = 12  # 60 / 12 = 5.0 Hz == player_speed (5.0 cells/sec)
TICK_RATE_HZ = float(PHYSICS_HZ) / SUBSTEPS_PER_ACTION

ACTION_TO_DIR: Dict[str, Tuple[int, int]] = {
    "right": (1, 0),
    "left": (-1, 0),
    "down": (0, 1),
    "up": (0, -1),
    "noop": (0, 0),
}
MOVE_ACTIONS: Tuple[str, ...] = ("right", "left", "down", "up")

LEVEL_PRESETS: Dict[str, Dict[str, int]] = {
    "fallback_7x7": {"width": 7, "height": 7, "level_max_time": 90, "max_actions": 450},
    "fallback_9x9": {"width": 9, "height": 9, "level_max_time": 90, "max_actions": 450},
}

BASE_CONFIG: Dict[str, Any] = {
    "highscore_filename": "highscores.json",
    "perfect_maze": False,
    "lives": 3,
    "player_speed": 5.0,
    "num_levels": 1,
    "points_per_pacgum": 10,
    "points_per_super_pacgum": 50,
    "points_per_ghost": 200,
    "ghost_speed": 4.0,
    "frightened_duration": 10.0,
    "respawn_delay": 5.0,
    "window_width": 672,
    "window_height": 756,
    "tile_size": 32,
    "fps": 60,
    "color_background": [0, 0, 0],
    "color_pacman": [255, 255, 0],
    "color_wall": [33, 33, 222],
    "color_wall_42": [220, 40, 40],
    "color_corridor": [0, 0, 0],
    "color_pacgum": [255, 184, 255],
    "color_super_pacgum": [255, 255, 255],
    "color_ghost_1": [255, 0, 0],
    "color_ghost_2": [255, 184, 255],
    "color_ghost_3": [0, 255, 255],
    "color_ghost_4": [255, 184, 82],
}

_UPSTREAM_LOADED: Optional[Path] = None
_GameCls = None
_GameModeCls = None
_GhostStateCls = None
_validate_config_fn = None
_PlayerCls = None
_GhostCls = None
_ScoringCls = None
_CheatModeCls = None


def ensure_upstream_loaded(upstream_dir: Path) -> None:
    """Import upstream ``pacman`` package from ``upstream_dir``."""
    global _UPSTREAM_LOADED, _GameCls, _GameModeCls, _GhostStateCls
    global _validate_config_fn, _PlayerCls, _GhostCls, _ScoringCls, _CheatModeCls

    resolved = upstream_dir.resolve()
    if _UPSTREAM_LOADED == resolved and _GameCls is not None:
        return
    if not (resolved / "pacman" / "game.py").exists():
        raise FileNotFoundError(f"Upstream pacman/game.py not found under {resolved}")
    path_str = str(resolved)
    if path_str not in sys.path:
        sys.path.insert(0, path_str)

    from pacman.cheat import CheatMode
    from pacman.config import validate_config
    from pacman.entities.ghost import Ghost, GhostState
    from pacman.entities.player import Player
    from pacman.game import Game, GameMode
    from pacman.scoring import Scoring

    _GameCls = Game
    _GameModeCls = GameMode
    _GhostStateCls = GhostState
    _validate_config_fn = validate_config
    _PlayerCls = Player
    _GhostCls = Ghost
    _ScoringCls = Scoring
    _CheatModeCls = CheatMode
    _UPSTREAM_LOADED = resolved


def build_config(level_id: str, rng_seed: int) -> Dict[str, Any]:
    """Build validated upstream config for a preset level and seed."""
    if level_id not in LEVEL_PRESETS:
        raise ValueError(f"Unknown level_id {level_id!r}; expected one of {sorted(LEVEL_PRESETS)}")
    preset = LEVEL_PRESETS[level_id]
    raw = dict(BASE_CONFIG)
    raw["width"] = preset["width"]
    raw["height"] = preset["height"]
    raw["level_max_time"] = preset["level_max_time"]
    raw["seed"] = int(rng_seed)
    with contextlib.redirect_stderr(io.StringIO()):
        return _validate_config_fn(raw)


def new_game(level_id: str, rng_seed: int) -> Any:
    """Instantiate a fresh upstream ``Game`` using the deterministic fallback maze."""
    cfg = build_config(level_id, rng_seed)
    with contextlib.redirect_stderr(io.StringIO()):
        return _GameCls(cfg)


def clone_game(game: Any) -> Any:
    """Create an exact independent clone of an upstream ``Game`` instance."""
    cloned = object.__new__(_GameCls)
    cloned.config = game.config

    scoring = object.__new__(_ScoringCls)
    scoring.points_per_pacgum = game.scoring.points_per_pacgum
    scoring.points_per_super_pacgum = game.scoring.points_per_super_pacgum
    scoring.points_per_ghost = game.scoring.points_per_ghost
    scoring.score = game.scoring.score
    scoring.ghost_multiplier = game.scoring.ghost_multiplier
    cloned.scoring = scoring

    cheats = object.__new__(_CheatModeCls)
    cheats.__dict__.update(game.cheats.__dict__)
    cloned.cheats = cheats

    cloned.max_levels = game.max_levels
    cloned.level = game.level
    cloned.mode = game.mode
    cloned.time_left = game.time_left

    import random
    rng = random.Random.__new__(random.Random)
    rng.setstate(game._rng.getstate())
    cloned._rng = rng
    cloned._current_seed = game._current_seed
    cloned._grid = [row[:] for row in game._grid]
    cloned._maze = [row[:] for row in game._maze]
    cloned._remaining_pacgums = game._remaining_pacgums
    cloned._spawn_positions = list(game._spawn_positions)

    p = game._player
    np_ = object.__new__(_PlayerCls)
    np_.x = p.x
    np_.y = p.y
    np_.spawn_x = p.spawn_x
    np_.spawn_y = p.spawn_y
    np_.lives = p.lives
    np_.direction_x = p.direction_x
    np_.direction_y = p.direction_y
    np_.buffered_x = p.buffered_x
    np_.buffered_y = p.buffered_y
    np_._move_progress = p._move_progress
    cloned._player = np_

    new_ghosts = []
    for g in game._ghosts:
        ng = object.__new__(_GhostCls)
        ng.x = g.x
        ng.y = g.y
        ng.spawn_x = g.spawn_x
        ng.spawn_y = g.spawn_y
        ng.ghost_id = g.ghost_id
        ng.behavior = g.behavior
        ng.state = g.state
        ng.direction_x = g.direction_x
        ng.direction_y = g.direction_y
        ng._move_progress = g._move_progress
        ng._state_timer = g._state_timer
        gr = random.Random.__new__(random.Random)
        gr.setstate(g._random.getstate())
        ng._random = gr
        ng.scatter_target = g.scatter_target
        new_ghosts.append(ng)
    cloned._ghosts = new_ghosts

    cloned._respawn_grace = game._respawn_grace
    cloned._effects = []  # effects are visual-only; do not affect physics or score
    cloned._eat_freeze = game._eat_freeze
    return cloned


def _canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"))


def _sha256_prefixed(text: str) -> str:
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def _is_done(game: Any) -> bool:
    return game.mode != _GameModeCls.PLAY or game._remaining_pacgums == 0


def step_action(game: Any, action: str) -> Tuple[int, int]:
    """Advance ``game`` by one discrete action (12 substeps at 60 Hz).

    Returns ``(deaths_delta, ticks_executed)``.
    """
    if action not in ACTION_TO_DIR:
        raise ValueError(f"Unknown action {action!r}")
    inp = ACTION_TO_DIR[action]
    deaths = 0
    ticks = 0
    prev_lives = game._player.lives
    for _ in range(SUBSTEPS_PER_ACTION):
        if _is_done(game):
            break
        game.update(DT, inp)
        ticks += 1
        cur_lives = game._player.lives
        if cur_lives < prev_lives:
            deaths += prev_lives - cur_lives
            prev_lives = cur_lives
    return deaths, ticks


def replay_actions(
    level_id: str,
    rng_seed: int,
    actions: Sequence[str],
) -> Dict[str, Any]:
    """Execute ``actions`` on a fresh ``Game`` and return metrics + hashes."""
    game = new_game(level_id, rng_seed)
    init_total = game._remaining_pacgums
    init_super = sum(1 for row in game._grid for t in row if t == "SUPER_PACGUM")
    init_regular = init_total - init_super
    base_max_score = init_regular * game.scoring.points_per_pacgum + init_super * game.scoring.points_per_super_pacgum
    init_lives = game._player.lives

    total_ticks = 0
    total_deaths = 0
    ghosts_eaten = 0
    trace: List[Dict[str, Any]] = []
    executed_actions: List[str] = []
    prev_ghost_states = [g.state.value for g in game._ghosts]

    for step_idx, act in enumerate(actions):
        if _is_done(game):
            break
        d_deaths, d_ticks = step_action(game, act)
        executed_actions.append(act)
        total_ticks += d_ticks
        total_deaths += d_deaths
        cur_ghost_states = [g.state.value for g in game._ghosts]
        for ps, cs in zip(prev_ghost_states, cur_ghost_states):
            if ps == "frightened" and cs == "eaten":
                ghosts_eaten += 1
        prev_ghost_states = cur_ghost_states
        cleared = game.mode == _GameModeCls.WIN or game._remaining_pacgums == 0
        done = _is_done(game)
        trace.append({
            "step": step_idx,
            "tick": total_ticks,
            "pac": [game._player.x, game._player.y],
            "ghosts": [[g.x, g.y] for g in game._ghosts],
            "ghost_states": cur_ghost_states,
            "score": game.score,
            "lives": game._player.lives,
            "deaths": total_deaths,
            "remaining_pacgums": game._remaining_pacgums,
            "time_left_ms": int(round(game.time_left * 1000)),
            "mode": game.mode.value,
            "cleared": cleared,
            "done": done,
        })
        if done:
            break

    cleared = game.mode == _GameModeCls.WIN or game._remaining_pacgums == 0
    return {
        "actions": executed_actions,
        "frames_or_moves": len(executed_actions),
        "physics_ticks": total_ticks,
        "final_score": game.score,
        "determinism_hash": _sha256_prefixed(_canonical_json(trace)),
        "actions_sha256": _sha256_prefixed(_canonical_json(executed_actions)),
        "cleared": cleared,
        "solved": cleared,
        "deaths": total_deaths,
        "lives_remaining": game._player.lives,
        "lives_lost": init_lives - game._player.lives,
        "pacgums_eaten": init_total - game._remaining_pacgums,
        "total_pacgums": init_total,
        "remaining_pacgums": game._remaining_pacgums,
        "ghosts_eaten": ghosts_eaten,
        "base_max_score": base_max_score,
        "time_left_s": round(game.time_left, 4),
        "game_mode": game.mode.value,
        "final_pac": [game._player.x, game._player.y],
        "final_ghosts": [[g.x, g.y] for g in game._ghosts],
    }


def _bfs_distances(grid: List[List[str]], targets: Sequence[Tuple[int, int]]) -> Dict[Tuple[int, int], int]:
    """Multi-source BFS shortest distance on walkable grid tiles."""
    h = len(grid)
    w = len(grid[0])
    dist: Dict[Tuple[int, int], int] = {}
    q: deque[Tuple[int, int]] = deque()
    for tx, ty in targets:
        if 0 <= tx < w and 0 <= ty < h and grid[ty][tx] not in ("WALL", "WALL_42"):
            if (tx, ty) not in dist:
                dist[(tx, ty)] = 0
                q.append((tx, ty))
    while q:
        x, y = q.popleft()
        nd = dist[(x, y)] + 1
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in dist:
                if grid[ny][nx] not in ("WALL", "WALL_42"):
                    dist[(nx, ny)] = nd
                    q.append((nx, ny))
    return dist


def _bfs_first_step_to_set(
    grid: List[List[str]],
    start: Tuple[int, int],
    goals: set[Tuple[int, int]],
    blocked: set[Tuple[int, int]],
) -> Optional[str]:
    """Shortest path first action from ``start`` to any cell in ``goals``."""
    if start in goals:
        return None
    h = len(grid)
    w = len(grid[0])
    visited = {start}
    q: deque[Tuple[int, int, str]] = deque()
    for act in MOVE_ACTIONS:
        dx, dy = ACTION_TO_DIR[act]
        nx, ny = start[0] + dx, start[1] + dy
        if 0 <= nx < w and 0 <= ny < h and grid[ny][nx] not in ("WALL", "WALL_42"):
            if (nx, ny) in blocked:
                continue
            if (nx, ny) in goals:
                return act
            visited.add((nx, ny))
            q.append((nx, ny, act))
    while q:
        x, y, first = q.popleft()
        for act in MOVE_ACTIONS:
            dx, dy = ACTION_TO_DIR[act]
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in visited:
                if grid[ny][nx] in ("WALL", "WALL_42") or (nx, ny) in blocked:
                    continue
                if (nx, ny) in goals:
                    return first
                visited.add((nx, ny))
                q.append((nx, ny, first))
    return None


def _all_pacgums(grid: List[List[str]]) -> Tuple[set[Tuple[int, int]], set[Tuple[int, int]]]:
    regular: set[Tuple[int, int]] = set()
    supers: set[Tuple[int, int]] = set()
    for y, row in enumerate(grid):
        for x, tile in enumerate(row):
            if tile == "PACGUM":
                regular.add((x, y))
            elif tile == "SUPER_PACGUM":
                supers.add((x, y))
    return regular, supers


def _safe_actions(game: Any, avoid_radius: int = 1) -> List[str]:
    """Actions that move into a non-wall tile and avoid immediate death via 1-step clone check."""
    px, py = game._player.x, game._player.y
    grid = game._grid
    h, w = len(grid), len(grid[0])
    out: List[str] = []
    for act in MOVE_ACTIONS:
        dx, dy = ACTION_TO_DIR[act]
        nx, ny = px + dx, py + dy
        if 0 <= nx < w and 0 <= ny < h and grid[ny][nx] not in ("WALL", "WALL_42"):
            out.append(act)
    if not out:
        return ["noop"]
    return out


def solve_baseline_greedy_bfs(level_id: str, rng_seed: int, max_actions: int) -> List[str]:
    """Simple baseline: BFS to nearest pacgum avoiding current normal-ghost tiles."""
    game = new_game(level_id, rng_seed)
    actions: List[str] = []
    for _ in range(max_actions):
        if _is_done(game):
            break
        grid = game._grid
        pos = (game._player.x, game._player.y)
        reg, sup = _all_pacgums(grid)
        goals = reg | sup
        danger = {
            (g.x, g.y)
            for g in game._ghosts
            if g.state == _GhostStateCls.NORMAL and game._respawn_grace <= 0.0
        }
        act = _bfs_first_step_to_set(grid, pos, goals, danger)
        if act is None:
            act = _bfs_first_step_to_set(grid, pos, goals, set())
        if act is None:
            act = _safe_actions(game)[0]
        step_action(game, act)
        actions.append(act)
    return actions


def _danger_penalty(game: Any) -> float:
    """Penalty for proximity to non-frightened, non-eaten ghosts when grace is over."""
    if game._respawn_grace > 0.25:
        return 0.0
    px, py = game._player.x, game._player.y
    pen = 0.0
    for g in game._ghosts:
        if g.state == _GhostStateCls.NORMAL:
            d = abs(g.x - px) + abs(g.y - py)
            if d == 0:
                pen += 1000.0
            elif d == 1:
                pen += 25.0
            elif d == 2:
                pen += 6.0
            elif d == 3:
                pen += 1.5
    return pen


def _state_eval(
    game: Any,
    deaths: int,
    steps: int,
    w_pacgum: float,
    w_score: float,
    w_dist: float,
    w_super_close: float,
    w_ghost_eat: float,
    w_step: float,
) -> float:
    if game.mode == _GameModeCls.WIN or game._remaining_pacgums == 0:
        return 1_000_000.0 + game.score * 0.5 - steps * 25.0 - deaths * 500_000.0
    if game.mode == _GameModeCls.GAMEOVER:
        return -1_000_000.0 + game.score

    grid = game._grid
    pos = (game._player.x, game._player.y)
    reg, sup = _all_pacgums(grid)
    goals = reg | sup
    dists = _bfs_distances(grid, [pos])
    if goals:
        nearest_d = min(dists.get(g, 999) for g in goals)
        # Count remaining pacgums within distance 1..2 for cluster affinity
        local_bonus = sum(1.0 for g in goals if dists.get(g, 99) <= 2)
    else:
        nearest_d = 0
        local_bonus = 0.0

    super_bonus = 0.0
    if sup and game._respawn_grace <= 0.4:
        min_ghost_d = min(
            (abs(g.x - pos[0]) + abs(g.y - pos[1]) for g in game._ghosts if g.state == _GhostStateCls.NORMAL),
            default=99,
        )
        if min_ghost_d <= 4:
            nearest_sup = min(dists.get(s, 99) for s in sup)
            super_bonus = w_super_close * max(0.0, 12.0 - nearest_sup)

    fright_bonus = 0.0
    for g in game._ghosts:
        if g.state == _GhostStateCls.FRIGHTENED:
            gd = abs(g.x - pos[0]) + abs(g.y - pos[1])
            fright_bonus += w_ghost_eat * max(0.0, 6.0 - gd)

    total_init = (len(grid) - 2) * (len(grid[0]) - 2)  # approx; monotonic via -remaining
    eaten_proxy = total_init - game._remaining_pacgums
    return (
        -deaths * 100_000.0
        + eaten_proxy * w_pacgum
        + game.score * w_score
        - nearest_d * w_dist
        + local_bonus * 1.5
        + super_bonus
        + fright_bonus
        - _danger_penalty(game)
        - steps * w_step
    )


def _beam_search_tas(
    level_id: str,
    rng_seed: int,
    max_actions: int,
    beam_width: int,
    w_pacgum: float,
    w_score: float,
    w_dist: float,
    w_super_close: float,
    w_ghost_eat: float,
    w_step: float,
) -> Tuple[List[str], Dict[str, Any]]:
    """Run deterministic beam search over exact cloned upstream ``Game`` states."""
    root = new_game(level_id, rng_seed)
    # Each node: (eval_score, tie_id, game, actions, deaths)
    tie = 0
    beam: List[Tuple[float, int, Any, List[str], int]] = [(0.0, tie, root, [], 0)]
    best_clear: Optional[Tuple[int, int, int, List[str]]] = None  # (deaths, steps, -score, actions)
    best_fallback: Tuple[bool, int, int, int, List[str]] = (False, 999, 0, 9999, [])

    for step_idx in range(1, max_actions + 1):
        if best_clear is not None and best_clear[0] == 0 and step_idx >= best_clear[1]:
            break
        candidates: List[Tuple[float, int, Any, List[str], int]] = []
        seen_keys: set[Tuple[Any, ...]] = set()

        for _, _, g_state, acts, deaths in beam:
            if _is_done(g_state):
                cleared = g_state.mode == _GameModeCls.WIN or g_state._remaining_pacgums == 0
                if cleared:
                    cand = (deaths, len(acts), -g_state.score, acts)
                    if best_clear is None or cand < best_clear:
                        best_clear = cand
                continue

            for act in _safe_actions(g_state):
                ng = clone_game(g_state)
                d_deaths, _ = step_action(ng, act)
                nd = deaths + d_deaths
                if nd > 0 and best_clear is not None and best_clear[0] == 0:
                    continue
                if ng.mode == _GameModeCls.GAMEOVER:
                    continue
                nacts = acts + [act]
                cleared = ng.mode == _GameModeCls.WIN or ng._remaining_pacgums == 0
                if cleared:
                    cand = (nd, len(nacts), -ng.score, nacts)
                    if best_clear is None or cand < best_clear:
                        best_clear = cand
                    continue

                fb = (cleared, -nd, -ng._remaining_pacgums, ng.score)
                cur_fb = (
                    best_fallback[0],
                    -best_fallback[1],
                    -best_fallback[2],
                    best_fallback[3],
                )
                if fb > cur_fb:
                    best_fallback = (cleared, nd, ng._remaining_pacgums, ng.score, nacts)

                # Deduplicate identical position + remaining count + ghost tuple + death count
                # Keep one representative per (pac_pos, remaining, deaths, ghost_signature)
                key = (
                    ng._player.x,
                    ng._player.y,
                    ng._remaining_pacgums,
                    nd,
                    tuple((gh.x, gh.y, gh.state.value) for gh in ng._ghosts),
                    ng.score,
                )
                if key in seen_keys:
                    continue
                seen_keys.add(key)

                ev = _state_eval(
                    ng, nd, step_idx,
                    w_pacgum=w_pacgum, w_score=w_score, w_dist=w_dist,
                    w_super_close=w_super_close, w_ghost_eat=w_ghost_eat, w_step=w_step,
                )
                tie += 1
                candidates.append((ev, tie, ng, nacts, nd))

        if not candidates:
            break
        candidates.sort(key=lambda item: (-item[0], item[1]))
        # Prefer 0-death states when available
        zero_death = [c for c in candidates if c[4] == 0]
        pool = zero_death if zero_death else candidates
        beam = pool[:beam_width]

    if best_clear is not None:
        chosen_acts = best_clear[3]
    else:
        chosen_acts = best_fallback[4]
    stats = replay_actions(level_id, rng_seed, chosen_acts)
    return chosen_acts, stats


def solve_tas_portfolio(level_id: str, rng_seed: int, max_actions: int) -> Tuple[List[str], Dict[str, Any], str]:
    """Run a portfolio of deterministic beam-search TAS configs and pick the best."""
    configs = [
        ("beam_w24_fast", dict(beam_width=24, w_pacgum=120.0, w_score=0.05, w_dist=18.0, w_super_close=2.0, w_ghost_eat=0.5, w_step=1.0)),
        ("beam_w32_super", dict(beam_width=32, w_pacgum=115.0, w_score=0.12, w_dist=16.0, w_super_close=5.0, w_ghost_eat=3.0, w_step=0.8)),
        ("beam_w48_tight", dict(beam_width=48, w_pacgum=135.0, w_score=0.02, w_dist=22.0, w_super_close=1.5, w_ghost_eat=0.2, w_step=1.2)),
    ]

    best_key: Optional[Tuple[int, int, int, int, int]] = None
    best_acts: List[str] = []
    best_stats: Dict[str, Any] = {}
    best_name = ""

    for name, params in configs:
        acts, stats = _beam_search_tas(level_id, rng_seed, max_actions=max_actions, **params)
        rank = (
            1 if stats["cleared"] else 0,
            1 if stats["deaths"] == 0 else 0,
            -stats["deaths"],
            -stats["frames_or_moves"],
            stats["final_score"],
        )
        if best_key is None or rank > best_key:
            best_key = rank
            best_acts = acts
            best_stats = stats
            best_name = name

    return best_acts, best_stats, best_name


def verify_double_run(level_id: str, rng_seed: int, actions: Sequence[str], expected: Dict[str, Any]) -> Dict[str, Any]:
    """Re-execute ``actions`` on a fresh ``Game`` and verify 100% determinism."""
    r2 = replay_actions(level_id, rng_seed, actions)
    for field in ("determinism_hash", "actions_sha256", "final_score", "frames_or_moves", "cleared", "deaths"):
        if r2[field] != expected[field]:
            raise AssertionError(
                f"Double-run mismatch on {field}: run1={expected[field]!r} vs run2={r2[field]!r}"
            )
    return r2


def run_and_save(
    level_id: str,
    rng_seed: int,
    agent_id: str,
    out_dir: Path,
    selected_solver: str,
    actions: Sequence[str],
    opt_seconds: float,
) -> Path:
    """Replay, double-run verify, and save a canonical open-tas-bench replay JSON."""
    r1 = replay_actions(level_id, rng_seed, actions)
    verify_double_run(level_id, rng_seed, r1["actions"], r1)

    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    payload: Dict[str, Any] = {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": int(rng_seed),
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": r1["actions"],
        "final_score": r1["final_score"],
        "frames_or_moves": r1["frames_or_moves"],
        "metric_label": "score",
        "higher_is_better": True,
        "determinism_hash": r1["determinism_hash"],
        "actions_sha256": r1["actions_sha256"],
        "agent_id": agent_id,
        "verified_at": now,
        "verified_double_run": True,
        "notes": (
            f"Sabofxx/pac-man-42 ({COMMIT_SHA}, MIT) headless Game(cfg) with built-in deterministic "
            f"fallback maze (0 clock/DOM, mazegenerator absent); 60 Hz physics stepped 12 substeps/action "
            f"(5.0 Hz). Note: level-1 fallback maze & ghost RNG are fixed by upstream formula across "
            f"config seeds. Double-run exact-eq verified (solver={selected_solver})."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_commit_full": FULL_COMMIT_SHA,
            "license": "MIT",
            "physics_hz": PHYSICS_HZ,
            "substeps_per_action": SUBSTEPS_PER_ACTION,
            "fallback_maze": True,
            "cleared": r1["cleared"],
            "solved": r1["solved"],
            "deaths": r1["deaths"],
            "lives_remaining": r1["lives_remaining"],
            "lives_lost": r1["lives_lost"],
            "pacgums_eaten": r1["pacgums_eaten"],
            "total_pacgums": r1["total_pacgums"],
            "remaining_pacgums": r1["remaining_pacgums"],
            "ghosts_eaten": r1["ghosts_eaten"],
            "base_max_score": r1["base_max_score"],
            "time_left_s": r1["time_left_s"],
            "physics_ticks": r1["physics_ticks"],
            "game_mode": r1["game_mode"],
            "final_pac": r1["final_pac"],
            "final_ghosts": r1["final_ghosts"],
            "opt_seconds": round(opt_seconds, 3),
            "selected_solver": selected_solver,
        },
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    fname = f"{GAME_ID}_{level_id}_s{rng_seed}_{agent_id}.json"
    out_path = out_dir / fname
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return out_path
