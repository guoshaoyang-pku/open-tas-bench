# Upstream Provenance: `ext_cpp_clash_royale_clone`

- **Repository**: https://github.com/kusum-bhattarai/Clash-Royale-Clone
- **Commit**: `11f872cd` (Batch 39 #2)
- **License**: MIT
- **Language / Engine**: C++20 headless simulation library (`cr::Simulation`, A*, flow-field, `cr::StrategicAiController`)
- **Build**: `g++ -std=c++20 -O2 -Iinclude ext_cpp_clash_royale_clone.cpp src/core/*.cpp src/sim/*.cpp src/path/*.cpp src/ai/*.cpp`
- **Determinism**: Fixed timestep `cr::kDefaultTimeStep = 0.1f` (10 Hz), `MatchConfig::deterministic = true`, seeded `cr::Rng` used strictly in `resolveDamage()` critical-hit rolls. Zero I/O, zero wall-clock reads, zero rule modifications.
- **Opponent**: Unmodified upstream `cr::StrategicAiController` (default tuning).
- **Double-Run & Replay Verification**: Both baseline and TAS-optimized runs are executed twice from scratch and independently replayed via `--mode replay --replay <actions>` with exact SHA-256 verification of both `determinism_hash` and `actions_sha256`.
- **Canonical Action Encoding**: Sparse deployment list `"<tick>:<card_id>:<L|R>"` (ticks are 0-indexed at 10 Hz; `max_ticks = 1201` so IEEE-754 `0.1f` accumulation reaches `>= 120.0f` and upstream `Simulation::evaluateResult()` resolves final outcome).
