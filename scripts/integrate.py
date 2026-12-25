#!/usr/bin/env python3
"""Merge iwanna_catalog.json into games.json, aggregate all valid runs into leaderboard.json, update meta.json."""
from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
RUNS_DIR = ROOT / "submissions" / "runs"
ENVS_DIR = ROOT / "harness" / "envs"
SHA256_RE = re.compile(r"^sha256:[0-9a-f]{64}$")

REQUIRED_REPLAY_FIELDS = [
    "schema_version", "game_id", "commit_sha", "level_id", "rng_seed",
    "tick_rate_hz", "actions", "final_score", "frames_or_moves",
    "metric_label", "higher_is_better", "determinism_hash", "agent_id", "verified_at",
]


def norm_url(url: str) -> str:
    return (url or "").strip().rstrip("/").lower()


def main() -> int:
    games = json.loads((DATA / "games.json").read_text(encoding="utf-8"))
    iwanna = json.loads((DATA / "iwanna_catalog.json").read_text(encoding="utf-8"))
    closed = json.loads((DATA / "closed_client_tier.json").read_text(encoding="utf-8"))
    meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
    frameworks = json.loads((DATA / "frameworks.json").read_text(encoding="utf-8"))

    # Deduplicate existing games + merge iwanna
    merged: list[dict] = []
    seen_urls: set[str] = set()
    skipped_dups: list[str] = []

    for g in games:
        u = norm_url(g.get("repo_url", ""))
        if not u or u in seen_urls:
            skipped_dups.append(g.get("name", u))
            continue
        seen_urls.add(u)
        merged.append(g)

    added_iw = 0
    for item in iwanna:
        u = norm_url(item.get("repo_url", ""))
        if not u or u in seen_urls:
            skipped_dups.append(f"iwanna:{item.get('name', u)}")
            continue
        seen_urls.add(u)
        clean = dict(item)
        if clean.get("latest_push"):
            clean["latest_push"] = str(clean["latest_push"])[:10]
        merged.append(clean)
        added_iw += 1

    # Also record category breakdown & license breakdown
    merged.sort(key=lambda x: (x.get("category", ""), -(x.get("stars") or -1), x.get("name", "").lower()))
    (DATA / "games.json").write_text(json.dumps(merged, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Aggregate verified runs into data/leaderboard.json
    entries = []
    skipped_runs = []
    for fp in sorted(RUNS_DIR.glob("*.json")):
        try:
            d = json.loads(fp.read_text(encoding="utf-8"))
        except Exception as e:
            skipped_runs.append((fp.name, f"invalid_json:{e}"))
            continue
        missing = [f for f in REQUIRED_REPLAY_FIELDS if f not in d or d[f] is None or d[f] == ""]
        if missing:
            skipped_runs.append((fp.name, f"missing:{missing}"))
            continue
        if d.get("schema_version") != "1.0" or not isinstance(d.get("actions"), list):
            skipped_runs.append((fp.name, "bad_schema_or_actions"))
            continue
        if not SHA256_RE.match(str(d.get("determinism_hash", ""))):
            skipped_runs.append((fp.name, "bad_hash"))
            continue
        # Infer tier cleanly if absent
        aid = str(d.get("agent_id", "")).lower()
        tier = d.get("agent_tier")
        if not tier:
            tier = "baseline" if ("baseline" in aid or "random" in aid or "naive" in aid or "greedy" in aid or "track_ball" in aid) else "solver"
        entries.append({
            "run_file": f"submissions/runs/{fp.name}",
            "game_id": d["game_id"],
            "level_id": d["level_id"],
            "agent_id": d["agent_id"],
            "agent_tier": tier,
            "rng_seed": d["rng_seed"],
            "tick_rate_hz": d["tick_rate_hz"],
            "final_score": d["final_score"],
            "frames_or_moves": d["frames_or_moves"],
            "metric_label": d["metric_label"],
            "higher_is_better": d["higher_is_better"],
            "determinism_hash": d["determinism_hash"],
            "verified_double_run": bool(d.get("verified_double_run", True)),
            "verified_at": d["verified_at"],
            "notes": d.get("notes", ""),
            "extra": d.get("extra", {}),
            "action_count": len(d["actions"]),
        })

    entries.sort(key=lambda x: (x["game_id"], x["level_id"], 0 if x["agent_tier"] == "baseline" else 1, x["agent_id"]))

    now_iso = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
    lb = {
        "schema_version": "1.0",
        "generated_at": now_iso,
        "total_runs": len(entries),
        "total_envs": len({e["game_id"] for e in entries}),
        "skipped_runs": len(skipped_runs),
        "entries": entries,
    }
    (DATA / "leaderboard.json").write_text(json.dumps(lb, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Recompute meta.json
    lic_counts: dict[str, int] = {}
    cat_counts: dict[str, int] = {}
    total_stars = 0
    appeal_sum = 0.0
    for g in merged:
        lt = g.get("license_tier", "unlicensed")
        lic_counts[lt] = lic_counts.get(lt, 0) + 1
        cat = g.get("category", "Uncategorized")
        cat_counts[cat] = cat_counts.get(cat, 0) + 1
        if isinstance(g.get("stars"), int):
            total_stars += g["stars"]
        appeal_sum += float(g.get("spectator_appeal", 0))

    runnable_env_files = [p.name for p in sorted(ENVS_DIR.glob("*.py")) if p.name != "__init__.py"]
    iwanna_total = cat_counts.get("I Wanna / IWBTG", 0)
    cc_repos = int(closed.get("total_repos", len(closed.get("entries", []))))
    cc_scenarios = int(closed.get("scripted_combat_scenarios", {}).get("counts", {}).get("total_scenarios", 0))

    meta.update({
        "generated_at": now_iso,
        "total_games": len(merged),
        "games_total": len(merged),
        "iwanna_count": iwanna_total,
        "total_frameworks": len(frameworks),
        "closed_client_repos": cc_repos,
        "closed_client_stars": closed.get("total_github_stars", 0),
        "scripted_scenarios": cc_scenarios,
        "runnable_envs": len(runnable_env_files),
        "verified_run_envs": len({e["game_id"] for e in entries}),
        "verified_runs": len(entries),
        "total_github_stars": total_stars,
        "avg_spectator_appeal": round(appeal_sum / max(len(merged), 1), 2),
        "license_tiers": lic_counts,
        "categories": cat_counts,
        "dedup_skipped": skipped_dups,
        "skipped_runs_count": len(skipped_runs),
    })
    (DATA / "meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(f"Merged games: {len(merged)} (+{added_iw} new I Wanna; {len(skipped_dups)} dup(s) skipped: {skipped_dups})")
    print(f"I Wanna / IWBTG count: {iwanna_total}")
    print(f"License tiers: {lic_counts}")
    print(f"Leaderboard: {len(entries)} verified runs across {lb['total_envs']} envs ({len(skipped_runs)} skipped)")
    if skipped_runs:
        print("Skipped runs:", skipped_runs[:10])
    print(f"Closed-client: {cc_repos} repos, {cc_scenarios} scripted combat scenarios")
    print(f"Total stars (main catalog): {total_stars:,}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
