#!/usr/bin/env python3
"""Build self-contained white-theme TASBench report & submission portal (`report.html`)."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def build_report_page(out_dir: Path, snapshot_path: Path, template_path: Path) -> dict:
    snap = json.loads(snapshot_path.read_text(encoding="utf-8"))
    ev = snap["eval_849"]

    def fmt_row(label: str, s: dict, total_suffix: str) -> dict:
        v = s["verifier_latency_s"]
        return {
            "label": label,
            "evaluated": f"{s['evaluated']} / {total_suffix}",
            "passed": str(s["passed"]),
            "pass_pct": f"{s['pass_at_1'] * 100:.2f}%",
            "mean_reward": f"{s['mean_reward']:.6f}",
            "det": f"{s['deterministic']} / {s['evaluated']}",
            "lat": f"{v['median']*1000:.1f} ms / {v['p95']*1000:.1f} ms",
        }

    payload = {
        "envs": snap["leaderboard"]["unique_environments"],
        "runs": snap["leaderboard"]["total_runs"],
        "tasks": snap["harbor_suite"]["total_tasks"],
        "avg_kb": f"{snap['harbor_suite']['avg_task_kb']:.2f}",
        "movies": snap["native_showcase"]["board_cards_with_movie"] + snap["native_showcase"]["independent_movies_online"],
        "eval_rows": [
            fmt_row("No-Op (空提交)", ev["noop"], "849"),
            fmt_row("Baseline (内置基线，跳过 66)", ev["baseline"], "849"),
            fmt_row("Oracle (参考解双跑复现)", ev["oracle"], "849"),
        ],
    }

    tpl = template_path.read_text(encoding="utf-8")
    slot = "/*REPORT_DATA*/null"
    if tpl.count(slot) != 1:
        raise ValueError(f"Expected exactly one {slot!r} in {template_path}")

    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    html = tpl.replace(slot, encoded.replace("<", r"\u003c"))

    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "report.html"
    out_path.write_text(html, encoding="utf-8")
    sz = out_path.stat().st_size
    if sz >= 120 * 1024:
        raise ValueError(f"report.html exceeds 120 KB cap: {sz} bytes")
    print(f"Built {out_path} ({sz / 1024:.1f} KB)")
    return {"path": str(out_path), "bytes": sz}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--snapshot", required=True)
    ap.add_argument("--template", default=str(ROOT / "site" / "report.template.html"))
    args = ap.parse_args()
    build_report_page(Path(args.out_dir), Path(args.snapshot), Path(args.template))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
