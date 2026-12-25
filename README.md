# open-tas-bench

A verified, deduplicated catalog of open-source games and TAS / replay frameworks designed for **reproducible game-optimization and tool-assisted speedrun (TAS) benchmarking** — plus a live metadata collector, community submission channel, and zero-dependency interactive explorer.

> **Repository visibility:** `PRIVATE`. External community members require collaborator access (or a future public mirror / intake endpoint) before opening issues or pull requests directly.
>
> **Naming note:** Intentionally named `open-tas-bench` to avoid collision with the existing `TASBench` audio benchmark.

## Highlights

- **159 unique open-source games** across 8 categories (153 live-enriched via GitHub/GitLab/Codeberg APIs; 310,343 total stars)
- **8 TAS / replay / harness frameworks** (`libTAS`, `BizHawk`, `DDNet` + `ddnet-rs`, `RetroArch`, `SourcePauseTool`, `SpeedrunBench`, `Stable-Retro`, `TASVideos`)
- **License-aware categorization**: 78 `permissive`, 80 `copyleft`, 1 `asset_restricted`
- **Self-contained interactive website** (`site/index.html`) with live KPIs, SVG charts, searchable/filterable explorer, detail modal, Frameworks tab, and Submit Game / Submit Run generator

## Repository Layout

```text
open-tas-bench/
├── data/
│   ├── seed_games.json          # Verified deduplicated seed catalog (159 games)
│   ├── seed_frameworks.json     # Verified TAS/replay frameworks (8)
│   ├── games.json               # Live-enriched game records
│   ├── frameworks.json          # Live-enriched framework records
│   └── meta.json                # Aggregate stats, starter picks, excluded items
├── scripts/
│   ├── seed_builder.py          # Regenerates seed JSON files
│   ├── collect.py               # Live metadata enrichment (GitHub/GitLab/Codeberg)
│   ├── build_site.py            # Injects latest JSON into standalone site/index.html
│   └── validate_submission.py   # Schema, license, appeal & deduplication validator
├── site/
│   ├── template.html            # Dark-themed interactive UI template
│   └── index.html               # Built standalone website (zero external deps)
├── submissions/
│   ├── README.md                # Run submission format & example
│   └── runs/                    # Drop-in directory for verified run JSON files
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── submit-game.yml      # Structured game nomination form
│   │   └── submit-run.yml       # Structured TAS/optimization run form
│   └── workflows/
│       └── validate.yml         # CI check running validate_submission.py
├── CONTRIBUTING.md              # Issue & PR contribution guidelines
└── README.md
```

## Quick Start

```bash
# 1. Regenerate seed files (if edited)
python3 scripts/seed_builder.py

# 2. Enrich with live repository metadata (uses `gh auth token` or GH_TOKEN automatically)
python3 scripts/collect.py

# 3. Validate schemas, license tiers, and deduplication
python3 scripts/validate_submission.py

# 4. Rebuild self-contained interactive site
python3 scripts/build_site.py

# 5. Preview locally
python3 -m http.server 8000 --directory site
```

## Phase-1 Starter Benchmark Picks

Selected for fast headless stepping, crisp determinism, strong visual spectacle, and permissive or native-replay ergonomics:

- **DDNet** (50 Hz native demo replays, iconic hook physics)
- **Ninja Game** (minimalist MIT precision platformer)
- **Quad-Fighter-2** (pure Rust Macroquad fighter, crisp frame data)
- **Taisei Project** (MIT bullet-hell with deterministic `.tsr` replays)
- **HexGL** (MIT Three.js anti-gravity racer)
- **Q1K3** (13KB MIT Quake-like 3D FPS in JS/WebGL)
- **13th Floor** (MIT js13k micro-game speedrun target)
- **Panel Attack** (MIT lockstep rollback Panel de Pon)
- **baba-is-auto** (MIT C++/Python rule-manipulation puzzle API)

## Licensing Guardrails & Exclusions

Excluded commercial / non-free titles are tracked explicitly in `data/meta.json`:
- **PolyTrack** — proprietary/commercial web racer
- **Momentum Mod** — proprietary Valve Source SDK restrictions
- **Noita (decompilers / recompilers)** — commercial closed-source game requiring proprietary assets

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for license tagging rules (`permissive`, `copyleft`, `asset_restricted`) and submission workflows.
