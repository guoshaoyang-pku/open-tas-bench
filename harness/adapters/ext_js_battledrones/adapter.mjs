#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  TICK_RATE,
  UNITS,
  BUILDINGS,
  POWERS,
  setupWorld,
  step,
  worldHash,
  createAiState,
  tickAi,
  placementBlocker,
  isResource,
  tileIndex,
  buildingCenter,
  hqOf,
  dist,
  inBounds,
  nearestDropOff,
} from "./core.mjs";

const GAME_ID = "ext_js_battledrones";
const COMMIT_SHA = "ca4f13b3";
const MAP_ID = "riverlands";
const MAX_TICKS = 12000;
const OPENER_BLUE = "industry";
const OPENER_RED = "industry";
const RED_STRATEGY = "balanced";
const RED_DIFFICULTY = "normal";
const RED_SEED_MASK = 0x9e3779b9;

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function getRedSeed(seed) {
  return (seed ^ RED_SEED_MASK) | 0;
}

function createInitialWorld(seed) {
  return setupWorld({
    map: MAP_ID,
    seed,
    mutators: [],
    openers: { blue: OPENER_BLUE, red: OPENER_RED },
  });
}

function nearestResourceTile(w, x, y) {
  let best = null;
  let bestD = Infinity;
  const cx = Math.max(0, Math.min(w.width - 1, Math.floor(x)));
  const cy = Math.max(0, Math.min(w.height - 1, Math.floor(y)));
  for (let ty = 0; ty < w.height; ty++) {
    for (let tx = 0; tx < w.width; tx++) {
      const idx = tileIndex(w, tx, ty);
      if (!isResource(w, idx)) continue;
      if (w.scrap[idx] <= 10) continue;
      const d = (tx - cx) * (tx - cx) + (ty - cy) * (ty - cy);
      if (d < bestD) {
        bestD = d;
        best = { tx, ty };
      }
    }
  }
  return best;
}

function findPlacementNear(w, faction, kind, anchorX, anchorY, maxR = 10) {
  for (let r = 2; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const tx = Math.floor(anchorX + dx);
        const ty = Math.floor(anchorY + dy);
        if (!inBounds(w, tx, ty)) continue;
        if (!placementBlocker(w, faction, kind, tx, ty)) {
          return { tx, ty };
        }
      }
    }
  }
  return null;
}

