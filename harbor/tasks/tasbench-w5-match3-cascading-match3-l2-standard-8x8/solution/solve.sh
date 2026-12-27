#!/usr/bin/env bash
set -euo pipefail
ROOT="${TASBENCH_ROOT:-${OPENTASBENCH_ROOT:-/opt/tasbench}}"
OUT="${TAS_SOLUTION:-/app/solution.json}"
PY="${PYTHON_BIN:-python3}"
SRC="${ROOT}/submissions/runs/ext_ts_match3_cascading_match3_l2_standard_8x8_tas_beam_cascade_v1_seed1002.json"
"$PY" -B - "$SRC" "$OUT" <<'PY'
import json, pathlib, sys
src = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8"))
payload = {
    "schema_version": "1.0",
    "game_id": src["game_id"],
    "level_id": src["level_id"],
    "rng_seed": src["rng_seed"],
    "actions": src["actions"],
}
out = pathlib.Path(sys.argv[2])
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
PY
