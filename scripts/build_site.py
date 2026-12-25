#!/usr/bin/env python3
"""Inject data/games.json, frameworks.json, meta.json, and leaderboard.json into site/index.html."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SITE = ROOT / "site"

games = json.loads((DATA / "games.json").read_text(encoding="utf-8"))
frameworks = json.loads((DATA / "frameworks.json").read_text(encoding="utf-8"))
meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
lb_path = DATA / "leaderboard.json"
leaderboard = json.loads(lb_path.read_text(encoding="utf-8")) if lb_path.exists() else {"entries": []}

payload = json.dumps(
    {"games": games, "frameworks": frameworks, "meta": meta, "leaderboard": leaderboard},
    ensure_ascii=False,
).replace("</script>", "<\\/script>")

template = (SITE / "template.html").read_text(encoding="utf-8")
marker = "/*__OPEN_TAS_BENCH_DATA__*/null"
if marker not in template:
    raise RuntimeError(f"Marker not found in site/template.html: {marker}")

out = template.replace(marker, payload, 1)
(SITE / "index.html").write_text(out, encoding="utf-8")
print(
    f"Built site/index.html ({len(out):,} bytes) with "
    f"{len(games)} games, {len(frameworks)} frameworks, {len(leaderboard.get('entries', []))} verified runs."
)