function buildOrderTick(w, faction, cfg, state) {
  const cmds = [];
  const f = w.factions[faction];
  const myHq = hqOf(w, faction);
  const enemyHq = hqOf(w, faction === "blue" ? "red" : "blue");
  if (!myHq) return cmds;
  const myHqC = buildingCenter(myHq);
  const enemyHqC = enemyHq ? buildingCenter(enemyHq) : { x: 49.5, y: 6.5 };

  const myUnits = [];
  const enemyUnits = [];
  for (const u of w.units.values()) {
    if (u.hp <= 0) continue;
    if (u.faction === faction) myUnits.push(u);
    else enemyUnits.push(u);
  }
  myUnits.sort((a, b) => a.id - b.id);
  enemyUnits.sort((a, b) => a.id - b.id);

  const myBuildings = [];
  const enemyBuildings = [];
  for (const b of w.buildings.values()) {
    if (b.hp <= 0) continue;
    if (b.faction === faction) myBuildings.push(b);
    else enemyBuildings.push(b);
  }
  myBuildings.sort((a, b) => a.id - b.id);
  enemyBuildings.sort((a, b) => a.id - b.id);

  // 1. Keep idle harvesters mining
  if (w.tick % 10 === 0) {
    const idleHarvs = myUnits.filter((u) => u.kind === "harvester" && u.order.type === "idle");
    if (idleHarvs.length > 0) {
      const drop = nearestDropOff(w, faction, myHqC.x, myHqC.y) || myHq;
      const dc = buildingCenter(drop);
      const res = nearestResourceTile(w, dc.x, dc.y);
      if (res) {
        cmds.push({ type: "harvest", faction, unitIds: idleHarvs.map((u) => u.id), x: res.tx, y: res.ty });
      }
    }
  }

  // 2. Place pending building if ready
  if (f.pending && f.pending.remaining <= 0) {
    const spot = findPlacementNear(w, faction, f.pending.kind, myHqC.x + 2, myHqC.y - 3, 14);
    if (spot) {
      cmds.push({ type: "placeBuilding", faction, tx: spot.tx, ty: spot.ty });
    }
  } else if (!f.pending && w.tick % 15 === 0) {
    // Queue desired buildings from cfg.buildings
    const counts = {};
    for (const b of myBuildings) counts[b.kind] = (counts[b.kind] || 0) + 1;
    for (const want of cfg.buildings || []) {
      const cur = counts[want.kind] || 0;
      if (cur < want.count && f.scrap >= BUILDINGS[want.kind].cost && w.tick >= (want.minTick || 0)) {
        cmds.push({ type: "startBuilding", faction, building: want.kind });
        break;
      }
    }
  }

  // 3. Production cycling
  if (w.tick % 10 === 0) {
    const harvCount = myUnits.filter((u) => u.kind === "harvester").length;
    if (harvCount < (cfg.targetHarvesters || 3) && myHq.queue.length === 0 && f.scrap >= UNITS.harvester.cost) {
      cmds.push({ type: "produce", faction, buildingId: myHq.id, unit: "harvester" });
    }

    for (const b of myBuildings) {
      if (b.queue.length >= 1) continue;
      if (b.kind === "fab-plant") {
        const list = cfg.fabUnits || ["stinger"];
        const unit = list[state.fabIdx % list.length];
        if (f.scrap >= UNITS[unit].cost) {
          cmds.push({ type: "produce", faction, buildingId: b.id, unit });
          state.fabIdx++;
        }
      } else if (b.kind === "airpad") {
        const list = cfg.airUnits || ["wasp"];
        const unit = list[state.airIdx % list.length];
        if (f.scrap >= UNITS[unit].cost) {
          cmds.push({ type: "produce", faction, buildingId: b.id, unit });
          state.airIdx++;
        }
      } else if (b.kind === "assembly-bay") {
        const list = cfg.bayUnits || ["trooper"];
        const unit = list[state.bayIdx % list.length];
        if (f.scrap >= UNITS[unit].cost) {
          cmds.push({ type: "produce", faction, buildingId: b.id, unit });
          state.bayIdx++;
        }
      }
    }
  }

  // 4. Command Power usage
  if (w.tick % 20 === 0 && w.powers.meter[faction] >= POWERS.meterMax) {
    const target = enemyHqC;
    cmds.push({ type: "calldown", faction, power: cfg.power || "barrage", x: target.x, y: target.y });
  }

  // 5. Tactical combat / flank / focus-fire / retreat micro
  const combat = myUnits.filter((u) => u.kind !== "harvester" && u.kind !== "scout" && u.kind !== "condor" && u.kind !== "mender");
  const rallyPt = cfg.rally || { x: myHqC.x + 8, y: myHqC.y - 8 };

  if (combat.length >= (cfg.waveSize || 4) || state.pushing) {
    if (combat.length >= (cfg.waveSize || 4)) state.pushing = true;
    if (combat.length <= (cfg.retreatWave || 0)) state.pushing = false;
  }

  // Compute flank waypoint
  let targetPt = enemyHqC;
  if (cfg.flank === "north_west") {
    const wp = { x: 8, y: 12 };
    const closeToWp = combat.some((u) => dist(u.x, u.y, wp.x, wp.y) < 10);
    if (!closeToWp && !state.flankDone) targetPt = wp;
    else state.flankDone = true;
  } else if (cfg.flank === "south_east") {
    const wp = { x: 46, y: 44 };
    const closeToWp = combat.some((u) => dist(u.x, u.y, wp.x, wp.y) < 10);
    if (!closeToWp && !state.flankDone) targetPt = wp;
    else state.flankDone = true;
  } else if (cfg.flank === "west_air") {
    const wp = { x: 10, y: 10 };
    const closeToWp = combat.some((u) => dist(u.x, u.y, wp.x, wp.y) < 9);
    if (!closeToWp && !state.flankDone) targetPt = wp;
    else state.flankDone = true;
  }

  const microEvery = cfg.microEvery || 10;
  if (w.tick % microEvery === 0 && combat.length > 0) {
    const moveIds = [];
    const retreatIds = [];
    const hqRushIds = [];
    const focusGroups = new Map();

    for (const u of combat) {
      const stats = UNITS[u.kind];
      const hpFrac = u.hp / stats.hp;

      // Retreat low-HP units if configured
      if (cfg.retreatHpFrac > 0 && hpFrac < cfg.retreatHpFrac && dist(u.x, u.y, myHqC.x, myHqC.y) > 8) {
        retreatIds.push(u.id);
        continue;
      }

      if (!state.pushing) {
        // Hold at rally unless enemy approaches base
        const nearEnemy = enemyUnits.find((e) => dist(u.x, u.y, e.x, e.y) <= stats.range + 4);
        if (nearEnemy) {
          const arr = focusGroups.get(nearEnemy.id) || [];
          arr.push(u.id);
          focusGroups.set(nearEnemy.id, arr);
        } else if (u.order.type === "idle" && dist(u.x, u.y, rallyPt.x, rallyPt.y) > 5) {
          moveIds.push(u.id);
        }
        continue;
      }

      // Focus-fire micro: find best target in range (prefer lowest HP% or harvesters/HQ)
      let bestTarget = null;
      let bestScore = Infinity;
      const scanR = stats.range + (cfg.focusMargin ?? 2.5);
      for (const e of enemyUnits) {
        if (stats.targets === "ground" && UNITS[e.kind].domain === "air") continue;
        if (stats.targets === "air" && UNITS[e.kind].domain !== "air") continue;
        const d = dist(u.x, u.y, e.x, e.y);
        if (d <= scanR) {
          const eStats = UNITS[e.kind];
          const score = (e.hp / eStats.hp) * 100 + d * 4 - (e.kind === "harvester" && cfg.harassHarvs ? 45 : 0);
          if (score < bestScore) {
            bestScore = score;
            bestTarget = e.id;
          }
        }
      }

      if (bestTarget !== null && !(cfg.hqSnipe && enemyHq && dist(u.x, u.y, enemyHqC.x, enemyHqC.y) <= stats.range + 3.5)) {
        const arr = focusGroups.get(bestTarget) || [];
        arr.push(u.id);
        focusGroups.set(bestTarget, arr);
      } else if (cfg.hqSnipe && enemyHq && u.domain === "air" && state.flankDone) {
        hqRushIds.push(u.id);
      } else if (enemyHq && dist(u.x, u.y, enemyHqC.x, enemyHqC.y) <= stats.range + 3) {
        const arr = focusGroups.get(enemyHq.id) || [];
        arr.push(u.id);
        focusGroups.set(enemyHq.id, arr);
      } else {
        moveIds.push(u.id);
      }
    }

    if (retreatIds.length > 0) {
      cmds.push({ type: "move", faction, unitIds: retreatIds, x: myHqC.x, y: myHqC.y });
    }
    for (const [tid, uids] of focusGroups.entries()) {
      cmds.push({ type: "attack", faction, unitIds: uids, targetId: tid });
    }
    if (hqRushIds.length > 0 && enemyHq) {
      cmds.push({ type: "attack", faction, unitIds: hqRushIds, targetId: enemyHq.id });
    }
    if (moveIds.length > 0) {
      const dest = state.pushing ? targetPt : rallyPt;
      cmds.push({ type: state.pushing && !cfg.hqSnipe ? "attackMove" : "attackMove", faction, unitIds: moveIds, x: dest.x, y: dest.y });
    }
  }

  return cmds;
}

