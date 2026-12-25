import {
  Run,
  Combat,
  DeckMod,
  IntentsMod,
  SimMod,
  createRun,
  cloneCombat,
  getShimState,
  setShimState,
  canonicalState,
  computeScore,
  computeHashes,
} from "./adapter.mjs";

const MAX_COMBAT_TURNS = 45;
const MAX_RUN_STEPS = 900;

function incomingDamage(C) {
  let sum = 0;
  for (const e of Combat.livingEnemies(C)) {
    const info = IntentsMod.intentInfo(C, e);
    if (info) sum += info.dmg || 0;
  }
  return sum;
}

function enemyThreat(C, e) {
  const info = IntentsMod.intentInfo(C, e);
  return info ? info.dmg || 0 : 0;
}

function totalEnemyHp(C) {
  let sum = 0;
  for (const e of Combat.livingEnemies(C)) {
    sum += Math.max(0, e.hp) + Math.max(0, e.block || 0) * 0.6;
  }
  return sum;
}

function statusVal(obj, table, cap = 10) {
  if (!obj) return 0;
  let s = 0;
  for (const [k, w] of Object.entries(table)) {
    if (obj[k] > 0) s += Math.min(obj[k], cap) * w;
  }
  return s;
}

// Actual engine status keys live on C.player.st and e.st!
const BUFF_W = {
  strength: 7.0,
  dexterity: 6.5,
  thorns: 2.5,
  regen: 3.5,
  metallicize: 7.0,
  ritual: 9.0,
  stealth: 4.5,
  intangible: 18.0,
  energized: 4.5,
  artifact: 4.5,
  armor: 2.4,
  barrier: 5.5,
  plated: 5.5,
  retain_block: 4.5,
  vampiric: 4.5,
  focus: 6.0,
  spell_power: 6.0,
  evasion: 5.0,
  dodge: 5.0,
  counter: 3.5,
  enrage: 5.0,
};

const DEBUFF_W = {
  vulnerable: 5.0,
  weak: 6.0,
  poison: 3.2,
  bleed: 2.6,
  burn: 2.6,
  ignite: 2.6,
  stun: 12.0,
  frozen: 10.5,
  fear: 7.5,
  sleep: 6.0,
  slow: 3.5,
  marked: 3.8,
  curse: 2.8,
  corrupt: 2.8,
  frostbite: 2.8,
  shock: 2.8,
  silence: 4.5,
  disarm: 5.5,
  disease: 2.5,
  sunder: 3.5,
};

const NEG_PLAYER_W = {
  vulnerable: -6.0,
  weak: -4.5,
  poison: -3.0,
  bleed: -2.4,
  burn: -2.4,
  stun: -12.0,
  frozen: -10.0,
  fear: -8.0,
  sleep: -7.0,
  disease: -2.5,
  silence: -4.0,
};

function cardQuickScore(def, cfg = {}) {
  if (!def) return -99;
  const base = SimMod.staticScore(def, 2);
  let bonus = 0;
  if (def.type === "power") bonus += (cfg.preferPower ?? 6.5);
  if (def.rarity === "rare") bonus += 2.2;
  if (def.rarity === "epic") bonus += 4.2;
  if (def.rarity === "legendary") bonus += 6.0;
  const txt = JSON.stringify(def.effects || "");
  if (txt.includes("\"draw\"")) bonus += 3.2;
  if (txt.includes("\"gain_energy\"")) bonus += 4.8;
  if (txt.includes("\"aoe\"") || txt.includes("\"all_enemies\"")) bonus += 2.5 + (cfg.preferDmg ?? 0) * 0.5;
  if (txt.includes("\"block\"")) bonus += 1.8 + (cfg.preferBlock ?? 0);
  if (txt.includes("\"vulnerable\"") || txt.includes("\"weak\"") || txt.includes("\"stun\"") || txt.includes("\"frozen\"")) {
    bonus += 2.6;
  }
  if (txt.includes("\"heal\"")) bonus += 2.8;
  if (txt.includes("\"strength\"") || txt.includes("\"dexterity\"") || txt.includes("\"metallicize\"") || txt.includes("\"ritual\"")) {
    bonus += 3.5 + (cfg.preferPower ?? 0) * 0.4;
  }
  if (txt.includes("\"damage\"")) bonus += (cfg.preferDmg ?? 0);
  if (def.cost === 0) bonus += 2.5;
  if ((def.cost ?? 1) >= 3 && !txt.includes("gain_energy")) bonus -= 1.8;
  if (def.type === "curse" || def.type === "status") return -50;
  return base + bonus;
}

