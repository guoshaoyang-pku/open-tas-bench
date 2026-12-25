#!/usr/bin/env node
// open-tas-bench adapter for s1awek/roguelike (MIT, commit 80e69f76)
// Runs unmodified upstream engine from src/game.js, src/bot.js, src/save.js.

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = args.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return dflt;
  const a = args[i];
  return a.includes("=") ? a.split("=").slice(1).join("=") : (args[i + 1] ?? dflt);
};

const upstreamDir = resolve(argOf("upstream", "."));
const outDir = resolve(argOf("out-dir", "./runs"));
const seeds = argOf("seeds", "s42,s99").split(",").map((s) => s.trim()).filter(Boolean);
const commitSha = argOf("commit-sha", "80e69f76007f2b46014a312b010fec0d8cea582a");
const maxTurns = Number(argOf("max-turns", 12000));
const guardLimit = Number(argOf("guard-limit", 60000));

const imp = (rel) => import(pathToFileURL(join(upstreamDir, rel)).href);
const { Game } = await imp("src/game.js");
const { Bot, MAX_TURNS } = await imp("src/bot.js");
const { findPath, distanceField, chebyshev } = await imp("src/path.js");
const { STAIRS_DOWN, STAIRS_UP } = await imp("src/map.js");
const { wolnePola } = await imp("src/plecak.js");
const { serialize, fingerprint, loadFromString } = await imp("src/save.js");

const GAME_ID = "ext_js_s1awek_roguelike";
const LEVEL_ID = "abyss-8f";
const UPSTREAM_REPO = "https://github.com/s1awek/roguelike";
const LICENSE = "MIT";

function sha256Hex(str) {
  return createHash("sha256").update(str).digest("hex");
}

function encodeAction(a) {
  switch (a.type) {
    case "move": return ["m", a.dx, a.dy];
    case "wait": return ["w"];
    case "pickup": return a.ids ? ["p", a.ids] : ["p"];
    case "descend": return ["d"];
    case "ascend": return ["a"];
    case "use": return ["u", a.index];
    case "drop": return ["x", a.index];
    case "sniff": return ["s", a.index];
    default: throw new Error(`Unknown action type: ${a.type}`);
  }
}

function decodeAction(enc) {
  switch (enc[0]) {
    case "m": return { type: "move", dx: enc[1], dy: enc[2] };
    case "w": return { type: "wait" };
    case "p": return enc.length > 1 ? { type: "pickup", ids: enc[1] } : { type: "pickup" };
    case "d": return { type: "descend" };
    case "a": return { type: "ascend" };
    case "u": return { type: "use", index: enc[1] };
    case "x": return { type: "drop", index: enc[1] };
    case "s": return { type: "sniff", index: enc[1] };
    default: throw new Error(`Unknown encoded action: ${JSON.stringify(enc)}`);
  }
}

function runBaseline(seed) {
  const game = new Game(seed);
  const bot = new Bot();
  const actions = [];
  let guard = 0;
  const limit = Math.min(maxTurns, MAX_TURNS);
  while (game.status === "playing" && game.turn < limit && guard < guardLimit) {
    guard++;
    const act = bot.decide(game);
    if (!game.act(act)) {
      bot.invalidate();
      continue;
    }
    actions.push(encodeAction(act));
  }
  return {
    actions,
    status: game.status,
    cause: game.cause,
    turns: game.turn,
    depth: game.depth,
    level: game.player.level,
    xp: game.player.xp,
    kills: game.player.kills,
    hp: game.player.hp,
    maxHp: game.player.maxHp,
    hasAmulet: game.player.hasAmulet,
    score: game.score(),
    fingerprint: fingerprint(game),
  };
}