function summarizeRun(w, actions, seed, agentId, mode, policyMeta) {
  const bStats = w.factions.blue.stats;
  const rStats = w.factions.red.stats;
  const enemyHq = hqOf(w, "red");
  const myHq = hqOf(w, "blue");
  const actionsJson = JSON.stringify(actions);
  const actionsSha = sha256Hex(actionsJson);
  const wh = worldHash(w);
  const summary = {
    game_id: GAME_ID,
    seed,
    map: MAP_ID,
    winner: w.winner || "timeout",
    tick: w.tick,
    units_built: bStats.unitsBuilt,
    units_lost: bStats.unitsLost,
    units_killed: bStats.unitsKilled,
    buildings_lost: bStats.buildingsLost,
    buildings_killed: bStats.buildingsKilled,
    scrap_harvested: Math.round(bStats.scrapHarvested),
    enemy_hq_hp: enemyHq ? Math.round(enemyHq.hp) : 0,
    blue_hq_hp: myHq ? Math.round(myHq.hp) : 0,
    world_hash: wh,
    actions_sha256: actionsSha,
  };
  const detHash = sha256Hex(JSON.stringify(summary));
  return {
    summary,
    record: {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: `${MAP_ID}_seed${seed}_${mode}`,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE,
      actions,
      final_score: w.tick,
      frames_or_moves: w.tick,
      metric_label: "victory_ticks",
      higher_is_better: false,
      determinism_hash: detHash,
      agent_id: agentId,
      verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      verified_double_run: false,
      extra: {
        map: MAP_ID,
        mode,
        openers: { blue: OPENER_BLUE, red: OPENER_RED },
        opponent: `ai:${RED_STRATEGY}:${RED_DIFFICULTY}`,
        winner: w.winner || "timeout",
        duration_sec: +(w.tick / TICK_RATE).toFixed(1),
        world_hash: wh,
        actions_sha256: actionsSha,
        command_batches: actions.length,
        blue_stats: {
          units_built: bStats.unitsBuilt,
          units_lost: bStats.unitsLost,
          units_killed: bStats.unitsKilled,
          buildings_lost: bStats.buildingsLost,
          buildings_killed: bStats.buildingsKilled,
          scrap_harvested: Math.round(bStats.scrapHarvested),
          scrap_salvaged: Math.round(bStats.scrapSalvaged),
        },
        red_stats: {
          units_built: rStats.unitsBuilt,
          units_lost: rStats.unitsLost,
          units_killed: rStats.unitsKilled,
          buildings_lost: rStats.buildingsLost,
          buildings_killed: rStats.buildingsKilled,
          scrap_harvested: Math.round(rStats.scrapHarvested),
          scrap_salvaged: Math.round(rStats.scrapSalvaged),
        },
        enemy_hq_hp: enemyHq ? Math.round(enemyHq.hp) : 0,
        blue_hq_hp: myHq ? Math.round(myHq.hp) : 0,
        policy: policyMeta,
      },
    },
  };
}

