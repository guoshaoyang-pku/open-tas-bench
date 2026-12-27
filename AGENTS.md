# AGENTS.md — TASBench

Instructions for coding and autonomous agents working in this repository (mirrors [CLAUDE.md](CLAUDE.md)).

## Quick Verification

```bash
./setup.sh
python3.11 -B harbor/validate_all.py
python3.11 -B -m unittest discover -s tests -p "test_harbor_suite.py" -v
```

## Evaluation & Build Commands

```bash
# Harbor v1.0 base image (optional; excludes submissions/runs/)
docker build -f harbor/base/Dockerfile -t tasbench-base:latest .

# Run Harbor evaluations
python3.11 -B harbor/eval_runner.py --suite portable --agent oracle --out eval_oracle.json
python3.11 -B harbor/eval_runner.py --suite portable --agent cmd:"python3 my_solver.py" --out eval_agent.json

# Validate replay submissions
python3.11 -B scripts/validate_submission.py

# Rebuild static sites
python3.11 -B scripts/build_site.py
python3.11 -B scripts/build_harbor_page.py --out-dir site_out --native-dir site_out
python3.11 -B scripts/build_report_page.py --out-dir site_out --snapshot tasbench_empirical_snapshot.json
```

## Key Paths

- `harbor/tasks/tasbench-*/`: 849 task specs (each `< 15 KB`, exact 8 files, zero duplicated kernels/tapes).
- `harbor/runtime/causal_session.py`: causal online pause-and-plan controller (history-only observation, locked seed default, retry/time tracking).
- `harbor/runtime/evaluator.py` & `harbor/eval_runner.py`: shared double-run SHA-256 verifier and sandboxed evaluator.
- `harness/envs/pvz_rhythm_micro.py`: deterministic PvZ micro-environment including 20-wave `pe_endless_peak_20w`.
- `submissions/runs/`: verified replay JSONs (never peek into this directory during agent evaluation).
- `paper/TASBench_Technical_Report.pdf`: 21-page technical report (39 API-verified references).

## Constraints

- Use `python3.11 -B` to ensure `tomllib` availability and avoid `__pycache__`.
- Preserve `determinism_hash` parity and existing scenario hashes on any environment edit.
- Keep `submissions/runs/` isolated from non-oracle agent sandboxes.
- See [LICENSE](LICENSE) (Apache-2.0) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
