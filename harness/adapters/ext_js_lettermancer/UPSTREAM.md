# Upstream Provenance: `masabinhok/lettermancer`

- **Repository**: https://github.com/masabinhok/lettermancer
- **License**: MIT
- **Commit**: `77462744`
- **Engine Package**: `packages/engine` (`@lettermancer/engine`, `RULES_VERSION = 4`, `STEP_MS = 5` / 200 Hz fixed-step deterministic state machine)
- **Bundle**: Built headlessly via upstream `esbuild` (`--bundle --format=esm --platform=neutral`) with zero rule modifications.
- **Determinism**: Zero RNG leaks (`makeRng` seeded), zero wall-clock reads, zero DOM dependencies. Every final run passes both double-run SHA-256 replay verification (`RunMachine.replay`) and upstream anti-cheat verification (`verifyRun`: `MIN_HUMAN_GAP_MS = 25`, `MAX_FIGHT_WPM = 250`).
