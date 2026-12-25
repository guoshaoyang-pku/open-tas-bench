# Upstream: `ricardo-foundry/canvas-vampire-survivors` (`ext_vampire_survivors`)

- **Repository:** https://github.com/ricardo-foundry/canvas-vampire-survivors
- **Pinned Commit SHA:** `e616704889e57efc9c1f49098786a95c364008d3`
- **License:** MIT License (zero runtime dependencies, pure ES modules under `src/`). No upstream code or assets are copied into this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch9/canvas-vampire-survivors`

## Adapter & Determinism Contract

- **Adapter:** `harness/adapters/ext_vampire_survivors/adapter.mjs` (Node.js ESM, imports upstream `src/config.js`, `src/data.js`, `src/entities.js`, `src/weapons.js`, `src/spatial-hash.js`, and `src/stages.js` directly with zero DOM/canvas/audio dependencies).
- **RNG & Timing:** Fixed `60 Hz` (`DT = 1 / 60`), scoped deterministic 32-bit LCG (`1664525 * state + 1013904223`, `seed = 42`) temporarily replacing `Math.random` during each simulation step, and no-op `Proxy` stubs for `audio`, `effects`, and `haptics`.
- **Action Encoding:** 8-way movement tokens (`N`, `U`, `D`, `L`, `R`, `UL`, `UR`, `DL`, `DR`) with optional level-up choice index suffix (`0`, `1`, `2`, default `0`).
- **Verification:** `run_and_verify.mjs` runs every agent twice (record + independent replay) and asserts exact SHA-256 `determinism_hash`, `frame`, `score`, `kills`, and `deathTick` equality.

## Benchmark Task & Hard Win Condition

- **Stage / Difficulty:** `crypt` (**Sunken Crypt** — ranged `mage` casters from `t = 0s`, heavier `illusionist`/`ghost` weights, Reaper boss shifted to `240s`), `nightmare` (`1.75×` HP, `1.5×` damage, `1.6×` spawn rate).
- **Level ID:** `crypt_nightmare_reaper_clear`
- **Win Condition:** Survive **260 seconds (`15,600` ticks @ `60 Hz`)** past the `240s` Reaper spawn with `hp > 0`. Honest `solved: false` is recorded when the player dies before `15,600` ticks.
- **Score Formula:** `kills * 10 + timeSurvived * 5 + level * 25`.

## Verified Replays (`seed = 42`, `max_ticks = 15600`)

| Agent | Replay File | `solved` | End Reason | Time Survived | Wave | Death Tick | Kills | Level | Score | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `baseline_noop` | `submissions/runs/ext_vampire_survivors_baseline_noop_seed42.json` | `false` | `death` | `15.933s` | `Opening` | `956` | `0` | `1` | `105` | `sha256:a26a6968fdda39484ce33a76e3ec74958e118f2a482fb0616ee8ec6007563bd2` |
| `scripted_kiting_upgrade` | `submissions/runs/ext_vampire_survivors_scripted_kiting_seed42.json` | `false` | `death` | `236.317s` | `Vanguard` | `14179` | `67` | `9` | `2077` | `sha256:086a664246ff5e1f5cb6da17c844eb6777fe0610b1fd0dec333de1be545acba7` |
