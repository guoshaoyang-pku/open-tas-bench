# ext_crisp_c_hard_v3 — Hard Survival / Score-Milestone Benchmark (Batch 3 — 16/16 Completion)

- **Upstream repository:** `https://github.com/abagames/crisp-game-lib-portable`
- **Pinned commit:** `7c318dc87f1f6fb8cc03449613d8fdba73b380e9`
- **License:** MIT
- **Binaries reused read-only:**
  - `harness/adapters/ext_crisp_c/bin/balltour`
  - `harness/adapters/ext_crisp_c_b2/bin/castn`
  - `harness/adapters/ext_crisp_c_b3/bin/{ladderdrop,reflector}`
- **Frame budget:** `3600` frames (60s @ 60 Hz)
- **RNG seeds verified:** Seed `42` (double-run SHA-256 determinism) + Seed `99` (distinctness check)

## Coverage (16/16 Playable C11 Games Hardened)

`crisp-game-lib-portable` bundles 16 playable C11 games (excluding the blank `template`):
- `ext_crisp_c_hard` (6): `pinclimb`, `thunder`, `survivor`, `colorroll`, `hexmin`, `grapplingh`
- `ext_crisp_c_hard_v2` (6): `pakupaku`, `rwheel`, `fracave`, `froooog`, `intow`, `timbertest`
- `ext_crisp_c_hard_v3` (4): `balltour`, `castn`, `ladderdrop`, `reflector`

## Strict Clear Thresholds

Each game requires clearing a non-trivial score milestone far above both `baseline_noop` and lightweight open-loop `pulse_a` reflex policies (and, except for `reflector`, surviving the full 60s budget with `game_over == false` is also an explicit hard target). On `reflector`, `baseline_noop` stays alive with score `0` for `3600` frames, so survival-only clear is explicitly disabled (`allow_survive_clear: false`) and the task strictly requires `score >= 25`. Every replay honestly records `solved` and `death_tick`.

| Game ID | Source Binary | Clear Rule |
|---|---|---|
| `balltour` | `ext_crisp_c/bin/balltour` | `score >= 50` OR survive `3600` frames (`game_over == false`) |
| `castn` | `ext_crisp_c_b2/bin/castn` | `score >= 25` OR survive `3600` frames (`game_over == false`) |
| `ladderdrop` | `ext_crisp_c_b3/bin/ladderdrop` | `score >= 100` OR survive `3600` frames (`game_over == false`) |
| `reflector` | `ext_crisp_c_b3/bin/reflector` | `score >= 25` (survival-only disabled; idle noop survives at score 0) |

## Verify

```bash
python3 harness/adapters/ext_crisp_c_hard_v3/run_and_verify.py
python3 scripts/validate_submission.py
```

## Isolation

All outputs are strictly isolated to `harness/adapters/ext_crisp_c_hard_v3/` and `submissions/runs/ext_crisp_c_hard_v3_*.json`. Existing `ext_crisp_c*` directories, `data/`, and `site/` are untouched.
