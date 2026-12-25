# ext_crisp_c_hard_v2 — Hard Survival / Score-Milestone Benchmark (Batch 2)

- **Upstream repository:** `https://github.com/abagames/crisp-game-lib-portable`
- **Pinned commit:** `7c318dc87f1f6fb8cc03449613d8fdba73b380e9`
- **License:** MIT
- **Binaries reused read-only:**
  - `harness/adapters/ext_crisp_c/bin/{pakupaku,rwheel}`
  - `harness/adapters/ext_crisp_c_b2/bin/{fracave,froooog}`
  - `harness/adapters/ext_crisp_c_b3/bin/{intow,timbertest}`
- **Frame budget:** `3600` frames (60s @ 60 Hz)
- **RNG seeds verified:** Seed `42` (double-run SHA-256 determinism) + Seed `99` (distinctness check)

## Coverage vs `ext_crisp_c_hard`

`crisp-game-lib-portable` bundles 16 playable C11 games (excluding the blank `template`):
- Already in `ext_crisp_c_hard` (6): `pinclimb`, `thunder`, `survivor`, `colorroll`, `hexmin`, `grapplingh`
- Added in `ext_crisp_c_hard_v2` (6): `pakupaku`, `rwheel`, `fracave`, `froooog`, `intow`, `timbertest`
- Remaining un-hardened (4): `balltour`, `castn`, `ladderdrop`, `reflector`

## Strict Clear Thresholds

Each game requires clearing a non-trivial score milestone far above both `baseline_noop` and lightweight open-loop `pulse_a` reflex policies, **or** surviving the full 60s (`3600` frames with `game_over == false`). Every replay honestly records `solved` and `death_tick`.

| Game ID | Source Binary | Clear Rule |
|---|---|---|
| `pakupaku` | `ext_crisp_c/bin/pakupaku` | `score >= 100` OR survive `3600` frames (`game_over == false`) |
| `rwheel` | `ext_crisp_c/bin/rwheel` | `score >= 25` OR survive `3600` frames (`game_over == false`) |
| `fracave` | `ext_crisp_c_b2/bin/fracave` | `score >= 50` OR survive `3600` frames (`game_over == false`) |
| `froooog` | `ext_crisp_c_b2/bin/froooog` | `score >= 25` OR survive `3600` frames (`game_over == false`) |
| `intow` | `ext_crisp_c_b3/bin/intow` | `score >= 25` OR survive `3600` frames (`game_over == false`) |
| `timbertest` | `ext_crisp_c_b3/bin/timbertest` | `score >= 100` OR survive `3600` frames (`game_over == false`) |

## Verify

```bash
python3 harness/adapters/ext_crisp_c_hard_v2/run_and_verify.py
python3 scripts/validate_submission.py
```

## Isolation

All outputs are strictly isolated to `harness/adapters/ext_crisp_c_hard_v2/` and `submissions/runs/ext_crisp_c_hard_v2_*.json`. Existing `ext_crisp_c*` directories, `data/`, and `site/` are untouched.
