#!/usr/bin/env python3
"""Build self-contained Harbor v1.0 benchmark catalog (`harbor.html` + `harbor-index.json`).

Reads all `harbor/manifest*.json` files, `data/leaderboard.json`, optional
`data/game_categories.json`, measured on-disk task directory sizes under `harbor/tasks/`,
and `site/harbor.template.html`.

When `--native-dir` contains `native-catalog.json`, cross-links matching `game_id`s
to `native.html#<card_id>` so visitors and agents can jump straight to the verified
replay video or frame sequence.
"""
from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
BASE_DOCKER_BUILD = "docker build -f harbor/base/Dockerfile -t tasbench-base:latest ."
MAX_HTML_BYTES = 1200 * 1024

RUNTIME_GROUP_LABELS = {
    "python": "Python (Base / Micro / Ext)",
    "nodejs": "Node.js ESM",
    "c_portable": "C 源码编译 (可移植)",
    "native_c_arm64": "原生 C/C++ (arm64 预编译)",
    "other": "其他运行时",
}

PORTABILITY_LABELS = {
    "portable_cross_platform": "跨平台 (Python / Node.js)",
    "portable_c_source_compiled": "可移植 C 源码编译 (gcc)",
    "precompiled_arm64_binary": "arm64 预编译二进制 (仅宿主机)",
}


def _classify_runtime_group(adapter_type: str, portability: str) -> str:
    if portability == "portable_c_source_compiled" or adapter_type == "c_source_compiled":
        return "c_portable"
    if "precompiled" in portability or "arm64" in portability:
        return "native_c_arm64"
    if adapter_type.startswith("python"):
        return "python"
    if adapter_type.startswith("js"):
        return "nodejs"
    if adapter_type.startswith(("crisp_", "tatham_", "c_", "cpp_")):
        return "native_c_arm64"
    return "other"


def _local_verify_cmd(task_id: str) -> str:
    return (
        f'TASBENCH_ROOT="$PWD" '
        f'TAS_SOLUTION=".harbor_check/{task_id}/solution.json" '
        f'VERIFIER_LOG_DIR=".harbor_check/{task_id}/logs" '
        f'HARBOR_TASK_JSON="$PWD/harbor/tasks/{task_id}/tests/task.json" '
        f'bash -c \'bash harbor/tasks/{task_id}/solution/solve.sh && '
        f'bash harbor/tasks/{task_id}/tests/test.sh\''
    )


def _load_native_catalog(native_dir: Path | None) -> dict[str, dict[str, Any]]:
    if native_dir is None:
        return {}
    catalog_path = native_dir / "native-catalog.json"
    if not catalog_path.is_file():
        return {}
    cards = json.loads(catalog_path.read_text(encoding="utf-8"))
    by_game: dict[str, list[dict[str, Any]]] = {}
    for card in cards:
        gid = card.get("game_id")
        if gid:
            by_game.setdefault(str(gid), []).append(card)

    best_by_game: dict[str, dict[str, Any]] = {}
    for gid, items in by_game.items():
        items_sorted = sorted(
            items,
            key=lambda c: (
                bool(c.get("verified")),
                bool(c.get("movie")),
                c.get("coverage", "game") == "game",
            ),
            reverse=True,
        )
        top = items_sorted[0]
        card_id = str(top["id"])
        best_by_game[gid] = {
            "card_id": card_id,
            "href": f"native.html#{card_id}",
            "title": str(top.get("title", card_id)),
            "has_movie": bool(top.get("movie")),
            "verified": bool(top.get("verified")),
            "coverage": str(top.get("coverage", "game")),
        }
    return best_by_game


def _load_categories(repo_root: Path) -> tuple[dict[str, str], dict[str, str]]:
    cat_path = repo_root / "data" / "game_categories.json"
    if not cat_path.is_file():
        return {}, {}
    data = json.loads(cat_path.read_text(encoding="utf-8"))
    cat_names = {str(c["id"]): str(c["name"]) for c in data.get("categories", [])}
    env_cat = {str(e["game_id"]): str(e["category_id"]) for e in data.get("environments", [])}
    return cat_names, env_cat


