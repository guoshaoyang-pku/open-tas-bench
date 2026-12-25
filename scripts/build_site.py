#!/usr/bin/env python3
"""Build self-contained minimal site/index.html with embedded catalog, closed-client tier, PvZ1/PvZ2 specs, and capped real action-tape previews."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SITE = ROOT / "site"
PVZ_DIR = ROOT / "harness" / "adapters" / "pvz_specs"
MAX_PREVIEW_ACTIONS = 500

games = json.loads((DATA / "games.json").read_text(encoding="utf-8"))
frameworks = json.loads((DATA / "frameworks.json").read_text(encoding="utf-8"))
meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
closed_client = json.loads((DATA / "closed_client_tier.json").read_text(encoding="utf-8"))
leaderboard = json.loads((DATA / "leaderboard.json").read_text(encoding="utf-8"))

# Load isolated PvZ1/PvZ2 specs (proposed_schema_unverified_in_engine; zero fabricated metrics)
pvz_repos_doc = json.loads((PVZ_DIR / "pvz_repos.json").read_text(encoding="utf-8")) if (PVZ_DIR / "pvz_repos.json").exists() else {}
pvz1_scen_doc = json.loads((PVZ_DIR / "pvz1_scenarios.json").read_text(encoding="utf-8")) if (PVZ_DIR / "pvz1_scenarios.json").exists() else {}
pvz2_scen_doc = json.loads((PVZ_DIR / "pvz2_scenarios.json").read_text(encoding="utf-8")) if (PVZ_DIR / "pvz2_scenarios.json").exists() else {}
pvz1_prop_doc = json.loads((PVZ_DIR / "pvz1_propositions.json").read_text(encoding="utf-8")) if (PVZ_DIR / "pvz1_propositions.json").exists() else {}

pvz_bundle = {
    "repos": pvz_repos_doc.get("repos", []),
    "pvz1_scenarios": pvz1_scen_doc.get("scenarios", []),
    "pvz2_scenarios": pvz2_scen_doc.get("scenarios", []),
    "pvz1_propositions": pvz1_prop_doc.get("propositions", []),
}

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
        "pvz": pvz_bundle,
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

# Cleanly surface PvZ1 & PvZ2 classic levels + 37 PvZ1 community propositions in Hard / Closed-Client tab
# without modifying site/template.html directly or fabricating any times/WRs/flags.
pvz_heading_old = '<h3 style="margin:12px 0 8px">Scripted Combat, Siege &amp; Play-as-Mob Scenarios (36 — Proposed Schema)</h3>'
pvz_heading_new = (
    f'<h3 style="margin:12px 0 8px">Scripted Combat, Siege, PvZ1/PvZ2 Classic Levels &amp; 37 PvZ1 Propositions '
    f'(36 + {len(pvz_bundle["pvz1_scenarios"])} + {len(pvz_bundle["pvz2_scenarios"])} + {len(pvz_bundle["pvz1_propositions"])} — Proposed Schema)</h3>'
)
template = template.replace(pvz_heading_old, pvz_heading_new, 1)

pvz_note_old = 'All <b>5-seed hard suites</b> and <b>36 scripted combat scenarios</b> are marked <b>Proposed Schema / Unverified In-Engine</b>'
pvz_note_new = (
    f'All <b>5-seed hard suites</b>, <b>36 scripted combat scenarios</b>, and '
    f'<b>PvZ 1 ({len(pvz_bundle["pvz1_scenarios"])}) &amp; PvZ 2 ({len(pvz_bundle["pvz2_scenarios"])}) classic levels + '
    f'{len(pvz_bundle["pvz1_propositions"])} PvZ1 community propositions</b> ({len(pvz_bundle["repos"])} BYO-asset repos) '
    f'are marked <b>Proposed Schema / Unverified In-Engine</b>'
)
template = template.replace(pvz_note_old, pvz_note_new, 1)

pvz_kpi_old = '["Closed-Client", `${cc.total_repos || 0} repos · ${meta.scripted_scenarios || 0} scenarios`],'
pvz_kpi_new = (
    '["Closed-Client", `${cc.total_repos || 0} repos · ${meta.scripted_scenarios || 0} scenarios · '
    'PvZ ${((DATA.pvz||{}).pvz1_scenarios||[]).length}+${((DATA.pvz||{}).pvz2_scenarios||[]).length}+${((DATA.pvz||{}).pvz1_propositions||[]).length} props`],'
)
template = template.replace(pvz_kpi_old, pvz_kpi_new, 1)

pvz_scen_old = """    ...(scRoot.dst_bosses || []).map(x => ({...x, group:"DST Boss"})),
  ];
  let scFilter = "ALL";
  function renderScens() {
    document.getElementById("cc-scen-filters").innerHTML = ["ALL","Terraria Boss","MC Siege","MC Play-as-Mob","DST Boss"].map(g =>"""

pvz_scen_new = """    ...(scRoot.dst_bosses || []).map(x => ({...x, group:"DST Boss"})),
    ...(((DATA.pvz || {}).pvz1_scenarios) || []).map(x => ({
      name: x.name,
      group: "PvZ1 Classic",
      primary_metric: x.primary_metric || "proposed",
      constraints: [x.venue, x.mode, ...(x.mechanics || []).slice(0, 3)].filter(Boolean),
      status_lbl: "Proposed · Unverified",
    })),
    ...(((DATA.pvz || {}).pvz2_scenarios) || []).map(x => ({
      name: x.name,
      group: "PvZ2 Classic",
      primary_metric: x.primary_metric || "proposed",
      constraints: [x.world, x.mode, ...(x.mechanics || []).slice(0, 3)].filter(Boolean),
      status_lbl: "Proposed · Unverified",
    })),
    ...(((DATA.pvz || {}).pvz1_propositions) || []).map(x => ({
      name: (x.name_zh ? x.name_zh + " — " : "") + (x.name_en || x.id),
      group: "PvZ1 Propositions",
      primary_metric: x.category || "community_proposition",
      constraints: [x.venue, ...(x.constraints || [])].filter(Boolean),
      status_lbl: "Proposed · Unverified",
    })),
  ];
  let scFilter = "ALL";
  function renderScens() {
    document.getElementById("cc-scen-filters").innerHTML = ["ALL","Terraria Boss","MC Siege","MC Play-as-Mob","DST Boss","PvZ1 Classic","PvZ2 Classic","PvZ1 Propositions"].map(g =>"""
template = template.replace(pvz_scen_old, pvz_scen_new, 1)

pvz_status_old = '<td><span class="pill p-unl">Proposed · SSG/RSG</span></td>'
pvz_status_new = '<td><span class="pill p-unl">${esc(x.status_lbl || "Proposed · SSG/RSG")}</span></td>'
template = template.replace(pvz_status_old, pvz_status_new, 1)

pvz_filter_ph_old = 'placeholder="Filter 34 envs / runs..."'
pvz_filter_ph_new = f'placeholder="Filter {leaderboard.get("total_envs", 0)} envs / {len(leaderboard.get("entries", []))} runs..."'
template = template.replace(pvz_filter_ph_old, pvz_filter_ph_new, 1)

out = template.replace(marker, payload, 1)
(SITE / "index.html").write_text(out, encoding="utf-8")
print(
    f"Built site/index.html ({len(out):,} bytes) | "
    f"{len(games)} games | {len(frameworks)} frameworks | "
    f"{closed_client.get('total_repos', 0)} closed-client repos | "
    f"PvZ: {len(pvz_bundle['repos'])} repos, {len(pvz_bundle['pvz1_scenarios'])} PvZ1, "
    f"{len(pvz_bundle['pvz2_scenarios'])} PvZ2, {len(pvz_bundle['pvz1_propositions'])} propositions | "
    f"{len(leaderboard.get('entries', []))} verified trajectories."
)
