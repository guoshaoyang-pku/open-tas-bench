"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const {
  COMMIT_SHA,
  TICK_HZ,
  DEFAULT_MAX_TICKS,
  createEnv,
} = require("./adapter");

const ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(ROOT, "submissions", "runs");
const LEVEL_ID = "seat0_vs_3bots_full_victory";

function sha256Of(obj) {
  return "sha256:" + crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

function scriptedEconAttackPolicy(env, tick, state) {
  // Decision cadence: every 30 ticks (0.5s game time) keeps replays compact & realistic
  if (tick % 30 !== 0) return [];
  const h = env.hook;
  const f = h.host.f[0];
  if (!f || !f.b.length) return [];

  const cmds = [];
  const hall = f.b.find((b) => b.t === 0);
  if (!hall) return [];

  const workers = f.u.filter((u) => u.t === 0);
  const army = f.u.filter((u) => u.t > 0);
  const barracks = f.b.filter((b) => b.t === 1);
  const towers = f.b.filter((b) => b.t === 2);
  const site = f.b.find((b) => !h.isDone(b));

  // 1. Train workers up to 9
  if (workers.length < 9 && hall.q.length < 2 && h.canPay(f, h.UNITS[0]) && h.supply(f) < h.CONFIG.unitCap) {
    cmds.push({ k: "train", b: hall.id, t: 0 });
  }

  // 2. Keep idle workers gathering (about 1/4 on wood, 3/4 on gold)
  const idleWorkers = workers.filter((u) => !u.ord);
  for (let i = 0; i < idleWorkers.length; i++) {
    const u = idleWorkers[i];
    const wantWood = i % 4 === 3 || (f.w < 120 && f.g > f.w);
    const rIdx = h.nearestNode(wantWood ? "w" : "g", u);
    if (rIdx >= 0) {
      cmds.push({ k: "go", u: [u.id], r: rIdx, x: h.RES[rIdx].x, y: h.RES[rIdx].y });
    }
  }

  // Rebalance wood gatherers if short on wood early
  const onWood = workers.filter((u) => u.ord[0] === "g" && h.RES[+u.ord.slice(1)]?.k === "w").length;
  if (onWood < Math.ceil(workers.length / 4)) {
    const goldWorker = workers.find(
      (u) => u.ord[0] === "g" && h.RES[+u.ord.slice(1)]?.k === "g" && !u.cr
    );
    if (goldWorker) {
      const wIdx = h.nearestNode("w", goldWorker);
      if (wIdx >= 0) {
        cmds.push({ k: "go", u: [goldWorker.id], r: wIdx, x: h.RES[wIdx].x, y: h.RES[wIdx].y });
      }
    }
  }

  // 3. Ensure unfinished building has a builder
  const builder = workers.find((u) => u.ord[0] === "g") || workers[0];
  if (site && builder && !workers.some((u) => u.ord === "b" + site.id)) {
    cmds.push({ k: "go", u: [builder.id], tg: site.id, x: site.x, y: site.y });
  }

  // 4. Build order: 1st Barracks -> 1st Tower (at 3+ army) -> 2nd Barracks -> 2nd Tower
  const wantBuild = site
    ? 0
    : barracks.length === 0
      ? 1
      : towers.length === 0 && army.length >= 3
        ? 2
        : barracks.length < 2 && workers.length >= 8 && army.length >= 6
          ? 1
          : towers.length < 2 && army.length >= 10
            ? 2
            : 0;

  if (wantBuild && builder && h.canPay(f, h.BUILDS[wantBuild])) {
    const baseAngle = Math.atan2(h.MID.y - hall.y, h.MID.x - hall.x);
    const candidateOffsets = [
      [0, 145], [0.45, 155], [-0.45, 155], [0.9, 175], [-0.9, 175],
      [0, 210], [0.5, 220], [-0.5, 220], [1.2, 165], [-1.2, 165],
    ];
    for (const [da, dist] of candidateOffsets) {
      const px = Math.round(hall.x + Math.cos(baseAngle + da) * dist);
      const py = Math.round(hall.y + Math.sin(baseAngle + da) * dist);
      if (h.canPlace(0, wantBuild, px, py)) {
        cmds.push({ k: "build", t: wantBuild, u: [builder.id], x: px, y: py });
        break;
      }
    }
  }

  // 5. Train balanced army from completed Barracks
  const enemyNearby = state.enemy_units > 0
    ? h.host.f.slice(1).flatMap((g) => g.u).find((u) => Math.hypot(u.x - hall.x, u.y - hall.y) < 400)
    : null;
  const savingForBuild = wantBuild > 0 && !h.canPay(f, h.BUILDS[wantBuild]);

  const counts = [0, 0, 0, 0];
  for (const u of army) counts[u.t]++;
  for (const b of barracks) {
    if (!h.isDone(b) || b.q.length >= 2) continue;
    if (savingForBuild && !enemyNearby && army.length >= 3) continue;
    // Rotate Spearman (1) -> Archer (2) -> Rider (3), preferring lowest count
    let pick = 1;
    if (counts[2] < counts[pick]) pick = 2;
    if (counts[3] < counts[pick]) pick = 3;
    if (h.canPay(f, h.UNITS[pick]) && h.supply(f) < h.CONFIG.unitCap) {
      cmds.push({ k: "train", b: b.id, t: pick });
      counts[pick]++;
    }
  }

  // 6. Tactical orders: defend home first, otherwise rally & push nearest live enemy Town Hall
  if (enemyNearby && army.length > 0) {
    const defenders = army.filter((u) => !u.ord || u.ord[0] === "A").map((u) => u.id);
    if (defenders.length > 0) {
      cmds.push({ k: "go", u: defenders, tg: enemyNearby.id, x: Math.round(enemyNearby.x), y: Math.round(enemyNearby.y) });
    }
  } else {
    const idleArmy = army.filter((u) => !u.ord).map((u) => u.id);
    const waveSize = army.length >= 10 ? 6 : 7;
    if (idleArmy.length >= waveSize && state.time_s >= 100) {
      const liveEnemies = state.enemy_halls.filter((e) => !e.out && e.hp > 0);
      if (liveEnemies.length > 0) {
        liveEnemies.sort(
          (a, b) => Math.hypot(a.x - hall.x, a.y - hall.y) - Math.hypot(b.x - hall.x, b.y - hall.y)
        );
        const target = liveEnemies[0];
        cmds.push({ k: "go", u: idleArmy, x: Math.round(target.x), y: Math.round(target.y) });
      }
    }
  }

  return cmds;
}

async function runAgent(agentId, seed, maxTicks) {
  const t0 = Date.now();
  const env1 = await createEnv({ seed, maxTicks });
  const recordedActions = [];

  let state = env1.getSnapshot();
  while (!env1.isDone()) {
    const tick = state.tick;
    let cmds = [];
    if (agentId === "scripted_econ_attack") {
      cmds = scriptedEconAttackPolicy(env1, tick, state);
    }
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
      `Determinism mismatch for ${agentId} seed=${seed}: hash1=${hash1} hash2=${hash2} ` +
        `state1=${JSON.stringify(state)} state2=${JSON.stringify(state2)}`
    );
  }

  return {
    agent_id: agentId,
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
    game_id: "ext_mini_rts",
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
      `within ${result.max_ticks} ticks (600s @ 60 Hz). ` +
      `Outcome: solved=${s.solved}, end_reason=${s.end_reason}, winner_seat=${s.winner}, ` +
      `kills=${s.kills}, enemy_bases_left=${s.enemy_bases_left}, ` +
      `player_hall_hp=${s.player_hall_hp}, enemy_halls_hp=${s.enemy_halls_hp}, ` +
      `units=${s.units_total} (w=${s.workers},a=${s.army}), gold=${s.gold}, wood=${s.wood}.`,
    extra: {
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

  console.log(`Running ext_mini_rts verification (level=${LEVEL_ID}, maxTicks=${maxTicks})...`);
  const noop42 = await runAgent("baseline_noop", 42, maxTicks);
  console.log("baseline_noop seed=42:", JSON.stringify({
    score: noop42.final_state.score,
    solved: noop42.final_state.solved,
    end_reason: noop42.final_state.end_reason,
    tick: noop42.final_state.tick,
    kills: noop42.final_state.kills,
    player_hall_hp: noop42.final_state.player_hall_hp,
    enemy_halls_hp: noop42.final_state.enemy_halls_hp,
    enemy_bases_left: noop42.final_state.enemy_bases_left,
    hash: noop42.determinism_hash,
    ms: noop42.elapsed_ms,
  }));

  const econ42 = await runAgent("scripted_econ_attack", 42, maxTicks);
  console.log("scripted_econ_attack seed=42:", JSON.stringify({
    score: econ42.final_state.score,
    solved: econ42.final_state.solved,
    end_reason: econ42.final_state.end_reason,
    tick: econ42.final_state.tick,
    kills: econ42.final_state.kills,
    units: econ42.final_state.units_total,
    army: econ42.final_state.army,
    player_hall_hp: econ42.final_state.player_hall_hp,
    enemy_halls_hp: econ42.final_state.enemy_halls_hp,
    enemy_bases_left: econ42.final_state.enemy_bases_left,
    actions: econ42.action_count,
    hash: econ42.determinism_hash,
    ms: econ42.elapsed_ms,
  }));

  const econ99 = await runAgent("scripted_econ_attack", 99, maxTicks);
  const diverged = econ99.determinism_hash !== econ42.determinism_hash;
  console.log("scripted_econ_attack seed=99 divergence check:", JSON.stringify({
    diverged,
    score: econ99.final_state.score,
    solved: econ99.final_state.solved,
    end_reason: econ99.final_state.end_reason,
    tick: econ99.final_state.tick,
    kills: econ99.final_state.kills,
    enemy_bases_left: econ99.final_state.enemy_bases_left,
    hash: econ99.determinism_hash,
    ms: econ99.elapsed_ms,
  }));

  const noopPath = path.join(RUNS_DIR, "ext_mini_rts_baseline_noop_seed42.json");
  const econPath = path.join(RUNS_DIR, "ext_mini_rts_scripted_econ_attack_seed42.json");
  fs.writeFileSync(noopPath, JSON.stringify(buildReplayJson(noop42), null, 2) + "\n");
  fs.writeFileSync(econPath, JSON.stringify(buildReplayJson(econ42), null, 2) + "\n");

  const summary = {
    game_id: "ext_mini_rts",
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    tick_rate_hz: TICK_HZ,
    max_ticks: maxTicks,
    seed_divergence: {
      seed_a: 42,
      seed_b: 99,
      diverged,
      hash_b: econ99.determinism_hash,
      state_b: {
        score: econ99.final_state.score,
        solved: econ99.final_state.solved,
        end_reason: econ99.final_state.end_reason,
        tick: econ99.final_state.tick,
        kills: econ99.final_state.kills,
        player_hall_hp: econ99.final_state.player_hall_hp,
        enemy_halls_hp: econ99.final_state.enemy_halls_hp,
        enemy_bases_left: econ99.final_state.enemy_bases_left,
      },
    },
    runs: [
      {
        agent_id: noop42.agent_id,
        replay_file: "submissions/runs/ext_mini_rts_baseline_noop_seed42.json",
        determinism_hash: noop42.determinism_hash,
        trace_sha256: noop42.trace_sha256,
        verified_double_run: true,
        action_count: noop42.action_count,
        final_state: noop42.final_state,
      },
      {
        agent_id: econ42.agent_id,
        replay_file: "submissions/runs/ext_mini_rts_scripted_econ_attack_seed42.json",
        determinism_hash: econ42.determinism_hash,
        trace_sha256: econ42.trace_sha256,
        verified_double_run: true,
        action_count: econ42.action_count,
        final_state: econ42.final_state,
      },
    ],
  };
  fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log("Wrote replay files and summary.json successfully.");
}

if (require.main === module) {
  main();
}
