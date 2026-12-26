import "./ts_shim.mjs";
import crypto from "node:crypto";

import Level from "./upstream/src/ts/model/Level.class.ts";
import Being from "./upstream/src/ts/model/Being.class.ts";
import Item from "./upstream/src/ts/model/Item.class.ts";
import Player from "./upstream/src/ts/model/Player.ts";
import Tiles from "./upstream/src/ts/data/Tiles.data.ts";
import Races from "./upstream/src/ts/data/Races.data.ts";
import Items from "./upstream/src/ts/data/Items.data.ts";
import LevelLoader from "./upstream/src/ts/LevelLoader.ts";
import TestDisplay from "./upstream/src/ts/display/TestDisplay.ts";

const ITEM_POOL = [
  Items.IRON_SWORD,
  Items.BOOK_OF_MIRDAS,
  Items.BOOK_OF_AURORA,
  Items.SPELL_OF_LOLZORS,
];

const DIRS = [
  { name: "N", dx: 0, dy: -1 },
  { name: "S", dx: 0, dy: 1 },
  { name: "E", dx: 1, dy: 0 },
  { name: "W", dx: -1, dy: 0 },
  { name: "NE", dx: 1, dy: -1 },
  { name: "NW", dx: -1, dy: -1 },
  { name: "SE", dx: 1, dy: 1 },
  { name: "SW", dx: -1, dy: 1 },
];

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function cheb(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

function makeHeadlessGame() {
  const messages = [];
  const display = Object.create(TestDisplay);
  display.refresh = () => {};
  display.message = (s) => {
    messages.push(String(s));
  };
  display.textBox = {
    setText(s) {
      messages.push(String(s));
    },
  };
  display.titleScreen = () => {};
  display.activateNewGame = () => {};

  const game = {
    display,
    input: { inputEnabled: true },
    world: {
      level: null,
      loadLevel() {
        // Exit transitions are handled directly by the episode termination check.
      },
    },
    player: Player,
    messages,
  };
  display.game = game;

  // Reset singleton Player state cleanly for every episode.
  Player.game = game;
  Player.x = 0;
  Player.y = 0;
  Player.items = [];
  Player.memory = {};
  Player.visible = [];
  Player.init(game);

  return game;
}

function initGrassMap(level, w, h) {
  level.map = [];
  for (let x = 0; x < w; x++) {
    level.map[x] = [];
    for (let y = 0; y < h; y++) {
      const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      level.map[x][y] = border ? Tiles.BUSH : Tiles.GRASS;
    }
  }
}

function carveRect(level, x0, y0, x1, y1, tile = Tiles.GRASS) {
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      if (level.map[x] && level.map[x][y] !== undefined) {
        level.map[x][y] = tile;
      }
    }
  }
}

function isWalkableTerrain(level, x, y) {
  return Boolean(level.map[x] && level.map[x][y] && !level.map[x][y].solid);
}

function collectWalkable(level, w, h, pred) {
  const out = [];
  for (let x = 1; x < w - 1; x++) {
    for (let y = 1; y < h - 1; y++) {
      if (!isWalkableTerrain(level, x, y)) continue;
      if (!pred || pred(x, y)) out.push({ x, y });
    }
  }
  return out;
}

function bfsReachable(level, sx, sy, w, h) {
  const seen = new Set();
  const key = (x, y) => `${x},${y}`;
  const q = [{ x: sx, y: sy }];
  seen.add(key(sx, sy));
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const k = key(nx, ny);
      if (seen.has(k)) continue;
      if (!isWalkableTerrain(level, nx, ny)) continue;
      seen.add(k);
      q.push({ x: nx, y: ny });
    }
  }
  return seen;
}

function pickRandomCell(cells, used, minDistFrom = null, minDist = 0) {
  const rng = globalThis.__JSRL_SEED_RNG__;
  const candidates = cells.filter((c) => {
    const k = `${c.x},${c.y}`;
    if (used.has(k)) return false;
    if (minDistFrom && cheb(c.x, c.y, minDistFrom.x, minDistFrom.y) < minDist) {
      return false;
    }
    return true;
  });
  if (candidates.length === 0) return null;
  const choice = candidates[rng.n(0, candidates.length - 1)];
  used.add(`${choice.x},${choice.y}`);
  return choice;
}

