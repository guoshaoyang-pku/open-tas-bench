# ext_js_hatetris

- Upstream: `qntm/hatetris` (https://github.com/qntm/hatetris)
- Commit: `ffd85f505fb3b6a6138ba89cade2e059ebcad7ca` (`ffd85f50`, 2026-12-24)
- License: MIT
- Screening: Batch 43 #1 (`PASS_CORE`, 897★, zero `Math.random`, zero `Date.now`, zero `requestAnimationFrame`)
- Engine: `engine.mjs` (dependency-free ESM port of `src/components/Game/logic.ts`, `src/enemy-ais/hatetris-ai.ts`, `src/enemy-ais/tree.ts`, `src/rotation-systems/hatetris-rotation-system.ts`, `src/replay-codecs/hex.ts`, and `src/replay-codecs/raw.ts`)
- Rules:
  - Standard canonical well: `wellWidth = 10`, `wellDepth = 20`, `bar = 4`
  - Piece picker: exact `hatetrisAi` (loop-history `Tree` + highest peak + `WORST_PIECES = "SZOILJT"`)
  - Exact upstream line-clear loop (`for (let k = ly + row; k > 1; k--)`) preserved verbatim
  - Strictly deterministic (no RNG seed variance; canonical `rng_seed: 0`)
- Action vocabulary: `L` (left), `R` (right), `D` (down/lock), `U` (rotate clockwise)
- Compact replay codecs: Hatetris `raw` string and `hex` codec included in `extra.hatetris_replay_hex`
- Level ID: `hatetris_standard_10x20_bar4`
- Metric: Lines cleared before game over (`higher_is_better: true`)
- Policies:
  - `baseline_greedy`: 1-ply greedy placement heuristic minimizing height/holes/bumpiness with zero lookahead or loop awareness.
  - `tas_beam_search`: Multi-ply beam search with exact `hatetrisAi` piece prediction, loop-history tracking, top-signature diversity bucketing, and score-leader slot reservation.