function pickPendingUidsV2(C, cfg) {
  const p = C.pending;
  if (!p) return [];
  const pool = p.cards || p.pool || p.options || [];
  const n = Math.min(p.count || p.max || 1, pool.length);
  if (n <= 0 || !pool.length) return [];
  const isDiscard = /discard|exhaust|burn|trash|remove|sacrifice/i.test(`${p.mode || ""} ${p.kind || ""} ${p.title || ""} ${p.prompt || ""}`);
  const scored = pool.map((c, idx) => {
    const uid = typeof c === "object" ? c.uid : c;
    const def = typeof c === "object" ? (c.def || (C.data && C.data.card ? C.data.card(c.id, C.run?.classId) : null)) : null;
    const sc = def ? cardQuickScore(def, cfg) : 0;
    return { uid, sc, idx };
  });
  scored.sort((a, b) => (isDiscard ? a.sc - b.sc : b.sc - a.sc) || a.idx - b.idx);
  return scored.slice(0, n).map((x) => x.uid);
}

function isLongFight(C) {
  return C.tier === "boss" || C.tier === "raid" || C.tier === "elite" || totalEnemyHp(C) > 180;
}

function evalPostTurn(C, hpBeforeTurn, enemyHpBeforeTurn, hpScale, dmgScale) {
  if (C.result === "win") {
    return 1000000 + C.player.hp * hpScale * 18 - C.turn * 6;
  }
  if (C.result === "lose" || C.player.hp <= 0) {
    return -1000000 - totalEnemyHp(C) * 5 + C.turn * 2;
  }
  const hpLost = Math.max(0, hpBeforeTurn - C.player.hp);
  const hpGained = Math.max(0, C.player.hp - hpBeforeTurn);
  const dmgDealt = Math.max(0, enemyHpBeforeTurn - totalEnemyHp(C));
  const livingEnemies = Combat.livingEnemies(C);
  const living = livingEnemies.length;
  const longF = isLongFight(C);
  const buffMult = longF ? (C.turn <= 6 ? 3.8 : 2.6) : 2.1;
  const debuffMult = longF ? 2.6 : 1.7;
  const cap = longF ? 16 : 8;

  const pst = C.player.st || C.player.status;
  const pBuffs = statusVal(pst, BUFF_W, cap) + statusVal(pst, NEG_PLAYER_W, cap);
  let eDebuffs = 0;
  let nextIncomingEst = 0;
  for (const e of livingEnemies) {
    const est = e.st || e.status;
    eDebuffs += statusVal(est, DEBUFF_W, cap);
    nextIncomingEst += enemyThreat(C, e);
  }
  const lowHpPenalty = C.player.hp < C.player.maxHp * 0.25 ? -35 : C.player.hp < C.player.maxHp * 0.4 ? -12 : 0;
  const handVal = C.pile.hand.length * 1.4;
  return (
    -hpLost * hpScale * 3.0 +
    hpGained * hpScale * 1.8 +
    dmgDealt * dmgScale * 1.75 -
    living * 18.0 -
    nextIncomingEst * 0.35 +
    pBuffs * buffMult +
    eDebuffs * debuffMult +
    handVal +
    lowHpPenalty
  );
}

function evalMidTurn(C, hpBeforeTurn, enemyHpBeforeTurn, incoming, hpScale, dmgScale) {
  if (C.result === "win") return 1000000 + C.player.hp * 20;
  if (C.result === "lose" || C.player.hp <= 0) return -1000000;
  const dmgDealt = enemyHpBeforeTurn - totalEnemyHp(C);
  const livingEnemies = Combat.livingEnemies(C);
  const living = livingEnemies.length;
  const blockNeeded = Math.max(0, incoming - C.player.block);
  const blockUseful = Math.min(incoming, C.player.block);
  const lethalThreat = blockNeeded >= C.player.hp ? -120 : 0;
  const longF = isLongFight(C);
  const cap = longF ? 16 : 8;
  const pst = C.player.st || C.player.status;
  const pBuffs = statusVal(pst, BUFF_W, cap) + statusVal(pst, NEG_PLAYER_W, cap);
  let eDebuffs = 0;
  for (const e of livingEnemies) eDebuffs += statusVal(e.st || e.status, DEBUFF_W, cap);
  return (
    dmgDealt * dmgScale * 1.9 -
    living * 20 +
    blockUseful * hpScale * 1.15 -
    blockNeeded * hpScale * 0.85 +
    lethalThreat +
    (C.player.hp - hpBeforeTurn) * hpScale * 1.5 +
    pBuffs * (longF ? 3.5 : 2.3) +
    eDebuffs * (longF ? 2.4 : 1.7) +
    C.pile.hand.length * 1.2 +
    (C.player.energy || 0) * 2.1
  );
}