function itemValue(game, it, ctx, cfg) {
  const known = (k, t) => game.identified.has(`${k}:${t}`);
  const nth = (key) => { ctx[key] = (ctx[key] || 0) + 1; return ctx[key]; };
  switch (it.kind) {
    case "amulet": return 1e9;
    case "potion": {
      if (!known("potion", it.type)) return 55;
      if (it.type === "poison") return 1;
      if (it.type === "strength") return 220;
      const n = nth(`p:${it.type}`);
      const base = it.type === "greaterHeal" ? 160 : it.type === "heal" ? 130 : 90;
      return n <= cfg.maxPotions ? base : 8;
    }
    case "scroll":
      if (!known("scroll", it.type)) return 65;
      if (it.type === "enchantWeapon" || it.type === "enchantArmor") return 140;
      if (it.type === "magicMap") return 110;
      if (it.type === "identify") return 90;
      if (it.type === "teleport") return 45;
      return 15;
    case "weapon": {
      const v = (it.bonus || 0) + (it.enchant || 0);
      const cur = game.player.weapon ? (game.player.weapon.bonus || 0) + (game.player.weapon.enchant || 0) : -1;
      return game.player.weapon === it ? 250 : (v > cur ? 190 : 3);
    }
    case "armor": {
      const v = (it.bonus || 0) + (it.enchant || 0);
      const cur = game.player.armor ? (game.player.armor.bonus || 0) + (game.player.armor.enchant || 0) : -1;
      return game.player.armor === it ? 250 : (v > cur ? 190 : 3);
    }
    case "food": {
      ctx.food = (ctx.food || 0) + 1;
      return ctx.food <= cfg.maxFood ? 105 : 9;
    }
    case "pack":
      return (it.w * it.h) > (game.player.plecak.w * game.player.plecak.h) ? 200 : 2;
    default: return 10;
  }
}

function worstCarried(game, cfg) {
  const ctx = {};
  let idx = -1, val = Infinity;
  game.player.inventory.forEach((it, i) => {
    const v = itemValue(game, it, ctx, cfg);
    if (v < val) { val = v; idx = i; }
  });
  return { idx, val };
}

class SmartTasBot {
  constructor(cfg) {
    this.cfg = cfg;
    this.path = null;
    this.goalKey = null;
    this.goalKind = null;
    this.exhausted = new Set();
    this.dropped = new Set();
    this.levelEnteredTurn = 0;
    this.lastDepth = null;
  }

  turnsHere(game) {
    if (this.lastDepth !== game.depth) {
      this.lastDepth = game.depth;
      this.levelEnteredTurn = game.turn;
    }
    return game.turn - this.levelEnteredTurn;
  }

  invalidate() { this.path = null; this.goalKey = null; this.goalKind = null; }

  bestOf(inventory, kind) {
    let best = null;
    for (const it of inventory) {
      if (it.kind !== kind) continue;
      const v = (it.bonus || 0) + (it.enchant || 0);
      if (!best || v > (best.bonus || 0) + (best.enchant || 0)) best = it;
    }
    return best;
  }

