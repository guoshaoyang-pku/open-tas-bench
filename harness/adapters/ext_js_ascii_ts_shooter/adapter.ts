#!/usr/bin/env node
/**
 * Deterministic headless Node CLI adapter & TAS optimizer for
 * battle-slug/ascii-typescript-shooter ("glyph", MIT, commit 02f09878).
 *
 * Drives src/core/sim/state.ts directly at fixed 60 Hz with zero game-rule edits.
 * Uses pure legitimate TickIntents (toggleImmortal is strictly always 0).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
function getArg(name: string, def?: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
  return def;
}
function hasFlag(name: string): boolean {
  return args.includes(name);
}

const REPO_DIR = getArg("--repo", "/tmp/open-tas-ext-batch40/battle-slug__ascii-typescript-shooter")!;
const LEVEL_NAME = getArg("--level", "stress-arena")!;
const SEED = Number(getArg("--seed", "42"));
const POLICY = getArg("--policy", "tas")!;
const MAX_TICKS = Number(getArg("--max-ticks", "3600"));
const OUT_PATH = getArg("--out");
const DO_OPTIMIZE = hasFlag("--optimize");
const DO_VERIFY = hasFlag("--verify");
const COMMIT_SHA = "02f09878875f7df8619d87a7d9fff31a4c6d5eb6";

const imp = (rel: string) => import(pathToFileURL(path.join(REPO_DIR, rel)).href);

const { parseLevel } = await imp("src/core/level/format.ts");
const { createSim, stepSim, encodeSim } = await imp("src/core/sim/state.ts");
const { BAM_TURN } = await imp("src/core/math/angle.ts");
const { lineOfSight, LOS_SLOTS, LOS_X0, LOS_Y0, LOS_Z0, LOS_X1, LOS_Y1, LOS_Z1 } = await imp("src/core/sim/los.ts");
const losBuf = new Float64Array(LOS_SLOTS);
const {
  TICK_HZ,
  EYE_HEIGHT,
  CREATURE_EYE_HEIGHT,
  BOMB_AMMO,
  BOMB_RADIUS,
  LAUNCHER_AMMO,
  LAUNCHER_SPEED,
  RIFLE_AMMO,
  MAX_PROJECTILES,
} = await imp("src/core/tuning.ts");

const levelText = fs.readFileSync(path.join(REPO_DIR, "levels", `${LEVEL_NAME}.txt`), "utf8");
const parsed = parseLevel(levelText);
if (!parsed.ok) {
  console.error("Failed to parse level:", parsed.errors);
  process.exit(1);
}
const LEVEL = parsed.level;

type ActionTuple = [number, number, number, 0 | 1, 0 | 1, 0 | 1 | 2 | 3 | 4];

function tupleToIntent(t: ActionTuple) {
  return {
    move: t[0] as -1 | 0 | 1,
    strafe: t[1],
    turnBam: t[2],
    fire: t[3],
    use: t[4],
    weapon: t[5],
    toggleImmortal: 0 as const,
  };
}

function yawToPoint(dx: number, dy: number): number {
  const rad = Math.atan2(dy, dx);
  let y = Math.round((rad / (2 * Math.PI)) * BAM_TURN);
  y = ((y % BAM_TURN) + BAM_TURN) % BAM_TURN;
  return y >>> 0;
}

function signedBamDelta(fromYaw: number, toYaw: number): number {
  return (toYaw - fromYaw) | 0;
}

function sha256Hex(buf: Uint8Array | string): string {
  return "sha256:" + crypto.createHash("sha256").update(buf).digest("hex");
}

function hasLos(sim: any, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): boolean {
  losBuf[LOS_X0] = x1;
  losBuf[LOS_Y0] = y1;
  losBuf[LOS_Z0] = z1;
  losBuf[LOS_X1] = x2;
  losBuf[LOS_Y1] = y2;
  losBuf[LOS_Z1] = z2;
  return lineOfSight(sim.world.grid, losBuf);
}

function countAlive(sim: any): number {
  let c = 0;
  for (let i = 0; i < sim.act.n; i++) {
    if (sim.act.cHealth[i] > 0) c++;
  }
  return c;
}

interface TasParams {
  priority: "nearest" | "lowest_hp" | "gunner_first" | "spitter_first" | "cluster";
  useBomb: boolean;
  minBombKills: number;
  bombRadiusPad: number;
  useLauncherFinish: boolean;
  launcherMaxDist: number;
  launcherMaxAlive: number;
  useLauncherMid: boolean;
  moveMode: "stand_fire" | "charge" | "herd_center" | "kite";
  kiteDist: number;
  dodgeWeight: number;
  dodgeRadius: number;
  preferStrafe: number;
  initialChargeTicks: number;
}

const DEFAULT_TAS_PARAMS: TasParams = {
  priority: "cluster",
  useBomb: true,
  minBombKills: 2,
  bombRadiusPad: -0.25,
  useLauncherFinish: true,
  launcherMaxDist: 10.0,
  launcherMaxAlive: 2,
  useLauncherMid: false,
  moveMode: "herd_center",
  kiteDist: 3.5,
  dodgeWeight: 1.5,
  dodgeRadius: 2.5,
  preferStrafe: 0,
  initialChargeTicks: 0,
};

function desiredMoveToWorldDir(
  yaw: number,
  vx: number,
  vy: number
): { move: -1 | 0 | 1; strafe: number } {
  const len = Math.hypot(vx, vy);
  if (len < 1e-4) return { move: 0, strafe: 0 };
  const rad = (yaw / BAM_TURN) * 2 * Math.PI;
  const fx = Math.cos(rad);
  const fy = Math.sin(rad);
  const rx = -fy;
  const ry = fx;
  const fwdDot = (vx * fx + vy * fy) / len;
  const rightDot = (vx * rx + vy * ry) / len;

  const move: -1 | 0 | 1 = fwdDot > 0.35 ? 1 : fwdDot < -0.35 ? -1 : 0;
  let strafe = Math.round(rightDot * 8) / 8;
  if (strafe > 1) strafe = 1;
  if (strafe < -1) strafe = -1;
  if (Math.abs(rightDot) < 0.25) strafe = 0;
  return { move, strafe };
}

function chooseBaselineAction(sim: any): ActionTuple {
  const pl = sim.player;
  const act = sim.act;
  const px = pl.body.x;
  const py = pl.body.y;
  const pz = pl.body.z + EYE_HEIGHT;

  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < act.n; i++) {
    if (act.cHealth[i] <= 0) continue;
    const d = Math.hypot(act.cBody[i].x - px, act.cBody[i].y - py);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return [0, 0, 0, 0, 0, 0];

  const tx = act.cBody[bestIdx].x;
  const ty = act.cBody[bestIdx].y;
  const tz = act.cBody[bestIdx].z + CREATURE_EYE_HEIGHT;
  const canSee = hasLos(sim, px, py, pz, tx, ty, tz);
  const targetYaw = yawToPoint(tx - px, ty - py);
  const turnBam = signedBamDelta(pl.yaw, targetYaw);
  const weapon: 0 | 1 | 2 | 3 | 4 = act.weapon !== 1 ? 1 : 0;
  const fire: 0 | 1 = canSee && act.ammo >= RIFLE_AMMO ? 1 : 0;
  const move: -1 | 0 | 1 = canSee ? 0 : 1;
  return [move, 0, turnBam, fire, 0, weapon];
}

function evaluateBombTarget(sim: any, radius: number): { idx: number; kills: number; dist: number } {
  const act = sim.act;
  const px = sim.player.body.x;
  const py = sim.player.body.y;
  const pz = sim.player.body.z + EYE_HEIGHT;

  let bestIdx = -1;
  let bestKills = 0;
  let bestDist = Infinity;

  for (let i = 0; i < act.n; i++) {
    if (act.cHealth[i] <= 0) continue;
    const tx = act.cBody[i].x;
    const ty = act.cBody[i].y;
    const tz = act.cBody[i].z + CREATURE_EYE_HEIGHT;
    const d = Math.hypot(tx - px, ty - py);
    if (d > 14) continue;
    if (!hasLos(sim, px, py, pz, tx, ty, tz)) continue;

    let kills = 0;
    for (let j = 0; j < act.n; j++) {
      if (act.cHealth[j] <= 0) continue;
      const dj = Math.hypot(act.cBody[j].x - tx, act.cBody[j].y - ty);
      if (dj <= radius) kills++;
    }
    if (kills > bestKills || (kills === bestKills && d < bestDist)) {
      bestKills = kills;
      bestIdx = i;
      bestDist = d;
    }
  }
  return { idx: bestIdx, kills: bestKills, dist: bestDist };
}

function chooseTasAction(sim: any, p: TasParams): ActionTuple {
  const pl = sim.player;
  const act = sim.act;
  const px = pl.body.x;
  const py = pl.body.y;
  const pz = pl.body.z + EYE_HEIGHT;

  const alive: number[] = [];
  for (let i = 0; i < act.n; i++) {
    if (act.cHealth[i] > 0) alive.push(i);
  }
  if (alive.length === 0) return [0, 0, 0, 0, 0, 0];

  let chosenIdx = -1;
  let desiredWeapon: 1 | 2 | 3 | 4 = 1;
  let fire: 0 | 1 = 0;
  const canFireNow = act.fireCooldown <= 1;

  if (p.useBomb && act.ammo >= BOMB_AMMO && canFireNow) {
    const b = evaluateBombTarget(sim, BOMB_RADIUS + p.bombRadiusPad);
    if (b.idx >= 0 && b.kills >= p.minBombKills) {
      chosenIdx = b.idx;
      desiredWeapon = 4;
      fire = 1;
    }
  }

  if (chosenIdx < 0) {
    let bestScore = -Infinity;
    for (const i of alive) {
      const tx = act.cBody[i].x;
      const ty = act.cBody[i].y;
      const tz = act.cBody[i].z + CREATURE_EYE_HEIGHT;
      const d = Math.hypot(tx - px, ty - py);
      const vis = hasLos(sim, px, py, pz, tx, ty, tz);
      const visBonus = vis ? 1000 : 0;
      const hp = act.cHealth[i];
      const sp = act.cSpecies[i];
      let sc = visBonus;
      if (p.priority === "nearest") {
        sc -= d;
      } else if (p.priority === "lowest_hp") {
        sc += (100 - hp) * 2 - d * 0.5;
      } else if (p.priority === "gunner_first") {
        sc += (sp === 0 ? 100 : 0) - d;
      } else if (p.priority === "spitter_first") {
        sc += (sp === 1 ? 100 : 0) - d;
      } else if (p.priority === "cluster") {
        let near = 0;
        for (const j of alive) {
          if (Math.hypot(act.cBody[j].x - tx, act.cBody[j].y - ty) <= 4.5) near++;
        }
        sc += near * 20 - d;
      }
      if (sc > bestScore) {
        bestScore = sc;
        chosenIdx = i;
      }
    }
    const tx = act.cBody[chosenIdx].x;
    const ty = act.cBody[chosenIdx].y;
    const tz = act.cBody[chosenIdx].z + CREATURE_EYE_HEIGHT;
    const d = Math.hypot(tx - px, ty - py);
    const vis = hasLos(sim, px, py, pz, tx, ty, tz);

    if (vis) {
      fire = 1;
      const hp = act.cHealth[chosenIdx];
      if (
        p.useLauncherFinish &&
        act.ammo >= LAUNCHER_AMMO &&
        alive.length <= p.launcherMaxAlive &&
        hp >= 15 &&
        d <= p.launcherMaxDist
      ) {
        const rifleTicks = (Math.ceil(hp / 5) - 1) * 6;
        const launchTicks = Math.ceil(d / LAUNCHER_SPEED);
        if (launchTicks <= rifleTicks) {
          desiredWeapon = 2;
        }
      } else if (
        p.useLauncherMid &&
        act.ammo >= LAUNCHER_AMMO &&
        hp >= 25 &&
        d <= 6
      ) {
        desiredWeapon = 2;
      } else if (act.ammo >= RIFLE_AMMO) {
        desiredWeapon = 1;
      } else {
        desiredWeapon = 3;
      }
    }
  }

  const tx = act.cBody[chosenIdx].x;
  const ty = act.cBody[chosenIdx].y;
  const targetYaw = yawToPoint(tx - px, ty - py);
  const turnBam = signedBamDelta(pl.yaw, targetYaw);

  let vx = 0;
  let vy = 0;

  if (sim.tick < p.initialChargeTicks) {
    vx = 16 - px;
    vy = 18 - py;
  } else if (p.moveMode === "herd_center") {
    let cx = 0;
    let cy = 0;
    for (const i of alive) {
      cx += act.cBody[i].x;
      cy += act.cBody[i].y;
    }
    cx /= alive.length;
    cy /= alive.length;
    const dc = Math.hypot(cx - px, cy - py);
    if (dc > p.kiteDist) {
      vx += (cx - px) / dc;
      vy += (cy - py) / dc;
    } else if (dc < p.kiteDist * 0.6 && dc > 0.1) {
      vx -= (cx - px) / dc;
      vy -= (cy - py) / dc;
    }
  } else if (p.moveMode === "charge") {
    const dc = Math.hypot(tx - px, ty - py);
    if (dc > 1.5) {
      vx += (tx - px) / dc;
      vy += (ty - py) / dc;
    }
  } else if (p.moveMode === "kite") {
    const dc = Math.hypot(tx - px, ty - py);
    if (dc < p.kiteDist && dc > 0.1) {
      vx -= (tx - px) / dc;
      vy -= (ty - py) / dc;
    } else if (dc > p.kiteDist + 2) {
      vx += (tx - px) / dc;
      vy += (ty - py) / dc;
    }
    if (p.preferStrafe !== 0 && dc > 0.1) {
      vx += (-((ty - py) / dc) * p.preferStrafe) * 0.6;
      vy += (((tx - px) / dc) * p.preferStrafe) * 0.6;
    }
  }

  if (p.dodgeWeight > 0) {
    for (let s = 0; s < MAX_PROJECTILES; s++) {
      if (!act.pAlive[s] || act.pFromPlayer[s]) continue;
      const rx = px - act.pX[s];
      const ry = py - act.pY[s];
      const d = Math.hypot(rx, ry);
      if (d > p.dodgeRadius || d < 0.05) continue;
      const pvx = act.pVX[s];
      const pvy = act.pVY[s];
      const pv = Math.hypot(pvx, pvy);
      if (pv < 1e-4) continue;
      const dot = rx * pvx + ry * pvy;
      if (dot <= 0) continue;
      const cross = (rx * pvy - ry * pvx) / pv;
      if (Math.abs(cross) < 0.75) {
        const sign = cross >= 0 ? -1 : 1;
        const w = (p.dodgeWeight * (p.dodgeRadius - d)) / p.dodgeRadius;
        vx += (-pvy / pv) * sign * w;
        vy += (pvx / pv) * sign * w;
      }
    }
  }

  const mv = desiredMoveToWorldDir(targetYaw, vx, vy);
  const weaponSel: 0 | 1 | 2 | 3 | 4 = act.weapon !== desiredWeapon ? desiredWeapon : 0;
  return [mv.move, mv.strafe, turnBam, fire, 0, weaponSel];
}

function runSimulation(policy: "baseline" | "tas", params: TasParams, seed: number, maxTicks: number) {
  const sim = createSim(LEVEL, seed);
  const actions: ActionTuple[] = [];
  const totalCreatures = sim.act.n;
  let cleared = false;
  let died = false;
  let minHealth = sim.act.health;
  let bombThrows = 0;
  let launcherShots = 0;
  let rifleShots = 0;
  let fistStrikes = 0;
  let totalHitsTaken = 0;
  let totalDamageTaken = 0;

  for (let t = 0; t < maxTicks; t++) {
    const a = policy === "baseline" ? chooseBaselineAction(sim) : chooseTasAction(sim, params);
    actions.push(a);
    stepSim(sim, tupleToIntent(a));

    if (sim.act.shotWeapon === 1) rifleShots++;
    else if (sim.act.shotWeapon === 2) launcherShots++;
    else if (sim.act.shotWeapon === 4) bombThrows++;
    else if (sim.act.struck === 1) fistStrikes++;

    totalHitsTaken += sim.act.hurtN;
    totalDamageTaken += sim.act.hurtDamage;
    if (sim.act.health < minHealth) minHealth = sim.act.health;

    if (sim.act.health <= 0) {
      died = true;
      break;
    }
    if (countAlive(sim) === 0) {
      cleared = true;
      break;
    }
  }

  const kills = totalCreatures - countAlive(sim);
  const stateHash = sha256Hex(encodeSim(sim));
  const actionsHash = sha256Hex(JSON.stringify(actions));

  return {
    cleared,
    died,
    ticks: sim.tick,
    time_s: Number((sim.tick / TICK_HZ).toFixed(4)),
    kills,
    totalCreatures,
    health: sim.act.health,
    minHealth,
    armor: sim.act.armor,
    ammo: sim.act.ammo,
    bombThrows,
    launcherShots,
    rifleShots,
    fistStrikes,
    totalHitsTaken,
    totalDamageTaken,
    determinism_hash: stateHash,
    actions_sha256: actionsHash,
    actions,
  };
}

function replayAndVerify(actions: ActionTuple[], seed: number) {
  const sim = createSim(LEVEL, seed);
  let died = false;
  for (let i = 0; i < actions.length; i++) {
    stepSim(sim, tupleToIntent(actions[i]!));
    if (sim.act.health <= 0) died = true;
  }
  const kills = sim.act.n - countAlive(sim);
  return {
    ticks: sim.tick,
    kills,
    cleared: kills === sim.act.n && !died,
    died,
    health: sim.act.health,
    armor: sim.act.armor,
    ammo: sim.act.ammo,
    determinism_hash: sha256Hex(encodeSim(sim)),
    actions_sha256: sha256Hex(JSON.stringify(actions)),
  };
}

function optimizeTas(seed: number) {
  const priorities: TasParams["priority"][] = ["nearest", "lowest_hp", "gunner_first", "spitter_first", "cluster"];
  const moveModes: TasParams["moveMode"][] = ["stand_fire", "charge", "herd_center", "kite"];
  const minBombs = [2, 3];
  const chargeTicksList = [0, 20, 40, 60, 80, 100, 120, 150];
  const bombPads = [-0.5, -0.25, 0.0];
  const dodgeWeights = [0, 1.0, 2.5];

  let evals = 0;
  let bestParams: TasParams = { ...DEFAULT_TAS_PARAMS };
  let best = runSimulation("tas", bestParams, seed, MAX_TICKS);
  evals++;

  const isBetter = (cand: ReturnType<typeof runSimulation>, cur: ReturnType<typeof runSimulation>) => {
    if (cand.cleared !== cur.cleared) return cand.cleared;
    if (cand.died !== cur.died) return !cand.died;
    if (cand.kills !== cur.kills) return cand.kills > cur.kills;
    if (cand.ticks !== cur.ticks) return cand.ticks < cur.ticks;
    return cand.health > cur.health;
  };

  for (const priority of priorities) {
    for (const moveMode of moveModes) {
      for (const minBombKills of minBombs) {
        for (const initialChargeTicks of chargeTicksList) {
          const p: TasParams = {
            ...DEFAULT_TAS_PARAMS,
            priority,
            moveMode,
            useBomb: true,
            minBombKills,
            initialChargeTicks,
            dodgeWeight: moveMode === "stand_fire" ? 0 : 1.5,
          };
          const r = runSimulation("tas", p, seed, MAX_TICKS);
          evals++;
          if (isBetter(r, best)) {
            best = r;
            bestParams = p;
          }
        }
      }
    }
  }

  for (const priority of priorities) {
    for (const moveMode of moveModes) {
      const p: TasParams = {
        ...DEFAULT_TAS_PARAMS,
        priority,
        moveMode,
        useBomb: false,
        useLauncherFinish: true,
        launcherMaxAlive: 2,
      };
      const r = runSimulation("tas", p, seed, MAX_TICKS);
      evals++;
      if (isBetter(r, best)) {
        best = r;
        bestParams = p;
      }
    }
  }

  for (const bombRadiusPad of bombPads) {
    for (const dodgeWeight of dodgeWeights) {
      for (const launcherMaxAlive of [0, 1, 2, 3]) {
        for (const kiteDist of [1.5, 2.5, 3.5, 5.0]) {
          const p: TasParams = {
            ...bestParams,
            bombRadiusPad,
            dodgeWeight,
            useLauncherFinish: launcherMaxAlive > 0,
            launcherMaxAlive,
            kiteDist,
          };
          const r = runSimulation("tas", p, seed, MAX_TICKS);
          evals++;
          if (isBetter(r, best)) {
            best = r;
            bestParams = p;
          }
        }
      }
    }
  }

  const baseCt = bestParams.initialChargeTicks;
  for (let ct = Math.max(0, baseCt - 25); ct <= baseCt + 40; ct += 2) {
    for (const minBombKills of [2, 3, 4]) {
      for (const useLauncherMid of [false, true]) {
        const p: TasParams = { ...bestParams, initialChargeTicks: ct, minBombKills, useLauncherMid };
        const r = runSimulation("tas", p, seed, MAX_TICKS);
        evals++;
        if (isBetter(r, best)) {
          best = r;
          bestParams = p;
        }
      }
    }
  }

  return { bestParams, best, evals };
}

const baseRes = runSimulation("baseline", DEFAULT_TAS_PARAMS, SEED, MAX_TICKS);
let finalRes = baseRes;
let bestParams: TasParams | undefined;
let searchEvals = 0;

if (POLICY === "tas") {
  if (DO_OPTIMIZE) {
    const opt = optimizeTas(SEED);
    finalRes = opt.best;
    bestParams = opt.bestParams;
    searchEvals = opt.evals;
  } else {
    finalRes = runSimulation("tas", DEFAULT_TAS_PARAMS, SEED, MAX_TICKS);
    bestParams = DEFAULT_TAS_PARAMS;
  }
}

let verifiedDoubleRun = false;
if (DO_VERIFY || OUT_PATH) {
  const v1 = replayAndVerify(finalRes.actions, SEED);
  const v2 = replayAndVerify(finalRes.actions, SEED);
  if (
    v1.determinism_hash !== v2.determinism_hash ||
    v1.actions_sha256 !== v2.actions_sha256 ||
    v1.ticks !== v2.ticks ||
    v1.kills !== v2.kills ||
    v1.health !== v2.health ||
    v1.determinism_hash !== finalRes.determinism_hash
  ) {
    console.error("DOUBLE-RUN VERIFICATION FAILED!", { v1, v2, orig: finalRes.determinism_hash });
    process.exit(2);
  }
  verifiedDoubleRun = true;
}

const submission = {
  schema_version: "1.0",
  game_id: "ext_js_ascii_ts_shooter",
  commit_sha: COMMIT_SHA,
  level_id: LEVEL_NAME,
  rng_seed: SEED,
  tick_rate_hz: TICK_HZ,
  actions: finalRes.actions,
  final_score: finalRes.cleared ? finalRes.time_s : Number((MAX_TICKS / TICK_HZ).toFixed(4)),
  frames_or_moves: finalRes.ticks,
  metric_label: "clear_time_s",
  higher_is_better: false,
  determinism_hash: finalRes.determinism_hash,
  agent_id: POLICY === "baseline" ? "baseline_rifle_stand" : "tas_combo_bomb_rifle_v1",
  verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  verified_double_run: verifiedDoubleRun,
  extra: {
    policy: POLICY,
    cleared: finalRes.cleared,
    died: finalRes.died,
    kills: finalRes.kills,
    total_creatures: finalRes.totalCreatures,
    clear_ticks: finalRes.ticks,
    clear_time_s: finalRes.time_s,
    health: finalRes.health,
    min_health: finalRes.minHealth,
    armor: finalRes.armor,
    ammo_remaining: finalRes.ammo,
    bomb_throws: finalRes.bombThrows,
    launcher_shots: finalRes.launcherShots,
    rifle_shots: finalRes.rifleShots,
    fist_strikes: finalRes.fistStrikes,
    hits_taken: finalRes.totalHitsTaken,
    damage_taken: finalRes.totalDamageTaken,
    baseline_ticks: baseRes.ticks,
    baseline_time_s: baseRes.time_s,
    delta_ticks_vs_baseline: finalRes.ticks - baseRes.ticks,
    delta_time_s_vs_baseline: Number((finalRes.time_s - baseRes.time_s).toFixed(4)),
    actions_sha256: finalRes.actions_sha256,
    search_evals: searchEvals,
    ...(bestParams ? { best_params: bestParams } : {}),
  },
};

if (OUT_PATH) {
  fs.writeFileSync(OUT_PATH, JSON.stringify(submission));
}

console.log(
  JSON.stringify(
    {
      policy: POLICY,
      level: LEVEL_NAME,
      seed: SEED,
      cleared: finalRes.cleared,
      died: finalRes.died,
      kills: `${finalRes.kills}/${finalRes.totalCreatures}`,
      ticks: finalRes.ticks,
      time_s: finalRes.time_s,
      delta_ticks_vs_baseline: finalRes.ticks - baseRes.ticks,
      health: finalRes.health,
      minHealth: finalRes.minHealth,
      armor: finalRes.armor,
      ammo: finalRes.ammo,
      bombThrows: finalRes.bombThrows,
      launcherShots: finalRes.launcherShots,
      rifleShots: finalRes.rifleShots,
      hitsTaken: finalRes.totalHitsTaken,
      damageTaken: finalRes.totalDamageTaken,
      verified_double_run: verifiedDoubleRun,
      determinism_hash: finalRes.determinism_hash,
      actions_sha256: finalRes.actions_sha256,
      search_evals: searchEvals,
      best_params: bestParams,
    },
    null,
    2
  )
);
