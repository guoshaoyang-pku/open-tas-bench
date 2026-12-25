import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const UPSTREAM_ROOT = process.env.DUNGEON_SCOUNDREL_ROOT || '/tmp/open-tas-ext-batch17/DungeonScoundrel';
const PKG_VERSION = JSON.parse(fs.readFileSync(path.join(UPSTREAM_ROOT, 'package.json'), 'utf8')).version;
const V = `?v=${PKG_VERSION}`;
const MOD_BASE = pathToFileURL(path.join(UPSTREAM_ROOT, 'public/src/js')).href;

// ---- Minimal deterministic browser stubs (mirrors upstream tests/unit.mjs) ----
const memStorage = new Map();
globalThis.window = globalThis;
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
globalThis.localStorage = {
  getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
  setItem: (k, v) => { memStorage.set(k, String(v)); },
  removeItem: (k) => { memStorage.delete(k); },
};
const noop = () => {};
const makeEl = () => ({
  style: {},
  dataset: {},
  textContent: '',
  innerHTML: '',
  disabled: false,
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  appendChild: noop,
  remove: noop,
  addEventListener: noop,
  querySelector: () => null,
  querySelectorAll: () => [],
});
globalThis.document = {
  getElementById: () => makeEl(),
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: noop,
  createElement: () => makeEl(),
  body: makeEl(),
};
try { globalThis.navigator = { userAgent: 'node-tas-adapter' }; } catch (_) {}

// Avoid dangling timers from upstream cosmetic effects
globalThis.setTimeout = () => 0;
globalThis.clearTimeout = noop;
globalThis.setInterval = () => 0;
globalThis.clearInterval = noop;

// ---- Import upstream ES modules with exact ?v= query string ----
const { game, permanentUnlocks, ascensionEffects, seedRunRng, runRand } =
  await import(`${MOD_BASE}/modules/game-state.js${V}`);
const { HEALTH, GOLD, CARDS, BOSS, POTIONS } =
  await import(`${MOD_BASE}/config/game-constants.js${V}`);
const { createDeck, shuffleDeck } =
  await import(`${MOD_BASE}/modules/game-deck.js${V}`);
const { handleCardClick, getCardType } =
  await import(`${MOD_BASE}/modules/game-combat.js${V}`);
const { getRelicBonus } =
  await import(`${MOD_BASE}/modules/game-relics.js${V}`);
await import(`${MOD_BASE}/modules/game-economy.js${V}`);

export const LEVEL_ID = 'classic-hard-clear-v1';
export const TARGET = {
  require_victory: true,
  min_final_hp: 10,
  min_score: 3000,
  min_rooms_cleared: 12,
};

function cardCode(c) {
  if (!c) return 'none';
  if (c.isBoss) return `BOSS:${c.bossName || c.bossNumber}:${c.numValue}`;
  if (c.suitName === 'special' && c.special) return `SP:${c.special.id}`;
  return `${c.value}${c.suit || ''}(${c.numValue})`;
}

function deterministicElapsedSeconds(stepCount) {
  // Deterministic 2s/action simulated clock (replaces wall-clock Date.now())
  return Math.max(1, stepCount * 2);
}

function computeDeterministicScore(isVictory, stepCount) {
  const timeInSeconds = deterministicElapsedSeconds(stepCount);
  if (isVictory) {
    const difficultyMultiplier = game.difficulty === 'hard' ? 2.5 : (game.difficulty === 'normal' ? 1.5 : 1);
    const baseScore = 1000;
    const healthBonus = game.health * 20;
    const goldBonus = game.totalGoldEarned * 5;
    const comboBonus = (game.stats.maxCombo || 0) * 10;
    const monsterBonus = (game.stats.monstersSlain || 0) * 2;
    const speedrunBonus = timeInSeconds < 60 ? 1000 : (timeInSeconds < 300 ? 500 : 0);
    const perfectRunBonus = (game.stats.totalDamage || 0) === 0 ? 1000 : 0;
    const shopPenalty = (game.stats.shopsVisited || 0) * 50;
    const timePenalty = timeInSeconds * 2;
    const raw = ((baseScore + healthBonus + goldBonus + comboBonus + monsterBonus + speedrunBonus + perfectRunBonus) - timePenalty - shopPenalty)
      * difficultyMultiplier * ascensionEffects(game.ascension).scoreMult;
    return Math.max(1, Math.floor(raw));
  }
  const roomsBonus = (game.stats.roomsCleared || 0) * 50;
  const monstersBonus = (game.stats.monstersSlain || 0) * 10;
  const goldBonus = game.totalGoldEarned * 2;
  const comboBonus = (game.stats.maxCombo || 0) * 5;
  const timePenalty = Math.floor(timeInSeconds * 0.5);
  return Math.max(0, roomsBonus + monstersBonus + goldBonus + comboBonus - timePenalty);
}

