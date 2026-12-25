# Upstream Provenance: `ext_js_hexfolk`

- **Repository**: `https://github.com/federicolucca/hexfolk`
- **Commit**: `1127da69f76f90202015aab0798aee11f8eb8be1`
- **License**: MIT (`LICENSE`)
- **Batch**: Batch 42 #1
- **Engine used (unmodified headless TS)**: `src/core/engine.ts`, `src/core/economy.ts`, `src/core/bench/baselines.ts`, `src/core/bench/search.ts` (loaded directly via Node.js v22.24.0 `--experimental-strip-types` + `module.registerHooks` for extensionless relative TS imports — zero `npm install`, zero bundler).
- **Determinism note**: Zero `Math.random` / clock / DOM usage in `src/core/` rules and agents (`newGame`, `legalActions`, `observe`, `step`, `score`, `RuleStepAgent`, `GreedyStepAgent`, `SearchStepAgent`). Combat is deterministic and dice rolls come from the seeded game state.

## Usage (on `pro5kvrdma2`)

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" \
  nice -n 10 node --experimental-strip-types \
  /dev/shm/hexfolk_work/adapter.mjs \
  /dev/shm/hexfolk_work/repo \
  /dev/shm/hexfolk_work/runs \
  /dev/shm/hexfolk_work/summary.json
```

## Policy Comparison

- **Baseline (`baseline_rule`)**: Upstream `RuleStepAgent` (`src/core/bench/baselines.ts`) — priority-ordered hand-written rule (capture, winning attack, train warrior, harvest, research, approach enemy city).
- **TAS (`tas_rollout_search_w6_d5`)**: Upstream `SearchStepAgent` (`src/core/bench/search.ts`, `width: 6`, `depth: 5`, worst-case over opponent models `['greedy', 'rule']`).
- **Fixed Opponent**: Upstream `GreedyStepAgent('normal')` playing seat 1.
- **Setup**: 2-player hex 4X match, `turnLimit: 30`, `MAX_ACTIONS_PER_TURN: 20`, deterministic seeds `42` and `99`.
- **Metric**: `win_bonus_plus_score_diff (win=+1000, draw=0, loss=-1000, +score_diff)` using upstream `economy.score(state, player)` (`higher_is_better: true`).
- **Verification**: Every run executes twice from scratch (fresh `GameState` and fresh agents) checking exact `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, and `frames_or_moves`, plus an independent full replay from `newGame` via `step()` verifying exact canonical final state hash.
