import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ATTACK_RANGE,
  COMMIT_SHA,
  DEFAULT_MAX_TICKS,
  DT,
  GAME_ID,
  TICK_RATE_HZ,
  TILE,
  cellToWorld,
  computeScore,
  createHeadlessWorld,
  findPath,
  hasLineOfSight,
  worldToCell,
} from "./adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_RUNS_DIR = path.join(__dirname, "runs");
fs.mkdirSync(OUT_RUNS_DIR, { recursive: true });

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function keysForMoveVec(world, camera, dx, dz, lookDx, lookDz, yawDeadzone = 0.06, attack = false, dash = false) {
  const len = Math.hypot(dx, dz);
  let out = "";

  // Steering toward look target
  if (lookDx !== 0 || lookDz !== 0) {
    const targetYaw = Math.atan2(-lookDx, -lookDz);
    const diff = normAngle(targetYaw - camera.rotation.y);
    if (diff > yawDeadzone) out += "L";
    else if (diff < -yawDeadzone) out += "R";
  }

  if (len > 1e-4) {
    // Player forward/right in YXZ rotation order (matches Three.js camera.getWorldDirection)
    const yaw = camera.rotation.y;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    const mx = dx / len;
    const mz = dz / len;
    const fwdDot = mx * fx + mz * fz;
    const rgtDot = mx * rx + mz * rz;

    if (fwdDot > 0.25) out += "W";
    else if (fwdDot < -0.25) out += "S";
    if (rgtDot > 0.25) out += "D";
    else if (rgtDot < -0.25) out += "A";
  }

  if (attack) out += "F";
  if (dash) out += "X";
  return out;
}

function generateBaselineNoop(seed, maxTicks) {
  const actions = new Array(maxTicks).fill("");
  return actions;
}

function generateBaselineGreedy(seed, maxTicks) {
  const { world, camera, input } = createHeadlessWorld(seed);
  const actions = [];
  let stuckTicks = 0;
  let lastX = world.player.position.x;
  let lastZ = world.player.position.z;
  let turnDir = "R";

  for (let i = 0; i < maxTicks; i++) {
    if (!world.player.alive) break;
    const p = world.player.position;
    const moved = Math.hypot(p.x - lastX, p.z - lastZ);
    if (moved < 0.02) stuckTicks++;
    else stuckTicks = 0;
    lastX = p.x;
    lastZ = p.z;

    if (stuckTicks > 18) {
      turnDir = ((i >> 6) & 1) === 0 ? "R" : "L";
    }
    const act = stuckTicks > 12 ? `W${turnDir}F` : "WF";
    actions.push(act);
    input.setAction(act);
    world.update(DT);
  }
  return actions;
}

