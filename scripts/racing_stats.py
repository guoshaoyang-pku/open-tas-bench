#!/usr/bin/env python3
"""Compare finished runs on identical tracks and settings, preserving their original metrics.

Use build(root) to get a report. The command line writes JSON to stdout unless
--output is given. This is a static comparison of the archived adapter runs.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from collections import Counter, defaultdict
from decimal import Decimal
from itertools import accumulate
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATEGORY = "data/game_categories.json"
BOARD = "data/leaderboard.json"
# game_id -> exact primary metric, unit, frequency, lap count field (None = stage),
# required extra fields identifying the course and rules. Never infer time from a score.
SPECS = {
    "ext_c_tmnf_c": ("finish_time_ms (100 Hz tick * 10 ms; lower is better)", "ms", 100, None,
                     "finish_dist_m total_checkpoints upstream_commit fp_flags asset_note tick_hz"),
    "ext_cpp_ai_racing_benchmark": ("lap_time_s", "s", 120, "target_laps",
                                    "total_gates_needed action_encoding"),
    "ext_js_codex_3d_racing": ("finish_time_s", "s", 60, "total_laps",
                               "map_id map_name checkpoints_cleared"),
    "ext_js_neon_roads": ("ticks", "ticks", 120, None,
                          "world_id world_name level_name rows distance_units gravity oxygen_start fuel_start par_time_s jump_assist action_encoding"),
    "ext_js_pocket_turbo_kingdom": ("seconds", "s", 60, "laps_target",
                                    "track_name track_length_m kart_id mode checkpoints_per_lap settle_ticks countdown_ticks action_encoding commit_sha_full"),
    "ext_js_raceforge": ("race_time_sec", "s", 60, "laps",
                         "track_id track_seed car_id track_length obstacles"),
    "ext_js_scenoco_three_race": ("frames_to_finish", "frames", 60, "laps", "game"),
    "ext_js_slotcarsim": ("ticks", "ticks", 120, "target_laps",
                          "track track_display_name lane lane_length_m stickiness"),
    "ext_js_topdown_car": ("lap_time_s", "s", 60, 1, "preset_id"),
    "ext_js_unicorn_drift": ("race_time_sec (lower is better)", "s", 60, "laps",
                             "track_len target_dist"),
    "ext_js_velocity_rush": ("finish_time_s", "s", 120, "laps",
                             "scenario car_id lap_length_m checkpoints_total"),
    "ext_py_ghostline_racer": ("lap_time_s", "s", 60, 1, "cp_reached"),
    "drift_race_2d": ("frames_to_finish", "frames", 60, 1, "level_id total_checkpoints"),
    "ext_js_neuro_racer_lab": ("lap_ticks", "ticks", 60, 1, "track track_length_px track_width_px"),
    "ext_js_night_rally": ("stage_time_seconds", "s", 120, None, "preset start_step"),
    "javascript-racer": ("lap_time_s", "s", 60, 1, "variant dt_s track_length segment_count"),
}
# Preserve extra constraints if introduced by a producer. Velocity Rush's "mode"
# is the controller role, not a game mode (explicitly checked below).
RULE_KEYS = """rules ruleset rule_set rules_id rules_hash version_id variant difficulty
track track_seed track_id track_name course_id course_seed map_id map_seed seed
car car_id kart_id vehicle_id lane player_slot rival_slot rival_car player_car assist
lap_count laps target_laps laps_target total_laps preset preset_id start_type start_grid
weather traffic traffic_cars opponents opponent_count physics_version physics_seed
timer timing_mode time_limit max_ticks max_frames_budget dt_s game_mode mode
jump_assist collision_limit max_crashes zero_crash allow_resets allow_shortcuts
upstream_repo repo_url upstream_commit""".split()

SKIP = {
    "non_time": "分数、进度、剩余时间得分或回合数，不能作为完赛用时。",
    "incomplete": "未完成目标、超时或违反本关条件，含未通过硬核阈值的单圈。",
    "marble": "弹珠默认释放和搜索策略的关卡 ID 分开，且允许改变释放槽位。不合并关卡。",
    "duel": "Drift Duel 的动作摘要覆盖双方完赛，文件只保存玩家过线前动作，无法以该摘要核对本地序列。榜单也未标出 baseline。",
    "unsupported": "没有审核过该环境或指标的计时规则。",
    "unverified": "未声明双跑一致，或存在相反的校验标记。",
    "invalid": "缺少必要的赛道、圈数、规则或计时证据，或字段相互矛盾。",
}
UNIT_ZH = {"s": "秒", "ms": "毫秒", "ticks": "tick", "frames": "帧"}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def load_run(root, entry):
    """Fail closed on wrong binding. Never read an arbitrary leaderboard path."""
    path = entry["run_file"]
    require(re.fullmatch(r"submissions/runs/[^/\\]+\.json", path), f"非法 run_file {path}")
    file = root / path
    require(file.resolve() == file, f"禁止符号链接 {path}")
    data = file.read_bytes()
    run = json.loads(data)
    for key in ("game_id", "level_id", "agent_id", "rng_seed", "tick_rate_hz", "metric_label",
                "higher_is_better", "final_score", "frames_or_moves", "verified_double_run",
                "verified_at", "determinism_hash", "extra"):
        require(key in run and key in entry and run[key] == entry[key]
                and type(run[key]) is type(entry[key])
                and (key != "extra" or compact(run[key]) == compact(entry[key])), f"{path} 与榜单不一致 {key}")
    for key in ("agent_tier", "commit_sha", "notes"):
        if key in run and key in entry:
            require(run[key] == entry[key], f"{path} 与榜单不一致 {key}")
    actions = run["actions"]
    require(isinstance(actions, list) and len(actions) == entry["action_count"], f"{path} 动作数不一致")
    require(re.fullmatch(r"sha256:[0-9a-f]{64}", run["determinism_hash"]), f"{path} 状态摘要格式异常")
    require(re.fullmatch(r"[0-9a-f]{7,40}", run["commit_sha"]), f"{path} 缺版本")
    # For audited timed formats with an action hash, the producer hashes compact JSON.
    hashes = [s["actions_sha256"] for s in (run, run["extra"]) if "actions_sha256" in s]
    checked = False
    if entry["game_id"] in SPECS and hashes:
        actual = "sha256:" + sha(compact(actions).encode())
        require(all(h == actual for h in hashes), f"{path} 动作摘要不一致")
        checked = True
    if entry["game_id"] in ("ext_js_night_rally", "ext_js_neuro_racer_lab"):
        require(all(type(a[0]) is int and a[0] > 0 for a in actions)
                and sum(a[0] for a in actions) == entry["frames_or_moves"], f"{path} 压缩动作长度不一致")
    elif entry["game_id"] in SPECS:
        require(len(actions) == entry["frames_or_moves"], f"{path} 动作帧数不一致")
    return dict(entry, extra=run["extra"], commit_sha=run["commit_sha"], run_sha256=sha(data),
                actions_sha256_checked=checked,
                raw_failed=any(run.get(k) is False for k in ("cleared", "solved", "finished", "is_cleared")))


def positive(n):
    return type(n) in (float, int) and math.isfinite(n) and n > 0


def clock_ok(e, laps):
    """Check actual completion and the adapter's clock, not generic site clearance."""
    x = e["extra"]
    game, level, rate = e["game_id"], e["level_id"], e["tick_rate_hz"]
    value, frames = e["final_score"], e["frames_or_moves"]

    def timed(field, digits=6, ticks=frames):
        return x[field] == value and abs(value - ticks / rate) <= 0.51 * 10**(-digits)

    def splits(field, resolution=1e-6, total=True):
        parts = x[field]
        return (isinstance(parts, list) and len(parts) == laps and all(map(positive, parts))
                and (not total or abs(sum(parts) - value) <= (laps + 1) * resolution * 0.51))

    if game == "ext_js_pocket_turbo_kingdom":
        return (x["finished"] is True and x["mode"] == "time" and x["lap_completed"] == laps
                and x["commit_sha_full"] == e["commit_sha"] and x["checkpoints_per_lap"] == 16
                and level == f"valley_time_{x['kart_id']}_{laps}lap" and splits("lap_times_sec")
                and abs(value - frames / rate) < 0.00000051)
    if game == "ext_py_ghostline_racer":
        return (x["cleared"] is True and x["solved"] is True and x["cp_reached"] == 4
                and len(x["splits_s"]) == 4 and x["wall_hits"] == x["wall_scrape_time_s"] == 0
                and frames == x["lap_ticks"] + 1 and 0 <= x["finish_fraction"] <= 1
                and timed("lap_time_s", ticks=x["lap_ticks"] - 1 + x["finish_fraction"]))
    if game == "ext_js_scenoco_three_race":
        return (x["game"] == "race" and level == f"circuit_{laps}laps" and x["solved"] is True
                and x["finished"] is True and x["end_reason"] == x["endReason"] == "finished"
                and x["frame"] == frames == value and abs(x["timeS"] - frames / rate) <= 0.000051)
    if game == "ext_js_unicorn_drift":
        # core/player.mjs: a 3 s countdown reaches zero after 181 subtractions
        # of 1/60 in binary64; the finish tick snapshots lastTime before += dt.
        return (x["finished"] is True and x["crashes"] == 0 and x["dist"] >= x["target_dist"]
                and abs(x["track_len"] * laps - x["target_dist"]) < 0.00001
                and level == f"rainbow_oval_{laps}lap_0crash" and x["ticks"] == frames
                and timed("race_time_sec", ticks=frames - 182))
    if game == "ext_js_slotcarsim":
        durations = x["lap_durations_ticks"]
        return (x["completed"] is True and x["deslots"] == x["reslots"] == 0
                and level == f"{x['track']}_lane{x['lane']}_{laps}lap"
                and len(durations) == laps and all(map(positive, durations))
                and list(accumulate(durations)) == x["lap_ticks"] and sum(durations) == frames == value
                and abs(x["total_time_sec"] - frames / rate) < 0.00000051)
    if game == "ext_c_tmnf_c":
        return (x["cleared"] is True and x["finished"] is True and x["tick_hz"] == rate
                and x["upstream_commit"] == e["commit_sha"] and x["progress_m"] >= x["finish_dist_m"]
                and x["checkpoints"] == x["total_checkpoints"] == 3 and x["ticks"] == frames
                and x["finish_time_ms"] == value == frames * 10 and x["finish_time_sec"] == value / 1000)
    if game == "ext_cpp_ai_racing_benchmark":
        # The standing-start total includes the approach to the lap timing line.
        return (x["solved"] is True and x["finished"] is True and x["laps_completed"] == laps
                and level == f"passo_del_mare_{laps}lap_standing" and splits("lap_times_s", total=False)
                and x["gates_passed"] == x["total_gates_needed"] == 20 * laps + 1
                and x["wall_collisions"] == x["off_track_ticks"] == 0 and sum(x["lap_times_s"]) < value
                and abs(value - frames / rate) < 0.000011)
    if game == "ext_js_raceforge":
        # raceProgress.js appends a split only at the last ordered checkpoint.
        return (level == f"{x['track_id']}_{laps}lap_0crash" and x["collisions"] == 0
                and x["ticks"] == frames and splits("lap_times_sec") and timed("race_time_sec"))
    if game == "ext_js_neon_roads":
        return (x["cleared"] is True and x["phase"] == "finished" and x["jump_assist"] is False
                and x["deaths"] == 0 and x["tape_roundtrip_ok"] is True and x["ticks"] == frames == value
                and abs(x["time_s"] - value / rate) < 0.00000051)
    if game == "ext_js_codex_3d_racing":
        n = {"city-circuit": 12, "desert-sprint": 10}[x["map_id"]]
        return (x["finished"] is True and x["finish_ticks"] == frames and x["checkpoints_cleared"] == n * laps
                and level == f"{x['map_id'].replace('-', '_')}_{laps}lap_seed{e['rng_seed']}"
                and splits("lap_times_s", 0.0001) and timed("finish_time_s", 4))
    if game == "ext_js_velocity_rush":
        return (x["scenario"] == level == f"circuit_{laps}lap_{x['car_id']}" and x["finished"] is True
                and x["mode"] == {"baseline": "baseline", "solver": "tas"}[e["agent_tier"]]
                and x["checkpoints_total"] == 24 * laps and x["crashes"] == x["wall_hits"] == x["respawns"] == 0
                and x["finish_ticks"] == frames and splits("lap_times_s", 0.001) and timed("finish_time_s", 3))
    if game == "ext_js_topdown_car":
        return (x["lap_completed"] is True and x["crashes"] == 0 and x["sector_reached"] == 3
                and x["lap_tick"] == frames and timed("lap_time_s", 4))
    if game == "ext_js_neuro_racer_lab":
        return (x["completed"] is True and x["outcome"] == "lap" and x["track"] == level
                and x["lap_ticks"] == x["ticks"] == frames == value)
    if game == "ext_js_night_rally":
        return (x["finished"] is True and x["needs_restart"] is False
                and level == f"stage_seed_{e['rng_seed']}" and x["finish_step"] == frames
                and timed("stage_time_s", ticks=frames - x["start_step"]))
    if game == "drift_race_2d":
        return (x["finished"] is True and x["level_id"] == level == "hairpin-1lap"
                and x["checkpoints_cleared"] == x["total_checkpoints"] == 4 and x["frames"] == frames == value)
    if game == "javascript-racer":
        return (x["completed_lap"] is True and level == "v4_final_lap1" and x["lap_time_s"] == value
                and x["cumulative_distance"] >= x["track_length"] and x["double_run_hash_run1"] == x["double_run_hash_run2"])
    return False


