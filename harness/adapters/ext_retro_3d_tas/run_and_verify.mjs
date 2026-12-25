// Deterministic waypoint/path-planning TAS agent for ext_retro_3d
// Reuses ../ext_retro_3d/adapter.mjs read-only.
// Execute with: node --experimental-vm-modules harness/adapters/ext_retro_3d_tas/run_and_verify.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createRetro3DEnv,
  GAME_ID,
  LEVEL_ID,
  PINNED_SHA,
  TICK_RATE_HZ,
  MAX_TICKS,
  TARGET_COINS,
  TOTAL_COINS,
  GOAL_ZONE,
} from '../ext_retro_3d/adapter.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const AGENT_ID = 'ext_retro_3d_tas_waypoint_planner';

// Static geometry mirrored read-only from upstream src/level.js
const PLATS = {
  floor: { xMin: 1, xMax: 31, zMin: 0, zMax: 16, yTop: 17, yStand: 14 },
  plat3: { xMin: 10, xMax: 14, zMin: 0, zMax: 8, yTop: 14, yStand: 11 },
  plat2: { xMin: 14, xMax: 18, zMin: 0, zMax: 3, yTop: 10, yStand: 7 },
  plat1: { xMin: 8, xMax: 12, zMin: 0, zMax: 3, yTop: 6, yStand: 3 },
  goal:  { xMin: 24, xMax: 28, zMin: 8, zMax: 16, yTop: 14, yStand: 11 },
};

function coinCenter(c) {
  return { x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 };
}

function insideXZ(px, pz, box, margin = 0) {
  return (
    px >= box.xMin - margin &&
    px <= box.xMax + margin &&
    pz >= box.zMin - margin &&
    pz <= box.zMax + margin
  );
}

function isOnBox(state, box, tol = 0.2) {
  const px = state.x + state.w * 0.5;
  const pz = state.z + state.d * 0.5;
  return (
    insideXZ(px, pz, box, 0.55) &&
    Math.abs(state.y - box.yStand) <= tol &&
    state.grounded
  );
}

function isCoinOnBox(c, box, yLo, yHi, margin = 0.6) {
  return (
    insideXZ(c.x + 0.5, c.z + 0.5, box, margin) &&
    c.y >= yLo &&
    c.y <= yHi
  );
}

/**
 * Deterministic multi-tier waypoint & jump-planning policy.
 * Respects upstream 1-tick Input.update() justPressed lag by holding A for
 * 22 ticks per full jump (max height 4.75) followed by a 2-tick release.
 */
