#!/usr/bin/env bash
set -euo pipefail
ROOT="${TASBENCH_ROOT:-${OPENTASBENCH_ROOT:-/opt/tasbench}}"
OUT="${TAS_SOLUTION:-/app/solution.json}"
SRC="${ROOT}/submissions/runs/bonus_clash_perfect_melee_noncontiguous_hole_coarse_to_fine_prior_solver.json"
python3 - "$SRC" "$OUT" <<'PY'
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