def assess(e):
    """Return (full comparison key, None) or (None, reason)."""
    game, x = e["game_id"], e["extra"]
    if e["higher_is_better"] is not False or e["metric_label"].startswith("turns_"):
        return None, "non_time"
    if game in ("ext_js_marble_race", "ext_js_drift_duel"):
        return None, "marble" if game == "ext_js_marble_race" else "duel"
    if e["verified_double_run"] is not True or any(x.get(k, True) is not True for k in
            ("double_run_hash_match", "double_run_actions_match", "determinism_verified", "tape_roundtrip_ok")):
        return None, "unverified"
    if (e.get("raw_failed") or any(x.get(k) is False for k in (
            "solved", "finished", "completed", "cleared", "won", "win", "completed_lap", "lap_completed"))
            or any(x.get(k) is True for k in ("failed", "lost", "needs_restart", "crashed", "budget_exhausted"))
            or x.get("failed_criteria") or str(x.get("status", "")).lower() in ("failed", "timeout", "dead", "unsolved", "lost", "budget_exceeded")
            or x.get("phase") in ("crashed", "failed", "timeout")
            or x.get("end_reason") in ("max_ticks", "timeout", "crashed", "failed")):
        return None, "incomplete"
    if game not in SPECS or SPECS[game][0] != e["metric_label"]:
        return None, "unsupported"
    label, unit, rate, lap_key, fields = SPECS[game]
    try:
        laps = x[lap_key] if isinstance(lap_key, str) else lap_key
        if (e["tick_rate_hz"] != rate or type(e["rng_seed"]) is not int or not e["level_id"]
                or not positive(e["final_score"]) or not positive(e["frames_or_moves"])
                or type(e["frames_or_moves"]) is not int or not e["action_count"]
                or e["agent_tier"] not in ("baseline", "solver")
                or (laps is not None and (type(laps) is not int or laps <= 0))
                or (isinstance(lap_key, str) and laps is None)
                or not clock_ok(e, laps)):
            return None, "invalid"
        keys = set(fields.split()) | (set(RULE_KEYS) & x.keys())
        if game == "ext_js_velocity_rush":
            keys.discard("mode")
        rules = {k: x[k] for k in sorted(keys)}
        if any(v is None or v == "" for v in rules.values()):
            return None, "invalid"
        return dict(game_id=game, level_id=e["level_id"], rng_seed=e["rng_seed"],
                    tick_rate_hz=rate, commit_sha=e["commit_sha"], laps=laps, metric_label=label,
                    unit=unit, rules=rules), None
    except (KeyError, TypeError, ValueError, ArithmeticError):
        return None, "invalid"