function generateTasActions(seed, maxTicks, cfg) {
  const { world, camera, input } = createHeadlessWorld(seed);
  const actions = [];
  let cachedPath = [];
  let cachedGoalKey = "";
  let cachedFloor = -1;
  let repathCooldown = 0;
  let prevDashCmd = false;

  for (let i = 0; i < maxTicks; i++) {
    if (!world.player.alive) break;
    const p = world.player;
    const px = p.position.x;
    const pz = p.position.z;
    const grid = world.level.grid;
    const pCell = worldToCell(px, pz);

    if (world.floor !== cachedFloor) {
      cachedFloor = world.floor;
      cachedPath = [];
      cachedGoalKey = "";
      repathCooldown = 0;
    }

    // 1. Check incoming projectiles for dodge
    let dangerProj = null;
    let dangerProjDist = Infinity;
    for (const pr of world.projectiles) {
      if (!pr.alive) continue;
      const d = Math.hypot(pr.mesh.position.x - px, pr.mesh.position.z - pz);
      if (d < cfg.projDangerRadius && d < dangerProjDist) {
        dangerProj = pr;
        dangerProjDist = d;
      }
    }

    // 2. Find nearest alive enemy (and closest visible enemy)
    let nearestEnemy = null;
    let nearestEnemyDist = Infinity;
    let visibleEnemy = null;
    let visibleEnemyDist = Infinity;
    for (const e of world.enemies) {
      if (!e.alive) continue;
      const ex = e.mesh.position.x;
      const ez = e.mesh.position.z;
      const d = Math.hypot(ex - px, ez - pz);
      if (d < nearestEnemyDist) {
        nearestEnemy = e;
        nearestEnemyDist = d;
      }
      if (d < cfg.engageRadius && hasLineOfSight(grid, pCell, e.cell)) {
        if (d < visibleEnemyDist) {
          visibleEnemy = e;
          visibleEnemyDist = d;
        }
      }
    }

    // 3. Find valuable nearby pickup
    let bestPickup = null;
    let bestPickupScore = -Infinity;
    for (const pk of world.pickups) {
      if (!pk.alive) continue;
      const d = Math.hypot(pk.mesh.position.x - px, pk.mesh.position.z - pz);
      if (d > cfg.pickupRadius) continue;
      let val = 0;
      if (pk.kind === "health") val = p.hp < p.stats.maxHp * cfg.healHpFrac ? 120 : 0;
      else if (pk.kind === "attack") val = 100;
      else if (pk.kind === "armor") val = 85;
      else if (pk.kind === "maxhp") val = 95;
      else if (pk.kind === "gold") val = cfg.goldValue;
      const sc = val - d * 4;
      if (sc > bestPickupScore && sc > 0) {
        bestPickupScore = sc;
        bestPickup = pk;
      }
    }

    // 4. Decide high-level goal cell
    const stairsCell = world.level.stairs;
    const hpRatio = p.hp / p.stats.maxHp;
    const shouldFight =
      cfg.mode !== "rush" &&
      visibleEnemy &&
      (hpRatio > cfg.retreatHpFrac || visibleEnemyDist < 6.0) &&
      (cfg.mode === "hunter" || visibleEnemyDist < cfg.fightDist);

    const huntNearest =
      cfg.mode === "hunter" &&
      nearestEnemy &&
      hpRatio > cfg.retreatHpFrac &&
      (cfg.clearAll || world.enemies.length > cfg.minEnemiesToSkip);

    let goalCell = stairsCell;
    let goalKind = "stairs";
    if (bestPickup && bestPickupScore > 20) {
      goalCell = worldToCell(bestPickup.mesh.position.x, bestPickup.mesh.position.z);
      goalKind = "pickup";
    } else if (shouldFight) {
      goalCell = visibleEnemy.cell;
      goalKind = "enemy";
    } else if (huntNearest) {
      goalCell = nearestEnemy.cell;
      goalKind = "enemy";
    }

    const goalKey = `${goalKind}:${goalCell.x},${goalCell.y}`;
    repathCooldown--;
    if (goalKey !== cachedGoalKey || repathCooldown <= 0 || cachedPath.length === 0) {
      cachedGoalKey = goalKey;
      cachedPath = findPath(grid, pCell, goalCell);
      repathCooldown = goalKind === "enemy" ? 8 : 18;
    }

    // Remove reached waypoints
    while (cachedPath.length > 1) {
      const wp = cellToWorld(cachedPath[0]);
      if (Math.hypot(wp.x - px, wp.z - pz) < 2.2) cachedPath.shift();
      else break;
    }

    let moveDx = 0;
    let moveDz = 0;
    if (goalKind === "pickup" && bestPickup) {
      moveDx = bestPickup.mesh.position.x - px;
      moveDz = bestPickup.mesh.position.z - pz;
    } else if (cachedPath.length > 0) {
      const wpCell = cachedPath.length > 1 ? cachedPath[1] : cachedPath[0];
      const wp = cellToWorld(wpCell);
      moveDx = wp.x - px;
      moveDz = wp.z - pz;
    } else {
      const st = cellToWorld(stairsCell);
      moveDx = st.x - px;
      moveDz = st.z - pz;
    }

    let lookDx = moveDx;
    let lookDz = moveDz;
    let wantAttack = false;
    let wantDash = false;

    // Combat aim & kite
    if (visibleEnemy) {
      const ex = visibleEnemy.mesh.position.x;
      const ez = visibleEnemy.mesh.position.z;
      const edx = ex - px;
      const edz = ez - pz;
      const edist = Math.hypot(edx, edz);

      lookDx = edx;
      lookDz = edz;

      const targetYaw = Math.atan2(-edx, -edz);
      const angleDiff = Math.abs(normAngle(targetYaw - camera.rotation.y));
      if (edist <= ATTACK_RANGE + 0.15 && angleDiff < 0.72) {
        wantAttack = true;
      }

      if (shouldFight) {
        if (edist < cfg.kiteMinDist) {
          // Strafe back slightly while facing enemy
          moveDx = -edx * 0.7 - edz * 0.7;
          moveDz = -edz * 0.7 + edx * 0.7;
        } else if (edist < ATTACK_RANGE * 0.92 && angleDiff < 0.45) {
          // Hold comfortable melee range & circle-strafe
          const strafeSign = ((i >> 5) & 1) === 0 ? 1 : -1;
          moveDx = -edz * strafeSign;
          moveDz = edx * strafeSign;
        }
      }
    }

    // Dash logic (projectile dodge, melee escape, or speedrun corridor dash)
    if (p.dashCooldownRemaining <= 0 && !p.isDashing) {
      if (dangerProj && dangerProjDist < cfg.projDangerRadius) {
        // Dodge perpendicular to projectile
        const pdx = dangerProj.mesh.position.x - px;
        const pdz = dangerProj.mesh.position.z - pz;
        moveDx = -pdz;
        moveDz = pdx;
        wantDash = true;
      } else if (visibleEnemy && visibleEnemyDist < 3.1 && hpRatio < 0.55) {
        wantDash = true;
      } else if (cfg.corridorDash && goalKind === "stairs" && cachedPath.length >= 3 && Math.hypot(moveDx, moveDz) > 2.0) {
        wantDash = true;
      }
    }

    // Ensure rising edge for dash press
    const emitDash = wantDash && !prevDashCmd;
    prevDashCmd = wantDash;

    const act = keysForMoveVec(world, camera, moveDx, moveDz, lookDx, lookDz, 0.05, wantAttack, emitDash);
    actions.push(act);
    input.setAction(act);
    world.update(DT);
  }
  return actions;
}

