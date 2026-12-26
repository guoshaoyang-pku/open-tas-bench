# Upstream Attribution: `ext_js_narabe`

- **Repository**: `johnmorrisdotca/narabe`
- **URL**: https://github.com/johnmorrisdotca/narabe
- **Commit**: `60744c3d63b235d4ddd12aa2a7b6e5e3621b9e51` (`2026-12-24 03:49:45 -0700`)
- **License**: MIT (copied verbatim to `LICENSE.upstream`)
- **Language / Runtime**: TypeScript (pure immutable engine, zero `npm install`, runs directly via Node.js v22.24.0 `--experimental-strip-types`)
- **Batch 51 Smoke Status**: `PASS_CORE` (52 immutable board-game variants, 0 Snake files)

## Files Included

- `upstream/src/**/*.ts`: Unmodified non-test TypeScript engine files copied from upstream commit `60744c3d63b235d4ddd12aa2a7b6e5e3621b9e51`.
- `scenarios.mjs`: 8 curated diverse board-game variants (zero Snake) spanning disc-flipping, misere disc-flipping, gravity 4-in-a-row, gravity row-clearing, Teeko-style square formation, impartial misere, and pawn-race movement.
- `solver.mjs`: Deterministic wrapper around `narabe` plus:
  - `baseline_greedy_d1`: shallow depth-1 greedy baseline (pure disc-maximizer for flip games, depth-1 static eval elsewhere).
  - `tas_id_alphabeta`: deterministic iterative-deepening negamax with alpha-beta pruning, transposition table, move ordering, and strict node budget (zero wall-clock nondeterminism, zero RNG).
  - Fixed opponent `det_d2_eval`: deterministic depth-2 negamax with fixed node budget and canonical move tie-breaking.
- `run_and_verify.mjs`: Executes all 8 scenarios × 2 agents (16 runs), verifies double-run determinism (`determinism_hash`, `actions_sha256`, `state_sha256`), and writes replay JSONs with `metric_label` and `extra.solved`.

## Curated Scenarios

| Scenario ID | Variant | Size | Family |
|---|---|---|---|
| `mini_reversi_6x6` | `miniReversi` | 6×6 | disc_flip |
| `reversi_8x8_standard` | `reversi` | 8×8 | disc_flip |
| `anti_reversi_8x8` | `antiReversi` | 8×8 | misere_disc_flip |
| `drop_four_7x7` | `dropFour` | 7×7 | gravity_line |
| `clear_drop_7x7` | `clearDrop` | 7×7 | gravity_line_clear |
| `square_four_5x5` | `squareFour` | 5×5 | square_teeko |
| `notakto_3x3` | `notakto` | 3×3 | impartial_misere |
| `breakthrough_8x8` | `breakthrough` | 8×8 | pawn_race |

## Verification Command (on `pro5kvrdma2`)

```bash
nice -n 10 /tmp/open-tas-bench-env/node-v22-linux-x64/bin/node --experimental-strip-types run_and_verify.mjs <output_dir>
```
