# Upstream Metadata: `ext_py_gym_hearts`

- **Repository:** https://github.com/zmcx16/OpenAI-Gym-Hearts
- **Commit SHA:** `50a73c48ccee5cce900e6b72b4195dd5d5035e76`
- **License:** MIT (`Copyright (c) 2018 zmcx16`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3 (stdlib only with minimal `gym.Env` + `gym.envs.registration.register` stub)
- **Batch Screen:** External Repo Smoke Screen Batch 66 (`PASS_WITH_SHIM`)
- **Vendored Files:** `upstream/Hearts/*` (unmodified verbatim copies)
- **Adapter Integration:** Directly imports and executes upstream `Hearts.Hearts.HeartsEnv` across 8 deterministic Hearts deals (1 full 13-trick round each, seat `p0` agent vs fixed deterministic moderate opponents `p1`, `p2`, `p3`).
- **Policies Compared:**
  - `baseline`: `baseline_random_legal` — naive first-3 sorted card pass and deterministic RNG-seeded random legal card play.
  - `tas_solver`: `tas_penalty_avoid_heuristic` — penalty-avoiding card-counting heuristic solver (queen-of-spades/high-spade/high-heart shedding pass, void creation, safe leading, ducking under penalty tricks, and seen-card tracking).
