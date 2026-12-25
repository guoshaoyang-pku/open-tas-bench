# Upstream: `simpleusername96/ink-fill` (`ext_ink_fill`)

- **Repository:** https://github.com/simpleusername96/ink-fill
- **Pinned Commit SHA:** `9ac8f362e4cf9a2b215fae2e80adfe26bbecb7e7`
- **License:** MIT License (verified in `LICENSE`).
- **Local Checkout Reused (Read-Only):** `/tmp/open-tas-ext-batch12/ink-fill`
- **Engine Fingerprint:** `42343bf59eda82bbb9f60c77833657c69316e86cd7a61ae7395b95498d7e3bbe`
- **Reused Upstream Verifier (Read-Only):** `tools/campaign.cjs` (`loadEngine`, `verifyStage`) and `tests/campaign-certificate.json` (schema v2, 52 stages across 7 worlds + bosses). Zero modifications made to the upstream checkout.

## Game Mechanics & Determinism Contract

- Single-file HTML5 Canvas puzzle-action territory-capture game (`960×640` logical board, grid cell size `4`, fixed physics step `1/120` s / `120 Hz`).
- Completely deterministic simulation: `0` `Math.random()`, `0` `Date.now()`, `0` `performance.now()`. Each shot takes `{ x, y, power }` and runs up to `1500` physics ticks until the ball settles.
- Normal stages win upon reaching the target ink coverage percentage. Boss stages additionally require defeating the boss (`bossHP === 0`).
- `run_and_verify.js` replays every action list **twice** from a fresh `engine.makeWorld(stage)` and asserts exact equality on `determinism_hash` (SHA-256 of serialized ball/enemy/orb/grid/frame/shot state), `coverage_pct`, `shots`, `win`, and `totalFrames`.

## Hard Late-Stage & Boss Suite (`par=6`, 6 Stages)

| Stage ID | Index | Chapter | Mechanics | `baseline_naive_cardinal` | `greedy_1ply_heuristic` | `upstream_witness_cert` |
| --- | --- | --- | --- | --- | --- | --- |
| `boss-final` | 51 | 6 | `chaser, mine, blade, ink, boss` (HP 4) | `false` (`99.99%`, `6/6`, bossHP=3) | `true` (`100.00%`, `5/6`, 3 lives) | `true` (`100.00%`, `5/6`, 3 lives, 3/3 noise) |
| `boss-ink` | 25 | 3 | `nest, bomb, blade, barrier, boss` (HP 4) | `false` (`78.88%`, `6/6`, bossHP=3) | `true` (`100.00%`, `5/6`, 3 lives) | `true` (`95.54%`, `5/6`, 3 lives, 3/3 noise) |
| `boss-goblin` | 38 | 5 | `splitter, bomb, blackhole, barrier, boss` (HP 3) | `false` (`82.75%`, `6/6`, bossHP=3) | `true` (`100.00%`, `5/6`, 3 lives) | `true` (`100.00%`, `5/6`, 3 lives, 3/3 noise) |
| `challenge-erase` | 43 | 6 | `shooter, eraser, blackhole, bomb, barrier` | `false` (`39.67%`, `6/6`, 0 lives) | `true` (`77.08%`, `5/6`, 3 lives) | `true` (`77.07%`, `5/6`, 3 lives, 3/3 noise) |
| `challenge-timing` | 47 | 6 | `shooter, jumper, freeze, bomb, barrier` | `false` (`21.70%`, `6/6`, 1 life) | `true` (`85.38%`, `6/6`, 3 lives) | `true` (`93.83%`, `5/6`, 3 lives, 3/3 noise) |
| `final` | 50 | 6 | `nest, charger, eraser, bomb, barrier` | `false` (`22.36%`, `5/6`, 0 lives) | `true` (`78.45%`, `5/6`, 3 lives) | `true` (`89.88%`, `4/6`, 3 lives, 3/3 noise) |

- **Solved counts (6 stages):** `baseline_naive_cardinal`: `0/6`, `greedy_1ply_heuristic`: `6/6`, `upstream_witness_cert`: `6/6` (strictly fewer shots than greedy on `challenge-timing` `5 vs 6` and `final` `4 vs 5`).
- All 18 verified replays are written to `submissions/runs/ext_ink_fill_*.json` and summarized in `harness/adapters/ext_ink_fill/summary.json`.

## Reproducing

```bash
node harness/adapters/ext_ink_fill/run_and_verify.js
python3 scripts/validate_submission.py
```