  decide(game) {
    const p = game.player;
    const inv = p.inventory;
    const cfg = this.cfg;
    this.exhausted.add(`${game.depth}:${p.x},${p.y}`);
    const hpRatio = p.hp / p.maxHp;

    // 0. Always equip larger pack
    const packIdx = inv.findIndex((it) => it.kind === "pack" && it.w * it.h > p.plecak.w * p.plecak.h);
    if (packIdx >= 0) return { type: "use", index: packIdx };

    // 1. Heal proactively when hurt
    if (hpRatio < cfg.lowHp) {
      const gh = inv.findIndex((it) => it.kind === "potion" && it.type === "greaterHeal" && game.identified.has("potion:greaterHeal"));
      const hl = inv.findIndex((it) => it.kind === "potion" && it.type === "heal" && game.identified.has("potion:heal"));
      const idx = hpRatio < cfg.criticalHp ? (gh >= 0 ? gh : hl) : (hl >= 0 ? hl : gh);
      if (idx >= 0) return { type: "use", index: idx };
      if (hpRatio < cfg.criticalHp) {
        const unid = inv.findIndex((it) => it.kind === "potion" && !game.identified.has(`potion:${it.type}`));
        if (unid >= 0) return { type: "use", index: unid };
      }
    }

    // 2. Drink strength potion immediately once identified
    const strIdx = inv.findIndex((it) => it.kind === "potion" && it.type === "strength" && game.identified.has("potion:strength"));
    if (strIdx >= 0) return { type: "use", index: strIdx };

    // 3. Hunger management
    if (p.hunger < cfg.hungry) {
      const i = inv.findIndex((it) => it.kind === "food");
      if (i >= 0) return { type: "use", index: i };
    }

    // 4. Equip best weapon/armor
    const bw = this.bestOf(inv, "weapon");
    if (bw && bw !== p.weapon && (!p.weapon || ((bw.bonus || 0) + (bw.enchant || 0)) > ((p.weapon.bonus || 0) + (p.weapon.enchant || 0)))) {
      return { type: "use", index: inv.indexOf(bw) };
    }
    const ba = this.bestOf(inv, "armor");
    if (ba && ba !== p.armor && (!p.armor || ((ba.bonus || 0) + (ba.enchant || 0)) > ((p.armor.bonus || 0) + (p.armor.enchant || 0)))) {
      return { type: "use", index: inv.indexOf(ba) };
    }

    const monsterInSight = game.monsters.some((m) => m.hp > 0 && game.isVisible(m.x, m.y));
    const adjacent = game.monsters
      .filter((m) => m.hp > 0 && chebyshev(m.x, m.y, p.x, p.y) === 1)
      .sort((a, b) => a.hp - b.hp || a.x - b.x || a.y - b.y);

    // 5. Read useful scrolls safely
    if (!monsterInSight) {
      const mapIdx = inv.findIndex((it) => it.kind === "scroll" && it.type === "magicMap" && game.identified.has("scroll:magicMap"));
      if (mapIdx >= 0 && !p.hasAmulet) return { type: "use", index: mapIdx };

      if (p.weapon && ((p.weapon.bonus || 0) >= cfg.enchantMinBonus || game.depth >= 4)) {
        const i = inv.findIndex((it) => it.kind === "scroll" && it.type === "enchantWeapon" && game.identified.has("scroll:enchantWeapon"));
        if (i >= 0) return { type: "use", index: i };
      }
      if (p.armor && ((p.armor.bonus || 0) >= cfg.enchantMinBonus || game.depth >= 4)) {
        const i = inv.findIndex((it) => it.kind === "scroll" && it.type === "enchantArmor" && game.identified.has("scroll:enchantArmor"));
        if (i >= 0) return { type: "use", index: i };
      }
      if (hpRatio > 0.72 && p.hunger > 260) {
        const i = inv.findIndex((it) => it.kind === "scroll" && !game.identified.has(`scroll:${it.type}`));
        if (i >= 0) return { type: "use", index: i };
      }
    }

    // 6. Adjacent enemy: fight, or use teleport if critically wounded and no heal
    if (adjacent.length) {
      this.invalidate();
      if (hpRatio < cfg.criticalHp) {
        const tp = inv.findIndex((it) => it.kind === "scroll" && it.type === "teleport" && game.identified.has("scroll:teleport"));
        if (tp >= 0) return { type: "use", index: tp };
      }
      const m = adjacent[0];
      return { type: "move", dx: Math.sign(m.x - p.x), dy: Math.sign(m.y - p.y) };
    }

    // 7. Stairs check
    const tile = game.level.at(p.x, p.y);
    if (p.hasAmulet && tile === STAIRS_UP) return { type: "ascend" };
    if (!p.hasAmulet && tile === STAIRS_DOWN && game.depth < game.maxDepth && (!cfg.exploreBeforeDescend || this.turnsHere(game) >= cfg.minFloorTurns)) {
      return { type: "descend" };
    }

    // 8. Pickup worthwhile item underfoot
    const under = game.itemAt(p.x, p.y);
    if (under && !this.dropped.has(under.id)) {
      const uv = itemValue(game, under, {}, cfg);
      if (game.czyZmiesci(under) && uv > 10) return { type: "pickup" };
      const worst = worstCarried(game, cfg);
      if (worst.idx >= 0 && uv > worst.val) {
        this.dropped.add(inv[worst.idx].id);
        return { type: "drop", index: worst.idx };
      }
      this.dropped.add(under.id);
    }

    const passable = (x, y) => game.level.isWalkable(x, y) && !game.monsterAt(x, y);
    const passableFight = (x, y) => game.level.isWalkable(x, y);

    // 9. Safe resting to recover HP before next fight
    if (!monsterInSight && hpRatio < cfg.restHp && (p.hunger > 300 || inv.some((it) => it.kind === "food"))) {
      if (p.hunger < cfg.hungry + 120) {
        const i = inv.findIndex((it) => it.kind === "food");
        if (i >= 0) return { type: "use", index: i };
      }
      return { type: "wait" };
    }

    // 10. With Amulet, rush straight to stairs up
    if (p.hasAmulet && cfg.rushAscent) {
      const step = this.stepToward(game, game.level.upPos, passable, "stairs");
      if (step) return step;
    }

    // 11. Amulet on floor takes top priority
    const amuletOnFloor = game.items.find((i) => i.kind === "amulet");
    if (amuletOnFloor) {
      const step = this.stepToward(game, { x: amuletOnFloor.x, y: amuletOnFloor.y }, passable, "amulet");
      if (step) return step;
    }

    // 12. Engage visible monster if healthy enough
    const hasHeal = inv.some((it) => it.kind === "potion" && (it.type === "heal" || it.type === "greaterHeal" || !game.identified.has(`potion:${it.type}`)));
    const cautious = hpRatio < cfg.retreatHp && !hasHeal;
    if (!cautious && (!p.hasAmulet || !cfg.rushAscent)) {
      const targets = game.monsters
        .filter((m) => m.hp > 0 && game.isVisible(m.x, m.y))
        .sort((a, b) => chebyshev(a.x, a.y, p.x, p.y) - chebyshev(b.x, b.y, p.x, p.y) || a.x - b.x || a.y - b.y);
      if (targets.length) {
        const t = targets[0];
        const step = this.stepToward(game, { x: t.x, y: t.y }, passableFight, "monster");
        if (step) return step;
      }
    }

    // 13. Items on floor
    if (!p.hasAmulet || !cfg.rushAscent) {
      const worst = worstCarried(game, cfg);
      if (wolnePola(p) > 0 || worst.val < 40) {
        const worthwhile = game.items.filter(
          (i) => !this.dropped.has(i.id) && !(i.x === p.x && i.y === p.y) && itemValue(game, i, {}, cfg) > 10
        );
        const goal = this.nearest(game, worthwhile.map((i) => ({ x: i.x, y: i.y })), passable);
        if (goal) {
          const step = this.stepToward(game, goal, passable, "item");
          if (step) return step;
        }
      }
    }

    const stairGoal = p.hasAmulet ? game.level.upPos : (game.depth < game.maxDepth ? game.level.downPos : null);
    if (this.turnsHere(game) > cfg.floorBudget && stairGoal) {
      const step = this.stepToward(game, stairGoal, passable, "stairs");
      if (step) return step;
    }

    const frontier = this.frontierTiles(game);
    if (frontier.length) {
      const goal = this.nearest(game, frontier, passable);
      if (goal) {
        const step = this.stepToward(game, goal, passable, "explore");
        if (step) return step;
      }
    }

    if (stairGoal) {
      const step = this.stepToward(game, stairGoal, passable, "stairs");
      if (step) return step;
    }

    if (game.depth === game.maxDepth && !p.hasAmulet) {
      const boss = game.monsters.find((m) => m.boss && m.hp > 0);
      if (boss) {
        const step = this.stepToward(game, { x: boss.x, y: boss.y }, passableFight, "boss");
        if (step) return step;
      }
    }
    return { type: "wait" };
  }