function makeWaypointPlannerPolicy() {
  let jumpHoldTicks = 0;
  let releaseCooldown = 0;
  let stage = 'floor_coin0';
  let stageTicks = 0;
  let jumpingLeftCoin1 = false;
  let jumpCooldownAfterFail = 0;

  function setStage(next) {
    if (stage !== next) {
      stage = next;
      stageTicks = 0;
    }
  }

  function requestJump(holdTicks = 22) {
    if (jumpHoldTicks === 0 && releaseCooldown === 0 && jumpCooldownAfterFail === 0) {
      jumpHoldTicks = holdTicks;
      return true;
    }
    return false;
  }

  function steer(px, pz, tx, tz, eps = 0.1) {
    const dx = tx - px;
    const dz = tz - pz;
    let token = '';
    if (dx > eps) token += 'R';
    else if (dx < -eps) token += 'L';
    if (dz > eps) token += 'U';
    else if (dz < -eps) token += 'D';
    return { token, dist: Math.hypot(dx, dz), dx, dz };
  }

  function findActive(state, predicate) {
    return state.activeCoins.filter(predicate);
  }

  function nearestCoin(px, pz, coins) {
    let best = null;
    let bestD = Infinity;
    for (const c of coins) {
      const d = Math.hypot((c.x + 0.5) - px, (c.z + 0.5) - pz);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  return (state) => {
    stageTicks += 1;
    if (jumpCooldownAfterFail > 0) jumpCooldownAfterFail -= 1;

    const px = state.x + state.w * 0.5;
    const pz = state.z + state.d * 0.5;

    const onFloor = Math.abs(state.y - PLATS.floor.yStand) <= 0.25 && state.grounded;
    const onP3 = isOnBox(state, PLATS.plat3);
    const onP2 = isOnBox(state, PLATS.plat2);
    const onP1 = isOnBox(state, PLATS.plat1);
    const onGoal = isOnBox(state, PLATS.goal);

    // Group active coins dynamically by platform tier (zero hardcoded seed positions)
    const p3Coins = findActive(state, (c) => isCoinOnBox(c, PLATS.plat3, 9.5, 13.8, 0.5));
    const p2Coins = findActive(state, (c) => isCoinOnBox(c, PLATS.plat2, 5.5, 9.8, 0.5));
    const p1Coins = findActive(state, (c) => isCoinOnBox(c, PLATS.plat1, 1.5, 5.8, 0.5));
    const highLeftCoins = findActive(state, (c) => c.x < 7.5 && c.y < 5.5);
    const goalCoins = findActive(state, (c) => isCoinOnBox(c, PLATS.goal, 4.0, 14.5, 0.5));
    const floorCoins = findActive(state, (c) =>
      c.y >= 8.5 &&
      !isCoinOnBox(c, PLATS.plat3, 9.5, 13.8, 0.5) &&
      !isCoinOnBox(c, PLATS.goal, 4.0, 14.5, 0.5)
    );

    let desiredToken = 'N';
    let wantJump = false;

    // If we already fell off during coin1 jump, move directly to floor sweep
    if (stage === 'grab_coin1' && onFloor && highLeftCoins.length === 0) {
      jumpingLeftCoin1 = false;
      setStage('floor_sweep');
    }

    // Stage transitions
    if (stage === 'floor_coin0') {
      const c0 = floorCoins.find((c) => c.x < 13 && c.z > 6);
      if (!c0) {
        setStage('climb_p3');
      } else {
        const cc = coinCenter(c0);
        const s = steer(px, pz, cc.x, cc.z, 0.1);
        desiredToken = s.token;
        if (onFloor && s.dist < 1.8) wantJump = true;
      }
    }

    if (stage === 'climb_p3') {
      if (p3Coins.length === 0 && p2Coins.length === 0 && p1Coins.length === 0 && highLeftCoins.length === 0) {
        setStage('floor_sweep');
      } else if (onP3) {
        setStage('sweep_p3');
      } else if (onP2) {
        setStage('sweep_p2');
      } else if (onP1) {
        setStage('sweep_p1');
      } else {
        // Approach Platform 3 from its south/west open edge (x=8.7, z=4.5) and jump right onto it
        const targetZ = Math.min(Math.max(pz, 2.0), 6.5);
        if (px < 9.35 && Math.abs(pz - targetZ) < 1.5 && onFloor) {
          const s = steer(px, pz, 11.5, targetZ, 0.1);
          desiredToken = s.token;
          if (px > 7.8) wantJump = true;
        } else {
          // If airborne after starting the jump onto P3, keep pushing R toward P3
          if (!state.grounded && px >= 7.5 && px < 11.2 && pz >= 0.5 && pz <= 7.8) {
            desiredToken = steer(px, pz, 11.8, Math.min(Math.max(pz, 1.5), 6.5), 0.1).token;
          } else {
            const s = steer(px, pz, 8.6, 5.2, 0.15);
            desiredToken = s.token;
            if (onFloor && s.dist < 1.2) wantJump = true;
          }
        }
      }
    }

    if (stage === 'sweep_p3') {
      if (p3Coins.length === 0) {
        setStage('jump_p2');
      } else if (!onP3 && onFloor) {
        setStage('climb_p3');
      } else {
        const target = nearestCoin(px, pz, p3Coins);
        const cc = coinCenter(target);
        const s = steer(px, pz, cc.x, cc.z, 0.08);
        desiredToken = s.token;
        if (onP3 && target.y < 10.8 && s.dist < 1.2) wantJump = true;
      }
    }

    if (stage === 'jump_p2') {
      if (onP2) {
        setStage('sweep_p2');
      } else if (onP1) {
        setStage('sweep_p1');
      } else if (onFloor && state.grounded) {
        setStage('climb_p3');
      } else if (p2Coins.length === 0 && p1Coins.length === 0 && highLeftCoins.length === 0) {
        setStage('floor_sweep');
      } else {
        // Jump from P3 right edge (x=13.2, z=1.5) straight onto P2 (x=[14,18], z=[0,3], y=7)
        if (onP3) {
          if (px < 12.6 || pz < 0.7 || pz > 2.3) {
            desiredToken = steer(px, pz, 13.0, 1.5, 0.1).token;
          } else {
            desiredToken = steer(px, pz, 15.5, 1.5, 0.1).token;
            wantJump = true;
          }
        } else {
          // Airborne toward P2
          desiredToken = steer(px, pz, 15.6, 1.5, 0.1).token;
        }
      }
    }

    if (stage === 'sweep_p2') {
      if (p2Coins.length === 0) {
        setStage('jump_p1');
      } else if (!onP2 && onFloor) {
        setStage('climb_p3');
      } else {
        const target = nearestCoin(px, pz, p2Coins);
        const cc = coinCenter(target);
        const s = steer(px, pz, cc.x, cc.z, 0.08);
        desiredToken = s.token;
        if (onP2 && target.y < 6.8 && s.dist < 1.2) wantJump = true;
      }
    }

    if (stage === 'jump_p1') {
      if (onP1) {
        setStage('sweep_p1');
      } else if (onFloor && state.grounded) {
        setStage('climb_p3');
      } else if (p1Coins.length === 0 && highLeftCoins.length === 0) {
        setStage('floor_sweep');
      } else {
        // Jump from P2 left edge (x=14.6, z=1.5) straight onto P1 (x=[8,12], z=[0,3], y=3)
        if (onP2) {
          if (px > 14.9 || pz < 0.7 || pz > 2.3) {
            desiredToken = steer(px, pz, 14.65, 1.5, 0.1).token;
          } else {
            desiredToken = steer(px, pz, 10.8, 1.5, 0.1).token;
            wantJump = true;
          }
        } else {
          desiredToken = steer(px, pz, 10.8, 1.5, 0.1).token;
        }
      }
    }

    if (stage === 'sweep_p1') {
      if (p1Coins.length === 0) {
        if (highLeftCoins.length > 0) {
          setStage('grab_coin1');
        } else {
          setStage('floor_sweep');
        }
      } else if (!onP1 && onFloor) {
        setStage('climb_p3');
      } else {
        const target = nearestCoin(px, pz, p1Coins);
        const cc = coinCenter(target);
        const s = steer(px, pz, cc.x, cc.z, 0.08);
        desiredToken = s.token;
        if (onP1 && target.y < 2.8 && s.dist < 1.2) wantJump = true;
      }
    }

    if (stage === 'grab_coin1') {
      if (highLeftCoins.length === 0) {
        setStage('floor_sweep');
      } else if (onFloor && state.grounded) {
        jumpingLeftCoin1 = false;
        setStage('climb_p3');
      } else {
        const target = highLeftCoins[0];
        const cc = coinCenter(target);
        if (onP1 && !jumpingLeftCoin1) {
          if (px > 8.7 || Math.abs(pz - cc.z) > 0.35) {
            desiredToken = steer(px, pz, 8.55, Math.max(0.65, cc.z), 0.08).token;
          } else {
            jumpingLeftCoin1 = true;
            desiredToken = steer(px, pz, cc.x, cc.z, 0.08).token;
            wantJump = true;
          }
        } else {
          desiredToken = steer(px, pz, cc.x, cc.z, 0.08).token;
        }
      }
    }

    if (stage === 'floor_sweep') {
      // If we are still missing high coins, re-enter climb only if needed
      if (floorCoins.length === 0) {
        if (p3Coins.length > 0 || p2Coins.length > 0 || p1Coins.length > 0 || highLeftCoins.length > 0) {
          setStage('climb_p3');
        } else {
          setStage('climb_goal');
        }
      } else {
        // Avoid walking straight into the tall side of Goal Tower or P3
        const target = nearestCoin(px, pz, floorCoins);
        const cc = coinCenter(target);
        const s = steer(px, pz, cc.x, cc.z, 0.1);
        desiredToken = s.token;
        if (onFloor && target.y < 13.8 && s.dist < 1.8) {
          wantJump = true;
        } else if (onFloor && state.grounded && s.dist > 1.2 && stageTicks % 45 === 0) {
          // Small anti-stall hop if bumping a wall
          wantJump = true;
        }
      }
    }

    if (stage === 'climb_goal') {
      if (onGoal) {
        setStage('goal_sweep');
      } else if (!state.grounded && px >= 23.8 && px <= 28.2 && pz >= 6.0 && pz <= 14.5) {
        desiredToken = steer(px, pz, 26.0, 11.0, 0.1).token;
      } else {
        // Approach front face of goal tower (x=26.0, z=6.6) then jump U+A onto deck
        if (Math.abs(px - 26.0) < 1.3 && pz >= 5.8 && pz <= 7.6 && onFloor) {
          desiredToken = steer(px, pz, 26.0, 10.8, 0.1).token;
          wantJump = true;
        } else {
          const s = steer(px, pz, 26.0, 6.7, 0.15);
          desiredToken = s.token;
        }
      }
    }

    if (stage === 'goal_sweep') {
      if (goalCoins.length > 0 && onGoal) {
        const target = nearestCoin(px, pz, goalCoins);
        const cc = coinCenter(target);
        const s = steer(px, pz, cc.x, cc.z, 0.1);
        desiredToken = s.token;
        if (target.y < 10.8 && s.dist < 1.2) wantJump = true;
      } else {
        // Settle centered in goal zone
        desiredToken = steer(px, pz, 26.0, 12.0, 0.1).token;
      }
    }

    // Apply jump hold state machine
    let holdA = false;
    if (jumpHoldTicks > 0) {
      holdA = true;
      jumpHoldTicks -= 1;
      if (jumpHoldTicks === 0) {
        releaseCooldown = 2;
      }
    } else if (releaseCooldown > 0) {
      holdA = false;
      releaseCooldown -= 1;
    } else if (wantJump && state.grounded) {
      if (requestJump(22)) {
        holdA = true;
        jumpHoldTicks -= 1;
      }
    }

    const token = (desiredToken === 'N' ? '' : desiredToken) + (holdA ? 'A' : '');
    return token || 'N';
  };
}

async function runEpisode(seed, makePolicy) {
  const env = await createRetro3DEnv(seed);
  const policy = makePolicy();
  const actions = [];
  let state = env.getState();

  for (let t = 0; t < MAX_TICKS; t++) {
    const action = policy(state);
    actions.push(action);
    state = env.step(action);
    if (state.solved || state.fellOutOfBounds) {
      break;
    }
  }

  return {
    seed,
    spawn: env.spawn,
    actions,
    finalState: state,
    determinismHash: env.getTraceHash(),
    groundedTicks: env.getGroundedTicks(),
  };
}

function buildReplay({ run, verifiedDoubleRun, notes }) {
  const s = run.finalState;
  const finalScore = s.coinsCollected * 100 + (s.reachedGoal ? 500 : 0);
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: run.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run.actions,
    final_score: finalScore,
    frames_or_moves: s.tick,
    metric_label: 'score (100/coin + 500 goal)',
    higher_is_better: true,
    determinism_hash: run.determinismHash,
    agent_id: AGENT_ID,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      solved: s.solved,
      target_rule: `reached_goal && coins >= ${TARGET_COINS}/${TOTAL_COINS} && !oob && ticks <= ${MAX_TICKS}`,
      coins_collected: s.coinsCollected,
      total_coins: TOTAL_COINS,
      target_coins: TARGET_COINS,
      reached_goal: s.reachedGoal,
      first_goal_tick: s.firstGoalTick,
      fell_out_of_bounds: s.fellOutOfBounds,
      max_altitude_y: Number(s.maxAltitudeY.toFixed(4)),
      final_pos: {
        x: Number(s.x.toFixed(4)),
        y: Number(s.y.toFixed(4)),
        z: Number(s.z.toFixed(4)),
      },
      spawn_pos: run.spawn,
      dist_to_goal: Number(s.distToGoal.toFixed(4)),
      grounded_ticks: run.groundedTicks,
      goal_zone: GOAL_ZONE,
    },
  };
}

