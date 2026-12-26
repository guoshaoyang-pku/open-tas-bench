# ext_py_minorail

Deterministic Python harness and TAS solver suite for [`ruelalarcon/minorail`](https://github.com/ruelalarcon/minorail) (Batch 65 `PASS_CORE`, MIT license, commit `8450f5e9b7166e4c87be4b2e0a7bb61b401774cf`).

## Game Rules & Determinism
- Unmodified `minorail` Tetris engine (`tetris.game.GameState`, `tetris.model.Board`, `tetris.model.Rules`, `tetris.randomizer.SevenBag`, `tetris.attack.ModernGuidelineAttackCalculator`, `tetris.spin.detection.detect_spin`).
- Standard 10x40 internal board with 7-bag randomizer (`SevenBag(seed=seed)`), SRS+180 kicks, and hold enabled.
- Canonical action tokens: `"<piece>-<rot>-x<x>-y<y>-<spin>"` (e.g. `"T-n-x4-y1-none"`).
- Fixed piece budget: `120` pieces (`sbp_7bag_120p`).
- Primary metric: Modern Guideline **Attack Sent** (`higher_is_better: true`).
- Solve criterion (`solved`): `lines_cleared >= 40` within `120` pieces without topping out.
- `determinism_hash` is `sha256:` of the canonical JSON per-piece trace (`p, atk, l, c, b2b, top, bh`).
- `actions_sha256` is `sha256:` of the canonical JSON `actions` array.
- Every generated replay is double-run verified (`verified_double_run: true`).

## Solvers
- `baseline`: Naive 1-ply greedy stacker (active piece only, no hold) minimizing aggregate height, holes, bumpiness, and max height.
- `tas_solver`: Deterministic 2-ply hold-aware placement-search TAS portfolio (`balanced`, `b2b_attack`, `pc_hunter`) with BFS kick/T-spin enumeration, optimizing Modern Guideline attack, Perfect Clears, T-spins, B2B chains, and combos.

## Usage (on `pro5kvrdma2`)
```bash
nice -n 10 python3 cli.py --repo-path /dev/shm/minorail_tas --mode all --out-dir /dev/shm/minorail_tas/runs
nice -n 10 python3 cli.py --repo-path /dev/shm/minorail_tas --mode verify --verify-files /dev/shm/minorail_tas/runs/ext_py_minorail_*.json
```
