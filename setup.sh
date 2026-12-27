#!/usr/bin/env bash
set -euo pipefail

# TASBench — toolchain check and offline verification bootstrap
# Usage: ./setup.sh   (override Python with PYTHON=/path/to/python3.11)

echo "=== TASBench Setup & Verification ==="

PYTHON="${PYTHON:-$(command -v python3.11 || command -v python3 || true)}"
if [ -z "${PYTHON}" ]; then
  echo "Error: Python 3.11+ is required (set PYTHON=... if installed elsewhere)." >&2
  exit 1
fi

"${PYTHON}" - <<'PY'
import sys
if sys.version_info < (3, 11):
    raise SystemExit(f"Error: Python 3.11+ required (tomllib), found {sys.version.split()[0]}")
print(f"Python: {sys.version.split()[0]}")
PY

if command -v node >/dev/null 2>&1; then
  echo "Node.js: $(node --version)"
else
  echo "Warning: Node.js not found (required for JS/TS Harbor tasks)."
fi

for tool in gcc g++ docker; do
  if command -v "${tool}" >/dev/null 2>&1; then
    echo "Optional ${tool}: available"
  else
    echo "Optional ${tool}: not found"
  fi
done

echo ""
echo "Validating 849 Harbor v1.0 tasks..."
"${PYTHON}" -B harbor/validate_all.py

echo ""
echo "Running Harbor anti-leakage and causal protocol tests..."
"${PYTHON}" -B -m unittest discover -s tests -p "test_harbor_suite.py" -v

echo ""
echo "=== Setup verification complete! ==="
echo "Next steps:"
echo "  - Run portable oracle smoke: ${PYTHON} -B harbor/eval_runner.py --suite portable --agent oracle --limit 10"
echo "  - Build Harbor base image:   docker build -f harbor/base/Dockerfile -t tasbench-base:latest ."
echo "  - Agent/developer guide:     CLAUDE.md and AGENTS.md"
