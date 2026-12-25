# Upstream Provenance — `ext_js_asteroid_fleet`

- **Repository**: `https://github.com/deadronos/asteroid-fleet`
- **License**: MIT (`LICENSE.md`)
- **Commit**: `f3716470` (`f371647015211a5c6e5d7be735f7f05b785d7592`)
- **Upstream test suite**: 603/603 tests (fixed 10 Hz tick, seeded RNG)
- **Decoupled modules bundled unmodified into `core.mjs` via `esbuild`**:
  - `src/sim/state.ts` (`newGame`, `focused`)
  - `src/sim/tick.ts` (`stepSim`)
  - `src/sim/actions.ts` (`apply`, `order`, `shipCost`)
  - `src/sim/automation.ts` (`autoRebuildUnlocked`)
  - `src/sim/economy.ts` (`refineEnergy`, `refineThroughput`, `solarRate`, `upkeepRate`)
  - `src/sim/research.ts` (`lvl`)
  - `src/sim/config.ts` (`TICK_HZ`, `MAX_REFINERY`, `REFINERY_COST`, `RP_DIVISOR`, `MODULES`, `MODULE_SLOTS`, `SHIP_STATS`, `SOFT_HANGARS`, `SOFT_HANGAR_SLOTS`, `FUSION_RATE`, `TIER_NAMES`, `moduleLocked`, `warpCost`)
  - `src/sim/types.ts` (`SHIP_CLASSES`)
  - `src/sim/balance/policy.ts` (`steadyPolicy`, `buyShipOrRoom`, `neighbour`, `jump`, `shipCounts`, `ACT_INTERVAL_TICKS`)
  - `src/sim/balance/harness.ts` (`payout`)
- **Rules integrity**: Zero alterations to upstream game rules, economy, mining, combat, wave spawning, warp math, or seeded PRNG. All actions are legal UI orders executed via `order(s, cmd)`.