def collect_harbor_index(
    repo_root: Path,
    harbor_dir: Path,
    native_dir: Path | None = None,
) -> dict[str, Any]:
    manifest_paths = sorted(p for p in harbor_dir.glob("manifest*.json") if p.is_file())
    if not manifest_paths:
        raise FileNotFoundError(f"No manifest*.json found in {harbor_dir}")

    lb_path = repo_root / "data" / "leaderboard.json"
    lb_data = json.loads(lb_path.read_text(encoding="utf-8"))
    lb_by_run = {str(e["run_file"]): e for e in lb_data.get("entries", [])}

    cat_names, env_cat = _load_categories(repo_root)
    native_by_game = _load_native_catalog(native_dir)

    manifests_meta: list[dict[str, Any]] = []
    tasks_out: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    by_manifest: Counter[str] = Counter()
    by_runtime: Counter[str] = Counter()
    by_adapter: Counter[str] = Counter()
    by_portability: Counter[str] = Counter()
    by_discipline: Counter[str] = Counter()
    by_category: Counter[str] = Counter()
    unique_games: set[str] = set()

    tasks_root = harbor_dir / "tasks"

    for mpath in manifest_paths:
        mdata = json.loads(mpath.read_text(encoding="utf-8"))
        mtasks = mdata.get("tasks", [])
        default_verifier = str(mdata.get("verifier_entrypoint", "harbor/runtime/verify.py"))
        manifests_meta.append(
            {
                "file": mpath.name,
                "suite_name": mdata.get("suite_name") or mdata.get("suite") or mpath.stem,
                "schema_version": mdata.get("schema_version", "1.0"),
                "base_image": mdata.get("base_image", "tasbench-base:latest"),
                "verifier_entrypoint": default_verifier,
                "task_count": len(mtasks),
            }
        )

        for entry in mtasks:
            task_id = str(entry["task_id"])
            if task_id in seen_ids:
                raise ValueError(f"Duplicate task_id across manifests: {task_id}")
            seen_ids.add(task_id)

            tdir = tasks_root / task_id
            if not tdir.is_dir():
                raise FileNotFoundError(f"Missing task directory: {tdir}")

            files = [p for p in tdir.rglob("*") if p.is_file()]
            size_bytes = sum(p.stat().st_size for p in files)
            size_kb = round(size_bytes / 1024.0, 2)

            vtask = json.loads((tdir / "tests" / "task.json").read_text(encoding="utf-8"))
            test_sh_text = (tdir / "tests" / "test.sh").read_text(encoding="utf-8", errors="ignore")
            vmatch = re.search(r"harbor/runtime/[A-Za-z0-9_.-]+\.py", test_sh_text)
            task_verifier = vmatch.group(0) if vmatch else default_verifier
            ref_run_rel = str(vtask.get("reference_run_file") or entry.get("reference_run") or "")
            lb_ref = lb_by_run.get(ref_run_rel, {})

            game_id = str(vtask.get("game_id") or lb_ref.get("game_id") or "")
            level_id = str(vtask.get("level_id") or lb_ref.get("level_id") or "")
            rng_seed = vtask.get("rng_seed", lb_ref.get("rng_seed", 42))
            tick_rate_hz = vtask.get("tick_rate_hz", lb_ref.get("tick_rate_hz", 0.0))

            adapter_type = str(vtask.get("adapter_type") or entry.get("adapter_type") or "unknown")
            portability = str(
                vtask.get("portability")
                or entry.get("portability")
                or "portable_cross_platform"
            )
            family = str(vtask.get("family") or entry.get("family") or adapter_type)
            runtime_group = _classify_runtime_group(adapter_type, portability)

            category = str(entry.get("category") or "uncategorized")
            discipline_id = env_cat.get(game_id, "other")
            discipline_name = cat_names.get(discipline_id, "其他玩法")

            oracle_score = vtask.get("reference_score", lb_ref.get("final_score"))
            baseline_score = vtask.get("baseline_score")
            metric_label = str(vtask.get("metric_label") or lb_ref.get("metric_label") or "score")
            higher_is_better = bool(vtask.get("higher_is_better", lb_ref.get("higher_is_better", True)))
            require_solved = bool(vtask.get("require_solved", entry.get("require_solved", False)))
            ref_steps = vtask.get("reference_frames_or_moves", lb_ref.get("frames_or_moves"))
            oracle_agent = str(lb_ref.get("agent_id") or "")
            det_hash = str(vtask.get("reference_determinism_hash") or lb_ref.get("determinism_hash") or "")

            native_link = native_by_game.get(game_id)

            by_manifest[mpath.name] += 1
            by_runtime[runtime_group] += 1
            by_adapter[adapter_type] += 1
            by_portability[portability] += 1
            by_discipline[discipline_id] += 1
            by_category[category] += 1
            if game_id:
                unique_games.add(game_id)

            tasks_out.append(
                {
                    "task_id": task_id,
                    "title": str(entry.get("title") or task_id),
                    "manifest": mpath.name,
                    "suite": str(mdata.get("suite_name") or mdata.get("suite") or mpath.stem),
                    "game_id": game_id,
                    "level_id": level_id,
                    "rng_seed": rng_seed,
                    "tick_rate_hz": tick_rate_hz,
                    "category": category,
                    "discipline_id": discipline_id,
                    "discipline_name": discipline_name,
                    "adapter_type": adapter_type,
                    "runtime_group": runtime_group,
                    "portability": portability,
                    "family": family,
                    "size_bytes": size_bytes,
                    "size_kb": size_kb,
                    "file_count": len(files),
                    "baseline_score": baseline_score,
                    "oracle_score": oracle_score,
                    "metric_label": metric_label,
                    "higher_is_better": higher_is_better,
                    "require_solved": require_solved,
                    "reference_frames_or_moves": ref_steps,
                    "oracle_agent_id": oracle_agent,
                    "determinism_hash": det_hash,
                    "action_format": str(entry.get("action_format") or ""),
                    "objective": str(entry.get("objective") or ""),
                    "verifier_entrypoint": task_verifier,
                    "native_link": native_link,
                    "commands": {
                        "docker_build": BASE_DOCKER_BUILD,
                        "harbor_run": f"harbor run --task harbor/tasks/{task_id}",
                        "local_verify": _local_verify_cmd(task_id),
                    },
                }
            )

    total_bytes = sum(t["size_bytes"] for t in tasks_out)
    sizes_kb = [t["size_kb"] for t in tasks_out]
    native_linked = sum(1 for t in tasks_out if t["native_link"])
    native_videos = sum(1 for t in tasks_out if t["native_link"] and t["native_link"].get("has_movie"))

    disciplines_meta = [
        {
            "id": did,
            "name": cat_names.get(did, "其他玩法"),
            "count": count,
        }
        for did, count in by_discipline.most_common()
    ]

    runtimes_meta = [
        {
            "id": rid,
            "label": RUNTIME_GROUP_LABELS.get(rid, rid),
            "count": by_runtime[rid],
        }
        for rid in ("python", "nodejs", "c_portable", "native_c_arm64", "other")
        if by_runtime.get(rid, 0) > 0
    ]

    portability_meta = [
        {
            "id": pid,
            "label": PORTABILITY_LABELS.get(pid, pid),
            "count": count,
        }
        for pid, count in by_portability.most_common()
    ]

    return {
        "schema_version": "1.0",
        "base_image": "tasbench-base:latest",
        "native_catalog_linked": bool(native_by_game),
        "manifests": manifests_meta,
        "summary": {
            "total_tasks": len(tasks_out),
            "unique_games": len(unique_games),
            "manifest_count": len(manifests_meta),
            "total_bytes": total_bytes,
            "total_kb": round(total_bytes / 1024.0, 2),
            "min_task_kb": min(sizes_kb) if sizes_kb else 0.0,
            "max_task_kb": max(sizes_kb) if sizes_kb else 0.0,
            "avg_task_kb": round((total_bytes / len(tasks_out)) / 1024.0, 2) if tasks_out else 0.0,
            "all_under_15kb": all(t["size_bytes"] < 15 * 1024 for t in tasks_out),
            "native_linked_tasks": native_linked,
            "native_video_tasks": native_videos,
            "portable_tasks": sum(
                1 for t in tasks_out if t["portability"] != "precompiled_arm64_binary"
            ),
            "precompiled_arm64_tasks": by_portability.get("precompiled_arm64_binary", 0),
            "c_source_compiled_tasks": by_portability.get("portable_c_source_compiled", 0),
            "by_manifest": dict(by_manifest),
            "by_runtime_group": dict(by_runtime),
            "by_adapter_type": dict(by_adapter.most_common()),
            "by_portability": dict(by_portability.most_common()),
            "by_discipline": dict(by_discipline.most_common()),
            "by_category": dict(by_category.most_common()),
        },
        "disciplines": disciplines_meta,
        "runtimes": runtimes_meta,
        "portabilities": portability_meta,
        "commands": {
            "docker_build": BASE_DOCKER_BUILD,
            "validate_all": "python3 harbor/validate_all.py",
            "validate_all_full": "python3 harbor/validate_all.py --run-validators --json-out harbor-validation.json",
            "harbor_run_example": (
                f"harbor run --task harbor/tasks/{tasks_out[0]['task_id']}"
                if tasks_out
                else "harbor run --task harbor/tasks/tasbench-2048-standard"
            ),
        },
        "tasks": tasks_out,
    }


