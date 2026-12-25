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

function pickPendingUids(C) {
  const p = C.pending;
  if (!p) return [];
  const pool = p.cards || p.pool || p.options || [];
  const n = Math.min(p.count || p.max || 1, pool.length);
  return pool.slice(0, n).map((c) => (typeof c === "object" ? c.uid : c));
}

function incomingDamage(C) {
  let sum = 0;
  for (const e of Combat.livingEnemies(C)) {
    const info = IntentsMod.intentInfo(C, e);
    if (info) sum += info.dmg || 0;
  }
  return sum;
}

function totalEnemyHp(C) {
  let sum = 0;
  for (const e of Combat.livingEnemies(C)) sum += Math.max(0, e.hp) + Math.max(0, e.block || 0) * 0.6;
  return sum;
}

function statusVal(obj, table) {
  if (!obj) return 0;
  let s = 0;
  for (const [k, w] of Object.entries(table)) {
    if (obj[k] > 0) s += Math.min(obj[k], 6) * w;
  }
  return s;
}

const BUFF_W = {
  strength: 5.0,
  dexterity: 4.5,
  thorns: 2.0,
  regen: 2.5,
  metallicize: 5.0,
  ritual: 6.0,
  stealth: 3.0,
  intangible: 10.0,
  energized: 3.0,
  artifact: 3.0,
  armor: 1.5,
};
const DEBUFF_W = {
  vulnerable: 3.5,
  weak: 4.0,
  poison: 2.2,
  bleed: 1.8,
  burn: 1.8,
  stun: 8.0,
  frozen: 7.0,
  fear: 5.0,
  sleep: 4.0,
  slow: 2.0,
  marked: 2.5,
};
const NEG_PLAYER_W = { vulnerable: -4.0, weak: -3.0, poison: -2.0, bleed: -1.5, burn: -1.5 };

// Evaluate combat state right AFTER simulating end-of-turn + enemy phase (or on victory/defeat).
function evalPostTurn(C, hpBeforeTurn, enemyHpBeforeTurn, hpScale) {
  if (C.result === "win") {
    return 100000 + C.player.hp * hpScale * 4 - C.turn * 5;
  }
  if (C.result === "lose") {
    return -100000 - totalEnemyHp(C) * 2;
  }
  const hpLost = Math.max(0, hpBeforeTurn - C.player.hp);
  const dmgDealt = Math.max(0, enemyHpBeforeTurn - totalEnemyHp(C));
  const living = Combat.livingEnemies(C).length;
  const pBuffs = statusVal(C.player.status, BUFF_W) + statusVal(C.player.status, NEG_PLAYER_W);
  let eDebuffs = 0;
  for (const e of Combat.livingEnemies(C)) {
    eDebuffs += statusVal(e.status, DEBUFF_W);
  }
  const handVal = C.pile.hand.length * 1.4;
  return (
    -hpLost * hpScale * 2.2 +
    dmgDealt * 1.65 -
    living * 14.0 +
    pBuffs * 2.2 +
    eDebuffs * 1.6 +
    handVal +
    (C.player.energy || 0) * 1.2
  );
}

// Mid-turn heuristic strictly for pruning beam candidates before simulating enemy phase.
function evalMidTurn(C, hpBeforeTurn, enemyHpBeforeTurn, incoming) {
  if (C.result === "win") return 100000 + C.player.hp * 10;
  if (C.result === "lose") return -100000;
  const dmgDealt = enemyHpBeforeTurn - totalEnemyHp(C);
  const living = Combat.livingEnemies(C).length;
  const blockNeeded = Math.max(0, incoming - C.player.block);
  const blockUseful = Math.min(incoming, C.player.block);
  const pBuffs = statusVal(C.player.status, BUFF_W) + statusVal(C.player.status, NEG_PLAYER_W);
  let eDebuffs = 0;
  for (const e of Combat.livingEnemies(C)) eDebuffs += statusVal(e.status, DEBUFF_W);
  return (
    dmgDealt * 1.8 -
    living * 16 +
    blockUseful * 1.9 -
    blockNeeded * 1.2 +
    (C.player.hp - hpBeforeTurn) * 2.5 +
    pBuffs * 2.5 +
    eDebuffs * 1.8 +
    C.pile.hand.length * 1.2 +
    C.player.energy * 2.0
  );
}