function runBaseline(seed) {
  const w = createInitialWorld(seed);
  const blueAi = createAiState("balanced", "normal", seed);
  const redAi = createAiState(RED_STRATEGY, RED_DIFFICULTY, getRedSeed(seed));
  const actions = [];
  while (!w.winner && w.tick < MAX_TICKS) {
    const bCmds = tickAi(w, "blue", blueAi);
    const rCmds = tickAi(w, "red", redAi);
    if (bCmds.length > 0) actions.push({ t: w.tick, c: JSON.parse(JSON.stringify(bCmds)) });
    step(w, [...bCmds, ...rCmds]);
  }
  return summarizeRun(w, actions, seed, "baseline_ai_balanced_normal", "baseline", {
    type: "builtin_ai",
    strategy: "balanced",
    difficulty: "normal",
  });
}

function runCustomTas(seed, cfg) {
  const w = createInitialWorld(seed);
  const redAi = createAiState(RED_STRATEGY, RED_DIFFICULTY, getRedSeed(seed));
  const state = { fabIdx: 0, airIdx: 0, bayIdx: 0, pushing: false, flankDone: false };
  const actions = [];
  while (!w.winner && w.tick < MAX_TICKS) {
    const bCmds = buildOrderTick(w, "blue", cfg, state);
    const rCmds = tickAi(w, "red", redAi);
    if (bCmds.length > 0) actions.push({ t: w.tick, c: JSON.parse(JSON.stringify(bCmds)) });
    step(w, [...bCmds, ...rCmds]);
  }
  return summarizeRun(w, actions, seed, `tas_${cfg.name}`, "tas", cfg);
}

