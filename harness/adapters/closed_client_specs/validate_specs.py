#!/usr/bin/env python3
"""Validate isolated closed-client / open-core scenario specification JSONs."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

EXPECTED_STATUS = "proposed_schema_unverified_in_engine"
EXPECTED_LICENSE_TIER = "closed_client_open_core"
EXPECTED_REPLAY_REF = "harness/schema/replay.schema.json"

FORBIDDEN_TIME_OR_WR_KEY = re.compile(
    r"(^|_)(wr|world_record|best_time|completion_time|record_time|verified_time|fastest_time|record_seconds)(_|$)",
    re.IGNORECASE,
)

COMMON_REQUIRED_SCENARIO_KEYS = (
    "scenario_id",
    "name",
    "game",
    "status",
    "verified_in_engine",
    "tick_rate_hz",
    "primary_metric",
    "constraints",
    "execution_mode",
    "seed_variants",
    "seed_modes",
    "anti_cheat_flags",
    "replay_schema_ref",
)


def check_no_fabricated_records(obj: Any, path: str, errors: list[str]) -> None:
    """Recursively ensure no completion time or WR field carries a fabricated value."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            sub_path = f"{path}.{k}"
            if FORBIDDEN_TIME_OR_WR_KEY.search(k):
                if v is not None:
                    errors.append(
                        f"{sub_path}: forbidden non-null time/WR value {v!r} (must be null)"
                    )
            check_no_fabricated_records(v, sub_path, errors)
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            check_no_fabricated_records(item, f"{path}[{idx}]", errors)


def validate_scenario_list(
    records: list[dict[str, Any]],
    expected_ids: set[str],
    expected_game: str,
    expected_tick_hz: int,
    label: str,
    errors: list[str],
) -> None:
    seen_ids: set[str] = set()
    for i, rec in enumerate(records):
        loc = f"{label}[{i}]"
        if not isinstance(rec, dict):
            errors.append(f"{loc}: expected object, got {type(rec).__name__}")
            continue
        for key in COMMON_REQUIRED_SCENARIO_KEYS:
            if key not in rec:
                errors.append(f"{loc}: missing required key '{key}'")
        sid = rec.get("scenario_id")
        if not isinstance(sid, str) or not sid:
            errors.append(f"{loc}: scenario_id must be a non-empty string")
        elif sid in seen_ids:
            errors.append(f"{loc}: duplicate scenario_id '{sid}'")
        else:
            seen_ids.add(sid)

        if rec.get("game") != expected_game:
            errors.append(
                f"{loc} ({sid}): game={rec.get('game')!r}, expected {expected_game!r}"
            )
        if rec.get("status") != EXPECTED_STATUS:
            errors.append(
                f"{loc} ({sid}): status={rec.get('status')!r}, expected {EXPECTED_STATUS!r}"
            )
        if rec.get("verified_in_engine") is not False:
            errors.append(
                f"{loc} ({sid}): verified_in_engine must be false, got {rec.get('verified_in_engine')!r}"
            )
        if rec.get("tick_rate_hz") != expected_tick_hz:
            errors.append(
                f"{loc} ({sid}): tick_rate_hz={rec.get('tick_rate_hz')!r}, expected {expected_tick_hz}"
            )
        if rec.get("replay_schema_ref") != EXPECTED_REPLAY_REF:
            errors.append(
                f"{loc} ({sid}): replay_schema_ref must be {EXPECTED_REPLAY_REF!r}"
            )
        constraints = rec.get("constraints")
        if not isinstance(constraints, list) or not constraints:
            errors.append(f"{loc} ({sid}): constraints must be a non-empty list")

    missing = sorted(expected_ids - seen_ids)
    extra = sorted(seen_ids - expected_ids)
    if missing:
        errors.append(f"{label}: missing scenario_ids vs closed_client_tier.json: {missing}")
    if extra:
        errors.append(f"{label}: unexpected scenario_ids vs closed_client_tier.json: {extra}")


