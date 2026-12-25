#!/usr/bin/env python3
"""Enrich open-tas-bench seed catalog with live repository metadata.

Uses GH_TOKEN / GITHUB_TOKEN env var or `gh auth token` automatically when available
for a 5,000 req/hr quota. Gracefully falls back with retries/backoff on rate limits
or non-GitHub hosts.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SEED_GAMES_PATH = DATA_DIR / "seed_games.json"
SEED_FRAMEWORKS_PATH = DATA_DIR / "seed_frameworks.json"
GAMES_OUT_PATH = DATA_DIR / "games.json"
FRAMEWORKS_OUT_PATH = DATA_DIR / "frameworks.json"
META_OUT_PATH = DATA_DIR / "meta.json"

EXCLUDED_GAMES = [
    {
        "name": "PolyTrack",
        "reason": "Proprietary/commercial web racer; source code is not open-source OSI-licensed.",
        "category": "Racing / Time-Trial / Movement / Physics-Sport",
    },
    {
        "name": "Momentum Mod",
        "reason": "Proprietary Valve Source engine SDK restrictions prevent unrestricted redistribution and commercial benchmarking.",
        "category": "Racing / Time-Trial / Movement / Physics-Sport",
    },
    {
        "name": "Noita (decompilers / recompilers)",
        "reason": "Commercial closed-source game; fan recompilers and mod harnesses require proprietary game assets.",
        "category": "Action / Bullet-Hell / Boss-Rush / Roguelike",
    },
]

PHASE1_STARTER_PICKS = [
    "DDNet",
    "Ninja Game",
    "Quad-Fighter-2",
    "Taisei Project",
    "HexGL",
    "Q1K3",
    "13th Floor",
    "Panel Attack",
    "baba-is-auto",
]


def get_github_token() -> str | None:
    for var in ("GH_TOKEN", "GITHUB_TOKEN"):
        val = os.environ.get(var, "").strip()
        if val:
            return val
    try:
        res = subprocess.run(
            ["gh", "auth", "token"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return None


def http_get_json(url: str, headers: dict[str, str], retries: int = 2) -> tuple[dict[str, Any] | None, str]:
    last_err = ""
    for attempt in range(retries + 1):
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return data, "ok"
        except urllib.error.HTTPError as e:
            last_err = f"http_{e.code}"
            if e.code in (403, 429) and attempt < retries:
                if e.headers.get("X-RateLimit-Remaining") == "0":
                    return None, "rate_limited"
                time.sleep(1.0 * (attempt + 1))
                continue
            if e.code in (404, 451):
                return None, last_err
            if attempt < retries and e.code >= 500:
                time.sleep(1.0 * (attempt + 1))
                continue
            return None, last_err
        except Exception as e:
            last_err = f"err:{type(e).__name__}"
            if attempt < retries:
                time.sleep(0.8 * (attempt + 1))
                continue
            return None, last_err
    return None, last_err


def build_repo_url(host: str, slug: str) -> str:
    if slug.startswith("http"):
        return slug
    hosts = {
        "github": "github.com",
        "gitlab": "gitlab.com",
        "codeberg": "codeberg.org",
        "sourceforge": "sourceforge.net/projects",
        "gitea": "gitea.wildfiregames.com",
    }
    domain = hosts.get(host, host)
    return f"https://{domain}/{slug}"


def parse_host_and_slug(entry: dict[str, Any]) -> tuple[str, str]:
    host = (entry.get("host") or "").strip().lower()
    slug = (entry.get("repo") or "").strip()
    if host and slug:
        return host, slug
    raw = (entry.get("repo_url") or "").strip()
    if raw:
        parsed = urllib.parse.urlparse(raw)
        netloc = parsed.netloc.lower()
        path = parsed.path.strip("/")
        if "github.com" in netloc:
            parts = path.split("/")
            return "github", "/".join(parts[:2])
        if "gitlab.com" in netloc:
            parts = path.split("/")
            return "gitlab", "/".join(parts[:2])
        if "codeberg.org" in netloc:
            parts = path.split("/")
            return "codeberg", "/".join(parts[:2])
        if "sourceforge.net" in netloc:
            return "sourceforge", path.replace("projects/", "").strip("/")
        if "gitea" in netloc:
            return "gitea", path
    return "other", raw


def enrich_entry(item: dict[str, Any], token: str | None, offline: bool) -> dict[str, Any]:
    out = dict(item)
    host, slug = parse_host_and_slug(out)
    out["host"] = host
    out["repo_url"] = out.get("repo_url") or build_repo_url(host, slug)

    base_live = {
        "stars": out.get("stars"),
        "forks": out.get("forks"),
        "open_issues": out.get("open_issues"),
        "license_spdx": out.get("license_spdx") or None,
        "primary_language": out.get("primary_language") or None,
        "description": out.get("description") or None,
        "topics": out.get("topics") or [],
        "latest_push": out.get("latest_push") or None,
        "archived": bool(out.get("archived", False)),
        "default_branch": out.get("default_branch") or None,
        "homepage": out.get("homepage") or None,
        "fetch_status": "offline" if offline else "pending",
    }

    if offline:
        out.update(base_live)
        return out

    headers = {
        "User-Agent": "open-tas-bench-collector/1.0",
        "Accept": "application/json",
    }

    if host == "github" and "/" in slug:
        owner, repo = slug.split("/", 1)
        repo = repo.split("/")[0]
        gh_headers = dict(headers)
        gh_headers["Accept"] = "application/vnd.github+json"
        if token:
            gh_headers["Authorization"] = f"Bearer {token}"
        api_url = f"https://api.github.com/repos/{owner}/{repo}"
        data, status = http_get_json(api_url, gh_headers)
        if data:
            lic = data.get("license") or {}
            spdx = lic.get("spdx_id")
            out.update({
                "stars": data.get("stargazers_count"),
                "forks": data.get("forks_count"),
                "open_issues": data.get("open_issues_count"),
                "license_spdx": spdx if spdx and spdx != "NOASSERTION" else lic.get("name"),
                "primary_language": data.get("language"),
                "description": data.get("description"),
                "topics": data.get("topics") or [],
                "latest_push": (data.get("pushed_at") or "")[:10] or None,
                "archived": bool(data.get("archived", False)),
                "default_branch": data.get("default_branch"),
                "homepage": data.get("homepage") or None,
                "repo_canonical": data.get("html_url") or out["repo_url"],
                "fetch_status": "live_github",
            })
            return out
        base_live["fetch_status"] = f"fallback_{status}"
        out.update(base_live)
        return out

    if host == "gitlab" and "/" in slug:
        encoded = urllib.parse.quote(slug, safe="")
        api_url = f"https://gitlab.com/api/v4/projects/{encoded}"
        data, status = http_get_json(api_url, headers)
        if data:
            out.update({
                "stars": data.get("star_count"),
                "forks": data.get("forks_count"),
                "open_issues": data.get("open_issues_count"),
                "license_spdx": None,
                "primary_language": None,
                "description": data.get("description"),
                "topics": data.get("topics") or data.get("tag_list") or [],
                "latest_push": (data.get("last_activity_at") or "")[:10] or None,
                "archived": bool(data.get("archived", False)),
                "default_branch": data.get("default_branch"),
                "homepage": data.get("web_url") or out["repo_url"],
                "fetch_status": "live_gitlab",
            })
            return out
        base_live["fetch_status"] = f"fallback_{status}"
        out.update(base_live)
        return out

    if host == "codeberg" and "/" in slug:
        api_url = f"https://codeberg.org/api/v1/repos/{slug}"
        data, status = http_get_json(api_url, headers)
        if data:
            out.update({
                "stars": data.get("stars_count"),
                "forks": data.get("forks_count"),
                "open_issues": data.get("open_issues_count"),
                "license_spdx": None,
                "primary_language": data.get("language"),
                "description": data.get("description"),
                "topics": [],
                "latest_push": (data.get("updated_at") or "")[:10] or None,
                "archived": bool(data.get("archived", False)),
                "default_branch": data.get("default_branch"),
                "homepage": data.get("website") or None,
                "fetch_status": "live_codeberg",
            })
            return out
        base_live["fetch_status"] = f"fallback_{status}"
        out.update(base_live)
        return out

    base_live["fetch_status"] = f"non_api_{host}"
    out.update(base_live)
    return out


def deduplicate(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for entry in entries:
        host, slug = parse_host_and_slug(entry)
        key = f"{host}:{slug.rstrip('/').lower()}"
        if key in seen:
            print(f"[dedup] skipping duplicate: {entry['name']} ({key})", file=sys.stderr)
            continue
        seen.add(key)
        out.append(entry)
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description="Enrich open-tas-bench catalog metadata.")
    parser.add_argument("--offline", action="store_true", help="Skip live HTTP calls.")
    parser.add_argument("--max-workers", type=int, default=8, help="Concurrent HTTP workers.")
    args = parser.parse_args()

    seed_games = deduplicate(json.loads(SEED_GAMES_PATH.read_text(encoding="utf-8")))
    seed_frameworks = deduplicate(json.loads(SEED_FRAMEWORKS_PATH.read_text(encoding="utf-8")))

    token = None if args.offline else get_github_token()
    print(
        f"Loaded {len(seed_games)} unique games, {len(seed_frameworks)} frameworks "
        f"(auth={'token' if token else 'none'}, offline={args.offline})."
    )

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.max_workers) as pool:
        game_futures = [pool.submit(enrich_entry, g, token, args.offline) for g in seed_games]
        fw_futures = [pool.submit(enrich_entry, f, token, args.offline) for f in seed_frameworks]
        games = [f.result() for f in game_futures]
        frameworks = [f.result() for f in fw_futures]

    games.sort(key=lambda x: (x["category"], -(x.get("stars") or -1), x["name"].lower()))

    GAMES_OUT_PATH.write_text(json.dumps(games, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    FRAMEWORKS_OUT_PATH.write_text(json.dumps(frameworks, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    license_counts: dict[str, int] = {}
    category_counts: dict[str, int] = {}
    status_counts: dict[str, int] = {}
    total_stars = 0
    enriched_live = 0
    appeal_sum = 0.0
    for g in games:
        lt = g["license_tier"]
        license_counts[lt] = license_counts.get(lt, 0) + 1
        cat = g["category"]
        category_counts[cat] = category_counts.get(cat, 0) + 1
        st = g.get("fetch_status", "unknown")
        status_counts[st] = status_counts.get(st, 0) + 1
        if st.startswith("live_"):
            enriched_live += 1
        if isinstance(g.get("stars"), int):
            total_stars += g["stars"]
        appeal_sum += float(g.get("spectator_appeal", 0))

    meta = {
        "name": "open-tas-bench",
        "generated_at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
        "total_games": len(games),
        "total_frameworks": len(frameworks),
        "enriched_live_games": enriched_live,
        "total_github_stars": total_stars,
        "avg_spectator_appeal": round(appeal_sum / max(len(games), 1), 2),
        "license_tiers": license_counts,
        "categories": category_counts,
        "fetch_statuses": status_counts,
        "phase1_starter_picks": PHASE1_STARTER_PICKS,
        "excluded": EXCLUDED_GAMES,
        "repo_visibility": "PRIVATE",
        "repo_slug": "guoshaoyang-pku/open-tas-bench",
    }
    META_OUT_PATH.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(
        f"Done! {len(games)} games ({enriched_live} live-enriched), "
        f"{len(frameworks)} frameworks, {total_stars:,} total stars."
    )
    print(f"Licenses: {license_counts}")
    print(f"Fetch statuses: {status_counts}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