function runBuiltinTasAi(seed, strategy, difficulty, microOverride = false) {
  const w = createInitialWorld(seed);
  const blueAi = createAiState(strategy, difficulty, seed);
  const redAi = createAiState(RED_STRATEGY, RED_DIFFICULTY, getRedSeed(seed));
  const actions = [];
  while (!w.winner && w.tick < MAX_TICKS) {
    const bCmds = tickAi(w, "blue", blueAi);
    const rCmds = tickAi(w, "red", redAi);
    if (bCmds.length > 0) actions.push({ t: w.tick, c: JSON.parse(JSON.stringify(bCmds)) });
    step(w, [...bCmds, ...rCmds]);
  }
  return summarizeRun(w, actions, seed, `tas_ai_${strategy}_${difficulty}`, "tas", {
    type: "builtin_ai",
    strategy,
    difficulty,
    microOverride,
  });
}

function replayAndVerify(record) {
  const seed = record.rng_seed;
  const w = createInitialWorld(seed);
  const redAi = createAiState(RED_STRATEGY, RED_DIFFICULTY, getRedSeed(seed));
  let ptr = 0;
  const actions = record.actions;
  while (!w.winner && w.tick < MAX_TICKS) {
    let bCmds = [];
    if (ptr < actions.length && actions[ptr].t === w.tick) {
      bCmds = actions[ptr].c;
      ptr++;
    }
    const rCmds = tickAi(w, "red", redAi);
    step(w, [...bCmds, ...rCmds]);
  }
  const re = summarizeRun(w, actions, seed, record.agent_id, record.extra.mode, record.extra.policy);
  const ok =
    re.record.determinism_hash === record.determinism_hash &&
    re.summary.actions_sha256 === record.extra.actions_sha256 &&
    re.summary.world_hash === record.extra.world_hash &&
    re.summary.tick === record.frames_or_moves &&
    re.summary.winner === record.extra.winner;
  return { ok, expected: record.determinism_hash, actual: re.record.determinism_hash, reSummary: re.summary };
}

