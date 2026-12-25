# Upstream: `soham2008xyz/cs2-clone`

- **Repository**: `https://github.com/soham2008xyz/cs2-clone`
- **Commit**: `2372c670` (Batch 39 #1)
- **License**: MIT
- **Language / Engine**: TypeScript / Node.js v22, deterministic 60 Hz top-down tactical shooter (`@cs2d/shared` + headless `Room` from `@cs2d/server`)
- **Upstream test suite**: 206/206 tests passed

## Determinism Audit
- `@cs2d/shared` is pure TypeScript with zero `Math.random()` calls.
- `Room` in `packages/server/src/room.ts` accepts an explicit `seed` parameter and drives both game events (`this.rng`) and bullet spread (`this.spreadRng`) using seeded `mulberry32`.
- Only `packages/server/src/bots/bot.ts` uses `Math.random()`. To keep the benchmark 100% pure deterministic with zero upstream edits, the adapter drives both teams exclusively through `room.handleInput` and `room.handleBuy` using deterministic controllers (`policy.ts`).
- Double-run verification executes two independent fresh `Room` instances from tick 0 and asserts exact equality of `determinism_hash`, `actions_sha256`, `final_score`, and `ticks`.

## Reproducing on `pro5kvrdma2`
```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" nice -n 10 \
  node /tmp/open-tas-ext-batch39/soham2008xyz__cs2-clone/.tas_adapter/adapter.mjs
```
