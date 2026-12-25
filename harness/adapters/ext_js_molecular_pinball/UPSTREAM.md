# Upstream Provenance: `ext_js_molecular_pinball`

- **Repository**: `https://github.com/niket-sharma/MolecularPinball`
- **Commit**: `96d64c5cc2f9533a49f1c7919265c6d4dec1b472`
- **License**: MIT (`LICENSE`, Copyright (c) 2026 Niket Sharma)
- **Batch**: Batch 45 #10
- **Engine used (unmodified headless TS)**: `MolecularPinball/src/engine/physics/world.ts`, `MolecularPinball/src/engine/scoring.ts`, `MolecularPinball/src/engine/chemistry/molecules.ts`, `MolecularPinball/src/data/levels.ts`, and `MolecularPinball/src/utils/levelBuilder.ts` loaded directly via Node.js v22.24.0 `--experimental-transform-types` + `module.registerHooks` mapping extensionless relative imports to `.ts` — zero `npm install`, zero bundler, zero upstream source edits.
- **Levels**: All 20 built-in levels (`level_1`–`level_20`, spanning `tutorial`, `easy`, `medium`, `hard`, and `expert`).
- **Determinism note**: Zero `Math.random` / `Date.now` / `performance.now` usage in the physics, chemistry, scoring, or level modules (only the unused upstream `src/engine/solver.ts` uses `Math.random`). All search randomness in `adapter.mjs` uses a deterministic seeded `mulberry32(seed)` PRNG (`base_seed = 42`, per-level offset `index * 1009`). Fixed 60 Hz timestep (`FIXED_DT = 1/60`).

## Usage (on `pro5kvrdma2`)

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" \
  nice -n 10 node --experimental-transform-types \
  /dev/shm/molecular_pinball_work/adapter.mjs \
  /dev/shm/batch45_work/niket-sharma__MolecularPinball \
  /dev/shm/molecular_pinball_work/runs \
  /dev/shm/molecular_pinball_work/summary.json
```

## Policy Comparison

- **Scoring (`higher_is_better: true`)**: Official upstream `calculateScore(...).totalReward` (`molecular_pinball_score`), combining target match (`+100`), transform bonus (`+15` each), efficiency bonus (up to `+25`), speed bonus (up to `+20`), placement economy (`+5` per unspent budget item), and shatter penalty (`-50`).
- **Baseline (`baseline_midpoint_launch`)**: Zero placed objects; launches at exact midpoint angle and midpoint power.
- **TAS (`tas_physics_chem_search`)**: Deterministic seeded search:
  1. Dense grid sweep (`37 × 19`) over `(angle, power)` with zero placed objects (preserves placement economy), followed by 4 rounds of local coordinate refinement.
  2. When `playerBudget.catalysts` is non-empty (`level_8`, `level_18`), places required catalysts along sampled ballistic arcs and locally refines positions/aim.
  3. When unsolved and budget objects exist, performs 2,000 deterministic seeded placement trials + 500 local perturbation refinements within the level's object budget.
- **Benchmark Summary (20 levels, 40 runs)**:
  - `baseline_midpoint_launch`: **1/20 solved (5%)**
  - `tas_physics_chem_search`: **16/20 solved (80%)** (honestly records unsolved `level_3`, `level_13`, `level_14`, `level_19`)
- **Verification**: Every run executed twice from scratch using only the discrete `actions` payload (`tick: 0, action: "launch", angle, power, placed`), asserting exact equality of `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, `frames_or_moves`, and `solved`.