  nearest(game, candidates, passable) {
    if (!candidates.length) return null;
    const field = distanceField([{ x: game.player.x, y: game.player.y }], passable);
    let best = null, bestD = Infinity;
    for (const c of candidates) {
      const d = field.get(`${c.x},${c.y}`);
      if (d === undefined || d === 0) continue;
      if (d < bestD || (d === bestD && best && (c.x < best.x || (c.x === best.x && c.y < best.y)))) {
        bestD = d; best = c;
      }
    }
    return best;
  }

  frontierTiles(game) {
    const L = game.level;
    const out = [];
    for (let y = 0; y < L.h; y++) {
      for (let x = 0; x < L.w; x++) {
        if (!L.isWalkable(x, y) || !game.isRemembered(x, y)) continue;
        if (this.exhausted.has(`${game.depth}:${x},${y}`)) continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx, ny = y + dy;
            if (!L.inBounds(nx, ny)) continue;
            if (!game.isRemembered(nx, ny)) { out.push({ x, y }); dy = 2; break; }
          }
        }
      }
    }
    return out;
  }

  stepToward(game, goal, passable, kind) {
    const key = `${goal.x},${goal.y}`;
    const p = game.player;
    if (this.goalKey !== key || this.goalKind !== kind || !this.path || !this.path.length) {
      this.path = findPath({ x: p.x, y: p.y }, goal, passable);
      if (!this.path || !this.path.length) {
        this.path = findPath({ x: p.x, y: p.y }, goal, (x, y) => game.level.isWalkable(x, y));
      }
      this.goalKey = key;
      this.goalKind = kind;
    }
    if (!this.path || !this.path.length) { this.invalidate(); return null; }
    const next = this.path[0];
    if (chebyshev(next.x, next.y, p.x, p.y) !== 1) {
      this.path = findPath({ x: p.x, y: p.y }, goal, passable);
      if (!this.path || !this.path.length) { this.invalidate(); return null; }
    }
    const step = this.path.shift();
    if (!step) return null;
    return { type: "move", dx: Math.sign(step.x - p.x), dy: Math.sign(step.y - p.y) };
  }
}

