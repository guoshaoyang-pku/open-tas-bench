---
name: Bug report
about: Report a reproducibility, verifier, or harness bug in TASBench
title: "[Bug] "
labels: bug
---

## Summary
Describe the issue clearly.

## Environment
- OS & architecture (e.g., macOS arm64, Linux x86_64):
- Python version:
- Node.js / compiler version (if applicable):
- Git commit SHA:

## Steps to Reproduce
```bash
python3.11 -B harbor/eval_runner.py --task <tasbench-task-id> --agent oracle
```

## Expected vs Actual Behavior
- Expected:
- Actual (include error output or `determinism_hash` mismatch):
