#!/usr/bin/env node
/**
 * open-tas-bench adapter for tooyipjee/codekeep (MIT, commit e3407129)
 * TypeScript deck-building tactical roguelike (5x4 lane grid, 21 engine modules).
 *
 * Loads unmodified upstream TypeScript directly under Node.js v22
 * (--experimental-strip-types) via node:module registerHooks.
 * Deterministically stubs Date.now() (run.ts:20, git-bonus.ts:24) and resets
 * module-level card/enemy ID counters before every run.
 *
 * Usage:
 *   node --experimental-strip-types adapter.mjs [upstream_dir] [out_dir]
 */

import { registerHooks } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const UPSTREAM_DIR = path.resolve(process.argv[2] || '/dev/shm/codekeep_work/upstream');
const OUT_DIR = path.resolve(process.argv[3] || '/dev/shm/codekeep_work/runs');
const FIXED_EPOCH_MS = 1700000000000;
const COMMIT_SHA = 'e3407129459d120c73becce13536aa4be405e0f5';
const GAME_ID = 'ext_js_codekeep';
const MAX_TURNS_PER_COMBAT = 60;
const BEAM_WIDTH = 20;
const SEEDS = [42, 99];

if (!existsSync(path.join(UPSTREAM_DIR, 'packages/server/src/engine/combat.ts'))) {
  throw new Error(`Upstream repo not found at ${UPSTREAM_DIR}`);
}

