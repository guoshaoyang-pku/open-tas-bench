# Run Submissions (`submissions/`)

This directory holds community- and agent-submitted TAS and optimization runs for **open-tas-bench**.

- Drop verified run JSON records in `submissions/runs/<game>-<scenario>-<id>.json`.
- Every run is checked by `python3 scripts/validate_submission.py` (schema + required fields).

## Example Run JSON

```json
{
  "game": "DDNet",
  "commit_sha": "0123456789abcdef0123456789abcdef01234567",
  "scenario": "Tutorial",
  "rng_seed": "N/A",
  "metric": "1423 ticks (28.46s @ 50Hz)",
  "replay_ref": "sha256:0000000000000000000000000000000000000000000000000000000000000000",
  "verifier_command": "./DDNet-Server -f verify_demo.cfg",
  "notes": "Baseline human/search comparison run."
}
```
