#!/usr/bin/env python3
"""Validate open-tas-bench catalogs, closed-client tier, canonical replays, and leaderboard."""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
RUNS_DIR = ROOT / "submissions" / "runs"
REPLAY_SCHEMA_PATH = ROOT / "harness" / "schema" / "replay.schema.json"
LEADERBOARD_PATH = DATA_DIR / "leaderboard.json"
CLOSED_CLIENT_PATH = DATA_DIR / "closed_client_tier.json"

SHA256_RE = re.compile(r"^sha256:[0-9a-f]{64}$")

VALID_TIERS = {"permissive", "copyleft", "asset_restricted", "unlicensed", "closed_client_open_core"}
VALID_CATEGORIES = {
    "Platformers / Climbers / Rage",
    "Racing / Time-Trial / Movement / Physics-Sport",
    "Puzzle / Sokoban / Logic / Combinatorial",
    "Action / Bullet-Hell / Boss-Rush / Roguelike",
    "Web / HTML5 / JS / TS / WASM",
    "Godot / LÖVE / Pygame / Rust",
    "Strategy / Factory / Tycoon / Tactics / 4X",
    "Rhythm / Arena-FPS / Sandbox / Arcade / RPG",
    "I Wanna / IWBTG",
}

REQUIRED_GAME_FIELDS = [
    "name", "repo_url", "category", "license_tier", "license_detail",
    "language_engine", "genre", "optimization_objective",
    "tas_replay_support", "determinism_notes", "spectator_appeal", "spectator_reason",
]
REQUIRED_FW_FIELDS = [
    "name", "repo_url", "role", "license_tier", "license_detail", "language_engine", "summary",
]


def validate_games(path: Path) -> tuple[int, list[str]]:
    errors: list[str] = []
    if not path.exists():
        return 0, [f"Missing file: {path}"]
    games = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(games, list):
        return 0, [f"{path.name} must be a JSON array"]
    seen_urls: set[str] = set()
    for i, g in enumerate(games):
        label = g.get("name", f"index[{i}]")
        for field in REQUIRED_GAME_FIELDS:
            if field not in g or g[field] in (None, ""):
                errors.append(f"games[{label}]: missing required field '{field}'")
        if g.get("license_tier") not in VALID_TIERS:
            errors.append(f"games[{label}]: invalid license_tier '{g.get('license_tier')}'")
        if g.get("category") not in VALID_CATEGORIES:
            errors.append(f"games[{label}]: invalid category '{g.get('category')}'")
        appeal = g.get("spectator_appeal")
        if not isinstance(appeal, int) or not (1 <= appeal <= 5):
            errors.append(f"games[{label}]: spectator_appeal must be int 1..5 (got {appeal!r})")
        url = (g.get("repo_url") or "").rstrip("/").lower()
        if url in seen_urls:
            errors.append(f"games[{label}]: duplicate repo_url '{url}'")
        seen_urls.add(url)
    return len(games), errors


def validate_frameworks(path: Path) -> tuple[int, list[str]]:
    errors: list[str] = []
    if not path.exists():
        return 0, [f"Missing file: {path}"]
    fws = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(fws, list):
        return 0, [f"{path.name} must be a JSON array"]
    seen_urls: set[str] = set()
    for i, fw in enumerate(fws):
        label = fw.get("name", f"index[{i}]")
        for field in REQUIRED_FW_FIELDS:
            if field not in fw or fw[field] in (None, ""):
                errors.append(f"frameworks[{label}]: missing required field '{field}'")
        if fw.get("license_tier") not in VALID_TIERS:
            errors.append(f"frameworks[{label}]: invalid license_tier '{fw.get('license_tier')}'")
        url = (fw.get("repo_url") or "").rstrip("/").lower()
        if url in seen_urls:
            errors.append(f"frameworks[{label}]: duplicate repo_url '{url}'")
        seen_urls.add(url)
    return len(fws), errors


