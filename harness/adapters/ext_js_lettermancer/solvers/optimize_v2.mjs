#!/usr/bin/env node
/**
 * v2 TAS optimizer for ext_js_lettermancer (masabinhok/lettermancer, commit 77462744).
 * Two-stage optimization:
 *   Stage A: Expanded deterministic policy grid + randomized weight restarts.
 *   Stage B: Seed-specific decision-tape local/evolutionary search over exact
 *            door, reward/reroll, keyMod install, shop, event, and per-fight
 *            target choices, keeping 100% accuracy and upstream verifyRun() ok.
 *
 * Strictly zero rule modifications, zero Math.random, zero Date.now in simulation.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ACTS,
  ROOMS_PER_ACT,
  RULES_VERSION,
  RunMachine,
  STEP_MS,
  makeRng,
  musesHeld,
  newRunConfig,
  runScore,
  verifyRun,
} from "../core/engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADAPTER_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(ADAPTER_DIR, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");

const GAME_ID = "ext_js_lettermancer";
const COMMIT_SHA = "77462744";
const TICK_RATE_HZ = Math.round(1000 / STEP_MS);
const BY_FREQUENCY = "eisntraolcdgupmhybfvwkxqjz";
const RARE_KEYS = [...BY_FREQUENCY].reverse().join("");

const TARGET_MODES = [
  "shortest",
  "longest",
  "highest_hp",
  "lowest_hp",
  "threat",
  "priority",
  "reverse_priority",
  "save_summoner",
  "save_healer",
  "save_warden",
];

function sha256Prefixed(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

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
      b.intent / Math.max(1, b.intentMs) > a.intent / Math.max(1, a.intentMs) ? b : a,
    );
  }
  if (mode === "shortest") {
    return enemies.reduce((a, b) => {
      const da = a.word.length - b.word.length;
      if (da !== 0) return da < 0 ? a : b;
      return a.hp < b.hp ? a : b;
    });
  }
  if (mode === "longest") {
    return enemies.reduce((a, b) => {
      const da = b.word.length - a.word.length;
      if (da !== 0) return da < 0 ? a : b;
      return b.hp > a.hp ? b : a;
    });
  }
  if (mode === "highest_hp") {
    return enemies.reduce((a, b) => (b.hp > a.hp ? b : a));
  }
  if (mode === "lowest_hp") {
    return enemies.reduce((a, b) => (b.hp < a.hp ? b : a));
  }
  if (mode === "save_summoner") {
    const non = enemies.filter((e) => !e.traits.includes("summoner"));
    const pool = non.length ? non : enemies;
    return pool.reduce((a, b) => (b.hp > a.hp ? b : a));
  }
  if (mode === "save_healer") {
    const non = enemies.filter((e) => !e.traits.includes("healer"));
    const pool = non.length ? non : enemies;
    return pool.reduce((a, b) => (b.hp > a.hp ? b : a));
  }
  if (mode === "save_warden") {
    const non = enemies.filter((e) => !e.traits.includes("warden"));
    const pool = non.length ? non : enemies;
    return pool.reduce((a, b) => (b.hp > a.hp ? b : a));
  }
  const priScore = (e) => {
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
  if (mode === "reverse_priority") {
    return enemies.reduce((a, b) => (priScore(b) < priScore(a) ? b : a));
  }
  if (mode === "priority") {
    return enemies.reduce((a, b) => (priScore(b) > priScore(a) ? b : a));
  }
  return enemies.reduce((a, b) =>
    a.hp + a.word.length * 2 <= b.hp + b.word.length * 2 ? a : b,
  );
}

function chooseInstallKey(run, mod, strategy) {
  if (strategy === "discard_all") return null;
  if (strategy === "discard_dmg") {
    if (mod === "glass" || mod === "ember" || mod === "spark") return null;
    if (mod === "ward" || mod === "frost" || mod === "gold" || mod === "echo") {
      for (const k of BY_FREQUENCY) if (run.keyMods[k]?.some((b) => b.mod === mod)) return k;
      for (const k of BY_FREQUENCY) if ((run.keyMods[k]?.length ?? 0) < 2) return k;
    }
    return null;
  }
  if (strategy === "def_only_freq") {
    if (mod === "ward" || mod === "frost" || mod === "gold") {
      for (const k of BY_FREQUENCY) if (run.keyMods[k]?.some((b) => b.mod === mod)) return k;
      for (const k of BY_FREQUENCY) if ((run.keyMods[k]?.length ?? 0) < 2) return k;
    }
    return null;
  }
  if (strategy === "dmg_only_freq") {
    if (mod === "glass" || mod === "ember" || mod === "spark" || mod === "echo") {
      for (const k of BY_FREQUENCY) if (run.keyMods[k]?.some((b) => b.mod === mod)) return k;
      for (const k of BY_FREQUENCY) if ((run.keyMods[k]?.length ?? 0) < 2) return k;
    }
    return null;
  }
  if (strategy === "rare_keys") {
    for (const k of RARE_KEYS) if (run.keyMods[k]?.some((b) => b.mod === mod)) return k;
    for (const k of RARE_KEYS) if ((run.keyMods[k]?.length ?? 0) < 2) return k;
    return "z";
  }
  if (strategy === "stack_e") {
    if ((run.keyMods["e"]?.length ?? 0) < 2) return "e";
    for (const k of BY_FREQUENCY) if (run.keyMods[k]?.some((b) => b.mod === mod)) return k;
    for (const k of BY_FREQUENCY) if ((run.keyMods[k]?.length ?? 0) < 2) return k;
    return "e";
  }
  // speed_stack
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
  if (offerMode === "skip_all") return -1;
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
    offerMode === "damage" || offerMode === "glass_first"
      ? { glass: offerMode === "glass_first" ? 7.0 : 5.0, ember: 4.5, spark: 4.0, echo: 3.5, frost: 2.5, gold: 2.0, ward: 1.5 }
      : offerMode === "sustain"
        ? { ward: 5.0, frost: 4.5, gold: 4.0, echo: 3.0, ember: 2.0, spark: 1.5, glass: 1.0 }
        : { glass: 3.5, ember: 3.5, spark: 3.5, echo: 3.2, frost: 3.2, ward: 3.0, gold: 3.0 };
  let best = 0;
  let bestScore = -1e9;
  view.offers.forEach((o, i) => {
    let s = rng ? rng() * 0.25 : 0;
    if (o.kind === "power") {
      s += (offerMode === "relic_first" || offerMode === "blessing_first" ? 1.5 : 2.0) + o.rarity * 1.4 + (dmgRank[o.mod] ?? 1.0);
    } else if (o.kind === "blessing") {
      s += (offerMode === "blessing_first" ? 8.0 : offerMode === "damage" ? 4.5 : 3.5) + (held.size > 0 ? 0.5 : 0);
    } else if (o.kind === "relic") {
      s += offerMode === "relic_first" ? 8.5 : 4.2;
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

/**
 * Run a full simulation with optional decision tape overrides.
 * When `recordTape` is true, records every non-combat decision and fight target mode.
 */
