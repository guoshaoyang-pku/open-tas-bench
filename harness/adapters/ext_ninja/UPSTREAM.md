# Upstream Source: `tombackert/ninja-game`

- **Repository:** https://github.com/tombackert/ninja-game
- **Pinned Commit SHA:** `095b9d244dffd9b275c2b43b3fa41fc362af259a` (`095b9d2`, `Merge pull request #203 from tombackert/test/online-session`)
- **License:** MIT License (`LICENSE`), Copyright (c) 2024 Tom Backert
- **Local Clone Path (outside git tracking):** `/tmp/open-tas-external-check/ninja-game`
- **Isolated Python Venv:** `/tmp/open_tas_ninja_venv` (CPython 3.13.3)
  - `pygame-ce==2.5.6`
  - `numpy==2.2.6`
  - `certifi==2026.11.20`

## Headless Execution

`scripts.training_env.TrainingEnv` sets `SDL_VIDEODRIVER=dummy` and `SDL_AUDIODRIVER=dummy` when `headless=True`, replaces audio and replay subsystems with zero-overhead `_SilentAudio` / `_SilentReplay` stubs, and runs with `fast_sim=True` skipping purely cosmetic particles/animations.

Because `Game.__init__` resolves `data/` assets relative to the process working directory, `NinjaGameTrainingEnvAdapter` temporarily changes `cwd` to `upstream_dir` during initialization and reset.

## Reproduce

```bash
# 1. Create isolated venv (if missing)
uv venv --python /opt/homebrew/bin/python3.13 /tmp/open_tas_ninja_venv
uv pip install --python /tmp/open_tas_ninja_venv/bin/python "pygame-ce==2.5.6" "numpy==2.2.6" certifi

# 2. Ensure upstream repo is checked out at the pinned commit
git -C /tmp/open-tas-external-check/ninja-game rev-parse HEAD
# expected: 095b9d244dffd9b275c2b43b3fa41fc362af259a

# 3. Run baseline + scripted agent and double-run SHA-256 verification
SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy \
  /tmp/open_tas_ninja_venv/bin/python \
  harness/adapters/ext_ninja/run_and_verify.py
```

## Notes

- No upstream files were modified or vendored into `open-tas-bench`.
- Replay JSONs are written solely to `submissions/runs/ext_ninja_game_*.json`.
- `replay.commit_sha` pins the upstream `tombackert/ninja-game` commit SHA (`095b9d244dffd9b275c2b43b3fa41fc362af259a`), while `extra.bench_commit_sha` records the `open-tas-bench` HEAD commit.
