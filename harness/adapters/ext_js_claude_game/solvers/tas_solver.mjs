import { runSimulation, UPGRADE_TYPES, mulberry32 } from "../core/sim_runner.mjs";

function isBetter(a, b, higherIsBetter) {
  if (!b) return true;
  // Always prefer solved (clearing all target waves) first
  if (a.solved !== b.solved) return a.solved;

  if (!higherIsBetter) {
    // prestige_wave10: prefer 0 damage/leaks, then fewest frames, then highest score
    const aZero = a.damageTaken === 0;
    const bZero = b.damageTaken === 0;
    if (a.solved && b.solved && aZero !== bZero) return aZero;
    if (a.solved && b.solved) {
      if (a.frames !== b.frames) return a.frames < b.frames;
      if (a.damageTaken !== b.damageTaken) return a.damageTaken < b.damageTaken;
      return a.score > b.score;
    }
    // Neither solved: prefer higher wave, higher score, longer survival
    if (a.maxWave !== b.maxWave) return a.maxWave > b.maxWave;
    if (a.score !== b.score) return a.score > b.score;
    return a.frames > b.frames;
  } else {
    // fresh_survival: prefer highest score, then highest wave, then lowest damage, then longest/cleanest
    if (a.score !== b.score) return a.score > b.score;
    if (a.maxWave !== b.maxWave) return a.maxWave > b.maxWave;
    if (a.damageTaken !== b.damageTaken) return a.damageTaken < b.damageTaken;
    return a.frames > b.frames;
  }
}

function makeParamPolicy(cfg) {
  return (game, st, costs, frame) => {
    const acts = [];
    // Active ability: speedBoost
    if (
      cfg.useBoost &&
      !st.speedBoostActive &&
      st.speedBoostCooldown <= 0 &&
      st.enemyCount >= cfg.boostMinEnemies &&
      st.wave >= cfg.boostMinWave
    ) {
      acts.push({ op: "speed_boost" });
    }

    // Frame-exact upgrade check (every frame, or every pollInterval)
    if (frame % cfg.pollInterval === 0) {
      const levels = st.upgradeLevels || {};
      const hpRatio = st.maxHealth > 0 ? st.health / st.maxHealth : 1;

      let chosen = null;

      // 1. Emergency survivability check
      if (hpRatio < cfg.hpPanic && st.gold >= costs.maxHealth && cfg.panicBuyHp) {
        chosen = "maxHealth";
      } else if (hpRatio < cfg.hpPanic && st.gold >= costs.healthRegen && cfg.panicBuyRegen) {
        chosen = "healthRegen";
      }

      // 2. Priority list or weighted cost-efficiency scoring
      if (!chosen && cfg.mode === "priority") {
        const order = st.wave < cfg.lateWave ? cfg.earlyOrder : cfg.lateOrder;
        for (const t of order) {
          if ((levels[t] || 0) >= (cfg.caps[t] ?? 999)) continue;
          if (st.gold >= costs[t]) {
            chosen = t;
            break;
          }
          if (cfg.saveForTop && t === order[0] && costs[t] <= st.gold * cfg.saveFactor) {
            break;
          }
        }
      } else if (!chosen && cfg.mode === "weighted") {
        let bestScore = -Infinity;
        for (const t of UPGRADE_TYPES) {
          const lv = levels[t] || 0;
          if (lv >= (cfg.caps[t] ?? 999)) continue;
          const cost = costs[t];
          if (st.gold < cost) continue;
          const w = (st.wave < cfg.lateWave ? cfg.earlyW[t] : cfg.lateW[t]) || 0;
          if (w <= 0) continue;
          const val = w / Math.pow(cost, cfg.costExp);
          if (val > bestScore) {
            bestScore = val;
            chosen = t;
          }
        }
      } else if (!chosen && cfg.mode === "scripted") {
        const idx = cfg._idx || 0;
        if (idx < cfg.buildOrder.length) {
          const target = cfg.buildOrder[idx];
          if (st.gold >= costs[target]) {
            chosen = target;
            cfg._idx = idx + 1;
          }
        } else {
          // Fallback to weighted
          let bestScore = -Infinity;
          for (const t of UPGRADE_TYPES) {
            const cost = costs[t];
            if (st.gold < cost) continue;
            const w = cfg.lateW[t] || 0;
            const val = w / Math.pow(cost, cfg.costExp);
            if (val > bestScore) {
              bestScore = val;
              chosen = t;
            }
          }
        }
      }

      if (chosen) {
        acts.push({ op: "upgrade", type: chosen });
      }
    }

    return acts.length > 0 ? acts : null;
  };
}