function buildScenario(scenario) {
  globalThis.__jsrlSetSeed(scenario.seed);
  const game = makeHeadlessGame();
  const level = new Level(game, scenario.id);
  game.world.level = level;

  const w = scenario.width;
  const h = scenario.height;
  let exitPos = null;
  const itemPositions = [];

  if (scenario.mode === "upstream_map") {
    LevelLoader.loadLevel(level, scenario.mapId, "entry");
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        if (level.exits[x] && level.exits[x][y] && level.map[x][y] === Tiles.STAIRS_UP) {
          exitPos = { x, y };
        }
        if (level.items[x] && level.items[x][y]) {
          itemPositions.push({ x, y });
        }
      }
    }
    // Keep exact upstream LevelLoader intents (RANDOM).
  } else {
    initGrassMap(level, w, h);
    const rng = globalThis.__JSRL_SEED_RNG__;
    let startPos = { x: 2, y: Math.floor(h / 2) };

    if (scenario.mode === "courtyard") {
      const cx = Math.floor(w / 2);
      const cy = Math.floor(h / 2);
      carveRect(level, cx - 1, cy - 3, cx - 1, cy + 3, Tiles.BUSH);
      carveRect(level, cx - 4, cy, cx + 4, cy, Tiles.BUSH);
      level.map[cx - 1][cy] = Tiles.GRASS;
      level.map[cx - 1][cy - 2] = Tiles.GRASS;
      level.map[cx - 1][cy + 2] = Tiles.GRASS;
      startPos = { x: 2, y: cy };
      exitPos = { x: w - 3, y: cy };
    } else if (scenario.mode === "pillars") {
      for (let x = 5; x < w - 5; x += 4) {
        for (let y = 3; y < h - 3; y += 4) {
          carveRect(level, x, y, x + 1, y + 1, Tiles.BUSH);
        }
      }
      carveRect(level, 10, 1, 10, 3, Tiles.WATER);
      carveRect(level, w - 11, h - 4, w - 11, h - 2, Tiles.WATER);
      startPos = { x: 2, y: 2 };
      exitPos = { x: w - 3, y: h - 3 };
    } else if (scenario.mode === "gauntlet") {
      for (let x = 7; x < w - 5; x += 6) {
        for (let y = 1; y < h - 1; y++) {
          level.map[x][y] = Tiles.BUSH;
        }
        const gap1 = ((x * 3) % (h - 4)) + 2;
        const gap2 = Math.max(2, Math.min(h - 3, h - 1 - gap1));
        level.map[x][gap1] = Tiles.GRASS;
        level.map[x][gap2] = Tiles.GRASS;
      }
      startPos = { x: 2, y: Math.floor(h / 2) };
      exitPos = { x: w - 3, y: Math.floor(h / 2) };
    } else if (scenario.mode === "archipelago") {
      carveRect(level, 1, 1, w - 2, h - 2, Tiles.WATER);
      // Four connected grass islands
      carveRect(level, 1, 2, 8, h - 3, Tiles.GRASS);
      carveRect(level, 11, 2, 18, h - 3, Tiles.GRASS);
      carveRect(level, 21, 2, w - 2, h - 3, Tiles.GRASS);
      // Land bridges
      carveRect(level, 8, 4, 11, 5, Tiles.GRASS);
      carveRect(level, 8, h - 6, 11, h - 5, Tiles.GRASS);
      carveRect(level, 18, 4, 21, 5, Tiles.GRASS);
      carveRect(level, 18, h - 6, 21, h - 5, Tiles.GRASS);
      startPos = { x: 2, y: Math.floor(h / 2) };
      exitPos = { x: w - 3, y: Math.floor(h / 2) };
    } else if (scenario.mode === "vault") {
      const mx = Math.floor(w / 2);
      const my = Math.floor(h / 2);
      for (let x = 1; x < w - 1; x++) {
        level.map[x][my] = Tiles.BUSH;
      }
      for (let y = 1; y < h - 1; y++) {
        level.map[mx][y] = Tiles.BUSH;
      }
      // Doorways between vault quadrants
      level.map[mx][4] = Tiles.GRASS;
      level.map[mx][h - 5] = Tiles.GRASS;
      level.map[6][my] = Tiles.GRASS;
      level.map[w - 7][my] = Tiles.GRASS;
      startPos = { x: 2, y: 2 };
      exitPos = { x: w - 3, y: h - 3 };
    } else if (scenario.mode === "swamp") {
      for (let i = 0; i < (scenario.bushCount || 55); i++) {
        const bx = rng.n(1, w - 2);
        const by = rng.n(1, h - 2);
        level.map[bx][by] = Tiles.BUSH;
      }
      for (let i = 0; i < (scenario.waterCount || 45); i++) {
        const wx = rng.n(1, w - 2);
        const wy = rng.n(1, h - 2);
        level.map[wx][wy] = Tiles.WATER;
      }
      startPos = { x: 2, y: Math.floor(h / 2) };
      exitPos = { x: w - 3, y: Math.floor(h / 2) };
      // Guarantee start/exit clearing
      carveRect(level, startPos.x - 1, startPos.y - 1, startPos.x + 1, startPos.y + 1, Tiles.GRASS);
      carveRect(level, exitPos.x - 1, exitPos.y - 1, exitPos.x + 1, exitPos.y + 1, Tiles.GRASS);
    } else if (scenario.mode === "citadel") {
      // Three vertical divider walls with staggered gates + central water basin
      for (const wallX of [10, 20, 30]) {
        for (let y = 1; y < h - 1; y++) level.map[wallX][y] = Tiles.BUSH;
        level.map[wallX][3] = Tiles.GRASS;
        level.map[wallX][Math.floor(h / 2)] = Tiles.GRASS;
        level.map[wallX][h - 4] = Tiles.GRASS;
      }
      carveRect(level, 14, 7, 16, 12, Tiles.WATER);
      carveRect(level, 24, 7, 26, 12, Tiles.WATER);
      startPos = { x: 2, y: Math.floor(h / 2) };
      exitPos = { x: w - 3, y: Math.floor(h / 2) };
    }

    Player.x = startPos.x;
    Player.y = startPos.y;
    level.addExit(startPos.x, startPos.y, "entry", Tiles.STAIRS_DOWN);
    level.addExit(exitPos.x, exitPos.y, "next", Tiles.STAIRS_UP);

    // Collect only cells reachable from startPos so every scenario is solvable.
    const reachable = bfsReachable(level, startPos.x, startPos.y, w, h);
    const cells = collectWalkable(level, w, h, (x, y) => reachable.has(`${x},${y}`));
    const used = new Set([`${startPos.x},${startPos.y}`, `${exitPos.x},${exitPos.y}`]);

    for (let i = 0; i < (scenario.itemCount || 2); i++) {
      const pos = pickRandomCell(cells, used, startPos, 3);
      if (pos) {
        level.addItem(new Item(ITEM_POOL[i % ITEM_POOL.length]), pos.x, pos.y);
        itemPositions.push(pos);
      }
    }
    for (let i = 0; i < (scenario.rats || 0); i++) {
      const pos = pickRandomCell(cells, used, startPos, 4);
      if (pos) {
        const rat = new Being(game, level, Races.RAT);
        rat.setIntent("RANDOM");
        level.addBeing(rat, pos.x, pos.y);
      }
    }
    for (let i = 0; i < (scenario.trolls || 0); i++) {
      const pos = pickRandomCell(cells, used, startPos, 6);
      if (pos) {
        const troll = new Being(game, level, Races.TROLL);
        troll.setIntent("CHASE");
        level.addBeing(troll, pos.x, pos.y);
      }
    }
  }

  Player.updateFOV();
  return {
    game,
    level,
    player: Player,
    width: w,
    height: h,
    exitPos,
    totalItems: itemPositions.length,
  };
}