function chooseSafeRescueAction(game, failedAction) {
  const p = game.player;
  const inv = p.inventory;
  const candidates = [];

  // Prefer healing potions
  for (let i = 0; i < inv.length; i++) {
    const it = inv[i];
    if (it.kind === "potion" && (it.type === "heal" || it.type === "greaterHeal" || !game.identified.has(`potion:${it.type}`))) {
      candidates.push({ type: "use", index: i });
    }
  }
  // Teleport scroll
  for (let i = 0; i < inv.length; i++) {
    const it = inv[i];
    if (it.kind === "scroll" && (it.type === "teleport" || !game.identified.has(`scroll:${it.type}`))) {
      candidates.push({ type: "use", index: i });
    }
  }
  // Escape moves away from adjacent monsters
  const adj = game.monsters.filter((m) => m.hp > 0 && chebyshev(m.x, m.y, p.x, p.y) === 1);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = p.x + dx, ny = p.y + dy;
      if (game.level.isWalkable(nx, ny) && !game.monsterAt(nx, ny)) {
        const minDist = adj.reduce((acc, m) => Math.min(acc, chebyshev(m.x, m.y, nx, ny)), 99);
        if (minDist >= 1) candidates.push({ type: "move", dx, dy });
      }
    }
  }
  // Alternative attack targets
  for (const m of adj) {
    candidates.push({ type: "move", dx: Math.sign(m.x - p.x), dy: Math.sign(m.y - p.y) });
  }
  candidates.push({ type: "wait" });

  const snap = serialize(game);
  let best = null;
  let bestRank = -1e12;
  for (const act of candidates) {
    const loaded = loadFromString(snap);
    if (!loaded.ok) continue;
    const g2 = loaded.game;
    if (!g2.act(act)) continue;
    let rank = 0;
    if (g2.status === "dead") rank -= 1e9;
    else if (g2.status === "won") rank += 1e9;
    rank += g2.player.hp * 20;
    rank -= g2.monsters.filter((m) => m.hp > 0 && chebyshev(m.x, m.y, g2.player.x, g2.player.y) === 1).length * 40;
    if (act.type === failedAction.type && act.index === failedAction.index && act.dx === failedAction.dx && act.dy === failedAction.dy) {
      rank += 0.1;
    }
    if (rank > bestRank) {
      bestRank = rank;
      best = act;
    }
  }
  return best || failedAction;
}

