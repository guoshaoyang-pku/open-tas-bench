import * as rf from './core_bundle.mjs';

function kickoffMatchHeadless(run) {
  const readyRun = run.phase === 'PRE_MATCH' ? rf.startRunMatch(run) : run;
  return {
    readyRun,
    matchRng: new rf.RogueFutRng(readyRun.matchState.config.seed),
  };
}

function getAvailableUsableCards(run) {
  const ms = run.matchState;
  const exhausted = new Set(ms.exhaustedCardIds ?? []);
  return run.squad.filter((c) => {
    if (exhausted.has(c.id)) return false;
    if (rf.isCardBlockedByBossModifier(c, ms.bossModifier)) return false;
    return true;
  });
}

function cardPower(c) {
  const a = c.attributes ?? { calidad: 0, fisico: 0, mentalidad: 0 };
  let ed = 0;
  if (c.edition === 'FOIL') ed = 15;
  else if (c.edition === 'HOLO') ed = 28;
  else if (c.edition === 'CANTERANO') ed = 8;
  else if (c.edition === 'MALDITO') ed = 20;
  return (a.calidad ?? 0) * 1.4 + (a.fisico ?? 0) * 0.6 + (a.mentalidad ?? 0) * 0.6 + ed;
}

function evalSelection(run, cardIds, revulsivoSlot = null) {
  let sim = rf.runClearCardSelection(run);
  for (const cid of cardIds) {
    sim = rf.runInsertCardAt(sim, cid);
  }
  if (!sim.matchState.pendingChance) return null;
  if (revulsivoSlot !== null) {
    sim = rf.runSelectRevulsivo(sim, revulsivoSlot);
  }
  const calc = sim.matchState.pendingChance.calculation;
  if (!calc) return null;
  const peligro = calc.peligro ?? 0;
  const barra = calc.adjustedBarraRival ?? 100;
  const margin = peligro - barra;
  const goal = peligro >= barra;
  return { peligro, barra, margin, goal, cardIds, revulsivoSlot };
}

function chooseBaselineAttack(run) {
  const ms = run.matchState;
  const minReq = rf.getMinCardsRequiredForAttack(ms);
  const usable = getAvailableUsableCards(run);
  const picked = usable.slice(0, Math.min(minReq, usable.length)).map((c) => c.id);
  return { cardIds: picked, revulsivoSlot: null };
}