function resetRunState(seed) {
  memStorage.clear();
  seedRunRng(seed);
  for (const k of Object.keys(permanentUnlocks)) permanentUnlocks[k] = false;

  game.deck = [];
  game.relics = [];
  game.heldCard = null;
  game.heldCardIndex = 0;
  game.discardPile = [];
  game.lastActionWasAvoid = false;
  game.gameOver = false;
  game.undoAvailable = false;
  game.lastGameState = null;
  game.potionsUsed = 0;
  game.difficulty = 'hard';
  game.mode = 'classic';
  game.adventureRun = false;
  game.dailyRun = null;
  game.ascension = 0;
  game.combo = 0;
  game.score = 0;
  game.health = HEALTH.DEFAULT_START;
  game.maxHealth = HEALTH.DEFAULT_MAX;
  game.equippedWeapon = null;
  game.dungeon = [];
  game.room = [];
  game.gold = GOLD.DEFAULT_START;
  game.totalGoldEarned = 0;
  game.dodgeActive = false;
  game.doubleDamage = false;
  game.berserkStacks = 0;
  game.mirrorShield = 0;
  game.obliterateMode = false;
  game.selectedClass = null;
  game.playerClass = null;
  game.classData = null;
  game.classAbilityCooldown = 0;
  game.classAbilityActive = false;
  game.classAbilityCounter = 0;
  game.rageStrikeActive = false;
  game.seenEvents = [];
  game.shopPriceMultiplier = 1.0;
  game.finalBossDefeated = false;
  game.finalBossSpawned = false;
  game.endlessLevel = 0;
  game.eventTriggeredThisRoom = false;
  game.firstAttackDone = false;
  game.dodgeCounter = 0;
  game.lastDamageSource = null;
  game.criticalWarningShown = false;
  game.passiveHealCarry = 0;
  game.stats = {
    roomsCleared: 0,
    roomsAvoided: 0,
    monstersSlain: 0,
    weaponsEquipped: 0,
    potionsUsed: 0,
    totalHealing: 0,
    totalDamage: 0,
    maxCombo: 0,
    shopsVisited: 0,
  };
}

function wireGlobals(stateBox) {
  const earnGold = (amount) => {
    const mult = ascensionEffects(game.ascension).goldMult;
    const g = Math.max(0, Math.floor(amount * mult));
    game.gold += g;
    game.totalGoldEarned += g;
  };
  window.showMessage = noop;
  window.playSound = noop;
  window.createParticles = noop;
  window.showDamageNumber = noop;
  window.showCombo = noop;
  window.unlockAchievement = noop;
  window.screenShake = noop;
  window.updateUI = noop;
  window.updateAbilityUI = noop;
  window.updateRelicsDisplay = noop;
  window.checkAchievements = noop;
  window.resetCombo = () => { game.combo = 0; };
  window.addCombo = () => {
    game.combo += 1;
    if (game.combo > (game.stats.maxCombo || 0)) game.stats.maxCombo = game.combo;
  };
  window.earnGold = earnGold;
  window.getRelicBonus = getRelicBonus;
  window.shuffleDeck = shuffleDeck;
  window.updateRunningScore = () => {
    game.score = computeDeterministicScore(false, stateBox.steps);
  };
  window.endGame = (reason) => {
    if (game.gameOver) return;
    game.gameOver = true;
    stateBox.endReason = reason || (game.health <= 0 ? 'death' : 'victory');
    stateBox.isVictory = stateBox.endReason === 'victory';
    game.score = computeDeterministicScore(stateBox.isVictory, stateBox.steps);
  };
  window.checkGameState = () => {
    if (game.gameOver) return;
    if (game.health <= 0) {
      window.endGame('death');
      return;
    }
    if (game.room.length === 0) {
      game.potionsUsed = 0;
      game.stats.roomsCleared += 1;
      game.eventTriggeredThisRoom = false;
      game.mirrorShield = 0;
      // Room clear gold bonus (matches upstream game.js hard branch)
      const bonusGold = Math.floor(runRand() * 3) + 3;
      earnGold(bonusGold);
      window.updateRunningScore();
      if (game.dungeon.length === 0) {
        if (!game.finalBossDefeated) {
          spawnFinalBoss();
        } else {
          window.endGame('victory');
        }
      } else {
        drawRoom();
      }
    }
  };
}

