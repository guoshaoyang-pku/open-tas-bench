#!/usr/bin/env node
/**
 * Deterministic headless Node CLI harness & per-floor beam TAS optimizer for
 * sebastiancarlos/hacker-fables-game (commit fb845e55, MIT).
 *
 * Drives dist/cli/index.js (compiled from src/) with explicit seed and
 * normalized vim Key[] inputs, with exact double-run SHA-256 verification.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_GAME_DIR =
  process.env.HACKER_FABLES_DIR ||
  "/tmp/open-tas-ext-batch41/sebastiancarlos__hacker-fables-game";
const COMMIT_SHA = "fb845e55";
const GAME_ID = "ext_js_hacker_fables";
const LEVEL_ID = "python_depths_1_15_gil_boss";
const BOSS_DEPTH = 15;
const MAX_HP = 16;

function sha256(str) {
  return (
    "sha256:" + crypto.createHash("sha256").update(str, "utf8").digest("hex")
  );
}

function parseArgs(argv) {
  const opts = {
    gameDir: DEFAULT_GAME_DIR,
    seed: 42,
    policy: "tas_beam_optimizer",
    out: null,
    replay: null,
    maxSteps: 6000,
    beamWidth: 8,
    verbose: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--game-dir") opts.gameDir = argv[++i];
    else if (a === "--seed") opts.seed = Number(argv[++i]);
    else if (a === "--policy") opts.policy = argv[++i];
    else if (a === "--out") opts.out = argv[++i];
    else if (a === "--replay") opts.replay = argv[++i];
    else if (a === "--max-steps") opts.maxSteps = Number(argv[++i]);
    else if (a === "--beam-width") opts.beamWidth = Number(argv[++i]);
    else if (a === "--verbose") opts.verbose = true;
    else throw new Error(`Unknown arg: ${a}`);
  }
  return opts;
}

const noopScreen = {
  begin() {},
  park() {},
  cell() {},
  text() {},
  invalidate() {},
  flush() {},
};

function tokenToKey(token) {
  if (token === "<CR>") return { key: "Enter", ctrl: false, shift: false };
  if (token === "<Esc>") return { key: "Escape", ctrl: false, shift: false };
  if (token === "<Tab>") return { key: "Tab", ctrl: false, shift: false };
  if (token === "<Space>") return { key: " ", ctrl: false, shift: false };
  if (token.startsWith("<C-") && token.endsWith(">") && token.length === 5) {
    return { key: token[3].toLowerCase(), ctrl: true, shift: false };
  }
  if (token.length === 1) {
    const isUpper = token >= "A" && token <= "Z";
    return { key: token, ctrl: false, shift: isUpper };
  }
  return { key: token, ctrl: false, shift: false };
}

function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

const DIRS4 = [
  { key: "h", dx: -1, dy: 0 },
  { key: "l", dx: 1, dy: 0 },
  { key: "k", dx: 0, dy: -1 },
  { key: "j", dx: 0, dy: 1 },
];

function isWallAt(lv, x, y, width, height) {
  if (x < 0 || y < 0 || x >= width || y >= height) return true;
  return lv.walls[y * width + x] !== 0;
}

function gridContains(grid, x, y, width, height) {
  if (!grid || x < 0 || y < 0 || x >= width || y >= height) return false;
  return grid[y * width + x] !== 0;
}

function enemyOccupies(e, x, y) {
  if (e.x === x && e.y === y) return true;
  if (e.kind === "walrus" && e.x - 1 === x && e.y === y) return true;
  return false;
}

function groundAt(lv, x, y) {
  for (const g of lv.ground) {
    if (g.x === x && g.y === y) return g;
  }
  return null;
}

function adjacentEnemies(lv, x, y) {
  const out = [];
  for (const e of lv.enemies) {
    let adj = manhattan({ x, y }, e) <= 1;
    if (!adj && e.kind === "walrus") {
      adj = manhattan({ x, y }, { x: e.x - 1, y: e.y }) <= 1;
    }
    if (adj) out.push(e);
  }
  return out;
}

function visibleEnemies(S, width, height) {
  const out = [];
  for (const e of S.sim.level.enemies) {
    if (gridContains(S.sim.visible, e.x, e.y, width, height)) out.push(e);
  }
  return out;
}

function hasLos(lv, a, b, width, height) {
  let x0 = a.x,
    y0 = a.y,
    x1 = b.x,
    y1 = b.y;
  const dx = Math.abs(x1 - x0),
    dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1,
    sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (true) {
    if (x0 === x1 && y0 === y1) return true;
    if (!(x0 === a.x && y0 === a.y) && isWallAt(lv, x0, y0, width, height)) {
      return false;
    }
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
}

function bfsNextStep(S, targetFn, width, height, avoidEnemies = true, dangerPenalty = 0) {
  const lv = S.sim.level;
  const start = S.sim.player;
  if (targetFn(start.x, start.y)) return { dist: 0, dir: null, tx: start.x, ty: start.y };

  const key = (x, y) => y * width + x;
  const total = width * height;
  const dist = new Int32Array(total).fill(1e9);
  const firstDir = new Int8Array(total).fill(-1);
  const qx = new Int16Array(total);
  const qy = new Int16Array(total);
  let head = 0,
    tail = 0;

  const sKey = key(start.x, start.y);
  dist[sKey] = 0;
  qx[tail] = start.x;
  qy[tail] = start.y;
  tail++;

  const occ = avoidEnemies || dangerPenalty > 0 ? new Uint8Array(total) : null;
  if (occ) {
    for (const e of lv.enemies) {
      if (e.x >= 0 && e.y >= 0 && e.x < width && e.y < height) occ[key(e.x, e.y)] = 2;
      if (e.kind === "walrus" && e.x - 1 >= 0 && e.y >= 0 && e.x - 1 < width && e.y < height) {
        occ[key(e.x - 1, e.y)] = 2;
      }
      if (dangerPenalty > 0) {
        const rad = e.kind === "walrus" ? 2 : 1;
        for (let dy = -rad; dy <= rad; dy++) {
          for (let dx = -rad; dx <= rad; dx++) {
            const nx = e.x + dx,
              ny = e.y + dy;
            if (nx >= 0 && ny >= 0 && nx < width && ny < height && occ[key(nx, ny)] === 0) {
              occ[key(nx, ny)] = 1;
            }
          }
        }
      }
    }
  }

  let bestGoal = null;
  while (head < tail) {
    const cx = qx[head],
      cy = qy[head];
    head++;
    const cKey = key(cx, cy);
    const cd = dist[cKey];
    if (bestGoal && cd >= bestGoal.dist) continue;
    for (let i = 0; i < 4; i++) {
      const d = DIRS4[i];
      const nx = cx + d.dx,
        ny = cy + d.dy;
      if (isWallAt(lv, nx, ny, width, height)) continue;
      const nKey = key(nx, ny);
      const isGoal = targetFn(nx, ny);
      if (!isGoal && avoidEnemies && occ && occ[nKey] === 2) continue;
      const stepCost = 1 + (dangerPenalty > 0 && occ && occ[nKey] === 1 ? dangerPenalty : 0);
      if (cd + stepCost >= dist[nKey]) continue;
      dist[nKey] = cd + stepCost;
      firstDir[nKey] = cd === 0 ? i : firstDir[cKey];
      if (isGoal) {
        if (!bestGoal || dist[nKey] < bestGoal.dist) {
          bestGoal = { dist: dist[nKey], dir: DIRS4[firstDir[nKey]], tx: nx, ty: ny };
        }
      }
      qx[tail] = nx;
      qy[tail] = ny;
      tail++;
    }
  }
  return bestGoal;
}

function scriptGroups(inventory) {
  const groups = [];
  for (const item of inventory) {
    if (item.kind !== "script") continue;
    const found = groups.find((g) => g.effect === item.effect);
    if (found) found.count++;
    else groups.push({ effect: item.effect, count: 1 });
  }
  return groups;
}

function scriptHotkeyFor(inventory, effect) {
  const groups = scriptGroups(inventory);
  const idx = groups.findIndex((g) => g.effect === effect);
  if (idx < 0) return null;
  return String.fromCharCode(97 + idx);
}

function countScript(inventory, effect) {
  let n = 0;
  for (const item of inventory) {
    if (item.kind === "script" && item.effect === effect) n++;
  }
  return n;
}

function hasWeapon(S) {
  return (
    S.sim.wielded?.kind === "weapon" ||
    S.sim.inventory.some((it) => it.kind === "weapon")
  );
}

function computeOfficialScore(record) {
  const progress =
    record.depth * 1000 +
    record.level * 100 +
    record.xp * 10 -
    record.commands * 1;
  const bonus = record.outcome === "won" ? 10000 : 0;
  return Math.max(0, progress) + bonus;
}

function buildRecord(S, seed) {
  const outcome = S.sim.won ? "won" : S.sim.dead ? "dead" : "quit";
  return {
    outcome,
    seed,
    depth: outcome === "won" ? BOSS_DEPTH : S.sim.level.depth,
    level: S.sim.plevel,
    xp: S.sim.xp,
    turns: S.sim.turns,
    commands: S.meta.commands.length,
    killedBy: S.sim.killedBy,
  };
}

function stateSummaryHash(S, seed, actionsCount) {
  const rec = buildRecord(S, seed);
  const score = computeOfficialScore(rec);
  const payload = {
    seed,
    outcome: rec.outcome,
    depth: rec.depth,
    plevel: rec.level,
    xp: rec.xp,
    turns: rec.turns,
    commands: rec.commands,
    killedBy: rec.killedBy,
    hp: S.sim.hp,
    shells: S.sim.shells,
    loaded: S.sim.loaded,
    gilGone: S.sim.gilGone,
    player: { x: S.sim.player.x, y: S.sim.player.y },
    score,
    actionsCount,
    inventoryCount: S.sim.inventory.length,
  };
  return { hash: sha256(JSON.stringify(payload)), record: rec, score, payload };
}

async function runGameWithActions(Game, seed, tokens) {
  const game = new Game({
    screen: noopScreen,
    sleep: async () => {},
    quit() {},
    arena: false,
    seed,
    title: false,
  });
  game.boot();
  for (const tok of tokens) {
    if (game.state.sim.dead || game.state.sim.won) break;
    game.onKey([tokenToKey(tok)]);
    await game.idle();
  }
  const res = stateSummaryHash(game.state, seed, tokens.length);
  game.close();
  return res;
}

function evaluateBeamState(res, S) {
  const rec = res.record;
  if (rec.outcome === "won") return 1e9 + res.score;
  if (rec.outcome === "dead") return -1e9 + res.score;
  const heals = countScript(S.sim.inventory, "heal");
  const alls = countScript(S.sim.inventory, "all");
  const v2s = countScript(S.sim.inventory, "v2");
  return (
    rec.depth * 2000 +
    (S.sim.gilGone ? 50000 : 0) +
    (hasWeapon(S) ? 1500 : 0) +
    S.sim.hp * 65 +
    heals * 550 +
    alls * 350 +
    v2s * 160 +
    Math.min(S.sim.shells, 120) * 6 +
    rec.level * 120 +
    rec.xp * 10 -
    rec.commands * 1.2
  );
}


async function fireVisualVolley(S, visE, push, width, height) {
  const ok = await push("<C-v>");
  if (!ok) return false;
  if (S.ui.mode !== "visual") {
    if (S.ui.mode === "target") await push("<CR>");
    return true;
  }
  const targets = visE.filter((e) => hasLos(S.sim.level, S.sim.player, e, width, height));
  if (targets.length === 0) {
    await push("<Esc>");
    return true;
  }
  let minX = targets[0].x, maxX = targets[0].x, minY = targets[0].y, maxY = targets[0].y;
  for (const e of targets) {
    if (e.x < minX) minX = e.x;
    if (e.x > maxX) maxX = e.x;
    if (e.y < minY) minY = e.y;
    if (e.y > maxY) maxY = e.y;
    if (e.kind === "walrus") {
      if (e.x - 1 < minX) minX = e.x - 1;
    }
  }
  const moveCursorTo = async (tx, ty) => {
    for (let step = 0; step < 30; step++) {
      const cx = S.ui.cursor.x, cy = S.ui.cursor.y;
      let key = null;
      if (cx < tx) key = "l";
      else if (cx > tx) key = "h";
      else if (cy < ty) key = "j";
      else if (cy > ty) key = "k";
      else break;
      await push(key);
      if (S.ui.cursor.x === cx && S.ui.cursor.y === cy) {
        if (key === "l" || key === "h") {
          if (cy < ty) key = "j";
          else if (cy > ty) key = "k";
          else break;
          await push(key);
          if (S.ui.cursor.x === cx && S.ui.cursor.y === cy) break;
        } else {
          break;
        }
      }
    }
  };
  const ax = S.ui.visual.anchor.x, ay = S.ui.visual.anchor.y;
  const cx1 = Math.abs(minX - ax) >= Math.abs(maxX - ax) ? minX : maxX;
  const cy1 = Math.abs(minY - ay) >= Math.abs(maxY - ay) ? minY : maxY;
  const cx2 = cx1 === minX ? maxX : minX;
  const cy2 = cy1 === minY ? maxY : minY;
  await moveCursorTo(cx1, cy1);
  await push("o");
  await moveCursorTo(cx2, cy2);
  await push("<CR>");
  return true;
}

async function runSegment(Game, seed, prefixTokens, profile, width, height, elevatorPos, stopOnDescendFrom = null, maxSegmentActions = 900) {
  const game = new Game({
    screen: noopScreen,
    sleep: async () => {},
    quit() {},
    arena: false,
    seed,
    title: false,
  });
  game.boot();
  for (const tok of prefixTokens) {
    if (game.state.sim.dead || game.state.sim.won) break;
    game.onKey([tokenToKey(tok)]);
    await game.idle();
  }
  const actions = prefixTokens.slice();
  const segStartLen = actions.length;
  const push = async (tok) => {
    if (game.state.sim.dead || game.state.sim.won) return false;
    actions.push(tok);
    game.onKey([tokenToKey(tok)]);
    await game.idle();
    return true;
  };
  const pushMany = async (toks) => {
    for (const t of toks) {
      if (!(await push(t))) return false;
    }
    return true;
  };

  const isTas = profile.isTas !== false;
  const healHp = profile.healHp ?? 6;
  const grabGun = profile.grabGun ?? true;
  const grabShellsMaxDist = profile.grabShellsMaxDist ?? 0;
  const grabScriptsMaxDist = profile.grabScriptsMaxDist ?? 0;
  const grabHealPriority = profile.grabHealPriority ?? false;
  const gunRange = profile.gunRange ?? 6;
  const clearAllMinEnemies = profile.clearAllMinEnemies ?? 3;
  const clearV2MinEnemies = profile.clearV2MinEnemies ?? 2;
  const avoidPenalty = profile.avoidPenalty ?? 0;
  const useAutoTravel = profile.useAutoTravel ?? false;
  const rushMode = profile.rushMode ?? false;
  const kiteHp = profile.kiteHp ?? 6;
  const meleeLowFloors = profile.meleeLowFloors ?? 0;
  const shootAlways = profile.shootAlways ?? false;
  const shellReserve = profile.shellReserve ?? 0;

  let stallCount = 0;
  let lastKey = "";

  while (
    !game.state.sim.dead &&
    !game.state.sim.won &&
    actions.length - segStartLen < maxSegmentActions
  ) {
    const S = game.state;
    const lv = S.sim.level;
    const pl = S.sim.player;

    if (stopOnDescendFrom !== null && lv.depth > stopOnDescendFrom) {
      break;
    }

    const topModal = S.ui.modals[S.ui.modals.length - 1];
    if (topModal) {
      if (topModal.kind === "confirm") {
        await push("y");
        continue;
      }
      await push("<Esc>");
      continue;
    }
    if (S.ui.mode === "target" || S.ui.mode === "visual" || S.ui.mode === "look") {
      await push("<Esc>");
      continue;
    }

    const stateSig = `${lv.depth}:${pl.x},${pl.y}:${S.sim.hp}:${S.sim.turns}:${lv.enemies.length}:${S.sim.gilGone}`;
    if (stateSig === lastKey) {
      stallCount++;
      if (stallCount > 15) break;
    } else {
      stallCount = 0;
      lastKey = stateSig;
    }

    // 1. Heal script when low HP
    if (S.sim.hp <= healHp && countScript(S.sim.inventory, "heal") > 0) {
      const hk = scriptHotkeyFor(S.sim.inventory, "heal");
      if (hk) {
        await pushMany(["s", hk]);
        continue;
      }
    }

    // 2. Escape sequence once boss is dead
    if (S.sim.gilGone) {
      if (lv.depth === 1) {
        if (lv.up && pl.x === lv.up.x && pl.y === lv.up.y) {
          await push("<");
          continue;
        }
        if (useAutoTravel && lv.up && gridContains(lv.explored, lv.up.x, lv.up.y, width, height)) {
          await push("<");
          if (pl.x === lv.up.x && pl.y === lv.up.y) continue;
        }
        const step = bfsNextStep(S, (x, y) => lv.up && x === lv.up.x && y === lv.up.y, width, height, true, avoidPenalty);
        if (step && step.dir) {
          await push(step.dir.key);
          continue;
        }
      } else if (lv.depth === BOSS_DEPTH) {
        if (pl.x === elevatorPos.x && pl.y === elevatorPos.y) {
          await push("=");
          continue;
        }
        const step = bfsNextStep(S, (x, y) => x === elevatorPos.x && y === elevatorPos.y, width, height, true, avoidPenalty);
        if (step && step.dir) {
          await push(step.dir.key);
          continue;
        }
      } else {
        if (lv.up && pl.x === lv.up.x && pl.y === lv.up.y) {
          await push("<");
          continue;
        }
        const step = bfsNextStep(S, (x, y) => lv.up && x === lv.up.x && y === lv.up.y, width, height, true, avoidPenalty);
        if (step && step.dir) {
          await push(step.dir.key);
          continue;
        }
      }
    }

    // 3. Pick up ground item if standing on it
    const gHere = groundAt(lv, pl.x, pl.y);
    if (gHere && (gHere.item.kind === "weapon" || gHere.item.kind === "shell" || gHere.item.kind === "script")) {
      await push(",");
      continue;
    }

    // 4. Descend immediately if on down stairs
    if (!S.sim.gilGone && lv.depth < BOSS_DEPTH && lv.down && pl.x === lv.down.x && pl.y === lv.down.y) {
      const needGunNow = grabGun && !hasWeapon(S) && lv.depth === 1;
      if (!needGunNow) {
        await push(">");
        continue;
      }
    }

    // 5. Emergency crowd control scripts
    const visE = visibleEnemies(S, width, height);
    const visNonBoss = visE.filter((e) => e.kind !== "boss");
    const adj = adjacentEnemies(lv, pl.x, pl.y);

    if (isTas && visNonBoss.length >= clearAllMinEnemies && countScript(S.sim.inventory, "all") > 0 && (S.sim.hp <= 12 || adj.length >= 2)) {
      const hk = scriptHotkeyFor(S.sim.inventory, "all");
      if (hk) {
        await pushMany(["s", hk]);
        continue;
      }
    }
    const visV2 = visNonBoss.filter((e) => e.version?.major === 2);
    if (isTas && visV2.length >= clearV2MinEnemies && countScript(S.sim.inventory, "v2") > 0 && (S.sim.hp <= 12 || adj.length >= 2)) {
      const hk = scriptHotkeyFor(S.sim.inventory, "v2");
      if (hk) {
        await pushMany(["s", hk]);
        continue;
      }
    }

    // 6. Boss floor combat priority
    const boss = lv.enemies.find((e) => e.kind === "boss");
    if (boss && !S.sim.gilGone) {
      // Grab heal script if low HP and no heals left on floor 15
      if (countScript(S.sim.inventory, "heal") === 0 && S.sim.hp <= 10) {
        const hs = bfsNextStep(S, (x, y) => {
          const g = groundAt(lv, x, y);
          return g && g.item.kind === "script" && g.item.effect === "heal";
        }, width, height, true, 6);
        if (hs && hs.dir && hs.dist <= 22) {
          await push(hs.dir.key);
          continue;
        }
      }
      const bDist = manhattan(pl, boss);
      const bLos = hasLos(lv, pl, boss, width, height);
      if (hasWeapon(S) && (S.sim.loaded || S.sim.shells > 0) && bLos && bDist <= gunRange + 6) {
        if (!S.sim.loaded && S.sim.shells > 0) {
          await push("i");
          continue;
        }
        if (isTas && S.sim.visualUnlocked && visE.length >= 2 && S.sim.shells >= 1) {
          await fireVisualVolley(S, visE, push, width, height);
          continue;
        }
        await pushMany(["f", "<CR>"]);
        continue;
      }
      if (bDist === 1) {
        const dir = DIRS4.find((d) => pl.x + d.dx === boss.x && pl.y + d.dy === boss.y);
        if (dir) {
          await push(dir.key);
          continue;
        }
      }
    }

    // 7. Adjacent enemies: shoot if loaded/strong, kite if low HP, else melee
    if (adj.length > 0) {
      const target = adj.sort((a, b) => a.hp - b.hp)[0];
      const canShoot = hasWeapon(S) && (S.sim.loaded || S.sim.shells > shellReserve);
      const preferMelee = lv.depth <= meleeLowFloors && target.hp <= 3 && S.sim.hp >= 10 && adj.length === 1;
      if (canShoot && !preferMelee && (target.hp > 3 || shootAlways || (isTas && S.sim.hp <= kiteHp) || adj.length >= 2)) {
        if (!S.sim.loaded && S.sim.shells > 0) {
          await push("i");
          continue;
        }
        if (isTas && S.sim.visualUnlocked && visE.length >= 2 && S.sim.shells >= 1) {
          await fireVisualVolley(S, visE, push, width, height);
          continue;
        }
        await pushMany(["f", "<CR>"]);
        continue;
      }
      // Try stepping away (kiting) when low HP and not trapped
      if (isTas && S.sim.hp <= kiteHp && !canShoot) {
        let bestDir = null;
        let bestMinD = -1;
        for (const d of DIRS4) {
          const nx = pl.x + d.dx, ny = pl.y + d.dy;
          if (isWallAt(lv, nx, ny, width, height)) continue;
          if (lv.enemies.some((e) => enemyOccupies(e, nx, ny))) continue;
          let minD = 999;
          for (const e of lv.enemies) minD = Math.min(minD, manhattan({ x: nx, y: ny }, e));
          if (minD > bestMinD) {
            bestMinD = minD;
            bestDir = d;
          }
        }
        if (bestDir && bestMinD >= 2) {
          await push(bestDir.key);
          continue;
        }
      }
      const dir = DIRS4.find((d) => enemyOccupies(target, pl.x + d.dx, pl.y + d.dy));
      if (dir) {
        await push(dir.key);
        continue;
      }
    }

    // 8. Ranged shotgun shot at visible enemy in LOS
    if (
      hasWeapon(S) &&
      (S.sim.loaded || S.sim.shells > shellReserve) &&
      visE.length > 0 &&
      (lv.depth >= (profile.gunMinDepth ?? 1) || S.sim.hp <= 10)
    ) {
      const nearestShot = visE
        .filter((e) => hasLos(lv, pl, e, width, height) && manhattan(pl, e) <= gunRange)
        .sort((a, b) => manhattan(pl, a) - manhattan(pl, b))[0];
      if (
        nearestShot &&
        (shootAlways ||
          !rushMode ||
          nearestShot.kind === "boss" ||
          nearestShot.kind === "walrus" ||
          manhattan(pl, nearestShot) <= 3)
      ) {
        if (!S.sim.loaded && S.sim.shells > 0) {
          await push("i");
          continue;
        }
        if (isTas && S.sim.visualUnlocked && visE.length >= 2 && S.sim.shells >= 1) {
          await fireVisualVolley(S, visE, push, width, height);
          continue;
        }
        await pushMany(["f", "<CR>"]);
        continue;
      }
    }

    // 9. Grab weapon on floor 1 if unarmed
    if (grabGun && !hasWeapon(S)) {
      const gunStep = bfsNextStep(
        S,
        (x, y) => {
          const g = groundAt(lv, x, y);
          return g && g.item.kind === "weapon";
        },
        width,
        height,
        true,
        avoidPenalty,
      );
      if (gunStep && gunStep.dir) {
        await push(gunStep.dir.key);
        continue;
      }
    }

    // 10. Grab nearby useful shells/scripts
    if (isTas && (grabShellsMaxDist > 0 || grabScriptsMaxDist > 0 || grabHealPriority) && !S.sim.gilGone) {
      const itemStep = bfsNextStep(
        S,
        (x, y) => {
          const g = groundAt(lv, x, y);
          if (!g) return false;
          if (grabHealPriority && g.item.kind === "script" && g.item.effect === "heal") return true;
          if (g.item.kind === "shell" && S.sim.shells < 80) return true;
          if (g.item.kind === "script") return true;
          return false;
        },
        width,
        height,
        true,
        avoidPenalty,
      );
      if (itemStep && itemStep.dir) {
        const gTarget = groundAt(lv, itemStep.tx, itemStep.ty);
        const maxD =
          gTarget?.item.kind === "shell"
            ? grabShellsMaxDist
            : gTarget?.item.effect === "heal" && grabHealPriority
              ? 60
              : grabScriptsMaxDist;
        if (itemStep.dist <= maxD) {
          await push(itemStep.dir.key);
          continue;
        }
      }
    }

    // 11. Descend to down stairs
    if (!S.sim.gilGone && lv.depth < BOSS_DEPTH && lv.down) {
      const downExplored = gridContains(lv.explored, lv.down.x, lv.down.y, width, height);
      if (useAutoTravel && downExplored && adj.length === 0) {
        const beforeX = pl.x,
          beforeY = pl.y;
        await push(">");
        if (game.state.sim.level.depth !== lv.depth || pl.x !== beforeX || pl.y !== beforeY) {
          continue;
        }
      }
      const downStep = bfsNextStep(
        S,
        (x, y) => x === lv.down.x && y === lv.down.y,
        width,
        height,
        true,
        avoidPenalty,
      );
      if (downStep && downStep.dir) {
        await push(downStep.dir.key);
        continue;
      }
      const downStepForce = bfsNextStep(
        S,
        (x, y) => x === lv.down.x && y === lv.down.y,
        width,
        height,
        false,
        0,
      );
      if (downStepForce && downStepForce.dir) {
        await push(downStepForce.dir.key);
        continue;
      }
    }

    // 12. Boss hunt on depth 15
    if (boss && !S.sim.gilGone) {
      const bossStep = bfsNextStep(
        S,
        (x, y) => x === boss.x && y === boss.y,
        width,
        height,
        false,
        0,
      );
      if (bossStep && bossStep.dir) {
        await push(bossStep.dir.key);
        continue;
      }
    }

    await push("w");
  }

  const res = stateSummaryHash(game.state, seed, actions.length);
  const beamRank = evaluateBeamState(res, game.state);
  game.close();
  return { ...res, actions, beamRank, profile };
}

const FLOOR_PROFILES = [
  { name: "stealth_rush", isTas: true, useAutoTravel: true, rushMode: true, grabGun: true, grabShellsMaxDist: 0, grabScriptsMaxDist: 8, grabHealPriority: false, healHp: 5, avoidPenalty: 16, gunRange: 6, gunMinDepth: 2, kiteHp: 9, meleeLowFloors: 3 },
  { name: "stealth_loot_heal", isTas: true, useAutoTravel: true, rushMode: true, grabGun: true, grabShellsMaxDist: 16, grabScriptsMaxDist: 28, grabHealPriority: true, healHp: 6, avoidPenalty: 14, gunRange: 7, gunMinDepth: 1, kiteHp: 10, meleeLowFloors: 2 },
  { name: "shoot_rush", isTas: true, useAutoTravel: true, rushMode: false, shootAlways: true, grabGun: true, grabShellsMaxDist: 12, grabScriptsMaxDist: 16, grabHealPriority: false, healHp: 7, avoidPenalty: 10, gunRange: 9, gunMinDepth: 1, kiteHp: 11, meleeLowFloors: 0 },
  { name: "shoot_loot_all", isTas: true, useAutoTravel: true, rushMode: false, shootAlways: true, grabGun: true, grabShellsMaxDist: 30, grabScriptsMaxDist: 38, grabHealPriority: true, healHp: 8, avoidPenalty: 8, gunRange: 10, gunMinDepth: 1, kiteHp: 12, meleeLowFloors: 0 },
  { name: "step_avoid_safe", isTas: true, useAutoTravel: false, rushMode: false, shootAlways: true, grabGun: true, grabShellsMaxDist: 20, grabScriptsMaxDist: 28, grabHealPriority: true, healHp: 7, avoidPenalty: 20, gunRange: 9, gunMinDepth: 1, kiteHp: 12, meleeLowFloors: 0 },
  { name: "script_aggressive", isTas: true, useAutoTravel: true, rushMode: false, shootAlways: true, grabGun: true, grabShellsMaxDist: 18, grabScriptsMaxDist: 32, grabHealPriority: true, healHp: 10, clearAllMinEnemies: 2, clearV2MinEnemies: 1, avoidPenalty: 12, gunRange: 10, gunMinDepth: 1, kiteHp: 11, meleeLowFloors: 0 },
  { name: "melee_econ", isTas: true, useAutoTravel: true, rushMode: true, shootAlways: false, grabGun: true, grabShellsMaxDist: 24, grabScriptsMaxDist: 24, grabHealPriority: true, healHp: 5, avoidPenalty: 10, gunRange: 5, gunMinDepth: 5, kiteHp: 8, meleeLowFloors: 5, shellReserve: 2 },
];

function compareRuns(a, b) {
  const aWon = a.record.outcome === "won" ? 1 : 0;
  const bWon = b.record.outcome === "won" ? 1 : 0;
  if (aWon !== bWon) return bWon - aWon;
  if (a.score !== b.score) return b.score - a.score;
  if (a.record.depth !== b.record.depth) return b.record.depth - a.record.depth;
  if (a.record.commands !== b.record.commands) return a.record.commands - b.record.commands;
  return a.record.turns - b.record.turns;
}

async function runBeamOptimizer(Game, seed, width, height, elevatorPos, beamWidth, verbose) {
  let beam = [{ actions: [], record: { depth: 1, outcome: "quit", commands: 0, turns: 0 }, beamRank: 0, score: 0, payload: { hp: MAX_HP } }];
  let bestFinished = null;

  for (let d = 1; d <= BOSS_DEPTH; d++) {
    const nextMap = new Map();
    const stopFrom = d < BOSS_DEPTH ? d : null;
    const maxSeg = d < BOSS_DEPTH ? 500 : 1200;

    for (const node of beam) {
      for (const prof of FLOOR_PROFILES) {
        const r = await runSegment(Game, seed, node.actions, prof, width, height, elevatorPos, stopFrom, maxSeg);
        if (r.record.outcome === "won" || r.record.outcome === "dead") {
          if (!bestFinished || compareRuns(r, bestFinished) < 0) bestFinished = r;
          continue;
        }
        if (d < BOSS_DEPTH && r.record.depth > d) {
          // Deduplicate by exact player state signature on arrival at depth d+1
          const sig = `${r.record.depth}:${r.payload.player.x},${r.payload.player.y}:${r.payload.hp}:${r.payload.shells}:${r.record.level}:${r.record.xp}`;
          const prev = nextMap.get(sig);
          if (!prev || r.beamRank > prev.beamRank) {
            nextMap.set(sig, r);
          }
        }
      }
    }

    const nextList = [...nextMap.values()].sort((a, b) => b.beamRank - a.beamRank);
    if (verbose) {
      const top = nextList[0];
      console.log(`  [beam d=${d}->${d + 1}] candidates=${nextList.length} top=${top ? `hp=${top.payload.hp} sh=${top.payload.shells} cmds=${top.record.commands} lv=${top.record.level} rank=${top.beamRank.toFixed(0)}` : "NONE"} bestFin=${bestFinished ? `${bestFinished.record.outcome}@d${bestFinished.record.depth}(${bestFinished.score})` : "none"}`);
    }
    if (nextList.length === 0) break;
    beam = nextList.slice(0, beamWidth);
  }

  return bestFinished ?? beam[0];
}

async function main() {
  const opts = parseArgs(process.argv);
  const indexUrl = pathToFileURL(path.join(opts.gameDir, "dist/cli/index.js")).href;
  const mapUrl = pathToFileURL(path.join(opts.gameDir, "dist/cli/world/map.js")).href;
  const { Game, WIDTH, HEIGHT } = await import(indexUrl);
  const mapMod = await import(mapUrl);
  const elevatorPos = mapMod.ELEVATOR_POS ?? { x: Math.floor(WIDTH / 2), y: Math.floor(HEIGHT / 2) };

  if (opts.replay) {
    const data = JSON.parse(fs.readFileSync(opts.replay, "utf8"));
    const r1 = await runGameWithActions(Game, data.rng_seed, data.actions);
    const r2 = await runGameWithActions(Game, data.rng_seed, data.actions);
    const actionsSha = sha256(JSON.stringify(data.actions));
    const ok =
      r1.hash === r2.hash &&
      r1.hash === data.determinism_hash &&
      actionsSha === data.extra?.actions_sha256;
    console.log(JSON.stringify({ ok, r1: r1.hash, r2: r2.hash, expected: data.determinism_hash, actionsSha, score: r1.score, record: r1.record }, null, 2));
    process.exit(ok ? 0 : 1);
  }

  const t0 = Date.now();
  let best = null;
  if (opts.policy === "baseline_bot") {
    best = await runSegment(
      Game,
      opts.seed,
      [],
      { name: "baseline_greedy", isTas: false, useAutoTravel: false, rushMode: false, grabGun: true, grabShellsMaxDist: 0, grabScriptsMaxDist: 0, healHp: 6, avoidPenalty: 0, gunRange: 5, gunMinDepth: 1, kiteHp: 6 },
      WIDTH,
      HEIGHT,
      elevatorPos,
      null,
      opts.maxSteps,
    );
  } else if (opts.policy === "tas_beam_optimizer") {
    best = await runBeamOptimizer(Game, opts.seed, WIDTH, HEIGHT, elevatorPos, opts.beamWidth, opts.verbose);
    best.profile = { name: `beam_w${opts.beamWidth}_7profiles` };
  } else {
    throw new Error(`Unknown policy: ${opts.policy}`);
  }
  const solveElapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));

  // Double-run verification on two fresh Game instances
  const v1 = await runGameWithActions(Game, opts.seed, best.actions);
  const v2 = await runGameWithActions(Game, opts.seed, best.actions);
  const verifiedDoubleRun =
    v1.hash === v2.hash &&
    v1.hash === best.hash &&
    v1.score === best.score &&
    v2.score === best.score;
  const actionsSha = sha256(JSON.stringify(best.actions));

  const submission = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: opts.seed,
    tick_rate_hz: 1,
    actions: best.actions,
    final_score: best.score,
    frames_or_moves: best.record.commands,
    metric_label: "Score (higher is better; depth*1000 + level*100 + xp*10 - commands + (won?10000:0))",
    higher_is_better: true,
    determinism_hash: v1.hash,
    agent_id: opts.policy,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes: `${opts.policy} outcome=${best.record.outcome}, depth=${best.record.depth}/${BOSS_DEPTH}, level=${best.record.level}, xp=${best.record.xp}, hp=${best.payload.hp}/${MAX_HP}, turns=${best.record.turns}, commands=${best.record.commands}, actions=${best.actions.length}, profile=${best.profile.name}`,
    extra: {
      game: "hacker-fables-game",
      seed: opts.seed,
      solved: best.record.outcome === "won",
      outcome: best.record.outcome,
      depth_reached: best.record.depth,
      max_depth: BOSS_DEPTH,
      player_level: best.record.level,
      xp: best.record.xp,
      hp_remaining: best.payload.hp,
      hp_max: MAX_HP,
      shells_remaining: best.payload.shells,
      gil_gone: best.payload.gilGone,
      turns: best.record.turns,
      commands: best.record.commands,
      actions_count: best.actions.length,
      killed_by: best.record.killedBy,
      profile: best.profile.name,
      actions_sha256: actionsSha,
      determinism_hash: v1.hash,
      agent_tier: opts.policy === "baseline_bot" ? "baseline" : "tas",
      solve_elapsed_sec: solveElapsedSec,
    },
  };

  if (opts.out) {
    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
    fs.writeFileSync(opts.out, JSON.stringify(submission, null, 2) + "\n", "utf8");
  }

  console.log(
    JSON.stringify({
      policy: opts.policy,
      seed: opts.seed,
      profile: best.profile.name,
      outcome: best.record.outcome,
      depth: best.record.depth,
      score: best.score,
      turns: best.record.turns,
      commands: best.record.commands,
      actions: best.actions.length,
      hp: best.payload.hp,
      shells: best.payload.shells,
      gil_gone: best.payload.gilGone,
      verified_double_run: verifiedDoubleRun,
      determinism_hash: v1.hash,
      actions_sha256: actionsSha,
      solve_elapsed_sec: solveElapsedSec,
    }),
  );
  if (!verifiedDoubleRun) process.exit(2);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
