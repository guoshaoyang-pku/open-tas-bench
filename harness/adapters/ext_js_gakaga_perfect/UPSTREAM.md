# `ext_js_gakaga_perfect` — Upstream & Policy Notes

- **Upstream Repository:** https://github.com/gregfrazier/gakaga
- **Pinned Commit SHA:** `3758225c7d6f31203f3baee3e5ed0c0cf3ca892d`
- **License:** MIT License (assets under `Content/` are **not** copied or redistributed)
- **Reused Adapter (read-only):** `harness/adapters/ext_js_gakaga/adapter.js` (`gakaga.js` executed unmodified in Node `vm` with deterministic 32-bit LCG RNG replacing `Math.random()`)
- **Tick Rate / Budget:** `60 Hz`, `max_ticks = 9000` (150 s)

## Strict Clear Target (`save_earth_perfect_5000_nohit_noescape`)

- `goodending === true`
- `score >= 5000`
- `kills >= 100`
- `escaped === 0`
- `hits_taken === 0` (`health === 90`, `first_death_tick === null`)
- `tick <= 9000`

## Improved Deterministic Policy (`intercept_dodge_fire`)

Two targeted fixes resolve the `escaped=3` failure of the earlier `ext_js_gakaga/scripted_dodge_fire` heuristic:

1. **Full right-edge firing coverage:** Upstream spawns enemies with `x ∈ [0, 423]` and tests `bullet.x ∈ [enemy.x, enemy.x + 30]` where `bullet.x = player.x + 12`, with no right-edge clamp on `player.x`. The earlier heuristic clamped `player.x <= W - 26 = 398` (`bullet.x <= 410`), leaving enemies in `x ∈ [411, 423]` (~3.1% of spawns) permanently unreachable. Raising the policy's soft cap to `W - 1 = 423` covers the entire spawn band.
2. **Nearest-`x` sweep with 2-tick collision avoidance:** Replacing raw highest-`y` chasing with a nearest-`x` sweep (`|aimX - player.x| - max(0, enemy.y) * 0.15`, aiming at `enemy.x + 3`) eliminates cross-screen oscillation in Wave 1 and clears each 10-enemy wave rapidly while keeping strict 2-tick hitbox clearance from all enemies.

## Verified Results (`double-run SHA-256`, `seed99_diverged=true`)

| Run | Seed | `solved` | Score | Kills | Escaped | Hits | Waves | Ticks | `determinism_hash` |
| --- | ---: | :---: | ---: | ---: | ---: | ---: | :---: | ---: | --- |
| `intercept_dodge_fire_seed42` | 42 | `true` | 5000 | 100 | 0 | 0 | 10/10 | 1543 | `sha256:112640fcde74a230e81ee030e57745e535d6f782510e304fd7ac217ab78281bf` |
| `intercept_dodge_fire_seed99` | 99 | `true` | 5000 | 100 | 0 | 0 | 10/10 | 1368 | `sha256:e08d9e423562fdfbcbe6c4db35fdccf7672e80c99ef26f938b3ba18bf8b00668` |

Prior reference on `seed=42` (`ext_js_gakaga/scripted_dodge_fire`): `solved=false`, `score=5170`, `kills=104`, `escaped=3`, `hits_taken=0`, `ticks=2736`.