export function solveTAS(scenarioKey, seed, higherIsBetter) {
  const rng = mulberry32(seed * 7919 + 1337);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const randRange = (lo, hi) => lo + rng() * (hi - lo);

  const candidates = [];

  // Hand-crafted strong seed policies
  const seedOrders = [
    ["damage", "fireRate", "range", "maxHealth", "healthRegen", "goldPerRound", "interest"],
    ["fireRate", "damage", "range", "maxHealth", "healthRegen", "goldPerRound", "interest"],
    ["fireRate", "damage", "maxHealth", "range", "healthRegen", "goldPerRound", "interest"],
    ["maxHealth", "fireRate", "damage", "range", "healthRegen", "goldPerRound", "interest"],
    ["goldPerRound", "interest", "fireRate", "damage", "maxHealth", "range", "healthRegen"],
    ["interest", "goldPerRound", "damage", "fireRate", "maxHealth", "range", "healthRegen"],
    ["damage", "maxHealth", "fireRate", "healthRegen", "range", "goldPerRound", "interest"],
    ["fireRate", "range", "damage", "maxHealth", "healthRegen", "goldPerRound", "interest"],
    ["range", "fireRate", "damage", "maxHealth", "healthRegen", "goldPerRound", "interest"],
  ];

  for (const order of seedOrders) {
    for (const saveForTop of [false, true]) {
      for (const boostMinEnemies of [1, 2]) {
        candidates.push({
          name: `prio_${order[0]}_${order[1]}`,
          mode: "priority",
          pollInterval: 1,
          useBoost: true,
          boostMinEnemies,
          boostMinWave: 1,
          hpPanic: 0.45,
          panicBuyHp: true,
          panicBuyRegen: true,
          lateWave: 5,
          earlyOrder: order,
          lateOrder: order,
          caps: { interest: 4, goldPerRound: 4 },
          saveForTop,
          saveFactor: 1.8,
        });
      }
    }
  }

  // Targeted scripted openers for Wave 1-4 snowballing
  const openers = [
    ["fireRate", "fireRate", "damage", "fireRate", "range", "damage"],
    ["damage", "fireRate", "damage", "fireRate", "maxHealth", "range"],
    ["fireRate", "damage", "range", "fireRate", "damage", "maxHealth"],
    ["maxHealth", "fireRate", "damage", "maxHealth", "fireRate", "damage"],
    ["goldPerRound", "fireRate", "damage", "fireRate", "maxHealth", "damage"],
    ["interest", "fireRate", "damage", "maxHealth", "fireRate", "damage"],
    ["damage", "damage", "fireRate", "fireRate", "maxHealth", "maxHealth"],
    ["range", "fireRate", "damage", "fireRate", "damage", "maxHealth"],
  ];
  for (const buildOrder of openers) {
    candidates.push({
      name: `scripted_${buildOrder[0]}_${buildOrder[1]}`,
      mode: "scripted",
      buildOrder,
      pollInterval: 1,
      useBoost: true,
      boostMinEnemies: 1,
      boostMinWave: 1,
      hpPanic: 0.4,
      panicBuyHp: true,
      panicBuyRegen: true,
      lateWave: 4,
      caps: {},
      costExp: 0.9,
      lateW: { damage: 2.0, fireRate: 2.4, maxHealth: 1.4, healthRegen: 0.8, range: 1.1, goldPerRound: 0.6, interest: 0.5 },
    });
  }

  // 220 randomized weighted/priority policies
  for (let i = 0; i < 220; i++) {
    const mode = i % 2 === 0 ? "weighted" : "priority";
    if (mode === "weighted") {
      const earlyW = {};
      const lateW = {};
      for (const t of UPGRADE_TYPES) {
        earlyW[t] = randRange(0, 3.0);
        lateW[t] = randRange(0, 3.0);
      }
      candidates.push({
        name: `rand_w_${i}`,
        mode: "weighted",
        pollInterval: 1,
        useBoost: true,
        boostMinEnemies: pick([1, 1, 1, 2, 3]),
        boostMinWave: pick([1, 1, 1, 2, 3]),
        hpPanic: randRange(0.15, 0.75),
        panicBuyHp: rng() > 0.3,
        panicBuyRegen: rng() > 0.5,
        lateWave: pick([3, 4, 5, 6, 7]),
        earlyW,
        lateW,
        costExp: randRange(0.5, 1.5),
        caps: {
          interest: pick([0, 1, 2, 3, 5, 99]),
          goldPerRound: pick([0, 1, 2, 3, 5, 99]),
          range: pick([2, 4, 6, 99]),
          healthRegen: pick([0, 1, 3, 5, 99]),
        },
      });
    } else {
      const earlyOrder = [...UPGRADE_TYPES].sort(() => rng() - 0.5);
      const lateOrder = [...UPGRADE_TYPES].sort(() => rng() - 0.5);
      candidates.push({
        name: `rand_p_${i}`,
        mode: "priority",
        pollInterval: 1,
        useBoost: true,
        boostMinEnemies: pick([1, 1, 2, 3]),
        boostMinWave: pick([1, 1, 2]),
        hpPanic: randRange(0.15, 0.75),
        panicBuyHp: rng() > 0.3,
        panicBuyRegen: rng() > 0.5,
        lateWave: pick([3, 4, 5, 6, 7]),
        earlyOrder,
        lateOrder,
        saveForTop: rng() > 0.4,
        saveFactor: randRange(1.2, 3.0),
        caps: {
          interest: pick([0, 1, 2, 3, 5, 99]),
          goldPerRound: pick([0, 1, 2, 3, 5, 99]),
          range: pick([2, 4, 6, 99]),
          healthRegen: pick([0, 1, 3, 5, 99]),
        },
      });
    }
  }

  let best = null;
  let bestCfgName = "none";
  let evals = 0;

  for (const cfg of candidates) {
    const res = runSimulation({
      scenarioKey,
      seed,
      policy: makeParamPolicy(cfg),
      recordTrace: false,
    });
    evals++;
    if (isBetter(res, best, higherIsBetter)) {
      best = res;
      bestCfgName = cfg.name;
    }
  }

  // Stage 2: Local tape mutation / hill-climbing around best action tape
  // Mutate upgrade types, nudge speedBoost frames, swap upgrade pairs
  let improvements = 0;
  let tape = best.actions.map((a) => ({ ...a }));
  const mutations = 80;

  for (let m = 0; m < mutations; m++) {
    const cand = tape.map((a) => ({ ...a }));
    if (cand.length === 0) break;
    const opKind = m % 4;
    const upIdxs = cand.map((a, i) => (a.op === "upgrade" ? i : -1)).filter((i) => i >= 0);
    const boostIdxs = cand.map((a, i) => (a.op === "speed_boost" ? i : -1)).filter((i) => i >= 0);

    if (opKind === 0 && upIdxs.length > 0) {
      // Mutate one upgrade type
      const i = pick(upIdxs);
      cand[i].type = pick(UPGRADE_TYPES);
    } else if (opKind === 1 && boostIdxs.length > 0) {
      // Nudge a speed_boost frame
      const i = pick(boostIdxs);
      const delta = pick([-60, -30, -15, -6, 6, 15, 30, 60]);
      cand[i].frame = Math.max(0, cand[i].frame + delta);
      cand.sort((a, b) => a.frame - b.frame);
    } else if (opKind === 2 && upIdxs.length >= 2) {
      // Swap two upgrade types
      const i = pick(upIdxs);
      const j = pick(upIdxs);
      if (i !== j) {
        const tmp = cand[i].type;
        cand[i].type = cand[j].type;
        cand[j].type = tmp;
      }
    } else if (opKind === 3 && upIdxs.length > 0) {
      // Drop one upgrade to save gold for later or nudge earlier
      const i = pick(upIdxs);
      if (rng() > 0.5) {
        cand.splice(i, 1);
      } else {
        const delta = pick([-18, -6, 6, 18]);
        cand[i].frame = Math.max(0, cand[i].frame + delta);
        cand.sort((a, b) => a.frame - b.frame);
      }
    }

    const res = runSimulation({
      scenarioKey,
      seed,
      actionsTape: cand,
      recordTrace: false,
    });
    evals++;
    if (isBetter(res, best, higherIsBetter)) {
      best = res;
      tape = res.actions.map((a) => ({ ...a }));
      improvements++;
    }
  }

  return {
    result: best,
    searchMeta: {
      bestCfgName,
      evals,
      tapeImprovements: improvements,
    },
  };
}
