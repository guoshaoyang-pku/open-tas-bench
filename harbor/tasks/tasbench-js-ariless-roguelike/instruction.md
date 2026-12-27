# JS Ariless Roguelike Bloodmage vs Necromancer

Defeat the Necromancer (seed 42) while maximizing remaining hero HP and minimizing turn count.

## Spec
- **Task / Game**: `tasbench-js-ariless-roguelike` | `ext_js_ariless_roguelike` / `bloodmage_vs_necromancer` (seed `42`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ariless_roguelike/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `combat_score (win=+10000 + 100*hero_hp - 150*turns; loss=-20*enemy_hp + 5*hero_hp; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-660` (`baseline_first_card_greedy`) -> `10550` (`11` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ariless_roguelike","level_id":"bloodmage_vs_necromancer","rng_seed":42,"actions":[...]}
```
- **Actions**: List of card action strings (`"<card_id>"`, `"<card_id>@<enemy_id>"`, or `"END"`) replayed on the Node.js `ext_js_ariless_roguelike` kernel.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
