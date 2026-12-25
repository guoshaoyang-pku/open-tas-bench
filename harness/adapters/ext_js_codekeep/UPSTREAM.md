# Upstream Provenance: `ext_js_codekeep`

- **Repository**: `https://github.com/tooyipjee/codekeep`
- **Commit**: `e3407129459d120c73becce13536aa4be405e0f5` (2026-03-26, `chore: bump to v1.0.9`)
- **License**: MIT (`LICENSE`, Copyright (c) 2025 Jason Too)
- **Batch**: Batch 42 #4
- **Engines used (unmodified headless TS)**: `packages/server/src/engine/` (`run.ts`, `map.ts`, `combat.ts`, `deck.ts`, `enemies.ts`, `bosses.ts`, `encounters.ts`, `rewards.ts`, `shop.ts`, `events.ts`, `relics.ts`, `difficulty.ts`, `rng.ts`) plus `@codekeep/shared` (`packages/shared/src/index.ts`), loaded natively under Node.js v22.24.0 via `--experimental-strip-types` and `node:module` `registerHooks` (no `pnpm` or external npm packages required).
- **Determinism note**: Zero `Math.random()` calls in `packages/server/src/engine/` or `packages/shared/src/`. The 2 `Date.now()` hits are `packages/server/src/engine/run.ts:20` (run ID string) and `packages/server/src/engine/git-bonus.ts:24` (unused headless). The adapter stubs `Date.now = () => 1700000000000` around `createRun` and calls `resetInstanceIdCounter()` and `resetEnemyIdCounter()` before every run.

## Usage (on `pro5kvrdma2`)

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" \
  nice -n 10 node --experimental-strip-types \
  adapter.mjs /dev/shm/codekeep_work/upstream /dev/shm/codekeep_work/runs
```

## Policy Comparison (Act 1 Normal, 12-row map ending in `boss_suture`)

- **Baseline (`baseline_simple_leftmost`)**: Picks the first reachable map node, plays affordable cards left-to-right on the first occupied column (no emplacement optimization), picks the first card/relic/event option, and skips the shop.
- **TAS (`tas_beam_w20_macro`)**: Exact per-turn beam search (width 20, max depth 7) cloning `CombatState` with `structuredClone` and evaluating post-`endPlayerTurn` outcomes across cast and emplacement actions, paired with HP/fragment-aware route selection, card/relic synergy scoring, shop purchasing/strike removal, and event choice scoring.
- **Scoring (`higher_is_better: true`)**: `(cleared ? 1000 : 0) + nodes_cleared * 100 + elites_defeated * 150 + total_kills * 20 + final_gate_hp * 5 + relics_count * 75 + fragments`.
- **Verification**: Every run is executed twice from scratch and action-replayed through the engine, verifying exact `determinism_hash`, `actions_sha256`, `final_score`, and `frames_or_moves`.
