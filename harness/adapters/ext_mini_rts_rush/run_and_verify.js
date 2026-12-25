"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const {
  COMMIT_SHA,
  TICK_HZ,
  DEFAULT_MAX_TICKS,
  createEnv,
} = require("../ext_mini_rts/adapter");

const ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(ROOT, "submissions", "runs");
const GAME_ID = "ext_mini_rts_rush";
const LEVEL_ID = "seat0_vs_3bots_full_victory";
const AGENT_ID = "econ_wave_push";

const POLICY_CFG = {
  cadenceTicks: 15,
  maxWorkers: 10,
  preBarracksWorkers: 5,
  maxBuilders: 2,
  maxBarracks: 2,
  barracks2MinWorkers: 7,
  barracks2MinArmy: 4,
  maxTowers: 1,
  towerMinArmy: 3,
  waveSize: 6,
  reinforceMinArmy: 2,
  reinforceNearTarget: 4,
  minAttackTimeS: 90,
  homeDefenseRadius: 420,
};

function sha256Of(obj) {
  return "sha256:" + crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

function econWavePushPolicy(env, tick, state) {
  if (tick % POLICY_CFG.cadenceTicks !== 0) return [];
  const h = env.hook;
  const f = h.host.f[0];
  if (!f || !f.b.length) return [];

  const cmds = [];
  const hall = f.b.find((b) => b.t === 0);
  if (!hall) return [];

  const workers = f.u.filter((u) => u.t === 0);
  const army = f.u.filter((u) => u.t > 0);
  const barracks = f.b.filter((b) => b.t === 1);
  const doneBarracks = barracks.filter((b) => h.isDone(b));
  const towers = f.b.filter((b) => b.t === 2);
  const site = f.b.find((b) => !h.isDone(b));

  const allEnemyUnits = h.host.f.slice(1).flatMap((g) => g.u);
  const enemyNearby = allEnemyUnits.find(
    (u) => Math.hypot(u.x - hall.x, u.y - hall.y) < POLICY_CFG.homeDefenseRadius
  );

  // 1. Faster worker saturation up to 10 (with emergency rebuild protection)
  const needWorkerNow =
    workers.length < POLICY_CFG.maxWorkers &&
    (barracks.length > 0 || workers.length < POLICY_CFG.preBarracksWorkers || f.g >= 150);
  if (
    needWorkerNow &&
    hall.q.length < 2 &&
    h.canPay(f, h.UNITS[0]) &&
    h.supply(f) < h.CONFIG.unitCap
  ) {
    if (!enemyNearby || workers.length < 4 || f.g >= 100) {
      cmds.push({ k: "train", b: hall.id, t: 0 });
    }
  }

  // 2. Dynamic gold/wood balance (prevents wood bloat seen in baseline)
  const wantWoodFrac =
    barracks.length === 0
      ? 0.35
      : f.w < 90
        ? 0.4
        : f.w > 160 && f.w > f.g * 1.2
          ? 0.15
          : 0.3;
  const desiredWood = Math.max(
    1,
    Math.min(Math.max(1, workers.length - 1), Math.round(workers.length * wantWoodFrac))
  );
  const onWood = workers.filter(
    (u) => u.ord && u.ord[0] === "g" && h.RES[+u.ord.slice(1)]?.k === "w"
  );
  const onGold = workers.filter(
    (u) => u.ord && u.ord[0] === "g" && h.RES[+u.ord.slice(1)]?.k === "g"
  );
  const idleWorkers = workers.filter((u) => !u.ord);

  let woodCount = onWood.length;
  for (const u of idleWorkers) {
    const goWood = woodCount < desiredWood;
    const rIdx = h.nearestNode(goWood ? "w" : "g", u);
    if (rIdx >= 0) {
      cmds.push({ k: "go", u: [u.id], r: rIdx, x: h.RES[rIdx].x, y: h.RES[rIdx].y });
      if (goWood) woodCount++;
    }
  }
  if (woodCount < desiredWood) {
    const cand = onGold.filter((u) => !u.cr);
    for (let i = 0; i < cand.length && woodCount < desiredWood; i++) {
      const wIdx = h.nearestNode("w", cand[i]);
      if (wIdx >= 0) {
        cmds.push({ k: "go", u: [cand[i].id], r: wIdx, x: h.RES[wIdx].x, y: h.RES[wIdx].y });
        woodCount++;
      }
    }
  } else if (woodCount > desiredWood + 1 || (f.w > 180 && f.w > f.g * 1.4 && woodCount > 1)) {
    const cand = onWood.filter((u) => !u.cr);
    for (let i = 0; i < cand.length && woodCount > desiredWood; i++) {
      const gIdx = h.nearestNode("g", cand[i]);
      if (gIdx >= 0) {
        cmds.push({ k: "go", u: [cand[i].id], r: gIdx, x: h.RES[gIdx].x, y: h.RES[gIdx].y });
        woodCount--;
      }
    }
  }

  // 3. Multi-builder parallel construction for unfinished sites
  if (site) {
    const assigned = workers.filter((u) => u.ord === "b" + site.id);
    const needBuilders = Math.min(POLICY_CFG.maxBuilders, Math.max(1, workers.length - 2));
    if (assigned.length < needBuilders) {
      const helpers = workers
        .filter((u) => u.ord !== "b" + site.id && !u.cr)
        .slice(0, needBuilders - assigned.length);
      if (helpers.length > 0) {
        cmds.push({ k: "go", u: helpers.map((u) => u.id), tg: site.id, x: site.x, y: site.y });
      }
    }
  }

  // 4. Build order: 1st Barracks -> 1st Tower -> 2nd Barracks
  let wantBuild = 0;
  if (!site) {
    if (barracks.length === 0) wantBuild = 1;
    else if (towers.length < POLICY_CFG.maxTowers && army.length >= POLICY_CFG.towerMinArmy)
      wantBuild = 2;
    else if (
      barracks.length < POLICY_CFG.maxBarracks &&
      workers.length >= POLICY_CFG.barracks2MinWorkers &&
      army.length >= POLICY_CFG.barracks2MinArmy
    )
      wantBuild = 1;
  }
  if (wantBuild && h.canPay(f, h.BUILDS[wantBuild]) && workers.length >= 2) {
    const builders = workers
      .filter((u) => !u.cr)
      .slice(0, Math.min(POLICY_CFG.maxBuilders, Math.max(1, workers.length - 2)));
    const bIds = (builders.length ? builders : [workers[0]]).map((u) => u.id);
    const baseAngle = Math.atan2(h.MID.y - hall.y, h.MID.x - hall.x);
    const candidateOffsets = [
      [0, 140], [0.4, 150], [-0.4, 150], [0.85, 160], [-0.85, 160],
      [0, 200], [0.5, 210], [-0.5, 210], [1.2, 165], [-1.2, 165],
    ];
    for (const [da, dist] of candidateOffsets) {
      const px = Math.round(hall.x + Math.cos(baseAngle + da) * dist);
      const py = Math.round(hall.y + Math.sin(baseAngle + da) * dist);
      if (h.canPlace(0, wantBuild, px, py)) {
        cmds.push({ k: "build", t: wantBuild, u: bIds, x: px, y: py });
        break;
      }
    }
  }

  // 5. Continuous Archer+Rider army buildup from all completed Barracks
  const liveEnemies = state.enemy_halls.filter((e) => !e.out && e.hp > 0);
  const targetHall = liveEnemies.length
    ? liveEnemies
        .slice()
        .sort(
          (a, b) =>
            a.hp - b.hp ||
            Math.hypot(a.x - hall.x, a.y - hall.y) - Math.hypot(b.x - hall.x, b.y - hall.y)
        )[0]
    : null;

  let gAvail = f.g;
  let wAvail = f.w;
  if (workers.length < 4) gAvail -= 50; // reserve emergency worker gold
  if (wantBuild && h.canPay(f, h.BUILDS[wantBuild]) && !enemyNearby) {
    gAvail -= h.BUILDS[wantBuild].gold;
    wAvail -= h.BUILDS[wantBuild].wood;
  }

  const counts = [0, 0, 0, 0];
  for (const u of army) counts[u.t]++;
  for (const b of doneBarracks) {
    if (b.q.length >= 2) continue;
    const pick = counts[2] <= counts[3] * 1.5 ? 2 : 3; // Archer (2) + Rider (3)
    const U = h.UNITS[pick];
    if (gAvail >= U.gold && wAvail >= U.wood && h.supply(f) < h.CONFIG.unitCap) {
      cmds.push({ k: "train", b: b.id, t: pick });
      gAvail -= U.gold;
      wAvail -= U.wood;
      counts[pick]++;
    }
  }

  // 6. Tactical: defend home first, else coordinated wave push on weakest live enemy Town Hall
  if (enemyNearby && army.length > 0) {
    const defenders = army
      .filter((u) => !u.ord || u.ord[0] === "A" || Math.hypot(u.x - hall.x, u.y - hall.y) < 420)
      .map((u) => u.id);
    if (defenders.length > 0) {
      cmds.push({
        k: "go",
        u: defenders,
        tg: enemyNearby.id,
        x: Math.round(enemyNearby.x),
        y: Math.round(enemyNearby.y),
      });
    }
  } else if (targetHall) {
    const nearTarget = army.filter(
      (u) => Math.hypot(u.x - targetHall.x, u.y - targetHall.y) < 300
    );
    const idleArmy = army.filter((u) => !u.ord).map((u) => u.id);
    const waveReady =
      idleArmy.length >= POLICY_CFG.waveSize ||
      (idleArmy.length >= POLICY_CFG.reinforceMinArmy &&
        nearTarget.length >= POLICY_CFG.reinforceNearTarget) ||
      (army.length >= 16 && idleArmy.length >= 4);
    if (waveReady && state.time_s >= POLICY_CFG.minAttackTimeS) {
      cmds.push({
        k: "go",
        u: idleArmy,
        x: Math.round(targetHall.x),
        y: Math.round(targetHall.y),
      });
    }
  }

  return cmds;
}

async function runAndVerify(seed, maxTicks) {
  const t0 = Date.now();
  const env1 = await createEnv({ seed, maxTicks });
  const recordedActions = [];

  let state = env1.getSnapshot();
  while (!env1.isDone()) {
    const tick = state.tick;
    const cmds = econWavePushPolicy(env1, tick, state);
    if (cmds.length > 0) {
      for (const c of cmds) recordedActions.push([tick, c]);
    }
    state = env1.step(cmds);
  }
  const hash1 = env1.getDeterminismHash();
  const trace1 = sha256Of(recordedActions);
  const elapsedMs1 = Date.now() - t0;

  // Run 2: Independent deterministic replay from recordedActions ONLY
  const t1 = Date.now();
  const byTick = new Map();
  for (const [tk, c] of recordedActions) {
    if (!byTick.has(tk)) byTick.set(tk, []);
    byTick.get(tk).push(c);
  }
  const env2 = await createEnv({ seed, maxTicks });
  let state2 = env2.getSnapshot();
  while (!env2.isDone()) {
    const cmds = byTick.get(state2.tick) || null;
    state2 = env2.step(cmds);
  }
  const hash2 = env2.getDeterminismHash();
  const elapsedMs2 = Date.now() - t1;

  const exactMatch =
    hash1 === hash2 &&
    state.score === state2.score &&
    state.tick === state2.tick &&
    state.kills === state2.kills &&
    state.player_hall_hp === state2.player_hall_hp &&
    state.enemy_halls_hp === state2.enemy_halls_hp &&
    state.enemy_bases_left === state2.enemy_bases_left &&
    state.solved === state2.solved &&
    state.end_reason === state2.end_reason;

  if (!exactMatch) {
    throw new Error(
      `Determinism mismatch for ${AGENT_ID} seed=${seed}: hash1=${hash1} hash2=${hash2} ` +
        `state1=${JSON.stringify(state)} state2=${JSON.stringify(state2)}`
    );
  }

  return {
    agent_id: AGENT_ID,
    seed,
    max_ticks: maxTicks,
    actions: recordedActions,
    action_count: recordedActions.length,
    final_state: state,
    determinism_hash: hash1,
    trace_sha256: trace1,
    verified_double_run: true,
    elapsed_ms: [elapsedMs1, elapsedMs2],
  };
}

function buildReplayJson(result) {
  const s = result.final_state;
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: result.seed,
    tick_rate_hz: TICK_HZ,
    actions: result.actions,
    final_score: s.score,
    frames_or_moves: s.tick,
    metric_label: "combat_progress_score (kills*100 + enemy_hall_damage)",
    higher_is_better: true,
    determinism_hash: result.determinism_hash,
    agent_id: result.agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: result.verified_double_run,
    notes:
      `Strict hard victory target (${LEVEL_ID}): defeat all 3 enemy AI Town Halls while player base stands ` +
      `within ${result.max_ticks} ticks (600s @ 60 Hz). Reuses harness/adapters/ext_mini_rts/adapter.js read-only. ` +
      `Outcome: solved=${s.solved}, end_reason=${s.end_reason}, winner_seat=${s.winner}, ` +
      `kills=${s.kills}, enemy_bases_left=${s.enemy_bases_left}, enemy_hall_damage=${s.enemy_hall_damage}, ` +
      `player_hall_hp=${s.player_hall_hp}, enemy_halls_hp=${s.enemy_halls_hp}, ` +
      `units=${s.units_total} (w=${s.workers},a=${s.army}), gold=${s.gold}, wood=${s.wood}.`,
    extra: {
      base_adapter: "harness/adapters/ext_mini_rts/adapter.js",
      policy_config: POLICY_CFG,
      solved: s.solved,
      end_reason: s.end_reason,
      match_phase: s.match_phase,
      winner_seat: s.winner,
      alive_seats: s.alive_seats,
      enemy_bases_left: s.enemy_bases_left,
      player_hall_hp: s.player_hall_hp,
      enemy_halls_hp: s.enemy_halls_hp,
      enemy_hall_damage: s.enemy_hall_damage,
      kills: s.kills,
      gold: s.gold,
      wood: s.wood,
      units_total: s.units_total,
      workers: s.workers,
      army: s.army,
      spearmen: s.spearmen,
      archers: s.archers,
      riders: s.riders,
      buildings_total: s.buildings_total,
      barracks: s.barracks,
      towers: s.towers,
      enemy_units: s.enemy_units,
      enemy_buildings: s.enemy_buildings,
      time_s: s.time_s,
      action_count: result.action_count,
      trace_sha256: result.trace_sha256,
      elapsed_ms_double_run: result.elapsed_ms,
    },
  };
}