function spawnFinalBoss() {
  if (game.finalBossSpawned) return;
  game.finalBossSpawned = true;
  const finalBossHP = game.difficulty === 'hard' ? 40 : (game.difficulty === 'easy' ? 20 : 30);
  game.room = [{
    suit: '',
    value: '',
    numValue: finalBossHP,
    maxHP: finalBossHP,
    isBoss: true,
    bossNumber: BOSS.FINAL_BOSS_NUMBER,
    bossName: 'The Dungeon Lord',
    bossFlavor: 'It has worn this dungeon like a crown since the first stone was cut.',
  }];
}

function drawRoom() {
  if (game.gameOver) return;
  if (game.dungeon.length === 0) {
    if (!game.finalBossDefeated) {
      spawnFinalBoss();
    } else {
      window.endGame('victory');
    }
    return;
  }
  const nextRoomNumber = game.stats.roomsCleared + 1;
  const isMiniboss1 = nextRoomNumber === BOSS.MINIBOSS_1_ROOM;
  const isMiniboss2 = nextRoomNumber === BOSS.MINIBOSS_2_ROOM;
  if (isMiniboss1 || isMiniboss2) {
    const bossHP = isMiniboss1 ? 20 : 28;
    const bossCard = {
      suit: '👹',
      value: '👹',
      numValue: bossHP,
      maxHP: bossHP,
      isBoss: true,
      isMiniboss: true,
      bossNumber: isMiniboss1 ? 1 : 2,
      bossName: isMiniboss1 ? 'The Forgotten Knight' : 'The Crimson Warden',
    };
    const drawCount = Math.min(3, game.dungeon.length);
    game.room.push(bossCard, ...game.dungeon.splice(0, drawCount));
    game.lastActionWasAvoid = false;
  } else {
    const drawCount = Math.min(CARDS.DEFAULT_DRAW_COUNT, game.dungeon.length);
    game.room.push(...game.dungeon.splice(0, drawCount));
    game.lastActionWasAvoid = false;
  }
}

function avoidRoom() {
  if (game.lastActionWasAvoid) return false;
  const cost = CARDS.AVOID_COST;
  if (game.dungeon.length < cost) return false;
  // Return room cards? In upstream game.js avoidRoom discards `cost` cards from dungeon.
  const discarded = game.dungeon.splice(0, cost);
  game.discardPile.push(...discarded);
  game.stats.roomsAvoided += 1;
  game.lastActionWasAvoid = true;
  if (game.dungeon.length === 0) {
    if (game.finalBossDefeated) window.endGame('victory');
    else if (!game.finalBossSpawned) spawnFinalBoss();
  }
  return true;
}

function chooseBaselineNoop() {
  return { type: 'click', index: 0 };
}

function effectiveWeaponAttack() {
  let base = game.equippedWeapon ? game.equippedWeapon.numValue : 0;
  if (game.doubleDamage && base > 0) base *= 2;
  if (game.berserkStacks > 0) base += 5;
  return base;
}