export function runTasV2(config, params, tape = null, recordTape = false) {
  const {
    targetWpm = 250.4,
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

  const rng = doorWeights.jitter > 0 ? makeRng(config.seed + rngSeedOffset) : null;
  const m = new RunMachine(config);
  let guard = 0;
  let decisionIdx = 0;
  let fightIdx = -1;
  let inCombat = false;
  const recorded = recordTape ? { decisions: [], fightTargets: [] } : null;

  while (m.view.kind !== "over" && guard++ < 250000) {
    const v = m.view;
    const run = m.run;

    if (v.kind === "combat") {
      if (!inCombat) {
        inCombat = true;
        fightIdx++;
        if (recordTape) {
          recorded.fightTargets.push(tape?.fightTargets?.[fightIdx] ?? targetMode);
        }
      }
      const fm = tape?.fightTargets?.[fightIdx] ?? targetMode;
      const c = v.combat;
      const t = c.enemies.find((e) => e.id === c.targetId);
      const e = t ?? pickTargetEnemy(c.enemies, fm);
      let expected = e.word[t ? c.typed.length : 0];
      if (!expected) expected = c.enemies[0].word[0];

      const at = legalKeyAt(c.time, c.correct, targetWpm, minGapMs);

      if (useShadowShifterGuard) {
        const probe = RunMachine.replay(config, [...m.actions, { t: "time", at }]);
        if (probe.view.kind === "combat") {
          const pc = probe.view.combat;
          const pt = pc.enemies.find((x) => x.id === pc.targetId);
          if (pt && pt.word[pc.typed.length]) expected = pt.word[pc.typed.length];
          else if (pc.enemies.length > 0) {
            const pe = pickTargetEnemy(pc.enemies, fm);
            expected = pe.word[0];
          }
        }
      }

      m.dispatch({ t: "key", k: expected, at });
      continue;
    }

    inCombat = false;

    if (v.kind === "challenge") {
      const expected = v.text[v.typed.length];
      const at = legalKeyAt(v.time, v.typed.length, targetWpm, minGapMs);
      m.dispatch({ t: "key", k: expected, at });
    } else if (v.kind === "doors") {
      const ov = tape?.decisions?.[decisionIdx];
      let i;
      if (ov && ov.kind === "door" && ov.val >= 0 && ov.val < v.doors.length) {
        i = ov.val;
      } else {
        i = chooseDoorTas(run, v.doors, doorWeights, rng);
      }
      if (recordTape) recorded.decisions.push({ kind: "door", val: i, max: v.doors.length });
      decisionIdx++;
      m.dispatch({ t: "door", i });
    } else if (v.kind === "reward") {
      const ov = tape?.decisions?.[decisionIdx];
      let doReroll = false;
      if (ov && ov.kind === "reward" && v.canReroll && ov.reroll) {
        doReroll = true;
      } else if (!ov || ov.kind !== "reward") {
        if (rerollMode === "always" && v.canReroll) doReroll = true;
        else if (
          rerollMode === "weak" &&
          v.canReroll &&
          !v.offers.some((o) => o.kind === "blessing" || (o.kind === "power" && o.rarity >= 2))
        ) {
          doReroll = true;
        }
      }
      if (doReroll) {
        if (recordTape) recorded.decisions.push({ kind: "reward", reroll: true, val: -1, max: v.offers.length, canReroll: true });
        decisionIdx++;
        m.dispatch({ t: "reroll" });
        continue;
      }
      let i;
      if (ov && ov.kind === "reward" && !ov.reroll && ov.val >= -1 && ov.val < v.offers.length) {
        i = ov.val;
      } else {
        i = chooseOfferTas(run, v, offerMode, rng);
      }
      if (recordTape) recorded.decisions.push({ kind: "reward", reroll: false, val: i, max: v.offers.length, canReroll: !!v.canReroll });
      decisionIdx++;
      m.dispatch({ t: "pick", i });
    } else if (v.kind === "install") {
      const ov = tape?.decisions?.[decisionIdx];
      let k;
      if (ov && ov.kind === "install") {
        k = ov.val;
      } else {
        k = chooseInstallKey(run, v.mod.mod, installStrategy);
      }
      if (recordTape) recorded.decisions.push({ kind: "install", val: k, mod: v.mod.mod });
      decisionIdx++;
      m.dispatch({ t: "install", k });
    } else if (v.kind === "shop") {
      const ov = tape?.decisions?.[decisionIdx];
      let buyIdx = -1;
      if (ov && ov.kind === "shop") {
        if (ov.val >= 0 && ov.val < v.items.length && !v.items[ov.val].sold && v.items[ov.val].cost <= run.coins) {
          buyIdx = ov.val;
        }
      } else if (shopMode !== "skip") {
        buyIdx = v.items.findIndex((it) => {
          if (it.sold || it.cost > run.coins) return false;
          if (it.kind === "heal") {
            if (shopMode === "relic_only") return false;
            return run.hp < run.maxHp * (shopMode === "sustain" || shopMode === "heal_only" ? 0.85 : 0.45);
          }
          if (shopMode === "heal_only") return false;
          if (shopMode === "no_power" && it.kind === "power") return false;
          if (shopMode === "relic_only" && it.kind !== "relic") return false;
          return true;
        });
      }
      if (recordTape) {
        recorded.decisions.push({
          kind: "shop",
          val: buyIdx,
          max: v.items.length,
        });
      }
      decisionIdx++;
      if (buyIdx >= 0) m.dispatch({ t: "buy", i: buyIdx });
      else m.dispatch({ t: "leave" });
    } else if (v.kind === "event") {
      if (v.outcome !== null) {
        m.dispatch({ t: "leave" });
      } else {
        const ov = tape?.decisions?.[decisionIdx];
        let idx = -1;
        if (ov && ov.kind === "event" && ov.val >= 0 && ov.val < v.options.length && v.options[ov.val].enabled) {
          idx = ov.val;
        } else {
          idx = v.options.findIndex((o) => o.enabled);
          if (eventMode === "safe" && v.id === "shrine" && run.hp < 25) {
            idx = v.options.length - 1;
          } else if (eventMode === "last") {
            for (let i = v.options.length - 1; i >= 0; i--) {
              if (v.options[i].enabled) {
                idx = i;
                break;
              }
            }
          } else if (eventMode === "second" && v.options[1]?.enabled) {
            idx = 1;
          }
        }
        if (recordTape) recorded.decisions.push({ kind: "event", val: idx >= 0 ? idx : 0, max: v.options.length });
        decisionIdx++;
        m.dispatch({ t: "option", i: idx >= 0 ? idx : 0 });
      }
    }
  }

  return { machine: m, recorded };
}

function cloneTape(t) {
  return {
    decisions: t.decisions.map((d) => ({ ...d })),
    fightTargets: [...t.fightTargets],
  };
}

function evalCand(config, params, tape, objective) {
  const { machine } = runTasV2(config, params, tape, false);
  const r = machine.run;
  const won = r.result === "won";
  const score = runScore(r);
  const activeMs = r.totals.activeMs;
  const errors = r.totals.errors;
  return { machine, won, score, activeMs, errors, params, tape };
}

function isBetter(a, b, objective) {
  if (!b) return true;
  if (a.won !== b.won) return a.won;
  // Strictly prefer 0-error runs when optimizing score or speed
  if (a.errors === 0 !== (b.errors === 0)) return a.errors === 0;
  if (objective === "speed") {
    if (a.activeMs !== b.activeMs) return a.activeMs < b.activeMs;
    return a.score > b.score;
  }
  if (a.score !== b.score) return a.score > b.score;
  return a.activeMs < b.activeMs;
}

function buildDoorProfiles() {
  return [
    { name: "min_fights_shop_event", elite: -2.0, fight: -5.0, shop: 6.0, shopRich: 8.0, event: 7.0, museHeld: 1.0, museNew: 0.5, relic: 2.0, heal: 0.0, coins: 0.5, lowHpFrac: 0.3, jitter: 0.0 },
    { name: "min_fights_event", elite: -1.0, fight: -4.0, shop: 2.0, shopRich: 4.0, event: 9.0, museHeld: 1.5, museNew: 1.0, relic: 3.0, heal: 0.5, coins: 1.0, lowHpFrac: 0.35, jitter: 0.0 },
    { name: "speed_relic_event", elite: 1.0, fight: -3.0, shop: 3.5, shopRich: 6.0, event: 6.5, museHeld: 2.0, museNew: 1.0, relic: 5.0, heal: -1.0, coins: 2.0, lowHpFrac: 0.25, jitter: 0.0 },
    { name: "elite_hunter", elite: 5.0, fight: 3.0, shop: -2.0, shopRich: 0.0, event: -1.0, museHeld: 3.0, museNew: 2.0, relic: 4.0, heal: 0.5, coins: 1.5, lowHpFrac: 0.35, jitter: 0.0 },
    { name: "fight_farm", elite: 4.0, fight: 6.0, shop: -5.0, shopRich: -3.0, event: -4.0, museHeld: 1.5, museNew: 1.0, relic: 1.5, heal: 1.0, coins: 1.0, lowHpFrac: 0.3, jitter: 0.0 },
    { name: "elite_farm", elite: 7.0, fight: 5.0, shop: -6.0, shopRich: -4.0, event: -5.0, museHeld: 0.5, museNew: 0.5, relic: 0.5, heal: 0.0, coins: 0.0, lowHpFrac: 0.25, jitter: 0.0 },
    { name: "balanced", elite: 3.0, fight: 2.0, shop: -0.5, shopRich: 1.5, event: 1.0, museHeld: 3.0, museNew: 2.0, relic: 3.0, heal: 0.5, coins: 1.0, lowHpFrac: 0.45, jitter: 0.0 },
    { name: "event_relic", elite: 3.5, fight: 1.0, shop: 0.0, shopRich: 2.0, event: 4.0, museHeld: 3.0, museNew: 2.0, relic: 4.5, heal: 0.0, coins: 1.5, lowHpFrac: 0.4, jitter: 0.0 },
  ];
}

function optimizeOne({ seed, objective, numJittered = 240, saSteps = 1200, targetWpm = 250.4 }) {
  const config = newRunConfig("apprentice", seed, {});
  const tStart = performance.now();
  const doorProfiles = buildDoorProfiles();
  const targets =
    objective === "speed"
      ? ["shortest", "highest_hp", "threat", "priority"]
      : ["priority", "reverse_priority", "highest_hp", "longest", "save_summoner", "save_healer", "save_warden", "shortest"];
  const installs =
    objective === "speed"
      ? ["speed_stack", "dmg_only_freq", "stack_e", "discard_all"]
      : ["rare_keys", "discard_dmg", "discard_all", "def_only_freq", "speed_stack"];
  const offers =
    objective === "speed"
      ? ["damage", "glass_first", "relic_first", "balanced", "skip_all"]
      : ["skip_power", "skip_all", "sustain", "balanced", "damage"];
  const shops =
    objective === "speed"
      ? ["aggressive", "relic_only", "skip"]
      : ["no_power", "skip", "heal_only", "aggressive"];
  const events = ["greedy", "last", "second"];
  const rerolls = ["weak", "never", "always"];

  let evaluated = 0;
  let elites = [];

  const pushElite = (cand) => {
    elites.push(cand);
    elites.sort((a, b) => (isBetter(a, b, objective) ? -1 : 1));
    if (elites.length > 10) elites.length = 10;
  };

  // Stage A1: Curated policy grid
  for (const dp of doorProfiles) {
    for (const targetMode of targets) {
      for (const installStrategy of installs) {
        for (const offerMode of offers) {
          const shopMode = shops[0];
          const params = {
            targetWpm,
            minGapMs: 25,
            targetMode,
            installStrategy,
            offerMode,
            doorWeights: dp,
            shopMode,
            eventMode: "greedy",
            rerollMode: "weak",
            rngSeedOffset: 0,
          };
          const cand = evalCand(config, params, null, objective);
          evaluated++;
          if (elites.length < 10 || isBetter(cand, elites[elites.length - 1], objective)) {
            pushElite(cand);
          }
        }
      }
    }
  }

  // Stage A2: Randomized restarts over full policy space
  const rng = makeRng(seed * 9973 + (objective === "speed" ? 11 : 73));
  for (let j = 0; j < numJittered; j++) {
    const dp = doorProfiles[Math.floor(rng() * doorProfiles.length)];
    const jitter = rng() < 0.7 ? 1.5 + rng() * 5.0 : 0.0;
    const params = {
      targetWpm,
      minGapMs: 25,
      targetMode: targets[Math.floor(rng() * targets.length)],
      installStrategy: installs[Math.floor(rng() * installs.length)],
      offerMode: offers[Math.floor(rng() * offers.length)],
      doorWeights: { ...dp, jitter },
      shopMode: shops[Math.floor(rng() * shops.length)],
      eventMode: events[Math.floor(rng() * events.length)],
      rerollMode: rerolls[Math.floor(rng() * rerolls.length)],
      rngSeedOffset: 10000 + j * 137,
    };
    const cand = evalCand(config, params, null, objective);
    evaluated++;
    if (elites.length < 10 || isBetter(cand, elites[elites.length - 1], objective)) {
      pushElite(cand);
    }
  }

  // Stage B: Exact decision-tape coordinate & evolutionary search starting from top elites
  let best = elites[0];
  let bestTape = runTasV2(config, best.params, null, true).recorded;
  best.tape = bestTape;

  const safeKeyChoices = [null, "e", "i", "s", "n", "z", "q", "x", "j"];
  const elitePool = elites.slice(0, 5).map((e) => ({
    params: e.params,
    tape: runTasV2(config, e.params, null, true).recorded,
    cand: e,
  }));

  // First: systematic single-coordinate sweep over the #1 elite's tape
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    const tapeLen = bestTape.decisions.length;
    for (let idx = 0; idx < tapeLen; idx++) {
      const d = bestTape.decisions[idx];
      if (!d) continue;
      let trials = [];
      if (d.kind === "door") {
        for (let v = 0; v < d.max; v++) {
          if (v !== d.val) trials.push({ kind: "door", val: v, max: d.max });
        }
      } else if (d.kind === "reward") {
        for (let v = -1; v < d.max; v++) {
          if (v !== d.val || d.reroll) trials.push({ kind: "reward", reroll: false, val: v, max: d.max, canReroll: d.canReroll });
        }
        if (d.canReroll && !d.reroll) {
          trials.push({ kind: "reward", reroll: true, val: -1, max: d.max, canReroll: true });
        }
      } else if (d.kind === "install") {
        for (const k of safeKeyChoices) {
          if (k !== d.val) trials.push({ kind: "install", val: k, mod: d.mod });
        }
      } else if (d.kind === "shop") {
        for (let v = -1; v < d.max; v++) {
          if (v !== d.val) trials.push({ kind: "shop", val: v, max: d.max });
        }
      } else if (d.kind === "event") {
        for (let v = 0; v < d.max; v++) {
          if (v !== d.val) trials.push({ kind: "event", val: v, max: d.max });
        }
      }

      for (const nv of trials) {
        const mutTape = cloneTape(bestTape);
        mutTape.decisions[idx] = nv;
        // Clear downstream decisions past idx so subsequent rooms adapt cleanly via base policy
        const truncTape = {
          decisions: mutTape.decisions.slice(0, idx + 1),
          fightTargets: mutTape.fightTargets,
        };
        const cand = evalCand(config, best.params, truncTape, objective);
        evaluated++;
        if (isBetter(cand, best, objective)) {
          best = cand;
          bestTape = runTasV2(config, best.params, truncTape, true).recorded;
          best.tape = bestTape;
          improved = true;
          break;
        }
      }
    }
    if (!improved) break;
  }

  // Second: per-fight targetMode optimization
  for (let fi = 0; fi < bestTape.fightTargets.length; fi++) {
    for (const tm of TARGET_MODES) {
      if (tm === bestTape.fightTargets[fi]) continue;
      const mutTape = cloneTape(bestTape);
      mutTape.fightTargets[fi] = tm;
      const cand = evalCand(config, best.params, mutTape, objective);
      evaluated++;
      if (isBetter(cand, best, objective)) {
        best = cand;
        bestTape = mutTape;
        best.tape = bestTape;
      }
    }
  }

  // Third: multi-mutation evolutionary search across top elite seeds
  const mRng = makeRng(seed * 31337 + (objective === "speed" ? 501 : 907));
  for (let s = 0; s < saSteps; s++) {
    const useBest = mRng() < 0.7 || elitePool.length === 0;
    const base = useBest
      ? { params: best.params, tape: bestTape }
      : elitePool[Math.floor(mRng() * elitePool.length)];
    const mutTape = cloneTape(base.tape);
    const nMut = 1 + Math.floor(mRng() * 3);
    let minIdx = mutTape.decisions.length;
    for (let k = 0; k < nMut; k++) {
      if (mRng() < 0.8 && mutTape.decisions.length > 0) {
        const idx = Math.floor(mRng() * mutTape.decisions.length);
        minIdx = Math.min(minIdx, idx);
        const d = mutTape.decisions[idx];
        if (!d) continue;
        if (d.kind === "door") d.val = Math.floor(mRng() * d.max);
        else if (d.kind === "reward") {
          if (d.canReroll && mRng() < 0.25) {
            d.reroll = true;
            d.val = -1;
          } else {
            d.reroll = false;
            d.val = -1 + Math.floor(mRng() * (d.max + 1));
          }
        } else if (d.kind === "install") {
          d.val = safeKeyChoices[Math.floor(mRng() * safeKeyChoices.length)];
        } else if (d.kind === "shop") {
          d.val = -1 + Math.floor(mRng() * (d.max + 1));
        } else if (d.kind === "event") {
          d.val = Math.floor(mRng() * d.max);
        }
      } else if (mutTape.fightTargets.length > 0) {
        const fi = Math.floor(mRng() * mutTape.fightTargets.length);
        mutTape.fightTargets[fi] = TARGET_MODES[Math.floor(mRng() * TARGET_MODES.length)];
      }
    }
    const useTrunc = mRng() < 0.5 && minIdx < mutTape.decisions.length;
    const trialTape = useTrunc
      ? { decisions: mutTape.decisions.slice(0, minIdx + 1), fightTargets: mutTape.fightTargets }
      : mutTape;

    const cand = evalCand(config, base.params, trialTape, objective);
    evaluated++;
    if (isBetter(cand, best, objective)) {
      best = cand;
      bestTape = runTasV2(config, base.params, trialTape, true).recorded;
      best.tape = bestTape;
    }
  }

  // Final pass with exact shadowShifterGuard for guaranteed 0 errors & double-check verifyRun()
  let finalWpm = targetWpm;
  let finalMachine = null;
  let verdict = null;
  for (const w of [targetWpm, 250.35, 250.25, 250.0, 249.5]) {
    const res = runTasV2(config, { ...best.params, targetWpm: w, useShadowShifterGuard: true }, bestTape, false);
    const v = verifyRun(config, res.machine.actions);
    if (v.ok && res.machine.run.result === "won" && res.machine.run.totals.errors === 0) {
      finalWpm = w;
      finalMachine = res.machine;
      verdict = v;
      break;
    }
  }
  if (!finalMachine) {
    throw new Error(`No verified 0-error v2 run found for ${objective} seed=${seed}`);
  }

  const elapsedSec = Math.round(performance.now() - tStart) / 1000;
  return {
    machine: finalMachine,
    verdict,
    score: runScore(finalMachine.run),
    params: { ...best.params, targetWpm: finalWpm },
    evaluated,
    elapsedSec,
  };
}