function chooseTasAttack(run) {
  const ms = run.matchState;
  const minReq = rf.getMinCardsRequiredForAttack(ms);
  const maxAllow = rf.getMaxCardsAllowedForAttack(ms);
  const usable = getAvailableUsableCards(run);
  if (usable.length < minReq) {
    return { cardIds: usable.map((c) => c.id), revulsivoSlot: null };
  }

  // Budget cards across the remaining regular chances (4 total in a standard match).
  // Remember: exhausted cards do NOT reset until Emergency Last Breath or next match.
  const regularTotal = 4;
  const chancesLeft = Math.max(1, regularTotal - ms.history.length);
  const reserveNeeded = (chancesLeft - 1) * minReq;
  const maxAffordable = Math.max(minReq, Math.min(maxAllow, usable.length - reserveNeeded));

  const sorted = [...usable].sort((a, b) => cardPower(b) - cardPower(a));
  const pool = sorted.slice(0, Math.min(sorted.length, 9));

  const candidates = [];
  const cap = 100;

  function genCombos(start, targetSize, acc) {
    if (candidates.length >= cap) return;
    if (acc.length === targetSize) {
      candidates.push(acc.slice());
      return;
    }
    const need = targetSize - acc.length;
    for (let i = start; i <= pool.length - need; i++) {
      acc.push(pool[i]);
      genCombos(i + 1, targetSize, acc);
      acc.pop();
      if (candidates.length >= cap) return;
    }
  }

  const hiSize = Math.min(maxAffordable, pool.length);
  // Prioritize compact winning hands (minReq first) to conserve cards for remaining chances
  for (let sz = minReq; sz <= hiSize; sz++) {
    genCombos(0, sz, []);
  }
  const lowSave = [...usable].sort((a, b) => cardPower(a) - cardPower(b)).slice(0, minReq);
  candidates.push(lowSave);

  let bestGoal = null;
  let bestGoalScore = -1e12;
  let bestAny = null;
  let bestAnyScore = -1e12;
  const posRank = { POR: 0, DEF: 1, MED: 2, DEL: 3 };

  for (const combo of candidates) {
    const orderings = [];
    for (let f = 0; f < combo.length; f++) {
      const rest = combo.filter((_, idx) => idx !== f);
      orderings.push([...rest, combo[f]].map((c) => c.id));
    }
    const posOrder = [...combo]
      .sort((a, b) => (posRank[a.position] ?? 2) - (posRank[b.position] ?? 2) || cardPower(a) - cardPower(b))
      .map((c) => c.id);
    orderings.push(posOrder);

    // Compute average card power spent so we prefer conserving stars when scoring a goal anyway
    const avgPowSpent = combo.reduce((s, c) => s + cardPower(c), 0);

    for (const ids of orderings) {
      const ev = evalSelection(run, ids, null);
      if (!ev) continue;
      // Track best overall (in case no goal is possible without revulsivo)
      const anySc = ev.margin * 10 + ev.peligro * 0.5 - ids.length * 4;
      if (anySc > bestAnyScore) {
        bestAnyScore = anySc;
        bestAny = ev;
      }
      // Track best *goal-scoring* hand: strongly conserve cards & star power when remaining chances > 1
      if (ev.goal) {
        const conserveWeight = chancesLeft > 1 ? 1.8 : 0.05;
        const gSc = -ids.length * 120 * conserveWeight - avgPowSpent * conserveWeight + ev.peligro * 0.25;
        if (gSc > bestGoalScore) {
          bestGoalScore = gSc;
          bestGoal = ev;
        }
      }
    }
  }

  if (bestGoal) {
    return { cardIds: bestGoal.cardIds, revulsivoSlot: null };
  }

  // No non-revulsivo goal found: check unused revulsivos on best candidate
  const best = bestAny;
  if (best && !rf.isRevulsivoBlockedByBoss(ms.bossModifier)) {
    const unusedSlots = [];
    for (let s = 0; s < ms.revulsivos.length; s++) {
      if (ms.revulsivos[s] && !ms.revulsivos[s].used) unusedSlots.push(s);
    }
    for (const slot of unusedSlots) {
      const ev = evalSelection(run, best.cardIds, slot);
      if (ev && ev.goal) {
        return { cardIds: ev.cardIds, revulsivoSlot: slot };
      }
    }
  }

  return best
    ? { cardIds: best.cardIds, revulsivoSlot: best.revulsivoSlot }
    : chooseBaselineAttack(run);
}

function chooseStarterPerkTas(offers, squad) {
  if (!offers || offers.length === 0) return null;
  const tagCounts = {};
  for (const c of squad) {
    for (const t of c.tags ?? []) {
      tagCounts[t] = (tagCounts[t] ?? 0) + 1;
    }
  }
  let best = offers[0];
  let bestVal = -1;
  for (const p of offers) {
    const desc = `${p.name ?? ''} ${p.description ?? ''}`.toLowerCase();
    let v = p.rarity === 'legendario' ? 40 : p.rarity === 'epico' ? 32 : p.rarity === 'raro' ? 25 : 15;
    if (desc.includes('mult') || desc.includes('x1.') || desc.includes('x2')) v += 18;
    if (desc.includes('pegada') || desc.includes('ficha')) v += 12;
    if (desc.includes('barra')) v += 14;
    if (desc.includes('mon') || desc.includes('oro')) v += 6;
    for (const [tag, cnt] of Object.entries(tagCounts)) {
      if (desc.includes(tag.toLowerCase())) v += cnt * 4;
    }
    if (v > bestVal) {
      bestVal = v;
      best = p;
    }
  }
  return best.id;
}

function handleShopBaseline(run, actions) {
  if (rf.canSkipShop(run.shop)) {
    const reward = 'BONUS_COINS';
    actions.push({ tipo: 'SALTAR_TIENDA', rewardType: reward });
    run = rf.applySkipShopReward(run, reward);
    if (run.phase === 'PRE_MATCH') {
      const kicked = kickoffMatchHeadless(run);
      run = kicked.readyRun;
      return { run, matchRng: kicked.matchRng };
    }
  }
  if (run.phase === 'SHOP') {
    actions.push({ tipo: 'SIGUIENTE_PARTIDO' });
    run = rf.advanceFromShopToNextMatch(run);
    const kicked = kickoffMatchHeadless(run);
    return { run: kicked.readyRun, matchRng: kicked.matchRng };
  }
  return { run, matchRng: null };
}

