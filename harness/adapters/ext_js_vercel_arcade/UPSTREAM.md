# Upstream Provenance: `ext_js_vercel_arcade`

- **Repository**: `https://github.com/vercel-labs/arcade`
- **Commit**: `1c9ad2958c4148d8e981ea4e21d5665f89eac9e7`
- **License**: MIT (`LICENSE`)
- **Batch**: Batch 41 #1
- **Engines used (unmodified headless TS)**: `src/rules/chess/index.ts`, `src/rules/chess/eval.ts`, `src/rules/poker/index.ts`, `src/rules/islanders/index.ts` (loaded via `node --import tsx` on Node.js v22.24.0 on `pro5kvrdma2`)
- **Determinism note**: Zero hidden `Math.random` / clock / DOM calls in `src/rules/`. `ChessState` is purely deterministic; `HoldemState` and `IslandersState` accept an injectable `rng?: () => number`, which this adapter drives with a deterministic `mulberry32` PRNG seeded from `rng_seed`.

## Usage (on `pro5kvrdma2`)

```bash
cp adapter.ts /tmp/open-tas-vercel-arcade-work/adapter.mts
cd /tmp/open-tas-ext-batch41/vercel-labs__arcade
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" \
  nice -n 10 node --import tsx \
  /tmp/open-tas-vercel-arcade-work/adapter.mts /tmp/open-tas-vercel-arcade-work/runs
```

## Policy Comparison

- **Chess (`ChessState`, White = agent, Black = fixed seeded 1-ply greedy `mulberry32(seed ^ 0x9e3779b9)`)**
  - Baseline (`baseline_greedy_1ply`): 1-ply greedy using upstream `eval.ts` with seeded tiebreak jitter.
  - TAS (`tas_id_alphabeta_d3`): Iterative deepening negamax alpha-beta (depth 3, 90k node cap, transposition table keyed by `board.key()`, MVV-LVA/promotion/castling move ordering).
- **Poker (`HoldemState`, heads-up 20-hand NL Hold'em, 1000 starting chips, 10/20 blinds)**
  - Fixed opponent (`tight_passive_seeded_mulberry32`): Deterministic hand-category/pot-odds policy using only own hole cards and public board.
  - Baseline (`baseline_passive_caller`): Passive check/call policy (calls up to 2 BB, folds big bets without pair/strong preflop).
  - TAS (`tas_mc_equity_ev`): Deterministic seeded Monte Carlo equity estimation (56 preflop / 64 postflop rollouts) with pot-odds EV thresholds, proportional value-betting/raising, and selective late-street bluffs.
- **Islanders (`IslandersState`, 3-player Catan-like, `domesticTrade: false`, max 400 actions)**
  - Fixed opponents (`basic_seeded_builder_mulberry32`): Seeded random placement/building/robber targeting.
  - Baseline (`baseline_seeded_builder`): Seeded random initial placement, fixed-order building, no dev-card/trade/robber optimization.
  - TAS (`tas_pip_ev_builder`): Pip-EV and resource-diversity initial settlement scoring, city/settlement priority, dev-card play (Knight/Year of Plenty/Road Building/Monopoly), leader-targeting robber placement, surplus-aware discarding, and maritime trades to complete builds.

## Verification

Every run is executed twice from scratch (fresh state, PRNG, and TT) and checked for exact matching `determinism_hash`, `actions_sha256`, `final_score`, and `frames_or_moves`. Chess and Poker runs additionally perform full `actionFromString` + `applyAction` replay verification from scratch.