function chooseTacticalAction() {
  const room = game.room;
  if (game.obliterateMode) {
    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < room.length; i++) {
      const c = room[i];
      const t = getCardType(c);
      const val = t === 'monster' ? (c.isBoss ? c.numValue + 50 : c.numValue) : -1;
      if (val > bestScore) { bestScore = val; bestIdx = i; }
    }
    return { type: 'click', index: bestIdx };
  }

  // Classify room
  const specials = [];
  const weapons = [];
  const potions = [];
  const monsters = [];
  for (let i = 0; i < room.length; i++) {
    const c = room[i];
    const t = getCardType(c);
    if (t === 'special') specials.push({ i, c });
    else if (t === 'weapon') weapons.push({ i, c });
    else if (t === 'potion') potions.push({ i, c });
    else if (t === 'monster') monsters.push({ i, c });
  }

  // 1. High-value specials first
  const spPriority = ['treasure', 'super_heal', 'dodge', 'double_damage', 'berserk_card', 'card_destroy', 'time_warp'];
  for (const id of spPriority) {
    const hit = specials.find((x) => x.c.special && x.c.special.id === id);
    if (!hit) continue;
    if (id === 'super_heal' && game.health >= game.maxHealth - 4 && monsters.length > 0) continue;
    if (id === 'time_warp' && game.dungeon.length < 2) continue;
    return { type: 'click', index: hit.i };
  }
  if (specials.length > 0) return { type: 'click', index: specials[0].i };

  // 2. Equip best weapon upgrade if unarmed or strictly stronger than equipped
  if (weapons.length > 0) {
    weapons.sort((a, b) => b.c.numValue - a.c.numValue);
    const curW = game.equippedWeapon ? game.equippedWeapon.numValue : 0;
    if (weapons[0].c.numValue > curW) {
      return { type: 'click', index: weapons[0].i };
    }
  }

  // 3. Avoid brutal room if legal and unarmed against lethal damage
  const canAvoid = !game.lastActionWasAvoid && game.dungeon.length >= CARDS.AVOID_COST && monsters.length > 0;
  const totalMonsterDmg = monsters.reduce((s, m) => s + m.c.numValue, 0);
  const effAtk = effectiveWeaponAttack();
  if (canAvoid && weapons.length === 0 && effAtk === 0 && totalMonsterDmg >= game.health - 2) {
    return { type: 'avoid' };
  }

  // 4. Drink potion if hurt and allowed this room
  if (potions.length > 0 && game.potionsUsed < POTIONS.DEFAULT_MAX_PER_ROOM && game.health < game.maxHealth) {
    const missing = game.maxHealth - game.health;
    potions.sort((a, b) => Math.abs(missing - a.c.numValue) - Math.abs(missing - b.c.numValue));
    return { type: 'click', index: potions[0].i };
  }

  // 5. Fight monsters tactically
  if (monsters.length > 0) {
    if (effAtk > 0) {
      // Maximize damage absorbed without wasting a big weapon on a tiny monster
      const killable = monsters.filter((m) => m.c.numValue <= effAtk).sort((a, b) => b.c.numValue - a.c.numValue);
      if (killable.length > 0) return { type: 'click', index: killable[0].i };
      monsters.sort((a, b) => b.c.numValue - a.c.numValue);
      return { type: 'click', index: monsters[0].i };
    }
    // Unarmed: fight weakest monster first to preserve HP / wait for weapon
    monsters.sort((a, b) => a.c.numValue - b.c.numValue);
    return { type: 'click', index: monsters[0].i };
  }

  // 6. Clean up remaining weapons/potions
  if (weapons.length > 0) return { type: 'click', index: weapons[0].i };
  if (potions.length > 0) return { type: 'click', index: potions[0].i };
  return { type: 'click', index: 0 };
}