function solveTurnBeam(C, { beamWidth = 10, maxDepth = 7 } = {}) {
  const _shimSaved = getShimState();
  const hpBefore = C.player.hp;
  const enemyHpBefore = totalEnemyHp(C);
  const incoming = incomingDamage(C);
  const hpRatio = C.player.hp / Math.max(1, C.player.maxHp);
  const hpScale = hpRatio < 0.35 ? 6.5 : hpRatio < 0.6 ? 4.2 : 2.8;

  // Consider optional potion usage at start of turn when low HP or tough tier
  const initialSeqs = [{ C: cloneCombat(C), seq: [], done: false }];
  if (C.potions && C.potions.length) {
    for (let pi = 0; pi < C.potions.length; pi++) {
      const pot = C.data.potion(C.potions[pi]);
      if (!pot) continue;
      const isHeal = JSON.stringify(pot.effects || "").includes("\"heal\"");
      const useHeal = isHeal && C.player.hp < C.player.maxHp * 0.55;
      const useBuff = !isHeal && C.tier !== "normal" && C.turn <= 2;
      if (useHeal || useBuff) {
        const c2 = cloneCombat(C);
        const living = Combat.livingEnemies(c2);
        const target = pot.target === "enemy" && living.length ? living[0].uid : null;
        if (Combat.usePotion(c2, pi, target)) {
          initialSeqs.push({
            C: c2,
            seq: [{ t: "potion", idx: pi, target }],
            done: !!c2.result,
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

      // Enumerate playable cards (deduplicate identical def+up+cost to avoid blowing up beam)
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
            const uids = pickPendingUids(c2);
            Combat.resolvePending(c2, uids);
            seq2.push({ t: "resolve", uids });
          }
          const done = !!c2.result || !!r.endTurn;
          const item = {
            C: c2,
            seq: seq2,
            done,
            midScore: evalMidTurn(c2, hpBefore, enemyHpBefore, incoming),
          };
          next.push(item);
          completed.push(item);
          expanded++;
        }
      }
      if (expanded === 0) {
        node.done = true;
      }
    }
    if (!next.length) break;
    next.sort((a, b) => b.midScore - a.midScore);
    frontier = next.slice(0, beamWidth);
  }

  // Evaluate top completed candidates by simulating actual endTurn() + enemy phase
  // Keep deduplicated final states and best win/post-turn score
  completed.sort((a, b) => (b.midScore ?? 0) - (a.midScore ?? 0));
  const toEval = completed.slice(0, 28);
  // Also always include the very first (do nothing / end turn) candidate
  if (!toEval.includes(initialSeqs[0])) toEval.push(initialSeqs[0]);

  let bestScore = -Infinity;
  let bestSeq = [];
  for (const cand of toEval) {
    const cSim = cloneCombat(cand.C);
    if (!cSim.result) {
      Combat.endTurn(cSim);
    }
    const sc = evalPostTurn(cSim, hpBefore, enemyHpBefore, hpScale) - cand.seq.length * 0.05;
    if (sc > bestScore) {
      bestScore = sc;
      bestSeq = cand.seq;
    }
  }
  setShimState(_shimSaved);
  return bestSeq;
}

// ---------- Card valuation for TAS deckbuilding ----------
function tasCardValue(def, deckSize, classId) {
  if (!def) return -99;
  const base = SimMod.staticScore(def, 2);
  let bonus = 0;
  if (def.type === "power") bonus += 5.5;
  if (def.rarity === "rare") bonus += 2.5;
  if (def.rarity === "epic") bonus += 4.0;
  const txt = JSON.stringify(def.effects || "");
  if (txt.includes("\"draw\"")) bonus += 3.0;
  if (txt.includes("\"gain_energy\"")) bonus += 4.0;
  if (txt.includes("\"aoe\"") || txt.includes("\"all_enemies\"")) bonus += 2.5;
  if (txt.includes("\"block\"")) bonus += 1.5;
  if (txt.includes("\"vulnerable\"") || txt.includes("\"weak\"") || txt.includes("\"stun\"")) bonus += 2.0;
  if (txt.includes("\"heal\"")) bonus += 2.2;
  // Deck-size discipline: lean stronger decks win far more often
  const sizePenalty = deckSize >= 28 ? 4.0 : deckSize >= 22 ? 1.5 : 0;
  void classId;
  return base + bonus - sizePenalty;
}

// ---------- Baseline Runner (upstream sim.js policy, action-logged) ----------
export async function runBaseline(data, scenario) {
  const run = await createRun(data, scenario);
  const actions = [];
  let steps = 0;

  const push = (a) => actions.push(a);

  while (run.screen !== "end" && steps++ < MAX_RUN_STEPS) {
    const rng = Run.rngFor(run, "sim:" + steps);
    switch (run.screen) {
      case "zonepick": {
        const same = run.pending.options.filter((id) => (data.zoneEntry(id) || {}).continent === run.continent);
        const id = (same.length ? same : run.pending.options)[0];
        push({ t: "zone", id });
        await Run.chooseZone(run, data, id);
        break;
      }
      case "mechchoice": {
        const id = run.pending.options[0];
        push({ t: "mech", id });
        Run.chooseMechanic(run, data, id);
        break;
      }
      case "bosschoice": {
        const id = run.pending.options[0];
        push({ t: "boss", id });
        Run.chooseFinalBoss(run, data, id);
        break;
      }
      case "map": {
        const opts = Run.reachableNodes(run);
        const low = run.hp < run.maxHp * 0.5;
        const high = run.hp > run.maxHp * 0.75;
        const w = { fight: 3, event: 2.2, elite: high ? 2.4 : 0.4, rest: low ? 6 : 1.4, vendor: run.gold > 120 ? 2.5 : 0.8, treasure: 5, boss: 10 };
        const n = rng.weighted(opts, (x) => w[x.type] || 1);
        push({ t: "node", col: n.col });
        Run.enterNode(run, data, n.col);
        break;
      }
      case "combat": {
        const C = Run.beginCombat(run, data);
        let guard = 0;
        while (!C.result && guard++ < MAX_COMBAT_TURNS * 30) {
          if (C.turn > MAX_COMBAT_TURNS) { C.result = "lose"; C.phase = "over"; break; }
          const p = C.player;
          if (p.hp < p.maxHp * 0.4 && C.potions.length) {
            const i = C.potions.findIndex((id) => { const pot = C.data.potion(id); return pot && JSON.stringify(pot.effects).includes("\"heal\""); });
            if (i >= 0) { push({ t: "potion", idx: i, target: null }); Combat.usePotion(C, i); }
          }
          const incoming = incomingDamage(C);
          let best = null, bestScore = 0.01;
          for (const inst of C.pile.hand) {
            if (Combat.canPlayWhy(C, inst)) continue;
            const s = SimMod.cardScore(C, inst, incoming);
            if (s > bestScore) { best = inst; bestScore = s; }
          }
          if (!best) { push({ t: "end_turn" }); Combat.endTurn(C); continue; }
          const t = Combat.pickDefaultTarget(C);
          const tuid = t ? t.uid : null;
          const r = Combat.playCard(C, best.uid, tuid);
          if (!r.ok) { push({ t: "end_turn" }); Combat.endTurn(C); continue; }
          push({ t: "play", uid: best.uid, target: tuid });
          if (C.pending) {
            const uids = pickPendingUids(C);
            Combat.resolvePending(C, uids);
            push({ t: "resolve", uids });
          }
          if (r.endTurn && !C.result) { push({ t: "end_turn" }); Combat.endTurn(C); }
        }
        Run.afterCombat(run, data, C);
        break;
      }
      case "reward": {
        const pd = run.pending;
        if (pd.potion) { push({ t: "rw_potion", id: pd.potion }); Run.takePotion(run, data, pd.potion); }
        if (pd.relics.length) { push({ t: "rw_relic", id: pd.relics[0] }); Run.takeRelic(run, data, pd.relics[0]); }
        if (pd.cards.length && run.deck.length < 32) {
          const scored = pd.cards.map((id) => ({ id, s: SimMod.staticScore(data.card(id, run.classId) || { effects: [], cost: 1 }, 2) })).sort((a, b) => b.s - a.s);
          if (scored[0].s > 2) { push({ t: "rw_card", id: scored[0].id }); Run.takeCard(run, scored[0].id); }
        }
        push({ t: "rw_leave" });
        await Run.leaveNode(run, data);
        break;
      }
      case "vendor": {
        const shop = run.pending.shop;
        shop.relics.forEach((r, i) => { if (run.gold >= r.price) { push({ t: "buy", kind: "relic", idx: i }); Run.buy(run, data, "relic", i); } });
        const order = shop.cards.map((c, i) => ({ i, s: SimMod.staticScore(data.card(c.id, run.classId) || { effects: [], cost: 1 }, 2), p: c.price })).sort((a, b) => b.s - a.s);
        for (const o of order) if (o.s > 4 && run.gold >= o.p && run.deck.length < 30) { push({ t: "buy", kind: "card", idx: o.i }); Run.buy(run, data, "card", o.i); }
        shop.potions.forEach((p, i) => { if (run.potions.length < 2 && run.gold >= p.price + 60) { push({ t: "buy", kind: "potion", idx: i }); Run.buy(run, data, "potion", i); } });
        if (run.gold >= shop.removePrice) {
          const idx = run.deck.findIndex((c) => ["curse", "status"].includes((data.card(c.id, run.classId) || {}).type));
          const basic = run.deck.findIndex((c) => (data.card(c.id, run.classId) || {}).rarity === "basic" && run.deck.length > 12);
          const pick = idx >= 0 ? idx : basic;
          if (pick >= 0) { push({ t: "buy_remove", idx: pick }); Run.buyRemoval(run, pick); }
        }
        push({ t: "vendor_leave" });
        await Run.leaveNode(run, data);
        break;
      }
      case "rest":
      case "hub": {
        if (run.hp < run.maxHp * 0.7 || run.screen === "hub") { push({ t: "rest_heal" }); Run.restHeal(run, data); }
        if (run.screen === "hub" || run.hp >= run.maxHp * 0.7) {
          const ups = Run.upgradeableCards(run, data).map((u) => ({ ...u, s: SimMod.staticScore(data.card(u.c.id, run.classId), 2) })).sort((a, b) => b.s - a.s);
          if (ups.length && !run.pending.used.upgrade) { push({ t: "rest_upgrade", idx: ups[0].i }); Run.upgradeCard(run, ups[0].i); }
        }
        if (run.screen === "hub" && !run.pending.used.zone) { push({ t: "rest_zone" }); Run.restZoneAction(run, data); }
        push({ t: "rest_leave" });
        await Run.leaveScreen(run, data);
        break;
      }
      case "event": {
        const ev = Run.eventDef(run, data);
        const opts = ev.options.map((o, i) => ({ o, i })).filter(({ o }) => Run.optionAvailable(run, o));
        const safe = opts.filter(({ o }) => !JSON.stringify(o.effects).includes("\"self\"") || run.hp > run.maxHp * 0.6 || JSON.stringify(o.effects).includes("\"heal\""));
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
        if (run.hp > run.maxHp * 0.7) {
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
  return { agent_id: "baseline_greedy_v1", run, actions, stateObj, score, ...hashes };
}

// ---------- Strong TAS Solver (Beam Lookahead + Optimal Deck/Pathing) ----------
export async function runTasBeam(data, scenario) {
  const run = await createRun(data, scenario);
  const actions = [];
  let steps = 0;

  const push = (a) => actions.push(a);

  while (run.screen !== "end" && steps++ < MAX_RUN_STEPS) {
    switch (run.screen) {
      case "zonepick": {
        const same = run.pending.options.filter((id) => (data.zoneEntry(id) || {}).continent === run.continent);
        const id = (same.length ? same : run.pending.options)[0];
        push({ t: "zone", id });
        await Run.chooseZone(run, data, id);
        break;
      }
      case "mechchoice": {
        const id = run.pending.options[0];
        push({ t: "mech", id });
        Run.chooseMechanic(run, data, id);
        break;
      }
      case "bosschoice": {
        const id = run.pending.options[0];
        push({ t: "boss", id });
        Run.chooseFinalBoss(run, data, id);
        break;
      }
      case "map": {
        const opts = Run.reachableNodes(run);
        const hpRatio = run.hp / Math.max(1, run.maxHp);
        const scored = opts.map((n) => {
          let w = 1;
          switch (n.type) {
            case "boss": w = 100; break;
            case "treasure": w = 12; break;
            case "rest": w = hpRatio < 0.72 ? 20 : 6; break;
            case "vendor": w = run.gold >= 130 ? 11 : 2.5; break;
            case "event": w = hpRatio > 0.55 ? 6.5 : 4.5; break;
            case "fight": w = hpRatio > 0.45 ? 5.5 : 3.0; break;
            case "elite": w = hpRatio > 0.80 && run.deck.length >= 13 ? 7.5 : 0.3; break;
          }
          return { n, w };
        }).sort((a, b) => b.w - a.w);
        const chosen = scored[0].n;
        push({ t: "node", col: chosen.col });
        Run.enterNode(run, data, chosen.col);
        break;
      }
      case "combat": {
        const C = Run.beginCombat(run, data);
        let guard = 0;
        while (!C.result && guard++ < MAX_COMBAT_TURNS * 4) {
          if (C.turn > MAX_COMBAT_TURNS) { C.result = "lose"; C.phase = "over"; break; }
          const seq = solveTurnBeam(C, { beamWidth: 10, maxDepth: 7 });
          let ended = false;
          for (const step of seq) {
            if (C.result) break;
            if (step.t === "potion") {
              push(step);
              Combat.usePotion(C, step.idx, step.target);
            } else if (step.t === "play") {
              const r = Combat.playCard(C, step.uid, step.target);
              if (!r || !r.ok) break;
              push(step);
              if (r.endTurn) { ended = true; break; }
            } else if (step.t === "resolve") {
              Combat.resolvePending(C, step.uids);
              push(step);
            }
          }
          if (!C.result && !ended) {
            push({ t: "end_turn" });
            Combat.endTurn(C);
          } else if (!C.result && ended) {
            Combat.endTurn(C);
          }
        }
        Run.afterCombat(run, data, C);
        break;
      }
      case "reward": {
        const pd = run.pending;
        if (pd.potion) { push({ t: "rw_potion", id: pd.potion }); Run.takePotion(run, data, pd.potion); }
        if (pd.relics.length) { push({ t: "rw_relic", id: pd.relics[0] }); Run.takeRelic(run, data, pd.relics[0]); }
        if (pd.cards.length) {
          const scored = pd.cards
            .map((id) => ({ id, s: tasCardValue(data.card(id, run.classId), run.deck.length, run.classId) }))
            .sort((a, b) => b.s - a.s);
          if (scored[0].s > 3.5) {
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
        const order = shop.cards
          .map((c, i) => ({ i, s: tasCardValue(data.card(c.id, run.classId), run.deck.length, run.classId), p: c.price }))
          .sort((a, b) => b.s - a.s);
        for (const o of order) {
          if (o.s > 6.0 && run.gold >= o.p && run.deck.length < 24) {
            push({ t: "buy", kind: "card", idx: o.i });
            Run.buy(run, data, "card", o.i);
          }
        }
        shop.potions.forEach((p, i) => {
          if (run.potions.length < 2 && run.gold >= p.price + 50) {
            push({ t: "buy", kind: "potion", idx: i });
            Run.buy(run, data, "potion", i);
          }
        });
        if (run.gold >= shop.removePrice) {
          const curseIdx = run.deck.findIndex((c) => ["curse", "status"].includes((data.card(c.id, run.classId) || {}).type));
          const basicIdx = run.deck.findIndex((c) => !c.up && (data.card(c.id, run.classId) || {}).rarity === "basic" && run.deck.length > 10);
          const pick = curseIdx >= 0 ? curseIdx : basicIdx;
          if (pick >= 0) { push({ t: "buy_remove", idx: pick }); Run.buyRemoval(run, pick); }
        }
        push({ t: "vendor_leave" });
        await Run.leaveNode(run, data);
        break;
      }
      case "rest":
      case "hub": {
        const needHeal = run.hp < run.maxHp * 0.78 || run.screen === "hub";
        if (needHeal) { push({ t: "rest_heal" }); Run.restHeal(run, data); }
        if (run.screen === "hub" || !needHeal) {
          const ups = Run.upgradeableCards(run, data)
            .map((u) => ({ ...u, s: tasCardValue(data.card(u.c.id, run.classId), 12, run.classId) }))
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
          return !s.includes("\"self\"") || run.hp > run.maxHp * 0.75 || s.includes("\"heal\"");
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
        if (run.hp > run.maxHp * 0.85 && run.act < 4) {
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
  return { agent_id: "tas_beam_lookahead_v1", run, actions, stateObj, score, ...hashes };
}
