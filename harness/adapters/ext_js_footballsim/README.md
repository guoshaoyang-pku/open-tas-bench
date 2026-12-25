# ext_js_footballsim

Deterministic headless adapter and tactical TAS solver for [`eozgit/footballsim`](https://github.com/eozgit/footballsim) (commit `ea35bbd3`, MIT `LICENSE`, `package.json` declares `ISC`).

## Benchmark Setup
- **Engine**: Compiled TypeScript headless engine (`dist/engine.js`, `dist/lib/common.js`), zero DOM/clock, zero physics edits.
- **RNG**: Seeded via built-in `setMatchSeed(seed)` (Mulberry32).
- **Match format**: `full_match_20k_this_vs_that` — 20,000 ticks (2 × 10,000 per half), default `team1.json` (`ThisTeam`, underdog 20-tier skills) vs `team2.json` (`ThatTeam`, 30–95 skills) on default `680 × 1050` pitch (`goalWidth = 90`).
- **Objective**: `goal_diff` (`goals_for - goals_against`, `higher_is_better: true`), tie-broken by goals scored, shots on target, total shots, opponent shots on target allowed, and fewer subs.
- **Seeds**: `42`, `99`.

## Legal Controls (No Stat or Physics Edits)
- `t=<tick>:formation:<name>` — one of 16 legal formations on own half (`x ∈ [40, 640]`, `y ∈ [0, 520]`, GK anchored at `[340, 0]`; auto-mirrored for bottom half).
- `t=<tick>:tempo:<attack|defend|none>` — tactical team intent update.
- `t=<tick>:sub:<slotIdx>` — up to 3 FIFA-style substitutions replacing a tired outfield player with a fresh (`fitness: 100`) bench player matching baseline `ThisTeam` `20`-tier skills.
- `t=<tick>:swap:<idxA>:<idxB>` — positional swap between two outfield players.

## Files
- `harness.mjs` — Deterministic Node CLI runner & canonical state hasher.
- `solve_tas.mjs` — Baseline + 3-stage parallel tactical TAS solver (`nice -n 10`, 8 workers).
- `verify.mjs` — Double-run SHA-256 verification script for all `ext_js_footballsim_*.json` replays.

## Usage
```bash
# Run solver & generate replays (on pro5kvrdma2)
FOOTBALLSIM_DIR=/tmp/open-tas-ext-batch38/eozgit__footballsim nice -n 10 node solve_tas.mjs

# Double-run verify all replays
FOOTBALLSIM_DIR=/tmp/open-tas-ext-batch38/eozgit__footballsim node verify.mjs ./runs

# Verify a single replay
node harness.mjs --replay ./runs/ext_js_footballsim_tas_seed42.json --verify
```
