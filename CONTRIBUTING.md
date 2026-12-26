# Contributing to open-tas-bench

> **Access notice:** This repository is currently **PRIVATE**. External community members will need collaborator access (or a future public mirror / intake endpoint) before opening issues or pull requests directly.

We accept two kinds of contributions:

1. **Game Nominations** — adding a verified open-source game to the benchmark catalog.
2. **TAS / Optimization Runs** — submitting a reproducible, verifiable run record.

## Workflow A: GitHub Issue Forms (Recommended)

Use the structured templates in `.github/ISSUE_TEMPLATE/`:

- **Submit a Game** (`submit-game.yml`) — supply name, repository URL, category, license tier, engine/language, optimization objective, replay/headless support, determinism notes, and spectator appeal (1–5).
- **Submit a Run** (`submit-run.yml`) — supply game name, exact commit SHA, scenario/level, RNG seed, metric/frames/score, replay URL or SHA-256 hash, and verifier command.

You can also generate pre-filled JSON and Issue links directly from the **Submit** tab in `site/index.html`.

## Workflow B: Pull Requests

### Adding a game
1. Add your entry to `scripts/seed_builder.py` (or `data/seed_games.json`).
2. Re-run metadata enrichment:
   ```bash
   python3 scripts/seed_builder.py
   python3 scripts/collect.py
   ```
3. Optionally validate the changes locally.
   ```bash
   python3 scripts/validate_submission.py
   ```
4. Submit the changes to `main`. No CI checks are required.

### Submitting a verified run
1. Drop a `<game>-<scenario>-<shortsha>.json` file inside `submissions/runs/`.
2. Include all required fields: `game`, `commit_sha`, `scenario`, `rng_seed`, `metric`, `replay_ref`, `verifier_command` (plus optional `notes`).
3. You can check the submission locally with `python3 scripts/validate_submission.py` and include reproduction logs in the PR description.

## Licensing Rules

Every catalog entry must carry an explicit `license_tier`:

- `permissive` — MIT, BSD, ISC, Apache-2.0, zlib, CC0, WTFPL, Artistic, NetHack GPL, etc. (code + bundled assets freely usable).
- `copyleft` — GPL, LGPL, AGPL, MPL, CC-BY-SA, etc. (must preserve share-alike / source disclosure obligations).
- `asset_restricted` — open-source or source-available code where proprietary game assets cannot be redistributed without an external copy.

Do **not** submit closed-source commercial games, proprietary SDK forks (e.g. Momentum Mod), or fan recompilers requiring commercial assets without OSI-licensed engine code.
