# `ext_js_roguefut`

Deterministic headless adapter for `niicoalpe/RogueFut` — a football roguelike deckbuilder with a 5-stream Mulberry32 PRNG and built-in FIPS 180-4 SHA-256 anti-cheat replay verification (`verifyRun`).

## Upstream Metadata

- **Repo**: `niicoalpe/RogueFut`
- **Commit SHA**: `6627ab9647ecef3eedddb4a1fe8f4b6563f56231` (`6627ab9647`)
- **License**: MIT (`LICENSE`)
- **Rules / Content Version**: `2.9.0` / `1.0.0`
- **Shim**: Bundled pure `src/core/{types,rng,formulas,rulesMetadata,engine,data,perkDiscovery,shop,run,verification,rivalThemes,generator/namesData,generator/procedural}.ts` via `esbuild` into self-contained `core_bundle.mjs` (278 KB, zero runtime deps, 199 exports), excluding `src/core/tests.ts` (which pulled `@supabase/supabase-js` via `src/services/backend.ts`) and `src/core/archetypeBalanceSim.ts`.

## Files

- `core_bundle.mjs`: Pre-bundled pure TypeScript simulation & verifier core.
- `levels.mjs`: Upstream metadata and 6 curated career scenarios/seeds across all 4 starter formations (`4-4-2`, `4-3-3`, `3-5-2`, `5-3-2`).
- `adapter.mjs`: Double-run verifier combining RogueFut's native `verifyRun()` with canonical `actions_sha256`, `state_sha256`, and `determinism_hash`.
- `solver.mjs`: `baseline_greedy_first` vs `tas_combo_optimizer` (budget-aware combinatorial chain & finisher-order search + revulsivo/injection/suero + shop & perk optimization).
- `cli.mjs`: CLI runner (`--mode bench` / `--mode verify`).

## Usage

```bash
node harness/adapters/ext_js_roguefut/cli.mjs --mode bench --out-dir submissions/runs
node harness/adapters/ext_js_roguefut/cli.mjs --mode verify --verify-files submissions/runs/ext_js_roguefut_*.json
```