function handleShopTas(run, actions) {
  const shop = run.shop;
  if (!shop || shop.mutatorRules?.closed) {
    if (run.phase === 'SHOP') {
      actions.push({ tipo: 'SIGUIENTE_PARTIDO' });
      run = rf.advanceFromShopToNextMatch(run);
      const kicked = kickoffMatchHeadless(run);
      return { run: kicked.readyRun, matchRng: kicked.matchRng };
    }
    return { run, matchRng: null };
  }

  for (const offer of [...(shop.perks ?? [])]) {
    if (run.phase !== 'SHOP' || !run.shop) break;
    if (run.perks.length >= run.maxPerkSlots) break;
    const price = rf.applyMutatorShopPrice(offer.price, run.shop.mutatorRules);
    if (offer.purchased || run.coins < price) continue;
    actions.push({ tipo: 'COMPRAR_PERK_TIENDA', offerId: offer.offerId, replaceSlotIndex: null });
    run = rf.buyShopPerk(run, offer.offerId, null);
  }

  if (run.phase === 'SHOP' && run.shop) {
    for (const offer of [...(shop.cards ?? [])]) {
      if (run.phase !== 'SHOP' || !run.shop) break;
      if (offer.purchased) continue;
      const effPrice = rf.applyMutatorShopPrice(rf.getShopCardEffectivePrice(offer, run.perks), run.shop.mutatorRules);
      if (run.coins < effPrice) continue;
      const newPow = cardPower(offer.card);
      let worstIdx = -1;
      let worstGain = 10;
      for (let i = 0; i < run.squad.length; i++) {
        if (!rf.canReplaceSquadCardWithPosition(run.squad, i, offer.card.position)) continue;
        const gain = newPow - cardPower(run.squad[i]);
        if (gain > worstGain) {
          worstGain = gain;
          worstIdx = i;
        }
      }
      if (worstIdx >= 0) {
        actions.push({ tipo: 'COMPRAR_CROMO_TIENDA', offerId: offer.offerId, replaceSquadIndex: worstIdx });
        run = rf.buyShopCardAndReplace(run, offer.offerId, worstIdx);
      }
    }
  }

  if (run.phase === 'SHOP' && run.shop) {
    const restockCost = rf.applyMutatorShopPrice(rf.REVULSIVO_RESTOCK_COST, run.shop.mutatorRules);
    for (let s = 0; s < run.revulsivos.length; s++) {
      if (run.coins < restockCost) break;
      if (run.revulsivos[s]?.used && run.revulsivos[s]?.acquired) {
        actions.push({ tipo: 'REPONER_REVULSIVO', slotIndex: s });
        run = rf.restockRevulsivoInShop(run, s);
      }
    }
  }

  for (let tries = 0; tries < 4; tries++) {
    if (run.phase !== 'SHOP' || !run.shop) break;
    if (run.shop.mutatorRules?.disableLevelUp) break;
    let bestIdx = -1;
    let bestPow = -1;
    for (let i = 0; i < run.squad.length; i++) {
      const c = run.squad[i];
      if ((c.level ?? 1) >= 5) continue;
      const cost = rf.getCardLevelUpCost(c, run.shop.mutatorRules);
      if (run.coins >= cost && cardPower(c) > bestPow) {
        bestPow = cardPower(c);
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    actions.push({ tipo: 'ENTRENAR_CROMO', squadIndex: bestIdx });
    run = rf.levelUpCardInShop(run, bestIdx);
  }

  if (run.phase === 'SHOP') {
    actions.push({ tipo: 'SIGUIENTE_PARTIDO' });
    run = rf.advanceFromShopToNextMatch(run);
    const kicked = kickoffMatchHeadless(run);
    return { run: kicked.readyRun, matchRng: kicked.matchRng };
  }
  return { run, matchRng: null };
}

export function solveScenario(scenario, tier = 'tas', maxDecisions = 600) {
  const t0 = performance.now();
  const actions = [];
  let run = rf.createInitialRun(scenario.runSeed);
  const runRng = new rf.RogueFutRng(run.runSeed);
  let matchRng = new rf.RogueFutRng(run.matchState.config.seed);

  if (rf.STARTER_FORMATION_OPTIONS.includes(scenario.formation)) {
    actions.push({ tipo: 'ELEGIR_FORMACION_INICIAL', formacion: scenario.formation });
    run = rf.chooseStarterFormation(run, scenario.formation);
  }

  let safety = 0;
  let failureReason = null;

  while (safety < maxDecisions && actions.length < maxDecisions) {
    safety++;

    if (run.hasContinentalTrophy || run.divisionsCleared >= 4) {
      break;
    }

    if (run.phase === 'GAME_OVER' || run.phase === 'VICTORY') {
      break;
    }

    if (run.phase === 'STARTER_PICK') {
      const offers =
        run.starterPerkOffers && run.starterPerkOffers.length === 3
          ? run.starterPerkOffers
          : rf.generateStarterPerkChoices(run.runSeed);
      const perkId =
        tier === 'tas' ? chooseStarterPerkTas(offers, run.squad) : offers[0].id;
      actions.push({ tipo: 'ELEGIR_PERK_INICIAL', perkId });
      run = rf.chooseStarterPerk(run, perkId);
      continue;
    }

    if (run.phase === 'PRE_MATCH') {
      const kicked = kickoffMatchHeadless(run);
      run = kicked.readyRun;
      matchRng = kicked.matchRng;
      actions.push({ tipo: 'INICIAR_PARTIDO' });
      continue;
    }

    if (run.phase === 'IN_MATCH') {
      const ms = run.matchState;
      const minReq = rf.getMinCardsRequiredForAttack(ms);
      const usableCount = rf.getUsableAvailableSquadCount(ms);

      if (usableCount < minReq) {
        if (rf.canUseEmergencyLastBreath(ms)) {
          actions.push({ tipo: 'ULTIMO_ALIENTO' });
          run = rf.runEmergencyLastBreath(run);
          continue;
        }
        failureReason = 'no_usable_cards';
        break;
      }

      if (tier === 'tas' && usableCount <= minReq + 2) {
        if (!ms.inyeccionUsedThisMatch && run.inyeccionAvailable !== false) {
          try {
            const test = rf.runActivateInyeccion(run);
            if (test.matchState.inyeccionUsedThisMatch) {
              actions.push({ tipo: 'ACTIVAR_INYECCION' });
              run = test;
              continue;
            }
          } catch {}
        }
        if (!ms.sueroUsedThisMatch && run.sueroAvailable !== false) {
          try {
            const test = rf.runActivateSuero(run);
            if (test.matchState.sueroUsedThisMatch) {
              actions.push({ tipo: 'ACTIVAR_SUERO' });
              run = test;
              continue;
            }
          } catch {}
        }
      }

      const pick =
        tier === 'tas' ? chooseTasAttack(run) : chooseBaselineAttack(run);

      if (!pick.cardIds || pick.cardIds.length === 0) {
        failureReason = 'empty_attack_selection';
        break;
      }

      const expectedIdx = run.matchState.history.length + 1;
      actions.push({
        tipo: 'EJECUTAR_ATAQUE',
        indiceAtaque: expectedIdx,
        cardIds: pick.cardIds,
        revulsivoSlot: pick.revulsivoSlot,
      });

      run = rf.runClearCardSelection(run);
      for (const cid of pick.cardIds) {
        run = rf.runInsertCardAt(run, cid);
      }
      if (!run.matchState.pendingChance) {
        failureReason = 'no_pending_chance';
        break;
      }
      if (pick.revulsivoSlot !== null) {
        run = rf.runSelectRevulsivo(run, pick.revulsivoSlot);
      }
      run = rf.runResolveDuel(run, matchRng);
      continue;
    }

    if (run.phase === 'POST_MATCH') {
      actions.push({ tipo: 'AVANZAR_POST_PARTIDO' });
      run = rf.proceedAfterPostMatch(run, runRng);
      if (run.phase === 'PRE_MATCH') {
        const kicked = kickoffMatchHeadless(run);
        run = kicked.readyRun;
        matchRng = kicked.matchRng;
      }
      continue;
    }

    if (run.phase === 'PROMOTED') {
      actions.push({ tipo: 'ENTRAR_TIENDA_ASCENSO' });
      run = rf.enterShopAfterPromotion(run, runRng);
      continue;
    }

    if (run.phase === 'SHOP') {
      const out = tier === 'tas' ? handleShopTas(run, actions) : handleShopBaseline(run, actions);
      run = out.run;
      if (out.matchRng) matchRng = out.matchRng;
      continue;
    }

    failureReason = `unhandled_phase_${run.phase}`;
    break;
  }

  if (!failureReason && actions.length >= maxDecisions && !(run.hasContinentalTrophy || run.divisionsCleared >= 4)) {
    failureReason = 'max_decisions_cap';
  }
  if (!failureReason && run.phase === 'GAME_OVER') {
    failureReason = 'eliminated_game_over';
  }

  const elapsedSec = (performance.now() - t0) / 1000;
  return {
    actions,
    elapsedSec,
    failureReason,
  };
}
