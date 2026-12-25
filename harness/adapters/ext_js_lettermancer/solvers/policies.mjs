/**
 * Deterministic solver policies for ext_js_lettermancer.
 * Zero Math.random, zero Date.now, zero DOM, zero rule modifications.
 * All policies drive @lettermancer/engine RunMachine exclusively through dispatch().
 */
import {
  RunMachine,
  STEP_MS,
  makeRng,
  musesHeld,
  playRun,
  runScore,
} from "../core/engine.mjs";

const BY_FREQUENCY = "eisntraolcdgupmhybfvwkxqjz";

/** Advance timestamp so c.correct / 5 / (at / 60000) stays <= targetWpm and gap >= minGapMs. */
function legalKeyAt(currentTime, currentCorrect, targetWpm, minGapMs = 25) {
  const minByGap = currentTime + minGapMs;
  const minByWpm = Math.ceil(((currentCorrect + 1) * 12000) / targetWpm);
  const raw = Math.max(minByGap, minByWpm);
  return Math.ceil(raw / STEP_MS) * STEP_MS;
}

function pickTargetEnemy(enemies, mode) {
  if (enemies.length === 1) return enemies[0];
  if (mode === "threat") {
    return enemies.reduce((a, b) =>
      b.intent / b.intentMs > a.intent / a.intentMs ? b : a,
    );
  }
  if (mode === "shortest") {
    return enemies.reduce((a, b) => {
      const da = a.word.length - b.word.length;
      if (da !== 0) return da < 0 ? a : b;
      return a.hp < b.hp ? a : b;
    });
  }
  if (mode === "highest_hp") {
    return enemies.reduce((a, b) => (b.hp > a.hp ? b : a));
  }
  if (mode === "priority") {
    const score = (e) => {
      let s = (e.intent / Math.max(1, e.intentMs)) * 2;
      if (e.traits.includes("healer")) s += 3.0;
      if (e.traits.includes("summoner")) s += 2.5;
      if (e.traits.includes("warden")) s += 2.0;
      if (e.traits.includes("splitter")) s += 1.5;
      if (e.traits.includes("thief")) s += 1.2;
      if (e.traits.includes("enrage")) s += 1.0;
      if (e.traits.includes("shifter")) s += 0.8;
      s += Math.max(0, 10 - e.word.length) * 0.15;
      return s;
    };
    return enemies.reduce((a, b) => (score(b) > score(a) ? b : a));
  }
  return enemies.reduce((a, b) => {
    const sa = a.hp + a.word.length * 2;
    const sb = b.hp + b.word.length * 2;
    return sb < sa ? b : a;
  });
}

function chooseInstallKey(run, mod, strategy) {
  if (strategy === "discard_dmg") {
    if (mod === "glass" || mod === "ember" || mod === "spark") return null;
    if (mod === "ward" || mod === "frost" || mod === "gold" || mod === "echo") {
      for (const k of BY_FREQUENCY) if (run.keyMods[k]?.some((b) => b.mod === mod)) return k;
      for (const k of BY_FREQUENCY) if ((run.keyMods[k]?.length ?? 0) < 2) return k;
    }
    return null;
  }
  if (strategy === "rare_keys") {
    const rev = [...BY_FREQUENCY].reverse().join("");
    for (const k of rev) if (run.keyMods[k]?.some((b) => b.mod === mod)) return k;
    for (const k of rev) if ((run.keyMods[k]?.length ?? 0) < 2) return k;
    return "z";
  }
  for (const k of BY_FREQUENCY) if (run.keyMods[k]?.some((b) => b.mod === mod)) return k;
  for (const k of BY_FREQUENCY) if ((run.keyMods[k]?.length ?? 0) < 2) return k;
  return "e";
}