export function runEpisode(policyName, seed, maxSteps = 200) {
  resetRunState(seed);
  const stateBox = { steps: 0, endReason: null, isVictory: false };
  wireGlobals(stateBox);

  game.dungeon = createDeck();
  drawRoom();

  const actions = [];
  const trace = [];

  while (!game.gameOver && stateBox.steps < maxSteps) {
    if (game.room.length === 0) {
      window.checkGameState();
      if (game.gameOver) break;
    }
    const act = policyName === 'tactical_scoundrel' ? chooseTacticalAction() : chooseBaselineNoop();
    stateBox.steps += 1;
    if (act.type === 'avoid') {
      const ok = avoidRoom();
      actions.push({ step: stateBox.steps, action: 'avoid_room', ok });
    } else {
      const idx = Math.max(0, Math.min(game.room.length - 1, act.index));
      const c = game.room[idx];
      const code = cardCode(c);
      handleCardClick(c, idx);
      actions.push({ step: stateBox.steps, action: 'click_card', index: idx, card: code });
    }
    if (game.health <= 0 && !game.gameOver) {
      window.endGame('death');
    }
    trace.push({
      s: stateBox.steps,
      hp: game.health,
      maxHp: game.maxHealth,
      w: game.equippedWeapon ? game.equippedWeapon.numValue : 0,
      rc: game.stats.roomsCleared,
      ms: game.stats.monstersSlain,
      dk: game.dungeon.length,
      g: game.gold,
      sc: game.score,
    });
  }

  if (!game.gameOver) {
    stateBox.endReason = 'step_budget_exceeded';
    stateBox.isVictory = false;
    game.score = computeDeterministicScore(false, stateBox.steps);
  }

  const finalScore = game.score;
  const solved = Boolean(
    stateBox.isVictory &&
    game.finalBossDefeated &&
    game.health >= TARGET.min_final_hp &&
    finalScore >= TARGET.min_score &&
    game.stats.roomsCleared >= TARGET.min_rooms_cleared
  );

  const canonical = JSON.stringify({
    level_id: LEVEL_ID,
    seed,
    policy: policyName,
    end_reason: stateBox.endReason,
    final_score: finalScore,
    final_hp: game.health,
    actions,
    trace,
  });
  const sha = crypto.createHash('sha256').update(canonical).digest('hex');

  return {
    level_id: LEVEL_ID,
    policy: policyName,
    seed,
    solved,
    victory: Boolean(stateBox.isVictory && game.finalBossDefeated),
    end_reason: stateBox.endReason,
    slain_by: game.lastDamageSource || null,
    final_score: finalScore,
    final_hp: game.health,
    max_hp: game.maxHealth,
    rooms_cleared: game.stats.roomsCleared || 0,
    rooms_avoided: game.stats.roomsAvoided || 0,
    monsters_slain: game.stats.monstersSlain || 0,
    weapons_equipped: game.stats.weaponsEquipped || 0,
    potions_used: game.stats.potionsUsed || 0,
    total_healing: game.stats.totalHealing || 0,
    total_damage: game.stats.totalDamage || 0,
    max_combo: game.stats.maxCombo || 0,
    gold_earned: game.totalGoldEarned || 0,
    deck_remaining: game.dungeon.length,
    final_boss_spawned: Boolean(game.finalBossSpawned),
    final_boss_defeated: Boolean(game.finalBossDefeated),
    frames_or_moves: stateBox.steps,
    determinism_hash: `sha256:${sha}`,
    actions,
    target: TARGET,
  };
}

// CLI entry point
const args = process.argv.slice(2);
function getArg(name, def = null) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
}

if (args.includes('--verify-all')) {
  const policies = ['baseline_noop', 'tactical_scoundrel'];
  const report = {};
  for (const p of policies) {
    const r42a = runEpisode(p, 42);
    const r42b = runEpisode(p, 42);
    const r99 = runEpisode(p, 99);
    report[p] = {
      seed42: r42a,
      seed42_double_run_match: r42a.determinism_hash === r42b.determinism_hash,
      seed42_hash_b: r42b.determinism_hash,
      seed99: r99,
      seed_divergence: r42a.determinism_hash !== r99.determinism_hash,
    };
  }
  console.log(JSON.stringify(report, null, 2));
} else {
  const policy = getArg('--policy', 'tactical_scoundrel');
  const seed = Number(getArg('--seed', '42'));
  const out = getArg('--out', null);
  const res = runEpisode(policy, seed);
  const text = JSON.stringify(res, null, 2);
  if (out) fs.writeFileSync(out, text, 'utf8');
  else console.log(text);
}