function saveAndDoubleVerify(filename, meta, actions, maxTicks) {
  const outPath = path.join(OUT_RUNS_DIR, filename);
  const draft = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: meta.level_id,
    rng_seed: meta.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: 0,
    frames_or_moves: actions.length,
    metric_label: "composite_score (floor*1000 + kills*100 + gold)",
    higher_is_better: true,
    determinism_hash: "sha256:" + "0".repeat(64),
    agent_id: meta.agent_id,
    verified_at: new Date().toISOString().slice(0, 10),
    verified_double_run: false,
    notes: meta.notes,
    extra: {
      max_ticks: maxTicks,
      ...(meta.extra ?? {}),
    },
  };
  fs.writeFileSync(outPath, JSON.stringify(draft));

  const adapterPath = path.join(__dirname, "adapter.mjs");
  const r1 = JSON.parse(execFileSync(process.execPath, [adapterPath, "--replay", outPath], { encoding: "utf8" }));
  const r2 = JSON.parse(execFileSync(process.execPath, [adapterPath, "--replay", outPath], { encoding: "utf8" }));

  const match =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.final_score === r2.final_score &&
    r1.floor === r2.floor &&
    r1.kills === r2.kills &&
    r1.gold === r2.gold &&
    r1.ticks_elapsed === r2.ticks_elapsed;

  if (!match) {
    throw new Error(`DOUBLE-RUN MISMATCH for ${filename}: ${JSON.stringify(r1)} vs ${JSON.stringify(r2)}`);
  }

  draft.actions = actions.slice(0, r1.ticks_elapsed);
  draft.frames_or_moves = r1.ticks_elapsed;
  draft.final_score = r1.final_score;
  draft.determinism_hash = r1.determinism_hash;
  draft.verified_double_run = true;
  draft.extra = {
    ...draft.extra,
    actions_sha256: r1.actions_sha256,
    floor: r1.floor,
    max_floor: r1.max_floor,
    kills: r1.kills,
    gold: r1.gold,
    hp: r1.hp,
    max_hp: r1.max_hp,
    attack: r1.attack,
    armor: r1.armor,
    level: r1.level,
    xp: r1.xp,
    alive: r1.alive,
    game_over: r1.game_over,
    budget_exceeded: r1.budget_exceeded,
    solved: false,
    is_cleared: false,
    endless_mode: true,
    duration_sec: r1.duration_sec,
    damage_taken: r1.damage_taken,
    dashes: r1.dashes,
    enemies_remaining: r1.enemies_remaining,
  };
  fs.writeFileSync(outPath, JSON.stringify(draft));
  return { filename, ...r1, verified_double_run: true };
}

