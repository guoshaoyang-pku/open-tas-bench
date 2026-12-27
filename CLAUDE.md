# CLAUDE.md — TASBench

**License:** Apache-2.0 (third-party adapters retain upstream licenses) | **Stack:** Python 3.11+, Node.js, C/C++ (optional), Docker (optional)

## What

TASBench is a deterministic, double-run SHA-256 verified benchmark and shared-kernel **Harbor v1.0** suite (849 `tasbench-*` tasks across 357 unique games and 8 manifests) for game optimization, autonomous agents, foundation models, and human-in-the-loop (HITL) / hybrid TAS.

## Quick Start

```bash
./setup.sh                                                       # Check toolchain & validate 849 Harbor tasks + tests
python3.11 -B harbor/validate_all.py                             # Verify all 849 tasks, <15 KB cap, zero copied kernels
python3.11 -B -m unittest discover -s tests -p "test_harbor_suite.py" -v  # 15 anti-leakage & causal protocol tests
```

## Common Commands

```bash
# Shared-kernel Harbor v1.0 container image (excludes submissions/runs/)
docker build -f harbor/base/Dockerfile -t tasbench-base:latest .

# Evaluate agents / oracle / baseline across suites (all | portable | python | js | native_c)
python3.11 -B harbor/eval_runner.py --suite all --agent oracle --out eval_oracle_849.json
python3.11 -B harbor/eval_runner.py --suite portable --agent noop --out eval_noop.json
python3.11 -B harbor/eval_runner.py --suite portable --agent cmd:"python3 my_solver.py" --out eval_agent.json

# Validate community run submissions
python3.11 -B scripts/validate_submission.py

# Build static web portals (video showcase, Harbor catalog, report page)
python3.11 -B scripts/build_site.py
python3.11 -B scripts/build_harbor_page.py --out-dir site_out --native-dir site_out
python3.11 -B scripts/build_report_page.py --out-dir site_out --snapshot tasbench_empirical_snapshot.json
```

## Architecture

```
harbor/
  tasks/tasbench-*/     849 lightweight task wrappers (4.46–6.12 KB each, 8 files, zero kernels/tapes)
  manifest*.json        8 suite manifests (base, wave5, wave6, wave7, native_c, native_cpp, puzzlescript, flagship)
  runtime/              Shared replay runners (evaluator.py, js_replay.mjs, py_ext_replay.py, causal_session.py)
  base/Dockerfile       Single shared base image (tasbench-base:latest)
  eval_runner.py        Isolated agent evaluator (no submissions/runs/ leakage)
  validate_all.py       Offline suite integrity validator
harness/
  envs/                 Built-in deterministic micro-environments (e.g. pvz_rhythm_micro.py)
  adapters/             Third-party game adapters with pinned upstream commits & UPSTREAM_LICENSE files
data/                   Catalog, leaderboard.json, meta.json, category maps
submissions/runs/       Double-run SHA-256 verified replay JSONs (tracked even if global ignore hides runs/)
scripts/                Site builders & replay/audit utilities
site/                   Zero-CDN white-theme HTML templates
paper/                  Neutral single-column arXiv LaTeX report & compiled PDF
tests/                  Anti-leakage, shared-kernel, and causal pause-and-plan tests
```

## Rules & Gotchas

- Always run Harbor and site scripts with `python3.11 -B` (`tomllib` is required and `.pyc` stays out of the repo).
- Never modify `determinism_hash` values or weaken double-run SHA-256 verification.
- Causal strategy evaluation uses `harbor/runtime/causal_session.py` (history-only state, explicit `pause_at_tick`, immutable RNG seed by default, retry & wall-time logging).
- For submissions, see [CONTRIBUTING.md](CONTRIBUTING.md). For third-party licenses, see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