def validate_closed_client(path: Path) -> tuple[int, int, list[str]]:
    errors: list[str] = []
    if not path.exists():
        return 0, 0, [f"Missing file: {path}"]
    d = json.loads(path.read_text(encoding="utf-8"))
    entries = d.get("entries")
    if not isinstance(entries, list):
        return 0, 0, ["closed_client_tier.json: 'entries' must be a list"]
    seen: set[str] = set()
    for e in entries:
        label = e.get("name", "?")
        if e.get("license_tier") != "closed_client_open_core":
            errors.append(f"closed_client[{label}]: expected license_tier 'closed_client_open_core'")
        u = (e.get("repo_url") or "").rstrip("/").lower()
        if u in seen:
            errors.append(f"closed_client[{label}]: duplicate repo_url '{u}'")
        seen.add(u)
    sc = d.get("scripted_combat_scenarios", {})
    total_sc = int(sc.get("counts", {}).get("total_scenarios", 0))
    return len(entries), total_sc, errors


def validate_runs(runs_dir: Path) -> tuple[int, list[str]]:
    errors: list[str] = []
    if not REPLAY_SCHEMA_PATH.exists():
        return 0, [f"Missing replay schema: {REPLAY_SCHEMA_PATH}"]
    schema = json.loads(REPLAY_SCHEMA_PATH.read_text(encoding="utf-8"))
    required = schema.get("required", [])
    if not runs_dir.exists():
        return 0, []
    files = sorted(runs_dir.glob("*.json"))
    for fp in files:
        try:
            data = json.loads(fp.read_text(encoding="utf-8"))
        except Exception as e:
            errors.append(f"runs[{fp.name}]: invalid JSON ({e})")
            continue
        for field in required:
            if field not in data or data[field] is None or data[field] == "":
                errors.append(f"runs[{fp.name}]: missing required replay field '{field}'")
        if data.get("schema_version") != "1.0":
            errors.append(f"runs[{fp.name}]: schema_version must be '1.0'")
        if not isinstance(data.get("actions"), list):
            errors.append(f"runs[{fp.name}]: 'actions' must be a list")
        if not isinstance(data.get("frames_or_moves"), int) or data.get("frames_or_moves", -1) < 0:
            errors.append(f"runs[{fp.name}]: 'frames_or_moves' must be non-negative int")
        if not isinstance(data.get("final_score"), (int, float)):
            errors.append(f"runs[{fp.name}]: 'final_score' must be numeric")
        if not isinstance(data.get("higher_is_better"), bool):
            errors.append(f"runs[{fp.name}]: 'higher_is_better' must be boolean")
        h = data.get("determinism_hash")
        if not isinstance(h, str) or not SHA256_RE.match(h):
            errors.append(f"runs[{fp.name}]: invalid determinism_hash '{h}'")
    return len(files), errors


def validate_leaderboard(path: Path) -> tuple[int, list[str]]:
    errors: list[str] = []
    if not path.exists():
        return 0, [f"Missing leaderboard: {path}"]
    lb = json.loads(path.read_text(encoding="utf-8"))
    entries = lb.get("entries")
    if not isinstance(entries, list):
        return 0, ["leaderboard.json: 'entries' must be a list"]
    if lb.get("total_runs") != len(entries):
        errors.append(f"leaderboard.json: total_runs ({lb.get('total_runs')}) != len(entries) ({len(entries)})")
    for i, e in enumerate(entries):
        rf = e.get("run_file", "")
        if not rf or not (ROOT / rf).exists():
            errors.append(f"leaderboard[{i}]: run_file missing on disk: '{rf}'")
        h = e.get("determinism_hash", "")
        if not SHA256_RE.match(h):
            errors.append(f"leaderboard[{i}]: invalid determinism_hash '{h}'")
        if e.get("verified_double_run") is not True:
            errors.append(f"leaderboard[{i}]: verified_double_run must be True")
    return len(entries), errors


def main() -> int:
    g_count, g_err = validate_games(DATA_DIR / "games.json")
    f_count, f_err = validate_frameworks(DATA_DIR / "frameworks.json")
    cc_count, sc_count, cc_err = validate_closed_client(CLOSED_CLIENT_PATH)
    r_count, r_err = validate_runs(RUNS_DIR)
    lb_count, lb_err = validate_leaderboard(LEADERBOARD_PATH)

    all_errors = g_err + f_err + cc_err + r_err + lb_err
    print(
        f"Validated: {g_count} games, {f_count} frameworks, "
        f"{cc_count} closed-client repos ({sc_count} scenarios), "
        f"{r_count} replays, {lb_count} leaderboard entries."
    )
    if all_errors:
        print(f"FAILED with {len(all_errors)} error(s):", file=sys.stderr)
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print("OK: All catalog, closed-client, replay schema, leaderboard, and deduplication checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
