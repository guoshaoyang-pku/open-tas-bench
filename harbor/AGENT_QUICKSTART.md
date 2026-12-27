# TASBench Harbor v1.0 — Developer & AI Agent Quickstart

TASBench exposes deterministic game optimization and TAS benchmarks as lightweight **Harbor v1.0** tasks under `harbor/tasks/<task_id>/`.

## 1. Architecture & Portability

- **Shared-Kernel Base Image (`tasbench-base:latest`)**: Built once from `harbor/base/Dockerfile` (Python 3.12, Node.js 22 LTS, `gcc`/`g++`, plus `/opt/tasbench/{harness,data,scripts,harbor}`).
- **Ultra-Lightweight Task Folders**: Every `harbor/tasks/<task_id>/` contains exactly **8 files** (`< 15 KB` cap, ~4.5–5.7 KB each) and a 3-line `environment/Dockerfile` (`FROM tasbench-base:latest`). Zero game kernels or reference action tapes are copied into task directories.
- **Anti-Leakage Boundary**: `submissions/runs/` is intentionally excluded from `tasbench-base:latest`. Only mount it read-only when running oracle verification.
- **Portability Disclosure**:
  - **Portable Python & Node.js tasks** (`manifest.json`): Run identically across `linux/amd64`, `linux/arm64`, and macOS hosts.
  - **Portable C source-compiled tasks** (`portability: "portable_c_source_compiled"` in `manifest_native_c.json`): Compiled from vendored C source via `gcc` on demand.
  - **Precompiled arm64 native C/C++ tasks** (`portability: "precompiled_arm64_binary"` in `manifest_native_c.json`): Execute precompiled macOS arm64 host binaries (Crisp C11, Tatham C, and precompiled C/C++ drivers); cross-architecture Linux containers must recompile those drivers for the target ISA.

---

## 2. Build the Shared Base Image (Once)

From the TASBench repository root:

```bash
docker build -f harbor/base/Dockerfile -t tasbench-base:latest .
```

---

## 3. Running Tasks

### Option A: Single Task with Harbor CLI (Agent Mode)

```bash
harbor run --task harbor/tasks/tasbench-2048-standard
```

### Option B: Oracle Verification in Docker

Mount `submissions/runs/` read-only so `solution/solve.sh` can extract the verified reference actions into `/app/solution.json`, then execute `tests/test.sh`:

```bash
TASK=tasbench-2048-standard
docker run --rm \
  -v "$PWD/submissions/runs:/opt/tasbench/submissions/runs:ro" \
  -v "$PWD/harbor/tasks/$TASK/tests:/tests:ro" \
  -v "$PWD/harbor/tasks/$TASK/solution:/solution:ro" \
  tasbench-base:latest \
  bash -c 'bash /solution/solve.sh && bash /tests/test.sh && cat /logs/verifier/reward.txt'
```

### Option C: Offline Host Verification (No Docker Daemon Required)

```bash
TASK=tasbench-2048-standard
TASBENCH_ROOT="$PWD" \
TAS_SOLUTION=".harbor_check/$TASK/solution.json" \
VERIFIER_LOG_DIR=".harbor_check/$TASK/logs" \
HARBOR_TASK_JSON="$PWD/harbor/tasks/$TASK/tests/task.json" \
bash -c "bash harbor/tasks/$TASK/solution/solve.sh && bash harbor/tasks/$TASK/tests/test.sh"

cat ".harbor_check/$TASK/logs/reward.txt"
cat ".harbor_check/$TASK/logs/report.json"
```

---

## 4. Custom Solver Contract (`/app/solution.json`)

Inside the agent container (`network_mode = "no-network"`):

1. Inspect `/app/task.json` (task spec, `game_id`, `level_id`, `rng_seed`, `adapter_type`, `action_schema`, `baseline_score`, `reference_score`) and `/app/baseline.json`.
2. Inspect the read-only environment code under `/opt/tasbench/harness/`.
3. Write your solution artifact to **`/app/solution.json`**:

```json
{
  "schema_version": "1.0",
  "game_id": "2048",
  "level_id": "standard-4x4",
  "rng_seed": 42,
  "actions": ["U", "L", "D", "R"]
}
```

| Field | Type | Requirement |
| --- | --- | --- |
| `schema_version` | `string` | Must be `"1.0"`. |
| `game_id` | `string` | Must match `task.json`'s `game_id`. |
| `level_id` | `string` | Must match `task.json`'s `level_id`. |
| `rng_seed` | `integer` | Must match `task.json`'s `rng_seed`. |
| `actions` | `array` | Action sequence matching the task's `action_format` / `action_schema` in `instruction.md`. |

---

## 5. Verifier Contract (`/logs/verifier/`)

Harbor invokes `tests/test.sh` in a separate verifier container (`environment_mode = "separate"`, `network_mode = "no-network"`). The shared verifier (`harbor/runtime/verify*.py`, e.g. `verify.py`, `verify_native_c.py`, `verify_wave5.py`) replays `/app/solution.json` **twice** from scratch and checks byte-exact determinism.

- **`/logs/verifier/reward.txt`**: Single floating-point reward in `[0.0, 1.0]` (`0.000000` on missing file, invalid JSON, schema violation, corrupted action, or non-deterministic replay; `1.000000` when matching or exceeding `reference_score` with required solve condition satisfied).
- **`/logs/verifier/report.json`**: Structured JSON report containing:
  - `task_id`, `deterministic` (`true`/`false`), `determinism_hash` (`sha256:...`)
  - `final_score`, `baseline_score`, `reference_score`, `reward`
  - `error` (`null` on clean replay, or diagnostic string on failure)

---

## 6. Full-Suite Offline Validation & Portal Build

```bash
# 1. Cross-manifest structural, <15 KB, zero-kernel-copy, and uniqueness check:
python3 harbor/validate_all.py

# 2. Structural check + execute all discovered harbor/validate*.py runners:
python3 harbor/validate_all.py --run-validators --json-out harbor-validation.json

# 3. Build the self-contained Harbor catalog page and JSON index:
python3 scripts/build_harbor_page.py --out-dir site_out --native-dir site_out
```
