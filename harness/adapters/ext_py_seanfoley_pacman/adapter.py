"""open-tas-bench adapter for sean-foley/pacman (pure-Python core)."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import sys
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

GAME_ID = "ext_py_seanfoley_pacman"
COMMIT_SHA = "e8ec9b8e4892"
DT = 1.0 / 60.0
DECISION_INTERVAL = 4  # 60 Hz physics / 4 frames = 15 Hz action stream
TICK_RATE_HZ = 60.0 / DECISION_INTERVAL
MAX_DECISIONS = 1800  # 120 seconds of simulated game time per level

METRIC_LABEL = "Score (Pac-Man arcade, 60 Hz sim / 15 Hz actions, level clear)"

SCENARIOS: list[tuple[str, int, int]] = [
    ("level1_s101", 1, 101),
    ("level1_s202", 1, 202),
    ("level2_s303", 2, 303),
    ("level2_s404", 2, 404),
    ("level3_s505", 3, 505),
    ("level4_s606", 4, 606),
    ("level5_s707", 5, 707),
    ("level6_s808", 6, 808),
]

DIR_ORDER_CODES = ("U", "L", "D", "R")


def _load_upstream(upstream_dir: Path) -> tuple[Any, Any, Any, Any]:
    src_dir = upstream_dir / "src"
    if not src_dir.is_dir():
        raise FileNotFoundError(f"Expected src/ directory under {upstream_dir}")
    src_str = str(src_dir.resolve())
    if src_str not in sys.path:
        sys.path.insert(0, src_str)
    from pacman.core.entities import Direction, dxy
    from pacman.core.fruit import FRUIT_POSITION
    from pacman.core.game import GameState
    from pacman.core.ghost import GhostState

    return Direction, dxy, FRUIT_POSITION, (GameState, GhostState)


def _walkable_neighbors(maze: Any, tile: tuple[int, int]) -> list[tuple[str, tuple[int, int]]]:
    x, y = tile
    out: list[tuple[str, tuple[int, int]]] = []
    for code, (dx, dy) in (("U", (0, -1)), ("L", (-1, 0)), ("D", (0, 1)), ("R", (1, 0))):
        nx = (x + dx) % maze.width
        ny = y + dy
        if 0 <= ny < maze.height:
            if not (maze.is_wall(nx, ny) or maze.is_door(nx, ny) or maze.is_house(nx, ny)):
                out.append((code, (nx, ny)))
    return out


def _ghost_distance_map(state: Any, ghost_state_cls: Any, include_frightened: bool = False) -> dict[tuple[int, int], int]:
    """Multi-source BFS distance map from active ghosts (tunnel-wrap aware)."""
    maze = state.maze
    dist: dict[tuple[int, int], int] = {}
    q: deque[tuple[int, int]] = deque()
    for g in state.ghosts.values():
        if g.state is not ghost_state_cls.ACTIVE:
            continue
        if not include_frightened and state.fright.active:
            continue
        gt = g.tile
        if gt not in dist:
            dist[gt] = 0
            q.append(gt)
    while q:
        cur = q.popleft()
        d = dist[cur]
        for _code, nxt in _walkable_neighbors(maze, cur):
            if nxt not in dist:
                dist[nxt] = d + 1
                q.append(nxt)
    return dist


def _bfs_from(maze: Any, start: tuple[int, int], blocked: set[tuple[int, int]] | None = None) -> tuple[dict[tuple[int, int], int], dict[tuple[int, int], str]]:
    """BFS from start returning (dist, first_move_code) for each reachable tile."""
    blocked = blocked or set()
    dist: dict[tuple[int, int], int] = {start: 0}
    first_move: dict[tuple[int, int], str] = {}
    q: deque[tuple[int, int]] = deque([start])
    while q:
        cur = q.popleft()
        d = dist[cur]
        for code, nxt in _walkable_neighbors(maze, cur):
            if nxt in dist or nxt in blocked:
                continue
            dist[nxt] = d + 1
            first_move[nxt] = code if cur == start else first_move[cur]
            q.append(nxt)
    return dist, first_move


def _opposite_code(code: str | None) -> str | None:
    return {"U": "D", "D": "U", "L": "R", "R": "L"}.get(code or "")


def choose_baseline_action(state: Any, ghost_state_cls: Any) -> str:
    """Naive greedy pellet baseline: BFS to nearest pellet, avoiding only adjacent ghosts."""
    maze = state.maze
    pac_tile = state.pac.tile
    neighbors = _walkable_neighbors(maze, pac_tile)
    if not neighbors:
        return "N"

    danger_tiles: set[tuple[int, int]] = set()
    if not state.fright.active:
        for g in state.ghosts.values():
            if g.state is ghost_state_cls.ACTIVE:
                gt = g.tile
                danger_tiles.add(gt)
                # Only look at immediately adjacent tile for baseline
                dx = abs(gt[0] - pac_tile[0])
                dx = min(dx, maze.width - dx)
                dy = abs(gt[1] - pac_tile[1])
                if dx + dy <= 1:
                    danger_tiles.add(gt)

    pellets = state.dots | state.energizers
    if not pellets:
        return "N"

    dist, first_move = _bfs_from(maze, pac_tile, blocked=danger_tiles - {pac_tile})
    best_tile = None
    best_d = 10**9
    for p in pellets:
        d = dist.get(p)
        if d is not None and d < best_d:
            best_d = d
            best_tile = p
    if best_tile is not None and best_tile in first_move:
        return first_move[best_tile]

    # Fallback: any neighbor not immediately occupied by an active ghost
    for code, nxt in neighbors:
        if nxt not in danger_tiles:
            return code
    return neighbors[0][0]


def choose_tas_action(
    state: Any,
    ghost_state_cls: Any,
    fruit_pos: tuple[float, float],
    prev_dir_code: str | None,
) -> str:
    """Threat-avoiding BFS TAS solver with ghost clearance, fright chasing, and escape scoring."""
    maze = state.maze
    pac_tile = state.pac.tile
    neighbors = _walkable_neighbors(maze, pac_tile)
    if not neighbors:
        return "N"

    fright_active = state.fright.active
    fright_rem = state.fright.remaining
    ghost_dist = _ghost_distance_map(state, ghost_state_cls, include_frightened=False)

    # Active unfrightened ghost threat threshold
    min_g_here = ghost_dist.get(pac_tile, 99)

    # 1. Frightened mode: aggressively hunt active frightened ghosts if time remains
    if fright_active and fright_rem > 1.0:
        dist, first_move = _bfs_from(maze, pac_tile)
        best_ghost_tile = None
        best_gd = 10**9
        for g in state.ghosts.values():
            if g.state is ghost_state_cls.ACTIVE:
                gt = g.tile
                d = dist.get(gt)
                if d is not None and d < best_gd and d <= int(fright_rem * 6.5):
                    best_gd = d
                    best_ghost_tile = gt
        if best_ghost_tile is not None and best_ghost_tile in first_move:
            return first_move[best_ghost_tile]

    # Hard-block tiles very close to unfrightened ghosts
    hard_block: set[tuple[int, int]] = set()
    soft_block: set[tuple[int, int]] = set()
    if not fright_active:
        for t, gd in ghost_dist.items():
            if gd <= 2:
                hard_block.add(t)
            elif gd <= 4:
                soft_block.add(t)

    # Also treat ghost-house exit zone carefully if ghosts are inside
    # 2. If threatened, try to grab an energizer if safely reachable before a ghost catches up
    if (not fright_active) and state.energizers and min_g_here <= 6:
        dist_safe, fm_safe = _bfs_from(maze, pac_tile, blocked=hard_block - {pac_tile})
        best_e = None
        best_ed = 10**9
        for e in state.energizers:
            d = dist_safe.get(e)
            if d is not None and d < best_ed and d < ghost_dist.get(e, 99):
                best_ed = d
                best_e = e
        if best_e is not None and best_e in fm_safe and best_ed <= 10:
            return fm_safe[best_e]

    # 3. Try safe BFS (avoiding distance <= 4 to ghosts) to nearest pellet or bonus fruit
    targets: list[tuple[tuple[int, int], float]] = []
    for p in state.dots:
        targets.append((p, 0.0))
    for e in state.energizers:
        # Hold energizers slightly until ghosts are nearby unless almost done
        penalty = 0.0 if (min_g_here <= 7 or len(state.dots) <= 25) else 4.0
        targets.append((e, penalty))
    if state.fruit is not None and state.fruit.get("seconds_left", 0.0) > 1.5:
        ft = (round(fruit_pos[0]), round(fruit_pos[1]))
        targets.append((ft, -3.5))

    for blocked in (hard_block | soft_block, hard_block):
        dist, first_move = _bfs_from(maze, pac_tile, blocked=blocked - {pac_tile})
        best_score = 1e18
        best_code: str | None = None
        for t, bias in targets:
            d = dist.get(t)
            if d is None or t not in first_move:
                continue
            gd = ghost_dist.get(t, 20)
            # Favor closer pellets with strong ghost clearance
            score = d + bias - min(gd, 8) * 0.25
            if score < best_score:
                best_score = score
                best_code = first_move[t]
        if best_code is not None:
            return best_code

    # 4. Evasion fallback: pick immediate neighbor maximizing ghost clearance + escape corridor openness
    opp = _opposite_code(prev_dir_code)
    best_eval = -1e18
    best_code = neighbors[0][0]
    for code, nxt in neighbors:
        gd_nxt = ghost_dist.get(nxt, 20)
        # Lookahead reachable safe tiles (depth-limited BFS)
        reach = 0
        q: deque[tuple[tuple[int, int], int]] = deque([(nxt, 0)])
        seen = {pac_tile, nxt}
        max_local_gd = gd_nxt
        while q:
            cur, depth = q.popleft()
            reach += 1
            cur_gd = ghost_dist.get(cur, 20)
            if cur_gd > max_local_gd:
                max_local_gd = cur_gd
            if depth >= 5:
                continue
            for _c, nn in _walkable_neighbors(maze, cur):
                if nn in seen:
                    continue
                if not fright_active and ghost_dist.get(nn, 20) <= depth + 1:
                    continue
                seen.add(nn)
                q.append((nn, depth + 1))

        # Immediate degree
        deg = sum(1 for _c, nn in _walkable_neighbors(maze, nxt) if nn != pac_tile)
        pellet_bonus = 0.6 if (nxt in state.dots or nxt in state.energizers) else 0.0
        rev_pen = -0.35 if (code == opp and gd_nxt > 2) else 0.0
        val = (
            min(gd_nxt, 10) * 4.0
            + min(max_local_gd, 14) * 1.5
            + min(reach, 20) * 0.7
            + deg * 0.5
            + pellet_bonus
            + rev_pen
        )
        if val > best_eval:
            best_eval = val
            best_code = code
    return best_code


def _state_hash_payload(state: Any, level: int, actions_len: int, physics_frames: int, deaths: int, reason: str) -> dict[str, Any]:
    ghost_sig = [
        [
            gid.value,
            g.state.value,
            round(g.x, 4),
            round(g.y, 4),
            g.dir.value if g.dir is not None else None,
        ]
        for gid, g in sorted(state.ghosts.items(), key=lambda kv: kv[0].value)
    ]
    return {
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level": level,
        "reason": reason,
        "score": int(state.score.score),
        "lives": int(state.lives),
        "deaths": int(deaths),
        "dots_left": int(state.dots_left),
        "level_complete": bool(state.level_complete),
        "game_over": bool(state.game_over),
        "pac": [
            round(state.pac.x, 4),
            round(state.pac.y, 4),
            state.pac.dir.value if state.pac.dir is not None else None,
        ],
        "ghosts": ghost_sig,
        "fright_active": bool(state.fright.active),
        "fright_remaining": round(state.fright.remaining, 4),
        "actions_len": int(actions_len),
        "physics_frames": int(physics_frames),
    }


def _sha256_json(obj: Any) -> str:
    raw = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(raw).hexdigest()


def run_episode(
    upstream_dir: Path,
    level_id: str,
    level: int,
    rng_seed: int,
    agent_id: str,
    replay_actions: list[str] | None = None,
) -> dict[str, Any]:
    Direction, _dxy, FRUIT_POSITION, (GameState, GhostState) = _load_upstream(upstream_dir)
    code_to_dir = {
        "U": Direction.UP,
        "D": Direction.DOWN,
        "L": Direction.LEFT,
        "R": Direction.RIGHT,
    }

    state = GameState(level=level)
    state.rng = random.Random(rng_seed)
    dots_total = len(state.dots) + len(state.energizers)

    actions: list[str] = []
    physics_frames = 0
    deaths = 0
    prev_died = False
    prev_dir_code: str | None = "L"

    limit = len(replay_actions) if replay_actions is not None else MAX_DECISIONS

    for step_idx in range(limit):
        if state.game_over or state.level_complete:
            break
        if state.died:
            action = "N"
        elif replay_actions is not None:
            action = replay_actions[step_idx]
        elif agent_id == "baseline":
            action = choose_baseline_action(state, GhostState)
        elif agent_id == "tas_solver":
            action = choose_tas_action(state, GhostState, FRUIT_POSITION, prev_dir_code)
        else:
            raise ValueError(f"Unknown agent_id: {agent_id}")

        actions.append(action)
        if action in code_to_dir and not state.died:
            state.pac.set_direction(code_to_dir[action])
            prev_dir_code = action

        for _ in range(DECISION_INTERVAL):
            state.step(DT)
            physics_frames += 1
            if state.died and not prev_died:
                deaths += 1
            prev_died = state.died
            if state.game_over or state.level_complete:
                break

    if state.level_complete:
        reason = "level_clear"
        solved = True
    elif state.game_over:
        reason = "game_over"
        solved = False
    else:
        reason = "budget_exceeded"
        solved = False

    payload = _state_hash_payload(state, level, len(actions), physics_frames, deaths, reason)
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
        "final_score": int(state.score.score),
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
            "Greedy BFS nearest-pellet baseline with adjacent-tile (dist<=1) ghost avoidance."
            if agent_id == "baseline"
            else "Multi-source BFS threat-avoiding TAS solver with fright chasing, energizer/fruit timing, and escape-corridor scoring."
        ),
        "extra": {
            "solved": solved,
            "reason": reason,
            "level": level,
            "dots_eaten": dots_total - state.dots_left,
            "dots_total": dots_total,
            "dots_left": state.dots_left,
            "lives_remaining": int(state.lives),
            "deaths": deaths,
            "physics_frames": physics_frames,
            "sim_seconds": round(physics_frames * DT, 3),
            "double_run_hash_match": False,
        },
    }


def run_and_verify(
    upstream_dir: Path,
    level_id: str,
    level: int,
    rng_seed: int,
    agent_id: str,
) -> dict[str, Any]:
    r1 = run_episode(upstream_dir, level_id, level, rng_seed, agent_id, replay_actions=None)
    r2 = run_episode(upstream_dir, level_id, level, rng_seed, agent_id, replay_actions=r1["actions"])
    assert r1["determinism_hash"] == r2["determinism_hash"], (
        f"Double-run hash mismatch for {agent_id}/{level_id}: "
        f"{r1['determinism_hash']} != {r2['determinism_hash']}"
    )
    assert r1["actions_sha256"] == r2["actions_sha256"], (
        f"Actions hash mismatch for {agent_id}/{level_id}"
    )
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
    parser = argparse.ArgumentParser(description="Run and double-run verify sean-foley/pacman adapter")
    parser.add_argument(
        "--upstream-dir",
        type=Path,
        default=Path(os.environ.get("PACMAN_UPSTREAM_DIR", "/dev/shm/pacman_tas")),
    )
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--summary-out", type=Path, default=None)
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    results: list[dict[str, Any]] = []

    for level_id, level, seed in SCENARIOS:
        for agent_id in ("baseline", "tas_solver"):
            rec = run_and_verify(args.upstream_dir, level_id, level, seed, agent_id)
            out_path = args.out_dir / f"{GAME_ID}_{agent_id}_{level_id}.json"
            out_path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
            results.append({
                "file": out_path.name,
                "agent_id": agent_id,
                "level_id": level_id,
                "level": level,
                "seed": seed,
                "final_score": rec["final_score"],
                "solved": rec["solved"],
                "reason": rec["extra"]["reason"],
                "dots_eaten": rec["extra"]["dots_eaten"],
                "dots_total": rec["extra"]["dots_total"],
                "lives_remaining": rec["extra"]["lives_remaining"],
                "deaths": rec["extra"]["deaths"],
                "frames_or_moves": rec["frames_or_moves"],
                "physics_frames": rec["extra"]["physics_frames"],
                "sim_seconds": rec["extra"]["sim_seconds"],
                "verified_double_run": rec["verified_double_run"],
                "determinism_hash": rec["determinism_hash"],
                "actions_sha256": rec["actions_sha256"],
            })
            print(
                f"{agent_id:10s} {level_id:12s} | score={rec['final_score']:5d} | "
                f"solved={str(rec['solved']):5s} ({rec['extra']['reason']:15s}) | "
                f"dots={rec['extra']['dots_eaten']:3d}/{rec['extra']['dots_total']} | "
                f"deaths={rec['extra']['deaths']} | moves={rec['frames_or_moves']:4d} | "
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