def _compact_html_payload(index_data: dict[str, Any]) -> dict[str, Any]:
    """Build a lean payload for inline HTML embedding (< 600 KB budget even at 420+ tasks)."""
    compact_tasks = []
    for t in index_data["tasks"]:
        nl = t["native_link"]
        item: dict[str, Any] = {
            "id": t["task_id"],
            "t": t["title"],
            "g": t["game_id"],
            "l": t["level_id"],
            "sd": t["rng_seed"],
            "hz": t["tick_rate_hz"],
            "c": t["category"],
            "d": t["discipline_id"],
            "dn": t["discipline_name"],
            "a": t["adapter_type"],
            "rg": t["runtime_group"],
            "p": t["portability"],
            "kb": t["size_kb"],
            "bs": t["baseline_score"],
            "os": t["oracle_score"],
            "ml": t["metric_label"],
            "hib": 1 if t["higher_is_better"] else 0,
            "rs": 1 if t["require_solved"] else 0,
            "st": t["reference_frames_or_moves"],
            "af": t["action_format"],
            "ob": t["objective"],
            "m": t["manifest"],
        }
        if nl:
            item["n"] = nl["card_id"]
            if nl.get("has_movie"):
                item["nm"] = 1
        compact_tasks.append(item)

    return {
        "schema_version": index_data["schema_version"],
        "base_image": index_data["base_image"],
        "native_catalog_linked": index_data["native_catalog_linked"],
        "manifests": index_data["manifests"],
        "summary": index_data["summary"],
        "disciplines": index_data["disciplines"],
        "runtimes": index_data["runtimes"],
        "portabilities": index_data["portabilities"],
        "commands": index_data["commands"],
        "tasks": compact_tasks,
    }