function classifyPotion(pot) {
  if (!pot) return { isHeal: false, isDef: false, isOff: false };
  const s = JSON.stringify(pot.effects || "");
  const isHeal = s.includes("\"heal\"");
  const isDef = /"block"|"intangible"|"dexterity"|"weak"|"armor"|"stun"|"frozen"|"regen"/.test(s);
  const isOff = /"damage"|"strength"|"vulnerable"|"gain_energy"|"draw"|"poison"|"burn"|"bleed"/.test(s);
  return { isHeal, isDef, isOff };
}

function solveTurnBeamV2(C, cfg, opts = {}) {
  const beamWidth = opts.beamWidth ?? cfg.beamWidth ?? 14;
  const maxDepth = opts.maxDepth ?? cfg.maxDepth ?? 8;
  const evalCandidates = opts.evalCandidates ?? cfg.evalCandidates ?? 32;
  const dmgScale = opts.dmgScale ?? cfg.dmgScale ?? 1.0;
  const allowAllPotions = opts.allowAllPotions ?? false;
  const forcePotionPenalty = opts.potionPenalty ?? (C.tier === "raid" || C.tier === "boss" ? 1.0 : 24);

  const _shimSaved = getShimState();
  const hpBefore = C.player.hp;
  const enemyHpBefore = totalEnemyHp(C);
  const incoming = incomingDamage(C);
  const hpRatio = C.player.hp / Math.max(1, C.player.maxHp);
  const baseHpScale = opts.hpScale ?? cfg.hpScale ?? 1.5;
  const hpScale = baseHpScale * (hpRatio < 0.30 ? 3.6 : hpRatio < 0.50 ? 2.5 : hpRatio < 0.72 ? 1.7 : 1.15);

  const initialSeqs = [{ C: cloneCombat(C), seq: [], done: false, potUsed: 0 }];
  if (C.potions && C.potions.length) {
    const isBoss = C.tier === "boss" || C.tier === "raid";
    const isElite = C.tier === "elite";
    const danger = incoming >= C.player.hp * 0.55 || hpRatio < (cfg.potionHpThresh ?? 0.65);
    const eligible = [];
    for (let pi = 0; pi < C.potions.length; pi++) {
      const pot = C.data.potion(C.potions[pi]);
      if (!pot) continue;
      const cls = classifyPotion(pot);
      const shouldTry =
        allowAllPotions ||
        (cls.isHeal && hpRatio < (cfg.potionHpThresh ?? 0.68)) ||
        (cls.isDef && (danger || isBoss)) ||
        (cls.isOff && (isBoss || (isElite && C.turn <= 4) || (cfg.usePotionsAgg && isElite) || incoming >= C.player.hp));
      if (shouldTry) eligible.push({ pi, pot });
    }
    for (const { pi, pot } of eligible) {
      const living = Combat.livingEnemies(C);
      const target = pot.target === "enemy" && living.length ? living[0].uid : null;
      const c2 = cloneCombat(C);
      const pr = Combat.usePotion(c2, pi, target);
      if (pr && pr.ok) {
        initialSeqs.push({
          C: c2,
          seq: [{ t: "potion", idx: pi, target }],
          done: !!c2.result,
          potUsed: 1,
        });
      }
    }
    if ((isBoss || incoming >= C.player.hp) && eligible.length >= 2) {
      for (let a = 0; a < Math.min(eligible.length, 3); a++) {
        for (let b = a + 1; b < Math.min(eligible.length, 3); b++) {
          const first = eligible[a], second = eligible[b];
          const c2 = cloneCombat(C);
          const l1 = Combat.livingEnemies(c2);
          const t1 = first.pot.target === "enemy" && l1.length ? l1[0].uid : null;
          const r1 = Combat.usePotion(c2, first.pi, t1);
          if (!r1 || !r1.ok) continue;
          const idx2 = second.pi > first.pi ? second.pi - 1 : second.pi;
          const l2 = Combat.livingEnemies(c2);
          const t2 = second.pot.target === "enemy" && l2.length ? l2[0].uid : null;
          const r2 = Combat.usePotion(c2, idx2, t2);
          if (!r2 || !r2.ok) continue;
          initialSeqs.push({
            C: c2,
            seq: [
              { t: "potion", idx: first.pi, target: t1 },
              { t: "potion", idx: idx2, target: t2 },
            ],
            done: !!c2.result,
            potUsed: 2,
          });
        }
      }
    }
  }

  let frontier = initialSeqs;
  const completed = [...initialSeqs];

  for (let depth = 0; depth < maxDepth; depth++) {
    const next = [];
    for (const node of frontier) {
      if (node.done || node.C.result) continue;
      const living = Combat.livingEnemies(node.C);
      if (!living.length) continue;

      const seenCardKey = new Set();
      let expanded = 0;
      for (const inst of node.C.pile.hand) {
        if (Combat.canPlayWhy(node.C, inst)) continue;
        const cost = DeckMod.cardCost(node.C, inst);
        const key = `${inst.def.id}|${inst.up ? 1 : 0}|${cost}`;
        if (seenCardKey.has(key)) continue;
        seenCardKey.add(key);

        const needsT = Combat.cardNeedsTarget(node.C, inst);
        const targets = needsT
          ? living.map((e) => e.uid)
          : [Combat.pickDefaultTarget(node.C)?.uid ?? null];

        for (const tuid of targets) {
          const c2 = cloneCombat(node.C);
          const r = Combat.playCard(c2, inst.uid, tuid);
          if (!r || !r.ok) continue;
          const seq2 = [...node.seq, { t: "play", uid: inst.uid, target: tuid }];
          if (c2.pending) {
            const uids = pickPendingUidsV2(c2, cfg);
            Combat.resolvePending(c2, uids);
            seq2.push({ t: "resolve", uids });
          }
          const done = !!c2.result || !!r.endTurn;
          const item = {
            C: c2,
            seq: seq2,
            done,
            potUsed: node.potUsed,
            midScore: evalMidTurn(c2, hpBefore, enemyHpBefore, incoming, hpScale, dmgScale) - node.potUsed * forcePotionPenalty * 0.4,
          };
          next.push(item);
          completed.push(item);
          expanded++;
        }
      }
      if (expanded === 0) node.done = true;
    }
    if (!next.length) break;
    next.sort((a, b) => b.midScore - a.midScore);
    frontier = next.slice(0, beamWidth);
  }

  completed.sort((a, b) => (b.midScore ?? 0) - (a.midScore ?? 0));
  const toEval = completed.slice(0, evalCandidates);
  for (const item of completed) {
    if (item.C.result === "win" && !toEval.includes(item)) toEval.push(item);
    if (toEval.length >= evalCandidates + 6) break;
  }
  if (!toEval.includes(initialSeqs[0])) toEval.push(initialSeqs[0]);

  let bestScore = -Infinity;
  let bestSeq = [];
  for (const cand of toEval) {
    const cSim = cloneCombat(cand.C);
    if (!cSim.result) Combat.endTurn(cSim);
    const potPen = cSim.result === "win" && C.tier !== "raid" && C.tier !== "boss" ? cand.potUsed * forcePotionPenalty : cand.potUsed * (forcePotionPenalty * 0.25);
    const sc = evalPostTurn(cSim, hpBefore, enemyHpBefore, hpScale, dmgScale) - cand.seq.length * 0.04 - potPen;
    if (sc > bestScore) {
      bestScore = sc;
      bestSeq = cand.seq;
    }
  }
  setShimState(_shimSaved);
  return bestSeq;
}

