#!/usr/bin/env bash
set -euo pipefail
ROOT="${TASBENCH_ROOT:-${OPENTASBENCH_ROOT:-/opt/tasbench}}"
OUT="${TAS_SOLUTION:-/app/solution.json}"
PY="${PYTHON_BIN:-python3}"
SRC="${ROOT}/submissions/runs/ext_ts_zoliqua_invaders_w5_one_life_clutch_tas_autopilot_dodge_v1_seed202605.json"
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