def build_harbor_page(
    repo_root: Path,
    harbor_dir: Path,
    out_dir: Path,
    template_path: Path,
    native_dir: Path | None = None,
) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    index_data = collect_harbor_index(repo_root=repo_root, harbor_dir=harbor_dir, native_dir=native_dir)

    index_path = out_dir / "harbor-index.json"
    index_path.write_text(
        json.dumps(index_data, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )

    template = template_path.read_text(encoding="utf-8")
    slot = "/*HARBOR_DATA*/null"
    if template.count(slot) != 1:
        raise ValueError(f"Template {template_path} must contain exactly one {slot!r} slot")

    compact = _compact_html_payload(index_data)
    encoded = json.dumps(compact, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    html_text = template.replace(slot, encoded.replace("<", r"\u003c"))

    html_path = out_dir / "harbor.html"
    html_path.write_text(html_text, encoding="utf-8")

    html_bytes = html_path.stat().st_size
    index_bytes = index_path.stat().st_size
    if html_bytes >= MAX_HTML_BYTES:
        raise ValueError(
            f"Generated harbor.html exceeds {MAX_HTML_BYTES // 1024} KB budget: {html_bytes} bytes ({html_bytes/1024:.1f} KB)"
        )

    print(
        f"Built {html_path} ({html_bytes / 1024:.1f} KB) and {index_path} ({index_bytes / 1024:.1f} KB) | "
        f"{index_data['summary']['total_tasks']} tasks across {index_data['summary']['manifest_count']} manifests | "
        f"native_links={index_data['summary']['native_linked_tasks']} "
        f"(videos={index_data['summary']['native_video_tasks']})"
    )
    return {
        "html_path": str(html_path),
        "html_bytes": html_bytes,
        "index_path": str(index_path),
        "index_bytes": index_bytes,
        "summary": index_data["summary"],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Build TASBench Harbor v1.0 static portal (harbor.html + harbor-index.json)."
    )
    parser.add_argument(
        "--repo-root",
        default=str(ROOT),
        help="Path to TASBench repository root.",
    )
    parser.add_argument(
        "--harbor-dir",
        default=None,
        help="Path to harbor/ directory (default: <repo-root>/harbor).",
    )
    parser.add_argument(
        "--out-dir",
        required=True,
        help="Output directory where harbor.html and harbor-index.json will be written.",
    )
    parser.add_argument(
        "--native-dir",
        default=None,
        help="Optional showcase/site directory containing native-catalog.json for replay cross-linking.",
    )
    parser.add_argument(
        "--template",
        default=None,
        help="Path to harbor.template.html (default: <repo-root>/site/harbor.template.html).",
    )
    args = parser.parse_args(argv)

    repo_root = Path(args.repo_root).resolve()
    harbor_dir = Path(args.harbor_dir).resolve() if args.harbor_dir else (repo_root / "harbor")
    out_dir = Path(args.out_dir).resolve()
    native_dir = Path(args.native_dir).resolve() if args.native_dir else None
    template_path = Path(args.template).resolve() if args.template else (repo_root / "site" / "harbor.template.html")

    build_harbor_page(
        repo_root=repo_root,
        harbor_dir=harbor_dir,
        out_dir=out_dir,
        template_path=template_path,
        native_dir=native_dir,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
