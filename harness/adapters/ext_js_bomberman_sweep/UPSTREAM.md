# `ext_js_bomberman_sweep`

- **Upstream Repository:** https://github.com/roscalabrin/bomberman
- **Pinned Commit SHA:** `c0718cc7aaefb34ec62a83a93d2de2f258a2034c`
- **Upstream License:** MIT (code only; no third-party sprite/CSS assets redistributed)
- **Reused Adapter (Read-Only):** `harness/adapters/ext_js_bomberman/adapter.js`
- **Target:** `default_maze_clear60_ko_p2_nodeath` (`>= 60/109` breakable blocks destroyed, `enemy_ko >= 1`, `first_death_tick === null`, `alive_end === true`, within `3600` ticks @ 60 Hz)

## Agent Design (`bomb_sweep_avoidance`)

Deterministic BFS bomb-sweep and blast-avoidance agent in `harness/adapters/ext_js_bomberman_sweep/run_and_verify.js`:

1. **Tile Danger Map:** Tracks every active bomb (`p1`, `p2`, `hazard`), its snapped tile blast cross (center + 4 cardinal neighbors blocked by immovable `Block`s), minimum `ticksLeft` per tile, and breakable blocks already scheduled for destruction.
2. **Urgent Blast Avoidance:** When Player One's bounding box overlaps any active bomb's blast cross (`ticksLeft < 170`), BFS finds the nearest unthreatened tile (preferring higher open degree when tied) and steers out along the path.
3. **Safety-Checked Multi-Bomb Planting:** Predicts the exact landing tile of `Player.plantBomb()` (`(p1.x + 30, p1.y + 47.5)`). Before planting, verifies via BFS with the hypothetical bomb's blast cross added that a safe reachable tile exists with `dist * 24 + 45 < 180` ticks. During sweep mode (`blocks_destroyed < 60`), rejects bomb placements that threaten Player Two (`p2Dist >= 3` and not in blast cross) to avoid ending the match early.
4. **Two-Phase Target Selection:** While `blocks_destroyed < 60`, picks reachable safe tiles maximizing untargeted adjacent breakable blocks minus distance penalty. Once `blocks_destroyed >= 60` (or `tick >= 3050`), switches to hunting and KO'ing Player Two.

## Why `solved: true` Is Structurally Blocked Under Unmodified Upstream

In unmodified upstream `lib/explosion.js`, `checkForDeadPlayers()` immediately invokes `this.game.endGame('Player One')` (`game.play = false`) as soon as `playerTwo.alive === false`:

- **`seed=99` (even under pure `noop`):** Player Two plants its own bomb at `tick=141` (`(1069, 595)`) and self-KOs at `tick=321` with `blocks_destroyed=1`. With `speed=3` px/tick and `fuseTime=3000ms` (`180` ticks), destroying `60/109` breakable blocks before `tick=321` is unreachable from P1's corner spawn.
- **`seed=42`:** Player Two self-KOs at `tick=739` (`p2_death_tick=739`, same tick as `ext_js_bomberman`'s `scripted_bomb_retreat`), terminating the match before `60/109` blocks can be cleared.

## Verified Results (60 Hz Node VM, Double-Run SHA-256 Verified)

| Seed | Replay | Solved | Score | Blocks | Enemy KO | P1 Bombs | P2 Bombs | Hazard Bombs | Explosions | Alive End | P1 Death | P2 Death | Ticks | `determinism_hash` |
| --- | --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: | ---: | --- |
| 42 | `submissions/runs/ext_js_bomberman_sweep_bomb_sweep_avoidance_seed42.json` | `false` | 2673 | 6/109 | 1 | 2 | 2 | 4 | 7 | `true` | `null` | 739 | 739 | `sha256:aefda27f9be2f698fb7c3734d53c7081d4f815cf679517228e8382b9d4970bbd` |
| 99 | `submissions/runs/ext_js_bomberman_sweep_bomb_sweep_avoidance_seed99.json` | `false` | 2232 | 2/109 | 1 | 1 | 1 | 1 | 2 | `true` | `null` | 321 | 321 | `sha256:258754d5ffd227a73724fa1acfc04438ce3c665e8519ff9dd11c4b5e7f91c6ca` |

Comparison against prior `ext_js_bomberman` `scripted_bomb_retreat` (`seed=42`): `score` improved from `2473` to `2673` (`+200`), `blocks_destroyed` from `4/109` to `6/109` (`+2`), `p1_bombs_planted` from `1` to `2`, `explosions_triggered` from `6` to `7`, with `enemy_ko=1` and zero P1 deaths.