function playSingleCombat(C0, cfg, combatOpts) {
  const C = cloneCombat(C0);
  const actions = [];
  let guard = 0;
  while (!C.result && guard++ < MAX_COMBAT_TURNS * 4) {
    if (C.turn > MAX_COMBAT_TURNS) { C.result = "lose"; C.phase = "over"; break; }
    const seq = solveTurnBeamV2(C, cfg, combatOpts);
    let ended = false;
    for (let si = 0; si < seq.length; si++) {
      const step = seq[si];
      if (C.result) break;
      if (step.t === "potion") {
        const pr = Combat.usePotion(C, step.idx, step.target);
        if (pr && pr.ok) actions.push(step);
      } else if (step.t === "play") {
        const r = Combat.playCard(C, step.uid, step.target);
        if (!r || !r.ok) break;
        actions.push(step);
        if (r.endTurn) {
          // If the next step is a resolve for this play, execute it before ending turn
          if (seq[si + 1] && seq[si + 1].t === "resolve") {
            const rs = seq[++si];
            Combat.resolvePending(C, rs.uids);
            actions.push(rs);
          }
          ended = true;
          break;
        }
      } else if (step.t === "resolve") {
        Combat.resolvePending(C, step.uids);
        actions.push(step);
      }
    }
    if (!C.result && !ended) {
      actions.push({ t: "end_turn" });
      Combat.endTurn(C);
    } else if (!C.result && ended) {
      Combat.endTurn(C);
    }
  }
  return { C, actions };
}

