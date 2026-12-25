# Upstream: `joaoh82/coffee-under-fire`

- **Repository**: https://github.com/joaoh82/coffee-under-fire
- **License**: MIT
- **Commit**: `e2b571a275c8af50dd90e75235b9154c4a73c93f` (`e2b571a275c8`)
- **Batch**: Batch 41 #2 (staged under `/tmp/open-tas-ext-batch41/joaoh82__coffee-under-fire` on `pro5kvrdma2`)
- **Scenario**: `woodland_normal_mission` (`mapId: "woodland.v1"`, `difficulty: "normal.v1"`, `missionMode: "mission"`, 60 Hz, 480s = 28,800 ticks)
- **Objective**: Survive 480s and deliver at least 5 cups of coffee (`kitchen` -> `tent`) while fighting off local-tactics AI squads and tanks.
- **Headless driver**: Imports upstream `apps/web/src/game/simulation.ts`, `arena.ts`, and `driver.ts` directly without modifying any game rules. Set `COFFEE_UNDER_FIRE_ROOT` to override the upstream checkout path.
- **Replay verification**: Double-run SHA-256 verified (`verified_double_run: true`) and cross-checked with upstream `driver.replay(s.recording)` (`upstream_replay_verified: true`).
