#!/usr/bin/env python3
"""Validator for Plants vs. Zombies 1 & 2 open-tas-bench adapter specs.

Checks schema, counts, unique IDs, mandatory unverified status flags,
and forbids fabricated completion times, world-record numbers, or flag counts.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent

FORBIDDEN_KEYS = {
    "wr_time",
    "wr_ticks",
    "world_record",
    "completion_time",
    "best_time",
    "verified_flags",
    "wr_flags",
    "flag_record",
    "human_wr",
}

EXPECTED_STATUS = "proposed_schema_unverified_in_engine"


def check_no_forbidden_keys(obj, path: str, errors: list[str]) -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k.lower() in FORBIDDEN_KEYS:
                errors.append(f"{path}.{k}: forbidden fabricated metric key")
            check_no_forbidden_keys(v, f"{path}.{k}", errors)
    elif isinstance(obj, list):
        for i, item in enumerate(obj):
            check_no_forbidden_keys(item, f"{path}[{i}]", errors)


def validate_repos(errors: list[str]) -> int:
    data = json.loads((HERE / "pvz_repos.json").read_text(encoding="utf-8"))
    repos = data.get("repos", [])
    if len(repos) < 10:
        errors.append(f"pvz_repos.json: expected >= 10 repos, got {len(repos)}")
    seen = set()
    for i, r in enumerate(repos):
        rid = r.get("id")
        if not rid or rid in seen:
            errors.append(f"pvz_repos.json[{i}]: missing or duplicate id {rid!r}")
        seen.add(rid)
        url = r.get("url", "")
        if not url.startswith("https://github.com/"):
            errors.append(f"pvz_repos.json[{i}]: non-GitHub URL {url!r}")
        for field in ("repo", "stars", "license", "language", "byo_assets", "byo_notes"):
            if field not in r:
                errors.append(f"pvz_repos.json[{i}]: missing field {field}")
    return len(repos)


def validate_scenarios(filename: str, min_count: int, max_count: int, errors: list[str]) -> int:
    data = json.loads((HERE / filename).read_text(encoding="utf-8"))
    check_no_forbidden_keys(data, filename, errors)
    scenarios = data.get("scenarios", [])
    if not (min_count <= len(scenarios) <= max_count):
        errors.append(
            f"{filename}: expected {min_count}..{max_count} scenarios, got {len(scenarios)}"
        )
    seen = set()
    for i, s in enumerate(scenarios):
        sid = s.get("id")
        if not sid or sid in seen:
            errors.append(f"{filename}[{i}]: missing or duplicate id {sid!r}")
        seen.add(sid)
        if s.get("status") != EXPECTED_STATUS:
            errors.append(f"{filename}[{i}] ({sid}): invalid status {s.get('status')!r}")
        if s.get("verified_in_engine") is not False:
            errors.append(f"{filename}[{i}] ({sid}): verified_in_engine must be false")
        for field in ("name", "mode", "objective", "primary_metric", "higher_is_better"):
            if field not in s:
                errors.append(f"{filename}[{i}] ({sid}): missing field {field}")
    return len(scenarios)


def validate_propositions(errors: list[str]) -> int:
    data = json.loads((HERE / "pvz1_propositions.json").read_text(encoding="utf-8"))
    check_no_forbidden_keys(data, "pvz1_propositions.json", errors)
    props = data.get("propositions", [])
    if not (30 <= len(props) <= 50):
        errors.append(f"pvz1_propositions.json: expected 30..50 propositions, got {len(props)}")
    seen = set()
    required = (
        "id",
        "name_zh",
        "name_en",
        "category",
        "venue",
        "constraints",
        "objective",
        "community_reference",
        "status",
        "verified_in_engine",
    )
    for i, p in enumerate(props):
        pid = p.get("id")
        if not pid or pid in seen:
            errors.append(f"pvz1_propositions.json[{i}]: missing or duplicate id {pid!r}")
        seen.add(pid)
        for field in required:
            if field not in p:
                errors.append(f"pvz1_propositions.json[{i}] ({pid}): missing field {field}")
        if p.get("status") != EXPECTED_STATUS:
            errors.append(f"pvz1_propositions.json[{i}] ({pid}): invalid status")
        if p.get("verified_in_engine") is not False:
            errors.append(f"pvz1_propositions.json[{i}] ({pid}): verified_in_engine must be false")
    return len(props)


def main() -> int:
    errors: list[str] = []
    n_repos = validate_repos(errors)
    n_pvz1 = validate_scenarios("pvz1_scenarios.json", 18, 25, errors)
    n_pvz2 = validate_scenarios("pvz2_scenarios.json", 16, 22, errors)
    n_props = validate_propositions(errors)

    print(
        json.dumps(
            {
                "ok": len(errors) == 0,
                "repos": n_repos,
                "pvz1_scenarios": n_pvz1,
                "pvz2_scenarios": n_pvz2,
                "pvz1_propositions": n_props,
                "errors": errors,
            },
            indent=2,
        )
    )
    return 0 if not errors else 1


if __name__ == "__main__":
    sys.exit(main())
