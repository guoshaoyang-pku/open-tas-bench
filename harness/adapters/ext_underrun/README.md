# `ext_underrun` — Headless Deterministic Adapter for `phoboslab/underrun`

- **Upstream repo**: https://github.com/phoboslab/underrun
- **License**: MIT (`LICENSE.md`, 2018 Dominic Szablewski; note `package.json` has boilerplate `"license": "ISC"`)
- **Pinned commit**: `f933e29152d7fc1ca61d4b3eaa8b29551d7d7a62`
- **Default clone path**: `/tmp/open-tas-ext-batch3/underrun`
- **Simulation step**: fixed `dt = 1/60s` (`tick_rate_hz = 60`)
- **Runtime**: Pure Node.js `vm` (`node:zlib` PNG decoder + WebGL stub executing real `source/renderer.js`, zero external npm dependencies)

## Files

- `adapter.js` — Pure Node.js PNG decoder (`m/l1.png`, `m/l2.png`, `m/l3.png`), minimal DOM/Canvas/WebGL/Audio/`Image` stubs, Mulberry32-seeded `Math` injected before `game.js` loads, virtualized `performance.now()` and `setTimeout`/`clearTimeout`, pinned SHA verification, and SHA-256 canonical state hashing.
- `run_and_verify.js` — Runs `baseline_noop` (600 frames) and `bfs_cpu_reboot_solver` (3600 frames) on level 1 (`l1`, `seed = 42`), double-run verifies both by replaying `actions[]` in fresh VM contexts, checks seed sensitivity (`seed = 99`), and writes canonical replay JSONs under `submissions/runs/ext_underrun_*.json`.

## Important Determinism Correction (`_math.random()`)

`harness/adapters/external_smoke_batch3.md` reported zero `Math.random()` calls because it matched literal `Math.random`. In upstream `source/game.js:4`, `_math = Math` is aliased, and `_math.random()` is called in:
- `source/game.js:216-217` (camera shake)
- `source/entity.js:57-59` (particle velocities)
- `source/entity-cpu.js:12` (CPU light flicker)
- `source/entity-player.js:31` (player plasma spread)
- `source/entity-spider.js:22` (spider retarget interval)
- `source/entity-sentry.js:23,32` (sentry retarget interval & plasma spread)
- `source/terminal.js:151-152` (terminal garbage text)
- `source/sonantx-reduced.js:174` (audio noise, excluded in headless mode)

Injecting a Mulberry32-seeded `Math` object into the VM sandbox **before** loading `source/game.js` ensures both built-in `source/random.js` (level generation, seeded with `0xBADC0DE1 + id`) and all `_math.random()` gameplay calls are 100% deterministic.

## Action Encoding

Each element of `actions[]` is a compact per-frame string at 60 Hz:
- `U`, `D`, `L`, `R`: movement keys (`key_up=38`, `key_down=40`, `key_left=37`, `key_right=39`)
- `F`: shoot (`key_shoot=512`), optionally followed by `@mx,my` cursor coordinates (e.g., `RF@180,90`)
- `N`: no input

## Verified Double-Run Results (`l1`, `seed = 42`, 60 Hz)

- `baseline_noop` (`600` frames): `cpus_rebooted = 0/9`, `spiders_alive = 46`, `sha256:6ee51b909653e370b0481a0f18727bac28a12bc8b49ff8059391d39c352c40fe` (`double_run_match = true`, `seed_sensitive = false`)
- `bfs_cpu_reboot_solver` (`3600` frames): `cpus_rebooted = 1/9`, `spiders_alive = 35` (11 killed), `sha256:d43e8d1f6ad86cb6e8d3764b8898d37e0fb8c11e589425be64cd12d0abfa7baa` (`double_run_match = true`, `seed_sensitive = true`, `seed = 99` hash `sha256:838199c86d9851fd1f0ca6d7751067c10f241f7a71fb1c591c5d73dc0da9451f`)

## Reproduce

```bash
node harness/adapters/ext_underrun/run_and_verify.js
python3 scripts/validate_submission.py
```
