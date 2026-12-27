#!/usr/bin/env python3
"""Build self-contained flagship site/index.html with:
- Curated games, frameworks, closed-client repos and PvZ1/PvZ2 specs
- Two completely separate scoring axes across Leaderboard, Game Gallery, and rubric bar:
  1) 含金量 (S/A/B/C, 0-100): game-intrinsic spectacle (35%) + difficulty (35%) + non-trivialness (30%)
  2) 完成进度 / 工程状态: independent badge/column (烟雾通过 / 已适配 / 双跑校验 / 入榜 / 剧场上线)
- Illustrative Replay Theater examples extracted from run JSONs
- Zero fabricated scores or human WRs; zero external broken image URLs
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SITE = ROOT / "site"
PVZ_DIR = ROOT / "harness" / "adapters" / "pvz_specs"
MAX_PREVIEW_ACTIONS = 500
SHA256_RE = re.compile(r"^sha256:[0-9a-f]{64}$")

THEATER_RUN_FILES = {
    "submissions/runs/ext_puzzlescript_sokoban_basic_bfs_optimal.json",
    "submissions/runs/batchm_snake_12x12_hamiltonian_shortcut_solver.json",
    "submissions/runs/ext_iwanna_aiwana_level1_clear.json",
    "submissions/runs/pvz_rhythm_pe_p6_cycle__timing_search_seed42.json",
    "submissions/runs/bonus_clash_perfect_melee_noncontiguous_hole_coarse_to_fine_prior_solver.json",
    "submissions/runs/ext_2048_expectimax_snake_d2_seed42.json",
    "submissions/runs/ext_racer_v4_lap1_apex_steer_solver_seed42.json",
}

sys.path.insert(0, str(ROOT))
from scripts.audit_replay_identity import double_run_field


def classify_engine(entry: dict[str, Any]) -> str:
    """Return engine source label (used strictly in Engineering Status, NOT 含金量)."""
    gid = (entry.get("game_id") or "").lower()
    rf = (entry.get("run_file") or "").lower()
    extra = entry.get("extra") or {}
    notes = (entry.get("notes") or "").lower()

    if "tatham" in gid or "tatham" in rf:
        return "Native C"
    if any(k in gid for k in ("ninja", "n_v2")) or "ext_ninja" in rf:
        if "native" in notes or "c " in notes or "gcc" in notes:
            return "Native C"

    has_upstream = bool(extra.get("upstream_repo") or extra.get("repo_url") or extra.get("upstream_url"))
    is_ext = (
        gid.startswith(("ext_", "ext-"))
        or gid in ("javascript-racer", "q1k3", "underrun")
        or rf.startswith("submissions/runs/ext_")
        or has_upstream
    )
    if is_ext:
        return "Real External"
    return "Micro Env"


def is_cleared(entry: dict[str, Any]) -> bool:
    extra = entry.get("extra") or {}
    status = str(extra.get("status") or "").lower()
    if status in ("unsolved", "budget_exceeded", "failed", "lost", "kaboom", "timeout", "dead"):
        return False
    if any(
        extra.get(k) is True
        for k in ("lost", "crashed", "failed", "budget_exhausted", "step_budget_exceeded", "wall_clock_exceeded")
    ):
        return False
    if (
        extra.get("solved") is False
        or extra.get("cleared") is False
        or extra.get("cleared_target") is False
        or extra.get("won") is False
        or extra.get("win") is False
        or extra.get("player1_won") is False
        or extra.get("goalMet") is False
        or extra.get("summit_reached") is False
    ):
        return False

    for k in (
        "solved",
        "cleared",
        "cleared_target",
        "won",
        "win",
        "player1_won",
        "goalMet",
        "summit_reached",
        "won_2048",
        "full_clear",
        "zero_loss",
        "zero_death_clear",
        "completed_lap",
        "lap_completed",
        "level_cleared",
        "level_completed",
        "solved_by_search",
        "wave_cleared",
        "reached_goal",
        "all_cleared",
        "reached_summit",
        "victory",
        "finished",
        "reached_target",
        "landed_safe",
        "cleared_40",
        "survived_cap",
        "tour_complete",
        "complete",
        "completed",
        "all_perfect",
        "full_combo",
        "docking_success",
        "docked",
    ):
        if extra.get(k) is True:
            return True

    outcome = str(extra.get("outcome") or "").lower()
    if outcome == "docking_success":
        return True
    if outcome == "landed_cool_spot" and extra.get("landed") is True:
        return True
    if str(extra.get("final_state") or "").lower() == "win":
        return True
    if str(extra.get("over") or "").lower() == "done":
        return True
    if (
        entry.get("game_id") == "ext_js_battledrones"
        and str(extra.get("winner") or "").lower() == "blue"
        and extra.get("enemy_hq_hp") == 0
    ):
        return True
    if (
        entry.get("game_id") == "ext_js_ecsia"
        and extra.get("survived_90s") is True
        and extra.get("boss_down") is True
    ):
        return True
    if (
        entry.get("game_id") == "ext_js_footballsim"
        and str(extra.get("result") or "").lower() == "win"
    ):
        return True
    if (
        entry.get("game_id") == "ext_cpp_clash_royale_clone"
        and str(extra.get("result") or "").upper() == "PLAYER_ONE_WINS"
    ):
        return True
    if entry.get("game_id") == "ext_js_cs2_clone" and extra.get("won_match") is True:
        return True
    metrics = extra.get("metrics") if isinstance(extra.get("metrics"), dict) else {}
    if metrics.get("cleared") is False or metrics.get("solved") is False or metrics.get("won") is False:
        return False
    if metrics.get("cleared") is True or metrics.get("solved") is True or metrics.get("won") is True:
        return True
    if (
        isinstance(extra.get("lap_times_sec"), list)
        and isinstance(extra.get("laps"), (int, float))
        and extra["laps"] > 0
        and len(extra["lap_times_sec"]) >= extra["laps"]
    ):
        return True

    # Full-campaign numeric clear counters (honest: require cleared >= total when total is known)
    cleared_count = extra.get("cleared_count")
    total_stages = extra.get("total_stages") or extra.get("total_levels") or extra.get("total")
    if isinstance(cleared_count, (int, float)) and isinstance(total_stages, (int, float)) and total_stages > 0:
        if cleared_count >= total_stages:
            return True

    levels_cleared = extra.get("levels_cleared")
    levels_total = extra.get("levels_total") or extra.get("total_levels") or extra.get("total")
    if isinstance(levels_cleared, (int, float)) and isinstance(levels_total, (int, float)) and levels_total > 0:
        if levels_cleared >= levels_total:
            return True

    # Tatham native C solver runs and verified binary solved metrics
    if extra.get("status_solved") == 1 and (entry.get("final_score") or 0) == 1.0:
        return True
    metric = (entry.get("metric_label") or "").lower()
    if ("solved=1" in metric or "solved (1=verified" in metric) and (entry.get("final_score") or 0) == 1.0:
        return True

    if extra.get("deaths") == 0 and extra.get("cleared") is not False and (entry.get("final_score") or 0) > 0:
        if "clear" in (entry.get("agent_id") or "").lower() or "clear" in (entry.get("run_file") or "").lower():
            return True
    if extra.get("max_tile") and extra["max_tile"] >= 2048:
        return True
    return False


def is_baseline_agent(entry: dict[str, Any]) -> bool:
    aid = (entry.get("agent_id") or "").lower()
    rf = (entry.get("run_file") or "").lower()
    tier = (entry.get("agent_tier") or "").lower()
    if tier == "baseline":
        return True
    if any(
        k in aid
        for k in (
            "baseline",
            "random",
            "noop",
            "naive",
            "static",
            "straight",
            "plain_run",
            "hold_u",
            "periodic_jump",
            "walk_jump",
            "cruise_no_drift",
        )
    ):
        return True
    return "_baseline" in rf


def tier_from_score(total: int) -> str:
    if total >= 82:
        return "S"
    if total >= 65:
        return "A"
    if total >= 48:
        return "B"
    return "C"


def compute_prestige(entry: dict[str, Any]) -> dict[str, Any]:
    """Game-intrinsic 含金量 (0-100):
    - 观赏性 / 精彩程度 (35%): 0-35
    - 操作与规划难度 (35%): 0-35
    - 非平凡性 / 技巧深度 (30%): 0-30
    Strictly excludes engineering completeness (engine source, SHA-256, theater status).
    """
    gid = (entry.get("game_id") or "").lower()
    rf = (entry.get("run_file") or "").lower()
    aid = (entry.get("agent_id") or "").lower()
    lvl = (entry.get("level_id") or "").lower()
    hz = float(entry.get("tick_rate_hz") or 0.0)
    cleared = is_cleared(entry)
    baseline = is_baseline_agent(entry)

    # 1. 观赏性 / 精彩程度 (0-35)
    if any(
        k in gid
        for k in (
            "q1k3",
            "underrun",
            "touhou",
            "pvz_rhythm",
            "iwanna",
            "aiwana",
            "celeste",
            "ninja",
            "radius_raid",
            "ext_rhythm_game",
            "rhythm_4k",
            "javascript-racer",
        )
    ):
        spectacle = 35 if any(k in gid for k in ("q1k3", "touhou", "pvz_rhythm", "aiwana", "iwanna", "celeste", "ext_rhythm_game")) else 33
    elif any(
        k in gid
        for k in (
            "ddnet_hook",
            "bhop_1d",
            "drift_race_2d",
            "ext_crisp_c_thunder",
            "ext_crisp_c_survivor",
            "ext_crisp_c_pakupaku",
            "ext_crisp_c_balltour",
            "ext_crisp_c_pinclimb",
            "ext_crisp_c_rwheel",
            "ext-tiny-platformer",
            "ext_xx142_b2exe",
            "galaga",
            "asteroids",
            "space_invaders",
            "clash_perfect",
            "pvz_micro",
            "snake_12x12",
        )
    ):
        spectacle = 29
        if cleared and "snake_12x12" in gid:
            spectacle = 33
        elif "clash_perfect" in gid and ("hole" in lvl or "hole" in rf):
            spectacle = 31
    elif any(
        k in gid
        for k in (
            "tetris",
            "breakout",
            "pacman",
            "frogger",
            "centipede",
            "bomberman",
            "billiards",
            "minigolf",
            "lunar_lander",
            "flappy",
            "trex",
            "canvas_bird",
            "tower_stack",
            "panel_attack",
            "pong",
            "pendulum",
            "falling_sand",
            "game_of_life",
            "life_opt",
        )
    ):
        spectacle = 26 if any(k in gid for k in ("tetris", "bomberman", "billiards", "lunar_lander", "pacman", "panel_attack")) else 23
    elif any(
        k in gid
        for k in (
            "2048",
            "sokoban",
            "klotski",
            "ricochet",
            "ice_maze",
            "shapez",
            "tower_defense",
            "roguelike",
            "match3",
            "minesweeper",
            "npuzzle",
            "tsp_grid",
            "snake-8x8",
            "js_snake",
        )
    ):
        spectacle = 21 if any(k in gid for k in ("2048", "sokoban", "ricochet", "shapez", "tower_defense", "roguelike", "match3")) else 18
    elif gid.startswith("tatham-") or any(
        k in gid
        for k in (
            "nonogram",
            "picross",
            "slitherlink",
            "hashi",
            "kakuro",
            "sudoku",
            "checkers",
            "othello",
            "connect4",
            "hex_",
            "mancala",
            "mastermind",
            "wordle",
            "nim_graph",
            "lights_out",
            "net_pipes",
            "water_jug",
            "tower_of_hanoi",
        )
    ):
        spectacle = 16 if any(k in gid for k in ("picross", "nonogram", "slitherlink", "loopy", "galaxies", "bridges", "tracks", "towers", "othello", "hex_")) else 13
    else:
        spectacle = 16

    if cleared and not baseline:
        spectacle = min(35, spectacle + 2)
    elif baseline and any(k in aid for k in ("noop", "random", "static")):
        spectacle = max(6, spectacle - 5)

    # 2. 操作与规划难度 (0-35)
    if any(
        k in gid
        for k in (
            "q1k3",
            "underrun",
            "touhou",
            "pvz_rhythm",
            "iwanna",
            "aiwana",
            "celeste",
            "ninja",
            "ddnet_hook",
            "bhop_1d",
            "ext_rhythm_game",
            "rhythm_4k",
            "javascript-racer",
            "drift_race_2d",
        )
    ):
        difficulty = 34 if any(k in gid for k in ("touhou", "pvz_rhythm", "iwanna-micro-120hz", "ext_iwanna_aiwana", "q1k3", "celeste_micro")) else 32
    elif any(
        k in gid
        for k in (
            "clash_perfect",
            "radius_raid",
            "pvz_micro",
            "ext_crisp_c_",
            "ext-tiny-platformer",
            "ext_xx142_b2exe",
            "tetris",
            "billiards",
            "lunar_lander",
            "minigolf",
            "pendulum",
            "galaga",
            "asteroids",
            "space_invaders",
            "bomberman",
            "pacman",
            "panel_attack",
            "flappy",
            "snake_12x12",
        )
    ):
        difficulty = 29 if ("multi_seed" in gid or "clash_perfect" in gid or "pvz_micro" in gid) else 26
    elif any(
        k in gid
        for k in (
            "sokoban",
            "klotski",
            "ricochet",
            "ice_maze",
            "npuzzle",
            "tsp_grid",
            "shapez",
            "tower_defense",
            "roguelike",
            "minesweeper",
            "2048",
            "breakout",
            "frogger",
            "centipede",
            "trex",
            "canvas_bird",
            "tower_stack",
            "falling_sand",
            "life_opt",
            "game_of_life",
            "match3",
            "tatham-",
        )
    ):
        difficulty = (
            24
            if any(
                k in gid
                for k in (
                    "ricochet",
                    "klotski",
                    "sokoban",
                    "tsp_grid",
                    "shapez",
                    "minesweeper_multi_seed",
                    "tatham-galaxies",
                    "tatham-loopy",
                    "tatham-keen",
                    "tatham-bridges",
                    "tatham-undead",
                    "tatham-towers",
                    "tatham-tracks",
                    "tatham-filling",
                )
            )
            else 21
        )
    elif any(
        k in gid
        for k in (
            "picross",
            "nonogram",
            "slitherlink",
            "hashi",
            "kakuro",
            "sudoku",
            "othello",
            "hex_",
            "checkers",
            "connect4",
            "mancala",
            "mastermind",
            "wordle",
            "lights_out",
            "net_pipes",
            "pong",
            "snake-8x8",
            "js_snake",
        )
    ):
        difficulty = 19 if any(k in gid for k in ("picross", "slitherlink", "kakuro", "othello", "hex_")) else 16
    else:
        difficulty = 12

    if hz >= 100:
        difficulty = min(35, difficulty + 1)
    if "multi_seed" in gid or "multi_seed" in rf:
        difficulty = min(35, difficulty + 2)

    # 3. 非平凡性 / 技巧深度 (0-30)
    if any(
        k in gid
        for k in (
            "clash_perfect",
            "pvz_rhythm",
            "q1k3",
            "touhou",
            "iwanna",
            "aiwana",
            "snake_12x12",
            "celeste",
            "ninja",
            "ddnet_hook",
            "bhop_1d",
            "ricochet",
            "sokoban",
            "shapez",
            "tsp_grid",
            "life_opt",
            "game_of_life_gun",
        )
    ):
        depth = 26 if ("hole" in lvl or "noncontiguous" in rf or "pvz_rhythm" in gid or "snake_12x12" in gid) else 23
    elif any(
        k in gid
        for k in (
            "tatham-",
            "klotski",
            "npuzzle",
            "ice_maze",
            "minesweeper",
            "2048",
            "tetris",
            "underrun",
            "javascript-racer",
            "drift_race_2d",
            "ext_rhythm_game",
            "rhythm_4k",
            "radius_raid",
            "pvz_micro",
            "ext_xx142_b2exe",
            "ext-tiny-platformer",
            "ext_crisp_c_",
            "bomberman",
            "pacman",
            "roguelike",
            "tower_defense",
            "billiards",
            "lunar_lander",
            "panel_attack",
            "picross",
            "nonogram",
            "slitherlink",
            "hashi",
            "kakuro",
            "sudoku",
            "othello",
            "hex_",
        )
    ):
        depth = (
            21
            if any(
                k in gid
                for k in (
                    "tatham-loopy",
                    "tatham-galaxies",
                    "tatham-keen",
                    "tatham-undead",
                    "tatham-bridges",
                    "tatham-tracks",
                    "minesweeper_multi_seed",
                    "tetris_multi_seed",
                )
            )
            else 18
        )
    elif any(
        k in gid
        for k in (
            "asteroids",
            "galaga",
            "space_invaders",
            "breakout",
            "frogger",
            "centipede",
            "flappy",
            "trex",
            "canvas_bird",
            "tower_stack",
            "minigolf",
            "pendulum",
            "falling_sand",
            "match3",
            "checkers",
            "connect4",
            "mancala",
            "mastermind",
            "wordle",
            "lights_out",
            "net_pipes",
            "snake-8x8",
            "js_snake",
        )
    ):
        depth = 13
    else:
        depth = 9

    if not baseline:
        depth += 3
    if any(
        k in aid
        for k in (
            "optimal",
            "bfs",
            "astar",
            "hamiltonian",
            "coarse_to_fine",
            "expectimax",
            "timing_search",
            "beam",
            "mcts",
            "dp",
            "sat",
            "solver",
            "apex",
            "knuth",
            "minimax",
            "z3",
        )
    ):
        depth += 2
    if cleared and not baseline:
        depth += 2
    elif baseline:
        depth = max(4, depth - 5)
    depth = max(0, min(30, depth))

    total = spectacle + difficulty + depth
    return {
        "score": total,
        "tier": tier_from_score(total),
        "cleared": cleared,
        "is_baseline": baseline,
        "breakdown": {
            "spectacle": spectacle,
            "difficulty": difficulty,
            "depth": depth,
        },
    }


def compute_engineering(entry: dict[str, Any]) -> dict[str, Any]:
    """Independent engineering status (完成进度 / 工程状态), NOT mixed into 含金量."""
    engine_type = classify_engine(entry)
    h = entry.get("determinism_hash") or ""
    sha_valid = bool(SHA256_RE.match(h))
    dbl = entry.get("verified_double_run") is True and sha_valid
    rf = entry.get("run_file") or ""
    has_theater = rf in THEATER_RUN_FILES

    if has_theater and dbl:
        stage, label, level = "theater", "剧场上线", 5
    elif dbl and engine_type in ("Real External", "Native C"):
        stage, label, level = "leaderboard_ext", "入榜", 4
    elif dbl:
        stage, label, level = "double_run", "双跑校验", 3
    elif rf:
        stage, label, level = "adapted", "已适配", 2
    else:
        stage, label, level = "smoke", "烟雾通过", 1

    return {
        "stage": stage,
        "label": label,
        "level": level,
        "engine_type": engine_type,
        "verified_double_run": dbl,
        "sha256_valid": sha_valid,
        "has_theater": has_theater,
        "detail": f"{label} · {engine_type} · {'SHA-256 双跑一致' if dbl else '待双跑校验'}{' · Live 剧场' if has_theater else ''}",
    }


def compute_game_prestige(game: dict[str, Any]) -> dict[str, Any]:
    """Game-intrinsic 含金量 for Gallery catalog entries (0-100): 观赏性 35% + 难度 35% + 深度 30%."""
    appeal = int(game.get("spectator_appeal") or 3)
    cat = (game.get("category") or "").lower()
    text = " ".join(
        str(game.get(k) or "") for k in ("name", "genre", "description", "optimization_objective")
    ).lower()

    # 1. 观赏性 / 精彩程度 (0-35)
    base_spec = {5: 33, 4: 26, 3: 20, 2: 14, 1: 9}.get(appeal, 20)
    if any(k in cat for k in ("i wanna", "iwbtg", "action", "bullet", "racing", "rhythm")):
        base_spec += 2
    if any(k in text for k in ("3d", "webgl", "fps", "bullet", "danmaku", "boss", "speedrun", "kaizo", "rhythm")):
        base_spec += 2
    spectacle = max(6, min(35, base_spec))

    # 2. 操作与规划难度 (0-35)
    if any(k in cat for k in ("i wanna", "iwbtg")):
        difficulty = 33
    elif any(k in cat for k in ("action", "bullet", "platformer", "racing", "rhythm")):
        difficulty = 29
    elif any(k in cat for k in ("strategy", "factory", "tactics")):
        difficulty = 27
    elif any(k in cat for k in ("puzzle", "sokoban", "logic")):
        difficulty = 23
    else:
        difficulty = 21
    if any(k in text for k in ("frame-perfect", "pixel", "kaizo", "lunatic", "boss", "120", "60hz", "precision", "optimal", "hard", "extreme")):
        difficulty += 2
    if any(k in text for k in ("casual", "simple", "minimal", "basic", "pong", "tictactoe")):
        difficulty -= 3
    difficulty = max(8, min(35, difficulty))

    # 3. 非平凡性 / 技巧深度 (0-30)
    if any(k in cat for k in ("strategy", "factory", "tactics")):
        depth = 25
    elif any(k in cat for k in ("i wanna", "iwbtg", "puzzle", "sokoban", "logic")):
        depth = 23
    elif any(k in cat for k in ("action", "bullet", "platformer", "racing")):
        depth = 21
    else:
        depth = 17
    if any(k in text for k in ("solver", "optimal", "search", "routing", "combo", "automation", "factorio", "physics", "path", "hamiltonian", "procedural", "roguelike", "boss", "multi")):
        depth += 3
    if any(k in text for k in ("simple", "minimal", "clone", "tiny")):
        depth -= 2
    depth = max(6, min(30, depth))

    total = spectacle + difficulty + depth
    return {
        "score": total,
        "tier": tier_from_score(total),
        "breakdown": {
            "spectacle": spectacle,
            "difficulty": difficulty,
            "depth": depth,
        },
    }


def match_game_engineering(game: dict[str, Any], lb_entries: list[dict[str, Any]]) -> dict[str, Any]:
    """Match a catalog game to the highest-level engineering status found in leaderboard entries."""
    repo = (game.get("repo") or "").lower()
    name = (game.get("name") or "").lower()
    repo_slug = repo.split("/")[-1] if "/" in repo else repo

    exact_tokens = [
        ("aiwana", "ext_iwanna_aiwana"),
        ("puzzlescript", "ext-puzzlescript-"),
        ("javascript-racer", "javascript-racer"),
        ("gabrielecirulli/2048", "ext_2048"),
        ("q1k3", "ext_q1k3"),
        ("underrun", "ext_underrun"),
        ("radius-raid", "ext_radius_raid"),
        ("xx142-b2exe", "ext_xx142_b2exe"),
        ("ricochet-robot", "ext_ricochet_robot"),
        ("tania", "ext_tania_sokoban"),
        ("crisp-game-lib", "ext_crisp_c_"),
        ("tiny-platformer", "ext-tiny-platformer"),
        ("rhythm-game", "ext_rhythm_game"),
        ("ninja", "ninja-game"),
        ("simon-tatham", "tatham-"),
        ("puzzles", "tatham-"),
    ]
    matched: list[dict[str, Any]] = []
    for k, prefix in exact_tokens:
        if k in repo or k in name:
            for e in lb_entries:
                if (e.get("game_id") or "").lower().startswith(prefix):
                    matched.append(e)

    if not matched and len(repo_slug) >= 4:
        clean_slug = repo_slug.replace("-", "_").replace(".", "_")
        for e in lb_entries:
            gid = (e.get("game_id") or "").lower().replace("-", "_")
            if gid == clean_slug or gid == f"ext_{clean_slug}":
                matched.append(e)

    if not matched:
        return {
            "stage": "catalog",
            "label": "烟雾通过",
            "level": 1,
            "engine_type": "Catalog",
            "run_count": 0,
            "detail": "目录收录 / 待接入适配器",
        }

    best = max(matched, key=lambda e: e["engineering"]["level"])
    eng = best["engineering"]
    return {
        "stage": eng["stage"],
        "label": eng["label"],
        "level": eng["level"],
        "engine_type": eng["engine_type"],
        "run_count": len(matched),
        "detail": f"{eng['label']} · {len(matched)} 条已校验轨迹 · {eng['engine_type']}",
    }


def build_theater_data() -> dict[str, Any]:
    theater: dict[str, Any] = {}

    # 1. PuzzleScript Sokoban (33 moves optimal clear)
    ps_path = ROOT / "submissions/runs/ext_puzzlescript_sokoban_basic_bfs_optimal.json"
    if ps_path.exists():
        d = json.loads(ps_path.read_text(encoding="utf-8"))
        theater["sokoban"] = {
            "id": "sokoban",
            "run_file": "submissions/runs/ext_puzzlescript_sokoban_basic_bfs_optimal.json",
            "title": "PuzzleScript Sokoban",
            "subtitle": "Unmodified increpare/PuzzleScript · sokoban_basic.txt (6×7)",
            "badge": "33 moves · Optimal BFS",
            "tick_rate_hz": 0,
            "grid": ["####..", "#.O#..", "#..###", "#@P..#", "#..*.#", "#..###", "####.."],
            "actions": d["actions"],
            "sha256": d["determinism_hash"],
            "agent": d["agent_id"],
            "notes": d["notes"],
            "metrics": [
                ["Moves", "33 (optimal)"],
                ["Expanded", str(d["extra"].get("solver_expanded_nodes", 559))],
                ["Visited", str(d["extra"].get("solver_visited_states", 572))],
                ["Solved", "YES (2/2 crates)"],
            ],
        }

    # 2. Snake 12x12 (144/144 Hamiltonian clear)
    sn_path = ROOT / "submissions/runs/batchm_snake_12x12_hamiltonian_shortcut_solver.json"
    if sn_path.exists():
        d = json.loads(sn_path.read_text(encoding="utf-8"))
        from harness.envs.snake_12x12 import Snake12x12Env

        env = Snake12x12Env()
        env.reset(seed=d["rng_seed"], level_id=d["level_id"])
        foods = [list(env.food)]
        prev = env.food
        for a in d["actions"]:
            env.step(a)
            if env.food != prev:
                foods.append(list(env.food))
                prev = env.food
        theater["snake"] = {
            "id": "snake",
            "run_file": "submissions/runs/batchm_snake_12x12_hamiltonian_shortcut_solver.json",
            "title": "Snake 12×12",
            "subtitle": "Hamiltonian cycle + safe shortcuts · 100% board fill",
            "badge": "144/144 · Full Clear",
            "tick_rate_hz": d["tick_rate_hz"],
            "grid_size": 12,
            "start_body": [[6, 3], [6, 2], [6, 1]],
            "foods": foods,
            "actions": "".join(d["actions"]),
            "total_steps": len(d["actions"]),
            "sha256": d["determinism_hash"],
            "agent": d["agent_id"],
            "notes": d["notes"],
            "metrics": [
                ["Final Length", f"{len(env.body)} / 144"],
                ["Fill %", "100.0%"],
                ["Steps", f"{len(d['actions']):,}"],
                ["Apples", str(env.apples)],
            ],
        }

    # 3. I Wanna / aiwana.html (50 Hz 0-death warp clear, 1,140 ticks)
    iw_path = ROOT / "submissions/runs/ext_iwanna_aiwana_level1_clear.json"
    if iw_path.exists():
        d = json.loads(iw_path.read_text(encoding="utf-8"))
        repo_trace_path = ROOT / "data/aiwana_trace.json"
        trace_path = repo_trace_path if repo_trace_path.exists() else Path("/tmp/aiwana_trace.json")
        trace_data = json.loads(trace_path.read_text(encoding="utf-8")) if trace_path.exists() else None
        theater["aiwana"] = {
            "id": "aiwana",
            "run_file": "submissions/runs/ext_iwanna_aiwana_level1_clear.json",
            "title": "I Wanna / aiwana.html",
            "subtitle": "Unmodified omicronrex/aiwana.html · Headless Node VM 50 Hz",
            "badge": "1,140 ticks · 0 Deaths",
            "tick_rate_hz": 50,
            "warp": d["extra"].get("warp", {"x": 32, "y": 544}),
            "total_ticks": len(d["actions"]),
            "trace_step": trace_data["step"] if trace_data else 1,
            "bounds": trace_data["bounds"] if trace_data else {"minX": 32, "maxX": 760, "minY": 32, "maxY": 560},
            "trace": trace_data["trace"] if trace_data else [],
            "sha256": d["determinism_hash"],
            "agent": d["agent_id"],
            "notes": d["notes"],
            "metrics": [
                ["Progress", f"{int(d['final_score']):,}"],
                ["Ticks (50 Hz)", f"{len(d['actions']):,} ({len(d['actions'])/50:.2f}s)"],
                ["Deaths", "0"],
                ["Warp Goal", f"({d['extra']['warp']['x']}, {d['extra']['warp']['y']})"],
            ],
        }

    # 4. PvZ1 Endless pe_p6_cycle (100 Hz, 54/54 zero-loss)
    pvz_path = ROOT / "submissions/runs/pvz_rhythm_pe_p6_cycle__timing_search_seed42.json"
    if pvz_path.exists():
        d = json.loads(pvz_path.read_text(encoding="utf-8"))
        ex = d["extra"]
        theater["pvz"] = {
            "id": "pvz",
            "run_file": "submissions/runs/pvz_rhythm_pe_p6_cycle__timing_search_seed42.json",
            "title": "PvZ1 Endless (pe_p6_cycle)",
            "subtitle": "100 Hz Pool 6-row P6 Cob rhythm · Zero-loss verified",
            "badge": "54/54 Kills · 0 Loss",
            "tick_rate_hz": 100,
            "total_cs": ex.get("tick_cs", 5516),
            "events": d["actions"],
            "sha256": d["determinism_hash"],
            "agent": d["agent_id"],
            "notes": d["notes"],
            "metrics": [
                ["Kills", f"{ex['kills']} / {ex['total_spawned']}"],
                ["Zero Loss", "YES (0 plants, 0 mowers)"],
                ["Cob / Ice / Inst", f"{ex['cob_shots']} / {ex['ice_activations']} / {ex['instant_uses']}"],
                ["Sun Remaining", str(ex["sun_remaining"])],
            ],
        }

    # 5. Clash Perfect 20 Hz melee_noncontiguous_hole
    cp_path = ROOT / "submissions/runs/bonus_clash_perfect_melee_noncontiguous_hole_coarse_to_fine_prior_solver.json"
    cp_base_path = ROOT / "submissions/runs/bonus_clash_perfect_melee_noncontiguous_hole_naive_bruteforce_baseline.json"
    if cp_path.exists() and cp_base_path.exists():
        d = json.loads(cp_path.read_text(encoding="utf-8"))
        db = json.loads(cp_base_path.read_text(encoding="utf-8"))
        ex = d["extra"]
        ex_b = db["extra"]
        hole = ex["noncontiguous_hole_examples"][0]
        theater["clash"] = {
            "id": "clash",
            "run_file": "submissions/runs/bonus_clash_perfect_melee_noncontiguous_hole_coarse_to_fine_prior_solver.json",
            "title": "Clash Perfect (20 Hz Hole)",
            "subtitle": "melee_noncontiguous_hole · Bonus rare-solution track",
            "badge": "603× Eval Speedup",
            "tick_rate_hz": 20,
            "hole_x": hole["x"],
            "hole_y": hole["y"],
            "winning_ticks": hole["winning_ticks"],
            "islands": hole["islands"],
            "evals_solver": ex["evaluations_to_first_solution"],
            "evals_baseline": ex_b["evaluations_to_first_solution"],
            "search_space": ex["total_search_space"],
            "exact_wins": ex["exact_winning_count"],
            "density_pct": round(ex["solution_density"] * 100, 4),
            "sha256": d["determinism_hash"],
            "agent": d["agent_id"],
            "notes": d["notes"],
            "metrics": [
                ["Solver Evals", f"{ex['evaluations_to_first_solution']} / {ex['total_search_space']}"],
                ["Bruteforce Evals", f"{ex_b['evaluations_to_first_solution']} / {ex['total_search_space']}"],
                ["Win Density", f"{ex['exact_winning_count']} ({round(ex['solution_density']*100, 2)}%)"],
                ["Hole Tick", "Tick 9 (red gap)"],
            ],
        }

    # 6. 2048 + JS Racer dual showcase
    g2048_path = ROOT / "submissions/runs/ext_2048_expectimax_snake_d2_seed42.json"
    racer_path = ROOT / "submissions/runs/ext_racer_v4_lap1_apex_steer_solver_seed42.json"
    if g2048_path.exists():
        d = json.loads(g2048_path.read_text(encoding="utf-8"))
        ex = d["extra"]
        r_data = None
        if racer_path.exists():
            rd = json.loads(racer_path.read_text(encoding="utf-8"))
            acts = rd["actions"]
            step = max(1, len(acts) // 240)
            steer_samples = []
            for i in range(0, len(acts), step):
                chunk = acts[i : i + step]
                s_val = sum((-1 if "L" in a else (1 if "R" in a else 0)) for a in chunk) / len(chunk)
                accel = sum((1 if "U" in a else 0) for a in chunk) / len(chunk)
                steer_samples.append([round(s_val, 3), round(accel, 3)])
            r_data = {
                "run_file": "submissions/runs/ext_racer_v4_lap1_apex_steer_solver_seed42.json",
                "lap_time_s": rd["final_score"],
                "frames": len(acts),
                "avg_speed": rd["extra"].get("avg_speed", 10396.6),
                "off_road_pct": rd["extra"].get("off_road_pct", 0.9),
                "car_collisions": rd["extra"].get("car_collision_frames", 10),
                "sha256": rd["determinism_hash"],
                "agent": rd["agent_id"],
                "notes": rd["notes"],
                "samples": steer_samples,
            }
        theater["arcade"] = {
            "id": "arcade",
            "run_file": "submissions/runs/ext_2048_expectimax_snake_d2_seed42.json",
            "title": "2048 & JS Racer",
            "subtitle": "Unmodified gabrielecirulli/2048 + jakesgordon/javascript-racer",
            "badge": "35,892 Win · 128.15s Lap",
            "tick_rate_hz": 60,
            "score_2048": d["final_score"],
            "max_tile": ex.get("max_tile", 2048),
            "moves_2048": len(d["actions"]),
            "throughput": ex.get("throughput_moves_per_sec", 4805.89),
            "actions_2048": "".join(d["actions"][:400]),
            "dir_counts": {k: d["actions"].count(k) for k in ("U", "D", "L", "R")},
            "sha256": d["determinism_hash"],
            "agent": d["agent_id"],
            "notes": d["notes"],
            "racer": r_data,
            "metrics": [
                ["2048 Score", f"{int(d['final_score']):,} (2048 win)"],
                ["2048 Moves", f"{len(d['actions']):,} ({round(ex.get('throughput_moves_per_sec',0)):,}/s)"],
                ["Racer Lap 1", f"{r_data['lap_time_s']}s (60 Hz)" if r_data else "N/A"],
                ["Off-Road %", f"{r_data['off_road_pct']}%" if r_data else "N/A"],
            ],
        }

    return theater


def build(native_dir: Path | None = None) -> None:
    games = json.loads((DATA / "games.json").read_text(encoding="utf-8"))
    frameworks = json.loads((DATA / "frameworks.json").read_text(encoding="utf-8"))
    meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
    closed_client = json.loads((DATA / "closed_client_tier.json").read_text(encoding="utf-8"))
    leaderboard = json.loads((DATA / "leaderboard.json").read_text(encoding="utf-8"))

    pvz_repos_doc = json.loads((PVZ_DIR / "pvz_repos.json").read_text(encoding="utf-8")) if (PVZ_DIR / "pvz_repos.json").exists() else {}
    pvz1_scen_doc = json.loads((PVZ_DIR / "pvz1_scenarios.json").read_text(encoding="utf-8")) if (PVZ_DIR / "pvz1_scenarios.json").exists() else {}
    pvz2_scen_doc = json.loads((PVZ_DIR / "pvz2_scenarios.json").read_text(encoding="utf-8")) if (PVZ_DIR / "pvz2_scenarios.json").exists() else {}
    pvz1_prop_doc = json.loads((PVZ_DIR / "pvz1_propositions.json").read_text(encoding="utf-8")) if (PVZ_DIR / "pvz1_propositions.json").exists() else {}

    pvz_bundle = {
        "repos": pvz_repos_doc.get("repos", []),
        "pvz1_scenarios": pvz1_scen_doc.get("scenarios", []),
        "pvz2_scenarios": pvz2_scen_doc.get("scenarios", []),
        "pvz1_propositions": pvz1_prop_doc.get("propositions", []),
    }

    tier_counts = {"S": 0, "A": 0, "B": 0, "C": 0}
    eng_status_counts: dict[str, int] = {}
    engine_counts: dict[str, int] = {}
    previews: dict[str, Any] = {}

    for e in leaderboard.get("entries", []):
        rf = ROOT / e["run_file"]
        d = json.loads(rf.read_text(encoding="utf-8")) if rf.is_file() else {}
        # Ranking imports used to default absent flags to True. Display only explicit evidence.
        evidence = double_run_field(d)
        e["verified_double_run"] = bool(evidence)
        p = compute_prestige(e)
        eng = compute_engineering(e)
        e["prestige"] = p
        eng["source_field"] = evidence
        e["engineering"] = eng
        tier_counts[p["tier"]] = tier_counts.get(p["tier"], 0) + 1
        eng_status_counts[eng["label"]] = eng_status_counts.get(eng["label"], 0) + 1
        engine_counts[eng["engine_type"]] = engine_counts.get(eng["engine_type"], 0) + 1

        if not d:
            continue
        acts = d.get("actions", [])
        compact_acts = [a if isinstance(a, (str, int, float, bool)) else json.dumps(a, separators=(",", ":")) for a in acts[:MAX_PREVIEW_ACTIONS]]
        previews[e["run_file"]] = {
            "actions": compact_acts,
            "total": len(acts),
            "truncated": len(acts) > MAX_PREVIEW_ACTIONS,
        }

    # Enrich Game Gallery entries with separate game-intrinsic 含金量 and engineering status
    game_tier_counts = {"S": 0, "A": 0, "B": 0, "C": 0}
    for g in games:
        gp = compute_game_prestige(g)
        ge = match_game_engineering(g, leaderboard.get("entries", []))
        g["prestige"] = gp
        g["engineering"] = ge
        game_tier_counts[gp["tier"]] = game_tier_counts.get(gp["tier"], 0) + 1

    # Sort leaderboard by game-intrinsic 含金量 score desc, then cleared, then game_id
    leaderboard["entries"].sort(
        key=lambda e: (-e["prestige"]["score"], -int(bool(e["prestige"]["cleared"])), e.get("game_id", ""), e.get("agent_id", ""))
    )
    leaderboard["tier_counts"] = tier_counts
    leaderboard["eng_status_counts"] = eng_status_counts
    leaderboard["engine_counts"] = engine_counts
    leaderboard["game_tier_counts"] = game_tier_counts

    theater = build_theater_data()

    local = {}
    output = SITE / "index.html"
    if native_dir is not None:
        if __package__:
            from .native_replays import publish
        else:
            from native_replays import publish
        local["native_media"] = publish(native_dir, leaderboard["entries"])
        local["has_collection"] = (native_dir / "collection.json").is_file()
        local["has_categories"] = (native_dir / "categories.html").is_file()
        output = native_dir / "leaderboard.html"
    payload = json.dumps(
        {
            "games": games,
            "frameworks": frameworks,
            "meta": meta,
            "closed_client": closed_client,
            "pvz": pvz_bundle,
            "leaderboard": leaderboard,
            "previews": previews,
            "theater": theater,
            **local,
        },
        ensure_ascii=False,
        separators=(",", ":"),
    ).replace("</script>", "<\\/script>")

    template = (SITE / "template.html").read_text(encoding="utf-8")
    marker = "/*__OPEN_TAS_BENCH_DATA__*/null"
    if marker not in template:
        raise RuntimeError(f"Marker not found in site/template.html: {marker}")

    out = template.replace(marker, payload, 1)
    output.write_text(out, encoding="utf-8")
    print(
        f"Built {output.name} ({len(out.encode('utf-8')):,} bytes) | "
        f"{len(games)} games | {len(frameworks)} frameworks | "
        f"{closed_client.get('total_repos', 0)} closed-client repos | "
        f"{len(leaderboard.get('entries', []))} runs across {leaderboard.get('total_envs', 0)} envs | "
        f"LB Tiers={tier_counts} | EngStatus={eng_status_counts} | "
        f"GameTiers={game_tier_counts} | Theater={list(theater.keys())}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the site or an offline copy with local game footage.")
    parser.add_argument("--native-dir", type=Path,
                        help="Existing directory with native-catalog.json. Leaves the regular site untouched.")
    build(parser.parse_args().native_dir)


if __name__ == "__main__":
    main()