function getRemainingItems(level, w, h) {
  const out = [];
  for (let x = 0; x < w; x++) {
    if (!level.items[x]) continue;
    for (let y = 0; y < h; y++) {
      if (level.items[x][y]) out.push({ x, y });
    }
  }
  return out;
}

function isTileBlockedByBeing(level, x, y) {
  return Boolean(level.beings[x] && level.beings[x][y]);
}

function predictedTrollHit(level, b, px, py) {
  const dx = Math.sign(px - b.x);
  const dy = Math.sign(py - b.y);
  let nx = b.x;
  let ny = b.y;
  const tx = b.x + dx;
  const ty = b.y + dy;
  if (isWalkableTerrain(level, tx, ty) && !(tx === px && ty === py)) {
    nx = tx;
    ny = ty;
  }
  return cheb(px, py, nx, ny) <= 1;
}

function enemyRiskAt(level, x, y) {
  let risk = 0;
  for (const b of level.beingsList) {
    const d = cheb(x, y, b.x, b.y);
    if (b.intent === "CHASE") {
      if (predictedTrollHit(level, b, x, y)) risk += 10;
      else if (d <= 2) risk += 2;
    } else {
      if (d <= 1) risk += 3;
      else if (d === 2) risk += 1;
    }
  }
  return risk;
}