def source(e):
    keys = ("run_file", "agent_id", "agent_tier", "final_score", "frames_or_moves", "action_count",
            "verified_double_run", "verified_at", "determinism_hash", "run_sha256", "actions_sha256_checked")
    return {k: e[k] for k in keys}


def rank(key, entries):
    ordered = sorted(entries, key=lambda e: (e["final_score"], e["run_file"]))
    baseline = next((e for e in ordered if e["agent_tier"] == "baseline"), None)
    solver = next((e for e in ordered if e["agent_tier"] == "solver"), None)
    best = ordered[0]
    tied = [e["run_file"] for e in ordered if e["final_score"] == best["final_score"]]
    out = dict(key, eligible_runs=len(entries), pb=source(best), equal_best_files=tied,
               baseline=source(baseline) if baseline else None)
    if not baseline or not solver:
        out["result"] = "no_baseline" if not baseline else "no_solver"
        return out
    b, p = (Decimal(str(e["final_score"])) for e in (baseline, solver))
    out["result"] = "improved" if b > p else "tied" if b == p else "baseline_best"
    if b >= p:
        out["pb"] = source(solver)
        out["saved"] = float(b - p) if key["unit"] == "s" else int(b - p)
        out["reduction_pct"] = float(round((b - p) * 100 / b, 2))
    return out