function getTasCandidates() {
  const cands = [
    // Custom build-order + micro + flank solvers
    {
      name: "stinger_rush_center_w4",
      buildings: [],
      fabUnits: ["stinger"],
      targetHarvesters: 3,
      waveSize: 4,
      flank: "center",
      microEvery: 10,
      retreatHpFrac: 0.0,
      hqSnipe: false,
      focusMargin: 2.5,
      power: "barrage",
    },
    {
      name: "stinger_rush_center_w3_kite",
      buildings: [],
      fabUnits: ["stinger"],
      targetHarvesters: 3,
      waveSize: 3,
      flank: "center",
      microEvery: 8,
      retreatHpFrac: 0.25,
      hqSnipe: false,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "stinger_rush_center_w5_kite",
      buildings: [],
      fabUnits: ["stinger"],
      targetHarvesters: 3,
      waveSize: 5,
      flank: "center",
      microEvery: 8,
      retreatHpFrac: 0.28,
      hqSnipe: false,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "double_fab_stinger_w5",
      buildings: [{ kind: "fab-plant", count: 2, minTick: 0 }],
      fabUnits: ["stinger"],
      targetHarvesters: 3,
      waveSize: 5,
      flank: "center",
      microEvery: 8,
      retreatHpFrac: 0.2,
      hqSnipe: false,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "double_fab_stinger_nw_flank",
      buildings: [{ kind: "fab-plant", count: 2, minTick: 0 }],
      fabUnits: ["stinger"],
      targetHarvesters: 3,
      waveSize: 6,
      flank: "north_west",
      microEvery: 8,
      retreatHpFrac: 0.2,
      hqSnipe: false,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "double_fab_stinger_se_flank",
      buildings: [{ kind: "fab-plant", count: 2, minTick: 0 }],
      fabUnits: ["stinger"],
      targetHarvesters: 3,
      waveSize: 6,
      flank: "south_east",
      microEvery: 8,
      retreatHpFrac: 0.2,
      hqSnipe: false,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "double_fab_4harv_stinger_w6",
      buildings: [{ kind: "fab-plant", count: 2, minTick: 0 }],
      fabUnits: ["stinger"],
      targetHarvesters: 4,
      waveSize: 6,
      flank: "center",
      microEvery: 8,
      retreatHpFrac: 0.25,
      hqSnipe: false,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "air_wasp_flank_w4",
      buildings: [{ kind: "airpad", count: 1, minTick: 0 }],
      fabUnits: ["stinger"],
      airUnits: ["wasp"],
      targetHarvesters: 3,
      waveSize: 4,
      flank: "west_air",
      microEvery: 8,
      retreatHpFrac: 0.25,
      hqSnipe: true,
      harassHarvs: true,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "air_raptor_flank_w5",
      buildings: [{ kind: "airpad", count: 1, minTick: 0 }],
      fabUnits: ["stinger"],
      airUnits: ["raptor"],
      targetHarvesters: 3,
      waveSize: 5,
      flank: "west_air",
      microEvery: 8,
      retreatHpFrac: 0.25,
      hqSnipe: true,
      harassHarvs: true,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "air_wasp_raptor_center_w4",
      buildings: [{ kind: "airpad", count: 1, minTick: 0 }],
      fabUnits: ["stinger"],
      airUnits: ["wasp", "raptor"],
      targetHarvesters: 3,
      waveSize: 4,
      flank: "center",
      microEvery: 8,
      retreatHpFrac: 0.25,
      hqSnipe: false,
      harassHarvs: true,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "bay_fab_rush_w5",
      buildings: [{ kind: "assembly-bay", count: 1, minTick: 0 }, { kind: "fab-plant", count: 2, minTick: 150 }],
      fabUnits: ["stinger"],
      bayUnits: ["trooper", "rocket-squad"],
      targetHarvesters: 3,
      waveSize: 5,
      flank: "center",
      microEvery: 8,
      retreatHpFrac: 0.2,
      hqSnipe: false,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "triple_fab_stinger_w5",
      buildings: [{ kind: "fab-plant", count: 3, minTick: 0 }],
      fabUnits: ["stinger"],
      targetHarvesters: 4,
      waveSize: 5,
      flank: "center",
      microEvery: 8,
      retreatHpFrac: 0.22,
      hqSnipe: false,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "double_fab_flak_mix_w5",
      buildings: [{ kind: "fab-plant", count: 2, minTick: 0 }],
      fabUnits: ["stinger", "stinger", "stinger", "flak-crawler"],
      targetHarvesters: 3,
      waveSize: 5,
      flank: "center",
      microEvery: 8,
      retreatHpFrac: 0.25,
      hqSnipe: false,
      focusMargin: 3.0,
      power: "barrage",
    },
    {
      name: "rush_double_airpad_wasp_hq",
      buildings: [{ kind: "airpad", count: 2, minTick: 0 }],
      fabUnits: ["stinger"],
      airUnits: ["wasp", "raptor"],
      targetHarvesters: 3,
      waveSize: 4,
      flank: "west_air",
      microEvery: 6,
      retreatHpFrac: 0.0,
      hqSnipe: true,
      harassHarvs: true,
      focusMargin: 3.5,
      power: "barrage",
    },
    {
      name: "stinger_rush_w2_harass",
      buildings: [],
      fabUnits: ["stinger"],
      targetHarvesters: 3,
      waveSize: 2,
      flank: "center",
      microEvery: 6,
      retreatHpFrac: 0.25,
      hqSnipe: false,
      harassHarvs: true,
      focusMargin: 3.5,
      power: "barrage",
    },
  ];
  return cands;
}

function rankResult(a, b) {
  const aw = a.summary.winner === "blue" ? 0 : 1;
  const bw = b.summary.winner === "blue" ? 0 : 1;
  if (aw !== bw) return aw - bw;
  if (a.summary.tick !== b.summary.tick) return a.summary.tick - b.summary.tick;
  return a.summary.units_lost - b.summary.units_lost;
}

