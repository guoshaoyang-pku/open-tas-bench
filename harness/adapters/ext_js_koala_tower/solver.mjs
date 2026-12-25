#!/usr/bin/env node
/**
 * Baseline and TAS-optimized solvers for Shik3i/KoalaTower (flatland-td).
 *
 * 1) baseline_cheapest: greedy policy that buys the cheapest affordable starter
 *    upgrade each tick.
 * 2) tas_seq_evo: 2-stage deterministic TAS optimizer:
 *    - Stage A: seeded search over weighted cost-efficiency policies across the
 *      6 starter Field upgrades (damage, fireRate, critChance, critMultiplier,
 *      maxHp, regen) + early/late phase splits.
 *    - Stage B: direct upgrade-order evolutionary + local mutation search
 *      (point mutations, adjacent swaps, insertions) initialized from Stage A
 *      elites and baseline.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DT,
  DEFAULT_MAX_TICKS,
  STARTER_UPGRADES,
  createHeadlessEngine,
  getBattleUpgradeCost,
  snapshotState,
  verifyDoubleRun,
  buildReplayJson,
} from "./adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.KOALA_OUT_DIR || path.join(__dirname, "out");
fs.mkdirSync(OUT_DIR, { recursive: true });

function makePrng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

function isBetter(a, b) {
  if (!b) return true;
  if (a.waves_cleared !== b.waves_cleared) return a.waves_cleared > b.waves_cleared;
  if (a.kills !== b.kills) return a.kills > b.kills;
  if (a.bosses_defeated !== b.bosses_defeated) return a.bosses_defeated > b.bosses_defeated;
  if (a.hp_remaining !== b.hp_remaining) return a.hp_remaining > b.hp_remaining;
  if (a.first_tower_damage_wave !== b.first_tower_damage_wave) {
    return a.first_tower_damage_wave > b.first_tower_damage_wave;
  }
  if (a.coins !== b.coins) return a.coins > b.coins;
  return a.ticks < b.ticks;
}

function runPolicy(seed, pickFn, maxTicks = DEFAULT_MAX_TICKS) {
  const engine = createHeadlessEngine(seed);
  const actions = [];
  let ticks = 0;

  while (!engine.state.gameOver && ticks < maxTicks) {
    for (let k = 0; k < 4; k++) {
      const id = pickFn(engine.state, ticks);
      if (!id) break;
      const ok = engine.buyBattleUpgrade(id);
      if (!ok) break;
      actions.push({ t: ticks, cmd: { type: "buyBattleUpgrade", id } });
    }
    engine.update(DT);
    ticks++;
  }
  const snap = snapshotState(engine.state, ticks, 0);
  return { snap, actions };
}

function baselineCheapestPick(state) {
  let bestId = null;
  let bestCost = Infinity;
  for (const id of STARTER_UPGRADES) {
    const lv = state.battleUpgrades[id] ?? 0;
    const cost = getBattleUpgradeCost(id, lv);
    if (state.cash >= cost && cost < bestCost) {
      bestCost = cost;
      bestId = id;
    }
  }
  return bestId;
}

function makeWeightPolicy(cfg) {
  return (state) => {
    const late = state.wave.currentWave >= cfg.splitWave;
    const w = late ? cfg.lateW : cfg.earlyW;
    let bestId = null;
    let bestScore = -1;
    // Choose highest weight/cost among upgrades we can either afford or save for
    for (const id of STARTER_UPGRADES) {
      const lv = state.battleUpgrades[id] ?? 0;
      const cost = getBattleUpgradeCost(id, lv);
      const score = (w[id] ?? 1) / Math.pow(cost, cfg.costExp);
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
    if (!bestId) return null;
    const lv = state.battleUpgrades[bestId] ?? 0;
    const cost = getBattleUpgradeCost(bestId, lv);
    if (state.cash >= cost) return bestId;
    if (cfg.strictSave) return null;
    // Fallback to best affordable upgrade
    let fbId = null;
    let fbScore = -1;
    for (const id of STARTER_UPGRADES) {
      const c = getBattleUpgradeCost(id, state.battleUpgrades[id] ?? 0);
      if (state.cash >= c) {
        const s = (w[id] ?? 1) / Math.pow(c, cfg.costExp);
        if (s > fbScore) {
          fbScore = s;
          fbId = id;
        }
      }
    }
    return fbId;
  };
}

function runSequence(seed, seq, maxTicks = DEFAULT_MAX_TICKS) {
  const engine = createHeadlessEngine(seed);
  const actions = [];
  let ptr = 0;
  let ticks = 0;

  while (!engine.state.gameOver && ticks < maxTicks) {
    while (ptr < seq.length) {
      const id = seq[ptr];
      const lv = engine.state.battleUpgrades[id] ?? 0;
      const cost = getBattleUpgradeCost(id, lv);
      if (engine.state.cash >= cost) {
        if (engine.buyBattleUpgrade(id)) {
          actions.push({ t: ticks, cmd: { type: "buyBattleUpgrade", id } });
        }
        ptr++;
      } else {
        break;
      }
    }
    engine.update(DT);
    ticks++;
  }
  const snap = snapshotState(engine.state, ticks, 0);
  return { snap, actions, consumed: ptr };
}

function randomSeq(rng, len = 60) {
  const arr = [];
  for (let i = 0; i < len; i++) {
    arr.push(STARTER_UPGRADES[Math.floor(rng() * STARTER_UPGRADES.length)]);
  }
  return arr;
}

function mutateSeq(seq, rng, activeLen) {
  const out = seq.slice();
  const limit = Math.max(4, Math.min(out.length, activeLen + 4));
  const mode = rng();
  if (mode < 0.45) {
    // 1-2 point mutations in active prefix
    const n = rng() < 0.7 ? 1 : 2;
    for (let k = 0; k < n; k++) {
      const i = Math.floor(rng() * limit);
      out[i] = STARTER_UPGRADES[Math.floor(rng() * STARTER_UPGRADES.length)];
    }
  } else if (mode < 0.75) {
    // Adjacent or near swap
    const i = Math.floor(rng() * Math.max(1, limit - 1));
    const j = Math.min(limit - 1, i + 1 + (rng() < 0.35 ? 1 : 0));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  } else if (mode < 0.90) {
    // Insert a defensive/offensive upgrade near active prefix
    const i = Math.floor(rng() * limit);
    const id = STARTER_UPGRADES[Math.floor(rng() * STARTER_UPGRADES.length)];
    out.splice(i, 0, id);
    if (out.length > 90) out.pop();
  } else {
    // Remove one slot
    if (out.length > 20) {
      const i = Math.floor(rng() * limit);
      out.splice(i, 1);
      out.push(STARTER_UPGRADES[Math.floor(rng() * STARTER_UPGRADES.length)]);
    }
  }
  return out;
}

function solveSeed(seed, { stageAEvals = 160, stageBEvals = 420 } = {}) {
  const t0 = Date.now();
  const rng = makePrng(seed * 7919 + 1337);

  // 1) Baseline cheapest
  const baseRes = runPolicy(seed, baselineCheapestPick);

  // 2) Stage A: weight policy search
  const elites = [];
  const pushElite = (entry) => {
    elites.push(entry);
    elites.sort((a, b) => (isBetter(a.snap, b.snap) ? -1 : isBetter(b.snap, a.snap) ? 1 : 0));
    if (elites.length > 8) elites.pop();
  };

  pushElite({
    snap: baseRes.snap,
    actions: baseRes.actions,
    seq: baseRes.actions.map((a) => a.cmd.id),
    source: "baseline_cheapest",
  });

  // Hand-crafted archetypes
  const archetypes = [
    {
      label: "hp_regen_damage",
      splitWave: 4,
      costExp: 1.0,
      strictSave: true,
      earlyW: { damage: 2.0, fireRate: 1.5, critChance: 0.6, critMultiplier: 0.4, maxHp: 2.4, regen: 1.8 },
      lateW: { damage: 2.2, fireRate: 1.6, critChance: 0.8, critMultiplier: 0.5, maxHp: 2.8, regen: 2.0 },
    },
    {
      label: "tank_regen",
      splitWave: 3,
      costExp: 0.9,
      strictSave: false,
      earlyW: { damage: 1.4, fireRate: 1.2, critChance: 0.4, critMultiplier: 0.3, maxHp: 3.0, regen: 2.5 },
      lateW: { damage: 1.5, fireRate: 1.3, critChance: 0.5, critMultiplier: 0.4, maxHp: 3.2, regen: 2.8 },
    },
    {
      label: "offense_first_then_tank",
      splitWave: 3,
      costExp: 1.0,
      strictSave: true,
      earlyW: { damage: 3.0, fireRate: 2.5, critChance: 1.0, critMultiplier: 0.5, maxHp: 1.0, regen: 0.5 },
      lateW: { damage: 1.8, fireRate: 1.4, critChance: 0.7, critMultiplier: 0.5, maxHp: 3.5, regen: 2.5 },
    },
    {
      label: "dps_crit",
      splitWave: 5,
      costExp: 1.0,
      strictSave: false,
      earlyW: { damage: 2.8, fireRate: 2.2, critChance: 1.8, critMultiplier: 1.2, maxHp: 1.6, regen: 1.0 },
      lateW: { damage: 3.0, fireRate: 2.0, critChance: 1.8, critMultiplier: 1.2, maxHp: 2.0, regen: 1.5 },
    },
  ];

  for (const cfg of archetypes) {
    const res = runPolicy(seed, makeWeightPolicy(cfg));
    pushElite({
      snap: res.snap,
      actions: res.actions,
      seq: res.actions.map((a) => a.cmd.id),
      source: cfg.label,
    });
  }

  for (let i = 0; i < stageAEvals; i++) {
    const randW = () => ({
      damage: 0.3 + rng() * 4.0,
      fireRate: 0.3 + rng() * 4.0,
      critChance: 0.1 + rng() * 3.0,
      critMultiplier: 0.1 + rng() * 2.5,
      maxHp: 0.3 + rng() * 4.5,
      regen: 0.2 + rng() * 4.0,
    });
    const cfg = {
      splitWave: 2 + Math.floor(rng() * 8),
      costExp: 0.5 + rng() * 1.1,
      strictSave: rng() < 0.65,
      earlyW: randW(),
      lateW: randW(),
    };
    const res = runPolicy(seed, makeWeightPolicy(cfg));
    if (isBetter(res.snap, elites[elites.length - 1]?.snap)) {
      pushElite({
        snap: res.snap,
        actions: res.actions,
        seq: res.actions.map((a) => a.cmd.id),
        source: `weight_rand_${i}`,
      });
    }
  }

  // Pad elite sequences so mutations can explore further waves
  const padSeq = (seq) => {
    const out = seq.slice();
    while (out.length < 75) {
      out.push(STARTER_UPGRADES[Math.floor(rng() * STARTER_UPGRADES.length)]);
    }
    return out;
  };
  let best = {
    ...elites[0],
    seq: padSeq(elites[0].seq),
  };

  // 3) Stage B: direct sequence evolutionary + local mutation search
  const pop = elites.map((e) => ({ ...e, seq: padSeq(e.seq) }));
  for (let i = 0; i < stageBEvals; i++) {
    const parent =
      rng() < 0.55
        ? best
        : pop[Math.floor(rng() * Math.min(pop.length, 6))];
    const activeLen = parent.actions.length;
    const candSeq = i % 25 === 0 ? randomSeq(rng, 75) : mutateSeq(parent.seq, rng, activeLen);
    const res = runSequence(seed, candSeq);
    if (isBetter(res.snap, best.snap)) {
      best = {
        snap: res.snap,
        actions: res.actions,
        seq: candSeq,
        source: `evo_${i}`,
      };
      pop.unshift(best);
      if (pop.length > 10) pop.pop();
    } else if (isBetter(res.snap, pop[pop.length - 1].snap)) {
      pop.push({
        snap: res.snap,
        actions: res.actions,
        seq: candSeq,
        source: `evo_${i}`,
      });
      pop.sort((a, b) => (isBetter(a.snap, b.snap) ? -1 : isBetter(b.snap, a.snap) ? 1 : 0));
      if (pop.length > 10) pop.pop();
    }
  }

  // 4) Double-run verify both baseline and TAS
  const baseVerify = verifyDoubleRun(seed, baseRes.actions);
  const tasVerify = verifyDoubleRun(seed, best.actions);
  const elapsedMs = Date.now() - t0;

  return {
    seed,
    evals: stageAEvals + stageBEvals + archetypes.length + 1,
    search_ms: elapsedMs,
    baseVerify,
    baseActions: baseRes.actions,
    tasVerify,
    tasActions: best.actions,
    tasSource: best.source,
  };
}

const seeds = (process.env.KOALA_SEEDS || "42,99").split(",").map((x) => Number(x.trim()));
const summary = [];

for (const seed of seeds) {
  console.log(`\n=== Solving Shik3i/KoalaTower seed=${seed} ===`);
  const res = solveSeed(seed, {
    stageAEvals: Number(process.env.KOALA_STAGE_A || 160),
    stageBEvals: Number(process.env.KOALA_STAGE_B || 420),
  });

  const baseFile = `ext_js_koala_tower_tier1_front1_fresh_baseline_cheapest_seed${seed}.json`;
  const tasFile = `ext_js_koala_tower_tier1_front1_fresh_tas_seq_evo_seed${seed}.json`;

  const baseJson = buildReplayJson({
    seed,
    actions: res.baseActions,
    agentId: "baseline_cheapest",
    solver: "baseline_cheapest",
    verify: res.baseVerify,
    notes: "Fresh Tier 1 Front 1 run; greedy cheapest starter upgrade policy at fixed 60 Hz.",
    extra: { search_evals: 1, search_ms: 0 },
  });

  const tasJson = buildReplayJson({
    seed,
    actions: res.tasActions,
    agentId: "tas_seq_evo",
    solver: "tas_seq_evo",
    verify: res.tasVerify,
    notes: `Fresh Tier 1 Front 1 run; 2-stage weighted-policy + direct upgrade-sequence evolutionary TAS search (${res.evals} evals, best=${res.tasSource}).`,
    extra: {
      search_evals: res.evals,
      search_ms: res.search_ms,
      best_source: res.tasSource,
      delta_waves_cleared: res.tasVerify.snap.waves_cleared - res.baseVerify.snap.waves_cleared,
      delta_kills: res.tasVerify.snap.kills - res.baseVerify.snap.kills,
      delta_score: res.tasVerify.snap.final_score - res.baseVerify.snap.final_score,
      delta_coins: res.tasVerify.snap.coins - res.baseVerify.snap.coins,
    },
  });

  fs.writeFileSync(path.join(OUT_DIR, baseFile), JSON.stringify(baseJson, null, 2) + "\n");
  fs.writeFileSync(path.join(OUT_DIR, tasFile), JSON.stringify(tasJson, null, 2) + "\n");

  const row = {
    seed,
    evals: res.evals,
    search_ms: res.search_ms,
    baseline: {
      file: baseFile,
      verified_double_run: res.baseVerify.verified_double_run,
      waves_cleared: res.baseVerify.snap.waves_cleared,
      wave_reached: res.baseVerify.snap.wave_reached,
      kills: res.baseVerify.snap.kills,
      bosses_defeated: res.baseVerify.snap.bosses_defeated,
      coins: res.baseVerify.snap.coins,
      tower_damage_taken: res.baseVerify.snap.tower_damage_taken,
      final_score: res.baseVerify.snap.final_score,
      action_count: res.baseActions.length,
      rejected_commands: res.baseVerify.snap.rejected_commands,
      determinism_hash: res.baseVerify.determinism_hash,
      actions_sha256: res.baseVerify.actions_sha256,
    },
    tas: {
      file: tasFile,
      source: res.tasSource,
      verified_double_run: res.tasVerify.verified_double_run,
      waves_cleared: res.tasVerify.snap.waves_cleared,
      wave_reached: res.tasVerify.snap.wave_reached,
      kills: res.tasVerify.snap.kills,
      bosses_defeated: res.tasVerify.snap.bosses_defeated,
      coins: res.tasVerify.snap.coins,
      tower_damage_taken: res.tasVerify.snap.tower_damage_taken,
      final_score: res.tasVerify.snap.final_score,
      action_count: res.tasActions.length,
      rejected_commands: res.tasVerify.snap.rejected_commands,
      determinism_hash: res.tasVerify.determinism_hash,
      actions_sha256: res.tasVerify.actions_sha256,
      final_levels: res.tasVerify.snap.final_levels,
    },
  };
  summary.push(row);
  console.log(JSON.stringify(row, null, 2));
}

fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log("\nDone! Summary written to", path.join(OUT_DIR, "summary.json"));