# Editorial selection by identity, independent of measured values. All numbers and
# supporting details come from the actual pair. One example per environment.
FEATURES = [
    ("ext_js_pocket_turbo_kingdom", "valley_time_wisp_3lap", 42,
     "发条蘑菇山谷 · Wisp", "同一辆 Wisp 跑计时赛，每圈 16 个检查点，倒计时与起步设置一致。",
     "两次都没有重置。加速触发 {boost_events} 次，其中小涡轮释放 {mini_turbo_releases} 次。"),
    ("ext_py_ghostline_racer", "track_01_easy_loop", 42,
     "Ghostline · 一号环道", "通过全部 4 个检查点且无擦墙，按过线瞬间插值计时。",
     "两条路线各用了两次加速。行驶距离为 {path_distance} 个游戏单位。"),
    ("ext_js_scenoco_three_race", "circuit_3laps", 42,
     "Scenoco · 三圈环赛", "同一环道，均跑完规定圈数，使用过线帧数。",
     "两条路线都没有驶出赛道，计时器读数为 {timeS} 秒。"),
    ("ext_js_unicorn_drift", "rainbow_oval_2lap_0crash", 42,
     "Unicorn Drift · 彩虹椭圆赛道", "两圈零碰撞，采用游戏内完赛时间，排除起跑倒计时。",
     "漂移加速 {drift_boost_count} 次，压过加速带 {boost_pad_hits} 次。"),
    ("ext_c_tmnf_c", "tmnf_c_synthetic_chicane", 0,
     "TMNF-C · 合成 S 弯", "使用合成测试赛段，通过 3 个检查点。每个模拟步为 10 毫秒。",
     "离开赛道的模拟步数为 {off_track_ticks}，完赛步数为 {ticks}。"),
    ("ext_js_raceforge", "ironvale_4lap_0crash", 42,
     "RaceForge · Ironvale", "赛道种子 4471，使用 balanced 车型，零碰撞。逐圈用时齐全，合计与完赛时间相符。",
     "驶离道路的模拟步数为 {off_road_ticks}，最快单圈为 {best_lap_sec} 秒。"),
    ("ext_js_velocity_rush", "circuit_2lap_r34", 20260917,
     "Velocity Rush · R34", "同车两圈共 48 个检查点，零撞墙、零重生。秒数按榜单精度展示。",
     "氮气开启 {nitro_ticks} 个模拟步，全程共 {finish_ticks} 步。"),
    ("ext_cpp_ai_racing_benchmark", "passo_del_mare_2lap_standing", 20261221,
     "Passo del Mare · 静止起步", "两圈通过 41 道门且无碰墙、无出界，主计时包含起步段。",
     "全程没有逆行，最高车速为 {max_speed_kmh} 公里/时。"),
    ("ext_js_slotcarsim", "oval_lane0_3lap", 1,
     "SlotCarSim · 经典椭圆赛道", "0 号车道，使用真实抓地模式（authentic）。三圈均未脱轨，逐圈步数与总步数一致。",
     "最快单圈为 {best_lap_ticks} tick。"),
    ("ext_js_neon_roads", "w4r3", 0,
     "Neon Roads · Overdrive", "重力及初始氧气、燃料相同，关闭辅助跳跃，两次均抵达终点。",
     "跳跃 {jump_count} 次，加速持续 {boost_ticks} 个模拟步。"),
]


