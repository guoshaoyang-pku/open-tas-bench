'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createPlatformerEnv,
  CLEAR_TARGET,
  PINNED_SHA,
  TICK_RATE_HZ,
  SCREEN_HEIGHT,
  TILE_SIZE,
} = require('../ext_js_html5_platformer/adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const ADAPTER_DIR = __dirname;
const GAME_ID = 'ext_js_html5_platformer_tas';
const UPSTREAM_GAME_ID = 'ext_js_html5_platformer';

function sha256Str(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

/**
 * Exact 1-tick kinematics mirror of upstream main.js (used ONLY by the planner
 * to search jump timings; final verification ALWAYS replays actions inside the
 * unmodified adapter.js Node VM).
 */
function makePhysicsModel(levelGrid) {
  const levelW = levelGrid[0].length;
  const levelH = levelGrid.length;
  const goalX = levelW * TILE_SIZE - 50; // hero.levelX + spriteWidth/2 >= levelW*32

  // Precompute solid tile coordinates for fast collision checks
  const solidTiles = [];
  for (let i = 0; i < levelW; i++) {
    for (let j = 0; j < levelH; j++) {
      if (levelGrid[j][i] !== 0) {
        solidTiles.push({ x: i * TILE_SIZE, y: j * TILE_SIZE, c: i, r: j });
      }
    }
  }

  function checkTile(hbX, hbY, tileX, tileY, col) {
    if (hbX + 50 >= tileX && hbX <= tileX + TILE_SIZE &&
        hbY + 59 >= tileY && hbY <= tileY + TILE_SIZE) {
      const ix = Math.max(hbX, tileX);
      const iy = Math.max(hbY, tileY);
      const iw = Math.min(hbX + 50, tileX + TILE_SIZE) - ix;
      const ih = Math.min(hbY + 59, tileY + TILE_SIZE) - iy;
      if (hbX + 25 > tileX + TILE_SIZE / 2 && ih > iw) col.left = true;
      if (hbX + 25 < tileX + TILE_SIZE / 2 && ih > iw) col.right = true;
      if (hbY + 29.5 < tileY + TILE_SIZE / 2 && iw > ih && iw > 4) {
        col.top = true;
        col.topY = tileY;
      }
      if (hbY + 29.5 > tileY + TILE_SIZE / 2 && iw > ih && iw > 4) {
        col.bottom = true;
      }
    }
  }

  function checkCollisions(hbX, hbY) {
    const col = { left: false, right: false, top: false, bottom: false, topY: null };
    for (let k = 0; k < solidTiles.length; k++) {
      const t = solidTiles[k];
      if (t.x + TILE_SIZE < hbX - 1 || t.x > hbX + 51) continue;
      if (t.y + TILE_SIZE < hbY - 1 || t.y > hbY + 60) continue;
      checkTile(hbX, hbY, t.x, t.y, col);
    }
    return col;
  }

  function stepState(st, action) {
    const pressA = action === 'L' || action === 'LJ';
    const pressD = action === 'R' || action === 'RJ';
    const pressW = action === 'J' || action === 'LJ' || action === 'RJ';

    let x = st.x;
    let y = st.y;
    let vy = st.vy;
    let jumpPressedLastFrame = st.jumpPressedLastFrame;
    let newJumpPress = st.newJumpPress;
    let hoverjump = st.hoverjump;
    let wings = st.wings;
    let cross = st.cross;

    const col = checkCollisions(x + 25, y);

    if (pressA && x > -25 && !col.left) {
      x -= 4;
    }
    if (pressD && x + 45 < levelW * TILE_SIZE && !col.right) {
      x += 4;
    }

    const heroJumping = pressW;

    let nearestFloorHeight = -59;
    if (vy >= 0 && col.top) {
      nearestFloorHeight = SCREEN_HEIGHT - col.topY;
    }
    const distanceFromFloor = SCREEN_HEIGHT - nearestFloorHeight - (y + 59);
    if (distanceFromFloor > 0 && !(hoverjump && heroJumping)) {
      vy += 0.5;
    } else {
      vy = 0;
    }
    if (distanceFromFloor <= 0) {
      y = SCREEN_HEIGHT - nearestFloorHeight - 59;
    }

    if (hoverjump) {
      if (heroJumping && !newJumpPress) {
        newJumpPress = true;
      } else {
        newJumpPress = false;
      }
      if (newJumpPress) {
        vy = -4;
      }
    } else {
      if (heroJumping && !newJumpPress && distanceFromFloor <= 0 && !jumpPressedLastFrame) {
        newJumpPress = true;
      } else {
        newJumpPress = false;
      }
      if (newJumpPress) {
        y -= 1;
        vy = -10;
      }
    }

    if ((vy > 0 && col.top) || (vy < 0 && y <= -10) || (vy < 0 && col.bottom)) {
      vy = 0;
    }
    y += vy;

    // Wings pickup (col 82, row 13)
    if (!wings) {
      const tw = { left: false, right: false, top: false, bottom: false, topY: null };
      checkTile(x + 25, y, 82 * TILE_SIZE, 13 * TILE_SIZE, tw);
      if (tw.top || tw.bottom || tw.left || tw.right) {
        wings = true;
        hoverjump = true;
      }
    }

    // Golden Cross pickup (col 102, row 2)
    if (!cross) {
      const tc = { left: false, right: false, top: false, bottom: false, topY: null };
      checkTile(x + 25, y, 102 * TILE_SIZE, 2 * TILE_SIZE, tc);
      if (tc.top || tc.bottom || tc.left || tc.right) {
        cross = true;
      }
    }

    jumpPressedLastFrame = pressW;

    return {
      x,
      y,
      vy,
      jumpPressedLastFrame,
      newJumpPress,
      hoverjump,
      wings,
      cross,
      dead: y >= SCREEN_HEIGHT,
      done: x + 50 >= levelW * TILE_SIZE,
    };
  }

  return { stepState, goalX };
}

/**
 * Deterministic physics-aware / waypoint jump-timing planner:
 * - Phase 1 (!wings): BFS over exact kinematics to reach Wings (col 82, row 13)
 *   in minimal ticks using edge-triggered jumps (`R`, `RJ`).
 * - Phase 2 (wings && !cross): Waypoint hover-climb to Golden Cross (col 102, row 2),
 *   clearing the underside of ledge cols 102..103 row 3 cleanly.
 * - Phase 3 (wings && cross): Drop cleanly into exit tunnel (cols 104..107, rows 12..13)
 *   and run right to levelX + 50 >= 3456.
 */
function planTasActions(initialState) {
  const model = makePhysicsModel(initialState.levelGrid);
  const start = {
    x: initialState.hero.levelX,
    y: initialState.hero.levelY,
    vy: initialState.hero.velocityY,
    jumpPressedLastFrame: false,
    newJumpPress: false,
    hoverjump: initialState.hoverjump,
    wings: initialState.wingsCollected,
    cross: initialState.crossCollected,
    dead: false,
    done: false,
  };

  // --- Phase 1: Exact BFS from spawn to Wings (col 82, row 13) ---
  const nodes = [{ st: start, parent: -1, act: null, tick: 0 }];
  const visited = new Set();
  const stateKey = (s) =>
    `${s.x}|${s.y * 2}|${s.vy * 2}|${s.jumpPressedLastFrame ? 1 : 0}|${s.newJumpPress ? 1 : 0}`;
  visited.add(stateKey(start));

  let head = 0;
  let wingsNodeIdx = -1;
  const maxNodes = 250000;
  const phase1Actions = ['R', 'RJ', 'N'];

  while (head < nodes.length && head < maxNodes) {
    const cur = nodes[head];
    if (cur.st.wings) {
      wingsNodeIdx = head;
      break;
    }
    if (cur.tick >= CLEAR_TARGET.max_ticks - 180) {
      head++;
      continue;
    }
    for (let i = 0; i < phase1Actions.length; i++) {
      const act = phase1Actions[i];
      // Avoid redundant RJ while airborne or when jump cannot edge-trigger
      if (act === 'RJ' && cur.st.vy !== 0) continue;
      if (act === 'RJ' && cur.st.jumpPressedLastFrame) continue;
      const next = model.stepState(cur.st, act);
      if (next.dead) continue;
      // Don't overshoot past Wings column without collecting it
      if (!next.wings && next.x > 84 * TILE_SIZE) continue;
      const k = stateKey(next);
      if (visited.has(k)) continue;
      visited.add(k);
      nodes.push({ st: next, parent: head, act, tick: cur.tick + 1 });
    }
    head++;
  }

  if (wingsNodeIdx < 0) {
    throw new Error(`Phase 1 BFS failed to reach Wings (expanded ${head} nodes).`);
  }

  const actions = [];
  let ptr = wingsNodeIdx;
  while (nodes[ptr].parent !== -1) {
    actions.push(nodes[ptr].act);
    ptr = nodes[ptr].parent;
  }
  actions.reverse();

  // --- Phase 2 & 3: Physics-aware Wings hoverjump waypoint navigation ---
  let st = nodes[wingsNodeIdx].st;
  while (!st.done && !st.dead && actions.length < CLEAR_TARGET.max_ticks) {
    const hbLeft = st.x + 25;
    const hbRight = hbLeft + 50;
    const hbTop = st.y;
    const hbBottom = st.y + 59;
    let act = 'R';

    if (!st.cross) {
      // Golden Cross is at col 102, row 2 (x=3264..3296, y=64..96).
      // Ledge directly below is cols 102..103, row 3 (x=3264..3328, y=96..128).
      const crossLeft = 102 * TILE_SIZE; // 3264
      const crossTop = 2 * TILE_SIZE;    // 64

      if (hbRight < crossLeft - 8) {
        // Still left of the ledge: climb steadily with RJ until high enough to clear row 3
        act = hbBottom > 94 ? 'RJ' : 'R';
      } else if (hbBottom > 96) {
        // Close to ledge edge while still too low: hover straight up (J) to avoid wall collision
        act = 'J';
      } else if (hbTop > crossTop - 4) {
        act = 'RJ';
      } else {
        act = 'R';
      }
    } else {
      // Cross collected! If still above/on the ledge (cols 102..103, row 3), step left off it
      // so we free-fall straight down past row 3 to the ground floor (y=389), then run into
      // the exit tunnel (cols 104..107, rows 12..13, y=384..448).
      const ledgeLeft = 102 * TILE_SIZE;      // 3264
      const tunnelWallLeft = 104 * TILE_SIZE; // 3328
      if (hbBottom <= 102 && hbRight >= ledgeLeft) {
        act = 'L';
      } else if (hbTop < 380) {
        // Free-fall rapidly (+0.5/tick) while aligning just outside the tunnel entrance
        act = hbRight < tunnelWallLeft - 4 ? 'R' : 'N';
      } else {
        // Inside/at tunnel height: push right and hover only if dipping below floor line
        act = st.y > 389 || (st.y > 386 && st.vy > 2) ? 'RJ' : 'R';
      }
    }

    actions.push(act);
    st = model.stepState(st, act);
  }

  return actions;
}

function runAndVerify(agentId, seed, notes) {
  const t0 = Date.now();

  // Plan deterministically from initial state read out of adapter.js
  const probeEnv = createPlatformerEnv({ seed, tickRateHz: TICK_RATE_HZ, autoStart: true });
  const plannedActions = planTasActions(probeEnv.getState());
  const planMs = Date.now() - t0;

  // Run 1: execute planned actions inside unmodified adapter.js
  const env1 = createPlatformerEnv({ seed, tickRateHz: TICK_RATE_HZ, autoStart: true });
  let s1 = env1.getState();
  const executedActions = [];
  for (let i = 0; i < plannedActions.length && s1.tick < CLEAR_TARGET.max_ticks && !s1.done && !s1.solved; i++) {
    executedActions.push(plannedActions[i]);
    s1 = env1.step(plannedActions[i]);
  }
  const digest1 = env1.stateDigest();

  // Run 2: replay exact recorded actions inside fresh unmodified adapter.js
  const env2 = createPlatformerEnv({ seed, tickRateHz: TICK_RATE_HZ, autoStart: true });
  let s2 = env2.getState();
  for (let i = 0; i < executedActions.length; i++) {
    s2 = env2.step(executedActions[i]);
  }
  const digest2 = env2.stateDigest();
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));

  if (digest1 !== digest2) {
    throw new Error(`Determinism mismatch for ${agentId} (seed=${seed}): ${digest1} vs ${digest2}`);
  }
  if (s1.points !== s2.points || s1.tick !== s2.tick || s1.solved !== s2.solved) {
    throw new Error(`State mismatch for ${agentId} (seed=${seed}): points/tick/solved diverged on replay`);
  }

  const actionsSha = sha256Str(JSON.stringify(executedActions));
  const record = {
    schema_version: '1.0',
    game_id: UPSTREAM_GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: CLEAR_TARGET.level_id,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: executedActions,
    final_score: s1.points,
    frames_or_moves: s1.tick,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: digest1,
    agent_id: agentId,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    verified_double_run: true,
    notes,
    extra: {
      tas_adapter_id: GAME_ID,
      solved: s1.solved,
      clear_target: CLEAR_TARGET,
      demo_complete: s1.demoComplete,
      game_over: s1.gameOver,
      alive_end: s1.alive,
      first_death_tick: s1.firstDeathTick,
      wings_collected: s1.wingsCollected,
      wings_tick: s1.wingsTick,
      cross_collected: s1.crossCollected,
      cross_tick: s1.crossTick,
      hoverjump_unlocked: s1.hoverjump,
      final_x: Number(s1.hero.levelX.toFixed(2)),
      final_y: Number(s1.hero.levelY.toFixed(2)),
      max_x: Number(s1.maxX.toFixed(2)),
      goal_x: s1.goalX,
      progress_pct: s1.progressPct,
      rng_calls: s1.rngCalls,
      upstream_uses_math_random: env1.upstreamUsesMathRandom,
      rng_type: 'LCG_1664525_1013904223 (seeded stub; unused by upstream main.js)',
      planner_ms: planMs,
      actions_sha256: actionsSha,
      upstream_repo: 'https://github.com/ZeroDayArcade/HTML5_Platformer',
      assets_redistributed: false,
    },
  };

  const outPath = path.join(RUNS_DIR, `${GAME_ID}_${agentId}_seed${seed}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return { outPath, record, elapsedSec };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  fs.mkdirSync(ADAPTER_DIR, { recursive: true });

  const solver42 = runAndVerify(
    'physics_waypoint_tas',
    42,
    `Deterministic exact-kinematics BFS + Wings hoverjump waypoint TAS solver targeting ${CLEAR_TARGET.level_id} (seed=42, 60 Hz Node VM, reusing ext_js_html5_platformer/adapter.js read-only).`
  );

  const summary = {
    game_id: GAME_ID,
    base_game_id: UPSTREAM_GAME_ID,
    title: 'Platform Pillage (HTML5_Platformer) — Physics Waypoint TAS',
    upstream_repo: 'https://github.com/ZeroDayArcade/HTML5_Platformer',
    commit_sha: PINNED_SHA,
    upstream_license: 'MIT',
    level_id: CLEAR_TARGET.level_id,
    clear_target: CLEAR_TARGET,
    tick_rate_hz: TICK_RATE_HZ,
    seeds: [42],
    upstream_uses_math_random: false,
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    runs: [solver42].map(({ outPath, record, elapsedSec }) => ({
      name: `${record.agent_id}_seed${record.rng_seed}`,
      agent_id: record.agent_id,
      seed: record.rng_seed,
      replay_file: path.relative(ROOT, outPath),
      solved: record.extra.solved,
      final_score: record.final_score,
      demo_complete: record.extra.demo_complete,
      game_over: record.extra.game_over,
      alive_end: record.extra.alive_end,
      first_death_tick: record.extra.first_death_tick,
      wings_collected: record.extra.wings_collected,
      wings_tick: record.extra.wings_tick,
      cross_collected: record.extra.cross_collected,
      cross_tick: record.extra.cross_tick,
      hoverjump_unlocked: record.extra.hoverjump_unlocked,
      final_x: record.extra.final_x,
      final_y: record.extra.final_y,
      max_x: record.extra.max_x,
      goal_x: record.extra.goal_x,
      progress_pct: record.extra.progress_pct,
      frames_or_moves: record.frames_or_moves,
      rng_calls: record.extra.rng_calls,
      planner_ms: record.extra.planner_ms,
      actions_sha256: record.extra.actions_sha256,
      determinism_hash: record.determinism_hash,
      verified_double_run: record.verified_double_run,
      elapsed_sec: elapsedSec,
    })),
  };

  const summaryPath = path.join(ADAPTER_DIR, 'summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
