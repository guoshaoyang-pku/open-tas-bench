# Upstream Metadata: `ext_js_ariless_roguelike`

- **Repository**: `https://github.com/Ariless/roguelike-engine`
- **License**: `MIT` (`LICENSE`)
- **Commit SHA**: `c2591c3b1c7cc7b22d600f5bd1ab1209dd54fa36` (short: `c2591c3b1c`)
- **Language / Runtime**: TypeScript (ES2022), zero runtime dependencies; 18 `src/` files transformed into standalone ESM `.mjs` modules in `core/` via Node.js `v22.24.0` `module.stripTypeScriptTypes(..., { mode: "transform" })` with relative imports rewritten to `.mjs`.
- **RNG & Determinism**: 0 `Math.random()`, 1 `Date.now()` in repo (none in `src/` rule engine); seeded Mulberry32 PRNG (`src/runtime/rng.ts`) drives stochastic card targeting (`chaos_bolt`).
- **Batch 46 Verification**: `PASS_CORE`, 25 files / 553 tests passed (per `external_smoke_batch46.{json,md}`).
- **Objective / Metric**: `combat_score` (`win = +10000 + 100 * hero_hp - 150 * turns`; `loss = -20 * enemy_hp + 5 * hero_hp`; higher is better). Turn-based tactical combat (`tick_rate_hz: 1`).
- **Curated Scenarios (6 seeds)**:
  - `bloodmage_vs_necromancer` (seeds `42`, `1337`, `2025`): multi-enemy escort (`e0` goblin + `e1` necromancer) with Raise Dead, Empower, Bleed, self-damage, and Mulberry32 RNG targeting (`chaos_bolt`).
  - `bloodmage_vs_vampire` (seed `7`): lifesteal + bleed + self-damage `death_door` risk.
  - `paladin_vs_necromancer` (seed `99`): escort encounter with charge stacking & heal timing.
  - `werewolf_vs_guardian` (seed `2026`): defend/stun/transform mechanics.
- **Agents**:
  - `baseline_first_card_greedy`: plays the first affordable card in hand targeting the first living enemy each turn.
  - `tas_beam_planner`: turn-level beam search (`beamWidth=48`, `maxIntraExpand=140`) with exact forward replay verification.
- **Offload & Isolation**: Built, solved, and double-run verified on `pro5kvrdma2` (`nice -n 10`, zero GPU, `/dev/shm/ariless_roguelike_work`, cleaned up after sync).
