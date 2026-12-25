# ext_js_s1awek_roguelike

- **Upstream repository:** https://github.com/s1awek/roguelike
- **Commit SHA:** `80e69f76007f2b46014a312b010fec0d8cea582a`
- **License:** MIT
- **Engine:** Zero-dependency deterministic ESM Node.js roguelike (turn-based, `76 x 20` dungeon, 8 floors)
- **Batch:** Batch 42 #2 (screened `PASS_CORE`, includes upstream `bin/bot.js` & `bin/verify.js`)

## Determinism & Control Mapping

- Drives unmodified upstream `src/game.js`, `src/bot.js`, `src/path.js`, `src/map.js`, `src/plecak.js`, and `src/save.js` directly.
- Action encoding per turn (`tick_rate_hz: 1`):
  - `["m", dx, dy]` → `{ type: "move", dx, dy }`
  - `["w"]` → `{ type: "wait" }`
  - `["p"]` / `["p", ids]` → `{ type: "pickup", ids }`
  - `["d"]` → `{ type: "descend" }`
  - `["a"]` → `{ type: "ascend" }`
  - `["u", index]` → `{ type: "use", index }`
  - `["x", index]` → `{ type: "drop", index }`
  - `["s", index]` → `{ type: "sniff", index }`
- Metric: upstream `game.score()` (`higher_is_better: true`):
  `xp + kills * 5 + depth * 25 + (hasAmulet ? 1000 : 0) + (status === "won" ? 2000 : 0)`.
- Win condition (`solved` / `is_cleared`): `game.status === "won"` (retrieve the Amulet of the Abyss on depth 8 and ascend back to depth 1).
- `determinism_hash`: SHA-256 over the serialized final full game state (including RNG state) paired with a SHA-256 digest of sampled per-turn state traces. Also records upstream `fingerprint(game)`.

## Policies

- **`baseline_upstream_bot_v1`:** Runs unmodified upstream `new Bot()` from `src/bot.js` via `game.act(action)`, recording accepted actions.
- **`tas_checkpoint_planner_v1`:** Multi-profile deterministic tactical planner with proactive healing, immediate strength potion and magic-map scroll usage, smart equipment/enchant thresholds, safe resting, Amulet ascent rushing, and optional save-state one-step lethal-move rescue (`loadFromString(serialize(game))`). Winning runs on `s42` and `s99` required 0 rescues.

## Usage

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" nice -n 10 \
  node adapter.mjs --upstream /path/to/roguelike --out-dir ./runs --seeds s42,s99
```