async function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const maxTicks = DEFAULT_MAX_TICKS;

  console.log(`Running ${GAME_ID} verification (level=${LEVEL_ID}, maxTicks=${maxTicks})...`);
  const run42 = await runAndVerify(42, maxTicks);
  console.log(
    "econ_wave_push seed=42:",
    JSON.stringify({
      score: run42.final_state.score,
      solved: run42.final_state.solved,
      end_reason: run42.final_state.end_reason,
      tick: run42.final_state.tick,
      kills: run42.final_state.kills,
      enemy_hall_damage: run42.final_state.enemy_hall_damage,
      enemy_bases_left: run42.final_state.enemy_bases_left,
      player_hall_hp: run42.final_state.player_hall_hp,
      enemy_halls_hp: run42.final_state.enemy_halls_hp,
      actions: run42.action_count,
      hash: run42.determinism_hash,
      ms: run42.elapsed_ms,
    })
  );

  const run99 = await runAndVerify(99, maxTicks);
  const diverged = run99.determinism_hash !== run42.determinism_hash;
  console.log(
    "econ_wave_push seed=99:",
    JSON.stringify({
      diverged,
      score: run99.final_state.score,
      solved: run99.final_state.solved,
      end_reason: run99.final_state.end_reason,
      tick: run99.final_state.tick,
      kills: run99.final_state.kills,
      enemy_hall_damage: run99.final_state.enemy_hall_damage,
      enemy_bases_left: run99.final_state.enemy_bases_left,
      player_hall_hp: run99.final_state.player_hall_hp,
      enemy_halls_hp: run99.final_state.enemy_halls_hp,
      actions: run99.action_count,
      hash: run99.determinism_hash,
      ms: run99.elapsed_ms,
    })
  );

  const replay42Name = "ext_mini_rts_rush_econ_wave_seed42.json";
  const replay99Name = "ext_mini_rts_rush_econ_wave_seed99.json";
  fs.writeFileSync(path.join(RUNS_DIR, replay42Name), JSON.stringify(buildReplayJson(run42), null, 2) + "\n");
  fs.writeFileSync(path.join(RUNS_DIR, replay99Name), JSON.stringify(buildReplayJson(run99), null, 2) + "\n");

  const summary = {
    game_id: GAME_ID,
    base_adapter: "harness/adapters/ext_mini_rts/adapter.js",
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    tick_rate_hz: TICK_HZ,
    max_ticks: maxTicks,
    policy_config: POLICY_CFG,
    seed_divergence: {
      seed_a: 42,
      seed_b: 99,
      diverged,
      hash_a: run42.determinism_hash,
      hash_b: run99.determinism_hash,
    },
    baseline_comparison: {
      baseline_agent: "ext_mini_rts/scripted_econ_attack",
      seed_42: {
        baseline_score: 3073,
        rush_score: run42.final_state.score,
        delta_score: run42.final_state.score - 3073,
        baseline_kills: 18,
        rush_kills: run42.final_state.kills,
        baseline_enemy_bases_left: 3,
        rush_enemy_bases_left: run42.final_state.enemy_bases_left,
        baseline_enemy_hall_damage: 1273,
        rush_enemy_hall_damage: run42.final_state.enemy_hall_damage,
      },
      seed_99: {
        baseline_score: 3400,
        rush_score: run99.final_state.score,
        delta_score: run99.final_state.score - 3400,
        baseline_kills: 19,
        rush_kills: run99.final_state.kills,
        baseline_enemy_bases_left: 2,
        rush_enemy_bases_left: run99.final_state.enemy_bases_left,
        baseline_enemy_hall_damage: 1500,
        rush_enemy_hall_damage: run99.final_state.enemy_hall_damage,
      },
    },
    runs: [
      {
        agent_id: run42.agent_id,
        seed: 42,
        replay_file: `submissions/runs/${replay42Name}`,
        determinism_hash: run42.determinism_hash,
        trace_sha256: run42.trace_sha256,
        verified_double_run: true,
        action_count: run42.action_count,
        final_state: run42.final_state,
      },
      {
        agent_id: run99.agent_id,
        seed: 99,
        replay_file: `submissions/runs/${replay99Name}`,
        determinism_hash: run99.determinism_hash,
        trace_sha256: run99.trace_sha256,
        verified_double_run: true,
        action_count: run99.action_count,
        final_state: run99.final_state,
      },
    ],
  };

  fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log("Wrote replay files and summary.json successfully.");
}

if (require.main === module) {
  main();
}
