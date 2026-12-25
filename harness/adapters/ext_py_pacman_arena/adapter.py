"""Deterministic Python harness & TAS solvers for hakan-gecili/pacman-arena (MIT, 93ab708d)."""
from __future__ import annotations

import hashlib
import json
import sys
import time
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_pacman_arena"
COMMIT_SHA = "93ab708d"
LEVEL_ID = "arena_19x15"
TICK_RATE_HZ = 1.0  # turn-based step engine
DEFAULT_MAX_STEPS = 600


def ensure_pacman_arena(repo_path: str | Path) -> None:
    p = str(Path(repo_path).resolve())
    if p not in sys.path:
        sys.path.insert(0, p)


def _sha256_canonical(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def compute_actions_sha256(actions: list[str]) -> str:
    return _sha256_canonical(actions)


def _state_snapshot(g: Any) -> dict[str, Any]:
    return {
        "step": g.steps,
        "tick": g.tick,
        "pac": [g.pac[0], g.pac[1]],
        "ghosts": [[gx, gy] for gx, gy in g.ghosts],
        "score": g.score,
        "lives": g.lives,
        "lives_lost": g.lives_lost,
        "pellets_eaten": g.pellets_eaten,
        "cleared": bool(g.cleared),
        "done": bool(g.done),
    }


def clone_game(g: Any, GameCls: Any) -> Any:
    c = GameCls(seed=g.seed)
    c.rng.setstate(g.rng.getstate())
    c.pac = g.pac
    c.ghosts = list(g.ghosts)
    c.ghost_headings = list(g.ghost_headings)
    c.ghost_prev = list(g.ghost_prev)
    c.pellets = set(g.pellets)
    c.last_move = g.last_move
    c.score = g.score
    c.lives = g.lives
    c.tick = g.tick
    c.steps = g.steps
    c.lives_lost = g.lives_lost
    c.pellets_eaten = g.pellets_eaten
    c.cleared = g.cleared
    return c


def replay_actions(seed: int, actions: list[str], repo_path: str | Path) -> dict[str, Any]:
    ensure_pacman_arena(repo_path)
    from pacman_arena.game import Game, PELLETS_START

    g = Game(seed=seed)
    trace: list[dict[str, Any]] = [_state_snapshot(g)]
    for d in actions:
        if g.done:
            break
        g.advance(d)
        trace.append(_state_snapshot(g))
    total_pellets = len(PELLETS_START)
    return {
        "seed": seed,
        "actions_executed": g.steps,
        "score": g.score,
        "max_score": total_pellets * 10,
        "pellets_eaten": g.pellets_eaten,
        "total_pellets": total_pellets,
        "lives": g.lives,
        "lives_lost": g.lives_lost,
        "cleared": bool(g.cleared),
        "done": bool(g.done),
        "determinism_hash": _sha256_canonical(trace),
        "actions_sha256": compute_actions_sha256(actions),
        "final_state": trace[-1],
    }


def verify_double_run(
    seed: int, actions: list[str], repo_path: str | Path
) -> tuple[bool, dict[str, Any], dict[str, Any]]:
    r1 = replay_actions(seed, actions, repo_path)
    r2 = replay_actions(seed, actions, repo_path)
    ok = (
        r1["determinism_hash"] == r2["determinism_hash"]
        and r1["actions_sha256"] == r2["actions_sha256"]
        and r1["score"] == r2["score"]
        and r1["actions_executed"] == r2["actions_executed"]
        and r1["lives_lost"] == r2["lives_lost"]
        and r1["cleared"] == r2["cleared"]
    )
    return ok, r1, r2


class MazeCache:
    """Precomputed all-pairs shortest distances and BFS next-hop helpers."""

    def __init__(self, repo_path: str | Path) -> None:
        ensure_pacman_arena(repo_path)
        from pacman_arena.game import DIRS, OPEN, distance_map, legal, step

        self.DIRS = DIRS
        self.OPEN = OPEN
        self.legal = legal
        self.step = step
        self.dist: dict[tuple[int, int], dict[tuple[int, int], int]] = {
            cell: distance_map(cell) for cell in OPEN
        }
        self.deg: dict[tuple[int, int], int] = {cell: len(legal(cell)) for cell in OPEN}

    def d(self, a: tuple[int, int], b: tuple[int, int]) -> int:
        return self.dist[a][b]

    def bfs_path_avoid(
        self,
        src: tuple[int, int],
        targets: set[tuple[int, int]],
        blocked: set[tuple[int, int]],
    ) -> list[str] | None:
        if src in targets:
            return []
        q: deque[tuple[int, int]] = deque([src])
        parent: dict[tuple[int, int], tuple[tuple[int, int], str] | None] = {src: None}
        while q:
            u = q.popleft()
            for dname in self.legal(u):
                v = self.step(u, dname)
                if v in parent or (v in blocked and v not in targets):
                    continue
                parent[v] = (u, dname)
                if v in targets:
                    path: list[str] = []
                    cur = v
                    while parent[cur] is not None:
                        prev, mv = parent[cur]  # type: ignore[misc]
                        path.append(mv)
                        cur = prev
                    path.reverse()
                    return path
                q.append(v)
        return None


def solve_baseline_greedy(
    seed: int, repo_path: str | Path, max_steps: int = DEFAULT_MAX_STEPS
) -> tuple[list[str], float]:
    """Upstream greedy heuristic baseline (paths.candidate_options depth=4)."""
    ensure_pacman_arena(repo_path)
    from pacman_arena.game import Game
    from pacman_arena.paths import candidate_options

    t0 = time.perf_counter()
    g = Game(seed=seed)
    actions: list[str] = []
    for _ in range(max_steps):
        if g.done:
            break
        opts = candidate_options(g, depth=4)
        best = max(opts, key=lambda o: o.value)
        actions.append(best.direction)
        g.advance(best.direction)
    return actions, time.perf_counter() - t0


def _ghost_danger(
    cache: MazeCache, cell: tuple[int, int], ghosts: list[tuple[int, int]], next_tick: int
) -> int:
    ghost_moves_now = next_tick % 2 == 0
    best = 999
    for gx, gy in ghosts:
        dist = cache.d((gx, gy), cell)
        eff = dist - (1 if ghost_moves_now else 0)
        if eff < best:
            best = eff
    return best


def solve_tas_bfs_evade(
    seed: int, repo_path: str | Path, max_steps: int = DEFAULT_MAX_STEPS
) -> tuple[list[str], float]:
    """Pure BFS pellet-routing + ghost-evasion solver (no RNG peeking)."""
    ensure_pacman_arena(repo_path)
    from pacman_arena.game import Game

    t0 = time.perf_counter()
    cache = MazeCache(repo_path)
    g = Game(seed=seed)
    actions: list[str] = []

    for _ in range(max_steps):
        if g.done:
            break
        next_tick = g.tick + 1
        hard_blocked: set[tuple[int, int]] = set(g.ghosts)
        if next_tick % 2 == 0:
            for gh in g.ghosts:
                for dname in cache.legal(gh):
                    hard_blocked.add(cache.step(gh, dname))

        path = cache.bfs_path_avoid(g.pac, g.pellets, hard_blocked)
        if path:
            mv = path[0]
            nxt = cache.step(g.pac, mv)
            if nxt in g.ghosts:
                safe_moves = [
                    d for d in cache.legal(g.pac) if cache.step(g.pac, d) not in hard_blocked
                ]
                if safe_moves:
                    mv = max(
                        safe_moves,
                        key=lambda d: _ghost_danger(
                            cache, cache.step(g.pac, d), g.ghosts, next_tick
                        ),
                    )
        else:
            legal_moves = cache.legal(g.pac)
            mv = max(
                legal_moves,
                key=lambda d: (
                    _ghost_danger(cache, cache.step(g.pac, d), g.ghosts, next_tick),
                    1 if cache.step(g.pac, d) in g.pellets else 0,
                ),
            )
        actions.append(mv)
        g.advance(mv)

    return actions, time.perf_counter() - t0


@dataclass
class _Node:
    game: Any
    actions: list[str]
    score_key: float


def solve_tas_beam_route(
    seed: int,
    repo_path: str | Path,
    max_steps: int = 320,
    beam_width: int = 160,
    w_pellets: float = 100.0,
    w_dist_nearest: float = 2.0,
    w_dist_sum: float = 0.0,
    w_centroid: float = 0.0,
) -> tuple[list[str], float]:
    """Deterministic TAS beam-search over exact cloned Game states for 0-death min-step clear."""
    ensure_pacman_arena(repo_path)
    from pacman_arena.game import Game

    t0 = time.perf_counter()
    cache = MazeCache(repo_path)
    root = Game(seed=seed)
    beam: list[_Node] = [_Node(root, [], 0.0)]
    best_clear: list[str] | None = None
    best_fallback: tuple[int, int, list[str]] = (-1, 10**9, [])

    for _depth in range(max_steps):
        if best_clear is not None:
            break
        nxt_map: dict[tuple[Any, ...], _Node] = {}
        for node in beam:
            g = node.game
            for dname in cache.legal(g.pac):
                c = clone_game(g, Game)
                _, died = c.advance(dname)
                if died or c.lives_lost > 0:
                    continue
                new_actions = node.actions + [dname]
                if c.cleared:
                    if best_clear is None or len(new_actions) < len(best_clear):
                        best_clear = new_actions
                    continue
                if c.pellets_eaten > best_fallback[0]:
                    best_fallback = (c.pellets_eaten, c.lives_lost, new_actions)

                dedup_key = (c.pac, frozenset(c.pellets), tuple(c.ghosts), c.tick % 2)
                pellets = c.pellets
                nearest = min(cache.d(c.pac, p) for p in pellets)
                min_ghost = min(cache.d(c.pac, gh) for gh in c.ghosts)
                danger_pen = 6.0 if min_ghost <= 1 else (1.5 if min_ghost == 2 else 0.0)
                spread = (
                    sum(cache.d(c.pac, p) for p in pellets) / max(1, len(pellets))
                    if w_dist_sum > 0.0
                    else 0.0
                )
                far = max(cache.d(c.pac, p) for p in pellets) if w_centroid > 0.0 else 0.0
                h = (
                    w_pellets * c.pellets_eaten
                    - w_dist_nearest * nearest
                    - w_dist_sum * spread
                    - w_centroid * far
                    - danger_pen
                )
                prev = nxt_map.get(dedup_key)
                if prev is None or h > prev.score_key:
                    nxt_map[dedup_key] = _Node(c, new_actions, h)

        if not nxt_map:
            break
        candidates = sorted(nxt_map.values(), key=lambda n: n.score_key, reverse=True)
        beam = candidates[:beam_width]

    if best_clear is not None:
        return best_clear, time.perf_counter() - t0
    return best_fallback[2], time.perf_counter() - t0


def optimize_tas_portfolio(seed: int, repo_path: str | Path) -> tuple[list[str], str, float]:
    """Run deterministic BFS/beam portfolio and select best (cleared, score, -deaths, -steps)."""
    t0 = time.perf_counter()
    configs: list[tuple[str, Any]] = [
        ("tas_bfs_evade", lambda: solve_tas_bfs_evade(seed, repo_path, max_steps=600)),
        (
            "beam_w80_nearest",
            lambda: solve_tas_beam_route(
                seed, repo_path, max_steps=320, beam_width=80, w_dist_nearest=2.0
            ),
        ),
        (
            "beam_w160_balanced",
            lambda: solve_tas_beam_route(
                seed,
                repo_path,
                max_steps=300,
                beam_width=160,
                w_dist_nearest=2.2,
                w_dist_sum=0.6,
            ),
        ),
        (
            "beam_w240_sweep",
            lambda: solve_tas_beam_route(
                seed,
                repo_path,
                max_steps=280,
                beam_width=240,
                w_dist_nearest=2.0,
                w_dist_sum=1.0,
                w_centroid=0.5,
            ),
        ),
        (
            "beam_w320_tight",
            lambda: solve_tas_beam_route(
                seed,
                repo_path,
                max_steps=260,
                beam_width=320,
                w_dist_nearest=3.0,
                w_dist_sum=0.4,
                w_centroid=0.25,
            ),
        ),
        (
            "beam_w400_deep",
            lambda: solve_tas_beam_route(
                seed,
                repo_path,
                max_steps=250,
                beam_width=400,
                w_dist_nearest=2.5,
                w_dist_sum=0.25,
            ),
        ),
    ]
    best_rank: tuple[int, int, int, int] = (-1, -1, -10**9, -10**9)
    best_actions: list[str] = []
    best_name = ""

    for name, fn in configs:
        actions, elapsed = fn()
        res = replay_actions(seed, actions, repo_path)
        rank = (
            1 if res["cleared"] else 0,
            res["score"],
            -res["lives_lost"],
            -res["actions_executed"],
        )
        print(
            f"  [seed={seed}] {name}: score={res['score']} eaten={res['pellets_eaten']}/{res['total_pellets']} "
            f"steps={res['actions_executed']} deaths={res['lives_lost']} cleared={res['cleared']} ({elapsed:.2f}s)"
        )
        if rank > best_rank:
            best_rank = rank
            best_actions = actions
            best_name = name

    return best_actions, best_name, time.perf_counter() - t0


def build_replay_record(
    seed: int,
    actions: list[str],
    agent_id: str,
    repo_path: str | Path,
    opt_seconds: float,
    extra_notes: str = "",
    selected_solver: str | None = None,
) -> dict[str, Any]:
    ok, r1, _ = verify_double_run(seed, actions, repo_path)
    if not ok:
        raise RuntimeError(
            f"Double-run determinism check FAILED for seed={seed} agent={agent_id}"
        )
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    extra: dict[str, Any] = {
        "cleared": r1["cleared"],
        "solved": r1["cleared"] and r1["lives_lost"] == 0,
        "pellets_eaten": r1["pellets_eaten"],
        "total_pellets": r1["total_pellets"],
        "max_score": r1["max_score"],
        "lives_remaining": r1["lives"],
        "lives_lost": r1["lives_lost"],
        "deaths": r1["lives_lost"],
        "steps": r1["actions_executed"],
        "opt_seconds": round(opt_seconds, 3),
        "final_pac": r1["final_state"]["pac"],
        "final_ghosts": r1["final_state"]["ghosts"],
    }
    if selected_solver:
        extra["selected_solver"] = selected_solver
    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": LEVEL_ID,
        "rng_seed": seed,
        "tick_rate_hz": TICK_RATE_HZ,
        "actions": actions,
        "final_score": r1["score"],
        "frames_or_moves": r1["actions_executed"],
        "metric_label": "score",
        "higher_is_better": True,
        "determinism_hash": r1["determinism_hash"],
        "actions_sha256": r1["actions_sha256"],
        "agent_id": agent_id,
        "verified_at": now_iso,
        "verified_double_run": True,
        "notes": (
            f"hakan-gecili/pacman-arena ({COMMIT_SHA}, MIT) zero-dep Python 3.10 headless harness; "
            f"double-run exact-eq verified.{(' ' + extra_notes) if extra_notes else ''}"
        ),
        "extra": extra,
    }
