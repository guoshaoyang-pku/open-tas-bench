# Flagship External Repo Adapters (`harness/adapters/`)

These adapter stubs document the exact integration contract to wrap our flagship external open-source games under `harness.runner.BaseEnv` (and verify runs through the same `replay.schema.json` + double-run determinism pipeline).

| Adapter | Target Repo | Replay / Stepping Mechanism | Tick Rate | License Tier |
|---|---|---|---|---|
| `ddnet_adapter.py` | `ddnet/ddnet` (+ `ddnet-rs`) | Native `.demo` recording / headless FrameTee physics tick | 50 Hz | `copyleft` |
| `ninja_game_adapter.py` | `tombackert/ninja-game` | `TrainingEnv` headless step loop / fixed-dt input tape | 60 Hz | `permissive` (MIT) |
| `quad_fighter_2_adapter.py` | `ValorZard/Quad-Fighter-2` | Pure Rust Macroquad / GGRS rollback input stream | 60 Hz | `permissive` (MIT) |
| `taisei_adapter.py` | `taisei-project/taisei` | Native `.tsr` deterministic replay verifier | 60 Hz | `permissive` (MIT code) |

> None of these adapters download or require external proprietary ROMs. When building locally, pin the exact 40-char git commit SHA inside `replay.commit_sha`.