function canonicalSnapshot(machine, actions) {
  const r = machine.run;
  const t = r.totals;
  const score = runScore(r);
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const snap = {
    rules_version: RULES_VERSION,
    seed: r.seed,
    starter: r.starter,
    result: r.result,
    act: r.act,
    room: r.room,
    hp: r.hp,
    max_hp: r.maxHp,
    coins: r.coins,
    relics: r.relics,
    blessings: r.blessings,
    bosses: r.bosses,
    score,
    correct: t.correct,
    errors: t.errors,
    words: t.words,
    max_combo: t.maxCombo,
    peak_wpm: Math.round(t.peakWpm * 1000) / 1000,
    active_ms: t.activeMs,
    fights: t.fights,
    perfect_fights: t.perfectFights,
    actions_sha256: actionsSha,
  };
  return {
    snap,
    score,
    actionsSha,
    determinismHash: sha256Prefixed(JSON.stringify(snap)),
  };
}

function saveAndDoubleVerify({ seed, agentId, objective, result }) {
  const config = newRunConfig("apprentice", seed, {});
  const actions = result.machine.actions;

  const r1 = RunMachine.replay(config, actions);
  const r2 = RunMachine.replay(config, actions);
  const s1 = canonicalSnapshot(r1, actions);
  const s2 = canonicalSnapshot(r2, actions);
  if (s1.determinismHash !== s2.determinismHash || s1.actionsSha !== s2.actionsSha) {
    throw new Error(`Determinism mismatch for ${agentId} seed=${seed}`);
  }

  const verdict = verifyRun(config, actions);
  if (!verdict.ok) {
    throw new Error(`Upstream verifyRun failed for ${agentId} seed=${seed}: ${verdict.reason}`);
  }

  const r = r1.run;
  const t = r.totals;
  const solved = r.result === "won";
  const acc = t.correct + t.errors > 0 ? t.correct / (t.correct + t.errors) : 0;

  const payload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: "standard_3acts_apprentice",
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: s1.score,
    frames_or_moves: actions.length,
    metric_label:
      objective === "speed"
        ? "Run Score (higher is better; v2 speed-optimized 3-act clear, verifyRun ok)"
        : "Run Score (higher is better; v2 score-optimized 3-act clear, verifyRun ok)",
    higher_is_better: true,
    determinism_hash: s1.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: [
      `result=${r.result}`,
      `act=${r.act}/${ACTS}`,
      `room=${r.room}/${ROOMS_PER_ACT}`,
      `score=${s1.score}`,
      `active_ms=${t.activeMs}`,
      `words=${t.words}`,
      `errors=${t.errors}`,
      `acc=${(acc * 100).toFixed(2)}%`,
      `max_combo=${t.maxCombo}`,
      `peak_wpm=${t.peakWpm.toFixed(1)}`,
      `perfect_fights=${t.perfectFights}/${t.fights}`,
      `verify_run=ok`,
    ].join(", "),
    extra: {
      agent_tier: "tas",
      version: "v2",
      solved,
      result: r.result,
      rules_version: RULES_VERSION,
      step_ms: STEP_MS,
      starter: r.starter,
      act: r.act,
      acts_total: ACTS,
      room: r.room,
      rooms_per_act: ROOMS_PER_ACT,
      hp: r.hp,
      max_hp: r.maxHp,
      coins: r.coins,
      relics: r.relics,
      blessings: r.blessings,
      bosses: r.bosses,
      active_ms: t.activeMs,
      words: t.words,
      correct: t.correct,
      errors: t.errors,
      accuracy: Math.round(acc * 100000) / 100000,
      max_combo: t.maxCombo,
      peak_wpm: Math.round(t.peakWpm * 100) / 100,
      fights: t.fights,
      perfect_fights: t.perfectFights,
      actions_count: actions.length,
      actions_sha256: s1.actionsSha,
      upstream_verify_ok: verdict.ok,
      upstream_verify_score: verdict.score,
      search: {
        method: `v2_grid_plus_tape_evo_${objective}`,
        candidates_evaluated: result.evaluated,
        elapsed_sec: result.elapsedSec,
        best_params: {
          target_wpm: result.params.targetWpm,
          target_mode: result.params.targetMode,
          install_strategy: result.params.installStrategy,
          offer_mode: result.params.offerMode,
          door_profile: result.params.doorWeights.name,
          shop_mode: result.params.shopMode,
          event_mode: result.params.eventMode,
          reroll_mode: result.params.rerollMode,
          jitter: result.params.doorWeights.jitter,
        },
      },
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outName = `${GAME_ID}_${agentId}_seed${seed}.json`;
  const outPath = path.join(RUNS_DIR, outName);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");

  return {
    file: outName,
    path: outPath,
    seed,
    agent_id: agentId,
    objective,
    solved,
    result: r.result,
    score: s1.score,
    active_ms: t.activeMs,
    words: t.words,
    correct: t.correct,
    errors: t.errors,
    accuracy: Math.round(acc * 10000) / 100,
    max_combo: t.maxCombo,
    peak_wpm: Math.round(t.peakWpm * 100) / 100,
    fights: t.fights,
    perfect_fights: t.perfectFights,
    relics: r.relics,
    blessings: r.blessings,
    actions_count: actions.length,
    determinism_hash: s1.determinismHash,
    actions_sha256: s1.actionsSha,
    upstream_verify_ok: verdict.ok,
    verified_double_run: true,
    search: payload.extra.search,
  };
}

function main() {
  const args = process.argv.slice(2);
  const onlyObj = args.find((a) => a.startsWith("--obj="))?.split("=")[1] ?? null;
  const onlySeed = args.find((a) => a.startsWith("--seed="))?.split("=")[1] ?? null;
  const numJittered = Number(args.find((a) => a.startsWith("--jittered="))?.split("=")[1] ?? 240);
  const saSteps = Number(args.find((a) => a.startsWith("--sa="))?.split("=")[1] ?? 1500);

  const jobs = [
    { seed: 42, objective: "speed", agentId: "tas_speed_v2" },
    { seed: 99, objective: "speed", agentId: "tas_speed_v2" },
    { seed: 42, objective: "score", agentId: "tas_max_score_v2" },
    { seed: 99, objective: "score", agentId: "tas_max_score_v2" },
  ].filter((j) => (!onlyObj || j.objective === onlyObj) && (!onlySeed || String(j.seed) === onlySeed));

  const runs = [];
  for (const j of jobs) {
    const res = optimizeOne({ seed: j.seed, objective: j.objective, numJittered, saSteps });
    const verified = saveAndDoubleVerify({ ...j, result: res });
    runs.push(verified);
    console.log(
      `[DONE] ${j.agentId} s${j.seed}: score=${verified.score} active_ms=${verified.active_ms} words=${verified.words} max_combo=${verified.max_combo} peak_wpm=${verified.peak_wpm} fights=${verified.perfect_fights}/${verified.fights} acc=${verified.accuracy}% evals=${res.evaluated} t=${res.elapsedSec}s verify=${verified.upstream_verify_ok}`,
    );
  }

  if (!onlyObj && !onlySeed) {
    const summary = {
      game_id: GAME_ID,
      version: "v2",
      upstream_repo: "https://github.com/masabinhok/lettermancer",
      commit_sha: COMMIT_SHA,
      license: "MIT",
      rules_version: RULES_VERSION,
      step_ms: STEP_MS,
      tick_rate_hz: TICK_RATE_HZ,
      seeds: [42, 99],
      total_runs: runs.length,
      total_cleared: runs.filter((r) => r.solved).length,
      all_upstream_verified: runs.every((r) => r.upstream_verify_ok),
      runs,
    };
    fs.writeFileSync(path.join(ADAPTER_DIR, "summary_v2.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
  }
}

main();
