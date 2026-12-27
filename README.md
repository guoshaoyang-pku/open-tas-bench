# TASBench

**TASBench** is a deterministic, double-run SHA-256 verified benchmark and shared-kernel **Harbor v1.0** suite for game optimization, autonomous agents, foundation models, and human-in-the-loop (HITL) / hybrid tool-assisted speedruns (TAS).

- **Live Showcase (Video-First Gallery):** https://guoshaoyang-pku.github.io/TASBench-site/
- **Harbor v1.0 Task Catalog (849 `tasbench-*` tasks):** https://guoshaoyang-pku.github.io/TASBench-site/harbor.html
- **Technical Report & 3-Track Submissions:** https://guoshaoyang-pku.github.io/TASBench-site/report.html
- **Technical Report PDF:** `paper/TASBench_Technical_Report.pdf`
- **Repository (Apache-2.0):** https://github.com/guoshaoyang-pku/open-tas-bench

> **Naming disambiguation:** TASBench focuses on *tool-assisted speedrun (TAS)* and deterministic game optimization. It is unrelated to the ACM Multimedia 2024 audio spatialization benchmark named *TASBench* (Li et al., 2024). The GitHub repository keeps the slug `open-tas-bench` to preserve existing links.

## Highlights

- **328 cataloged open-source games** (310,238 GitHub stars; tagged `permissive`: 195, `copyleft`: 86, `asset_restricted`: 26, `unlicensed`: 21)
- **645 deterministic environments** across 13 gameplay disciplines (turn-based combinatorial puzzles to 240 Hz real-time physics and arcade games)
- **5,113 double-run SHA-256 verified trajectories** (100.0% `verified_double_run = true`; empirical report snapshot covers 5,097 runs / 644 envs prior to Wave 77 `ext_py_checkers_sherif`)
- **849 lightweight Harbor v1.0 tasks (`tasbench-*`)** across 357 unique games and 8 manifests (`4,342.36 KB` total, `4.46–6.12 KB` per task, avg `5.11 KB`, `< 15 KB` hard cap, zero duplicated kernels or tapes) over one shared base image (`tasbench-base:latest`)
- **Causal online pause-and-plan controller** (`harbor/runtime/causal_session.py`): history-only observation masking future waves, timestamped action macros up to `pause_at_tick`, immutable RNG seeds by default, and retry/wall-time tracking
- **295 online auto-playing silent H.264 MP4s** (`257` gallery MP4s incl. 20-wave / 653-zombie Peak Endless PvZ procedural render + `38` Terraria Boss fights across 18 Bosses)
- **Full 849-task offline host verification:** `noop` **0/849 (0.00%)**, shipped `baseline` **15/783 (1.92%)**, `oracle` **849/849 (100.00%)** deterministic (`134.5 ms` median / `501.1 ms` p95 verifier latency)

## Quick Start

```bash
# 0. One-command toolchain check & offline validation
./setup.sh

# 1. Build the shared Harbor v1.0 base image once (excludes submissions/runs/)
docker build -f harbor/base/Dockerfile -t tasbench-base:latest .

# 2. Validate all 849 task directories, <15 KB cap, and unique IDs offline
python3.11 -B harbor/validate_all.py

# 3. Run the 15-test anti-leakage, shared-kernel, and causal protocol suite
python3.11 -B -m unittest discover -s tests -p "test_harbor_suite.py" -v

# 4. Evaluate an agent, baseline, or oracle across all 849 tasks (or --suite portable)
python3.11 -B harbor/eval_runner.py --suite all --agent oracle --out eval_oracle_849.json
python3.11 -B harbor/eval_runner.py --suite portable --agent cmd:"python3 my_solver.py" --out eval_agent.json

# 5. Rebuild static web portals (Harbor + Technical Report + Video Showcase)
python3.11 -B scripts/build_harbor_page.py --out-dir site_out --native-dir site_out
python3.11 -B scripts/build_report_page.py --out-dir site_out --snapshot tasbench_empirical_snapshot.json
```

*Note:* All 849 task evaluations reported in the technical report ran offline on a macOS `arm64` host (Python 3.11.15, Node.js, `gcc`/`g++`); a local Docker daemon was not run. See `harbor/AGENT_QUICKSTART.md` and `paper/TASBench_Technical_Report.pdf` for portability notes (`747 / 849 = 88.0%` cross-platform/source-compiled; `102` precompiled `arm64` binaries).

## Open Call for Submissions (Three Separated Tracks)

We warmly welcome verified results across three separated leaderboard tracks — all routed through the exact same automated **double-run SHA-256 verification gate** (no self-reported scores accepted):

1. **Track A — Autonomous Agents:** Coding, CLI, container, and tool-using agents running inside `no-network` Harbor v1.0 containers (`submissions/runs/` excluded).
2. **Track B — Foundation Models & Policies:** Zero/few-shot LLMs, VLMs, RL policies, tree-search planners, and exact solvers under fixed `rng_seed` and `tick_rate_hz`.
3. **Track C — Human-in-the-Loop (HITL) & Hybrid TAS:** Human players, human-AI co-pilots, frame-by-frame TAS editors, and debugger-guided runs with mandatory disclosure (`human_interventions`, `human_wall_time_sec`, `save_states_used`, `assist_tools`).

See [`CONTRIBUTING.md`](CONTRIBUTING.md) and https://guoshaoyang-pku.github.io/TASBench-site/report.html for submission templates.

## Using with Coding Agents / Claude Code

This repository ships concise context guides at [`CLAUDE.md`](CLAUDE.md) and [`AGENTS.md`](AGENTS.md) with verified commands, architecture layout, and determinism rules.

## License

TASBench harness, Harbor v1.0 runtime, scripts, site templates, and documentation are licensed under the **Apache License, Version 2.0** — see [`LICENSE`](LICENSE). Vendored third-party game adapters retain their original upstream licenses — see [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).

## Citation

```bibtex
@misc{guo2026tasbench,
  title         = {TASBench: A Deterministic, Double-Run Verified Benchmark and
                   Shared-Kernel Harbor Suite for Game Optimization, Autonomous
                   Agents, and Human-in-the-Loop TAS},
  author        = {Shaoyang Guo},
  year          = {2026},
  howpublished  = {arXiv preprint},
  url           = {https://guoshaoyang-pku.github.io/TASBench-site/},
  note          = {Code: https://github.com/guoshaoyang-pku/open-tas-bench}
}
```
