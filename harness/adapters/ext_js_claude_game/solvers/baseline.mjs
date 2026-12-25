import { strategies } from "../core/claude_game_bundle.mjs";
import { runSimulation } from "../core/sim_runner.mjs";

/**
 * Upstream BalancedStrategy with 0.1s (6-frame) polling and no speedBoost ability,
 * matching src/simulator/Simulator.ts default usage.
 */
export function runBaseline(scenarioKey, seed) {
  const strat = strategies.balanced;
  const policy = (_game, st, costs, frame) => {
    if (frame % 6 !== 0) return null;
    const up = strat.update(st, costs, _game.metrics);
    if (up && st.gold >= costs[up]) {
      return [{ op: "upgrade", type: up }];
    }
    return null;
  };
  return runSimulation({ scenarioKey, seed, policy, recordTrace: true });
}
