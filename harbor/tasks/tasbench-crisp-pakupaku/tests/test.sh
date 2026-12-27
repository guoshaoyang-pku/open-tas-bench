#!/usr/bin/env bash
set -u
ROOT="${TASBENCH_ROOT:-${OPENTASBENCH_ROOT:-/opt/tasbench}}"
VERIFY_PY="${HARBOR_VERIFY_PY:-${ROOT}/harbor/runtime/verify_native_c.py}"
LOG_DIR="${VERIFIER_LOG_DIR:-/logs/verifier}"
mkdir -p "$LOG_DIR"
chmod 700 "$LOG_DIR" 2>/dev/null || true
rm -f "$LOG_DIR/report.json" "$LOG_DIR/reward.txt"
python3 -B "$VERIFY_PY" \
  --task "${HARBOR_TASK_JSON:-/tests/task.json}" \
  --solution "${TAS_SOLUTION:-/app/solution.json}" \
  --log-dir "$LOG_DIR" \
  --repo-root "$ROOT"