function chooseDoorTas(run, doors, weights, rng) {
  const held = musesHeld(run.keyMods, run.blessings);
  const low = run.hp < run.maxHp * weights.lowHpFrac;
  const score = (d) => {
    let s = rng ? rng() * weights.jitter : 0;
    if (d.node === "elite") s += low ? -10 : weights.elite;
    if (d.node === "fight") s += weights.fight;
    if (d.node === "shop") s += low && run.coins >= 6 ? 10 : run.coins >= 20 ? weights.shopRich : weights.shop;
    if (d.node === "event") s += weights.event;
    if (d.reward?.kind === "muse") s += held.has(d.reward.muse) ? weights.museHeld : weights.museNew;
    if (d.reward?.kind === "relic") s += weights.relic;
    if (d.reward?.kind === "heal") s += low ? 12 : weights.heal;
    if (d.reward?.kind === "coins") s += weights.coins;
    return s;
  };
  let best = 0;
  for (let i = 1; i < doors.length; i++) {
    if (score(doors[i]) > score(doors[best])) best = i;
  }
  return best;
}

function chooseOfferTas(run, view, offerMode, rng) {
  if (!view.offers.length) return -1;
  if (offerMode === "skip_power") {
    const healIdx = view.offers.findIndex((o) => o.kind === "heal" || o.kind === "coins");
    if (healIdx >= 0) return healIdx;
    const defIdx = view.offers.findIndex(
      (o) => o.kind === "power" && (o.mod === "ward" || o.mod === "frost" || o.mod === "gold"),
    );
    if (defIdx >= 0) return defIdx;
    return -1;
  }
  const held = musesHeld(run.keyMods, run.blessings);
  const dmgRank =
    offerMode === "damage"
      ? { glass: 5.0, ember: 4.5, spark: 4.0, echo: 3.5, frost: 2.5, gold: 2.0, ward: 1.5 }
      : offerMode === "sustain"
        ? { ward: 5.0, frost: 4.5, gold: 4.0, echo: 3.0, ember: 2.0, spark: 1.5, glass: 1.0 }
        : { glass: 3.5, ember: 3.5, spark: 3.5, echo: 3.2, frost: 3.2, ward: 3.0, gold: 3.0 };
  let best = 0;
  let bestScore = -1e9;
  view.offers.forEach((o, i) => {
    let s = rng ? rng() * 0.25 : 0;
    if (o.kind === "power") {
      s += 2.0 + o.rarity * 1.4 + (dmgRank[o.mod] ?? 1.0);
    } else if (o.kind === "blessing") {
      s += (offerMode === "damage" ? 4.5 : 3.5) + (held.size > 0 ? 0.5 : 0);
    } else if (o.kind === "relic") {
      s += offerMode === "skip_power" ? 2.0 : 4.2;
    } else if (o.kind === "heal") {
      s += run.hp < run.maxHp * 0.5 ? 8.0 : 0.5;
    } else if (o.kind === "coins") {
      s += 1.5;
    }
    if (s > bestScore) {
      best = i;
      bestScore = s;
    }
  });
  return best;
}

/** Play one full deterministic run with the baseline bot (matching upstream sim.ts). */
export function runBaseline(config) {
  return playRun(config, {
    wpm: 75,
    accuracy: 0.96,
    reactMs: 350,
    rng: makeRng(config.seed + 1000),
  });
}