const CANDIDATE_CFGS = [
  { name: "rush_dash", mode: "rush", engageRadius: 6, fightDist: 0, kiteMinDist: 2.5, pickupRadius: 8, healHpFrac: 0.7, goldValue: 20, retreatHpFrac: 0.0, projDangerRadius: 4.5, corridorDash: true, clearAll: false, minEnemiesToSkip: 99 },
  { name: "rush_safe", mode: "rush", engageRadius: 8, fightDist: 4.2, kiteMinDist: 2.5, pickupRadius: 10, healHpFrac: 0.85, goldValue: 35, retreatHpFrac: 0.15, projDangerRadius: 5.5, corridorDash: true, clearAll: false, minEnemiesToSkip: 99 },
  { name: "balanced_d5", mode: "balanced", engageRadius: 14, fightDist: 8, kiteMinDist: 2.8, pickupRadius: 14, healHpFrac: 0.85, goldValue: 35, retreatHpFrac: 0.25, projDangerRadius: 5.0, corridorDash: true, clearAll: false, minEnemiesToSkip: 99 },
  { name: "balanced_d12", mode: "balanced", engageRadius: 18, fightDist: 12, kiteMinDist: 3.0, pickupRadius: 16, healHpFrac: 0.9, goldValue: 40, retreatHpFrac: 0.25, projDangerRadius: 5.0, corridorDash: true, clearAll: false, minEnemiesToSkip: 99 },
  { name: "hunter_all", mode: "hunter", engageRadius: 24, fightDist: 20, kiteMinDist: 2.8, pickupRadius: 18, healHpFrac: 0.9, goldValue: 40, retreatHpFrac: 0.2, projDangerRadius: 5.0, corridorDash: true, clearAll: true, minEnemiesToSkip: 0 },
  { name: "hunter_skip2", mode: "hunter", engageRadius: 22, fightDist: 18, kiteMinDist: 3.0, pickupRadius: 18, healHpFrac: 0.85, goldValue: 40, retreatHpFrac: 0.25, projDangerRadius: 5.5, corridorDash: true, clearAll: false, minEnemiesToSkip: 2 },
  { name: "hunter_aggressive", mode: "hunter", engageRadius: 26, fightDist: 24, kiteMinDist: 2.2, pickupRadius: 20, healHpFrac: 0.8, goldValue: 30, retreatHpFrac: 0.1, projDangerRadius: 4.5, corridorDash: true, clearAll: true, minEnemiesToSkip: 0 },
  { name: "balanced_no_dash_corr", mode: "balanced", engageRadius: 16, fightDist: 10, kiteMinDist: 2.8, pickupRadius: 16, healHpFrac: 0.85, goldValue: 35, retreatHpFrac: 0.25, projDangerRadius: 5.0, corridorDash: false, clearAll: false, minEnemiesToSkip: 99 },
];

function quickEval(seed, maxTicks, actions) {
  const { world, input } = createHeadlessWorld(seed);
  for (let i = 0; i < actions.length; i++) {
    if (!world.player.alive) break;
    input.setAction(actions[i]);
    world.update(DT);
  }
  return {
    score: computeScore(world),
    floor: world.floor,
    kills: world.player.kills,
    gold: world.player.gold,
    hp: Math.round(world.player.hp),
    alive: world.player.alive,
    ticks: actions.length,
  };
}

