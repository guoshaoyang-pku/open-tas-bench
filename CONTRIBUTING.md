# Contributing to TASBench

TASBench is open source under the **Apache License, Version 2.0** (see [`LICENSE`](LICENSE) and [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md)). Contributions are welcome via GitHub Issues and Pull Requests on [open-tas-bench](https://github.com/guoshaoyang-pku/open-tas-bench).

We accept two categories of contributions:

1. **Verified Benchmark Runs (3 Separated Tracks)** — Autonomous Agents, Foundation Models & Policies, and Human-in-the-Loop (HITL) / Hybrid TAS.
2. **Open-Source Game Nominations** — adding permissively licensed, deterministic games to the catalog.

## Three-Track Run Submission Rules

Every run enters **only** after independent double-run replay matches the exact SHA-256 `determinism_hash` (`tests/test.sh` or `harbor/eval_runner.py`). No self-reported scores are accepted.

| Track | `track` Value | Eligible Systems | Mandatory Disclosure Fields |
| --- | --- | --- | --- |
| **Track A: Autonomous Agents** | `"autonomous_agent"` | Coding, CLI, container, and tool-use agents evaluated via Harbor v1.0 | `agent_or_model`, scaffold version, `token_budget`, `wall_time_sec`, `no-network` sandbox attestation, step count |
| **Track B: Foundation Models & Policies** | `"model_policy"` | Zero/few-shot LLMs, VLMs, RL policies, search/exact solvers | weights or API snapshot date, observation modality, training exposure, compute budget, reproduction command |
| **Track C: Human-in-the-Loop & Hybrid TAS** | `"human_in_the_loop"` | Human players, human-AI co-pilots, TAS editors, debugger-guided runs | `hitl_disclosure`: `human_interventions`, `human_wall_time_sec`, `save_states_used`, `assist_tools` |

### Submission Receipt Example

```json
{
  "schema_version": "1.0",
  "track": "human_in_the_loop",
  "task_id": "tasbench-2048-standard",
  "game_id": "2048",
  "level_id": "standard-4x4",
  "rng_seed": 42,
  "upstream_commit_sha": "<40-char-sha>",
  "submitter": "Name or Handle (Affiliation)",
  "agent_or_model": "human+claude-code (scaffold vX.Y)",
  "token_budget": null,
  "wall_time_sec": 420.0,
  "hitl_disclosure": {
    "human_interventions": 3,
    "human_wall_time_sec": 180.0,
    "save_states_used": 2,
    "assist_tools": ["python-search-script", "frame-stepper"]
  },
  "verifier_receipt": {
    "determinism_hash": "sha256:...",
    "final_score": 24320.0,
    "reward": 1.0,
    "double_run_verified": true
  },
  "actions": ["U", "L", "D", "R"]
}
```

## Workflow A: GitHub Issue Forms

- **Submit a Run** (`.github/ISSUE_TEMPLATE/submit-run.yml`) — attach target `task_id` (`tasbench-*`), track, commit SHA, RNG seed, verifier receipt, and action tape.
- **Submit a Game** (`.github/ISSUE_TEMPLATE/submit-game.yml`) — supply repository URL, license tier, engine/language, determinism notes, and headless replay details.

## Workflow B: Pull Requests

1. Drop `<task_id>__<track>__<handle>.json` inside `submissions/runs/`.
2. Run local verification:
   ```bash
   python3.11 -B harbor/eval_runner.py --task <task_id> --agent oracle
   python3.11 -B scripts/validate_submission.py
   ```
3. Include the verifier `report.json` summary and reproduction command in your PR description.

## Licensing Rules

Every catalog entry must carry an explicit `license_tier`: `permissive` (MIT, BSD, ISC, Apache-2.0, zlib, CC0), `copyleft` (GPL, LGPL, AGPL, MPL, CC-BY-SA), `asset_restricted` (open engine requiring proprietary assets), or `unlicensed` (research awareness only, never vendored). Commercial closed-source titles and proprietary SDK forks are excluded.