// Resolve @codekeep/shared -> packages/shared/src/index.ts and .js -> .ts
const sharedEntryUrl = pathToFileURL(path.join(UPSTREAM_DIR, 'packages/shared/src/index.ts')).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@codekeep/shared') {
      return { url: sharedEntryUrl, shortCircuit: true };
    }
    if (specifier.endsWith('.js') && context.parentURL && context.parentURL.startsWith('file://')) {
      const candidate = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL);
      if (existsSync(candidate)) {
        return { url: candidate.href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const engineUrl = (file) => pathToFileURL(path.join(UPSTREAM_DIR, 'packages/server/src/engine', file)).href;

const shared = await import('@codekeep/shared');
const rngMod = await import(engineUrl('rng.ts'));
const deckMod = await import(engineUrl('deck.ts'));
const enemiesMod = await import(engineUrl('enemies.ts'));
const runMod = await import(engineUrl('run.ts'));
const mapMod = await import(engineUrl('map.ts'));
const combatMod = await import(engineUrl('combat.ts'));
const encountersMod = await import(engineUrl('encounters.ts'));
const rewardsMod = await import(engineUrl('rewards.ts'));
const shopMod = await import(engineUrl('shop.ts'));
const eventsMod = await import(engineUrl('events.ts'));
const relicsMod = await import(engineUrl('relics.ts'));
const diffMod = await import(engineUrl('difficulty.ts'));
const bossesMod = await import(engineUrl('bosses.ts'));

const { COLUMNS, FRAGMENT_REWARDS, getCardDef } = shared;
const { mulberry32, hashSeed } = rngMod;
const { resetInstanceIdCounter, makeCardInstance } = deckMod;
const { resetEnemyIdCounter } = enemiesMod;
const { createRun, addCardToRunDeck, removeCardFromRunDeck, visitNode, healGate, spendFragments, gainFragments, addPotion } = runMod;
const { getReachableNodes } = mapMod;
const { createCombatState, playCard, endPlayerTurn } = combatMod;
const { pickEncounter } = encountersMod;
const { generateCardRewards } = rewardsMod;
const { generateShop } = shopMod;
const { pickEvent } = eventsMod;
const { pickRelicReward } = relicsMod;
const { getDifficultyModifiers } = diffMod;
const { getBossDef } = bossesMod;

function withFixedClock(fn) {
  const realDateNow = Date.now;
  Date.now = () => FIXED_EPOCH_MS;
  try {
    return fn();
  } finally {
    Date.now = realDateNow;
  }
}

function sha256(str) {
  return 'sha256:' + createHash('sha256').update(str).digest('hex');
}

function resetDeterministicState() {
  resetInstanceIdCounter();
  resetEnemyIdCounter();
}

function countEnemies(state) {
  let n = 0;
  for (const col of state.columns) n += col.enemies.length;
  return n;
}

function sumEnemyHp(state) {
  let hp = 0;
  for (const col of state.columns) {
    for (const e of col.enemies) hp += Math.max(0, e.hp);
  }
  return hp;
}

function occupiedColumns(state) {
  const cols = [];
  for (const col of state.columns) {
    if (col.enemies.length > 0) cols.push(col.index);
  }
  return cols;
}

function cardNeedsColumn(def) {
  if (!def) return false;
  return def.effects.some((e) => e.target === 'single' || e.target === 'column' || e.target === 'adjacent');
}

function getValidCombatActions(state) {
  const actions = [];
  if (state.phase !== 'player' || state.outcome !== 'undecided') return actions;
  const isFirstCardThisTurn = !state.events.some(
    (e) => e.type === 'card_played' && e.turn === state.turn,
  );
  const firstCardFree = relicsMod.hasFirstCardFree(state.relics) && isFirstCardThisTurn;
  const occ = occupiedColumns(state);

  for (let i = 0; i < state.hand.length; i++) {
    const card = state.hand[i];
    const def = getCardDef(card.defId);
    if (!def) continue;

    // Emplace option
    if (def.type === 'emplace' && def.emplaceCost !== undefined) {
      const cost = firstCardFree ? 0 : def.emplaceCost;
      if (cost <= state.resolve) {
        for (let c = 0; c < COLUMNS; c++) {
          if (state.columns[c].emplacement === null) {
            actions.push({ kind: 'play', cardIndex: i, cardId: def.id, targetColumn: c, asEmplace: true });
          }
        }
      }
    }

    // Cast option
    const castCost = firstCardFree ? 0 : def.cost;
    if (castCost <= state.resolve) {
      if (cardNeedsColumn(def)) {
        const targets = occ.length > 0 ? occ : [0];
        for (const c of targets) {
          actions.push({ kind: 'play', cardIndex: i, cardId: def.id, targetColumn: c, asEmplace: false });
        }
      } else {
        actions.push({ kind: 'play', cardIndex: i, cardId: def.id, targetColumn: 0, asEmplace: false });
      }
    }
  }
  return actions;
}

function evalCombatStateAfterTurn(s, startHp) {
  if (s.outcome === 'win') {
    return 100000 + s.gateHp * 40 + s.killsThisCombat * 50 - s.turn * 8;
  }
  if (s.outcome === 'lose') {
    return -100000 - sumEnemyHp(s) * 20;
  }
  let enemyThreat = 0;
  let enemyHp = 0;
  let enemyCount = 0;
  let emplacementScore = 0;
  let statusScore = 0;
  for (const col of s.columns) {
    if (col.emplacement) {
      emplacementScore += 18 + col.emplacement.hp * 0.6;
      if (col.enemies.length > 0) emplacementScore += 16;
    }
    for (const e of col.enemies) {
      enemyCount++;
      enemyHp += e.hp;
      enemyThreat += e.row * 6 + (e.intent?.type === 'attack' ? e.intent.value * 1.1 : 0);
      for (const st of e.statusEffects) {
        if (st.type === 'burn') statusScore += st.stacks * 4.5;
        if (st.type === 'vulnerable') statusScore += 6;
        if (st.type === 'weak') statusScore += 5;
      }
    }
  }
  const hpDelta = s.gateHp - startHp;
  return (
    s.gateHp * 16 +
    hpDelta * 22 +
    s.killsThisCombat * 55 +
    emplacementScore +
    statusScore -
    enemyHp * 3.8 -
    enemyCount * 24 -
    enemyThreat * 0.8 +
    s.resolve * 2.5
  );
}

function evalPartialCombatState(s) {
  if (s.outcome === 'win') return 100000 + s.gateHp * 40;
  let score = s.killsThisCombat * 60 + s.gateBlock * 3.2 + s.resolve * 4 + s.hand.length * 1.5;
  for (const col of s.columns) {
    if (col.emplacement) score += 20 + col.emplacement.hp * 0.5 + (col.enemies.length > 0 ? 12 : 0);
    for (const e of col.enemies) {
      score -= e.hp * 3.8 + 20;
      for (const st of e.statusEffects) {
        if (st.type === 'burn') score += st.stacks * 4.5;
        if (st.type === 'vulnerable') score += 6;
        if (st.type === 'weak') score += 5;
      }
    }
  }
  return score;
}

function combatStateKey(s) {
  const handIds = s.hand.map((c) => c.defId).sort().join(',');
  const enemyPart = s.columns
    .map((col) => {
      const emp = col.emplacement ? `E${col.emplacement.cardDefId}:${col.emplacement.hp}` : '';
      const es = col.enemies.map((e) => `${e.hp}/${e.row}`).join('.');
      return `${emp}[${es}]`;
    })
    .join('|');
  return `${s.resolve}|${s.gateHp}|${s.gateBlock}|${handIds}|${enemyPart}`;
}

function solveTurnBeam(initialState) {
  const startHp = initialState.gateHp;
  let bestSeq = [];
  let bestVal = -Infinity;

  // Evaluate ending turn immediately
  {
    const sim = structuredClone(initialState);
    endPlayerTurn(sim);
    const v = evalCombatStateAfterTurn(sim, startHp);
    if (v > bestVal) {
      bestVal = v;
      bestSeq = [];
    }
  }

  let beam = [{ state: structuredClone(initialState), seq: [], pScore: evalPartialCombatState(initialState) }];
  const maxDepth = 7;

  for (let depth = 0; depth < maxDepth && beam.length > 0; depth++) {
    const nextMap = new Map();
    for (const node of beam) {
      const actions = getValidCombatActions(node.state);
      for (const act of actions) {
        const ns = structuredClone(node.state);
        const before = ns.events.length;
        playCard(ns, act.cardIndex, act.targetColumn, act.asEmplace);
        if (ns.events.length === before && ns.hand.length === node.state.hand.length) {
          continue; // illegal no-op
        }
        const nseq = [...node.seq, act];

        if (ns.outcome === 'win') {
          const v = evalCombatStateAfterTurn(ns, startHp);
          if (v > bestVal) {
            bestVal = v;
            bestSeq = nseq;
          }
          continue;
        }

        // Evaluate ending turn after this sequence
        const simEnd = structuredClone(ns);
        endPlayerTurn(simEnd);
        const vEnd = evalCombatStateAfterTurn(simEnd, startHp);
        if (vEnd > bestVal) {
          bestVal = vEnd;
          bestSeq = nseq;
        }

        if (ns.resolve > 0 || ns.hand.some((c) => (getCardDef(c.defId)?.cost ?? 9) === 0)) {
          const pScore = evalPartialCombatState(ns);
          const key = combatStateKey(ns);
          const prev = nextMap.get(key);
          if (!prev || pScore > prev.pScore) {
            nextMap.set(key, { state: ns, seq: nseq, pScore });
          }
        }
      }
    }
    beam = Array.from(nextMap.values())
      .sort((a, b) => b.pScore - a.pScore)
      .slice(0, BEAM_WIDTH);
  }

  return bestSeq;
}

function chooseBaselineTurnActions(state) {
  const seq = [];
  const sim = structuredClone(state);
  let safety = 0;
  while (sim.phase === 'player' && sim.outcome === 'undecided' && safety < 12) {
    safety++;
    let played = false;
    const occ = occupiedColumns(sim);
    const targetCol = occ.length > 0 ? occ[0] : 0;
    for (let i = 0; i < sim.hand.length; i++) {
      const card = sim.hand[i];
      const def = getCardDef(card.defId);
      if (!def) continue;
      if (def.cost <= sim.resolve) {
        const before = sim.hand.length;
        playCard(sim, i, targetCol, false);
        if (sim.hand.length < before || sim.outcome !== 'undecided') {
          seq.push({ kind: 'play', cardIndex: i, cardId: def.id, targetColumn: targetCol, asEmplace: false });
          played = true;
          break;
        }
      }
    }
    if (!played) break;
  }
  return seq;
}

function scoreCardDef(def) {
  if (!def) return -100;
  let score = 0;
  if (def.rarity === 'legendary') score += 28;
  else if (def.rarity === 'rare') score += 20;
  else if (def.rarity === 'uncommon') score += 12;
  else score += 5;
  if (def.type === 'emplace') score += 12;
  if (def.cost === 0) score += 10;
  for (const e of def.effects) {
    if (e.type === 'damage') score += e.value * (e.target === 'all' ? 2.6 : e.target === 'column' ? 1.8 : 1.1);
    if (e.type === 'block') score += e.value * 1.1;
    if (e.type === 'heal') score += e.value * 1.6;
    if (e.type === 'draw') score += e.value * 8;
    if (e.type === 'resolve') score += e.value * 14;
    if (e.type === 'burn' || e.type === 'vulnerable' || e.type === 'weak') score += e.value * 3.5;
    if (e.type === 'trigger_emplacements') score += 10;
    if (e.type === 'damage_plus_block' || e.type === 'damage_equal_block' || e.type === 'replay_last') score += 12;
  }
  score -= def.cost * 4;
  return score;
}

function scoreRelic(relic) {
  const pref = {
    max_resolve_bonus: 100,
    first_card_free: 95,
    gain_resolve: 85,
    draw_cards: 80,
    deal_damage_all: 72,
    block_on_emplace: 68,
    emplace_hp_bonus: 65,
    gain_block: 60,
    apply_vulnerable_all: 58,
    apply_weak_all: 55,
    heal: 50,
    fragment_bonus: 45,
    extra_card_reward: 42,
    burn_on_kill: 40,
    deal_damage_column: 38,
  };
  return pref[relic.effect.type] ?? 30;
}

function applyEventEffect(run, effect, rng) {
  switch (effect.type) {
    case 'heal': return healGate(run, effect.value);
    case 'damage': return { ...run, gateHp: Math.max(1, run.gateHp - effect.value) };
    case 'fragments': return effect.value >= 0 ? gainFragments(run, effect.value) : (spendFragments(run, -effect.value) ?? { ...run, fragments: 0 });
    case 'max_hp': return { ...run, gateMaxHp: run.gateMaxHp + effect.value, gateHp: Math.min(run.gateMaxHp + effect.value, run.gateHp + Math.max(0, effect.value)) };
    case 'add_card': return effect.cardId ? addCardToRunDeck(run, makeCardInstance(effect.cardId)) : run;
    case 'remove_random_card': {
      if (run.deck.length <= 5) return run;
      const idx = Math.floor(rng() * run.deck.length);
      return removeCardFromRunDeck(run, run.deck[idx].instanceId);
    }
    case 'add_relic': {
      if (effect.relicId && !run.relics.includes(effect.relicId)) {
        return { ...run, relics: [...run.relics, effect.relicId] };
      }
      const picked = pickRelicReward(rng, run.relics, 1);
      if (picked.length > 0) return { ...run, relics: [...run.relics, picked[0].id] };
      return run;
    }
    case 'add_potion': {
      return addPotion(run, effect.potionId || 'heal_potion') ?? run;
    }
    default: return run;
  }
}

function chooseMapNode(reachable, run, policy) {
  if (policy === 'baseline') return reachable[0];
  const hpFrac = run.gateHp / Math.max(1, run.gateMaxHp);
  const scored = reachable.map((n) => {
    let s = 0;
    if (n.type === 'boss') s = 1000;
    else if (n.type === 'rest') s = hpFrac < 0.65 ? 95 : 25;
    else if (n.type === 'shop') s = run.fragments >= 50 ? 85 : 30;
    else if (n.type === 'elite') s = hpFrac >= 0.58 ? 82 : 10;
    else if (n.type === 'event') s = 55;
    else if (n.type === 'combat') s = 60;
    return { n, s };
  });
  scored.sort((a, b) => b.s - a.s || a.n.column - b.n.column);
  return scored[0].n;
}

function computeRunScore(metrics) {
  return (
    (metrics.cleared ? 1000 : 0) +
    metrics.nodes_cleared * 100 +
    metrics.elites_defeated * 150 +
    metrics.total_kills * 20 +
    Math.max(0, metrics.final_gate_hp) * 5 +
    metrics.relics_count * 75 +
    metrics.fragments
  );
}

function runCampaign(seed, policy, replayActions = null) {
  resetDeterministicState();
  const seedStr = `otb-codekeep-${seed}`;
  let run = withFixedClock(() => createRun(seedStr, 0, 'normal'));
  const difficulty = getDifficultyModifiers(1, 0, 'normal');
  const macroRng = mulberry32(hashSeed(seedStr) ^ 0x51f15e3);
  const actions = [];
  let replayIdx = 0;

  let nodesCleared = 0;
  let elitesDefeated = 0;
  let totalKills = 0;
  let totalTurns = 0;
  let cardsPlayed = 0;
  let emplacementsPlaced = 0;
  let cleared = false;
  let termination = 'max_steps';

  const takeAction = (a) => {
    if (replayActions) {
      const expected = replayActions[replayIdx++];
      if (!expected) throw new Error(`Replay exhausted at index ${replayIdx - 1}`);
      return expected;
    }
    actions.push({ i: actions.length, ...a });
    return a;
  };

  for (let step = 0; step < 20; step++) {
    const reachable = getReachableNodes(run.map, run.currentNodeId);
    if (reachable.length === 0) break;

    let chosenNode;
    if (replayActions) {
      const act = takeAction({});
      if (act.kind !== 'node') throw new Error(`Expected node action, got ${act.kind}`);
      chosenNode = reachable.find((n) => n.id === act.nodeId);
      if (!chosenNode) throw new Error(`Invalid nodeId ${act.nodeId}`);
    } else {
      chosenNode = chooseMapNode(reachable, run, policy);
      takeAction({ kind: 'node', nodeId: chosenNode.id, nodeType: chosenNode.type });
    }

    run = visitNode(run, chosenNode.id);

    if (chosenNode.type === 'combat' || chosenNode.type === 'elite' || chosenNode.type === 'boss') {
      const combatSeed = hashSeed(`${seedStr}-r${chosenNode.row}-c${chosenNode.column}`);
      let enemyWave;
      if (chosenNode.type === 'boss') {
        const bossDef = getBossDef(1);
        enemyWave = [{ templateId: bossDef ? bossDef.templateId : 'boss_suture', column: 2 }];
      } else {
        const enc = pickEncounter(1, macroRng, chosenNode.type === 'elite');
        enemyWave = enc.enemies;
      }

      let combat = createCombatState(
        run.deck,
        combatSeed,
        run.gateHp,
        run.gateMaxHp,
        enemyWave,
        run.relics,
        difficulty,
      );

      while (combat.outcome === 'undecided' && combat.turn <= MAX_TURNS_PER_COMBAT) {
        let turnSeq;
        if (replayActions) {
          turnSeq = [];
          while (true) {
            const act = takeAction({});
            if (act.kind === 'end_turn') break;
            if (act.kind !== 'play') throw new Error(`Expected play/end_turn, got ${act.kind}`);
            turnSeq.push(act);
          }
          for (const a of turnSeq) {
            playCard(combat, a.cardIndex, a.targetColumn, !!a.asEmplace);
            cardsPlayed++;
            if (a.asEmplace) emplacementsPlaced++;
          }
        } else {
          turnSeq = policy === 'tas' ? solveTurnBeam(combat) : chooseBaselineTurnActions(combat);
          for (const a of turnSeq) {
            playCard(combat, a.cardIndex, a.targetColumn, !!a.asEmplace);
            cardsPlayed++;
            if (a.asEmplace) emplacementsPlaced++;
            takeAction({
              kind: 'play',
              cardIndex: a.cardIndex,
              cardId: a.cardId,
              targetColumn: a.targetColumn,
              asEmplace: !!a.asEmplace,
            });
          }
          takeAction({ kind: 'end_turn' });
        }

        if (combat.outcome === 'undecided') {
          endPlayerTurn(combat);
        }
      }

      totalTurns += combat.turn;
      totalKills += combat.killsThisCombat;
      run = { ...run, gateHp: Math.max(0, combat.gateHp), combat: null };

      if (combat.outcome !== 'win') {
        termination = combat.outcome === 'lose' ? 'gate_destroyed' : 'turn_cap';
        break;
      }

      nodesCleared++;
      const fragReward = FRAGMENT_REWARDS[chosenNode.type] ?? 15;
      run = gainFragments(run, fragReward);

      if (chosenNode.type === 'boss') {
        cleared = true;
        termination = 'boss_defeated';
        break;
      }

      if (chosenNode.type === 'elite') {
        elitesDefeated++;
        const relicChoices = pickRelicReward(macroRng, run.relics, 3);
        if (relicChoices.length > 0) {
          let chosenRelic = relicChoices[0];
          if (replayActions) {
            const act = takeAction({});
            chosenRelic = relicChoices.find((r) => r.id === act.relicId) ?? relicChoices[0];
          } else {
            if (policy === 'tas') {
              chosenRelic = [...relicChoices].sort((a, b) => scoreRelic(b) - scoreRelic(a))[0];
            }
            takeAction({ kind: 'relic', relicId: chosenRelic.id });
          }
          run = { ...run, relics: [...run.relics, chosenRelic.id] };
        }
      }

      const cardChoices = generateCardRewards(macroRng, 3);
      if (cardChoices.length > 0) {
        if (replayActions) {
          const act = takeAction({});
          if (act.kind === 'reward_card' && act.cardId) {
            run = addCardToRunDeck(run, makeCardInstance(act.cardId));
          }
        } else if (policy === 'tas') {
          const best = [...cardChoices].sort((a, b) => scoreCardDef(b) - scoreCardDef(a))[0];
          const bestScore = scoreCardDef(best);
          if (bestScore >= 12 || run.deck.length < 15) {
            run = addCardToRunDeck(run, makeCardInstance(best.id));
            takeAction({ kind: 'reward_card', cardId: best.id });
          } else {
            takeAction({ kind: 'reward_skip' });
          }
        } else {
          run = addCardToRunDeck(run, makeCardInstance(cardChoices[0].id));
          takeAction({ kind: 'reward_card', cardId: cardChoices[0].id });
        }
      }
    } else if (chosenNode.type === 'rest') {
      const healAmt = Math.floor(run.gateMaxHp * 0.3);
      run = healGate(run, healAmt);
      nodesCleared++;
      if (replayActions) takeAction({});
      else takeAction({ kind: 'rest', heal: healAmt });
    } else if (chosenNode.type === 'shop') {
      const shopItems = generateShop(macroRng);
      nodesCleared++;
      if (replayActions) {
        const act = takeAction({});
        if (act.kind === 'shop_buy' && act.itemIdx !== undefined) {
          const item = shopItems[act.itemIdx];
          if (item && run.fragments >= item.cost) {
            run = spendFragments(run, item.cost) ?? run;
            if (item.type === 'card' && item.cardDef) run = addCardToRunDeck(run, makeCardInstance(item.cardDef.id));
            else if (item.type === 'potion' && item.potionDef) run = addPotion(run, item.potionDef.id) ?? run;
            else if (item.type === 'card_remove') {
              const strike = run.deck.find((c) => c.defId === 'strike');
              if (strike) run = removeCardFromRunDeck(run, strike.instanceId);
            }
          }
        }
      } else if (policy === 'tas') {
        let bestIdx = -1;
        let bestVal = 14;
        for (let idx = 0; idx < shopItems.length; idx++) {
          const item = shopItems[idx];
          if (run.fragments < item.cost) continue;
          let val = 0;
          if (item.type === 'card' && item.cardDef) val = scoreCardDef(item.cardDef);
          else if (item.type === 'card_remove' && run.deck.some((c) => c.defId === 'strike') && run.deck.length > 9) val = 24;
          if (val > bestVal) {
            bestVal = val;
            bestIdx = idx;
          }
        }
        if (bestIdx >= 0) {
          const item = shopItems[bestIdx];
          run = spendFragments(run, item.cost) ?? run;
          if (item.type === 'card' && item.cardDef) run = addCardToRunDeck(run, makeCardInstance(item.cardDef.id));
          else if (item.type === 'card_remove') {
            const strike = run.deck.find((c) => c.defId === 'strike');
            if (strike) run = removeCardFromRunDeck(run, strike.instanceId);
          }
          takeAction({ kind: 'shop_buy', itemIdx: bestIdx, itemType: item.type });
        } else {
          takeAction({ kind: 'shop_skip' });
        }
      } else {
        takeAction({ kind: 'shop_skip' });
      }
    } else if (chosenNode.type === 'event') {
      const ev = pickEvent(1, macroRng);
      let choiceIdx = 0;
      if (replayActions) {
        const act = takeAction({});
        choiceIdx = act.choiceIdx ?? 0;
      } else {
        if (policy === 'tas' && ev.choices.length > 1) {
          let bestScore = -Infinity;
          for (let ci = 0; ci < ev.choices.length; ci++) {
            const ch = ev.choices[ci];
            let s = 0;
            for (const eff of ch.effects ?? []) {
              if (eff.type === 'heal') s += eff.value * 2;
              if (eff.type === 'damage') s -= eff.value * 2.5;
              if (eff.type === 'max_hp') s += eff.value * 3;
              if (eff.type === 'fragments') s += eff.value * 0.6;
              if (eff.type === 'add_relic') s += 35;
              if (eff.type === 'add_card') s += 10;
              if (eff.type === 'remove_random_card') s += 6;
            }
            if (s > bestScore) {
              bestScore = s;
              choiceIdx = ci;
            }
          }
        }
        takeAction({ kind: 'event', eventId: ev.id, choiceIdx });
      }
      const chosenChoice = ev.choices[Math.min(choiceIdx, ev.choices.length - 1)];
      if (chosenChoice && Array.isArray(chosenChoice.effects)) {
        for (const eff of chosenChoice.effects) {
          run = applyEventEffect(run, eff, macroRng);
        }
      }
      nodesCleared++;
    }
  }

  const metrics = {
    cleared,
    termination_reason: termination,
    nodes_cleared: nodesCleared,
    elites_defeated: elitesDefeated,
    total_kills: totalKills,
    total_turns: totalTurns,
    cards_played: cardsPlayed,
    emplacements_placed: emplacementsPlaced,
    final_gate_hp: run.gateHp,
    gate_max_hp: run.gateMaxHp,
    deck_size: run.deck.length,
    relics_count: run.relics.length,
    relics: run.relics,
    fragments: run.fragments,
  };
  const finalScore = computeRunScore(metrics);
  const actionsJson = JSON.stringify(replayActions ?? actions);
  const actionsSha = sha256(actionsJson);
  const stateDigest = sha256(JSON.stringify({ runId: run.id, metrics, finalScore, actionsSha }));

  return {
    actions: replayActions ?? actions,
    actions_sha256: actionsSha,
    determinism_hash: stateDigest,
    final_score: finalScore,
    frames_or_moves: (replayActions ?? actions).length,
    metrics,
  };
}

mkdirSync(OUT_DIR, { recursive: true });
const summary = [];

for (const seed of SEEDS) {
  for (const policy of ['baseline', 'tas']) {
    const t0 = Date.now();
    const run1 = runCampaign(seed, policy);
    const run2 = runCampaign(seed, policy);
    const replay = runCampaign(seed, policy, run1.actions);
    const elapsedMs = Date.now() - t0;

    const matchDouble =
      run1.determinism_hash === run2.determinism_hash &&
      run1.actions_sha256 === run2.actions_sha256 &&
      run1.final_score === run2.final_score &&
      run1.frames_or_moves === run2.frames_or_moves;

    const matchReplay =
      run1.determinism_hash === replay.determinism_hash &&
      run1.final_score === replay.final_score &&
      run1.frames_or_moves === replay.frames_or_moves;

    if (!matchDouble || !matchReplay) {
      throw new Error(`Determinism check failed for seed=${seed} policy=${policy} double=${matchDouble} replay=${matchReplay}`);
    }

    const levelId = `act1_s${seed}_${policy}`;
    const agentId = policy === 'tas' ? `tas_beam_w${BEAM_WIDTH}_macro` : 'baseline_simple_leftmost';
    const filename = `${GAME_ID}_${levelId}.json`;

    const payload = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: levelId,
      rng_seed: seed,
      tick_rate_hz: 0,
      actions: run1.actions,
      final_score: run1.final_score,
      frames_or_moves: run1.frames_or_moves,
      metric_label: 'campaign_score (clear=+1000, node=+100, elite=+150, kill=+20, hp=+5, relic=+75, frag=+1)',
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `Act 1 normal (${policy}) on tooyipjee/codekeep @ e3407129. Date.now() stubbed to ${FIXED_EPOCH_MS}. Double-run & action-replay verified on pro5kvrdma2.`,
      extra: {
        upstream_repo: 'tooyipjee/codekeep',
        license: 'MIT',
        policy,
        fixed_epoch_ms: FIXED_EPOCH_MS,
        beam_width: policy === 'tas' ? BEAM_WIDTH : 0,
        ...run1.metrics,
        actions_sha256: run1.actions_sha256,
        double_run_elapsed_ms: elapsedMs,
      },
    };

    const outPath = path.join(OUT_DIR, filename);
    writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n');
    summary.push({
      filename,
      seed,
      policy,
      cleared: run1.metrics.cleared,
      termination: run1.metrics.termination_reason,
      nodes_cleared: run1.metrics.nodes_cleared,
      elites_defeated: run1.metrics.elites_defeated,
      total_kills: run1.metrics.total_kills,
      final_gate_hp: run1.metrics.final_gate_hp,
      fragments: run1.metrics.fragments,
      final_score: run1.final_score,
      frames_or_moves: run1.frames_or_moves,
      determinism_hash: run1.determinism_hash,
      actions_sha256: run1.actions_sha256,
      elapsed_ms: elapsedMs,
    });
    console.log(
      `[OK] ${filename} | score=${run1.final_score} | cleared=${run1.metrics.cleared} (${run1.metrics.termination_reason}) | nodes=${run1.metrics.nodes_cleared} | kills=${run1.metrics.total_kills} | hp=${run1.metrics.final_gate_hp} | moves=${run1.frames_or_moves} | ${elapsedMs}ms`
    );
  }
}

writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log('SUMMARY_DONE');