const SEEDS = [42, 99];
const MAX_TICKS = DEFAULT_MAX_TICKS; // 7200 = 120s @ 60Hz
const LEVEL_ID = "endless_120s";
const summary = [];

for (const seed of SEEDS) {
  console.log(`\n=== Seed ${seed} ===`);
  const noopActs = generateBaselineNoop(seed, MAX_TICKS);
  const noopRes = saveAndDoubleVerify(
    `ext_js_voxel_dungeon_${LEVEL_ID}_baseline_noop_seed${seed}.json`,
    {
      level_id: LEVEL_ID,
      seed,
      agent_id: "baseline_noop",
      notes: "Passive no-op baseline (stands idle until death or 120s budget).",
    },
    noopActs,
    MAX_TICKS
  );
  console.log(`baseline_noop: score=${noopRes.final_score} floor=${noopRes.floor} kills=${noopRes.kills} gold=${noopRes.gold} alive=${noopRes.alive} ticks=${noopRes.ticks_elapsed}`);

  const greedyActs = generateBaselineGreedy(seed, MAX_TICKS);
  const greedyRes = saveAndDoubleVerify(
    `ext_js_voxel_dungeon_${LEVEL_ID}_baseline_greedy_seed${seed}.json`,
    {
      level_id: LEVEL_ID,
      seed,
      agent_id: "baseline_greedy_forward",
      notes: "Naive forward+attack baseline (no A*, no dodging, no pickup seeking).",
    },
    greedyActs,
    MAX_TICKS
  );
  console.log(`baseline_greedy: score=${greedyRes.final_score} floor=${greedyRes.floor} kills=${greedyRes.kills} gold=${greedyRes.gold} alive=${greedyRes.alive} ticks=${greedyRes.ticks_elapsed}`);

  // Search TAS configs
  let bestCfg = null;
  let bestActs = null;
  let bestEval = null;
  const searchLog = [];
  for (const cfg of CANDIDATE_CFGS) {
    const acts = generateTasActions(seed, MAX_TICKS, cfg);
    const ev = quickEval(seed, MAX_TICKS, acts);
    searchLog.push({ cfg: cfg.name, ...ev });
    console.log(`  cand ${cfg.name}: score=${ev.score} floor=${ev.floor} kills=${ev.kills} gold=${ev.gold} hp=${ev.hp} alive=${ev.alive}`);
    if (!bestEval || ev.score > bestEval.score) {
      bestEval = ev;
      bestCfg = cfg;
      bestActs = acts;
    }
  }

  const tasRes = saveAndDoubleVerify(
    `ext_js_voxel_dungeon_${LEVEL_ID}_tas_astar_combat_seed${seed}.json`,
    {
      level_id: LEVEL_ID,
      seed,
      agent_id: `tas_astar_${bestCfg.name}`,
      notes: `A* pathfinding + LoS melee cone combat + projectile dash-dodge + pickup steering TAS (best config: ${bestCfg.name}).`,
      extra: { tas_config: bestCfg },
    },
    bestActs,
    MAX_TICKS
  );
  console.log(`BEST TAS (${bestCfg.name}): score=${tasRes.final_score} floor=${tasRes.floor} kills=${tasRes.kills} gold=${tasRes.gold} lvl=${tasRes.level} hp=${tasRes.hp}/${tasRes.max_hp} alive=${tasRes.alive} ticks=${tasRes.ticks_elapsed} hash=${tasRes.determinism_hash.slice(0, 22)}...`);

  summary.push({
    seed,
    level_id: LEVEL_ID,
    max_ticks: MAX_TICKS,
    baseline_noop: noopRes,
    baseline_greedy: greedyRes,
    tas_best_cfg: bestCfg.name,
    tas: tasRes,
    search_log: searchLog,
  });
}

fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2));
console.log("\nDONE! Summary written to summary.json");