function main() {
  const outDir = process.argv[2] || "/tmp/open-tas-ext-batch37-work/out";
  fs.mkdirSync(outDir, { recursive: true });
  const seeds = [42, 99];
  const report = { game_id: GAME_ID, map: MAP_ID, commit_sha: COMMIT_SHA, seeds: {} };

  for (const seed of seeds) {
    console.log(`\n=== Seed ${seed} (${MAP_ID}, opener=${OPENER_BLUE} vs ${OPENER_RED}) ===`);
    const base = runBaseline(seed);
    const baseVer = replayAndVerify(base.record);
    if (!baseVer.ok) throw new Error(`Baseline double-run mismatch for seed ${seed}: ${JSON.stringify(baseVer)}`);
    base.record.verified_double_run = true;
    const basePath = path.join(outDir, `${GAME_ID}_riverlands_s${seed}_baseline.json`);
    fs.writeFileSync(basePath, JSON.stringify(base.record, null, 2));
    console.log(
      `BASELINE: winner=${base.summary.winner} tick=${base.summary.tick} (${(base.summary.tick / TICK_RATE).toFixed(1)}s) lost=${base.summary.units_lost} killed=${base.summary.units_killed} wh=${base.summary.world_hash} verified=${baseVer.ok}`
    );

    const results = [];
    for (const cfg of getTasCandidates()) {
      const r = runCustomTas(seed, cfg);
      results.push({ label: cfg.name, res: r });
      console.log(
        `  cand ${cfg.name.padEnd(30)} winner=${r.summary.winner.padEnd(7)} tick=${String(r.summary.tick).padStart(5)} lost=${String(r.summary.units_lost).padStart(3)} killed=${String(r.summary.units_killed).padStart(3)} built=${String(r.summary.units_built).padStart(3)}`
      );
    }

    // Also benchmark built-in aggressive AI commanders for comparison
    for (const strat of ["rush", "airswarm", "skyforce", "balanced"]) {
      const r = runBuiltinTasAi(seed, strat, "hard");
      results.push({ label: `ai_${strat}_hard`, res: r });
      console.log(
        `  ai   ${(`ai_${strat}_hard`).padEnd(30)} winner=${r.summary.winner.padEnd(7)} tick=${String(r.summary.tick).padStart(5)} lost=${String(r.summary.units_lost).padStart(3)} killed=${String(r.summary.units_killed).padStart(3)} built=${String(r.summary.units_built).padStart(3)}`
      );
    }

    results.sort((a, b) => rankResult(a.res, b.res));
    const best = results[0].res;
    const bestVer = replayAndVerify(best.record);
    if (!bestVer.ok) throw new Error(`TAS double-run mismatch for seed ${seed}: ${JSON.stringify(bestVer)}`);
    best.record.verified_double_run = true;
    best.record.extra.baseline_delta = {
      baseline_tick: base.summary.tick,
      tas_tick: best.summary.tick,
      tick_delta: best.summary.tick - base.summary.tick,
      speedup_pct: +(((base.summary.tick - best.summary.tick) / base.summary.tick) * 100).toFixed(2),
      baseline_units_lost: base.summary.units_lost,
      tas_units_lost: best.summary.units_lost,
      units_lost_delta: best.summary.units_lost - base.summary.units_lost,
    };

    const tasPath = path.join(outDir, `${GAME_ID}_riverlands_s${seed}_tas.json`);
    fs.writeFileSync(tasPath, JSON.stringify(best.record, null, 2));
    console.log(
      `BEST TAS: ${best.record.agent_id} winner=${best.summary.winner} tick=${best.summary.tick} (${(best.summary.tick / TICK_RATE).toFixed(1)}s) lost=${best.summary.units_lost} speedup=${best.record.extra.baseline_delta.speedup_pct}% wh=${best.summary.world_hash} verified=${bestVer.ok}`
    );

    report.seeds[seed] = {
      baseline: base.summary,
      tas: best.summary,
      tas_agent: best.record.agent_id,
      delta: best.record.extra.baseline_delta,
      baseline_file: path.basename(basePath),
      tas_file: path.basename(tasPath),
      verified_double_run: baseVer.ok && bestVer.ok,
    };
  }

  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(report, null, 2));
  console.log("\n=== DONE ===");
}

main();