function chooseGreedyAction(ctx) {
  const { level, player, exitPos, width, height } = ctx;
  if (level.getItem(player.x, player.y)) {
    return { action: "PICKUP" };
  }
  const items = getRemainingItems(level, width, height);
  let target = exitPos;
  if (items.length > 0) {
    target = items.reduce((best, cur) =>
      cheb(player.x, player.y, cur.x, cur.y) <
      cheb(player.x, player.y, best.x, best.y)
        ? cur
        : best
    );
  }

  const sdx = Math.sign(target.x - player.x);
  const sdy = Math.sign(target.y - player.y);
  if ((sdx !== 0 || sdy !== 0) && level.canWalkTo(player.x + sdx, player.y + sdy)) {
    const d = DIRS.find((dir) => dir.dx === sdx && dir.dy === sdy);
    return { action: d.name, dx: d.dx, dy: d.dy };
  }

  // Fallback: pick walkable neighbor reducing Chebyshev distance (no lookahead / no risk check).
  let bestDir = null;
  let bestDist = Infinity;
  for (const d of DIRS) {
    const nx = player.x + d.dx;
    const ny = player.y + d.dy;
    if (!level.canWalkTo(nx, ny)) continue;
    const dist = cheb(nx, ny, target.x, target.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestDir = d;
    }
  }
  if (bestDir) {
    return { action: bestDir.name, dx: bestDir.dx, dy: bestDir.dy };
  }
  return { action: "WAIT", dx: 0, dy: 0 };
}

function astarStep(level, sx, sy, gx, gy, width, height, riskWeight = 1.0) {
  const key = (x, y) => y * width + x;
  const gScore = new Map();
  const fScore = new Map();
  const cameFrom = new Map();
  const closed = new Set();
  const open = [{ x: sx, y: sy, k: key(sx, sy), f: cheb(sx, sy, gx, gy) }];
  gScore.set(key(sx, sy), 0);
  fScore.set(key(sx, sy), cheb(sx, sy, gx, gy));

  let expansions = 0;
  const MAX_EXP = 1600;
  let bestNode = open[0];

  while (open.length > 0 && expansions < MAX_EXP) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    if (cur.x === gx && cur.y === gy) {
      bestNode = cur;
      break;
    }
    if (closed.has(cur.k)) continue;
    closed.add(cur.k);
    expansions++;

    const curG = gScore.get(cur.k);
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (!isWalkableTerrain(level, nx, ny)) continue;
      if (isTileBlockedByBeing(level, nx, ny)) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;

      const stepRisk = riskWeight > 0 ? enemyRiskAt(level, nx, ny) * riskWeight : 0;
      // Only apply heavy risk near the start so distant goals remain reachable.
      const distFromStart = cheb(nx, ny, sx, sy);
      const decay = distFromStart <= 2 ? 1.0 : distFromStart <= 4 ? 0.35 : 0.08;
      const tentativeG = curG + 1 + stepRisk * decay;

      const prevG = gScore.has(nk) ? gScore.get(nk) : Infinity;
      if (tentativeG < prevG) {
        cameFrom.set(nk, cur);
        gScore.set(nk, tentativeG);
        const f = tentativeG + cheb(nx, ny, gx, gy);
        fScore.set(nk, f);
        open.push({ x: nx, y: ny, k: nk, f });
      }
    }
  }

  const goalKey = key(gx, gy);
  if (!cameFrom.has(goalKey)) {
    return null;
  }
  let step = { x: gx, y: gy, k: goalKey };
  while (cameFrom.has(step.k)) {
    const prev = cameFrom.get(step.k);
    if (prev.x === sx && prev.y === sy) {
      const d = DIRS.find((dir) => dir.dx === step.x - sx && dir.dy === step.y - sy);
      return d || null;
    }
    step = prev;
  }
  return null;
}

function chooseOrderedTarget(player, items, exitPos) {
  if (items.length === 0) return exitPos;
  // Nearest-neighbor selection among remaining items, weighted slightly toward items further from enemies.
  let best = items[0];
  let bestScore = Infinity;
  for (const it of items) {
    const dToPlayer = cheb(player.x, player.y, it.x, it.y);
    const dToExit = cheb(it.x, it.y, exitPos.x, exitPos.y);
    const score = dToPlayer + 0.15 * dToExit;
    if (score < bestScore) {
      bestScore = score;
      best = it;
    }
  }
  return best;
}