async function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const results = {};
  for (const seed of [42, 99]) {
    const run1 = await runEpisode(seed, makeWaypointPlannerPolicy);
    const run2 = await runEpisode(seed, makeWaypointPlannerPolicy);
    if (run1.determinismHash !== run2.determinismHash) {
      throw new Error(`seed=${seed} determinism mismatch: ${run1.determinismHash} !== ${run2.determinismHash}`);
    }
    const replay = buildReplay({
      run: run1,
      verifiedDoubleRun: true,
      notes: `Deterministic multi-tier waypoint/jump-planning TAS agent on seed=${seed} (double-run SHA-256 verified).`,
    });
    const outRel = `submissions/runs/ext_retro_3d_tas_seed${seed}.json`;
    const outPath = path.join(REPO_ROOT, outRel);
    fs.writeFileSync(outPath, JSON.stringify(replay, null, 2) + '\n', 'utf8');
    results[`seed_${seed}`] = {
      file: outRel,
      agent_id: AGENT_ID,
      solved: run1.finalState.solved,
      final_score: replay.final_score,
      coins_collected: run1.finalState.coinsCollected,
      total_coins: TOTAL_COINS,
      reached_goal: run1.finalState.reachedGoal,
      first_goal_tick: run1.finalState.firstGoalTick,
      fell_out_of_bounds: run1.finalState.fellOutOfBounds,
      max_altitude_y: Number(run1.finalState.maxAltitudeY.toFixed(4)),
      ticks: run1.finalState.tick,
      remaining_coins: run1.finalState.activeCoins.map((c) => ({
        index: c.index,
        x: c.x,
        y: c.y,
        z: c.z,
      })),
      determinism_hash: run1.determinismHash,
      double_run_verified: true,
    };
  }

  const summary = {
    game_id: GAME_ID,
    agent_id: AGENT_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    tick_rate_hz: TICK_RATE_HZ,
    max_ticks: MAX_TICKS,
    target_coins: TARGET_COINS,
    total_coins: TOTAL_COINS,
    seed_divergence: results.seed_42.determinism_hash !== results.seed_99.determinism_hash,
    runs: results,
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
