#!/usr/bin/env python3
"""Build self-contained minimal site/index.html with embedded catalog, closed-client tier, and capped real action-tape previews."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SITE = ROOT / "site"
MAX_PREVIEW_ACTIONS = 500

games = json.loads((DATA / "games.json").read_text(encoding="utf-8"))
frameworks = json.loads((DATA / "frameworks.json").read_text(encoding="utf-8"))
meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
closed_client = json.loads((DATA / "closed_client_tier.json").read_text(encoding="utf-8"))
leaderboard = json.loads((DATA / "leaderboard.json").read_text(encoding="utf-8"))

# Build compact real action-tape previews (no fabricated actions!)
previews = {}
for e in leaderboard.get("entries", []):
    rf = ROOT / e["run_file"]
    if not rf.exists():
        continue
    d = json.loads(rf.read_text(encoding="utf-8"))
    acts = d.get("actions", [])
    compact_acts = []
    for a in acts[:MAX_PREVIEW_ACTIONS]:
        if isinstance(a, (str, int, float, bool)):
            compact_acts.append(a)
        else:
            compact_acts.append(json.dumps(a, separators=(",", ":")))
    previews[e["run_file"]] = {
        "actions": compact_acts,
        "total": len(acts),
        "truncated": len(acts) > MAX_PREVIEW_ACTIONS,
    }

payload = json.dumps(
    {
        "games": games,
        "frameworks": frameworks,
        "meta": meta,
        "closed_client": closed_client,
        "leaderboard": leaderboard,
        "previews": previews,
    },
    ensure_ascii=False,
    separators=(",", ":"),
).replace("</script>", "<\\/script>")

template = (SITE / "template.html").read_text(encoding="utf-8")
marker = "/*__OPEN_TAS_BENCH_DATA__*/null"
if marker not in template:
    raise RuntimeError(f"Marker not found in site/template.html: {marker}")

out = template.replace(marker, payload, 1)
(SITE / "index.html").write_text(out, encoding="utf-8")
print(
    f"Built site/index.html ({len(out):,} bytes) | "
    f"{len(games)} games | {len(frameworks)} frameworks | "
    f"{closed_client.get('total_repos', 0)} closed-client repos | "
    f"{len(leaderboard.get('entries', []))} verified trajectories."
)
