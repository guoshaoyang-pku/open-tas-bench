# Upstream Source: `EtheXReal/quoridor`

- **Repository:** `https://github.com/EtheXReal/quoridor`
- **Commit:** `98ace870a07a5aaf8be9aadc58e26f5e9075715e` (`98ace870a07a`)
- **Commit message:** `chore: 忽略开发者工具个人配置 project.private.config.json`
- **License:** MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Batch 62 status:** `PASS_CORE`
- **Copied zero-DOM core files:**
  - `rules.js` (verbatim copy of `miniprogram/utils/rules.js`)
  - `ai.js` (verbatim copy of `miniprogram/utils/ai.js`)

## Adapter Design

- **Adapter ID:** `ext_js_ethexreal_quoridor`
- **Game:** 2-player 9x9 Quoridor (`south` moving toward `r=0` vs fixed deterministic `north` moving toward `r=8`)
- **Opponent:** Fixed deterministic upstream `ai.js` level 2 (2-ply alpha-beta search with candidate wall placement and seeded Mulberry32 PRNG)
- **Policies compared (8 positions x 2 policies = 16 verified replays):**
  - `baseline_rush`: Pure greedy shortest-path pawn rush (never places walls; deterministic tie-break)
  - `tas_ai_l3`: Upstream `ai.js` level 3 (3-ply iterative-deepening alpha-beta search with wall placement and seeded Mulberry32 PRNG)
- **Scoring:** `higher_is_better: true`; `win = 200 - plies`, `draw = 0`, `loss = -(200 - plies)`. Honest outcomes (`solved: true` only when `south` wins).
- **Determinism:** Seeded Mulberry32 PRNG passed into `ai.js` `chooseAction(state, rng)`. Double-run verified on `determinism_hash`, `actions_sha256`, and `state_sha256`.
