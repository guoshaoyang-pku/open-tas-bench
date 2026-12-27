# TASBench Harbor v1.0 Benchmark Suite

A shared-kernel, zero-duplication Harbor v1.0 benchmark suite for **TASBench** (**211 verified tasks** across **110 unique game IDs**).

## Shared-Kernel Architecture

Instead of copying game engines, upstream repositories, or replay blobs into every task directory, all benchmark assets live in **one** shared base image (`tasbench-base:latest`):

- `harbor/base/Dockerfile`: Builds `tasbench-base:latest` from `python:3.12-slim-bookworm`, installs Node.js 22 LTS + `gcc`/`g++` once, and copies `/opt/tasbench/{harness,data,scripts,harbor}` once.
- `harbor/runtime/`: Single shared deterministic double-run evaluator (`evaluator.py`, `verify.py`, `py_ext_replay.py`, `js_replay.mjs`) supporting:
  1. `python_base_env` (64 tasks) — any `BaseEnv` subclass in `harness/envs/*.py`
  2. `python_micro` (8 tasks) — custom-API micro-environments (`pvz_rhythm_micro`, `pvz_micro`, `clash_perfect_micro`, `nonogram`)
  3. `python_ext` (63 tasks) — self-contained pure-Python external adapters under `harness/adapters/ext_py_*/` via `harbor/runtime/py_ext_replay.py`
  4. `js_node` (76 tasks) — zero-dependency Node.js ESM adapters under `harness/adapters/ext_js_*/` via `harbor/runtime/js_replay.mjs`
- `harbor/tasks/<task_id>/`: Ultra-lightweight Harbor v1.0 task folders (**~4.5–5.2 KB each**, strictly `< 15 KB` cap) containing **zero** duplicated game kernels or action tapes:
  - `task.toml` (Harbor v1.0 schema, unique canary GUID, `environment_mode = "separate"`, `network_mode = "no-network"`)
  - `instruction.md`
  - `environment/Dockerfile` (3 lines: `FROM tasbench-base:latest` + `COPY task.json baseline.json /app/`)
  - `environment/task.json`, `environment/baseline.json`
  - `tests/test.sh`, `tests/task.json`
  - `solution/solve.sh` (oracle script reading the verified reference run from `/opt/tasbench/submissions/runs/<file>.json` -> `/app/solution.json`)

> **Anti-leakage design**: `submissions/runs/` is intentionally **not** copied into `tasbench-base:latest` so agent containers cannot read oracle runs. Mount `submissions/runs/` read-only at `/opt/tasbench/submissions/runs` only when executing oracle mode.

## Quickstart (Docker & Harbor)

```bash
# 1. Build the single shared base image once from the TASBench repo root:
docker build -f harbor/base/Dockerfile -t tasbench-base:latest .

# 2. (Optional) Regenerate all task directories from harbor/manifest.json:
python3 harbor/generate.py

# 3. Run offline end-to-end validation (no Docker daemon required):
python3 harbor/validate.py --json-out /tmp/harbor-validation.json

# 4. Run a single task with Harbor CLI (agent mode):
harbor run --task harbor/tasks/tasbench-2048-standard

# 5. Run oracle verification in Docker (mount submissions/runs read-only):
docker run --rm \
  -v "$PWD/submissions/runs:/opt/tasbench/submissions/runs:ro" \
  -v "$PWD/harbor/tasks/tasbench-2048-standard/tests:/tests:ro" \
  -v "$PWD/harbor/tasks/tasbench-2048-standard/solution:/solution:ro" \
  tasbench-base:latest \
  bash -c 'bash /solution/solve.sh && bash /tests/test.sh'
```

## Scaling to Additional TASBench Environments

Because each task directory is ~4.8 KB and references the shared `/opt/tasbench` layer:

- **Adding any new `BaseEnv` environment**: Append one JSON entry to `harbor/manifest.json` with `adapter_type: "python_base_env"`, `env_module`, `env_class`, `baseline_run`, `reference_run`, and `action_schema`, then run `python3 harbor/generate.py` and `python3 harbor/validate.py`.
- **Adding a custom Python micro-env**: Register a replay handler in `harbor/runtime/evaluator.py` and add its manifest entry with `adapter_type: "python_micro"`.
- **Adding a self-contained pure-Python external adapter**: Register a replay handler in `harbor/runtime/py_ext_replay.py` and add its manifest entry with `adapter_type: "python_ext"` and `py_adapter`.
- **Adding a self-contained JS/TS adapter**: Register a replay branch in `harbor/runtime/js_replay.mjs` and add its manifest entry with `adapter_type: "js_node"`.
- **Adding compiled C/C++ adapters (`ext_c_*` / `ext_cpp_*`)**: `gcc`, `g++`, and `make` are already installed once in `tasbench-base:latest`; compile shared binaries once in `harbor/base/Dockerfile` (e.g., `/opt/tasbench/bin/`) and dispatch via a shared `c_cli` handler in `evaluator.py` without copying binaries into task directories.
- **External upstream adapters**: Any adapter under `harness/adapters/` that currently loads an external `/tmp/...` upstream clone (such as `ext_puzzlescript*`) should first vendor its pinned upstream source into a shared `/opt/tasbench/third_party/` layer in `harbor/base/Dockerfile` so every task remains 100% offline (`no-network`) and self-contained.
