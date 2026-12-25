# Upstream: `tiagomaciels/roguelite-core`

- **Repository**: `https://github.com/tiagomaciels/roguelite-core`
- **Commit SHA**: `65d68588c6f8576540fed7589fc6baa8ffa54e3f`
- **Package Version**: `0.1.0` (`ENGINE_VERSION = "0.2.0"`)
- **License**: MIT (`LICENSE`, Copyright (c) 2026 Tiago Maciel)
- **Batch**: Batch 46 `PASS_CORE` candidate (`tiagomaciels__roguelite-core`, 0/0 `Math.random`/`Date.now`, 11 test files / 81 tests passed)
- **Core bundle**: `core/` (unmodified upstream `src/**/*.ts` excluding `*.test.ts` and `fixtures.ts`, stripped to zero-dep ESM `.mjs` via Node.js v22.24.0 `module.stripTypeScriptTypes`, with relative imports rewritten to `.mjs`).

## Engine & Determinism

- **Content**: Upstream `src/testing/demoContent.ts` (`makeDemoSpecies`, `makeDemoItems`, `makeDemoBosses`, `DEMO_STARTER_IDS = [1, 5, 9, 13]`) — 16 species across 4 lines × 4 stages, 3 items, 4 escalating bosses (`TOTAL_MAPS = 4`).
- **RNG**: 100% deterministic `mulberry32` + `deriveSeed` (`fnv1a`). Zero `Math.random()`, `Date.now()`, DOM, or Node I/O dependencies in the engine.
- **Mode**: `normal` (`level_id = "demo_4map_normal"`), starter selected deterministically via `DEMO_STARTER_IDS[seed % 4]`.

## Action Vocabulary

- `tick_rate_hz`: `0` (turn/decision-based roguelike auto-battler)
- Tokens:
  - `N:<nodeId>` — `enterNode(state, data, nodeId)`
  - `D` — `dismissEncounter(state, data)`
  - `R:<idx|skip>` — `recruit(state, data, idx|null)`
  - `A:<1|0>` — `acceptRareRecruit(state, data, bool)`
  - `T:<uid|skip>` — `trade(state, data, uid|null)`
  - `I:<idx|skip>` — `pickItem(state, data, idx|null)`
  - `E:<speciesId|skip>` — `digivolve(state, data, speciesId|null)`
  - `Q:<uid>:<itemId|none>` — `equip(state, uid, itemId|null)`
  - `O:<from>:<to>` — `reorderTeam(state, from, to)`

## Scoring & Verification

- `metric_label`: `run_score` (`higher_is_better: true`)
- Formula: `(victory ? 5000 : 0) + (mapIndex - 1) * 1000 + battlesWon * 250 + sumLevels * 15 + round(hpRatio * 500) + teamSize * 50`
- Curated seeds: `[42, 99, 101, 512, 1337, 2026]` (covering all 4 starters; 4 baseline defeats preserved honestly).
- Solvers:
  - `baseline_upstream_greedy`: exact port of upstream `src/sim/simulateRun.ts` greedy policy (2/6 wins).
  - `tas_beam48_combat_opt`: deterministic DAG beam search (`beamWidth = 48`) with exact pre-combat team reordering (`O:`), item assignment (`Q:`), and recruit/rare/trade/digivolve optimization (6/6 wins).
- Double-run verified: 12/12 runs matched `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, and `frames_or_moves`.