/** Play one full deterministic run with a parameterized TAS policy. */
export function runTasPolicy(config, params) {
  const {
    targetWpm = 249.5,
    minGapMs = 25,
    targetMode = "shortest",
    installStrategy = "speed_stack",
    offerMode = "damage",
    doorWeights = {
      elite: 3.0,
      fight: 2.0,
      shop: -1.0,
      shopRich: 1.5,
      event: 0.5,
      museHeld: 3.0,
      museNew: 2.0,
      relic: 3.5,
      heal: 0.2,
      coins: 1.0,
      lowHpFrac: 0.4,
      jitter: 0.0,
    },
    shopMode = "aggressive",
    eventMode = "greedy",
    rerollMode = "never",
    rngSeedOffset = 7777,
    useShadowShifterGuard = false,
  } = params;

  const rng = doorWeights.jitter > 0 || offerMode === "random" ? makeRng(config.seed + rngSeedOffset) : null;
  const m = new RunMachine(config);
  let guard = 0;

  while (m.view.kind !== "over" && guard++ < 250000) {
    const v = m.view;
    const run = m.run;

    if (v.kind === "combat") {
      const c = v.combat;
      const t = c.enemies.find((e) => e.id === c.targetId);
      const e = t ?? pickTargetEnemy(c.enemies, targetMode);
      let expected = e.word[t ? c.typed.length : 0];
      if (!expected) {
        expected = c.enemies[0].word[0];
      }
      const at = legalKeyAt(c.time, c.correct, targetWpm, minGapMs);

      if (useShadowShifterGuard) {
        const probe = RunMachine.replay(config, [...m.actions, { t: "time", at }]);
        if (probe.view.kind === "combat") {
          const pc = probe.view.combat;
          const pt = pc.enemies.find((x) => x.id === pc.targetId);
          if (pt && pt.word[pc.typed.length]) {
            expected = pt.word[pc.typed.length];
          } else if (pc.enemies.length > 0) {
            const pe = pickTargetEnemy(pc.enemies, targetMode);
            expected = pe.word[0];
          }
        }
      }

      m.dispatch({ t: "key", k: expected, at });
    } else if (v.kind === "challenge") {
      const expected = v.text[v.typed.length];
      const at = legalKeyAt(v.time, v.typed.length, targetWpm, minGapMs);
      m.dispatch({ t: "key", k: expected, at });
    } else if (v.kind === "doors") {
      const i = chooseDoorTas(run, v.doors, doorWeights, rng);
      m.dispatch({ t: "door", i });
    } else if (v.kind === "reward") {
      if (
        rerollMode === "weak" &&
        v.canReroll &&
        !v.offers.some((o) => o.kind === "blessing" || (o.kind === "power" && o.rarity >= 2))
      ) {
        m.dispatch({ t: "reroll" });
        continue;
      }
      const i = chooseOfferTas(run, v, offerMode, rng);
      m.dispatch({ t: "pick", i });
    } else if (v.kind === "install") {
      const k = chooseInstallKey(run, v.mod.mod, installStrategy);
      m.dispatch({ t: "install", k });
    } else if (v.kind === "shop") {
      if (shopMode === "skip") {
        m.dispatch({ t: "leave" });
        continue;
      }
      const buyIdx = v.items.findIndex((it) => {
        if (it.sold || it.cost > run.coins) return false;
        if (it.kind === "heal") return run.hp < run.maxHp * (shopMode === "sustain" ? 0.8 : 0.45);
        if (shopMode === "no_power" && it.kind === "power") return false;
        return true;
      });
      if (buyIdx >= 0) m.dispatch({ t: "buy", i: buyIdx });
      else m.dispatch({ t: "leave" });
    } else if (v.kind === "event") {
      if (v.outcome !== null) {
        m.dispatch({ t: "leave" });
      } else {
        let idx = v.options.findIndex((o) => o.enabled);
        if (eventMode === "safe" && v.id === "shrine" && run.hp < 25) {
          idx = v.options.length - 1;
        } else if (eventMode === "last") {
          for (let i = v.options.length - 1; i >= 0; i--) {
            if (v.options[i].enabled) {
              idx = i;
              break;
            }
          }
        }
        m.dispatch({ t: "option", i: idx >= 0 ? idx : 0 });
      }
    }
  }

  return m;
}