# Facts used in the editorial text must hold for both runs, even after a refresh.
FEATURE_FACTS = {
    "ext_js_pocket_turbo_kingdom": {"resets": 0, "kart_id": "wisp", "track_name": "发条蘑菇山谷"},
    "ext_py_ghostline_racer": {"boosts_used": 2},
    "ext_js_scenoco_three_race": {"offRoadFrames": 0},
    "ext_js_raceforge": {"track_seed": 4471, "car_id": "balanced"},
    "ext_cpp_ai_racing_benchmark": {"wrong_way_ticks": 0},
    "ext_js_slotcarsim": {"stickiness": "authentic", "lane": 0},
    "ext_js_neon_roads": {"level_name": "Overdrive"},
}


def select(pbs, by_path):
    cards = []
    for game, level, seed, title, details, story in FEATURES:
        matches = [r for r in pbs if r["result"] == "improved" and
                   (r["game_id"], r["level_id"], r["rng_seed"]) == (game, level, seed)]
        if len(matches) != 1:
            continue
        row = matches[0]
        first, last = (by_path[row[k]["run_file"]] for k in ("baseline", "pb"))
        a, b = first["extra"], last["extra"]
        keys = re.findall(r"\{(\w+)\}", story)
        facts = FEATURE_FACTS.get(game, {})
        if any(a.get(k) != v or b.get(k) != v for k, v in facts.items()):
            continue
        evidence = {k: [a[k], b[k]] for k in [*keys, *facts]}
        changes = {k: f"{u} → {v}" for k, (u, v) in evidence.items()}
        distance = f"{row['laps']} 圈" if row["laps"] else "单赛段"
        unit = UNIT_ZH[row["unit"]]
        summary = (f"{first['final_score']} → {last['final_score']} {unit}，"
                   f"节省 {row['saved']} {unit}（{row['reduction_pct']:.2f}%）。" + story.format(**changes))
        conditions = f"{distance} · 种子 {seed} · {row['tick_rate_hz']} Hz。{details}"
        cards.append(dict(row, title_zh=title, conditions_zh=conditions,
                          summary_zh=summary, evidence=evidence, unit_zh=unit))
    return cards


