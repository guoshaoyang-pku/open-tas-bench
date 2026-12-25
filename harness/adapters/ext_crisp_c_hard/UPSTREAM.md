# ext_crisp_c_hard — Hard Survival / Score-Milestone Benchmark

- **Upstream repository:** `https://github.com/abagames/crisp-game-lib-portable`
- **Pinned commit:** `7c318dc87f1f6fb8cc03449613d8fdba73b380e9`
- **License:** MIT
- **Binaries reused read-only:**
  - `harness/adapters/ext_crisp_c/bin/{pinclimb,thunder,survivor}`
  - `harness/adapters/ext_crisp_c_b2/bin/{colorroll,hexmin,grapplingh}`
- **Frame budget:** `3600` frames (60s @ 60 Hz)
- **RNG seeds verified:** Seed `42` (double-run SHA-256 determinism) + Seed `99` (distinctness check)

## Strict Clear Thresholds

Each game requires clearing a high score milestone far above both `baseline_noop` and lightweight open-loop `pulse_a` scripted agents, **or** surviving the full 60s (`3600` frames with `game_over == false`). Because passive survival is trivial in `colorroll`, its clear rule is score-only.

| Game ID | Source Binary | Clear Rule |
|---|---|---|
| `pinclimb` | `ext_crisp_c/bin/pinclimb` | `score >= 1000` OR survive `3600` frames (`game_over == false`) |
| `thunder` | `ext_crisp_c/bin/thunder` | `score >= 1000` OR survive `3600` frames (`game_over == false`) |
| `survivor` | `ext_crisp_c/bin/survivor` | `score >= 100` OR survive `3600` frames (`game_over == false`) |
| `colorroll` | `ext_crisp_c_b2/bin/colorroll` | `score >= 2500` (score-only; passive survival is trivial) |
| `hexmin` | `ext_crisp_c_b2/bin/hexmin` | `score >= 500` OR survive `3600` frames (`game_over == false`) |
| `grapplingh` | `ext_crisp_c_b2/bin/grapplingh` | `score >= 100` OR survive `3600` frames (`game_over == false`) |

## Verify

```bash
python3 harness/adapters/ext_crisp_c_hard/run_and_verify.py
python3 scripts/validate_submission.py
```

## Isolation

All outputs are strictly isolated to `harness/adapters/ext_crisp_c_hard/` and `submissions/runs/ext_crisp_c_hard_*.json`. Existing `ext_crisp_c*` directories, `data/`, and `site/` are untouched.