def main() -> int:
    spec_dir = Path(__file__).resolve().parent
    repo_root = spec_dir.parents[2]
    tier_path = repo_root / "data" / "closed_client_tier.json"
    replay_schema_path = repo_root / EXPECTED_REPLAY_REF

    errors: list[str] = []

    if not tier_path.is_file():
        print(f"FAIL: missing read-only source {tier_path}", file=sys.stderr)
        return 1
    if not replay_schema_path.is_file():
        errors.append(f"missing referenced replay schema: {replay_schema_path}")

    tier = json.loads(tier_path.read_text(encoding="utf-8"))
    tier_scenarios = tier["scripted_combat_scenarios"]

    # Load spec files
    t_path = spec_dir / "terraria_scenarios.json"
    mc_path = spec_dir / "minecraft_scenarios.json"
    dst_path = spec_dir / "dst_scenarios.json"

    loaded: dict[str, dict[str, Any]] = {}
    for p in (t_path, mc_path, dst_path):
        if not p.is_file():
            errors.append(f"missing spec file: {p.name}")
            continue
        data = json.loads(p.read_text(encoding="utf-8"))
        loaded[p.name] = data
        if data.get("status") != EXPECTED_STATUS:
            errors.append(f"{p.name}: top-level status must be {EXPECTED_STATUS!r}")
        if data.get("verified_in_engine") is not False:
            errors.append(f"{p.name}: top-level verified_in_engine must be false")
        if data.get("license_tier") != EXPECTED_LICENSE_TIER:
            errors.append(f"{p.name}: license_tier must be {EXPECTED_LICENSE_TIER!r}")
        check_no_fabricated_records(data, p.name, errors)

    # Terraria checks
    if t_path.name in loaded:
        t_doc = loaded[t_path.name]
        t_recs = t_doc.get("scenarios", [])
        expected_t = {x["scenario_id"] for x in tier_scenarios["terraria_bosses"]}
        if len(t_recs) != 15:
            errors.append(f"terraria_scenarios.json: expected 15 scenarios, got {len(t_recs)}")
        if t_doc.get("scenario_count") != len(t_recs):
            errors.append("terraria_scenarios.json: scenario_count mismatch")
        validate_scenario_list(t_recs, expected_t, "Terraria", 60, "terraria.scenarios", errors)
        eol = next((r for r in t_recs if r.get("scenario_id") == "empress_of_light_daytime"), None)
        if eol is None:
            errors.append("terraria.scenarios: missing empress_of_light_daytime")
        else:
            dt = eol.get("death_tracks", {})
            if dt.get("zero_death", {}).get("mandatory_zero_hit") is not True:
                errors.append("empress_of_light_daytime: zero_death.mandatory_zero_hit must be true")
            if dt.get("all_death", {}).get("allowed_deaths") != 0:
                errors.append("empress_of_light_daytime: all_death.allowed_deaths must be 0")

    # Minecraft checks
    if mc_path.name in loaded:
        mc_doc = loaded[mc_path.name]
        siege_recs = mc_doc.get("siege_scenarios", [])
        mob_recs = mc_doc.get("play_as_mob_scenarios", [])
        expected_siege = {x["scenario_id"] for x in tier_scenarios["minecraft_siege"]}
        expected_mob = {x["scenario_id"] for x in tier_scenarios["minecraft_play_as_mob"]}
        if len(siege_recs) != 6:
            errors.append(f"minecraft_scenarios.json: expected 6 siege scenarios, got {len(siege_recs)}")
        if len(mob_recs) != 5:
            errors.append(f"minecraft_scenarios.json: expected 5 play-as-mob scenarios, got {len(mob_recs)}")
        validate_scenario_list(siege_recs, expected_siege, "Minecraft", 20, "minecraft.siege_scenarios", errors)
        validate_scenario_list(mob_recs, expected_mob, "Minecraft", 20, "minecraft.play_as_mob_scenarios", errors)
        for ext in mc_doc.get("optional_future_mob_archetypes", []):
            if ext.get("status") != EXPECTED_STATUS or ext.get("verified_in_engine") is not False:
                errors.append(f"minecraft.optional_future_mob_archetypes: invalid status/verified flag on {ext}")

    # DST checks
    if dst_path.name in loaded:
        dst_doc = loaded[dst_path.name]
        dst_recs = dst_doc.get("scenarios", [])
        expected_dst = {x["scenario_id"] for x in tier_scenarios["dst_bosses"]}
        if len(dst_recs) != 10:
            errors.append(f"dst_scenarios.json: expected 10 scenarios, got {len(dst_recs)}")
        if dst_doc.get("scenario_count") != len(dst_recs):
            errors.append("dst_scenarios.json: scenario_count mismatch")
        validate_scenario_list(dst_recs, expected_dst, "Don't Starve Together", 30, "dst.scenarios", errors)
        cc = next((r for r in dst_recs if r.get("scenario_id") == "celestial_champion"), None)
        if cc is None or cc.get("phases_count") != 3:
            errors.append("dst.scenarios: celestial_champion must declare phases_count == 3")

    if errors:
        print("FAIL: closed-client spec validation errors:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    total = (
        len(loaded[t_path.name]["scenarios"])
        + len(loaded[mc_path.name]["siege_scenarios"])
        + len(loaded[mc_path.name]["play_as_mob_scenarios"])
        + len(loaded[dst_path.name]["scenarios"])
    )
    print(
        f"PASS: validated {total} scenarios across 3 spec files "
        f"(Terraria=15, MC siege=6, MC play-as-mob=5, DST=10); "
        f"all status={EXPECTED_STATUS!r}, verified_in_engine=false, "
        f"0 fabricated completion times/WRs, 1:1 match with data/closed_client_tier.json."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