function applyActionsLive(C, actions) {
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (a.t === "potion") {
      Combat.usePotion(C, a.idx, a.target ?? null);
    } else if (a.t === "play") {
      const r = Combat.playCard(C, a.uid, a.target ?? null);
      if (!r || !r.ok) throw new Error(`applyActionsLive play failed at ${i}: ${r?.why}`);
      if (r.endTurn && !C.result && !(actions[i + 1] && actions[i + 1].t === "resolve")) {
        Combat.endTurn(C);
      }
    } else if (a.t === "resolve") {
      Combat.resolvePending(C, a.uids || []);
    } else if (a.t === "end_turn") {
      Combat.endTurn(C);
      if (C.turn > MAX_COMBAT_TURNS && !C.result) { C.result = "lose"; C.phase = "over"; }
    }
  }
}

function tasCardValueV2(def, deckSize, cfg) {
  if (!def) return -99;
  const base = cardQuickScore(def, cfg);
  const cap = cfg.deckCap ?? 28;
  const over = Math.max(0, deckSize - cap);
  const near = deckSize >= cap - 4 ? (deckSize - (cap - 4)) * 1.1 : 0;
  return base - (near + over * 4.5);
}

export async function runTasV2(data, scenario, cfg = {}) {
  const run = await createRun(data, scenario);
  const actions = [];
  let steps = 0;
  const push = (a) => actions.push(a);

  while (run.screen !== "end" && steps++ < MAX_RUN_STEPS) {
    switch (run.screen) {
      case "zonepick": {
        const opts = run.pending.options || [];
        const same = opts.filter((id) => (data.zoneEntry(id) || {}).continent === run.continent);
        const pool = same.length ? same : opts;
        const id = pool[(cfg.zonePick ?? 0) % pool.length];
        push({ t: "zone", id });
        await Run.chooseZone(run, data, id);
        break;
      }
      case "mechchoice": {
        const opts = run.pending.options || [];
        const id = opts[(cfg.mechPick ?? 0) % opts.length];
        push({ t: "mech", id });
        Run.chooseMechanic(run, data, id);
        break;
      }
      case "bosschoice": {
        const opts = run.pending.options || [];
        let id = opts[0];
        if (cfg.bossId && opts.includes(cfg.bossId)) {
          id = cfg.bossId;
        } else if (typeof cfg.bossPick === "number" && opts.length) {
          id = opts[cfg.bossPick % opts.length];
        }
        push({ t: "boss", id });
        Run.chooseFinalBoss(run, data, id);
        break;
      }
      case "map": {
        const opts = Run.reachableNodes(run);
        const hpRatio = run.hp / Math.max(1, run.maxHp);
        const eliteHp = cfg.eliteHp ?? 0.80;
        const restHp = cfg.restHp ?? 0.72;
        const vendorGold = cfg.vendorGold ?? 120;
        const scored = opts.map((n) => {
          let w = 1;
          switch (n.type) {
            case "boss": w = 100; break;
            case "treasure": w = 14; break;
            case "rest": w = hpRatio < restHp ? 24 : (cfg.preferUpgrade ? 10 : 6); break;
            case "vendor": w = run.gold >= vendorGold ? 13 : 2.5; break;
            case "event": w = hpRatio > 0.55 ? (cfg.eventWeight ?? 7.0) : 4.5; break;
            case "fight": w = hpRatio > 0.45 ? 5.8 : 3.2; break;
            case "elite": w = hpRatio >= eliteHp && run.deck.length >= 12 ? (cfg.eliteWeight ?? 8.5) : 0.2; break;
          }
          return { n, w };
        }).sort((a, b) => b.w - a.w);
        const chosen = scored[0].n;
        push({ t: "node", col: chosen.col });
        Run.enterNode(run, data, chosen.col);
        break;
      }
      case "combat": {
        const C0 = Run.beginCombat(run, data);
        const savedShim = getShimState();
        const hpStart = C0.player.hp;
        const isBig = C0.tier === "boss" || C0.tier === "raid" || run.act >= 5;

        let best = playSingleCombat(C0, cfg, {
          beamWidth: cfg.beamWidth ?? 14,
          maxDepth: cfg.maxDepth ?? 8,
          evalCandidates: cfg.evalCandidates ?? 32,
          hpScale: cfg.hpScale ?? 1.5,
          dmgScale: cfg.dmgScale ?? 1.0,
          allowAllPotions: isBig && run.act >= 6,
          potionPenalty: isBig ? 0.5 : 22,
        });

        const hpLostRatio = (hpStart - best.C.player.hp) / Math.max(1, C0.player.maxHp);
        const needRetry = best.C.result !== "win" || (isBig && hpLostRatio > 0.22) || hpLostRatio > 0.35;

        if (needRetry) {
          const retryConfigs = [
            { beamWidth: 22, maxDepth: 9, evalCandidates: 42, hpScale: 2.5, dmgScale: 0.9, allowAllPotions: isBig || best.C.result !== "win", potionPenalty: 0.5 },
            { beamWidth: 22, maxDepth: 9, evalCandidates: 42, hpScale: 0.9, dmgScale: 1.6, allowAllPotions: isBig || best.C.result !== "win", potionPenalty: 0.5 },
          ];
          if (best.C.result !== "win" || run.act >= 6) {
            retryConfigs.push(
              { beamWidth: 30, maxDepth: 10, evalCandidates: 52, hpScale: 1.7, dmgScale: 1.2, allowAllPotions: true, potionPenalty: 0.0 }
            );
          }
          for (const rc of retryConfigs) {
            setShimState(savedShim);
            const attempt = playSingleCombat(C0, cfg, rc);
            const bWin = best.C.result === "win";
            const aWin = attempt.C.result === "win";
            const better =
              (aWin && !bWin) ||
              (aWin && bWin && attempt.C.player.hp > best.C.player.hp) ||
              (!aWin && !bWin && totalEnemyHp(attempt.C) < totalEnemyHp(best.C));
            if (better) best = attempt;
          }
        }

        // Replay winning sequence directly on LIVE C0 so run/potions/spire/rng match replayRun 100%!
        setShimState(savedShim);
        applyActionsLive(C0, best.actions);
        for (const a of best.actions) push(a);
        Run.afterCombat(run, data, C0);
        break;
      }
      case "reward": {
        const pd = run.pending;
        if (pd.potion) { push({ t: "rw_potion", id: pd.potion }); Run.takePotion(run, data, pd.potion); }
        if (pd.relics.length) {
          const ri = (cfg.relicPick ?? 0) % pd.relics.length;
          push({ t: "rw_relic", id: pd.relics[ri] });
          Run.takeRelic(run, data, pd.relics[ri]);
        }
        if (pd.cards.length) {
          const scored = pd.cards
            .map((id) => ({ id, s: tasCardValueV2(data.card(id, run.classId), run.deck.length, cfg) }))
            .sort((a, b) => b.s - a.s);
          const thresh = cfg.cardThresh ?? 9.5;
          if (scored[0].s > thresh && run.deck.length < (cfg.deckCap ?? 30)) {
            push({ t: "rw_card", id: scored[0].id });
            Run.takeCard(run, scored[0].id);
          }
        }
        push({ t: "rw_leave" });
        await Run.leaveNode(run, data);
        break;
      }
      case "vendor": {
        const shop = run.pending.shop;
        shop.relics.forEach((r, i) => {
          if (run.gold >= r.price) { push({ t: "buy", kind: "relic", idx: i }); Run.buy(run, data, "relic", i); }
        });
        if (cfg.removeFirst !== false && run.gold >= shop.removePrice) {
          const curseIdx = run.deck.findIndex((c) => ["curse", "status"].includes((data.card(c.id, run.classId) || {}).type));
          const basicIdx = run.deck.findIndex((c) => !c.up && (data.card(c.id, run.classId) || {}).rarity === "basic" && run.deck.length > (cfg.minDeckSize ?? 10));
          const pick = curseIdx >= 0 ? curseIdx : basicIdx;
          if (pick >= 0) { push({ t: "buy_remove", idx: pick }); Run.buyRemoval(run, pick); }
        }
        const order = shop.cards
          .map((c, i) => ({ i, s: tasCardValueV2(data.card(c.id, run.classId), run.deck.length, cfg), p: c.price }))
          .sort((a, b) => b.s - a.s);
        for (const o of order) {
          if (o.s > (cfg.shopCardThresh ?? 10.5) && run.gold >= o.p && run.deck.length < (cfg.deckCap ?? 28)) {
            push({ t: "buy", kind: "card", idx: o.i });
            Run.buy(run, data, "card", o.i);
          }
        }
        shop.potions.forEach((p, i) => {
          const maxPots = run.act >= 5 ? 3 : 2;
          if (run.potions.length < maxPots && run.gold >= p.price + (run.act >= 5 ? 10 : 40)) {
            push({ t: "buy", kind: "potion", idx: i });
            Run.buy(run, data, "potion", i);
          }
        });
        push({ t: "vendor_leave" });
        await Run.leaveNode(run, data);
        break;
      }
      case "rest":
      case "hub": {
        const needHeal = run.hp < run.maxHp * (cfg.restHp ?? 0.78) || run.screen === "hub";
        if (needHeal) { push({ t: "rest_heal" }); Run.restHeal(run, data); }
        if (run.screen === "hub" || !needHeal) {
          const ups = Run.upgradeableCards(run, data)
            .map((u) => ({ ...u, s: cardQuickScore(data.card(u.c.id, run.classId), cfg) }))
            .sort((a, b) => b.s - a.s);
          if (ups.length && !run.pending.used.upgrade) {
            push({ t: "rest_upgrade", idx: ups[0].i });
            Run.upgradeCard(run, ups[0].i);
          }
        }
        if (run.screen === "hub" && !run.pending.used.zone) {
          push({ t: "rest_zone" });
          Run.restZoneAction(run, data);
        }
        push({ t: "rest_leave" });
        await Run.leaveScreen(run, data);
        break;
      }
      case "event": {
        const ev = Run.eventDef(run, data);
        const opts = ev.options.map((o, i) => ({ o, i })).filter(({ o }) => Run.optionAvailable(run, o));
        const safe = opts.filter(({ o }) => {
          const s = JSON.stringify(o.effects);
          return !s.includes("\"self\"") || run.hp > run.maxHp * (cfg.eventStyle === "greedy" ? 0.50 : 0.78) || s.includes("\"heal\"");
        });
        const pick = (safe.length ? safe : opts)[0];
        if (pick) { push({ t: "event", idx: pick.i }); Run.chooseEventOption(run, data, pick.i); }
        push({ t: "event_leave" });
        await Run.leaveNode(run, data);
        break;
      }
      case "treasure": {
        if (run.pending.relic) { push({ t: "treasure_relic", id: run.pending.relic }); Run.takeRelic(run, data, run.pending.relic); }
        push({ t: "treasure_leave" });
        await Run.leaveNode(run, data);
        break;
      }
      case "healer":
        push({ t: "healer" });
        await Run.proceedAfterSpire(run, data);
        break;
      case "raidchoice": {
        const raidMaxAct = cfg.raidMaxAct ?? 4;
        const raidHp = cfg.raidHp ?? 0.85;
        if (run.hp > run.maxHp * raidHp && run.act < raidMaxAct) {
          const id = run.pending.floors[0];
          push({ t: "raid_enter", id });
          Run.enterRaidFloor(run, data, id);
          break;
        }
        push({ t: "raid_skip" });
        await Run.proceedAfterSpire(run, data);
        break;
      }
      default:
        run.screen = "end";
        run.result = run.result || "defeat";
    }
    if (run.hp <= 0 && run.screen !== "end") { run.screen = "end"; run.result = "defeat"; }
  }
  if (run.screen !== "end") run.result = "stalled";

  const stateObj = canonicalState(run);
  const score = computeScore(run);
  const hashes = computeHashes(actions, stateObj);
  return { agent_id: "tas_beam_lookahead_v2", cfg, run, actions, stateObj, score, ...hashes };
}