def build(root):
    root = Path(root).resolve()
    cat_bytes, board_bytes = (root / CATEGORY).read_bytes(), (root / BOARD).read_bytes()
    report, board = json.loads(cat_bytes), json.loads(board_bytes)
    require(report["source_sha256"][BOARD] == sha(board_bytes), "分类对应的榜单摘要过期")
    category, = [c for c in report["categories"] if c["id"] == "racing" and c["name"] == "竞速与驾驶"]
    ids = set(category["game_ids"])
    env = {e["game_id"]: e for e in report["environments"] if e["category_id"] == "racing"}
    require(ids == set(env) and len(ids) == len(category["game_ids"]), "分类环境列表不一致")
    by_path, groups, skipped, by_game = {}, defaultdict(list), defaultdict(list), defaultdict(list)
    for e in board["entries"]:
        game = e["game_id"]
        if game not in ids:
            continue
        path = e["run_file"]
        require(path not in by_path, f"同一文件重复引用 {path}")
        record = load_run(root, e)
        by_path[path] = record
        by_game[game].append(record)
        key, reason = assess(record)
        if reason:
            skipped[reason].append(path)
        else:
            groups[compact(key)].append(record)

    counts = Counter(environments=len(ids), catalog_entries=len(set(category["catalog_repos"])))
    environments = []
    pbs = [rank(json.loads(k), groups[k]) for k in sorted(groups)]
    for game in sorted(ids):
        runs, data = by_game[game], env[game]
        nonempty = sum(e["action_count"] > 0 for e in runs)
        observed = dict(levels=len({e["level_id"] for e in runs}), runs=len(runs), replays=len(runs),
                        nonempty_replays=nonempty, empty_replays=len(runs) - nonempty)
        require(runs and all(data[k] == v for k, v in observed.items()), f"{game} 分类计数不一致")
        # Retain the site's published clearance fields without redefining a race finish.
        observed.update(cleared_runs=data["cleared_runs"], cleared_levels=data["cleared_levels"])
        counts.update(observed)
        counts["cleared_environments"] += int(data["cleared_runs"] > 0)
        results = [p for p in pbs if p["game_id"] == game]
        environments.append(dict(game_id=game, **observed,
                                 eligible_runs=sum(p["eligible_runs"] for p in results),
                                 pb_groups=len(results), results=dict(Counter(p["result"] for p in results))))
    require(dict(counts) == category["counts"], "竞速分类总计不一致")
    outcomes = Counter(p["result"] for p in pbs)
    eligible = sum(map(len, groups.values()))
    cards = select(pbs, by_path)
    return {
        "schema_version": 1,
        "sources": {"sha256": {CATEGORY: sha(cat_bytes), BOARD: sha(board_bytes)},
                    "board_generated_at": board["generated_at"],
                    "run_manifest_sha256": sha(compact(sorted((p, r["run_sha256"]) for p, r in by_path.items())).encode())},
        "category": {"id": category["id"], "name": category["name"], "counts": dict(counts)},
        "timing": {"eligible_runs": eligible, "excluded_runs": len(by_path) - eligible,
                   "pb_groups": len(pbs), "pb_environments": len({p["game_id"] for p in pbs}),
                   "paired_groups": sum(outcomes[k] for k in ("improved", "tied", "baseline_best")),
                   "paired_environments": len({p["game_id"] for p in pbs if p["result"] in ("improved", "tied", "baseline_best")}),
                   "results": dict(outcomes), "highlights": len(cards),
                   "eligible_actions_sha256_checked": sum(e["actions_sha256_checked"] for g in groups.values() for e in g)},
        "definitions_zh": {
            "category": "目录仓库、环境、关卡分别计数。关卡按原始 (game_id, level_id) 去重。cleared 系列沿用分类文件的站点达标统计。",
            "pb": "PB 指当前榜单内通过本脚本静态筛选的同条件最短完赛记录，不代表世界纪录。无合格基线的 PB 单列。并列文件全部保留。",
            "conditions": "必须同环境、原始关卡 ID、游戏版本、随机种子、圈数或赛段、赛道及规则字段、计时指标和频率。只接受越低越好的已知计时指标。",
            "comparison": "前值取榜单 baseline 中最快的有效完赛，后值取同组最佳 solver。节省量为前值减后值，缩时百分比以基线为分母。并列不计缩时。精选按环境各取一例，不作跨赛道排名。",
            "verification": "逐份核对本地 run 与榜单、动作数、版本、计时及完成证据。双跑标记沿用提交记录，未启动游戏或独立复跑。actions_sha256_checked 仅指已重算并匹配动作摘要。"
        },
        "highlights": cards, "pbs": pbs, "environments": environments,
        "exclusions": {k: {"count": len(v), "reason_zh": SKIP[k], "run_files": sorted(v)}
                       for k, v in sorted(skipped.items())},
    }


def render(document):
    return json.dumps(document, indent=2, ensure_ascii=False, allow_nan=False) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=ROOT, type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = render(build(args.root))
    if args.output:
        args.output.write_text(result, encoding="utf-8")
    else:
        print(result, end="")