function chooseAstarRiskAction(ctx) {
  const { level, player, exitPos, width, height } = ctx;

  if (level.getItem(player.x, player.y)) {
    return { action: "PICKUP" };
  }

  const items = getRemainingItems(level, width, height);
  const target = chooseOrderedTarget(player, items, exitPos);

  // Use shortest-path A* with exact Troll chase-zone risk weighting (never stalls indefinitely).
  const stepDir =
    astarStep(level, player.x, player.y, target.x, target.y, width, height, 1.0) ||
    astarStep(level, player.x, player.y, target.x, target.y, width, height, 0.0);

  if (stepDir && level.canWalkTo(player.x + stepDir.dx, player.y + stepDir.dy)) {
    return { action: stepDir.name, dx: stepDir.dx, dy: stepDir.dy };
  }

  // Emergency safest-neighbor fallback
  let bestDir = null;
  let bestScore = Infinity;
  for (const d of DIRS) {
    const nx = player.x + d.dx;
    const ny = player.y + d.dy;
    if (!level.canWalkTo(nx, ny)) continue;
    const score = enemyRiskAt(level, nx, ny) + cheb(nx, ny, target.x, target.y);
    if (score < bestScore) {
      bestScore = score;
      bestDir = d;
    }
  }
  if (bestDir) return { action: bestDir.name, dx: bestDir.dx, dy: bestDir.dy };
  return { action: "WAIT", dx: 0, dy: 0 };
}

function serializeState(ctx, hp, turns, itemsCollected, outcome) {
  const beings = ctx.level.beingsList
    .map((b) => `${b.tileName}@${b.x},${b.y}`)
    .join(";");
  const rem = getRemainingItems(ctx.level, ctx.width, ctx.height)
    .map((i) => `${i.x},${i.y}`)
    .join(";");
  return [
    `p=${ctx.player.x},${ctx.player.y}`,
    `hp=${hp}`,
    `t=${turns}`,
    `got=${itemsCollected}/${ctx.totalItems}`,
    `out=${outcome}`,
    `rem=[${rem}]`,
    `b=[${beings}]`,
  ].join("|");
}

export function runEpisode(scenario, policyId) {
  const t0 = Date.now();
  const ctx = buildScenario(scenario);
  const { level, player, exitPos, totalItems } = ctx;

  let hp = scenario.playerHp;
  let turns = 0;
  let itemsCollected = 0;
  let damageTaken = 0;
  let outcome = "budget_exceeded";
  let solved = false;
  let budgetExceeded = false;
  const actions = [];

  while (turns < scenario.maxTurns) {
    const move =
      policyId === "tas_astar_risk_v1"
        ? chooseAstarRiskAction(ctx)
        : chooseGreedyAction(ctx);

    actions.push(move.action);
    turns++;

    if (move.action === "PICKUP") {
      const before = player.items.length;
      player.tryPickup();
      if (player.items.length > before) {
        itemsCollected++;
      }
      level.beingsTurn();
    } else if (move.action === "WAIT") {
      level.beingsTurn();
    } else {
      const nx = player.x + move.dx;
      const ny = player.y + move.dy;
      if (level.canWalkTo(nx, ny)) {
        player.x = nx;
        player.y = ny;
        player.updateFOV();
      }
      // Check exit victory before enemy counter-turn if all target items are collected.
      if (
        player.x === exitPos.x &&
        player.y === exitPos.y &&
        itemsCollected >= totalItems
      ) {
        outcome = "solved";
        solved = true;
        break;
      }
      level.beingsTurn();
    }

    // Contact hazard: each enemy ending its turn within Chebyshev distance 1 hits for 1 HP.
    let hits = 0;
    for (const b of level.beingsList) {
      if (cheb(player.x, player.y, b.x, b.y) <= 1) {
        hits++;
      }
    }
    if (hits > 0) {
      hp -= hits;
      damageTaken += hits;
      if (hp <= 0) {
        hp = 0;
        outcome = "death";
        solved = false;
        break;
      }
    }
  }

  if (!solved && outcome === "budget_exceeded") {
    budgetExceeded = true;
  }

  const finalState = serializeState(ctx, hp, turns, itemsCollected, outcome);
  const actionsSha = sha256(JSON.stringify(actions));
  const stateSha = sha256(finalState);
  const determinismHash = sha256(
    JSON.stringify({
      scenario_id: scenario.id,
      seed: scenario.seed,
      policy_id: policyId,
      solved,
      outcome,
      turns,
      hp,
      items_collected: itemsCollected,
      damage_taken: damageTaken,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
    })
  );

  return {
    scenario_id: scenario.id,
    seed: scenario.seed,
    policy_id: policyId,
    solved,
    outcome,
    budget_exceeded: budgetExceeded,
    turns,
    max_turns: scenario.maxTurns,
    final_hp: hp,
    start_hp: scenario.playerHp,
    damage_taken: damageTaken,
    items_collected: itemsCollected,
    total_items: totalItems,
    actions,
    final_state: finalState,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: determinismHash,
    elapsed_sec: Math.round((Date.now() - t0) / 10) / 100,
  };
}