const TAS_PROFILES = [
  { name: "balanced_rest80", lowHp: 0.55, criticalHp: 0.30, restHp: 0.80, hungry: 280, maxPotions: 5, maxFood: 3, enchantMinBonus: 1, exploreBeforeDescend: false, minFloorTurns: 0, floorBudget: 700, rushAscent: true, retreatHp: 0.55 },
  { name: "cautious_rest90", lowHp: 0.60, criticalHp: 0.35, restHp: 0.90, hungry: 300, maxPotions: 6, maxFood: 4, enchantMinBonus: 2, exploreBeforeDescend: true, minFloorTurns: 180, floorBudget: 900, rushAscent: true, retreatHp: 0.65 },
  { name: "farm_rest85", lowHp: 0.52, criticalHp: 0.28, restHp: 0.85, hungry: 260, maxPotions: 5, maxFood: 3, enchantMinBonus: 2, exploreBeforeDescend: true, minFloorTurns: 300, floorBudget: 1100, rushAscent: true, retreatHp: 0.55 },
  { name: "rush_rest70", lowHp: 0.48, criticalHp: 0.26, restHp: 0.70, hungry: 250, maxPotions: 4, maxFood: 2, enchantMinBonus: 0, exploreBeforeDescend: false, minFloorTurns: 0, floorBudget: 500, rushAscent: true, retreatHp: 0.50 },
  { name: "tank_rest92", lowHp: 0.62, criticalHp: 0.36, restHp: 0.92, hungry: 320, maxPotions: 6, maxFood: 4, enchantMinBonus: 1, exploreBeforeDescend: false, minFloorTurns: 0, floorBudget: 850, rushAscent: true, retreatHp: 0.68 },
  { name: "safe_descend_0", lowHp: 0.58, criticalHp: 0.32, restHp: 0.85, hungry: 290, maxPotions: 5, maxFood: 4, enchantMinBonus: 1, exploreBeforeDescend: true, minFloorTurns: 220, floorBudget: 650, rushAscent: true, retreatHp: 0.60 },
  { name: "mid_rest75", lowHp: 0.50, criticalHp: 0.28, restHp: 0.75, hungry: 240, maxPotions: 5, maxFood: 3, enchantMinBonus: 1, exploreBeforeDescend: false, minFloorTurns: 0, floorBudget: 600, rushAscent: false, retreatHp: 0.52 },
  { name: "full_farm", lowHp: 0.60, criticalHp: 0.32, restHp: 0.90, hungry: 310, maxPotions: 7, maxFood: 4, enchantMinBonus: 2, exploreBeforeDescend: true, minFloorTurns: 400, floorBudget: 1200, rushAscent: true, retreatHp: 0.62 },
  { name: "mid_rest75_rush", lowHp: 0.50, criticalHp: 0.28, restHp: 0.75, hungry: 200, maxPotions: 5, maxFood: 4, enchantMinBonus: 1, exploreBeforeDescend: false, minFloorTurns: 0, floorBudget: 600, rushAscent: true, retreatHp: 0.52 },
  { name: "mid_rest70_lean", lowHp: 0.48, criticalHp: 0.26, restHp: 0.70, hungry: 180, maxPotions: 5, maxFood: 5, enchantMinBonus: 1, exploreBeforeDescend: false, minFloorTurns: 0, floorBudget: 550, rushAscent: true, retreatHp: 0.48 },
  { name: "fast_ascent_80", lowHp: 0.52, criticalHp: 0.28, restHp: 0.78, hungry: 160, maxPotions: 5, maxFood: 5, enchantMinBonus: 1, exploreBeforeDescend: false, minFloorTurns: 0, floorBudget: 650, rushAscent: true, retreatHp: 0.50 },
  { name: "food_saver_75", lowHp: 0.50, criticalHp: 0.28, restHp: 0.75, hungry: 150, maxPotions: 4, maxFood: 6, enchantMinBonus: 1, exploreBeforeDescend: false, minFloorTurns: 0, floorBudget: 600, rushAscent: true, retreatHp: 0.52 },
];