/** Deterministic search over curated policy grid + jittered restarts. */
export function searchBestTas(config, objective = "score", numJittered = 48) {
  const candidates = [];

  const baseDoorProfiles = [
    {
      name: "elite_hunter",
      elite: 5.0,
      fight: 3.0,
      shop: -2.0,
      shopRich: 0.0,
      event: -1.0,
      museHeld: 3.0,
      museNew: 2.0,
      relic: 4.0,
      heal: 0.5,
      coins: 1.5,
      lowHpFrac: 0.35,
      jitter: 0.0,
    },
    {
      name: "fight_farm",
      elite: 4.0,
      fight: 5.0,
      shop: -3.0,
      shopRich: -1.0,
      event: -2.0,
      museHeld: 1.5,
      museNew: 1.0,
      relic: 2.0,
      heal: 1.0,
      coins: 1.0,
      lowHpFrac: 0.3,
      jitter: 0.0,
    },
    {
      name: "balanced",
      elite: 3.0,
      fight: 2.0,
      shop: -0.5,
      shopRich: 1.5,
      event: 1.0,
      museHeld: 3.0,
      museNew: 2.0,
      relic: 3.0,
      heal: 0.5,
      coins: 1.0,
      lowHpFrac: 0.45,
      jitter: 0.0,
    },
    {
      name: "event_relic",
      elite: 3.5,
      fight: 1.0,
      shop: 0.0,
      shopRich: 2.0,
      event: 4.0,
      museHeld: 3.0,
      museNew: 2.0,
      relic: 4.5,
      heal: 0.0,
      coins: 1.5,
      lowHpFrac: 0.4,
      jitter: 0.0,
    },
  ];

  const targets = ["shortest", "highest_hp", "threat", "priority"];
  const installs =
    objective === "speed"
      ? ["speed_stack"]
      : ["speed_stack", "rare_keys", "discard_dmg"];
  const offers =
    objective === "speed"
      ? ["damage", "balanced"]
      : ["damage", "sustain", "skip_power", "balanced"];
  const shops =
    objective === "speed"
      ? ["aggressive", "skip"]
      : ["aggressive", "skip", "no_power"];

  for (const dp of baseDoorProfiles) {
    for (const targetMode of targets) {
      for (const installStrategy of installs) {
        for (const offerMode of offers) {
          for (const shopMode of shops) {
            candidates.push({
              targetWpm: 249.5,
              targetMode,
              installStrategy,
              offerMode,
              doorWeights: dp,
              shopMode,
              eventMode: "greedy",
              rerollMode: "weak",
              rngSeedOffset: 0,
            });
          }
        }
      }
    }
  }

  for (let j = 0; j < numJittered; j++) {
    const dp = baseDoorProfiles[j % baseDoorProfiles.length];
    candidates.push({
      targetWpm: 249.5,
      targetMode: targets[j % targets.length],
      installStrategy: installs[j % installs.length],
      offerMode: offers[(j >> 1) % offers.length],
      doorWeights: { ...dp, jitter: 3.0 },
      shopMode: shops[(j >> 2) % shops.length],
      eventMode: j % 2 === 0 ? "greedy" : "last",
      rerollMode: j % 3 === 0 ? "weak" : "never",
      rngSeedOffset: 5000 + j * 131,
    });
  }

  const isBetter = (a, b) => {
    if (!b) return true;
    const aWon = a.machine.run.result === "won";
    const bWon = b.machine.run.result === "won";
    if (aWon !== bWon) return aWon;
    if (objective === "speed") {
      if (a.machine.run.totals.activeMs !== b.machine.run.totals.activeMs) {
        return a.machine.run.totals.activeMs < b.machine.run.totals.activeMs;
      }
      return a.score > b.score;
    }
    if (a.score !== b.score) return a.score > b.score;
    return a.machine.run.totals.activeMs < b.machine.run.totals.activeMs;
  };

  let best = null;
  let evaluated = 0;
  for (const params of candidates) {
    const machine = runTasPolicy(config, params);
    const score = runScore(machine.run);
    evaluated++;
    const cand = { machine, score, params };
    if (isBetter(cand, best)) {
      best = cand;
    }
  }

  // Re-run winning params with exact shadow shifter guard so final replay has 0 avoidable errors.
  const finalMachine = runTasPolicy(config, { ...best.params, useShadowShifterGuard: true });
  return { machine: finalMachine, score: runScore(finalMachine.run), params: best.params, evaluated };
}
