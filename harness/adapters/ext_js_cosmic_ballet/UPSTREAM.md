# ext_js_cosmic_ballet

- **Upstream repository:** https://github.com/Borealiscodes/Cosmic-Ballet-Traversal
- **Commit SHA:** `20aed1828d4b5e0ec647a165d7539198c5026fb6`
- **License:** MIT
- **Engine:** Zero-float Q16.16 fixed-point JavaScript (60 Hz Verlet ribbon & wind-glide physics)
- **Batch:** Batch 41 #5

## Determinism & Control Mapping

- Drives unmodified upstream `src/core.js`, `src/ballet-threads.js`, and `src/ballet-physics.js` directly.
- Arena: `640 x 460`, traveler start `(320, 385)`, 9 chromatic rasa threads seeded via `createSeededRng(seed)`.
- Action encoding per 60 Hz tick: `[dx, dy, chime]` where `dx, dy ∈ {-1, 0, 1}` (keyboard WASD/Arrows → acceleration `dir * 340`) and `chime ∈ {0, 1}` (Space → sets `chimeRadiusQ16 = toQ16(8.0)` when `0`).
- Vertical acceleration applies exact upstream `netLiftQ16` from aligned threads (`toQ16(ay) + netLiftQ16`).
- Win condition: `allAligned === true` (all 9 threads aligned).
- `determinism_hash`: SHA-256 over the full per-tick integer Q16.16 trajectory trace plus final thread and Verlet ribbon states.

## Policies

- **`baseline_seq_glide_v1`:** Visits unaligned threads sequentially in index order (`0 → 8`), chiming within `140 px`.
- **`tas_chime_beam_v1`:** Multi-stage optimizer combining heuristic sweep orders, receding-horizon discrete beam search (macro windows 4/6 ticks), and local-window coordinate refinement (chime timing shifts, 6-tick direction replacements, chime pruning).

## Usage

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" nice -n 10 \
  node adapter.mjs --upstream /path/to/Cosmic-Ballet-Traversal --out-dir ./runs --seeds 42,99
```