function runTasProfile(seed, cfg, enableRescue = true) {
  const game = new Game(seed);
  const bot = new SmartTasBot(cfg);
  const actions = [];
  let guard = 0;
  let rescues = 0;
  while (game.status === "playing" && game.turn < maxTurns && guard < guardLimit) {
    guard++;
    let act = bot.decide(game);
    if (enableRescue && game.player.hp / game.player.maxHp < 0.55) {
      const snap = serialize(game);
      const probe = loadFromString(snap);
      if (probe.ok) {
        const g2 = probe.game;
        if (g2.act(act) && g2.status === "dead") {
          const rescued = chooseSafeRescueAction(game, act);
          if (rescued !== act) {
            rescues++;
            act = rescued;
            bot.invalidate();
          }
        }
      }
    }
    if (!game.act(act)) {
      bot.invalidate();
      continue;
    }
    actions.push(encodeAction(act));
  }
  return {
    actions,
    status: game.status,
    cause: game.cause,
    turns: game.turn,
    depth: game.depth,
    level: game.player.level,
    xp: game.player.xp,
    kills: game.player.kills,
    hp: game.player.hp,
    maxHp: game.player.maxHp,
    hasAmulet: game.player.hasAmulet,
    score: game.score(),
    fingerprint: fingerprint(game),
    profile: cfg.name,
    rescues,
  };
}

function isBetter(a, b) {
  if (!b) return true;
  const aw = a.status === "won" ? 1 : 0;
  const bw = b.status === "won" ? 1 : 0;
  if (aw !== bw) return aw > bw;
  if (a.score !== b.score) return a.score > b.score;
  return a.turns < b.turns;
}

function runTas(seed) {
  let best = null;
  const tried = [];
  for (const cfg of TAS_PROFILES) {
    const r = runTasProfile(seed, cfg, true);
    tried.push({ profile: cfg.name, status: r.status, score: r.score, turns: r.turns, depth: r.depth, hasAmulet: r.hasAmulet, rescues: r.rescues });
    if (isBetter(r, best)) best = r;
  }
  return { best, tried };
}

function replayAndVerify(seed, actions) {
  const execOnce = () => {
    const g = new Game(seed);
    const trace = createHash("sha256");
    for (let i = 0; i < actions.length; i++) {
      const act = decodeAction(actions[i]);
      const ok = g.act(act);
      if (!ok) {
        throw new Error(`Replay action rejected at index ${i}: ${JSON.stringify(actions[i])}`);
      }
      if (i % 50 === 0 || i === actions.length - 1 || g.status !== "playing") {
        trace.update(`${g.turn},${g.depth},${g.player.x},${g.player.y},${g.player.hp},${g.player.xp},${g.player.kills},${g.player.hasAmulet ? 1 : 0},${g.status};`);
      }
    }
    const ser = serialize(g);
    const stateHash = sha256Hex(ser);
    const detHash = "sha256:" + sha256Hex(`${stateHash}:${trace.digest("hex")}`);
    return {
      determinism_hash: detHash,
      fingerprint: fingerprint(g),
      score: g.score(),
      turns: g.turn,
      status: g.status,
      cause: g.cause,
      depth: g.depth,
      level: g.player.level,
      xp: g.player.xp,
      kills: g.player.kills,
      hp: g.player.hp,
      maxHp: g.player.maxHp,
      hasAmulet: g.player.hasAmulet,
    };
  };

  const r1 = execOnce();
  const r2 = execOnce();
  if (
    r1.determinism_hash !== r2.determinism_hash ||
    r1.fingerprint !== r2.fingerprint ||
    r1.score !== r2.score ||
    r1.turns !== r2.turns ||
    r1.status !== r2.status
  ) {
    throw new Error(`Double-run mismatch for seed ${seed}: ${JSON.stringify({ r1, r2 })}`);
  }
  return r1;
}

mkdirSync(outDir, { recursive: true });
const verifiedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const summaryRuns = [];

