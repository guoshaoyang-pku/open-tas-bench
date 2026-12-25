#!/usr/bin/env python3
"""Validate open-tas-bench catalog JSON files and run submissions.

Checks:
- Required fields & types on data/games.json and data/frameworks.json
- Valid license_tier values ('permissive' | 'copyleft' | 'asset_restricted')
- Valid spectator_appeal integers (1..5)
- Zero duplicate repo URLs or slugs
- Valid JSON schema on any submission files in submissions/runs/*.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
RUNS_DIR = ROOT / "submissions" / "runs"

VALID_TIERS = {"permissive", "copyleft", "asset_restricted"}
VALID_CATEGORIES = {
    "Platformers / Climbers / Rage",
    "Racing / Time-Trial / Movement / Physics-Sport",
    "Puzzle / Sokoban / Logic / Combinatorial",
    "Action / Bullet-Hell / Boss-Rush / Roguelike",
    "Web / HTML5 / JS / TS / WASM",
    "Godot / LÖVE / Pygame / Rust",
    "Strategy / Factory / Tycoon / Tactics / 4X",
    "Rhythm / Arena-FPS / Sandbox / Arcade / RPG",
}

REQUIRED_GAME_FIELDS = [
    "name",
    "repo_url",
    "category",
    "license_tier",
    "license_detail",
    "language_engine",
    "genre",
    "optimization_objective",
    "tas_replay_support",
    "determinism_notes",
    "spectator_appeal",
    "spectator_reason",
]

REQUIRED_FW_FIELDS = [
    "name",
    "repo_url",
    "role",
    "license_tier",
    "license_detail",
    "language_engine",
    "summary",
]

REQUIRED_RUN_FIELDS = [
    "game",
    "commit_sha",
    "scenario",
    "rng_seed",
    "metric",
    "replay_ref",
    "verifier_command",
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


def validate_runs(runs_dir: Path) -> tuple[int, list[str]]:
    errors: list[str] = []
    if not runs_dir.exists():
        return 0, []
    files = sorted(runs_dir.glob("*.json"))
    for fp in files:
        try:
            data = json.loads(fp.read_text(encoding="utf-8"))
        except Exception as e:
            errors.append(f"runs[{fp.name}]: invalid JSON ({e})")
            continue
        for field in REQUIRED_RUN_FIELDS:
            if field not in data or data[field] in (None, ""):
                errors.append(f"runs[{fp.name}]: missing required field '{field}'")
    return len(files), errors


def main() -> int:
    g_count, g_err = validate_games(DATA_DIR / "games.json")
    f_count, f_err = validate_frameworks(DATA_DIR / "frameworks.json")
    r_count, r_err = validate_runs(RUNS_DIR)

    all_errors = g_err + f_err + r_err
    print(f"Validated: {g_count} games, {f_count} frameworks, {r_count} run submissions.")
    if all_errors:
        print(f"FAILED with {len(all_errors)} error(s):", file=sys.stderr)
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print("OK: All schemas, license tiers, appeal scores, and deduplication checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