for (const seed of seeds) {
  const base = runBaseline(seed);
  const baseV = replayAndVerify(seed, base.actions);
  const baseActionsSha = "sha256:" + sha256Hex(JSON.stringify(base.actions));
  const baseFile = `${GAME_ID}_${LEVEL_ID}_${seed}_baseline.json`;
  const baseDoc = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: commitSha,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: 1,
    actions: base.actions,
    final_score: baseV.score,
    frames_or_moves: baseV.turns,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: baseV.determinism_hash,
    agent_id: "baseline_upstream_bot_v1",
    verified_at: verifiedAt,
    verified_double_run: true,
    extra: {
      policy: "baseline",
      solved: baseV.status === "won",
      is_cleared: baseV.status === "won",
      status: baseV.status,
      cause: baseV.cause,
      depth: baseV.depth,
      level: baseV.level,
      xp: baseV.xp,
      kills: baseV.kills,
      hp: baseV.hp,
      max_hp: baseV.maxHp,
      has_amulet: baseV.hasAmulet,
      upstream_fingerprint: baseV.fingerprint,
      actions_sha256: baseActionsSha,
      action_count: base.actions.length,
    },
  };
  writeFileSync(join(outDir, baseFile), JSON.stringify(baseDoc));

  const { best: tas, tried } = runTas(seed);
  const tasV = replayAndVerify(seed, tas.actions);
  const tasActionsSha = "sha256:" + sha256Hex(JSON.stringify(tas.actions));
  const tasFile = `${GAME_ID}_${LEVEL_ID}_${seed}_tas.json`;
  const tasDoc = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: commitSha,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: 1,
    actions: tas.actions,
    final_score: tasV.score,
    frames_or_moves: tasV.turns,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: tasV.determinism_hash,
    agent_id: "tas_checkpoint_planner_v1",
    verified_at: verifiedAt,
    verified_double_run: true,
    extra: {
      policy: "tas",
      solved: tasV.status === "won",
      is_cleared: tasV.status === "won",
      status: tasV.status,
      cause: tasV.cause,
      depth: tasV.depth,
      level: tasV.level,
      xp: tasV.xp,
      kills: tasV.kills,
      hp: tasV.hp,
      max_hp: tasV.maxHp,
      has_amulet: tasV.hasAmulet,
      upstream_fingerprint: tasV.fingerprint,
      actions_sha256: tasActionsSha,
      action_count: tas.actions.length,
      search_profile: tas.profile,
      rescues_used: tas.rescues,
      profiles_evaluated: tried.length,
      baseline_score: baseV.score,
      delta_score_vs_baseline: tasV.score - baseV.score,
      baseline_turns: baseV.turns,
      delta_turns_vs_baseline: tasV.turns - baseV.turns,
    },
  };
  writeFileSync(join(outDir, tasFile), JSON.stringify(tasDoc));

  summaryRuns.push({
    seed,
    baseline: {
      file: baseFile,
      score: baseV.score,
      turns: baseV.turns,
      solved: baseV.status === "won",
      is_cleared: baseV.status === "won",
      status: baseV.status,
      cause: baseV.cause,
      depth: baseV.depth,
      level: baseV.level,
      kills: baseV.kills,
      has_amulet: baseV.hasAmulet,
      upstream_fingerprint: baseV.fingerprint,
      determinism_hash: baseV.determinism_hash,
      actions_sha256: baseActionsSha,
    },
    tas: {
      file: tasFile,
      score: tasV.score,
      turns: tasV.turns,
      solved: tasV.status === "won",
      is_cleared: tasV.status === "won",
      status: tasV.status,
      cause: tasV.cause,
      depth: tasV.depth,
      level: tasV.level,
      kills: tasV.kills,
      has_amulet: tasV.hasAmulet,
      delta_score_vs_baseline: tasV.score - baseV.score,
      delta_turns_vs_baseline: tasV.turns - baseV.turns,
      search_profile: tas.profile,
      rescues_used: tas.rescues,
      profiles_evaluated: tried.length,
      upstream_fingerprint: tasV.fingerprint,
      determinism_hash: tasV.determinism_hash,
      actions_sha256: tasActionsSha,
    },
    tried,
  });
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  license: LICENSE,
  commit_sha: commitSha,
  level_id: LEVEL_ID,
  tick_rate_hz: 1,
  metric_label: "score",
  higher_is_better: true,
  dungeon: {
    width: 76,
    height: 20,
    max_depth: 8,
  },
  verified_at: verifiedAt,
  runs: summaryRuns,
};

writeFileSync(join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
